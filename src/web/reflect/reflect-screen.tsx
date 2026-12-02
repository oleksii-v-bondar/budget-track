import { useQuery } from '@tanstack/react-query';
import { Link, type LinkProps } from '@tanstack/react-router';
import { type ComponentType, type ReactNode, type SVGProps, useState } from 'react';
import type { ReportMonthDto } from '../../shared/api/reports';
import { ClockIcon } from '../home/icons';
import { formatMoney, formatMonth, thisMonth } from '../lib/format';
import { ScreenHeader } from '../shell/screen-header';
import { cx } from '../ui/cx';
import { AccountsIcon, ChevronRightIcon, PieIcon, ReflectIcon } from '../ui/icons';
import { LoadError, Loading } from '../ui/load-state';
import { BarChart, type ChartColumn, LegendItem, shortMonth } from './charts';
import { axisLabel, breakdown, chartMax, incomeVsSpending, lastMonths, reportSpending, sinceStart } from './reflect-model';
import { reportsQuery } from './reports-api';

export const CARD = 'mx-4 rounded-3xl bg-surface p-5';

/** A card's indigo title, with "›" when it opens a page of its own. */
export function CardTitle({
  id,
  icon: Icon,
  children,
  link,
}: {
  id: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  children: string;
  link?: LinkProps;
}) {
  const content = (
    <>
      <Icon className="size-5 shrink-0" />
      {children}
      {link && <ChevronRightIcon className="ml-auto size-5 text-muted" />}
    </>
  );
  const className = 'flex items-center gap-2 text-[17px] font-semibold text-brand';
  return (
    <h2 id={id}>
      {link ? (
        <Link {...link} className={cx(className, '-m-2 rounded-xl p-2 hover:bg-white/5')}>
          {content}
        </Link>
      ) : (
        <span className={className}>{content}</span>
      )}
    </h2>
  );
}

/** A thick bar in the categories' colours. */
export function StackedBar({ slices, total }: { slices: { id: string; spent: number; color: string }[]; total: number }) {
  return (
    <div aria-hidden="true" className="flex h-11 gap-0.5 overflow-hidden rounded-lg">
      {slices.map((slice) => (
        <div key={slice.id} style={{ width: `${(slice.spent / total) * 100}%`, backgroundColor: slice.color }} />
      ))}
    </div>
  );
}

