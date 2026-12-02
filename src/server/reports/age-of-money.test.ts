import { describe, expect, it } from 'vitest';
import { ageOfMoney } from './age-of-money';

describe('ageOfMoney', () => {
  it('spends inflows first in, first out and averages the outflows', () => {
    const flows = [
      { date: '2026-01-01', amount: 100_000 },
      // All of it from 1 January: 10 days old.
      { date: '2026-01-11', amount: -40_000 },
      { date: '2026-01-15', amount: 100_000 },
      // 600 zł from 1 January (20 days) and 400 zł from 15 January (6 days): 14.4 days.
      { date: '2026-01-21', amount: -100_000 },
    ];
    expect(ageOfMoney(flows, ['2025-12-31', '2026-01-12', '2026-01-31'])).toEqual([null, 10, 12]);
  });

  it('averages the last 10 outflows only', () => {
    const tenMore = Array.from({ length: 10 }, () => ({ date: '2026-02-10', amount: -1_000 }));
    const flows = [{ date: '2026-01-01', amount: 100_000 }, { date: '2026-01-31', amount: -1_000 }, ...tenMore];
    expect(ageOfMoney(flows, ['2026-01-31', '2026-02-10'])).toEqual([30, 40]);
  });

  it('gives money spent beyond what came in no age, and pays it back from the next inflow', () => {
    const flows = [
      { date: '2026-04-01', amount: 10_000 },
      // 100 zł 10 days old and 50 zł of none: 6.67 days.
      { date: '2026-04-11', amount: -15_000 },
      // Half of it pays the 50 zł back.
      { date: '2026-04-21', amount: 10_000 },
      // 50 zł 10 days old and 50 zł of none: 5 days.
      { date: '2026-05-01', amount: -10_000 },
    ];
    expect(ageOfMoney(flows, ['2026-04-30', '2026-05-31'])).toEqual([7, 6]);
  });
});
