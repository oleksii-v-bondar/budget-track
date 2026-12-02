import { z } from 'zod';
import { monthSchema } from './common';

/** The most months one GET /api/reports covers. */
export const MAX_REPORT_MONTHS = 120;

const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));

/** GET /api/reports?from=YYYY-MM&to=YYYY-MM: Reflect's figures for every month from `from` through `to`. */
export const reportsQuerySchema = z
  .object({ from: monthSchema, to: monthSchema })
  .refine((q) => q.from <= q.to, { path: ['to'], message: 'Pick a month from the first one on.' })
  .refine((q) => monthIndex(q.to) - monthIndex(q.from) < MAX_REPORT_MONTHS, {
    path: ['to'],
    message: `Pick at most ${MAX_REPORT_MONTHS} months.`,
  });

export type ReportsQuery = z.infer<typeof reportsQuerySchema>;

/** A category's net outflow in a month (its activity, when that is negative), PLN minor units. */
export interface CategorySpendingDto {
  categoryId: string;
  /** Uncategorized activity is "Uncategorized Transactions". */
  name: string;
  /** > 0 */
  amount: number;
}

/** One month of Reflect, PLN minor units; only lines dated today or earlier count. */
export interface ReportMonthDto {
  /** 'YYYY-MM' */
  month: string;
  /** Inflows to Ready to Assign (the budget's income, cash starting balances included). */
  income: number;
  /** The categories with a net outflow, most first (as the budget's Activity counts them). */
  spending: CategorySpendingDto[];
  /** At the month's end (today for the current month): the accounts with a positive balance, added up. */
  assets: number;
  /** The same for the accounts with a negative balance, as a positive amount. */
  debts: number;
  /**
   * Age of Money at the month's end, in days: the average age of the money spent by the last 10 cash outflows, with
   * inflows to the cash accounts spent first in, first out. Null before the first outflow.
   */
  ageOfMoney: number | null;
}

export interface ReportsDto {
  /**
   * The month the plan started ("Started Plan"): its configured start, so history imported from before it shows as
   * such. Net Worth and Age of Money chart the months from here.
   */
  startMonth: string;
  /** Today's month in the budget's time zone. */
  currentMonth: string;
  months: ReportMonthDto[];
}
