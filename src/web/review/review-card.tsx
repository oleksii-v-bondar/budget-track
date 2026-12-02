import { type PointerEvent, type TouchEvent, useRef, useState } from 'react';
import type { TransactionDto } from '../../shared/api/transactions';
import { formatDayHeading, formatMoney } from '../lib/format';
import { categoryLabel, needsCategory, payeeLabel, shownAmount } from '../register/register-days';
import { CategoryNeededChip } from '../register/transaction-row';
import { ClockIcon } from '../transactions/icons';
import { Monogram } from '../transactions/sheet-rows';
import { cx } from '../ui/cx';
import { CalendarIcon, CheckIcon, CloseIcon, PencilIcon, SearchIcon } from '../ui/icons';
import { type SwipeDirection, type SwipeState, swipeState } from './review-model';

/** No swipe under way. */
const AT_REST: SwipeState = { direction: null, progress: 0, commit: false };

/**
 * A horizontal drag of the review card, by mouse or pen (pointer events) or by finger (touch events; the pointer
 * events a touch also fires are left out). A vertical drag stays the page's. `onMove` follows the drag; letting go
 * calls `onRelease`.
 */
function useSwipe(enabled: boolean, onMove: (state: SwipeState) => void, onRelease: (state: SwipeState) => void) {
  const [dx, setDx] = useState(0);
  const [width, setWidth] = useState(320);
  const [dragging, setDragging] = useState(false);
  const origin = useRef<{ x: number; y: number; width: number; horizontal: boolean | null } | null>(null);
  const offset = useRef(0);

  const begin = (x: number, y: number, target: EventTarget, card: HTMLElement) => {
    if (!enabled || (target instanceof Element && target.closest('button, a'))) return false;
    origin.current = { x, y, width: card.offsetWidth || 320, horizontal: null };
    offset.current = 0;
    setWidth(origin.current.width);
    setDragging(true);
    return true;
  };
  const move = (x: number, y: number) => {
    const start = origin.current;
    if (!start) return;
    const [moveX, moveY] = [x - start.x, y - start.y];
    if (start.horizontal === null && Math.hypot(moveX, moveY) > 6) start.horizontal = Math.abs(moveX) >= Math.abs(moveY);
    if (!start.horizontal) return;
    offset.current = moveX;
    setDx(moveX);
    onMove(swipeState(moveX, start.width));
  };
  const end = () => {
    const start = origin.current;
    if (!start) return;
    origin.current = null;
    setDragging(false);
    const state = swipeState(offset.current, start.width);
    offset.current = 0;
    setDx(0);
    onMove(AT_REST);
    onRelease(state);
  };

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'touch' || event.button > 0) return;
      if (begin(event.clientX, event.clientY, event.target, event.currentTarget)) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch') move(event.clientX, event.clientY);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch') end();
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch') end();
    },
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      if (touch && event.touches.length === 1) begin(touch.clientX, touch.clientY, event.target, event.currentTarget);
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      if (touch) move(touch.clientX, touch.clientY);
    },
    onTouchEnd: end,
    onTouchCancel: end,
  };
  return { dx, dragging, state: swipeState(dx, width), handlers };
}

/** Whether "Other" may change the card's category: a plain budget transaction (not a split or a transfer). */
export const canCategorize = (transaction: TransactionDto, onBudget: boolean) =>
  onBudget && !transaction.isSplit && !transaction.transfer && !transaction.isStartingBalance;

export interface ReviewCardProps {
  transaction: TransactionDto;
  onBudget: boolean;
  /** The card on top takes swipes and taps; the next one peeks out behind it. */
  top: boolean;
  /** How far the top card has gone (0…1), for the card behind to come forward. */
  progress?: number;
  /** The card is flying off after a decision. */
  leaving: SwipeDirection | null;
  onDecide: (direction: SwipeDirection) => void;
  onEdit: () => void;
  onOther: () => void;
  /** Follows the top card's drag. */
  onDrag?: (state: SwipeState) => void;
}

/**
 * One transaction to review, as a YNAB card: the account, "✎ Edit", the date, the amount (a purchase with its Revolut
 * round-up), the payee, and at the bottom the category it would get ("🔍 Other" picks another) or "Category Needed".
 * Swiping right approves (the card turns indigo, "✓ Approve"); left skips it for now ("✕ Skip for Now").
 */
