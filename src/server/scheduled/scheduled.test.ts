import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AccountDto } from '../../shared/api/accounts';
import type { CategoryDto } from '../../shared/api/categories';
import type { ScheduledDto, ScheduledListResponse } from '../../shared/api/scheduled';
import type { RegisterResponse } from '../../shared/api/transactions';
import { scheduledSubtransaction, scheduledTransaction, transaction } from '../db/schema';
import { createLogger } from '../logger';
import { createTestApp, type TestApp } from '../test/app';
import { setUpBudget } from '../test/auth';
import { createTestDatabase, type TestDatabase } from '../test/db';
import { createAccount, createCategory, createGroup } from '../test/fixtures';
import { type StubFx, stubFx } from '../test/fx';
import { enterDueSchedules } from './scheduled';

const DAY = 24 * 60 * 60 * 1000;

let t: TestDatabase;
let ctx: TestApp;
let rates: Record<string, string>;
let fx: StubFx;
let checking: AccountDto;
let rent: CategoryDto;
beforeEach(async () => {
  t = await createTestDatabase();
  rates = {};
  fx = stubFx({ EUR: rates });
  ctx = createTestApp(t.db, { now: '2026-11-20T10:00:00Z', fx });
  await setUpBudget(ctx);
  checking = await createAccount(ctx.client, { name: 'mBank' });
  rent = await createCategory(ctx.client, (await createGroup(ctx.client, 'Bills')).id, 'Rent');
});
afterEach(async () => {
  await t.drop();
});

async function json<T = Record<string, unknown>>(res: Response) {
  return { status: res.status, body: (await res.json()) as T };
}

const runJob = () =>
  enterDueSchedules({ db: t.db, config: ctx.config, clock: ctx.clock, logger: createLogger('silent'), fx });

/** A future-dated transaction, which becomes a one-time schedule. */
async function schedule(body: object): Promise<string> {
  const res = await json<{ scheduledId: string }>(await ctx.client.post('/api/transactions', body));
  expect(res.status).toBe(201);
  return res.body.scheduledId;
}

const entered = (id: string) => t.db.select().from(transaction).where(eq(transaction.scheduledId, id));
const scheduleRow = async (id: string) =>
  (await t.db.select().from(scheduledTransaction).where(eq(scheduledTransaction.id, id)))[0];
const undoLabel = async () => (await json<{ undo: { label: string } }>(await ctx.client.get('/api/undo'))).body.undo.label;

describe('the scheduled transactions job', () => {
  it('enters an overdue one-time schedule once, unapproved and marked as scheduled, and deletes it', async () => {
    const id = await schedule({
      accountId: checking.id,
      date: '2026-11-22',
      payeeName: 'Landlord',
      categoryId: rent.id,
      amount: -250_000,
    });
    expect(await runJob()).toBe(0);
    ctx.clock.advance(3 * DAY);

    expect(await runJob()).toBe(1);
    expect(await entered(id)).toMatchObject([
      { date: '2026-11-22', amount: -250_000, categoryId: rent.id, cleared: 'uncleared', approved: false },
    ]);
    expect(await t.db.select().from(scheduledTransaction)).toEqual([]);
    expect(await undoLabel()).toBe('Scheduled: Landlord');
    const review = await json<RegisterResponse>(await ctx.client.get('/api/transactions?unapproved=true'));
    expect(review.body.transactions).toMatchObject([{ payeeName: 'Landlord', scheduledFrom: true }]);

    expect(await runJob()).toBe(0);
    expect(await entered(id)).toHaveLength(1);
  });

  it('enters every missed occurrence of a recurring schedule and moves it to the next one', async () => {
    const [monthly] = await t.db
      .insert(scheduledTransaction)
      .values({ accountId: checking.id, amount: -9_900, frequency: 'monthly', anchorDate: '2026-10-15', nextDate: '2026-10-15' })
      .returning();
    expect(await runJob()).toBe(2);
    expect((await entered(monthly!.id)).map((r) => r.date).sort()).toEqual(['2026-10-15', '2026-11-15']);
    expect(await scheduleRow(monthly!.id)).toMatchObject({ nextDate: '2026-12-15' });
  });

  it('leaves a foreign schedule for a later run while NBP has no rate for its date', async () => {
    const euro = await createAccount(ctx.client, { name: 'Revolut', currency: 'EUR', fxRate: '4.25' });
    const id = await schedule({ accountId: euro.id, date: '2026-11-22', amount: -1_000 });
    ctx.clock.advance(3 * DAY);

    expect(await runJob()).toBe(0);
    expect(await scheduleRow(id)).toMatchObject({ nextDate: '2026-11-22' });
    expect(fx.calls).toContainEqual({ currency: 'EUR', date: '2026-11-22' });

    rates['2026-11-22'] = '4.3';
    expect(await runJob()).toBe(1);
    expect(await entered(id)).toMatchObject([{ amountBase: -4_300, fxRate: '4.300000', fxRateManual: false }]);
  });
});

