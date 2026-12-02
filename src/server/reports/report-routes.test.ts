import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ReportsDto } from '../../shared/api/reports';
import { systemCategoryId } from '../db/lookups';
import { createTestApp, type TestApp } from '../test/app';
import { setUpBudget } from '../test/auth';
import { createTestDatabase, type TestDatabase } from '../test/db';
import { createAccount, createCategory, createGroup, createTransaction } from '../test/fixtures';

let t: TestDatabase;
let ctx: TestApp;
let ids: { groceries: string; rent: string; uncategorized: string };

beforeAll(async () => {
  t = await createTestDatabase();
  ctx = createTestApp(t.db, { now: '2026-11-20T10:00:00Z' });
  await setUpBudget(ctx);
  const group = await createGroup(ctx.client, 'Everyday');
  const groceries = await createCategory(ctx.client, group.id, '🛒 Groceries');
  const rent = await createCategory(ctx.client, group.id, '🏠 Rent');
  ids = { groceries: groceries.id, rent: rent.id, uncategorized: await systemCategoryId(t.db, 'uncategorized') };
  const rta = await systemCategoryId(t.db, 'rta');
  const startingDate = '2026-09-01';
  const checking = await createAccount(ctx.client, { name: 'Checking', startingBalance: 500_000, startingDate });
  const savings = await createAccount(ctx.client, { name: 'Savings', type: 'savings', startingDate });
  const visa = await createAccount(ctx.client, { name: 'Visa', type: 'credit_card', startingBalance: -20_000, startingDate });
  const spend = (accountId: string, date: string, amount: number, categoryId: string | null) =>
    createTransaction(ctx.client, { accountId, date, amount, categoryId });
  const transfer = (date: string, amount: number, payeeId: string) =>
    createTransaction(ctx.client, { accountId: checking.id, date, amount, payeeId });

  await spend(checking.id, '2026-09-10', -100_000, rent.id);
  await spend(checking.id, '2026-10-05', 300_000, rta);
  await spend(visa.id, '2026-10-12', -20_000, groceries.id);
  // Between two cash accounts: not an outflow for Age of Money.
  await transfer('2026-10-20', -50_000, savings.transferPayeeId);
  await spend(checking.id, '2026-11-03', -30_000, groceries.id);
  // A card payment: not spending, but cash going out.
  await transfer('2026-11-05', -20_000, visa.transferPayeeId);
  await spend(checking.id, '2026-11-10', -5_000, null);
});
afterAll(async () => {
  await t.drop();
});

describe('GET /api/reports', () => {
  it('reports income, spending by category, assets and debts, and Age of Money per month', async () => {
    const res = await ctx.client.get('/api/reports?from=2026-08&to=2026-11');
    expect(res.status).toBe(200);
    const body = (await res.json()) as ReportsDto;
    expect(body).toEqual({
      // The budget was set up in November; the accounts' history goes back to September.
      startMonth: '2026-11',
      currentMonth: '2026-11',
      months: [
        { month: '2026-08', income: 0, spending: [], assets: 0, debts: 0, ageOfMoney: null },
        {
          month: '2026-09',
          // The cash starting balance is income, the card's is a debt.
          income: 500_000,
          spending: [{ categoryId: ids.rent, name: '🏠 Rent', amount: 100_000 }],
          assets: 400_000,
          debts: 20_000,
          ageOfMoney: 9,
        },
        {
          month: '2026-10',
          income: 300_000,
          spending: [{ categoryId: ids.groceries, name: '🛒 Groceries', amount: 20_000 }],
          assets: 700_000,
          debts: 40_000,
          ageOfMoney: 9,
        },
        {
          month: '2026-11',
          income: 0,
          spending: [
            { categoryId: ids.groceries, name: '🛒 Groceries', amount: 30_000 },
            { categoryId: ids.uncategorized, name: 'Uncategorized Transactions', amount: 5_000 },
          ],
          assets: 645_000,
          debts: 20_000,
          // 9, 63, 65 and 70 days old: all of it from the starting balance of 1 September.
          ageOfMoney: 52,
        },
      ],
    });
  });

  it('refuses a range that ends before it starts or is not given', async () => {
    const backwards = await ctx.client.get('/api/reports?from=2026-11&to=2026-09');
    expect(backwards.status).toBe(400);
    expect(await backwards.json()).toMatchObject({ code: 'validation', fieldErrors: { to: [expect.any(String)] } });
    expect((await ctx.client.get('/api/reports')).status).toBe(400);
  });
});
