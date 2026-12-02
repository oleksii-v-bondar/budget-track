import { useQuery } from '@tanstack/react-query';
import { Link, type LinkProps } from '@tanstack/react-router';
import { type ComponentType, type ReactNode, type SVGProps, useEffect, useId, useState } from 'react';
import { addMonths } from '../../engine/dates';
import type { BudgetMonthDto } from '../../shared/api/budget';
import { budgetMonthQuery } from '../budget/budget-api';
import { rtaTone } from '../budget/view-model';
import { formatMoney, formatMonth } from '../lib/format';
import { spendingBreakdown } from '../reflect/reflect-model';
import { cx } from '../ui/cx';
import { ChevronDownIcon, ChevronRightIcon, PieIcon, PlanIcon } from '../ui/icons';
import { LoadError, Loading } from '../ui/load-state';
import { useAttention } from './attention';
import { HomeMenu } from './home-menu';
import { ClockIcon, NoteMoneyIcon, TargetIcon } from './icons';

/** The plan's name: there's one plan, and no owner's name to put in it. */
export const PLAN_NAME = 'My Plan';

/** True once the page has scrolled past `offset` pixels (the large title collapses into the top bar). */
function useScrolled(offset = 48): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > offset);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [offset]);
  return scrolled;
}

/** The top bar: "…" on the right, and the plan's name in the middle once the large title has scrolled away. */
function TopBar() {
  const scrolled = useScrolled();
  return (
    <div
      className={cx(
        'sticky top-0 z-20 grid grid-cols-[1fr_auto_1fr] items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 transition-colors',
        scrolled && 'bg-page/70 backdrop-blur-xl',
      )}
    >
      <span />
      <span
        aria-hidden="true"
        className={cx('text-[17px] font-semibold transition-opacity', scrolled ? 'opacity-100' : 'opacity-0')}
      >
        {PLAN_NAME}
      </span>
      <div className="flex justify-end">
        <HomeMenu />
      </div>
    </div>
  );
}

/** A small indigo pill that does the row's job ([Review], [Cover], [Assign]). */
const ACTION =
  'inline-flex h-9 shrink-0 items-center rounded-full bg-brand-light px-3.5 text-base font-semibold text-brand hover:bg-brand-light/70';

const COUNT =
  'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 font-semibold whitespace-nowrap tabular-nums';

const RTA_PILL = { green: 'bg-lime-dark text-white', red: 'bg-red-900 text-red-100', grey: 'bg-zero text-white' };

function WelcomeRow({ badge, label, action }: { badge: ReactNode; label: string; action: ReactNode }) {
  return (
    <li className="flex min-h-13 items-center gap-2 rounded-2xl bg-white/5 py-2 pr-2 pl-3">
      {badge}
      <span className="min-w-0 flex-1 truncate text-base">{label}</span>
      {action}
    </li>
  );
}

/** "Welcome home": what to do now, each with a button that goes there. */
function WelcomeCard({ review, overspent, rta }: { review: number; overspent: number; rta: number }) {
  const todo = review > 0 || overspent > 0 || rta !== 0;
  return (
    <section aria-labelledby="welcome-title" className="mx-4 rounded-3xl bg-page/75 p-2.5 ring-1 ring-white/5 backdrop-blur">
      <h2 id="welcome-title" className="px-3 pt-3 text-xl font-semibold">
        Welcome home
      </h2>
      <p className="px-3 pt-1 pb-1.5 text-[17px] text-gray-300">
        {todo ? 'Just a few things to do' : 'You’re all caught up.'}
      </p>
      {todo && (
        <ul className="mt-3 flex flex-col gap-2">
          {review > 0 && (
            <WelcomeRow
              badge={<span className={cx(COUNT, 'bg-brand-light text-base text-indigo-200')}>{review}</span>}
              label={review === 1 ? 'New transaction' : 'New transactions'}
              action={
                // Spending's card-stack review; `href` wins over `to` while /review isn't in this branch's router.
                <Link to="." href="/review" className={ACTION}>
                  Review
                </Link>
              }
            />
          )}
          {overspent > 0 && (
            <WelcomeRow
              badge={<span className={cx(COUNT, 'bg-red-900 text-base text-red-100')}>{overspent}</span>}
              label={overspent === 1 ? 'Overspent category' : 'Overspent categories'}
              action={
                <Link to="/budget" search={{ filter: 'overspent' }} className={ACTION}>
                  Cover
                </Link>
              }
            />
          )}
          {rta !== 0 && (
            <WelcomeRow
              badge={
                <span data-testid="home-rta" className={cx(COUNT, 'text-[15px]', RTA_PILL[rtaTone(rta)])}>
                  {formatMoney(rta)}
                </span>
              }
              label={rta > 0 ? 'Ready to assign' : 'Assigned too much'}
              action={
                <Link to="/budget" className={ACTION}>
                  Assign
                </Link>
              }
            />
          )}
        </ul>
      )}
    </section>
  );
}

/** A section card with a "⌄ Title" header that folds it away. */
function Collapsible({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section aria-labelledby={id} className="mx-4 rounded-3xl bg-surface p-4">
      <h2 id={id}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 w-full items-center gap-2 px-1 text-left text-xl font-semibold"
        >
          <ChevronDownIcon className={cx('size-5 transition-transform', !open && '-rotate-90')} />
          {title}
        </button>
      </h2>
      {open && <div className="mt-2">{children}</div>}
    </section>
  );
}

