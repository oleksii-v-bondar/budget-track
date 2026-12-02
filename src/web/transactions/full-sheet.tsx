import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface FullSheetProps {
  open: boolean;
  /** Called for a tap on the backdrop and Escape (the content has its own close button). */
  onClose: () => void;
  /** The dialog's accessible name. */
  label: string;
  children: ReactNode;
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
  const items = [...panel.querySelectorAll<HTMLElement>(TABBABLE)].filter((item) => item.tabIndex >= 0 && !item.closest('[hidden]'));
  const first = items[0] ?? panel;
  const last = items.at(-1) ?? panel;
  const active = document.activeElement;
  const wrap = event.shiftKey
    ? active === first || active === panel || !panel.contains(active)
    : active === last || !panel.contains(active);
  if (!wrap) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

/**
 * A full-height sheet with rounded top corners (YNAB's transaction sheet and pickers); its content draws its own
 * header. Like the kit's Sheet it is a modal dialog: the page behind doesn't scroll, Tab stays inside, and focus
 * returns where it was. The panel itself takes the focus, so no phone keyboard pops up as it opens.
 */
export function FullSheet({ open, onClose, label, children }: FullSheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
      else if (event.key === 'Tab' && panel.current) keepFocusIn(panel.current, event);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      returnFocus?.focus();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" data-testid="sheet-backdrop" onClick={() => close.current()} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="relative mx-auto flex h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top)))] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-2xl ring-1 ring-white/10 outline-none"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
