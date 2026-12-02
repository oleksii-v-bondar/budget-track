import { useRef, useState } from 'react';
import { formatMonth, formatMonthShort } from '../lib/format';
import { cx } from '../ui/cx';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '../ui/icons';
import { Popover } from '../ui/popover';

/** The month view's range: `firstMonth` (budget start, or earlier money) .. `lastMonth` (this month + 24). */
export interface MonthBounds {
  firstMonth: string;
  currentMonth: string;
  lastMonth: string;
}

const SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface MonthPickerProps {
  month: string;
  bounds: MonthBounds;
  onPick: (month: string) => void;
}

const ARROW = 'flex size-10 items-center justify-center rounded-full text-link hover:bg-white/10 disabled:text-zero';

/** Spec §11: any month from the budget's first month to 24 months ahead, a year at a time, and this month. */
export function MonthPicker({ month, bounds, onPick }: MonthPickerProps) {
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  const months = SHORT_NAMES.map((name, i) => ({ name, value: `${year}-${String(i + 1).padStart(2, '0')}` }));
  const inRange = (value: string) => value >= bounds.firstMonth && value <= bounds.lastMonth;
  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous year"
          disabled={`${year}-01` <= bounds.firstMonth}
          onClick={() => setYear(year - 1)}
          className={ARROW}
        >
          <ChevronLeftIcon />
        </button>
        <h3 className="text-[19px] font-semibold tabular-nums">{year}</h3>
        <button
          type="button"
          aria-label="Next year"
          disabled={`${year}-12` >= bounds.lastMonth}
          onClick={() => setYear(year + 1)}
          className={ARROW}
        >
          <ChevronRightIcon />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-x-1 gap-y-2">
        {months.map(({ name, value }) => (
          <button
            key={value}
            type="button"
            aria-label={formatMonth(value)}
            aria-pressed={value === month}
            disabled={!inRange(value)}
            onClick={() => onPick(value)}
            className={cx(
              'h-11 rounded-full text-[17px] disabled:text-white/15',
              value === month ? 'bg-brand font-semibold text-white' : 'text-white hover:bg-white/10',
              value === bounds.currentMonth && value !== month && 'text-link',
            )}
          >
            {name}
          </button>
        ))}
      </div>
      {month !== bounds.currentMonth && (
        <button
          type="button"
          onClick={() => onPick(bounds.currentMonth)}
          className="mt-1 min-h-10 rounded-full text-[15px] font-semibold text-link hover:bg-white/10"
        >
          Go to this month
        </button>
      )}
    </div>
  );
}

/** The Plan's "Dec 2026 ⌄": a popover with the month picker under it. */
export function MonthSwitcher({ month, bounds, onPick }: { month: string; bounds: MonthBounds | null; onPick: (month: string) => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = rect !== null;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={bounds === null}
        onClick={(event) => setRect(open ? null : event.currentTarget.getBoundingClientRect())}
        className="flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[20px] font-semibold whitespace-nowrap"
      >
        {formatMonthShort(month)}
        <ChevronDownIcon className={cx('size-5 transition-transform', open && 'rotate-180 text-muted')} strokeWidth={2.5} />
      </button>
      {bounds && (
        <Popover
          rect={rect}
          onClose={() => setRect(null)}
          anchor={button}
          align="center"
          role="dialog"
          label="Choose a month"
          focus='[aria-pressed="true"]'
          className="w-[19rem]"
        >
          <MonthPicker
            month={month}
            bounds={bounds}
            onPick={(picked) => {
              setRect(null);
              onPick(picked);
            }}
          />
        </Popover>
      )}
    </>
  );
}
