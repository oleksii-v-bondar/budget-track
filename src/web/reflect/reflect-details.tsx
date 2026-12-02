import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { addMonths, monthRange } from '../../engine/dates';
import { formatMoney, formatMonth, thisMonth } from '../lib/format';
import { BackLink, ScreenHeader } from '../shell/screen-header';
import { cx } from '../ui/cx';
import { SegmentedControl } from '../ui/field';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon } from '../ui/icons';
import { Sheet } from '../ui/sheet';
import {
  colorAt,
  dateRange,
  isPreset,
  lastMonths,
  percentOf,
  type Preset,
  PRESETS,
  presetRange,
  rangeLabel,
  reportSpending,
  sinceStart,
} from './reflect-model';
import {
  AgeOfMoneyChart,
  AgeOfMoneyValue,
  CARD,
  NetWorthChart,
  NetWorthFigures,
  ReportFrame,
  StackedBar,
} from './reflect-screen';

/** The Spending Breakdown page's search: one month (`?month=`, default this month) or a preset (`?preset=`). */
export interface BreakdownSearch {
  month?: string;
  preset?: Preset;
}

/** The router's check of the Spending Breakdown's search. */
export function breakdownSearch(search: Record<string, unknown>): BreakdownSearch {
  if (isPreset(search.preset)) return { preset: search.preset };
  return typeof search.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month) ? { month: search.month } : {};
}

/** A detail page's top bar: back to Reflect and the title in the middle. */
function DetailHeader({ title }: { title: string }) {
  return (
    <ScreenHeader
      left={<BackLink to="/reflect" label="Reflect" />}
      center={<h1 className="text-[17px] font-semibold whitespace-nowrap">{title}</h1>}
    />
  );
}

const PICKER_OPTION =
  'flex min-h-12 w-full items-center justify-between px-4 text-left text-[17px] hover:bg-white/5 aria-[current=true]:font-semibold';

