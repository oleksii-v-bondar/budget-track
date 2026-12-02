import { diffDays, type IsoDate, type Money } from '../../engine';

/** A cash flow of the budget's cash accounts: > 0 an inflow, < 0 an outflow. */
export interface CashFlow {
  date: IsoDate;
  amount: Money;
}

/** How many of the latest outflows Age of Money averages (YNAB's definition). */
export const AGE_OF_MONEY_OUTFLOWS = 10;

/**
 * YNAB's Age of Money on each date of `asOf`: the inflows are spent first in, first out, so each outflow has an age
 * (the days between the inflows it spends and itself, weighted by amount), and the result is the average age of the
 * last 10 outflows dated that day or earlier, in whole days; null before the first outflow. On a day with both,
 * inflows come first. Money spent beyond what came in has no age (0 days), and later inflows pay that back first.
 */
export function ageOfMoney(flows: CashFlow[], asOf: IsoDate[]): (number | null)[] {
  const sorted = [...flows].sort((a, b) =>
    a.date === b.date ? Number(b.amount > 0) - Number(a.amount > 0) : a.date < b.date ? -1 : 1,
  );
  const queue: { date: IsoDate; left: Money }[] = [];
  let deficit = 0;
  const outflows: { date: IsoDate; age: number }[] = [];
  for (const { date, amount } of sorted) {
    if (amount > 0) {
      const covered = Math.min(deficit, amount);
      deficit -= covered;
      if (amount > covered) queue.push({ date, left: amount - covered });
      continue;
    }
    if (amount === 0) continue;
    let rest = -amount;
    let weighted = 0;
    while (rest > 0 && queue.length > 0) {
      const oldest = queue[0]!;
      const used = Math.min(oldest.left, rest);
      weighted += used * diffDays(oldest.date, date);
      oldest.left -= used;
      rest -= used;
      if (oldest.left === 0) queue.shift();
    }
    deficit += rest;
    outflows.push({ date, age: weighted / -amount });
  }
  return asOf.map((day) => {
    const upTo = outflows.filter((o) => o.date <= day).slice(-AGE_OF_MONEY_OUTFLOWS);
    if (upTo.length === 0) return null;
    return Math.round(upTo.reduce((sum, o) => sum + o.age, 0) / upTo.length);
  });
}
