import type { ReactNode } from 'react';
import { cx } from './cx';
import { ChevronDownIcon, ChevronRightIcon } from './icons';

/** An iOS inset grouped list: an optional section title, then a rounded card of rows with thin dividers. */
export function GroupedList({
  title,
  children,
  className,
  label,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  /** The list's accessible name, when the title isn't text. */
  label?: string;
}) {
  return (
    <section aria-label={label} className={cx('flex flex-col gap-2', className)}>
      {title && <h3 className="px-4 text-[17px] font-semibold">{title}</h3>}
      <ul className="divide-y divide-line overflow-hidden rounded-[1.25rem] bg-raised [&>li]:mx-4 [&>li]:px-0">
        {children}
      </ul>
    </section>
  );
}

export interface ListRowProps {
  /** A leading icon (24 px). */
  icon?: ReactNode;
  label: ReactNode;
  /** A second, grey line under the label. */
  detail?: ReactNode;
  /** What sits at the right end, before the chevron (an amount, a pill, a switch). */
  value?: ReactNode;
  /** Draws the trailing "›" (on by default when the row does something). */
  chevron?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  /** The button's accessible name, when the text alone doesn't say it. */
  'aria-label'?: string;
  'aria-haspopup'?: 'dialog' | 'menu' | true;
  className?: string;
}

/** A grouped-list row: an icon, a label (and a grey line under it), a value and "›". It is a button when tappable. */
export function ListRow({ icon, label, detail, value, chevron, onClick, disabled, className, ...aria }: ListRowProps) {
  const content = (
    <>
      {icon && <span className="flex size-6 shrink-0 items-center justify-center text-muted">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px]">{label}</span>
        {detail && <span className="block truncate text-sm text-muted">{detail}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-[17px] font-semibold tabular-nums">{value}</span>}
      {(chevron ?? onClick !== undefined) && <ChevronRightIcon className="size-5 shrink-0 text-muted" />}
    </>
  );
  const row = 'flex min-h-13 w-full items-center gap-3 py-3 text-left';
  return (
    <li className={className}>
      {onClick ? (
        <button type="button" onClick={onClick} disabled={disabled} className={cx(row, 'disabled:opacity-60')} {...aria}>
          {content}
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

/** A "⌄ Section" header that opens and closes what follows it. */
export function SectionToggle({
  open,
  onToggle,
  children,
  trailing,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cx('flex min-h-11 w-full items-center gap-2 text-left', className)}
    >
      <ChevronDownIcon className={cx('size-5 shrink-0 transition-transform', !open && '-rotate-90')} strokeWidth={2.5} />
      <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{children}</span>
      {trailing}
    </button>
  );
}
