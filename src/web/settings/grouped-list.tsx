import { Link, type LinkProps } from '@tanstack/react-router';
import type { ComponentType, ReactNode, SVGProps } from 'react';
import { ROUND_BUTTON } from '../shell/screen-header';
import { cx } from '../ui/cx';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../ui/icons';

/**
 * The grouped-list look of YNAB's settings sheets (Settings, Plan Settings, Bank Connections, the account sheets):
 * inset rounded cards of rows with a leading icon and a trailing "›".
 */

/** A sheet-like page's top bar: a round button on each side and the title in the middle. */
export function SheetBar({ left, title, right }: { left?: ReactNode; title?: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 grid min-h-16 grid-cols-[1fr_auto_1fr] items-center gap-2 bg-page/80 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 backdrop-blur-xl">
      <div className="flex">{left}</div>
      {title ? <h1 className="text-[17px] font-semibold">{title}</h1> : <span />}
      <div className="flex justify-end">{right}</div>
    </header>
  );
}

/** The round indigo ✓ that closes a sheet-like page. */
export function DoneLink({ to, label = 'Done' }: { to: LinkProps['to']; label?: string }) {
  return (
    <Link to={to} activeOptions={{ exact: true }} aria-label={label} className="flex size-11 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-dark">
      <CheckIcon />
    </Link>
  );
}

/** The round "X" (or "‹") that leaves a sheet-like page. */
export function CloseLink({ to, label, back = false }: { to: LinkProps['to']; label: string; back?: boolean }) {
  return (
    <Link to={to} activeOptions={{ exact: true }} aria-label={label} className={ROUND_BUTTON}>
      {back ? <ChevronLeftIcon /> : <CloseIcon />}
    </Link>
  );
}

/** A section's title over its card ("Account"). */
export function GroupTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="px-6 pt-4 pb-2 text-xl font-semibold">
      {children}
    </h2>
  );
}

/** An inset rounded card of rows. */
export function GroupedList({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className={cx('mx-4 divide-y divide-line overflow-hidden rounded-3xl bg-surface', className)}>
      {children}
    </ul>
  );
}

const ROW = 'flex min-h-14 w-full items-center gap-4 px-5 py-2 text-left text-[17px] hover:bg-white/5';

interface RowContent {
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  label: ReactNode;
  /** Shown before the "›", in grey. */
  value?: ReactNode;
  /** Red text (Log Out of a destructive kind, Delete). */
  danger?: boolean;
}

function Content({ icon: Icon, label, value, chevron }: RowContent & { chevron: boolean }) {
  return (
    <>
      {Icon && <Icon className="size-6 shrink-0 text-muted" />}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value !== undefined && <span className="shrink-0 text-muted tabular-nums">{value}</span>}
      {chevron && <ChevronRightIcon className="size-5 shrink-0 text-muted" />}
    </>
  );
}

/** A row that opens another page. */
export function LinkRow({ icon, label, value, danger, ...link }: RowContent & LinkProps) {
  return (
    <li>
      <Link {...link} className={cx(ROW, danger && 'text-red-400')}>
        <Content icon={icon} label={label} value={value} chevron />
      </Link>
    </li>
  );
}

/** A row that does something here (opens a sheet, signs out). */
export function ButtonRow({
  icon,
  label,
  value,
  danger,
  chevron = true,
  onClick,
  disabled,
  title,
}: RowContent & { chevron?: boolean; onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <li>
      <button
        type="button"
        className={cx(ROW, 'disabled:text-muted disabled:hover:bg-transparent', danger && 'text-red-400')}
        disabled={disabled}
        title={title}
        onClick={onClick}
      >
        <Content icon={icon} label={label} value={value} chevron={chevron} />
      </button>
    </li>
  );
}

/** A read-only value: a small grey label over it. */
export function ValueRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-0.5 px-5 py-3">
      <span className="text-[15px] text-muted">{label}</span>
      <span className="text-[17px]">{children}</span>
    </li>
  );
}
