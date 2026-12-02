import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { BankStatus } from '../../shared/api/bank';
import { fakeApi } from '../test/fake-api';
import { account, balances, registerPage } from '../test/ledger-fixtures';
import { renderApp, SIGNED_IN } from '../test/render';

const revolut = account({ name: 'Revolut', balance: balances(90_000, -2_500) });

describe('register header', () => {
  it('names the account, says it is linked, and opens the Working Balance into its parts', async () => {
    const status: BankStatus = {
      configured: true,
      connections: [
        {
          id: 'c0000000-0000-4000-8000-000000000001',
          bank: 'Revolut',
          status: 'active',
          validUntil: '2027-05-19T12:00:00.000Z',
          accounts: [{ uid: 'r-1', name: 'PLN', iban: null, currency: 'PLN', accountId: revolut.id, lastSyncedAt: null }],
        },
      ],
    };
    fakeApi({
      ...SIGNED_IN,
      'GET /api/accounts': { body: { accounts: [revolut] } },
      'GET /api/transactions': { body: registerPage([], { owner: revolut }) },
      'GET /api/bank/status': { body: status },
    });
    renderApp(`/accounts/${revolut.id}`);
    const title = await screen.findByRole('heading', { name: 'Revolut', level: 1 });
    expect(await within(title.parentElement!).findByText('Linked')).toBeInTheDocument();

    const header = screen.getByRole('region', { name: 'Balances' });
    const working = within(header).getByRole('button', { name: /Working Balance/ });
    expect(working).toHaveTextContent(/^900,00\szłWorking Balance$/);
    expect(within(header).queryByText('Cleared Balance')).toBeNull();
    await userEvent.click(working);
    expect(working).toHaveAttribute('aria-expanded', 'true');
    expect(within(header).getByText('Cleared Balance').nextSibling).toHaveTextContent('925,00 zł');
    expect(within(header).getByText('Uncleared Balance').nextSibling).toHaveTextContent('-25,00 zł');
    expect(within(header).getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringContaining('Working Balance'),
      'Reconcile',
      'Edit account',
    ]);
  });
});