/** Spending Breakdown: this month's total, a bar in the categories' colours and the top five categories. */
function BreakdownCard({ month }: { month: ReportMonthDto }) {
  const { total, slices } = breakdown(reportSpending([month]));
  return (
    <section aria-labelledby="breakdown-title" className={CARD}>
      <CardTitle id="breakdown-title" icon={PieIcon} link={{ to: '/reflect/breakdown', search: { month: month.month } }}>
        Spending Breakdown
      </CardTitle>
      <p className="mt-4 text-[17px] text-gray-300">{formatMonth(month.month)}</p>
      <p className="text-[34px] leading-tight font-bold tabular-nums" data-testid="spent-total">
        {formatMoney(total)}
      </p>
      {total === 0 ? (
        <p className="mt-3 text-muted">No spending this month.</p>
      ) : (
        <>
          <div className="mt-3">
            <StackedBar slices={slices} total={total} />
          </div>
          <div className="mt-5 flex justify-between text-[15px] text-muted">
            <span>Top Categories</span>
            <span>Spent</span>
          </div>
          <ul aria-label="Top categories" className="mt-1 flex flex-col">
            {slices.map((slice) => (
              <li key={slice.id} className="flex items-center gap-3 py-2 text-[17px]">
                <span aria-hidden="true" className="h-4 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
                <span className="min-w-0 flex-1 truncate">{slice.name}</span>
                <span className="tabular-nums">{formatMoney(slice.spent)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Income vs. Spending: one sentence and a bar pair per month (income green, spending indigo). */
function IncomeVsSpendingCard({
  months,
  startMonth,
  current,
}: {
  months: ReportMonthDto[];
  startMonth: string;
  current: string;
}) {
  const { totals, summary } = incomeVsSpending(months, startMonth);
  const max = chartMax(totals.flatMap((m) => [m.income, m.spending]));
  const started = totals.findIndex((m) => m.month === startMonth);
  const columns: ChartColumn[] = totals.map((m) => ({
    key: m.month,
    label: shortMonth(m.month),
    description: `${formatMonth(m.month)}: income ${formatMoney(m.income)}, spending ${formatMoney(m.spending)}`,
    bars: [
      { value: m.income, className: 'bg-income' },
      { value: m.spending, className: 'bg-brand' },
    ],
  }));
  return (
    <section aria-labelledby="income-title" className={CARD}>
      <CardTitle id="income-title" icon={ReflectIcon}>
        Income vs. Spending
      </CardTitle>
      {summary && <p className="mt-3 text-xl leading-snug font-semibold">{summary}</p>}
      <div className="mt-5">
        <BarChart
          columns={columns}
          max={max}
          topLabel={axisLabel(max)}
          bottomLabel={axisLabel(0)}
          current={totals.findIndex((m) => m.month === current)}
          // The budget's first month, when the chart shows earlier history too.
          marker={started > 0 ? { index: started, label: 'Started Plan' } : undefined}
        />
      </div>
      <div className="mt-4 flex justify-center gap-6">
        <LegendItem className="bg-income">Income</LegendItem>
        <LegendItem className="bg-brand">Spending</LegendItem>
      </div>
    </section>
  );
}

/** Assets and debts (red) at the end of each month, with a line through the net worth. */
export function NetWorthChart({ months, current }: { months: ReportMonthDto[]; current: string }) {
  const max = chartMax(months.flatMap((m) => [m.assets, m.debts]));
  const columns: ChartColumn[] = months.map((m) => ({
    key: m.month,
    label: shortMonth(m.month),
    description: `${formatMonth(m.month)}: net worth ${formatMoney(m.assets - m.debts)}`,
    bars: [
      { value: m.debts, className: 'bg-red-500/70' },
      { value: m.assets, className: 'bg-brand' },
    ],
    point: Math.max(0, m.assets - m.debts),
  }));
  return (
    <BarChart
      columns={columns}
      max={max}
      topLabel={axisLabel(max)}
      bottomLabel={axisLabel(0)}
      current={months.findIndex((m) => m.month === current)}
      line
      barClassName="w-1/4 max-w-9"
    />
  );
}

/** The net worth, then its assets and debts (red). */
export function NetWorthFigures({ month, large = false }: { month: ReportMonthDto; large?: boolean }) {
  const worth = month.assets - month.debts;
  return (
    <>
      <p
        data-testid="net-worth"
        className={cx(
          'leading-tight font-bold tabular-nums',
          large ? 'text-[40px]' : 'mt-3 text-[34px]',
          worth < 0 && 'text-red-400',
        )}
      >
        {formatMoney(worth)}
      </p>
      <dl className="mt-4 flex flex-col gap-1.5 text-[17px]">
        <div className="flex justify-between">
          <dt className="text-brand">Assets</dt>
          <dd className="text-gray-300 tabular-nums">{formatMoney(month.assets)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-red-400">Debts</dt>
          <dd className="text-gray-300 tabular-nums">{formatMoney(month.debts === 0 ? 0 : -month.debts)}</dd>
        </div>
      </dl>
    </>
  );
}

function NetWorthCard({ months, current }: { months: ReportMonthDto[]; current: string }) {
  return (
    <section aria-labelledby="net-worth-title" className={CARD}>
      <CardTitle id="net-worth-title" icon={AccountsIcon} link={{ to: '/reflect/net-worth' }}>
        Net Worth
      </CardTitle>
      <NetWorthFigures month={months.at(-1)!} />
      <div className="mt-5">
        <NetWorthChart months={months} current={current} />
      </div>
    </section>
  );
}

/** "13 Days", "1 Day". */
export const daysLabel = (days: number) => `${days} ${days === 1 ? 'Day' : 'Days'}`;

/** Age of Money at the end of each month: green bars with a line through them. */
export function AgeOfMoneyChart({ months, current }: { months: ReportMonthDto[]; current: string }) {
  const most = Math.max(0, ...months.map((m) => m.ageOfMoney ?? 0));
  const max = Math.max(10, Math.ceil(most / 10) * 10);
  const columns: ChartColumn[] = months.map((m) => ({
    key: m.month,
    label: shortMonth(m.month),
    description: `${formatMonth(m.month)}: ${m.ageOfMoney === null ? 'no Age of Money yet' : daysLabel(m.ageOfMoney)}`,
    bars: [{ value: m.ageOfMoney ?? 0, className: 'bg-lime-dark' }],
    point: m.ageOfMoney,
  }));
  return (
    <BarChart
      columns={columns}
      max={max}
      topLabel={String(max)}
      bottomLabel="0"
      current={months.findIndex((m) => m.month === current)}
      currentClassName="border-lime"
      currentPointClassName="bg-lime"
      line
      barClassName="w-2/3 max-w-20 rounded-t-none"
    />
  );
}

/** "13 Days", in large type. */
export function AgeOfMoneyValue({ days }: { days: number | null }) {
  return (
    <p data-testid="age-of-money" className="text-[40px] leading-tight font-bold tabular-nums">
      {days === null ? 'Not yet' : daysLabel(days)}
    </p>
  );
}

function AgeOfMoneyCard({ months, current }: { months: ReportMonthDto[]; current: string }) {
  return (
    <section aria-labelledby="age-title" className={CARD}>
      <CardTitle id="age-title" icon={ClockIcon} link={{ to: '/reflect/age-of-money' }}>
        Age of Money
      </CardTitle>
      <div className="mt-3">
        <AgeOfMoneyValue days={months.at(-1)!.ageOfMoney} />
      </div>
      <div className="mt-5">
        <AgeOfMoneyChart months={months} current={current} />
      </div>
    </section>
  );
}

/** A Reflect page: its top bar, then what `children` makes of the report once it has loaded. */
export function ReportFrame({
  header,
  range,
  children,
}: {
  header: ReactNode;
  range: { from: string; to: string };
  children: (report: { months: ReportMonthDto[]; startMonth: string }) => ReactNode;
}) {
  const report = useQuery(reportsQuery(range));
  let content;
  if (report.isError) content = <LoadError error={report.error} onRetry={() => void report.refetch()} />;
  else if (!report.data) content = <Loading />;
  else content = children(report.data);
  return (
    <>
      {header}
      {content}
    </>
  );
}

/** Reflect: where this month's money went, income against spending, net worth and Age of Money. */
export function ReflectScreen() {
  const [current] = useState(thisMonth);
  return (
    <ReportFrame header={<ScreenHeader title="Reflect" />} range={lastMonths(current, 6)}>
      {({ months, startMonth }) => {
        const since = sinceStart(months, startMonth);
        return (
          <div className="flex flex-col gap-4">
            <BreakdownCard month={months.at(-1)!} />
            <IncomeVsSpendingCard months={months} startMonth={startMonth} current={current} />
            <NetWorthCard months={since} current={current} />
            <AgeOfMoneyCard months={since} current={current} />
          </div>
        );
      }}
    </ReportFrame>
  );
}
