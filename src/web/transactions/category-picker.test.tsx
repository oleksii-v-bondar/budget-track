import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BudgetMonthDto } from '../../shared/api/budget';
import { fakeApi, json } from '../test/fake-api';
import { account, category, categoryGroups, RTA } from '../test/ledger-fixtures';
import { renderWithProviders, SIGNED_IN } from '../test/render';
import { CategoryPicker } from './category-picker';

const groceries = category({ name: 'Groceries' });
const rent = category({ name: 'Rent' });
const gifts = category({ name: 'Gifts', hidden: true });
const visa = category({ name: 'Visa', kind: 'cc_payment' });
const mortgage = category({ name: 'Mortgage', kind: 'debt_payment' });
const { groups } = categoryGroups([
  { name: 'Everyday', categories: [groceries, rent, gifts] },
  { name: 'Credit Card Payments', kind: 'cc_payments', categories: [visa] },
  { name: 'Debt Payments', kind: 'debt_payments', categories: [mortgage] },
]);

const budgetCategory = (id: string, available: number, pill: 'green' | 'red' | 'yellow' | 'grey') => ({
  id,
  name: '',
  kind: 'normal' as const,
  hidden: false,
  note: null,
  linkedAccountId: null,
  carry: 0,
  assigned: 0,
  activity: 0,
  available,
  cashOverspent: 0,
  creditOverspent: 0,
  pill,
  target: null,
  targetEvaluation: null,
  needToPayInFull: null,
  loan: null,
});

const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent!.replace(/\s/g, ' '));

const month = {
  month: '2026-11',
  rta: { readyToAssign: 50_000 },
  groups: [
    { id: 'g', name: 'Everyday', kind: 'normal', hidden: false, categories: [budgetCategory(groceries.id, 12_000, 'green'), budgetCategory(rent.id, -500, 'red')] },
  ],
} as unknown as BudgetMonthDto;

function pick(props: Partial<Parameters<typeof CategoryPicker>[0]> = {}) {
  const onPick = vi.fn();
  renderWithProviders(
    <CategoryPicker groups={groups} month={month} value={null} allowNone={false} onPick={onPick} onCancel={vi.fn()} {...props} />,
  );
  return { onPick, list: screen.getByRole('listbox', { name: 'Categories' }) };
}

describe('CategoryPicker', () => {
  it('offers the regular and loan categories with their Available, then Ready to Assign; never card payments or Uncategorized', () => {
    const { list } = pick();
    const options = within(list).getAllByRole('option');
    expect(texts(options)).toEqual([
      'Groceries120,00 zł',
      'Rent-5,00 zł',
      'Mortgage',
      'Gifts',
      'Income: Ready to Assign500,00 zł',
    ]);
    expect(within(options[0]!).getByText('120,00 zł')).toHaveAttribute('data-tone', 'green');
    expect(within(options[1]!).getByText('-5,00 zł')).toHaveAttribute('data-tone', 'red');
    expect(within(list).getByRole('group', { name: 'Inflow' })).toHaveTextContent('Income: Ready to Assign');
    expect(within(list).getByRole('group', { name: 'Hidden categories' })).toHaveTextContent('Gifts');
    expect(within(list).queryByText('Visa')).toBeNull();
    expect(within(list).queryByText('Uncategorized')).toBeNull();
    expect(within(list).queryByText('Ready to Assign')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Split Between Categories' })).toBeNull();
  });

  it('picks by tap or keyboard, searches, and can clear the category', async () => {
    const { onPick, list } = pick({ value: groceries.id, allowNone: true, inflowFirst: true });
    expect(texts(within(list).getAllByRole('option')).slice(0, 2)).toEqual(['No category', 'Income: Ready to Assign500,00 zł']);
    expect(within(list).getByRole('option', { name: /Groceries/ })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(within(list).getByRole('option', { name: 'No category' }));
    expect(onPick).toHaveBeenLastCalledWith(null);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search categories' }), 'ren');
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(1));
    expect(texts(within(list).getAllByRole('option'))).toEqual(['Rent-5,00 zł']);
    within(list).getByRole('option').focus();
    await userEvent.keyboard('{Enter}');
    expect(onPick).toHaveBeenLastCalledWith(rent.id);
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search categories' }));
    await userEvent.click(within(list).getByRole('option', { name: /Ready to Assign/ }));
    expect(onPick).toHaveBeenLastCalledWith(RTA.id);
  });

  it('shows no amounts without the month', () => {
    const { list } = pick({ month: undefined });
    expect(within(list).getByRole('option', { name: 'Groceries' })).toBeInTheDocument();
  });

  it('creates a category in the group chosen and picks it, splits, and pays a credit card', async () => {
    const created = category({ name: 'Gym' });
    const { requests } = fakeApi({ ...SIGNED_IN, 'POST /api/categories': json(created, 201) });
    const visaAccount = account({ name: 'Visa', type: 'credit_card' });
    const onSplit = vi.fn();
    const onPayCard = vi.fn();
    const { onPick } = pick({ onSplit, cards: [visaAccount], onPayCard });
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Search categories' }), 'Gym');
    await user.click(screen.getByRole('button', { name: 'New Category' }));
    const form = screen.getByRole('form', { name: 'New Category' });
    expect(within(form).getByLabelText('Category name')).toHaveValue('Gym');
    await user.selectOptions(within(form).getByLabelText('In group'), 'Everyday');
    await user.click(within(form).getByRole('button', { name: 'Add category' }));
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(created.id));
    expect(requests.filter((r) => r.method === 'POST').map((r) => r.body)).toEqual([{ groupId: groups.find((g) => g.name === 'Everyday')!.id, name: 'Gym' }]);

    await user.clear(screen.getByRole('searchbox', { name: 'Search categories' }));
    await user.click(screen.getByRole('button', { name: 'Split Between Categories' }));
    expect(onSplit).toHaveBeenCalled();
    await user.click(within(screen.getByRole('group', { name: 'Credit Cards' })).getByRole('option', { name: /Credit Card Payment/ }));
    expect(onPayCard).toHaveBeenCalledWith(visaAccount);
  });
});
