import { and, eq, gte, inArray, isNotNull, lte, not, or, sql } from 'drizzle-orm';
import { daysInMonth, type IsoDate, type Month, monthOf, monthRange } from '../../engine';
import type { CategorySpendingDto, ReportMonthDto, ReportsDto } from '../../shared/api/reports';
import { uncategorizedActivity } from '../budget/budget-input';
import type { Executor } from '../db/client';
import { appUser, category, ledgerLine } from '../db/schema';
import { ageOfMoney } from './age-of-money';

const total = sql<number>`sum(${ledgerLine.amountBase})::bigint`;

/** A transfer between two on-budget accounts (cash or credit): budget-neutral, like budget-input.ts counts it. */
const isBudgetTransfer = sql`(${ledgerLine.isTransfer} and ${ledgerLine.counterAccountClass} in ('cash', 'credit'))`;

/** Money moving between two cash accounts: neither an inflow nor an outflow for Age of Money. */
const isCashTransfer = sql`(${ledgerLine.isTransfer} and ${ledgerLine.counterAccountClass} = 'cash')`;

const UNCATEGORIZED_NAME = 'Uncategorized Transactions';

/** The month's last day, or `today` when that comes first. */
const monthEnd = (month: Month, today: IsoDate): IsoDate => {
  const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  return last < today ? last : today;
};

/** Income (Ready to Assign inflows) and the categories' activity per month, as the budget counts them. */
async function activityByMonth(db: Executor, from: Month, to: Month, today: IsoDate) {
  const categories = await db
    .select({ id: category.id, name: category.name, systemKind: category.systemKind })
    .from(category);
  const rta = categories.find((c) => c.systemKind === 'rta')?.id;
  const uncategorized = categories.find((c) => c.systemKind === 'uncategorized')?.id;
  const names = new Map(categories.map((c) => [c.id, c.id === uncategorized ? UNCATEGORIZED_NAME : c.name]));

  const rows = await db
    .select({ month: ledgerLine.month, categoryId: ledgerLine.categoryId, amount: total })
    .from(ledgerLine)
    .where(
      and(
        inArray(ledgerLine.accountClass, ['cash', 'credit']),
        lte(ledgerLine.date, today),
        gte(ledgerLine.month, `${from}-01`),
        lte(ledgerLine.month, `${to}-01`),
        or(
          and(
            isNotNull(ledgerLine.categoryId),
            not(isBudgetTransfer),
            not(and(ledgerLine.isStartingBalance, eq(ledgerLine.accountClass, 'credit'))!),
          ),
          uncategorizedActivity,
        ),
      ),
    )
    .groupBy(ledgerLine.month, ledgerLine.categoryId);

  const income = new Map<Month, number>();
  const spending = new Map<Month, CategorySpendingDto[]>();
  for (const row of rows) {
    const month = monthOf(row.month);
    if (row.categoryId === rta) {
      income.set(month, (income.get(month) ?? 0) + row.amount);
      continue;
    }
    if (row.amount >= 0) continue;
    const categoryId = row.categoryId ?? uncategorized ?? 'uncategorized';
    const list = spending.get(month) ?? [];
    const same = list.find((c) => c.categoryId === categoryId);
    if (same) same.amount -= row.amount;
    else list.push({ categoryId, name: names.get(categoryId) ?? UNCATEGORIZED_NAME, amount: -row.amount });
    spending.set(month, list);
  }
  for (const list of spending.values()) list.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  return { income, spending };
}

/** Every account's balance (PLN) at the end of each month, added up as assets and debts. */
async function netWorthByMonth(db: Executor, months: Month[], today: IsoDate) {
  const rows = await db
    .select({ accountId: ledgerLine.accountId, month: ledgerLine.month, amount: total })
    .from(ledgerLine)
    .where(lte(ledgerLine.date, today))
    .groupBy(ledgerLine.accountId, ledgerLine.month)
    .orderBy(ledgerLine.month);
  const balances = new Map<string, number>();
  let next = 0;
  return months.map((month) => {
    while (next < rows.length && monthOf(rows[next]!.month) <= month) {
      const row = rows[next++]!;
      balances.set(row.accountId, (balances.get(row.accountId) ?? 0) + row.amount);
    }
    let assets = 0;
    let debts = 0;
    for (const balance of balances.values()) {
      if (balance > 0) assets += balance;
      else debts -= balance;
    }
    return { assets, debts };
  });
}

/** The cash accounts' inflows and outflows, one per transaction (a split adds up its lines), cash transfers left out. */
async function cashFlows(db: Executor, today: IsoDate) {
  const rows = await db
    .select({ date: ledgerLine.date, amount: total })
    .from(ledgerLine)
    .where(and(eq(ledgerLine.accountClass, 'cash'), lte(ledgerLine.date, today), not(isCashTransfer)))
    .groupBy(ledgerLine.txnId, ledgerLine.accountId, ledgerLine.date)
    .orderBy(ledgerLine.date, ledgerLine.txnId);
  return rows.filter((row) => row.amount !== 0);
}

/** GET /api/reports: Reflect's figures for the months `from` … `to` (spec "Reflect"). Call it in one read snapshot. */
export async function loadReports(db: Executor, from: Month, to: Month, today: IsoDate): Promise<ReportsDto> {
  const months = monthRange(from, to);
  const { income, spending } = await activityByMonth(db, from, to, today);
  const worth = await netWorthByMonth(db, months, today);
  const ages = ageOfMoney(
    await cashFlows(db, today),
    months.map((month) => monthEnd(month, today)),
  );
  const [user] = await db.select({ start: appUser.budgetStartMonth }).from(appUser);
  return {
    startMonth: monthOf(user!.start),
    currentMonth: monthOf(today),
    months: months.map(
      (month, i): ReportMonthDto => ({
        month,
        income: income.get(month) ?? 0,
        spending: spending.get(month) ?? [],
        ...worth[i]!,
        ageOfMoney: ages[i]!,
      }),
    ),
  };
}
