import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { addMonths } from '../../engine/dates';
import { thisMonth } from '../lib/format';
import { budgetMonth, monthOfPath, rtaBreakdown, sampleBudget } from '../test/budget-fixtures';
import { fakeApi } from '../test/fake-api';
import { account, balances } from '../test/ledger-fixtures';
import { renderApp, SIGNED_IN } from '../test/render';

const checking = account({ name: 'Checking', balance: balances(250_000), unapprovedCount: 2 });
const card = account({ name: 'Visa', type: 'credit_card', balance: balances(-40_000) });
const now = thisMonth();

/** Money is assigned two months ahead, none in the next month. */
function month(m: string) {
  if (m === now) return sampleBudget({ month: m, rta: rtaBreakdown(10_000, { assignedThisMonth: 490_000, assignedFuture: 7_500 }) });
  const ahead = m === addMonths(now, 1) ? { assignedFuture: 7_500 } : m === addMonths(now, 2) ? { assignedThisMonth: 7_500 } : {};
  return budgetMonth({ month: m, rta: rtaBreakdown(0, ahead) });
}

function openHome() {
  fakeApi({
    ...SIGNED_IN,
    'GET /api/accounts': { body: { accounts: [checking, card] } },
    // This month: Ready to Assign 100 zł, 3 overspent categories (Uncategorized included) and 1 underfunded.
    'GET /api/budget/:month': (request) => ({ body: month(monthOfPath(request.path)) }),
    'POST /api/auth/logout': { body: { ok: true } },
  });
  const app = renderApp('/home');
  return { ...app, user: userEvent.setup() };
}

const text = (element: Element) => element.textContent!.replace(/\u00a0/g, ' ');

describe('the Home screen', () => {
  it('welcomes home with what to do, each with a button that goes there', async () => {
    const { user, history } = openHome();
    expect(await screen.findByRole('heading', { name: 'My Plan', level: 1 })).toBeInTheDocument();
    const welcome = await screen.findByRole('region', { name: 'Welcome home' });
    expect(await within(welcome).findAllByRole('listitem')).toHaveLength(3);
    expect(within(welcome).getAllByRole('listitem').map(text)).toEqual([
      '2New transactionsReview',
      '3Overspent categoriesCover',
      '100,00 złReady to assignAssign',
    ]);

    await user.click(within(welcome).getByRole('link', { name: 'Cover' }));
    await waitFor(() => expect(history.location.pathname).toBe('/budget'));
    expect(history.location.search).toBe('?filter=overspent');

    history.push('/home');
    await user.click(await screen.findByRole('link', { name: 'Review' }));
    await waitFor(() => expect(history.location.pathname).toBe('/review'));

    history.push('/home');
    await user.click(await screen.findByRole('link', { name: 'Assign' }));
    await waitFor(() => expect(history.location.pathname).toBe('/budget'));
    expect(history.location.search).toBe('');
  });

  it("sums up the month and lists what's assigned in the months ahead", async () => {
    const { user, history } = openHome();
    const summary = await screen.findByRole('region', { name: /Summary$/ });
    expect(within(summary).getAllByRole('link').map(text)).toEqual([
      'Total Targets2 250,00 zł',
      'Underfunded150,00 zł',
      'Assigned4 900,00 zł',
      'Spent635,00 zł',
    ]);
    const ahead = screen.getByRole('list', { name: 'Assigned in future months' });
    await waitFor(() => expect(within(ahead).getAllByRole('link')).toHaveLength(2));
    expect(within(ahead).getAllByRole('link')[1]).toHaveTextContent(/75,00\szł/);

    await user.click(within(summary).getByRole('link', { name: /^Underfunded/ }));
    await waitFor(() => expect(history.location.search).toBe('?filter=underfunded'));
    history.push('/home');
    await user.click(await screen.findByRole('link', { name: /^Spent/ }));
    await waitFor(() => expect(history.location.pathname).toBe('/reflect/breakdown'));
    expect(history.location.search).toBe(`?month=${now}`);
  });

  it('badges the Home tab with the transactions to review and the overspent categories', async () => {
    openHome();
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(await within(nav).findByTestId('home-badge')).toHaveTextContent('5');
    expect(within(nav).getByRole('link', { name: 'Home, 5 need attention' })).toBeInTheDocument();
  });

  it('has Settings and Sign out in its "…" menu', async () => {
    const { user, history } = openHome();
    await user.click(await screen.findByRole('button', { name: 'More' }));
    const menu = screen.getByRole('menu', { name: 'More' });
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Settings', 'Sign out']);
    await user.click(within(menu).getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => expect(history.location.pathname).toBe('/login'));
  });

  it('turns Ready to Assign red below zero', async () => {
    fakeApi({
      ...SIGNED_IN,
      'GET /api/accounts': { body: { accounts: [] } },
      'GET /api/budget/:month': (request) => ({ body: budgetMonth({ month: monthOfPath(request.path), rta: rtaBreakdown(-500) }) }),
    });
    renderApp('/home');
    expect(await screen.findByTestId('home-rta')).toHaveClass('bg-red-900');
    expect(screen.getByText('Assigned too much')).toBeInTheDocument();
  });
});
