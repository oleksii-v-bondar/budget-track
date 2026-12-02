import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi } from '../test/fake-api';
import { account, balances } from '../test/ledger-fixtures';
import { renderApp, SIGNED_IN } from '../test/render';

const checking = account({ name: 'Checking', balance: balances(123_456) });
const euro = account({
  name: 'Euro savings',
  type: 'savings',
  currency: 'EUR',
  balance: balances(10_000),
  balanceBase: balances(42_000),
  latestRate: { rate: '4.300000', effectiveDate: '2026-11-20' },
  balanceAtLatestRate: 43_000,
});
const card = account({ name: 'Visa', type: 'credit_card', balance: balances(-5_000), unapprovedCount: 2 });
const old = account({ name: 'Old savings', type: 'savings', closed: true });

async function openAccounts(accounts = [checking, euro, card, old]) {
  fakeApi({ ...SIGNED_IN, 'GET /api/accounts': { body: { accounts } } });
  const app = renderApp('/accounts');
  await screen.findByRole('heading', { name: 'Accounts' });
  return { ...app, user: userEvent.setup() };
}

const text = (element: Element) => element.textContent!.replace(/\u00a0/g, ' ');

describe('accounts screen', () => {
  it('groups the open accounts with their PLN totals; foreign ones show ≈ PLN', async () => {
    await openAccounts();
    const cash = await screen.findByRole('list', { name: 'Cash accounts' });
    expect(within(cash).getAllByRole('link').map(text)).toEqual([
      // The initial, then the name.
      'CChecking1 234,56 zł',
      'EEuro savings100,00 EUR≈ 430,00 zł',
    ]);
    expect(screen.getByTestId('total-cash')).toHaveTextContent('1 654,56 zł');
    expect(screen.getByTestId('total-credit')).toHaveTextContent('-50,00 zł');
    // A blue dot (and, for a screen reader, words) for the transactions to approve.
    expect(text(screen.getByRole('link', { name: /Visa/ }))).toBe('VVisa, 2 to approve-50,00 zł');
  });

  it('folds a group away', async () => {
    const { user } = await openAccounts();
    await user.click(await screen.findByRole('button', { name: 'Cash' }));
    expect(screen.queryByRole('list', { name: 'Cash accounts' })).toBeNull();
    expect(screen.getByTestId('total-cash')).toBeInTheDocument();
  });

  it('keeps closed accounts in a collapsed section', async () => {
    const { user } = await openAccounts();
    const toggle = await screen.findByRole('button', { name: '1 closed account' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Old savings')).toBeNull();
    await user.click(toggle);
    expect(within(screen.getByRole('list', { name: 'Closed accounts' })).getByText('Old savings')).toBeInTheDocument();
  });

  it("opens an account's register, the add-account wizard and the bank connections", async () => {
    const { user, history } = await openAccounts();
    await user.click(await screen.findByRole('link', { name: /Visa/ }));
    await waitFor(() => expect(history.location.pathname).toBe(`/accounts/${card.id}`));
    history.push('/accounts');
    await user.click(await screen.findByRole('button', { name: 'Add Account' }));
    expect(screen.getByRole('dialog', { name: 'Add Account' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('link', { name: 'Manage Bank Connections' }));
    await waitFor(() => expect(history.location.pathname).toBe('/settings/bank'));
  });

  it('invites to add the first account', async () => {
    await openAccounts([]);
    expect(await screen.findByText('Add your first account to start budgeting.')).toBeInTheDocument();
  });
});
