import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './cx';
import { CheckIcon, CloseIcon } from './icons';

export interface SheetProps {
  open: boolean;
  /** Called for the close button, a tap on the backdrop and Escape. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** `full` fills the screen below the status bar, as YNAB's full sheets do; `auto` (the default) fits its content. */
  size?: 'auto' | 'full';
  /** Shows a round indigo ✓ at the right end of the bar, which calls this (e.g. Done). */
  onDone?: () => void;
  /** The ✓'s accessible name. */
  doneLabel?: string;
  /** Replaces the round X at the left end of the bar (e.g. a back button); `null` leaves it empty. */
  left?: ReactNode;
  /**
   * A large title at the top of the content (e.g. an emoji and a name) that gives way to the small centred title in
   * the bar once it scrolls away, like YNAB's large titles. `true` uses `title`.
   */
  largeTitle?: ReactNode;
}

const TABBABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]',
].join(', ');

/** Tab and Shift+Tab wrap around inside `panel`, so keyboard focus can't reach the page behind. */
function keepFocusIn(panel: HTMLElement, event: KeyboardEvent): void {
  const items = [...panel.querySelectorAll<HTMLElement>(TABBABLE)].filter((item) => item.tabIndex >= 0);
  const first = items[0] ?? panel;
  const last = items.at(-1) ?? panel;
  const active = document.activeElement;
  // From the panel itself (focused when it has no field), Tab reaches the first item on its own.
  const wrap = event.shiftKey
    ? active === first || active === panel || !panel.contains(active)
    : active === last || !panel.contains(active);
  if (!wrap) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

/** The open sheets, newest last: only the top one answers Escape and keeps Tab inside. */
const openSheets: symbol[] = [];

/** The kit's round glass buttons in a sheet's bar (close, back). */
export const SHEET_ROUND_BUTTON =
  'flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/10 hover:bg-white/15';

/**
 * A bottom sheet (modal dialog) for forms, pickers and details: rounded top corners, a round X on the left, the title
 * in the middle and, when it has one, a round indigo ✓ on the right. While it is open the page behind doesn't scroll;
 * focus moves into the sheet, Tab keeps it there, and it returns to where it was when the sheet closes. Sheets can
 * open on top of sheets: Escape closes the top one only.
 */
export function Sheet({ open, onClose, title, children, size = 'auto', onDone, doneLabel = 'Done', left, largeTitle }: SheetProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const self = Symbol('sheet');
    openSheets.push(self);
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const autofocus = panel.current?.querySelector<HTMLElement>('[autofocus], input, select, textarea');
    (autofocus ?? panel.current)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (openSheets.at(-1) !== self) return;
      if (event.key === 'Escape') close.current();
      else if (event.key === 'Tab' && panel.current) keepFocusIn(panel.current, event);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      openSheets.splice(openSheets.indexOf(self), 1);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      returnFocus?.focus();
    };
  }, [open]);

  if (!open) return null;
  const large = largeTitle === true ? title : largeTitle;
  const hasLarge = large !== undefined && large !== null && large !== false;
  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" data-testid="sheet-backdrop" onClick={() => close.current()} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          'relative mx-auto flex w-full max-w-[480px] flex-col overflow-hidden rounded-t-[2rem] bg-surface shadow-2xl ring-1 ring-white/5 outline-none',
          size === 'full' ? 'h-[calc(100dvh-max(2.5rem,env(safe-area-inset-top)))]' : 'max-h-[calc(100dvh-max(2.5rem,env(safe-area-inset-top)))]',
        )}
      >
        <div
          className={cx(
            'absolute inset-x-0 top-0 z-10 grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-2 px-4 pt-4 pb-2 transition-colors',
            (!hasLarge || scrolled) && 'bg-surface/80 backdrop-blur-xl',
          )}
        >
          <div className="flex">
            {left === undefined ? (
              <button type="button" aria-label="Close" onClick={() => close.current()} className={SHEET_ROUND_BUTTON}>
                <CloseIcon className="size-6" />
              </button>
            ) : (
              left
            )}
          </div>
          <h2
            id={titleId}
            className={cx(
              'truncate text-center text-[17px] font-semibold transition-opacity',
              hasLarge && !scrolled && 'opacity-0',
            )}
          >
            {title}
          </h2>
          <div aria-hidden="true" className="absolute top-1.5 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-white/15" />
          <div className="flex justify-end">
            {onDone && (
              <button
                type="button"
                aria-label={doneLabel}
                onClick={onDone}
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-white shadow-lg ring-1 ring-white/25 hover:bg-brand-dark"
              >
                <CheckIcon className="size-7" />
              </button>
            )}
          </div>
        </div>
        <div
          className="overflow-y-auto px-4 pt-[4.75rem] pb-[max(1.5rem,env(safe-area-inset-bottom))]"
          onScroll={hasLarge ? (event) => setScrolled(event.currentTarget.scrollTop > 40) : undefined}
        >
          {hasLarge && (
            <div aria-hidden="true" className="-mt-2 mb-4 text-large-title font-bold tracking-tight">
              {large}
            </div>
          )}
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
