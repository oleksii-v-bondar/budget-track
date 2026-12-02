import { asc, eq, inArray, lte, type SQL } from 'drizzle-orm';
import type { ScheduledDto, UpdateScheduledRequest } from '../../shared/api/scheduled';
import type { CreateTransactionRequest } from '../../shared/api/transactions';
import { dueOccurrences, type IsoDate, nextOccurrence } from '../../engine';
import { todayIn } from '../clock';
import type { ChangeRecorder } from '../commands/recorder';
import { runCommand } from '../commands/run-command';
import type { Executor } from '../db/client';
import { account, category, payee, scheduledSubtransaction, scheduledTransaction, transaction } from '../db/schema';
import type { AppDeps } from '../http/app';
import { AppError, DomainError } from '../http/errors';
import { findOrCreatePayee } from '../payees/payee-commands';
import { createDefaultRates } from '../transactions/default-rates';
import { type DefaultRates, type Draft, planTransaction } from '../transactions/plan';
import { assertSchedulable, createTransaction } from '../transactions/transaction-commands';
import { insertScheduleLines, rememberCategory, scheduleColumns } from '../transactions/write';

type ScheduleRow = typeof scheduledTransaction.$inferSelect;

export interface Schedule {
  row: ScheduleRow;
  lines: (typeof scheduledSubtransaction.$inferSelect)[];
  payeeName: string | null;
}

/** The result of a schedule command, for its undo label. */
export interface Named {
  payeeName: string | null;
}

/** "Skip scheduled "Rent"" */
export const scheduledLabel = (verb: string) => (r: Named) =>
  r.payeeName === null ? `${verb} scheduled transaction` : `${verb} scheduled "${r.payeeName}"`;

export async function findSchedule(db: Executor, id: string): Promise<Schedule | null> {
  const [found] = await db
    .select({ row: scheduledTransaction, payeeName: payee.name })
    .from(scheduledTransaction)
    .leftJoin(payee, eq(payee.id, scheduledTransaction.payeeId))
    .where(eq(scheduledTransaction.id, id));
  if (!found) return null;
  const lines = await db
    .select()
    .from(scheduledSubtransaction)
    .where(eq(scheduledSubtransaction.scheduledId, id))
    .orderBy(asc(scheduledSubtransaction.sortOrder));
  return { ...found, lines };
}

export async function loadSchedule(db: Executor, id: string): Promise<Schedule> {
  const found = await findSchedule(db, id);
  if (!found) throw new AppError(404, 'not_found', 'Scheduled transaction not found.');
  return found;
}

/** Schedules matching `where`, the next one first. */
export async function listScheduled(db: Executor, where?: SQL): Promise<ScheduledDto[]> {
  const rows = await db
    .select({
      row: scheduledTransaction,
      accountName: account.name,
      currency: account.currency,
      payeeName: payee.name,
      categoryName: category.name,
    })
    .from(scheduledTransaction)
    .innerJoin(account, eq(account.id, scheduledTransaction.accountId))
    .leftJoin(payee, eq(payee.id, scheduledTransaction.payeeId))
    .leftJoin(category, eq(category.id, scheduledTransaction.categoryId))
    .where(where)
    .orderBy(asc(scheduledTransaction.nextDate), asc(scheduledTransaction.id));
  const ids = rows.map((r) => r.row.id);
  const lines =
    ids.length === 0
      ? []
      : await db
          .select({ line: scheduledSubtransaction, payeeName: payee.name, categoryName: category.name })
          .from(scheduledSubtransaction)
          .leftJoin(payee, eq(payee.id, scheduledSubtransaction.payeeId))
          .leftJoin(category, eq(category.id, scheduledSubtransaction.categoryId))
          .where(inArray(scheduledSubtransaction.scheduledId, ids))
          .orderBy(asc(scheduledSubtransaction.sortOrder));
  return rows.map(({ row, accountName, currency, payeeName, categoryName }) => ({
    id: row.id,
    accountId: row.accountId,
    accountName,
    currency,
    payeeId: row.payeeId,
    payeeName,
    categoryId: row.categoryId,
    categoryName,
    amount: row.amount,
    memo: row.memo,
    flag: row.flag,
    fxRate: row.fxRate,
    transferAccountId: row.transferAccountId,
    frequency: row.frequency,
    nextDate: row.nextDate,
    isSplit: row.isSplit,
    lines: lines
      .filter(({ line }) => line.scheduledId === row.id)
      .map(({ line, ...names }) => ({
        id: line.id,
        amount: line.amount,
        payeeId: line.payeeId,
        categoryId: line.categoryId,
        memo: line.memo,
        ...names,
      })),
  }));
}

export async function getScheduled(db: Executor, id: string): Promise<ScheduledDto> {
  const [found] = await listScheduled(db, eq(scheduledTransaction.id, id));
  if (!found) throw new AppError(404, 'not_found', 'Scheduled transaction not found.');
  return found;
}

