import { describe, expect, it } from 'vitest';
import type { ReportMonthDto } from '../../shared/api/reports';
import { budgetCategory, budgetGroup, budgetMonth, sampleBudget } from '../test/budget-fixtures';
import {
  axisLabel,
  chartMax,
  incomeVsSpending,
  percentOf,
  reportSpending,
  spendingBreakdown,
  spendingByCategory,
} from './reflect-model';

const spent = (id: string, activity: number) => budgetCategory({ id, name: id, activity });

describe('spendingByCategory', () => {
  it("lists the month's net outflows, most first, without card payments or net inflows", () => {
    expect(spendingByCategory(sampleBudget())).toEqual([
      { id: 'c-groceries', name: 'Groceries', spent: 58000 },
      { id: 'c-eating', name: 'Eating out', spent: 3000 },
      { id: 'c-uncategorized', name: 'Uncategorized Transactions', spent: 2500 },
    ]);
  });
});

describe('spendingBreakdown', () => {
  it('keeps the top five categories, adds the rest up as All Others, and totals everything', () => {
    const view = budgetMonth({
      groups: [
        budgetGroup({
          id: 'g',
          name: 'Everything',
          categories: [
            spent('a', -100),
            spent('b', -700),
            spent('c', -300),
            spent('d', -50),
            spent('e', -400),
            spent('f', -20),
            spent('g', -30),
          ],
        }),
      ],
    });
    const { total, slices } = spendingBreakdown(view);
    expect(total).toBe(1600);
    expect(slices.map((s) => [s.name, s.spent])).toEqual([
      ['b', 700],
      ['e', 400],
      ['c', 300],
      ['a', 100],
      ['d', 50],
      ['All Others', 50],
    ]);
    expect(new Set(slices.map((s) => s.color)).size).toBe(6);
  });

  it('has no All Others when five categories or fewer spent', () => {
    expect(spendingBreakdown(sampleBudget()).slices.map((s) => s.name)).toEqual([
      'Groceries',
      'Eating out',
      'Uncategorized Transactions',
    ]);
    expect(spendingBreakdown(budgetMonth())).toEqual({ total: 0, slices: [] });
  });
});

const report = (month: string, income: number, spending: [string, number][] = []): ReportMonthDto => ({
  month,
  income,
  spending: spending.map(([name, amount]) => ({ categoryId: name, name, amount })),
  assets: 0,
  debts: 0,
  ageOfMoney: null,
});

describe('reportSpending', () => {
  it("adds the months' categories up, most first", () => {
    const months = [report('2026-10', 0, [['Rent', 300], ['Food', 50]]), report('2026-11', 0, [['Food', 400]])];
    expect(reportSpending(months)).toEqual([
      { id: 'Food', name: 'Food', spent: 450 },
      { id: 'Rent', name: 'Rent', spent: 300 },
    ]);
    expect([percentOf(450, 750), percentOf(1, 750), percentOf(0, 0)]).toEqual(['60%', '< 1%', '0%']);
  });
});

describe('incomeVsSpending', () => {
  it('leaves out the empty months before the budget started and compares the averages', () => {
    const months = [report('2026-08', 0), report('2026-09', 500, [['Rent', 300]]), report('2026-10', 0), report('2026-11', 100)];
    const { totals, summary } = incomeVsSpending(months, '2026-10');
    expect(totals.map((m) => [m.month, m.income, m.spending])).toEqual([
      ['2026-09', 500, 300],
      ['2026-10', 0, 0],
      ['2026-11', 100, 0],
    ]);
    expect(summary).toBe('On average, you’re making more than you spend.');
    expect(incomeVsSpending([report('2026-11', 100, [['Rent', 300]])], '2026-11').summary).toBe(
      'On average, you’re spending more than you make.',
    );
    expect(incomeVsSpending([report('2026-10', 0), report('2026-11', 0)], '2026-11')).toEqual({
      totals: [{ month: '2026-11', income: 0, spending: 0 }],
      summary: null,
    });
  });
});

describe('chart axis', () => {
  it('rounds the top line up to a round amount', () => {
    expect([chartMax([3_650_000, 100]), chartMax([25_000]), chartMax([])]).toEqual([3_700_000, 25_000, 100]);
    expect([axisLabel(3_700_000), axisLabel(25_000), axisLabel(0)]).toEqual(['37K zł', '250 zł', '0K zł']);
  });
});
