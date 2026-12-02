import type { BudgetCategoryDto, BudgetGroupDto, BudgetMonthDto } from '../../shared/api/budget';
import { countWeekdayInMonth, daysInMonth } from '../../engine/dates';
import type { TargetDto } from '../../shared/api/targets';
import { formatMoney } from '../lib/format';

export type RtaTone = 'green' | 'red' | 'grey';

/** Spec §11: the Ready to Assign banner is green above 0, red below and grey at 0. */
export function rtaTone(readyToAssign: number): RtaTone {
  if (readyToAssign > 0) return 'green';
  return readyToAssign < 0 ? 'red' : 'grey';
}

export interface CategoryHint {
  text: string;
  tone: 'bad' | 'warn' | 'good' | 'muted';
}

/** Text colours of the hint tones. */
export const HINT_TONES: Record<CategoryHint['tone'], string> = {
  bad: 'text-red-400',
  warn: 'text-yellow-400',
  good: 'text-lime',
  muted: 'text-muted',
};

/**
 * The line under a category's name: what needs doing first (Uncategorized activity, overspending, then the target),
 * else how the target stands, else a card's "Need X to pay in full" (unless `cardNeed: false`, for the category
 * sheet, which always shows it). Null when there is nothing to say.
 */
export function categoryHint(category: BudgetCategoryDto, { cardNeed = true } = {}): CategoryHint | null {
  // Money can't be moved to Uncategorized (spec §3): its transactions need categories instead.
  if (category.kind === 'uncategorized' && category.activity !== 0) {
    return { text: 'Give these transactions a category', tone: 'warn' };
  }
  if (category.cashOverspent > 0) return { text: 'Overspent: move money to cover it', tone: 'bad' };
  if (category.creditOverspent > 0) return { text: 'Overspent on credit', tone: 'warn' };
  const evaluation = category.targetEvaluation;
  if (evaluation) {
    if (evaluation.snoozed) return { text: 'Target snoozed this month', tone: 'muted' };
    if (evaluation.incomplete) {
      const missing = category.target?.debtMode === 'payoff_by_date' ? 'APR' : 'minimum payment';
      return { text: `Add the account's ${missing} to finish this target`, tone: 'warn' };
    }
    if (evaluation.underfunded > 0) {
      return { text: `${formatMoney(evaluation.underfunded)} more needed this month`, tone: 'warn' };
    }
    if (evaluation.overfunded) return { text: 'Funded, with more than the target needs', tone: 'good' };
    if (evaluation.need > 0) return { text: 'Funded', tone: 'good' };
    return { text: evaluation.progress >= 1 ? 'Target reached' : 'Nothing needed this month', tone: 'muted' };
  }
  if (cardNeed && category.needToPayInFull !== null && category.needToPayInFull > 0) {
    return { text: `Need ${formatMoney(category.needToPayInFull)} to pay in full`, tone: 'muted' };
  }
  return null;
}

/** A budget row's progress bar and status line (YNAB's iOS app). */
export interface CategoryStatus {
  /** The line under the bar; null when there is nothing to say. */
  text: string | null;
  tone: CategoryHint['tone'];
  /** The bar's colour; `empty` shows only the track. */
  bar: 'lime' | 'yellow' | 'red' | 'empty';
  /** How much of the bar is filled, 0..1. */
  filled: number;
  /** How much of the filled part was spent (drawn hollow), 0..1. */
  spent: number;
  /** The bar's segments: one per week of the month for a weekly target, else 1. */
  segments: number;
}

const fraction = (part: number, whole: number) => (whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0);