describe('/api/scheduled', () => {
  const monthly = async () => {
    const [row] = await t.db
      .insert(scheduledTransaction)
      .values({ accountId: checking.id, amount: -9_900, frequency: 'monthly', anchorDate: '2026-12-15', nextDate: '2026-12-15' })
      .returning();
    return row!.id;
  };

  it('lists upcoming schedules and edits them, refusing a date that is not after today', async () => {
    const id = await schedule({ accountId: checking.id, date: '2026-11-25', payeeName: 'Landlord', amount: -250_000 });
    const patch = (body: object) => ctx.client.send('PATCH', `/api/scheduled/${id}`, body);

    for (const date of ['2026-11-20', '2026-11-19']) {
      expect(await json(await patch({ date }))).toMatchObject({
        status: 422,
        body: { code: 'schedule_date_past', fieldErrors: { date: [expect.any(String)] } },
      });
    }
    const savings = await createAccount(ctx.client, { name: 'Savings', type: 'savings' });
    const res = await json<ScheduledDto>(
      await patch({ date: '2026-11-21', amount: -100_000, payeeId: savings.transferPayeeId, memo: 'top-up' }),
    );
    expect(res).toMatchObject({
      status: 200,
      body: { nextDate: '2026-11-21', amount: -100_000, payeeName: 'Transfer : Savings', transferAccountId: savings.id },
    });
    expect(await scheduleRow(id)).toMatchObject({ anchorDate: '2026-11-21', memo: 'top-up' });
    const list = await json<ScheduledListResponse>(await ctx.client.get('/api/scheduled'));
    expect(list.body.scheduled).toMatchObject([{ id, accountName: 'mBank', frequency: 'once', lines: [] }]);
  });

  it('enters the next occurrence now, dated today, or skips it', async () => {
    const id = await monthly();
    const res = await json<{ id: string }>(await ctx.client.post(`/api/scheduled/${id}/enter-now`));
    expect(res.status).toBe(200);
    expect(await entered(id)).toMatchObject([{ id: res.body.id, date: '2026-11-20', approved: false }]);
    expect(await scheduleRow(id)).toMatchObject({ nextDate: '2027-01-15' });

    expect((await ctx.client.post(`/api/scheduled/${id}/skip`)).status).toBe(200);
    expect(await scheduleRow(id)).toMatchObject({ nextDate: '2027-02-15' });
    expect(await undoLabel()).toBe('Skip scheduled transaction');

    const once = await schedule({ accountId: checking.id, date: '2026-11-25', amount: -1_000 });
    expect((await ctx.client.post(`/api/scheduled/${once}/skip`)).status).toBe(200);
    expect(await scheduleRow(once)).toBeUndefined();
    expect(await entered(once)).toEqual([]);
  });

  it('deletes a schedule with its lines, unmarking what it entered, undoably', async () => {
    const id = await schedule({
      accountId: checking.id,
      date: '2026-11-25',
      amount: -3_000,
      lines: [
        { amount: -1_000, categoryId: rent.id },
        { amount: -2_000, memo: 'rest' },
      ],
    });
    await t.db.update(scheduledTransaction).set({ frequency: 'monthly' }).where(eq(scheduledTransaction.id, id));
    expect((await ctx.client.post(`/api/scheduled/${id}/enter-now`)).status).toBe(200);
    const [split] = await entered(id);
    expect(split).toMatchObject({ isSplit: true, amount: -3_000 });

    expect((await ctx.client.send('DELETE', `/api/scheduled/${id}`)).status).toBe(200);
    expect(await scheduleRow(id)).toBeUndefined();
    expect(await t.db.select().from(scheduledSubtransaction)).toEqual([]);
    expect(await t.db.select().from(transaction).where(eq(transaction.id, split!.id))).toMatchObject([
      { scheduledId: null },
    ]);

    await ctx.client.post('/api/undo');
    expect(await entered(id)).toHaveLength(1);
    expect(await t.db.select().from(scheduledSubtransaction)).toHaveLength(2);
  });
});
