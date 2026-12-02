import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { useOnline } from '../lib/online';
import { ChevronRightIcon } from './icons';

/** The round glass buttons of the top bars ("…", search, back). */
export const ROUND_BUTTON =
  'flex size-11 shrink-0 items-center justify-center rounded-full bg-glass text-white shadow-lg ring-1 ring-white/10 backdrop-blur-xl hover:bg-white/15 disabled:text-muted';

/** The glass text buttons of the top bars (Select, Undo). */
export const PILL_BUTTON =
  'flex h-11 shrink-0 items-center rounded-full bg-glass px-5 text-[17px] font-semibold text-white shadow-lg ring-1 ring-white/10 backdrop-blur-xl hover:bg-white/15';

const ITEM =
  'flex min-h-12 w-full items-center gap-3.5 rounded-2xl px-3 py-1.5 text-left text-[17px] text-white hover:bg-white/10 disabled:text-muted disabled:hover:bg-transparent';

/** Closes the menu around an item. */
const CloseMenu = createContext<() => void>(() => {});

export interface MenuItemProps {
  icon?: ReactNode;
  children: ReactNode;
  /** A small grey line under the label (e.g. what Undo would undo). */
  detail?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** It sends a command: disabled while offline. */
  mutating?: boolean;
  /** Draws "›" and keeps the menu open: the item shows more choices. */
  chevron?: boolean;
  'aria-label'?: string;
  'aria-checked'?: boolean;
  role?: 'menuitem' | 'menuitemcheckbox';
}

/** One choice in a PopoverMenu. */
export function MenuItem({ icon, children, detail, onSelect, disabled, mutating, chevron, role = 'menuitem', ...aria }: MenuItemProps) {
  const online = useOnline();
  const close = useContext(CloseMenu);
  const offline = mutating && !online;
  return (
    <button
      type="button"
      role={role}
      className={ITEM}
      disabled={disabled || offline}
      title={offline ? "You're offline" : undefined}
      onClick={() => {
        if (!chevron) close();
        onSelect();
      }}
      {...aria}
    >
      <span className="flex size-6 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {detail && <span className="block truncate text-[13px] text-muted">{detail}</span>}
      </span>
      {chevron && <ChevronRightIcon className="size-5 shrink-0" />}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="mx-3 my-1 h-px bg-white/10" />;
}

export interface PopoverMenuProps {
  /** The button's and the menu's accessible name. */
  label: string;
  /** What the round button shows. */
  icon: ReactNode;
  /** The items (MenuItem closes the menu when chosen); `close` is for anything else in it, e.g. a link. */
  children: (close: () => void) => ReactNode;
  buttonClassName?: string;
}

/**
 * A round glass button with a glassy popover menu under it, as in YNAB's top bars. Choosing an item, Escape or a tap
 * outside closes it; focus starts on the first item and returns to the button.
 */
export function PopoverMenu({ label, icon, children, buttonClassName }: PopoverMenuProps) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={buttonClassName ?? ROUND_BUTTON}
      >
        {icon}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" data-testid="menu-backdrop" onClick={close} />
          <div
            ref={menu}
            role="menu"
            aria-label={label}
            className="absolute top-full right-0 z-50 mt-2 flex w-72 flex-col rounded-[1.75rem] bg-[#2a2940]/85 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl"
          >
            <CloseMenu value={close}>{children(close)}</CloseMenu>
          </div>
        </>
      )}
    </div>
  );
}

/** Links styled as menu items (e.g. Settings). */
export const MENU_ITEM_CLASS = ITEM;