/** "1st", "2nd", "3rd", "4th", … "21st". */
export function ordinal(day: number): string {
  const tens = day % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${suffix}`;
}

/**
 * When an underfunded target's money is due, for its status line: a monthly target "by the 19th" (its due day, or the
 * month's last day), anything else "this month".
 */
function neededBy(target: TargetDto | null, month: string): string {
  if (target?.kind !== 'spending' || target.cadence !== 'monthly') return 'this month';
  const last = daysInMonth(month);
  return `by the ${ordinal(Math.min(target.dueDayOfMonth ?? last, last))}`;
}

/** One bar segment per week of the month for a weekly target (its weekday's occurrences), else one. */
export function barSegments(target: TargetDto | null, month: string): number {
  if (target?.kind !== 'spending' || target.cadence !== 'weekly') return 1;
  return countWeekdayInMonth(month, target.dueWeekday ?? 0);
}

/**
 * A budget row's status in `month` from the month's numbers, in YNAB's words: what needs doing first (Uncategorized
 * activity, "Overspent. 0,01 zł of 0,00 zł", an unfinished target, "5,00 zł more needed by the 19th", a card to pay),
 * then how the money stands: "Funded", "Funded. Spent X of Y" or "Fully Spent". The bar shows the funding, with the
 * part already spent hollow, in one segment per week for a weekly target.
 */
export function categoryStatus(category: BudgetCategoryDto, month: string): CategoryStatus {
  const { available, activity, targetEvaluation: evaluation } = category;
  const spentSoFar = Math.max(0, -activity);
  // What the month had to spend: Available plus what is already gone.
  const funds = available + spentSoFar;
  const spent = fraction(spentSoFar, funds);
  const segments = barSegments(category.target, month);
  const status = (text: string | null, tone: CategoryHint['tone'], bar: CategoryStatus['bar'], filled: number) => ({
    text,
    tone,
    bar,
    filled,
    spent: bar === 'lime' ? spent : 0,
    segments,
  });

  if (category.kind === 'uncategorized') {
    return status(
      activity !== 0 ? 'Give these transactions a category' : null,
      'warn',
      available < 0 ? 'red' : 'empty',
      1,
    );
  }
  if (category.cashOverspent > 0) {
    return status(`Overspent. ${formatMoney(spentSoFar)} of ${formatMoney(Math.max(0, funds))}`, 'muted', 'red', 1);
  }
  if (category.creditOverspent > 0) return status('Overspent on credit', 'warn', 'yellow', 1);
  if (evaluation?.incomplete) return status(categoryHint(category)!.text, 'warn', 'yellow', evaluation.progress);
  if (evaluation && evaluation.underfunded > 0) {
    const text = `${formatMoney(evaluation.underfunded)} more needed ${neededBy(category.target, month)}`;
    return status(text, 'muted', 'yellow', evaluation.progress);
  }
  if (category.needToPayInFull !== null && category.needToPayInFull > 0) {
    const need = category.needToPayInFull;
    return status(`Need ${formatMoney(need)} to pay in full`, 'muted', 'lime', fraction(available, available + need));
  }
  if (evaluation?.snoozed) return status('Target snoozed this month', 'muted', funds > 0 ? 'lime' : 'empty', 1);
  if (funds <= 0) {
    if (evaluation) return status(categoryHint(category)!.text, 'muted', 'empty', 0);
    return status(null, 'muted', 'empty', 0);
  }
  if (available <= 0) return status('Fully Spent', 'muted', 'lime', 1);
  if (spentSoFar > 0)
    return status(`Funded. Spent ${formatMoney(spentSoFar)} of ${formatMoney(funds)}`, 'muted', 'lime', 1);
  return status('Funded', 'muted', 'lime', 1);
}

/** A stretch of a row's bar: spent (hollow), funded (solid) or still empty (the grey track). */
export interface BarPiece {
  kind: 'spent' | 'funded' | 'empty';
  /** Its share of the bar's width, 0..1. */
  size: number;
}

/**
 * The bar as YNAB draws it: separate rounded pieces with small gaps, split where the spent, funded and empty parts
 * meet and at every week boundary of a segmented bar.
 */
export function barPieces({ filled, spent, segments, bar }: CategoryStatus): BarPiece[] {
  const funded = bar === 'empty' ? 0 : filled;
  const spentEnd = funded * spent;
  const cuts = new Set([0, 1, spentEnd, funded]);
  for (let i = 1; i < segments; i++) cuts.add(i / segments);
  const points = [...cuts].filter((cut) => cut >= 0 && cut <= 1).sort((a, b) => a - b);
  const pieces: BarPiece[] = [];
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1]!, points[i]!];
    if (to - from < 1e-9) continue;
    const kind = to <= spentEnd + 1e-9 ? 'spent' : to <= funded + 1e-9 ? 'funded' : 'empty';
    pieces.push({ kind, size: to - from });
  }
  return pieces;
}

/** The category with this id in the month view (Uncategorized included), or null once it is gone. */
export function findCategory(view: BudgetMonthDto, id: string): BudgetCategoryDto | null {
  if (view.uncategorized?.id === id) return view.uncategorized;
  for (const group of view.groups) {
    const found = group.categories.find((category) => category.id === id);
    if (found) return found;
  }
  return null;
}

/** A hidden category, listed with its group at the bottom of the budget. */
export interface HiddenCategory {
  category: BudgetCategoryDto;
  groupName: string;
}

/**
 * Splits the month view into what the budget lists (visible categories of visible groups; an empty group only if it
 * is the user's own, not the app's empty Credit Card or Debt Payments group) and the "Hidden categories" section
 * (hidden categories, and every category of a hidden group).
 */
export function splitHidden(view: BudgetMonthDto): { groups: BudgetGroupDto[]; hidden: HiddenCategory[] } {
  const groups: BudgetGroupDto[] = [];
  const hidden: HiddenCategory[] = [];
  for (const group of view.groups) {
    for (const category of group.categories) {
      if (group.hidden || category.hidden) hidden.push({ category, groupName: group.name });
    }
    if (group.hidden || (group.kind !== 'normal' && group.categories.length === 0)) continue;
    groups.push({ ...group, categories: group.categories.filter((c) => !c.hidden) });
  }
  return { groups, hidden };
}
