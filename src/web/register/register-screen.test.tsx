import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ScheduledDto } from '../../shared/api/scheduled';
import { fakeApi, type FakeRequest, writes } from '../test/fake-api';
import { account, balances, category, categoryGroups, idFor, payee, registerPage, transaction } from '../test/ledger-fixtures';
import { renderApp, SIGNED_IN } from '../test/render';

const checking = account({ name: 'Checking', balance: balances(90_000, -2_500) });
const tracking = account({ name: 'House', type: 'other_asset', balance: balances(50_000_000) });

const lidl = transaction(checking, 'lidl', {
  date: '2026-11-20',
  payeeName: 'Lidl',
  categoryName: 'Groceries',
  memo: 'weekly',
  amount: -2_500,
  flag: 'red',
});
const salary = transaction(checking, 'salary', {
  date: '2026-11-20',
  payeeName: 'Employer',
  categoryName: 'Ready to Assign',
  amount: 500_000,
  cleared: 'reconciled',
});
const kiosk = transaction(checking, 'kiosk', { date: '2026-11-18', payeeName: 'Kiosk', cleared: 'cleared', approved: false });
const valuation = transaction(tracking, 'valuation', { date: '2026-11-01', payeeName: 'Valuation', amount: 100_000 });

const registerPaths = (requests: FakeRequest[]) =>
  requests.filter((r) => /^\/api\/transactions(\?|$)/.test(r.path)).map((r) => decodeURIComponent(r.path));

function registerRoutes(pages: Record<string, ReturnType<typeof registerPage>>) {
  return {
    ...SIGNED_IN,
    'GET /api/accounts': { body: { accounts: [checking, tracking] } },
    'GET /api/transactions': (request: FakeRequest) => {
      const query = new URL(request.path, 'http://x').searchParams;
      return { body: pages[query.get('cursor') ?? 'first']! };
    },
  };
}

