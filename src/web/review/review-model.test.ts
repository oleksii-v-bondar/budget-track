import { describe, expect, it } from 'vitest';
import { account, transaction } from '../test/ledger-fixtures';
import { reviewQueue, swipeState, toGo } from './review-model';

const checking = account({ name: 'Checking' });

describe('review swipe state', () => {
  it('ignores a wobble, then follows the drag towards approve (right) or skip (left)', () => {
    expect(swipeState(5, 360)).toEqual({ direction: null, progress: 0, commit: false });
    // A 360 px card decides at 28 % of its width: 100,8 px.
    expect(swipeState(50.4, 360)).toMatchObject({ direction: 'approve', commit: false });
    expect(swipeState(50.4, 360).progress).toBeCloseTo(0.5);
    expect(swipeState(-101, 360)).toMatchObject({ direction: 'skip', progress: 1, commit: true });
    expect(swipeState(400, 360)).toMatchObject({ direction: 'approve', progress: 1, commit: true });
  });

  it('needs at least 80 px on a narrow card', () => {
    expect(swipeState(79, 200).commit).toBe(false);
    expect(swipeState(80, 200).commit).toBe(true);
  });
});

describe('review queue', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((key) => transaction(checking, key, { approved: false }));
  const approved = transaction(checking, 'done');

  it('keeps the unapproved ones still on the stack, a card brought back by Undo first', () => {
    expect(reviewQueue([a!, approved, b!, c!], new Set([b!.id]), null)).toEqual([a, c]);
    expect(reviewQueue([a!, b!, c!], new Set(), c!.id)).toEqual([c, a, b]);
    expect(reviewQueue([a!, b!], new Set(), approved.id)).toEqual([a, b]);
  });

  it('counts what is left to go', () => {
    expect(toGo(5, 2)).toBe(3);
    expect(toGo(1, 2)).toBe(0);
  });
});
