import { addMonths, daysInMonth } from '../../engine/dates';
import type { BudgetMonthDto } from '../../shared/api/budget';
import type { ReportMonthDto } from '../../shared/api/reports';
import { formatMonthShort } from '../lib/format';

export interface CategorySpending {
  id: string;
  name: string;
  /** Net outflow, PLN minor units (> 0). */
  spent: number;
}

/**
 * What a month's categories spent (their net outflows), most first. Card payment categories are left out: their
 * activity moves money to the card, and the purchases already count in their own categories.
 */
export function spendingByCategory(view: BudgetMonthDto): CategorySpending[] {
  const categories = [...(view.uncategorized ? [view.uncategorized] : []), ...view.groups.flatMap((g) => g.categories)];
  return categories
    .filter((c) => c.kind !== 'cc_payment' && c.activity < 0)
    .map((c) => ({
      id: c.id,
      name: c.kind === 'uncategorized' ? 'Uncategorized Transactions' : c.name,
      spent: -c.activity,
    }))
    .sort((a, b) => b.spent - a.spent);
}

/** What the categories spent over the report's months, added up, most first. */
export function reportSpending(months: ReportMonthDto[]): CategorySpending[] {
  const byId = new Map<string, CategorySpending>();
  for (const { spending } of months) {
    for (const line of spending) {
      const known = byId.get(line.categoryId);
      if (known) known.spent += line.amount;
      else byId.set(line.categoryId, { id: line.categoryId, name: line.name, spent: line.amount });
    }
  }
  return [...byId.values()].sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
}

/** The breakdown's colours: the top five categories, then All Others; the detail page cycles through them. */
export const BREAKDOWN_COLORS = ['#575cf0', '#8bc34a', '#d4a937', '#b83f3f', '#4248c9', '#8a90f5'] as const;

export const colorAt = (index: number) => BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length]!;

export interface Slice extends CategorySpending {
  color: string;
}

export interface SpendingBreakdown {
  total: number;
  /** The top categories, and "All Others" for the rest. */
  slices: Slice[];
}

/** Spending Breakdown: the total and the top `top` categories, the rest as "All Others". */
export function breakdown(all: CategorySpending[], top = 5): SpendingBreakdown {
  const slices: Slice[] = all.slice(0, top).map((c, i) => ({ ...c, color: BREAKDOWN_COLORS[i]! }));
  const others = all.slice(top).reduce((sum, c) => sum + c.spent, 0);
  if (others > 0) slices.push({ id: 'others', name: 'All Others', spent: others, color: BREAKDOWN_COLORS[top]! });
  return { total: all.reduce((sum, c) => sum + c.spent, 0), slices };
}

/** A month view's Spending Breakdown (Home's "Spent"). */
export function spendingBreakdown(view: BudgetMonthDto, top = 5): SpendingBreakdown {
  return breakdown(spendingByCategory(view), top);
}

/** "18%", or "< 1%" for a share that rounds to nothing. */
export function percentOf(part: number, total: number): string {
  if (total <= 0) return '0%';
  const percent = Math.round((part / total) * 100);
  return percent === 0 && part > 0 ? '< 1%' : `${percent}%`;
}

export interface MonthTotals {
  month: string;
  /** Inflows to Ready to Assign. */
  income: number;
  spending: number;
}

export const monthTotals = (month: ReportMonthDto): MonthTotals => ({
  month: month.month,
  income: month.income,
  spending: month.spending.reduce((sum, c) => sum + c.amount, 0),
});

/**
 * Income vs. Spending: the report's months, without the empty ones before the budget started (keeping the last
 * month), and the sentence above the chart from the averages of those months.
 */
export function incomeVsSpending(
  months: ReportMonthDto[],
  startMonth: string,
): { totals: MonthTotals[]; summary: string | null } {
  const all = months.map(monthTotals);
  const first = all.findIndex((m, i) => m.month >= startMonth || m.income > 0 || m.spending > 0 || i === all.length - 1);
  const totals = all.slice(Math.max(0, first));
  const income = totals.reduce((sum, m) => sum + m.income, 0);
  const spending = totals.reduce((sum, m) => sum + m.spending, 0);
  if (income === 0 && spending === 0) return { totals, summary: null };
  const summary =
    spending > income
      ? 'On average, you’re spending more than you make.'
      : 'On average, you’re making more than you spend.';
  return { totals, summary };
}

/** Net Worth and Age of Money chart only the months from the budget's start (at least the last one). */
export function sinceStart(months: ReportMonthDto[], startMonth: string): ReportMonthDto[] {
  const since = months.filter((m) => m.month >= startMonth);
  return since.length > 0 ? since : months.slice(-1);
}

/** The months a report covers: the `count` months up to `current`. */
export function lastMonths(current: string, count: number): { from: string; to: string } {
  return { from: addMonths(current, 1 - count), to: current };
}

/** The Spending Breakdown's presets. */
export const PRESETS = [
  { value: 'last3', label: 'Last 3 Months' },
  { value: 'last6', label: 'Last 6 Months' },
  { value: 'year', label: 'This Year' },
] as const;

export type Preset = (typeof PRESETS)[number]['value'];

export function isPreset(value: unknown): value is Preset {
  return PRESETS.some((preset) => preset.value === value);
}

/** A preset's months, up to `current`. */
export function presetRange(preset: Preset, current: string): { from: string; to: string } {
  if (preset === 'year') return { from: `${current.slice(0, 4)}-01`, to: current };
  return lastMonths(current, preset === 'last3' ? 3 : 6);
}

/** "Oct 2026–Dec 2026", or "Dec 2026" for one month. */
export function rangeLabel({ from, to }: { from: string; to: string }): string {
  return from === to ? formatMonthShort(to) : `${formatMonthShort(from)}–${formatMonthShort(to)}`;
}

/** The dates of `from` … `to` for Spending's From and To filters. */
export function dateRange({ from, to }: { from: string; to: string }): { from: string; to: string } {
  return { from: `${from}-01`, to: `${to}-${String(daysInMonth(to)).padStart(2, '0')}` };
}

/** A chart's top line: the largest value rounded up to a round amount (whole złoty, at least 1). */
export function chartMax(values: number[]): number {
  const max = Math.max(0, ...values);
  if (max <= 0) return 100;
  const zl = max / 100;
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(zl)) - 1);
  return Math.ceil(zl / magnitude) * magnitude * 100;
}

/** A chart's axis label: "37K zł", "0K zł", "500 zł". */
export function axisLabel(minor: number): string {
  const zl = minor / 100;
  if (zl === 0) return '0K zł';
  if (Math.abs(zl) < 1000) return `${Math.round(zl)} zł`;
  return `${Math.round(zl / 1000)}K zł`;
}
