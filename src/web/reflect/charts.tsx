import { cx } from '../ui/cx';

export interface ChartBar {
  value: number;
  className: string;
}

export interface ChartColumn {
  key: string;
  /** Under the column ("Nov"). */
  label: string;
  /** What a screen reader reads for the column. */
  description: string;
  bars: ChartBar[];
  /** The line's point (null: none). */
  point?: number | null;
}

interface BarChartProps {
  columns: ChartColumn[];
  /** The top line's value; values above it are cut off. */
  max: number;
  /** The labels right of the top line and the bottom line. */
  topLabel: string;
  bottomLabel: string;
  /** The highlighted column (this month): its label in indigo and a dashed line through it. */
  current?: number;
  /** The dashed line's colour through this month, and its point's. */
  currentClassName?: string;
  currentPointClassName?: string;
  /** A labelled marker over one column, e.g. "Started Plan". */
  marker?: { index: number; label: string };
  /** Connect the columns' points with a line. */
  line?: boolean;
  /** The bars' thickness. */
  barClassName?: string;
}

const share = (value: number, max: number) => Math.max(0, Math.min(1, max > 0 ? value / max : 0)) * 100;

/**
 * Reflect's charts: per month a group of bars from the bottom line, the month under it, the axis labels on the right,
 * and optionally a line through points (Net Worth, Age of Money) and a dashed line through this month.
 */
export function BarChart({
  columns,
  max,
  topLabel,
  bottomLabel,
  current,
  currentClassName = 'border-brand/60',
  currentPointClassName = 'bg-indigo-200',
  marker,
  line = false,
  barClassName = 'w-1/3 max-w-6',
}: BarChartProps) {
  const x = (index: number) => ((index + 0.5) / columns.length) * 100;
  const points = columns.flatMap((column, i) =>
    column.point === undefined || column.point === null ? [] : [{ i, x: x(i), y: share(column.point, max) }],
  );
  const dashed = (index: number, className: string) => (
    <div
      aria-hidden="true"
      className={cx('absolute top-0 bottom-0 border-l-2 border-dashed', className)}
      style={{ left: `${x(index)}%` }}
    />
  );
  return (
    <div className={cx('relative pr-14', marker && 'pt-9')}>
      <div className="relative h-36 border-y border-line">
        <div className="absolute inset-0 flex">
          {columns.map((column) => (
            <div
              key={column.key}
              role="img"
              aria-label={column.description}
              className="flex h-full flex-1 items-end justify-center gap-1"
            >
              {column.bars.map((bar, i) => (
                <div
                  key={i}
                  className={cx('min-h-0.5 rounded-t-sm', barClassName, bar.className)}
                  style={{ height: `${share(bar.value, max)}%` }}
                />
              ))}
            </div>
          ))}
        </div>
        {/* Over the bars, as in YNAB's charts. */}
        {marker && (
          <>
            {dashed(marker.index, 'border-brand/70')}
            <span
              className="absolute -top-8 -translate-x-1/2 rounded-full bg-brand px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white"
              style={{ left: `${x(marker.index)}%` }}
            >
              {marker.label}
            </span>
          </>
        )}
        {current !== undefined && current >= 0 && current !== marker?.index && dashed(current, currentClassName)}
        {line && points.length > 1 && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polyline
              points={points.map((p) => `${p.x},${100 - p.y}`).join(' ')}
              fill="none"
              stroke="white"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {line &&
          points.map((p) => (
            <span
              key={p.i}
              aria-hidden="true"
              className={cx(
                'absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full ring-4 ring-white/20',
                p.i === current ? currentPointClassName : 'bg-white',
              )}
              style={{ left: `${p.x}%`, bottom: `${p.y}%` }}
            />
          ))}
        <span aria-hidden="true" className="absolute -top-2.5 -right-14 w-13 text-right text-sm text-muted">
          {topLabel}
        </span>
        <span aria-hidden="true" className="absolute -right-14 -bottom-2.5 w-13 text-right text-sm text-muted">
          {bottomLabel}
        </span>
      </div>
      <div aria-hidden="true" className="mt-1.5 flex text-[15px]">
        {columns.map((column, i) => (
          <span key={column.key} className={cx('flex-1 text-center', i === current ? 'text-brand' : 'text-gray-300')}>
            {column.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A legend dot and its name. */
export function LegendItem({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-2 text-[15px] text-gray-300">
      <span aria-hidden="true" className={cx('size-3 rounded-full', className)} />
      {children}
    </span>
  );
}

/** The month's short name, "Nov". */
export const shortMonth = (month: string) =>
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(month.slice(5, 7)) - 1]!;
