import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './cx';

export interface PopoverProps {
  /** Where the button it hangs from is (from getBoundingClientRect when it was tapped); null: closed. */
  rect: DOMRect | null;
  onClose: () => void;
  /** The button it hangs from; focus returns there on Escape. */
  anchor: RefObject<HTMLElement | null>;
  /** `end`: right edges aligned (menus at the right of a bar); `center`: centred under it, with a little arrow. */
  align?: 'end' | 'center';
  role: 'menu' | 'dialog';
  label: string;
  className?: string;
  /** The first element matching it gets focus when it opens. */
  focus?: string;
  children: ReactNode;
}

/**
 * A glassy panel under a button, drawn over everything (in a portal, so a blurred sticky bar can't clip it). Escape
 * or a tap outside closes it; resizing the window does too, as the panel would drift from its button.
 */
export function Popover({ rect, onClose, anchor, align = 'end', role, label, className, focus, children }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const open = rect !== null;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>(focus ?? '[role^="menuitem"]:not(:disabled), button:not(:disabled)')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close.current();
      anchor.current?.focus();
    };
    const onMove = () => close.current();
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onMove);
    };
  }, [open, anchor, focus]);

  if (!open) return null;
  const top = rect.bottom + (align === 'center' ? 14 : 8);
  const position =
    align === 'end'
      ? { top, right: Math.max(8, window.innerWidth - rect.right) }
      : { top, left: rect.left + rect.width / 2 };
  return createPortal(
    <>
      <div className="fixed inset-0 z-50" data-testid="menu-backdrop" onClick={() => close.current()} />
      <div
        ref={panel}
        role={role}
        aria-label={label}
        style={position}
        className={cx(
          'fixed z-50 flex flex-col rounded-[1.75rem] shadow-[0_16px_48px_rgb(0_0_0/0.6)] ring-1 ring-white/10',
          align === 'center' ? 'bg-[#1b1a2f]' : 'bg-[#2a2940]/80 backdrop-blur-2xl',
          align === 'center' && '-translate-x-1/2',
          className,
        )}
      >
        {align === 'center' && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 left-1/2 size-4 -translate-x-1/2 rotate-45 rounded-[3px] bg-[#1b1a2f]"
          />
        )}
        {children}
      </div>
    </>,
    document.body,
  );
}