describe('register', () => {
  it("shows one account's balances and its transactions by date", async () => {
    const { requests } = fakeApi(registerRoutes({ first: registerPage([lidl, salary, kiosk], { owner: checking }) }));
    renderApp(`/accounts/${checking.id}`);
    const header = await screen.findByRole('region', { name: 'Balances' });
    expect(screen.getByRole('heading', { name: 'Checking', level: 1 })).toBeInTheDocument();
    expect(within(header).getByTestId('working-balance')).toHaveTextContent('900,00 zł');
    expect(within(header).queryByText('Cleared')).toBeNull();
    await userEvent.click(within(header).getByRole('button', { name: /Working Balance/ }));
    expect(within(header).getByText('Cleared').nextSibling).toHaveTextContent('925,00 zł');
    expect(within(header).getByText('Uncleared').nextSibling).toHaveTextContent('-25,00 zł');
    expect(within(header).getByText('Working').nextSibling).toHaveTextContent('900,00 zł');
    expect(requests.find((r) => r.path.startsWith('/api/transactions'))!.path).toBe(
      `/api/transactions?accountId=${checking.id}`,
    );

    const day = screen.getByRole('region', { name: 'November 20, 2026' });
    expect(within(day).getByRole('heading', { name: 'November 20, 2026' })).toBeInTheDocument();
    const [first, second] = within(day).getAllByRole('listitem');
    expect(first).toHaveTextContent('Lidl-25,00 złGroceriesweekly');
    expect(within(first!).getByRole('img', { name: 'Red flag' })).toBeInTheDocument();
    expect(within(first!).getByRole('img', { name: 'Uncleared' })).toBeInTheDocument();
    expect(second).toHaveTextContent('Employer5 000,00 złReady to Assign');
    expect(within(second!).getByRole('img', { name: 'Reconciled' })).toBeInTheDocument();
    const earlier = screen.getByRole('region', { name: 'November 18, 2026' });
    expect(within(earlier).getByRole('listitem')).toHaveTextContent('Kiosk-10,00 złCategory Needed');
    // A yellow edge for the missing category (it also waits for approval); none on approved rows.
    expect(within(earlier).getByRole('img', { name: 'Unapproved' })).toHaveAttribute('data-edge', 'category');
    expect(within(day).queryByRole('img', { name: 'Unapproved' })).toBeNull();
    expect(within(earlier).getByRole('img', { name: 'Cleared' })).toBeInTheDocument();
  });

  it('loads the next page from the cursor', async () => {
    const cursor = `2026-11-18_${kiosk.id}`;
    const { requests } = fakeApi(
      registerRoutes({
        first: registerPage([lidl, salary, kiosk], { nextCursor: cursor }),
        [cursor]: registerPage([valuation]),
      }),
    );
    renderApp('/transactions');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('region', { name: 'November 1, 2026' })).toHaveTextContent('Valuation1 000,00 złHouse');
    expect(requests.filter((r) => r.path.startsWith('/api/transactions')).map((r) => r.path)).toEqual([
      '/api/transactions',
      `/api/transactions?cursor=${encodeURIComponent(cursor)}`,
    ]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull());
  });

  it('names the account of each row in All accounts', async () => {
    fakeApi(registerRoutes({ first: registerPage([kiosk, valuation]) }));
    renderApp('/transactions');
    expect(await screen.findByRole('heading', { name: 'Spending' })).toBeInTheDocument();
    const kioskRow = (await screen.findByText('Kiosk')).closest('li')!;
    expect(kioskRow).toHaveTextContent('Kiosk-10,00 złCategory NeededChecking');
    expect(screen.getByText('House')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Balances' })).toBeNull();
  });

  it('offers to review new transactions; their list approves one or all of them', async () => {
    const tennis = transaction(checking, 'tennis', { payeeName: 'Legia Tenis', amount: -9_900, approved: false });
    const { requests } = fakeApi({
      ...registerRoutes({ first: registerPage([kiosk, tennis]) }),
      'GET /api/accounts': { body: { accounts: [{ ...checking, unapprovedCount: 2 }, tracking] } },
      'POST /api/transactions/bulk': { body: { ids: [] } },
    });
    const { history } = renderApp('/transactions');
    const user = userEvent.setup();
    expect(await screen.findByText('New transactions')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/review');
    // The review's list view.
    await act(() => history.push('/transactions?unapproved=true'));
    await waitFor(() => expect(registerPaths(requests).at(-1)).toBe('/api/transactions?unapproved=true'));
    expect(await screen.findByText('2 to review')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();

    await user.click(screen.getByRole('button', { name: /^Approve Legia Tenis -99,00\szł$/ }));
    await user.click(screen.getByRole('button', { name: 'Approve all' }));
    const approvals = requests.filter((r) => r.path === '/api/transactions/bulk').map((r) => r.body);
    expect(approvals).toEqual([
      { ids: [tennis.id], action: { type: 'approve' }, confirmReconciled: false },
      { ids: [kiosk.id, tennis.id], action: { type: 'approve' }, confirmReconciled: false },
    ]);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(history.location.search).toBe(''));
  });

  it('makes a transaction under review a transfer to the account tapped, approving it', async () => {
    const savings = account({ name: 'Savings', type: 'savings' });
    const topUp = transaction(checking, 'top-up', { payeeName: 'Revolut', amount: -9_900, approved: false });
    const { requests } = fakeApi({
      ...registerRoutes({ first: registerPage([topUp]) }),
      'GET /api/accounts': { body: { accounts: [{ ...checking, unapprovedCount: 1 }, tracking, savings] } },
      [`PATCH /api/transactions/${topUp.id}`]: { body: { ...topUp, linkedTo: null } },
    });
    renderApp('/transactions?unapproved=true');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Mark Revolut -99,00\szł as a transfer$/ }));
    const sheet = screen.getByRole('dialog', { name: 'Transfer' });
    const choices = within(sheet).getByRole('list', { name: 'To account' });
    expect(within(choices).getAllByRole('button').map((b) => b.textContent)).toEqual(['House', 'Savings']);
    await user.click(within(choices).getByRole('button', { name: 'Savings' }));
    expect(await screen.findByText('Transfer to Savings created')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(requests.filter((r) => r.method === 'PATCH').map(({ path, body }) => ({ path, body }))).toEqual([
      { path: `/api/transactions/${topUp.id}`, body: { payeeId: savings.transferPayeeId, approved: true, confirmReconciled: false } },
    ]);
  });

  it('marks a pending transaction, also in its sheet, which still approves it', async () => {
    const zabka = transaction(checking, 'zabka', { payeeName: 'Żabka', amount: -1_250, approved: false, bankPending: true });
    fakeApi({
      ...registerRoutes({ first: registerPage([zabka, lidl]) }),
      'GET /api/categories': { body: categoryGroups([]) },
      'GET /api/payees': { body: { payees: [] } },
    });
    renderApp('/transactions');
    const pending = await screen.findByRole('region', { name: 'Pending' });
    const row = within(pending).getByText('Żabka').closest('li')!;
    expect(within(row).getByRole('img', { name: 'Pending' })).toBeInTheDocument();
    expect(within(pending).queryByText('Lidl')).toBeNull();
    expect(within(screen.getByText('Lidl').closest('li')!).queryByRole('img', { name: 'Pending' })).toBeNull();
    await userEvent.click(within(pending).getByRole('button', { name: 'Pending' }));
    expect(within(pending).queryByText('Żabka')).toBeNull();
    await userEvent.click(within(pending).getByRole('button', { name: 'Pending' }));

    await userEvent.click(within(screen.getByText('Żabka').closest('li')!).getByRole('button'));
    const sheet = screen.getByRole('dialog', { name: 'Edit transaction' });
    expect(within(sheet).getByText('Pending at the bank')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  it('shows a purchase with its Revolut round-up at the rounded amount; its sheet edits the purchase', async () => {
    const zabka = transaction(checking, 'zabka', {
      payeeName: 'Żabka',
      amount: -1_125,
      roundUp: { id: idFor('txn:round-up'), amount: -375, amountBase: -375 },
    });
    fakeApi({
      ...registerRoutes({ first: registerPage([zabka]) }),
      'GET /api/categories': { body: categoryGroups([]) },
      'GET /api/payees': { body: { payees: [] } },
    });
    renderApp('/transactions');
    const row = (await screen.findByText('Żabka')).closest('li')!;
    expect(row).toHaveTextContent('-15,00 zł');
    expect(row).toHaveTextContent('incl. 3,75 zł round-up');

    await userEvent.click(within(row).getByRole('button'));
    const sheet = screen.getByRole('dialog', { name: 'Edit transaction' });
    expect(within(sheet).getByRole('button', { name: 'Amount' })).toHaveTextContent('11,25 zł');
    expect(within(sheet).getByText('+ 3,75 zł Revolut round-up (same category)')).toBeInTheDocument();
  });

  it("starts a new transaction from an account's register in that account", async () => {
    fakeApi({
      ...registerRoutes({ first: registerPage([], { owner: checking }) }),
      'GET /api/categories': { body: categoryGroups([]) },
      'GET /api/payees': { body: { payees: [] } },
    });
    renderApp(`/accounts/${checking.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'New transaction' }));
    const sheet = screen.getByRole('dialog', { name: 'New transaction' });
    expect(await within(sheet).findByLabelText('Account')).toHaveValue(checking.id);
  });

  it('says when an account does not exist', async () => {
    fakeApi(registerRoutes({ first: registerPage([]) }));
    renderApp('/accounts/00000000-0000-4000-8000-000000000000');
    expect(await screen.findByText("This account doesn't exist.")).toBeInTheDocument();
  });
});

describe('register search and filters', () => {
  const groceries = category({ name: 'Groceries' });
  const lidlPayee = payee({ name: 'Lidl' });

  function openFiltered(path: string) {
    const server = fakeApi({
      ...registerRoutes({ first: registerPage([lidl], { owner: checking }) }),
      'GET /api/categories': { body: categoryGroups([{ name: 'Everyday', categories: [groceries] }]) },
      'GET /api/payees': { body: { payees: [lidlPayee] } },
    });
    const app = renderApp(path);
    return { ...server, ...app, user: userEvent.setup() };
  }

  it('searches the text and keeps it in the URL', async () => {
    const { user, requests, history } = openFiltered(`/accounts/${checking.id}`);
    await user.click(await screen.findByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search transactions' }), 'lidl{Enter}');
    await waitFor(() => expect(history.location.search).toBe('?q=lidl'));
    await waitFor(() => expect(registerPaths(requests).at(-1)).toBe(`/api/transactions?accountId=${checking.id}&q=lidl`));
    await user.clear(screen.getByRole('searchbox', { name: 'Search transactions' }));
    await waitFor(() => expect(history.location.search).toBe(''));
  });

  it('applies the filter sheet and removes a filter by its chip', async () => {
    const { user, requests, history } = openFiltered('/transactions?flag=red');
    expect(await screen.findByRole('button', { name: 'Remove the filter Red flag' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filters (1)' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(sheet).getByLabelText('Flag')).toHaveValue('red');
    fireEvent.change(within(sheet).getByLabelText('From'), { target: { value: '2026-11-01' } });
    fireEvent.change(within(sheet).getByLabelText('To'), { target: { value: '2026-10-31' } });
    await user.type(within(sheet).getByLabelText('Amount from'), '-100');
    await user.selectOptions(within(sheet).getByLabelText('Category'), 'Groceries');
    await user.selectOptions(within(sheet).getByLabelText('Payee'), 'Lidl');
    await user.click(within(sheet).getByLabelText('Only unapproved'));
    await user.click(within(sheet).getByRole('button', { name: 'Show transactions' }));
    expect(within(sheet).getByLabelText('To')).toHaveAccessibleDescription('The end date must not be before the start date.');
    fireEvent.change(within(sheet).getByLabelText('To'), { target: { value: '' } });
    await user.click(within(sheet).getByRole('button', { name: 'Show transactions' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const chips = screen.getByRole('list', { name: 'Active filters' });
    expect(within(chips).getAllByRole('button').map((chip) => chip.textContent)).toEqual([
      'From 01.11.2026',
      'At least -100,00',
      'Category: Groceries',
      'Payee: Lidl',
      'Red flag',
    ]);
    await waitFor(() =>
      expect(registerPaths(requests).at(-1)).toBe(
        `/api/transactions?from=2026-11-01&categoryId=${groceries.id}&payeeId=${lidlPayee.id}&flag=red&minAmount=-10000&unapproved=true`,
      ),
    );
    await user.click(within(chips).getByRole('button', { name: 'Remove the filter Red flag' }));
    await waitFor(() => expect(history.location.search).not.toContain('flag'));
    expect(screen.getByRole('button', { name: 'Filters (5)' })).toBeInTheDocument();
  });

  it('lists upcoming scheduled transactions above the register, marks entered ones and enters one now', async () => {
    const rent: ScheduledDto = {
      id: idFor('scheduled:rent'),
      accountId: checking.id,
      accountName: 'Checking',
      currency: 'PLN',
      payeeId: null,
      payeeName: 'Landlord',
      categoryId: null,
      categoryName: 'Rent',
      amount: -250_000,
      memo: null,
      flag: null,
      fxRate: null,
      transferAccountId: null,
      frequency: 'monthly',
      nextDate: '2026-12-04',
      isSplit: false,
      lines: [],
    };
    const entered = transaction(checking, 'rent', { payeeName: 'Landlord', approved: false, scheduledFrom: true });
    const { requests } = fakeApi({
      ...registerRoutes({ first: registerPage([entered, lidl], { owner: checking }) }),
      'GET /api/scheduled': { body: { scheduled: [rent] } },
      'POST /api/scheduled/:id/enter-now': { body: { id: idFor('txn:new') } },
    });
    renderApp(`/accounts/${checking.id}`);
    const upcoming = await screen.findByRole('region', { name: 'Upcoming' });
    expect(within(upcoming).getByRole('button', { name: 'Upcoming 1' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(upcoming).getByRole('listitem')).toHaveTextContent('Landlord-2 500,00 złRentFri, 4 Dec');
    expect(within(screen.getByRole('region', { name: 'November 20, 2026' })).getAllByText('Scheduled')).toHaveLength(1);

    await userEvent.click(within(upcoming).getByRole('button', { name: /Landlord/ }));
    const sheet = screen.getByRole('dialog', { name: 'Scheduled transaction' });
    expect(sheet).toHaveTextContent('Monthly');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Enter now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(writes(requests)).toEqual([{ method: 'POST', path: `/api/scheduled/${rent.id}/enter-now`, body: undefined }]);
  });

  it('says when nothing matches', async () => {
    fakeApi({ ...SIGNED_IN, 'GET /api/accounts': { body: { accounts: [checking] } }, 'GET /api/transactions': { body: registerPage([]) } });
    renderApp('/transactions?q=nothing');
    expect(await screen.findByText('No transactions match.')).toBeInTheDocument();
  });
});
