import { queryOptions, useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import type { ScheduledDto } from '../../shared/api/scheduled';
import { api, unwrap } from '../lib/api';
import { useCommand } from '../lib/commands';
import { formErrorsOf } from '../lib/form-errors';
import { formatDate, formatMoney, formatShortDay } from '../lib/format';
import { CategoryChip } from '../register/transaction-row';
import { TransactionSheet } from '../transactions/transaction-sheet';
import { Button } from '../ui/button';
import { cx } from '../ui/cx';
import { FormError } from '../ui/field';
import { CalendarIcon, ChevronDownIcon } from '../ui/icons';
import { Sheet } from '../ui/sheet';

/** GET /api/scheduled: every scheduled transaction, the next one first. */
export const scheduledQuery = queryOptions({
  queryKey: ['scheduled'],
  queryFn: () => unwrap(api.api.scheduled.$get()),
});

const payeeOf = (s: ScheduledDto) => s.payeeName ?? 'No payee';
const categoryOf = (s: ScheduledDto) => (s.isSplit ? `Split (${s.lines.length})` : s.categoryName);
/** "Every other week" for `every_other_week`. */
const frequencyLabel = (s: ScheduledDto) => `${s.frequency[0]!.toUpperCase()}${s.frequency.slice(1).replaceAll('_', ' ')}`;

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

/** The schedule sheet: its details, Edit, Enter now (dated today), Skip (the next occurrence) and Delete. */
function ScheduleDetails({ schedule, onEdit, onDone }: { schedule: ScheduledDto; onEdit: () => void; onDone: () => void }) {
  const param = { param: { id: schedule.id } };
  const enter = useCommand(() => unwrap(api.api.scheduled[':id']['enter-now'].$post(param)));
  const skip = useCommand(() => unwrap(api.api.scheduled[':id'].skip.$post(param)));
  const remove = useCommand(() => unwrap(api.api.scheduled[':id'].$delete(param)));
  const [confirming, setConfirming] = useState(false);
  const busy = enter.isPending || skip.isPending || remove.isPending;
  const error = formErrorsOf(enter.error ?? skip.error ?? remove.error, []).form;
  const category = categoryOf(schedule);
  return (
    <div className="flex flex-col gap-4">
      <dl className="divide-y divide-line rounded-xl bg-raised px-3">
        <Detail label="Date">{formatDate(schedule.nextDate)}</Detail>
        <Detail label="Repeats">{frequencyLabel(schedule)}</Detail>
        <Detail label="Account">{schedule.accountName}</Detail>
        <Detail label="Payee">{payeeOf(schedule)}</Detail>
        {category && <Detail label="Category">{category}</Detail>}
        {schedule.lines.map((line) => (
          <Detail key={line.id} label={line.payeeName ?? line.categoryName ?? 'Uncategorized'}>
            {formatMoney(line.amount, schedule.currency)}
          </Detail>
        ))}
        <Detail label="Amount">{formatMoney(schedule.amount, schedule.currency)}</Detail>
        {schedule.memo && <Detail label="Memo">{schedule.memo}</Detail>}
      </dl>
      <FormError message={error} />
      <Button block onClick={onEdit} disabled={busy}>
        Edit
      </Button>
      <Button variant="secondary" block mutating busy={enter.isPending} disabled={busy} onClick={() => enter.mutate(undefined, { onSuccess: onDone })}>
        Enter now
      </Button>
      <Button variant="secondary" block mutating busy={skip.isPending} disabled={busy} onClick={() => skip.mutate(undefined, { onSuccess: onDone })}>
        Skip
      </Button>
      {confirming ? (
        <div className="flex flex-col gap-2 rounded-xl bg-raised p-3">
          <p>Delete this scheduled transaction? What it already entered stays.</p>
          <div className="flex gap-2">
            <Button variant="danger" mutating busy={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: onDone })}>
              Delete
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" block className="text-red-400" disabled={busy} onClick={() => setConfirming(true)}>
          Delete scheduled transaction
        </Button>
      )}
    </div>
  );
}

/**
 * "⌄ Upcoming" above Spending and an account's register (`accountId`): the scheduled transactions, the next one
 * first, in greyed rows like the register's (payee and amount, the category chip, the next date); tapping one opens
 * its sheet. Nothing shows while there are none (or they can't be read).
 */
export function UpcomingSection({ accountId }: { accountId?: string }) {
  const scheduled = useQuery(scheduledQuery);
  const [expanded, setExpanded] = useState(true);
  const [open, setOpen] = useState<{ schedule: ScheduledDto; editing: boolean } | null>(null);
  const items = (scheduled.data?.scheduled ?? []).filter((s) => accountId === undefined || s.accountId === accountId);
  if (items.length === 0) return null;
  const close = () => setOpen(null);
  return (
    <section aria-label="Upcoming" className="mb-1">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-[17px] font-semibold"
      >
        <ChevronDownIcon className={cx('size-5 transition-transform', !expanded && '-rotate-90')} />
        Upcoming{' '}
        <span className="font-normal text-muted">{items.length}</span>
      </button>
      {expanded && (
        <ul className="divide-y divide-line border-y border-line bg-surface/70">
          {items.map((s) => {
            const category = categoryOf(s);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setOpen({ schedule: s, editing: false })}
                  className="flex w-full flex-col gap-1.5 py-3 pr-4 pl-5 text-left text-gray-300 hover:bg-white/5"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{payeeOf(s)}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className={cx('text-[17px] font-semibold whitespace-nowrap tabular-nums', s.amount > 0 && 'text-lime')}>
                        {formatMoney(s.amount, s.currency)}
                      </span>
                      <CalendarIcon className="size-[18px] text-muted" />
                    </span>
                  </span>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex min-w-0 flex-1">{category && <CategoryChip>{category}</CategoryChip>}</span>
                    <span className="shrink-0 truncate text-[15px] text-muted">
                      {formatShortDay(s.nextDate)}
                      {accountId === undefined && ` · ${s.accountName}`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Sheet open={open !== null && !open.editing} onClose={close} title="Scheduled transaction">
        {open && !open.editing && (
          <ScheduleDetails schedule={open.schedule} onEdit={() => setOpen({ ...open, editing: true })} onDone={close} />
        )}
      </Sheet>
      <TransactionSheet schedule={open?.editing ? open.schedule : null} onClose={close} />
    </section>
  );
}