export interface MonthSummary {
  /** What the targets need this month. */
  targets: number;
  /** What they still need. */
  underfunded: number;
  assigned: number;
  spent: number;
}

/** The month's Summary: the visible categories' targets and what they still need, what's assigned and spent. */
export function monthSummary(view: BudgetMonthDto): MonthSummary {
  const categories = view.groups.filter((g) => !g.hidden).flatMap((g) => g.categories.filter((c) => !c.hidden));
  return {
    targets: categories.reduce((sum, c) => sum + (c.targetEvaluation?.need ?? 0), 0),
    underfunded: categories.reduce((sum, c) => sum + (c.targetEvaluation?.underfunded ?? 0), 0),
    assigned: view.rta.assignedThisMonth,
    spent: spendingBreakdown(view).total,
  };
}

function SummaryTile({
  icon: Icon,
  label,
  amount,
  ...link
}: { icon: ComponentType<SVGProps<SVGSVGElement>>; label: string; amount: number } & LinkProps) {
  return (
    <Link {...link} className="flex flex-col rounded-2xl bg-raised p-4 hover:bg-white/10">
      <span className="flex items-start justify-between">
        <Icon className="size-8 text-brand" />
        <ChevronRightIcon className="size-5 text-muted" />
      </span>
      <span className="mt-4 text-[15px] text-gray-300">{label}</span>
      <span className="text-xl font-bold tabular-nums">{formatMoney(amount)}</span>
    </Link>
  );
}

/** "⌄ December Summary": four tiles, each opening where its figure comes from. */
function SummarySection({ view }: { view: BudgetMonthDto }) {
  const summary = monthSummary(view);
  return (
    <Collapsible title={`${formatMonth(view.month).split(' ')[0]} Summary`}>
      <div className="grid grid-cols-2 gap-3">
        <SummaryTile icon={TargetIcon} label="Total Targets" amount={summary.targets} to="/budget" />
        <SummaryTile
          icon={PieIcon}
          label="Underfunded"
          amount={summary.underfunded}
          to="/budget"
          search={{ filter: 'underfunded' }}
        />
        <SummaryTile icon={PlanIcon} label="Assigned" amount={summary.assigned} to="/budget" />
        <SummaryTile
          icon={NoteMoneyIcon}
          label="Spent"
          amount={summary.spent}
          to="/reflect/breakdown"
          search={{ month: view.month }}
        />
      </div>
    </Collapsible>
  );
}

/** A following month with what's assigned in it; the next one follows while later months hold assignments. */
function FutureMonth({ month, first = false }: { month: string; first?: boolean }) {
  const { data } = useQuery(budgetMonthQuery(month));
  if (!data) return null;
  const assigned = data.rta.assignedThisMonth;
  return (
    <>
      {(first || assigned !== 0) && (
        <li>
          <Link
            to="/budget"
            search={{ month }}
            className="flex min-h-14 items-center gap-3 rounded-2xl bg-raised px-4 hover:bg-white/10"
          >
            <ClockIcon className="size-6 text-brand" />
            <span className="flex-1 text-[17px] font-semibold">{formatMonth(month).split(' ')[0]}</span>
            <span className="text-[17px] tabular-nums">{formatMoney(assigned)}</span>
            <ChevronRightIcon className="size-5 text-muted" />
          </Link>
        </li>
      )}
      {data.rta.assignedFuture !== 0 && month < data.lastMonth && <FutureMonth month={addMonths(month, 1)} />}
    </>
  );
}

/**
 * Home, as in YNAB's app: the plan's name over a green-to-indigo gradient, what to do now (review, cover, assign),
 * the month's summary and what's already assigned in the months ahead.
 */
export function HomeScreen() {
  const { month, budget, accounts, review, overspent } = useAttention();
  let content;
  if (budget.isError || accounts.isError) {
    const retry = () => void Promise.all([budget.refetch(), accounts.refetch()]);
    content = <LoadError error={budget.error ?? accounts.error} onRetry={retry} />;
  } else if (!budget.data || !accounts.data) {
    content = <Loading />;
  } else {
    content = (
      <div className="flex flex-col gap-4">
        <WelcomeCard review={review} overspent={overspent} rta={budget.data.rta.readyToAssign} />
        <SummarySection view={budget.data} />
        <Collapsible title="Assigned in Future Months">
          <ul aria-label="Assigned in future months" className="flex flex-col gap-2">
            <FutureMonth month={addMonths(month, 1)} first />
          </ul>
        </Collapsible>
      </div>
    );
  }
  return (
    <div className="relative isolate">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[30rem] bg-[linear-gradient(105deg,#3b2a9e_0%,#2b55a8_48%,#11a05a_100%)]"
      >
        <div className="absolute inset-0 bg-linear-to-b from-transparent from-25% to-page" />
      </div>
      <TopBar />
      <h1 className="px-6 pt-3 pb-5 text-[34px] leading-tight font-bold tracking-tight">{PLAN_NAME}</h1>
      {content}
    </div>
  );
}
