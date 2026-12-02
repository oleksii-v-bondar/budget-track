import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { BudgetCategoryDto, BudgetMonthDto } from '../../shared/api/budget';
import { formatExpression, OPERATORS } from '../lib/amount-expression';
import { api, unwrap } from '../lib/api';
import { useCommand } from '../lib/commands';
import { formErrorsOf } from '../lib/form-errors';
import { formatMoney } from '../lib/format';
import { useOnline } from '../lib/online';
import { useHideChrome } from '../shell/chrome';
import { keypadKey, useAmountExpression } from '../ui/amount-keypad';
import { cx } from '../ui/cx';
import {
  ArrowRightIcon,
  BackspaceIcon,
  BoltIcon,
  ClearCircleIcon,
  EqualsIcon,
  MinusIcon,
  MoreIcon,
  PlusIcon,
  SnoozeIcon,
} from '../ui/icons';
import { findCategory } from './view-model';

/** A blinking caret after the value being typed. */
function Caret() {
  return <span aria-hidden="true" className="ml-px inline-block h-5 w-0.5 translate-y-0.5 animate-caret bg-link" />;
}

/**
 * The Plan's inline assign mode (YNAB's): which category the docked keypad edits and what is typed. Tapping another
 * category saves the typed amount (if it changed) and moves the editor there; done saves and leaves, cancel leaves.
 */
export function useAssignMode(view: BudgetMonthDto | undefined) {
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const category = view && categoryId ? findCategory(view, categoryId) : null;
  const input = useAmountExpression(category?.assigned ?? 0);
  const assign = useCommand(({ id, amount }: { id: string; amount: number }) =>
    unwrap(
      api.api.budget[':month'].assignments[':categoryId'].$put({
        param: { month: view!.month, categoryId: id },
        json: { amount },
      }),
    ),
  );

  /** Sends what was typed for the current category, if it changed; calls `then` once it is saved. */
  const commit = (then?: () => void) => {
    if (!category || !input.result.ok || input.result.value === category.assigned) {
      then?.();
      return;
    }
    assign.mutate({ id: category.id, amount: input.result.value }, { onSuccess: then });
  };
  const exit = () => {
    setCategoryId(null);
    assign.reset();
  };

  return {
    category,
    input,
    assign,
    /** Starts assign mode on a category, or moves it there (saving the last one). */
    start: (id: string) => {
      if (id === categoryId) return;
      commit();
      const next = view && findCategory(view, id);
      if (!next) return;
      setCategoryId(id);
      input.reset(next.assigned);
    },
    done: () => commit(exit),
    cancel: exit,
    /** What the active row shows as its Assigned: the money, or the calculation being typed, with a caret. */
    editor: (category && (
      <>
        {input.fresh && input.result.ok ? formatMoney(input.result.value) : formatExpression(input.expression) || '0'}
        <Caret />
      </>
    )) as ReactNode,
  };
}

export type AssignMode = ReturnType<typeof useAssignMode>;

/** The keypad's keys in reading order: `name` is the accessible name. */
const KEYS: { key: string; name: string; label?: ReactNode; tone?: 'op' | 'muted' }[] = [
  { key: '7', name: '7' },
  { key: '8', name: '8' },
  { key: '9', name: '9' },
  { key: OPERATORS.subtract, name: 'Minus', label: <MinusIcon className="size-7" />, tone: 'op' },
  { key: '4', name: '4' },
  { key: '5', name: '5' },
  { key: '6', name: '6' },
  { key: OPERATORS.add, name: 'Plus', label: <PlusIcon className="size-7" />, tone: 'op' },
  { key: '1', name: '1' },
  { key: '2', name: '2' },
  { key: '3', name: '3' },
  { key: '=', name: 'Equals', label: <EqualsIcon className="size-7" />, tone: 'op' },
  { key: 'Escape', name: 'Cancel', label: <ClearCircleIcon className="size-7" />, tone: 'muted' },
  { key: '0', name: '0' },
  { key: 'Backspace', name: 'Delete', label: <BackspaceIcon className="size-7" />, tone: 'op' },
];

const ACTION =
  'flex h-12 w-full items-center justify-center rounded-2xl bg-white/10 text-muted hover:bg-white/15 disabled:opacity-50';

interface AssignPanelProps {
  view: BudgetMonthDto;
  mode: AssignMode;
  category: BudgetCategoryDto;
  onAutoAssign: () => void;
  onMoveMoney: () => void;
  onDetails: () => void;
}

/**
 * The docked panel of assign mode, in place of the tab bar: Auto-Assign, Move Money and Details; "Assign X more to
 * reach your target" (tap: type that amount); snooze for this month; and a calculator keypad (7 8 9 − / 4 5 6 + /
 * 1 2 3 = / ⊗ 0 ⌫ done). A hardware keyboard works too, × ÷ and the decimal comma included.
 */
