import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useId } from 'react';
import { formatDate, formatDayHeading, parseDate } from '../lib/format';
import { cx } from '../ui/cx';
import { ChevronRightIcon } from '../ui/icons';

/** The transaction sheet's grouped rows, as in YNAB's iOS app: inset rounded cards of rows with leading icons. */

/** A rounded card of rows; each row after the first draws an inset divider. */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-2xl bg-raised', className)}>{children}</div>;
}

export interface RowProps {
  icon?: ReactNode;
  children: ReactNode;
  /** What sits at the right end, e.g. a chevron or a switch. */
  trailing?: ReactNode;
  className?: string;
}

/** One row: the leading icon, the content and the trailing part. */
export function Row({ icon, children, trailing, className }: RowProps) {
  return (
    <div className={cx('group/row relative flex items-stretch gap-4 pl-4', className)}>
      {icon && <span className="flex w-7 shrink-0 items-center justify-center text-muted">{icon}</span>}
      <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 border-t border-line py-2.5 pr-4 group-first/row:border-t-0">
        <div className="min-w-0 flex-1">{children}</div>
        {trailing}
      </div>
    </div>
  );
}

/** The small grey label above a row's value. */
const LABEL = 'block text-[13px] leading-5 text-muted';
/** A row's value. */
const VALUE = 'block w-full truncate bg-transparent text-[17px] leading-6 text-white outline-none placeholder:text-muted';

export const Chevron = () => <ChevronRightIcon className="size-5 shrink-0 text-muted" />;

function Note({ id, error, hint }: { id: string; error?: string | null; hint?: ReactNode }) {
  const note = error ?? hint;
  if (!note) return null;
  return (
    <p id={id} className={cx('mt-1 text-sm whitespace-normal', error ? 'text-red-400' : 'text-muted')}>
      {note}
    </p>
  );
}

interface FieldRowProps {
  icon?: ReactNode;
  label: string;
  error?: string | null;
  hint?: ReactNode;
}

/**
 * A row holding the phone's own picker: it shows the label and `display`, and the native select, invisible, covers
 * the whole row, so a tap anywhere on it opens the picker.
 */
export function RowSelect({
  icon,
  label,
  error,
  hint,
  display,
  children,
  ...props
}: FieldRowProps & SelectHTMLAttributes<HTMLSelectElement> & { display: ReactNode }) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <Row icon={icon} trailing={<Chevron />}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <span className={VALUE}>{display}</span>
      <Note id={noteId} error={error} hint={hint} />
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
        {...props}
      >
        {children}
      </select>
    </Row>
  );
}

/** A row with a text input: the label above it, or (`hideLabel`) only as its name, with a placeholder instead. */
export function RowText({
  icon,
  label,
  error,
  hint,
  hideLabel = false,
  trailing,
  ...props
}: FieldRowProps & InputHTMLAttributes<HTMLInputElement> & { hideLabel?: boolean; trailing?: ReactNode }) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <Row icon={icon} trailing={trailing}>
      {!hideLabel && (
        <label htmlFor={id} className={LABEL}>
          {label}
        </label>
      )}
      <input
        id={id}
        aria-label={hideLabel ? label : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        className={VALUE}
        {...props}
      />
      <Note id={noteId} error={error} hint={hint} />
    </Row>
  );
}

/**
 * A row with the phone's native date picker: it shows the date as "November 30, 2026" and the date input, invisible,
 * covers the row (a tap opens the picker). The forms keep the date as dd.mm.yyyy.
 */
export function RowDate({
  icon,
  label,
  error,
  hint,
  value,
  onChange,
}: FieldRowProps & { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const noteId = `${id}-note`;
  const iso = parseDate(value);
  return (
    <Row icon={icon}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <span className={cx(VALUE, !iso && 'text-muted')}>{iso ? formatDayHeading(iso) : 'Choose a date'}</span>
      <Note id={noteId} error={error} hint={hint} />
      <input
        id={id}
        type="date"
        value={iso ?? ''}
        onChange={(event) => onChange(event.target.value ? formatDate(event.target.value) : '')}
        // Desktop browsers open their picker from an icon only.
        onClick={(event) => {
          try {
            event.currentTarget.showPicker?.();
          } catch {
            // Not allowed here (e.g. not a user gesture): the input still takes typing.
          }
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 [color-scheme:dark]"
      />
    </Row>
  );
}

/** An iOS switch (green when on). */
export function Toggle({
  checked,
  onChange,
  labelledBy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  labelledBy: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className={cx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors', checked ? 'bg-lime' : 'bg-zero')}
    >
      <span
        aria-hidden="true"
        className={cx('absolute top-0.5 size-[27px] rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')}
      />
    </button>
  );
}

/** An account's round monogram: the first letter of its name on white. */
export function Monogram({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-[15px] font-bold text-page',
        className,
      )}
    >
      {[...name.trim()][0]?.toUpperCase() ?? '?'}
    </span>
  );
}
