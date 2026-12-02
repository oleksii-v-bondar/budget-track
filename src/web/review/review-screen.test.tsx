import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { TransactionDto } from '../../shared/api/transactions';
import { fakeApi, type FakeRequest } from '../test/fake-api';
import { account, category, categoryGroups, registerPage, transaction } from '../test/ledger-fixtures';
import { renderApp, SIGNED_IN } from '../test/render';

const checking = account({ name: 'Checking' });
const groceries = category({ name: '🛒 Groceries' });

/** A fake server whose approvals, category changes and undo change what the review reads next. */
function reviewServer(items: TransactionDto[]) {
  let rows = [...items];
  let undo: { label: string } | null = null;
  const approvals: string[] = [];
  const approve = (id: string) => {
    rows = rows.map((row) => (row.id === id ? { ...row, approved: true } : row));
    approvals.push(id);
    undo = { label: 'Approve 1 transaction' };
  };
  return fakeApi({
    ...SIGNED_IN,
    'GET /api/accounts': () => ({
      body: { accounts: [{ ...checking, unapprovedCount: rows.filter((row) => !row.approved).length }] },
    }),
    'GET /api/categories': { body: categoryGroups([{ name: 'Everyday', categories: [groceries] }]) },
    'GET /api/payees': { body: { payees: [] } },
    'GET /api/transactions': () => ({ body: registerPage(rows.filter((row) => !row.approved)) }),
    'POST /api/transactions/bulk': (request: FakeRequest) => {
      const { ids } = request.body as { ids: string[] };
      approve(ids[0]!);
      return { body: { ids } };
    },
    'PATCH /api/transactions/:id': (request: FakeRequest) => {
      const id = request.path.split('/').at(-1)!;
      const body = request.body as { categoryId?: string; approved?: boolean };
      if (body.categoryId) {
        rows = rows.map((row) => (row.id === id ? { ...row, categoryId: groceries.id, categoryName: groceries.name } : row));
      }
      if (body.approved) approve(id);
      return { body: { ...rows.find((row) => row.id === id)!, linkedTo: null } };
    },
    'GET /api/undo': () => ({ body: { undo, redo: null } }),
    'POST /api/undo': () => {
      const id = approvals.pop();
      rows = rows.map((row) => (row.id === id ? { ...row, approved: false } : row));
      undo = null;
      return { body: { undone: { label: 'Approve 1 transaction' }, undo: null, redo: null } };
    },
  });
}

const lidl = transaction(checking, 'lidl', {
  payeeName: 'Lidl',
  categoryId: groceries.id,
  categoryName: groceries.name,
  amount: -2_500,
  approved: false,
  cleared: 'cleared',
});
const kiosk = transaction(checking, 'kiosk', { date: '2026-11-18', payeeName: 'Kiosk', amount: -1_000, approved: false });

const writes = (requests: FakeRequest[]) => requests.filter((r) => r.method !== 'GET').map(({ method, path, body }) => ({ method, path, body }));
const topCard = () => screen.getByTestId('review-card');

describe('review', () => {
  it('approves, undoes, skips, categorizes, and is all caught up', async () => {
    const { requests } = reviewServer([lidl, kiosk]);
    renderApp('/review');
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: '2 to go' })).toBeInTheDocument();
    expect(topCard()).toHaveTextContent('Checking');
    expect(topCard()).toHaveTextContent('November 20, 2026');
    expect(topCard()).toHaveTextContent('25,00 zł');
    expect(within(topCard()).getByText('🛒 Groceries')).toBeInTheDocument();
    expect(screen.getByTestId('review-card-next')).toHaveTextContent('Kiosk');
    expect(screen.getByRole('button', { name: 'Undo the last approval' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(topCard()).toHaveTextContent('Kiosk'));
    expect(screen.getByRole('heading', { name: '1 to go' })).toBeInTheDocument();
    expect(within(topCard()).getByText('Category Needed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();

    // Undo brings the approved one back on top.
    await user.click(screen.getByRole('button', { name: 'Undo the last approval' }));
    await waitFor(() => expect(topCard()).toHaveTextContent('Lidl'));
    await waitFor(() => expect(screen.getByRole('heading', { name: '2 to go' })).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Skip for Now' }));
    await waitFor(() => expect(topCard()).toHaveTextContent('Kiosk'));
    expect(screen.getByRole('heading', { name: '1 to go' })).toBeInTheDocument();

    // Categorize picks a category and approves.
    await user.click(screen.getByRole('button', { name: 'Categorize' }));
    const picker = screen.getByRole('dialog', { name: 'Select Category' });
    await user.click(within(picker).getByRole('option', { name: /Groceries/ }));
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeInTheDocument();
    expect(screen.getByText('1 transaction skipped for now.')).toBeInTheDocument();

    expect(writes(requests)).toEqual([
      { method: 'POST', path: '/api/transactions/bulk', body: { ids: [lidl.id], action: { type: 'approve' }, confirmReconciled: false } },
      { method: 'POST', path: '/api/undo', body: undefined },
      {
        method: 'PATCH',
        path: `/api/transactions/${kiosk.id}`,
        body: { categoryId: groceries.id, approved: true, confirmReconciled: false },
      },
    ]);
    await user.click(screen.getByRole('button', { name: 'Review skipped' }));
    expect(topCard()).toHaveTextContent('Lidl');
  });

  it('swipes right to approve and left to skip, with a mouse or a finger', async () => {
    const { requests } = reviewServer([lidl, kiosk]);
    renderApp('/review');
    await screen.findByRole('heading', { name: '2 to go' });

    // Left with a finger: skipped (nothing sent).
    fireEvent.touchStart(topCard(), { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchMove(topCard(), { touches: [{ clientX: 60, clientY: 305 }] });
    expect(topCard()).toHaveTextContent('Skip for Now');
    fireEvent.touchEnd(topCard(), { touches: [] });
    await waitFor(() => expect(topCard()).toHaveTextContent('Kiosk'));

    // A short drag snaps back.
    fireEvent.pointerDown(topCard(), { pointerType: 'mouse', button: 0, clientX: 100, clientY: 300 });
    fireEvent.pointerMove(topCard(), { pointerType: 'mouse', clientX: 140, clientY: 300 });
    fireEvent.pointerUp(topCard(), { pointerType: 'mouse', clientX: 140, clientY: 300 });
    expect(topCard()).toHaveTextContent('Kiosk');

    // Right with the mouse: a card that needs a category asks for one first.
    fireEvent.pointerDown(topCard(), { pointerType: 'mouse', button: 0, clientX: 100, clientY: 300 });
    fireEvent.pointerMove(topCard(), { pointerType: 'mouse', clientX: 300, clientY: 300 });
    expect(topCard()).toHaveTextContent('Approve');
    fireEvent.pointerUp(topCard(), { pointerType: 'mouse', clientX: 300, clientY: 300 });
    expect(screen.getByRole('dialog', { name: 'Select Category' })).toBeInTheDocument();
    expect(writes(requests)).toEqual([]);
  });
});
