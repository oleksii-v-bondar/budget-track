import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useSignOut } from '../auth/auth-api';
import { useOnline } from '../lib/online';
import { MoreIcon, SettingsIcon } from '../ui/icons';
import { LogOutIcon } from './icons';

const MENU_ITEM =
  'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[17px] text-white hover:bg-white/10 disabled:text-muted disabled:hover:bg-transparent';

/** Home's "…": a glassy menu with Settings and Sign out. */
export function HomeMenu() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const signOut = useSignOut();
  const online = useOnline();
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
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
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        // Glass over the gradient.
        className="flex size-11 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/20 backdrop-blur-md hover:bg-white/20"
      >
        <MoreIcon />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" data-testid="menu-backdrop" onClick={close} />
          <div
            ref={menu}
            role="menu"
            aria-label="More"
            className="absolute top-full right-0 z-50 mt-2 flex w-60 flex-col rounded-3xl bg-raised/90 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
          >
            <Link to="/settings" role="menuitem" className={MENU_ITEM} onClick={close}>
              <SettingsIcon className="size-5 shrink-0 text-muted" />
              Settings
            </Link>
            <button
              type="button"
              role="menuitem"
              className={MENU_ITEM}
              disabled={!online || signOut.isPending}
              title={online ? undefined : "You're offline"}
              onClick={() => {
                close();
                signOut.mutate();
              }}
            >
              <LogOutIcon className="size-5 shrink-0 text-muted" />
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
