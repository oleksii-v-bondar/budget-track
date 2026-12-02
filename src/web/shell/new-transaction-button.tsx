import { useLocation, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { FullSheet } from '../transactions/full-sheet';
import { TransactionForm } from '../transactions/transaction-form';
import { cx } from '../ui/cx';
import { PlusIcon } from '../ui/icons';

/** True while the page is being scrolled down (away from the top); false at the top and as soon as it scrolls up. */
export function useScrollingDown(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const update = () => {
      const y = window.scrollY;
      if (y <= 24) setDown(false);
      else if (Math.abs(y - last) > 4) setDown(y > last);
      last = y;
    };
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return down;
}

/**
 * The floating "+ Transaction" pill above the tab bar, which shrinks to a round "+" while the page scrolls down; in an
 * account's register it starts in that account.
 */
export function NewTransactionButton() {
  const [open, setOpen] = useState(false);
  const { accountId } = useParams({ strict: false });
  const { pathname } = useLocation();
  const collapsed = useScrollingDown();
  const close = () => setOpen(false);
  if (pathname === '/transactions/new') return null;
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+max(0.75rem,env(safe-area-inset-bottom)))] z-20 mx-auto flex max-w-[480px] justify-end px-5">
        <button
          type="button"
          aria-label="New transaction"
          aria-haspopup="dialog"
          data-collapsed={collapsed || undefined}
          onClick={() => setOpen(true)}
          className={cx(
            'pointer-events-auto flex h-[2.9rem] items-center gap-2 overflow-hidden rounded-full bg-glass text-[17px] font-semibold whitespace-nowrap text-white shadow-[0_8px_28px_rgb(0_0_0/0.5)] ring-1 ring-white/12 backdrop-blur-xl transition-all duration-200 hover:bg-white/15',
            // The "+" stays put on the left while the pill shrinks to a circle around it.
            collapsed ? 'w-[2.9rem] pl-[0.7rem]' : 'w-[11.25rem] pl-7',
          )}
        >
          <PlusIcon className="size-6 shrink-0" />
          <span className={cx('transition-opacity duration-200', collapsed && 'opacity-0')}>
            Transaction
          </span>
        </button>
      </div>
      <FullSheet open={open} onClose={close} label="New transaction">
        {open && <TransactionForm prefill={accountId ? { accountId } : {}} onDone={close} onClose={close} />}
      </FullSheet>
    </>
  );
}