export function AssignPanel({ view, mode, category, onAutoAssign, onMoveMoney, onDetails }: AssignPanelProps) {
  const { input, assign } = mode;
  const online = useOnline();
  const panel = useRef<HTMLDivElement>(null);
  const evaluation = category.targetEvaluation;
  const target = category.target;
  const snoozed = target?.snoozedMonth === view.month;
  const snooze = useCommand((on: boolean) => {
    const id = { param: { id: category.id } };
    return on
      ? unwrap(api.api.categories[':id'].target.snooze.$post({ ...id, json: { month: view.month } }))
      : unwrap(api.api.categories[':id'].target.snooze.$delete(id));
  });
  const errors = formErrorsOf(assign.error ?? snooze.error, []);
  const canDone = input.result.ok && !assign.isPending && online;
  useHideChrome(true);

  const press = (key: string) => {
    if (key === 'Escape') mode.cancel();
    else if (key === 'Enter') {
      if (canDone) mode.done();
    } else if (key === '=') {
      if (input.result.ok) input.reset(input.result.value);
    } else input.press(key);
  };
  const pressRef = useRef(press);
  useEffect(() => {
    pressRef.current = press;
  });

  // Typing on a hardware keyboard edits the amount, unless a sheet is open or a field has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (document.querySelector('[role="dialog"]') || target.closest('input, textarea, select')) return;
      const key = event.key === 'Escape' || event.key === '=' ? event.key : keypadKey(event.key);
      if (key === null || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      pressRef.current(key);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Toasts (Undo) show above the panel rather than over the keypad.
  useEffect(() => {
    const height = panel.current?.offsetHeight ?? 0;
    document.documentElement.style.setProperty('--toast-bottom', `${height + 8}px`);
    return () => {
      document.documentElement.style.removeProperty('--toast-bottom');
    };
  }, []);

  // Keep the row being edited in sight above the panel.
  useEffect(() => {
    const row = document.querySelector('[data-active]');
    const top = panel.current?.getBoundingClientRect().top;
    // Nothing to do before layout (or without one, as in tests).
    if (!row || top === undefined || top <= 0) return;
    const { bottom } = row.getBoundingClientRect();
    if (bottom > top - 8) window.scrollBy({ top: bottom - top + 24, behavior: 'smooth' });
  }, [category.id]);

  const toGo = evaluation && !evaluation.snoozed ? evaluation.underfunded : 0;
  return (
    <div
      ref={panel}
      role="group"
      aria-label={`Assign to ${category.name}`}
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] bg-[#232436] px-2 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_32px_rgb(0_0_0/0.45)]"
    >
      <div className="grid grid-cols-3 gap-2 px-1">
        {[
          { label: 'Auto-Assign', icon: <BoltIcon className="size-6" />, onClick: onAutoAssign },
          { label: 'Move Money', icon: <ArrowRightIcon className="size-6" />, onClick: onMoveMoney },
          { label: 'Details', icon: <MoreIcon className="size-6" />, onClick: onDetails },
        ].map(({ label, icon, onClick }) => (
          <button key={label} type="button" aria-haspopup="dialog" onClick={onClick} className="flex flex-col items-center gap-1">
            <span className={ACTION}>{icon}</span>
            <span className="text-[13px] text-muted">{label}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2 px-1">
        {toGo > 0 ? (
          <button
            type="button"
            onClick={() => input.reset(category.assigned + toGo)}
            className="min-h-10 min-w-0 flex-1 truncate rounded-full bg-brand-light px-3 text-[14.5px] text-link"
          >
            Assign {formatMoney(toGo)} more to reach your target
          </button>
        ) : (
          <p className="flex min-h-10 min-w-0 flex-1 items-center truncate px-3 text-[15px] text-muted">
            {evaluation && (snoozed ? 'Target snoozed this month' : 'Target met this month')}
          </p>
        )}
        <button
          type="button"
          aria-label={snoozed ? 'Unsnooze target' : 'Snooze target this month'}
          aria-pressed={snoozed}
          disabled={!target || !online || snooze.isPending}
          onClick={() => snooze.mutate(!snoozed)}
          className={cx(
            'flex min-h-10 w-[3.25rem] shrink-0 items-center justify-center rounded-full disabled:opacity-40',
            snoozed ? 'bg-brand-light text-link' : 'bg-white/10 text-muted',
          )}
        >
          <SnoozeIcon className="size-5" />
        </button>
      </div>
      {(errors.form || !input.result.ok) && (
        <p role="alert" className="px-3 pt-1 text-sm text-red-400">
          {errors.form ?? (input.result.ok ? null : input.result.error)}
        </p>
      )}
      <div className="mt-1 grid grid-cols-4">
        {KEYS.map(({ key, name, label, tone }) => (
          <button
            key={key}
            type="button"
            aria-label={name}
            onClick={() => press(key)}
            className={cx(
              'flex h-[3.4rem] items-center justify-center rounded-2xl text-[28px] active:bg-white/10',
              tone === 'op' ? 'text-link' : tone === 'muted' ? 'text-muted' : 'text-white',
            )}
          >
            {label ?? key}
          </button>
        ))}
        <div className="flex items-center justify-center px-1">
          <button
            type="button"
            disabled={!canDone}
            aria-busy={assign.isPending || undefined}
            title={online ? undefined : "You're offline"}
            onClick={() => press('Enter')}
            className="h-11 w-full rounded-full bg-brand text-[19px] font-semibold text-white disabled:bg-zero disabled:text-muted"
          >
            done
          </button>
        </div>
      </div>
    </div>
  );
}
