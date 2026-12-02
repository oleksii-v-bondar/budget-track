import type { TransactionDto } from '../../shared/api/transactions';

/** What a swipe of the review card decides: right approves, left skips for now. */
export type SwipeDirection = 'approve' | 'skip';

export interface SwipeState {
  /** Which way the card is going (null while it has hardly moved). */
  direction: SwipeDirection | null;
  /** 0…1: how far towards the point where letting go decides (the overlays fade in with it). */
  progress: number;
  /** Letting go here decides. */
  commit: boolean;
}

/** A drag shorter than this is a tap or a wobble, not a swipe. */
const DEAD_ZONE = 8;

/** How far a card must travel to decide: a good quarter of its width, at least 80 px. */
export const swipeThreshold = (width: number) => Math.max(80, width * 0.28);

/** The review card's state for a horizontal drag of `dx` pixels on a card `width` wide. */
export function swipeState(dx: number, width: number): SwipeState {
  const distance = Math.abs(dx);
  if (distance < DEAD_ZONE) return { direction: null, progress: 0, commit: false };
  const threshold = swipeThreshold(width);
  return {
    direction: dx > 0 ? 'approve' : 'skip',
    progress: Math.min(1, distance / threshold),
    commit: distance >= threshold,
  };
}

/**
 * The cards still to review, in the register's order (newest first): the unapproved transactions without those that
 * left the stack (approved, or skipped for now); `first` (one an Undo brought back) goes on top.
 */
export function reviewQueue(transactions: TransactionDto[], gone: ReadonlySet<string>, first: string | null): TransactionDto[] {
  const queue = transactions.filter((t) => !t.approved && !gone.has(t.id));
  const index = first === null ? -1 : queue.findIndex((t) => t.id === first);
  if (index <= 0) return queue;
  return [queue[index]!, ...queue.slice(0, index), ...queue.slice(index + 1)];
}

/** "N to go": the transactions waiting for approval, less those skipped for now or being approved. */
export const toGo = (unapproved: number, leftStack: number) => Math.max(0, unapproved - leftStack);