/** A list of choices in a sheet, the chosen one ticked. */
function Picker<T extends string>({
  title,
  open,
  options,
  value,
  onClose,
  onPick,
}: {
  title: string;
  open: boolean;
  options: { value: T; label: string }[];
  value: T | undefined;
  onClose: () => void;
  onPick: (value: T) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <ul aria-label={title} className="-mx-4 -mt-4 divide-y divide-line">
        {options.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              aria-current={option.value === value}
              className={PICKER_OPTION}
              onClick={() => {
                onClose();
                onPick(option.value);
              }}
            >
              {option.label}
              {option.value === value && <CheckIcon className="text-brand" />}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/**
 * Spending Breakdown: one month's or a preset's spending (Last 3 Months, Last 6 Months, This Year), its total and
 * bar, and every category with its share; a category opens its transactions of the range.
 */
export function BreakdownScreen() {
  const search: BreakdownSearch = useSearch({ from: '/app/reflect/breakdown' });
  const navigate = useNavigate();
  const [current] = useState(thisMonth);
  const [picking, setPicking] = useState(false);
  const mode = search.preset ? 'preset' : 'month';
  const month = search.month ?? current;
  const range = search.preset ? presetRange(search.preset, current) : { from: month, to: month };
  const go = (next: BreakdownSearch) => void navigate({ to: '/reflect/breakdown', search: next, replace: true });

  return (
    <ReportFrame header={<DetailHeader title="Spending Breakdown" />} range={range}>
      {({ months, startMonth }) => {
        const categories = reportSpending(months).map((c, i) => ({ ...c, color: colorAt(i) }));
        const total = categories.reduce((sum, c) => sum + c.spent, 0);
        // The last 12 months, and back to the plan's start.
        const yearAgo = addMonths(current, -11);
        const first = startMonth < yearAgo ? startMonth : yearAgo;
        const monthOptions = monthRange(first, current)
          .reverse()
          .map((m) => ({ value: m, label: formatMonth(m) }));
        const pickerLabel = search.preset
          ? PRESETS.find((p) => p.value === search.preset)!.label
          : formatMonth(month);
        const filter = dateRange(range);
        return (
          <div className="flex flex-col gap-4">
            <div className="px-4">
              <SegmentedControl
                label="Range"
                value={mode}
                options={[
                  { value: 'month', label: 'Month' },
                  { value: 'preset', label: 'Preset' },
                ]}
                onChange={(next) => go(next === 'month' ? {} : { preset: 'last3' })}
              />
            </div>
            <section aria-label="Total Spending" className={cx(CARD, 'flex flex-col items-center text-center')}>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setPicking(true)}
                className="flex min-h-11 items-center gap-2 rounded-full bg-raised px-5 text-[17px] font-semibold text-brand hover:bg-white/10"
              >
                {pickerLabel}
                <ChevronDownIcon className="size-5" />
              </button>
              <p className="mt-3 text-[17px] text-gray-300">{search.preset ? rangeLabel(range) : 'Total Spending'}</p>
              <p className="text-[40px] leading-tight font-bold tabular-nums" data-testid="breakdown-total">
                {formatMoney(total)}
              </p>
              <div className="mt-3 w-full">
                {total > 0 ? (
                  <StackedBar slices={categories} total={total} />
                ) : (
                  <p className="text-muted">No spending in this range.</p>
                )}
              </div>
            </section>
            {categories.length > 0 && (
              <section aria-labelledby="categories-title">
                <h2 id="categories-title" className="px-6 pb-2 text-[17px] font-semibold">
                  Categories
                </h2>
                <ul aria-label="Categories" className="mx-4 divide-y divide-line overflow-hidden rounded-3xl bg-surface">
                  {categories.map((c) => (
                    <li key={c.id}>
                      <Link
                        to="/transactions"
                        search={{ categoryId: c.id, ...filter }}
                        className="flex flex-col gap-1.5 px-5 py-3 hover:bg-white/5"
                      >
                        <span className="flex items-center gap-2 text-[17px]">
                          <span className="min-w-0 flex-1 truncate">{c.name}</span>
                          <span className="font-semibold tabular-nums">{formatMoney(c.spent)}</span>
                          <ChevronRightIcon className="size-5 shrink-0 text-muted" />
                        </span>
                        <span className="flex items-center gap-2 text-[15px] text-muted">
                          <span
                            aria-hidden="true"
                            className="h-3 min-w-1 rounded-full"
                            style={{ width: `${(c.spent / total) * 80}%`, backgroundColor: c.color }}
                          />
                          {percentOf(c.spent, total)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {search.preset ? (
              <Picker
                title="Preset"
                open={picking}
                options={PRESETS.map((p) => ({ value: p.value, label: p.label }))}
                value={search.preset}
                onClose={() => setPicking(false)}
                onPick={(preset) => go({ preset })}
              />
            ) : (
              <Picker
                title="Month"
                open={picking}
                options={monthOptions}
                value={month}
                onClose={() => setPicking(false)}
                onPick={(m) => go({ month: m })}
              />
            )}
          </div>
        );
      }}
    </ReportFrame>
  );
}

/** A detail page's "Understanding …" card. */
function Understanding({ title, children }: { title: string; children: string[] }) {
  return (
    <section aria-labelledby="understanding-title">
      <h2 id="understanding-title" className="px-6 pb-2 text-[17px] font-semibold">
        {title}
      </h2>
      <div className={cx(CARD, 'flex flex-col gap-4 text-[15px] leading-relaxed text-gray-300')}>
        {children.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </section>
  );
}

/** Net Worth: the latest net worth with its assets and debts, the last 12 months' chart, and what it means. */
export function NetWorthScreen() {
  const [current] = useState(thisMonth);
  return (
    <ReportFrame header={<DetailHeader title="Net Worth" />} range={lastMonths(current, 12)}>
      {({ months, startMonth }) => {
        const since = sinceStart(months, startMonth);
        return (
          <div className="flex flex-col gap-6">
            <section aria-label="Current" className={CARD}>
              <p className="text-center text-[17px] text-gray-300">Current</p>
              <div className="text-center">
                <NetWorthFigures month={since.at(-1)!} large />
              </div>
              <div className="mt-5">
                <NetWorthChart months={since} current={current} />
              </div>
            </section>
            <Understanding title="Understanding Net Worth">
              {[
                'Net worth is what you own minus what you owe: the balances of all your accounts (cash, credit and tracking) added up at the end of each month.',
                'Watching it month by month shows whether you are paying debt down and building savings. A dip is not always bad news: spending money you set aside for something you planned is your plan working.',
              ]}
            </Understanding>
          </div>
        );
      }}
    </ReportFrame>
  );
}

/** Age of Money: today's figure, the last 12 months' chart, and how it is worked out. */
export function AgeOfMoneyScreen() {
  const [current] = useState(thisMonth);
  return (
    <ReportFrame header={<DetailHeader title="Age of Money" />} range={lastMonths(current, 12)}>
      {({ months, startMonth }) => {
        const since = sinceStart(months, startMonth);
        return (
          <div className="flex flex-col gap-6">
            <section aria-label="Current" className={cx(CARD, 'text-center')}>
              <p className="text-[17px] text-gray-300">Current</p>
              <AgeOfMoneyValue days={since.at(-1)!.ageOfMoney} />
              <div className="mt-5">
                <AgeOfMoneyChart months={since} current={current} />
              </div>
            </section>
            <Understanding title="Understanding Age of Money">
              {[
                'Age of Money is how many days, on average, your money stays in your accounts between the day it comes in and the day you spend it.',
                'Income is spent first in, first out across your cash accounts, and the figure is the average age of the money in your last 10 payments out of them. Moving money between your own cash accounts doesn’t count; a credit card payment does.',
                'The older your money, the more time you have to decide what to do with it. Many people aim for 30 days or more: living on last month’s income.',
              ]}
            </Understanding>
          </div>
        );
      }}
    </ReportFrame>
  );
}