/** The occurrence on `date` as a new transaction (a schedule's rate is one the owner entered). */
export function occurrenceInput({ row, lines }: Schedule, date: IsoDate): CreateTransactionRequest {
  return {
    accountId: row.accountId,
    date,
    payeeId: row.payeeId,
    categoryId: row.categoryId,
    memo: row.memo ?? '',
    amount: row.amount,
    ...(row.fxRate === null ? {} : { fxRate: row.fxRate }),
    cleared: 'uncleared',
    flag: row.flag,
    ...(row.isSplit
      ? {
          lines: lines.map((l) => ({ amount: l.amount, payeeId: l.payeeId, categoryId: l.categoryId, memo: l.memo ?? '' })),
        }
      : {}),
  };
}

export type OccurrenceRates = Map<IsoDate, DefaultRates | undefined>;

/** Spec §9: the NBP rates each occurrence needs, quoted for its date before the command (never under the lock). */
export async function occurrenceRates(
  deps: Pick<AppDeps, 'db' | 'fx'>,
  schedule: Schedule,
  dates: IsoDate[],
  today: IsoDate,
): Promise<OccurrenceRates> {
  const rates: OccurrenceRates = new Map();
  for (const date of dates) rates.set(date, await createDefaultRates(deps, occurrenceInput(schedule, date), today));
  return rates;
}

/** The occurrence after the next one (null for a one-time schedule). */
const following = (row: ScheduleRow) => nextOccurrence(row.frequency, row.anchorDate, row.nextDate);

/** Moves the schedule to `next`; without one, deletes it with its lines (what it entered keeps its `scheduled_id`). */
async function moveTo(rec: ChangeRecorder, row: ScheduleRow, next: IsoDate | null): Promise<void> {
  if (next !== null) {
    await rec.update(scheduledTransaction, eq(scheduledTransaction.id, row.id), { nextDate: next });
    return;
  }
  await rec.delete(scheduledSubtransaction, eq(scheduledSubtransaction.scheduledId, row.id));
  await rec.delete(scheduledTransaction, eq(scheduledTransaction.id, row.id));
}

/**
 * Enters the occurrences on `dates` (none after today) through the create-transaction path, so transfers, splits, FX
 * and the payee's category work as for a new transaction; each is uncleared, unapproved (the owner reviews it) and
 * points at the schedule. Then the schedule moves to `next`. Returns the new transactions' ids.
 */
async function enterOccurrences(
  rec: ChangeRecorder,
  schedule: Schedule,
  dates: IsoDate[],
  next: IsoDate | null,
  today: IsoDate,
  rates: OccurrenceRates,
): Promise<string[]> {
  const ids: string[] = [];
  for (const date of dates) {
    const input = occurrenceInput(schedule, date);
    ids.push((await createTransaction(rec, input, today, rates.get(date), schedule.row.id)).id);
  }
  await moveTo(rec, schedule.row, next);
  return ids;
}

/** Every occurrence from the next date up to today, and the next date after them. */
function dueDates(row: ScheduleRow, today: IsoDate): { dates: IsoDate[]; next: IsoDate | null } {
  const dates: IsoDate[] = [];
  let next: IsoDate | null = row.nextDate;
  while (next !== null && next <= today) {
    const due = dueOccurrences(row.frequency, row.anchorDate, next, today);
    dates.push(...due.dates);
    next = due.nextDate;
  }
  return { dates, next };
}

async function enterDue(deps: AppDeps, id: string, today: IsoDate): Promise<number> {
  const schedule = await findSchedule(deps.db, id);
  if (!schedule) return 0;
  const rates = await occurrenceRates(deps, schedule, dueDates(schedule.row, today).dates, today);
  const label = schedule.payeeName === null ? 'Scheduled transaction' : `Scheduled: ${schedule.payeeName}`;
  const ids = await runCommand(deps, label, async (rec) => {
    // Read again under the lock: it may have been entered, edited or deleted since.
    const current = await findSchedule(rec.tx, id);
    if (!current) return [];
    const { dates, next } = dueDates(current.row, today);
    return dates.length === 0 ? [] : enterOccurrences(rec, current, dates, next, today, rates);
  });
  return ids.length;
}

/**
 * Spec §5.6: enters every occurrence due by today (in the budget's time zone), dated on its own day, one undoable
 * command per schedule. A schedule that fails (e.g. a foreign amount NBP has no rate for yet) is logged and left for
 * the next run. Returns how many transactions it entered.
 */
