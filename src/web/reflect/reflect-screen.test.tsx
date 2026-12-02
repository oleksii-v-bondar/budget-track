import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { addMonths, monthRange } from '../../engine/dates';
import type { ReportMonthDto, ReportsDto } from '../../shared/api/reports';
import { formatMonth, formatMonthShort, thisMonth } from '../lib/format';
import { fakeApi, type FakeRequest } from '../test/fake-api';
import { renderApp, SIGNED_IN } from '../test/render';

const now = thisMonth();
const before = addMonths(now, -1);
const food = (amount: number) => ({ categoryId: 'c-food', name: '🛒 Food', amount });
const rent = (amount: number) => ({ categoryId: 'c-rent', name: '🏠 Rent', amount });

/** The budget started last month: it spent 300 zł on rent and 50 zł on food, this month 120 zł on food. */
function reportMonth(month: string): ReportMonthDto {
  const started = month >= before;
  return {
    month,
    income: started ? 100_000 : 0,
    spending: month === now ? [food(12_000)] : month === before ? [rent(30_000), food(5_000)] : [],
    assets: started ? 900_000 : 0,
    debts: started ? 50_000 : 0,
    ageOfMoney: month === now ? 13 : month === before ? 9 : null,
  };
}

function reports(request: FakeRequest): { body: ReportsDto } {
  const query = new URL(request.path, 'http://x').searchParams;
  const months = monthRange(query.get('from')!, query.get('to')!).map(reportMonth);
  return { body: { startMonth: before, currentMonth: now, months } };
}

function openReflect(path = '/reflect') {
  const server = fakeApi({ ...SIGNED_IN, 'GET /api/reports': reports });
  const app = renderApp(path);
  const ranges = () =>
    server.requests.filter((r) => r.path.startsWith('/api/reports')).map((r) => r.path.slice('/api/reports'.length));
  return { ...server, ...app, ranges, user: userEvent.setup() };
}

describe('the Reflect screen', () => {
  it('breaks down this month, compares income with spending, and shows net worth and Age of Money', async () => {
    const { ranges } = openReflect();
    expect(await screen.findByRole('heading', { name: 'Reflect' })).toBeInTheDocument();
    expect(await screen.findByTestId('spent-total')).toHaveTextContent('120,00 zł');
    expect(screen.getByRole('list', { name: 'Top categories' })).toHaveTextContent('🛒 Food120,00 zł');
    expect(ranges()).toEqual([`?from=${addMonths(now, -5)}&to=${now}`]);

    const chart = screen.getByRole('region', { name: 'Income vs. Spending' });
    expect(within(chart).getByText('On average, you’re making more than you spend.')).toBeInTheDocument();
    // The empty months before the budget started are left out.
    expect(within(chart).getAllByRole('img')).toHaveLength(2);
    expect(within(chart).getAllByRole('img').at(-1)).toHaveAccessibleName(/income 1\s000,00\szł, spending 120,00\szł$/);

    const worth = screen.getByRole('region', { name: 'Net Worth' });
    expect(within(worth).getByTestId('net-worth')).toHaveTextContent('8 500,00 zł');
    expect(worth).toHaveTextContent('Assets9 000,00 złDebts-500,00 zł');
    const age = screen.getByRole('region', { name: 'Age of Money' });
    expect(within(age).getByTestId('age-of-money')).toHaveTextContent('13 Days');
  });

  it('opens the Spending Breakdown of a month or a preset', async () => {
    const { user, history, ranges } = openReflect();
    await user.click(await screen.findByRole('link', { name: 'Spending Breakdown' }));
    await waitFor(() => expect(history.location.pathname).toBe('/reflect/breakdown'));
    expect(await screen.findByTestId('breakdown-total')).toHaveTextContent('120,00 zł');

    await user.click(screen.getByRole('button', { name: formatMonth(now) }));
    const months = screen.getByRole('dialog', { name: 'Month' });
    await user.click(within(months).getByRole('button', { name: formatMonth(before) }));
    await waitFor(() => expect(screen.getByTestId('breakdown-total')).toHaveTextContent('350,00 zł'));
    const categories = screen.getByRole('list', { name: 'Categories' });
    expect(within(categories).getAllByRole('link').map((link) => link.textContent!.replace(/\u00a0/g, ' '))).toEqual([
      '🏠 Rent300,00 zł86%',
      '🛒 Food50,00 zł14%',
    ]);
    expect(within(categories).getAllByRole('link')[0]).toHaveAttribute(
      'href',
      expect.stringMatching(new RegExp(`^/transactions\\?categoryId=c-rent&from=${before}-01&to=${before}-\\d\\d$`)),
    );

    await user.click(screen.getByRole('radio', { name: 'Preset' }));
    const range = `${formatMonthShort(addMonths(now, -2))}–${formatMonthShort(now)}`;
    expect(await screen.findByText(range)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('breakdown-total')).toHaveTextContent('470,00 zł'));
    expect(history.location.search).toBe('?preset=last3');
    expect(ranges().slice(1)).toEqual([
      `?from=${now}&to=${now}`,
      `?from=${before}&to=${before}`,
      `?from=${addMonths(now, -2)}&to=${now}`,
    ]);
  });
});