export function ReviewCard({ transaction, onBudget, top, progress = 0, leaving, onDecide, onEdit, onOther, onDrag }: ReviewCardProps) {
  const swipe = useSwipe(
    top && leaving === null,
    (state) => onDrag?.(state),
    (state) => {
      if (state.commit && state.direction) onDecide(state.direction);
    },
  );
  const shown = leaving ? { direction: leaving, progress: 1 } : swipe.state;
  const amount = shownAmount(transaction);
  const missing = needsCategory(transaction, onBudget);
  const label = categoryLabel(transaction, onBudget);
  let transform: string;
  if (!top) transform = `translateY(${(1 - progress) * 30}px) scale(${0.94 + 0.06 * progress})`;
  else if (leaving) transform = `translateX(${leaving === 'approve' ? 150 : -150}%) rotate(${leaving === 'approve' ? 18 : -18}deg)`;
  else transform = `translateX(${swipe.dx}px) rotate(${swipe.dx / 22}deg)`;

  return (
    <article
      aria-label={`${payeeLabel(transaction)}, ${formatMoney(amount, transaction.currency)}`}
      aria-hidden={top ? undefined : true}
      data-testid={top ? 'review-card' : 'review-card-next'}
      {...(top ? swipe.handlers : {})}
      style={{ transform, transition: swipe.dragging ? 'none' : 'transform 280ms ease-out, filter 280ms' }}
      className={cx(
        'absolute inset-0 flex touch-pan-y flex-col overflow-hidden rounded-[32px] bg-[#1b1d31] shadow-[0_20px_50px_rgba(0,0,0,0.55)] ring-1 ring-white/10 select-none',
        top ? 'z-10 cursor-grab active:cursor-grabbing' : 'pointer-events-none brightness-75',
      )}
    >
      <div className="relative flex flex-1 flex-col bg-linear-to-b from-[#4b4d61] to-[#2a2c40] px-6 pt-6 pb-8 [border-bottom-left-radius:50%_26px] [border-bottom-right-radius:50%_26px]">
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2.5 text-[17px]">
            <Monogram name={transaction.accountName} className="size-8" />
            <span className="truncate">{transaction.accountName}</span>
          </span>
          <button
            type="button"
            tabIndex={top ? undefined : -1}
            onClick={onEdit}
            className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-black/30 px-4 text-[17px] font-semibold hover:bg-black/40"
          >
            <PencilIcon className="size-[18px]" />
            Edit
          </button>
        </div>
        <div className="my-auto flex flex-col gap-1 pt-6">
          <p className="flex items-center gap-2 text-[17px] text-gray-200">
            <CalendarIcon className="size-5" />
            {formatDayHeading(transaction.date)}
            {transaction.bankPending && (
              <span className="ml-1 inline-flex items-center gap-1 text-muted">
                <ClockIcon className="size-4" />
                Pending
              </span>
            )}
          </p>
          <p className={cx('text-[44px] leading-tight font-bold tabular-nums', amount > 0 && 'text-lime')}>
            {formatMoney(Math.abs(amount), transaction.currency)}
          </p>
          {transaction.roundUp && (
            <p className="text-sm text-gray-300">
              incl. {formatMoney(-transaction.roundUp.amount, transaction.currency)} round-up
            </p>
          )}
          <p className="line-clamp-2 text-[22px] leading-snug font-semibold break-words">{payeeLabel(transaction)}</p>
          {transaction.memo && <p className="truncate text-[15px] text-gray-300">{transaction.memo}</p>}
        </div>
      </div>
      <div className="flex min-h-24 flex-wrap items-center gap-3 px-6 py-5">
        {missing ? (
          <CategoryNeededChip className="min-h-11 px-3.5 text-[17px]" />
        ) : (
          label && (
            <span className="max-w-full truncate rounded-xl bg-surface px-3.5 py-2 text-[17px] font-semibold ring-2 ring-brand">
              {label}
            </span>
          )
        )}
        {!missing && canCategorize(transaction, onBudget) && (
          <button
            type="button"
            tabIndex={top ? undefined : -1}
            onClick={onOther}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-raised px-3.5 text-[17px] font-semibold hover:bg-white/10"
          >
            <SearchIcon className="size-5 text-muted" />
            Other
          </button>
        )}
      </div>
      {top && shown.direction === 'approve' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#322e8c]"
          style={{ opacity: Math.max(0.15, shown.progress) * 0.9 }}
        >
          <span className="absolute top-12 left-8 flex flex-col items-center gap-2 text-2xl font-semibold">
            <span className="flex size-20 items-center justify-center rounded-full ring-4 ring-white">
              <CheckIcon className="size-10" strokeWidth={2.5} />
            </span>
            Approve
          </span>
        </div>
      )}
      {top && shown.direction === 'skip' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#5d5f73]"
          style={{ opacity: Math.max(0.15, shown.progress) * 0.85 }}
        >
          <span className="absolute top-10 right-6 flex flex-col items-center gap-2 text-2xl font-semibold">
            <span className="relative flex size-20 items-center justify-center">
              <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx="40" cy="40" r="37" fill="none" strokeWidth="4" className="stroke-white/30" />
                <circle
                  cx="40"
                  cy="40"
                  r="37"
                  fill="none"
                  strokeWidth="4"
                  strokeLinecap="round"
                  className="stroke-white"
                  strokeDasharray={2 * Math.PI * 37}
                  strokeDashoffset={2 * Math.PI * 37 * (1 - shown.progress)}
                />
              </svg>
              <CloseIcon className="size-10" strokeWidth={2.5} />
            </span>
            Skip for Now
          </span>
        </div>
      )}
    </article>
  );
}