export async function enterDueSchedules(deps: AppDeps): Promise<number> {
  const today = todayIn(deps.config.timeZone, deps.clock.now());
  const due = await deps.db
    .select({ id: scheduledTransaction.id })
    .from(scheduledTransaction)
    .where(lte(scheduledTransaction.nextDate, today))
    .orderBy(asc(scheduledTransaction.nextDate), asc(scheduledTransaction.id));
  let entered = 0;
  for (const { id } of due) {
    try {
      entered += await enterDue(deps, id, today);
    } catch (err) {
      if (err instanceof AppError && err.code === 'fx_rate_required') {
        deps.logger.warn({ scheduledId: id }, 'no NBP rate yet for a scheduled transaction: it waits for the next run');
      } else {
        deps.logger.error({ err, scheduledId: id }, 'entering a scheduled transaction failed');
      }
    }
  }
  return entered;
}

export const SCHEDULE_JOB_EVERY_MS = 60 * 60 * 1000;

/** Enters due schedules now (catching up after a restart), then every hour; returns a function that stops it. */
export function startScheduleJob(deps: AppDeps): () => void {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    enterDueSchedules(deps)
      .then((entered) => {
        if (entered > 0) deps.logger.info({ entered }, 'scheduled transactions entered');
      })
      .catch((err: unknown) => deps.logger.error({ err }, 'scheduled transactions job failed'))
      .finally(() => {
        running = false;
      });
  };
  run();
  const every = setInterval(run, SCHEDULE_JOB_EVERY_MS);
  return () => clearInterval(every);
}

/** Enter now: the next occurrence, dated today; the schedule moves past it. */
export async function enterNow(
  rec: ChangeRecorder,
  id: string,
  today: IsoDate,
  rates: OccurrenceRates,
): Promise<Named & { id: string }> {
  const schedule = await loadSchedule(rec.tx, id);
  const [entered] = await enterOccurrences(rec, schedule, [today], following(schedule.row), today, rates);
  return { id: entered!, payeeName: schedule.payeeName };
}

/** Skip: the schedule moves past its next occurrence without entering it. */
export async function skipSchedule(rec: ChangeRecorder, id: string): Promise<Named> {
  const schedule = await loadSchedule(rec.tx, id);
  await moveTo(rec, schedule.row, following(schedule.row));
  return schedule;
}

/** Deletes the schedule with its lines; what it entered stays, no longer marked as scheduled. */
export async function deleteSchedule(rec: ChangeRecorder, id: string): Promise<Named> {
  const schedule = await loadSchedule(rec.tx, id);
  await rec.update(transaction, eq(transaction.scheduledId, id), { scheduledId: null });
  await moveTo(rec, schedule.row, null);
  return schedule;
}

/** PATCH /api/scheduled/:id: the edited schedule is planned like a new transaction (spec §5.5, §9). */
export async function updateSchedule(
  rec: ChangeRecorder,
  id: string,
  patch: UpdateScheduledRequest,
  today: IsoDate,
): Promise<Named> {
  const { row, lines } = await loadSchedule(rec.tx, id);
  if (patch.date !== undefined && patch.date <= today) {
    throw new DomainError('schedule_date_past', 'Choose a date after today.', 'date');
  }
  const payeeId =
    patch.payeeName !== undefined
      ? await findOrCreatePayee(rec, patch.payeeName)
      : patch.payeeId !== undefined
        ? patch.payeeId
        : row.payeeId;
  const accountId = patch.accountId ?? row.accountId;
  const draft: Draft = {
    accountId,
    date: patch.date ?? row.nextDate,
    payeeId,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : patch.lines ? null : row.categoryId,
    memo: patch.memo === undefined ? row.memo : patch.memo || null,
    amount: patch.amount ?? row.amount,
    transferAmount: null,
    // The stored rate is one the owner entered for this account.
    fxRate: patch.fxRate ?? (accountId === row.accountId ? row.fxRate : null),
    cleared: 'uncleared',
    approved: true,
    flag: patch.flag !== undefined ? patch.flag : row.flag,
    lines:
      patch.lines !== undefined
        ? (patch.lines?.map((line) => ({ ...line, memo: line.memo || null })) ?? null)
        : row.isSplit
          ? lines.map((l) => ({ amount: l.amount, payeeId: l.payeeId, categoryId: l.categoryId, memo: l.memo }))
          : null,
  };
  const plan = await planTransaction(rec.tx, draft, { unknownRates: new Set() });
  assertSchedulable(plan, 'payeeId');
  const timing = patch.date === undefined ? {} : { anchorDate: patch.date, nextDate: patch.date };
  await rec.update(scheduledTransaction, eq(scheduledTransaction.id, id), { ...scheduleColumns(draft, plan), ...timing });
  if (patch.lines !== undefined) {
    await rec.delete(scheduledSubtransaction, eq(scheduledSubtransaction.scheduledId, id));
    await insertScheduleLines(rec, id, draft, plan);
  }
  if (draft.payeeId !== row.payeeId || draft.categoryId !== row.categoryId) await rememberCategory(rec, plan);
  return { payeeName: plan.payee?.name ?? null };
}
