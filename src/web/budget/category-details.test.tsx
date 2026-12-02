import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { sampleBudget } from '../test/budget-fixtures';
import { fakeApi, json, undoStack, writes } from '../test/fake-api';
import { renderApp, SIGNED_IN } from '../test/render';

async function openCategory(id: string, routes: Parameters<typeof fakeApi>[0] = {}) {
  const stack = undoStack();
  const server = fakeApi({ ...SIGNED_IN, ...stack.route, 'GET /api/budget/:month': { body: sampleBudget() }, ...routes });
  renderApp('/budget?month=2026-11');
  await userEvent.click(await screen.findByTestId(`category-${id}`));
  const sheet = screen.getByRole('dialog');
  return { ...server, stack, sheet, open: (name: RegExp) => userEvent.click(within(sheet).getByRole('button', { name })) };
}

const balance = (sheet: HTMLElement) =>
  within(within(sheet).getByRole('region', { name: 'Balance' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

describe('the category details', () => {
  it('shows the balance, the target with what to assign, the note and the actions', async () => {
    const { sheet } = await openCategory('c-power');
    expect(sheet).toHaveAccessibleName('Electricity');
    expect(balance(sheet)).toEqual([
      'From Oct0,00\u00a0zł',
      'Assigned for Nov100,00\u00a0zł',
      'Activity in Nov0,00\u00a0zł',
      'Available100,00\u00a0zł',
    ]);
    const target = within(sheet).getByRole('region', { name: 'Target' });
    expect(within(target).getByRole('progressbar', { name: 'Target progress' })).toHaveAttribute('aria-valuenow', '40');
    expect(target).toHaveTextContent('Assign 150,00 zł to meet your target');
    expect(target).toHaveTextContent('Set Aside Another 250,00 zł Each MonthBy the Last Day of the Month');
    expect(target).toHaveTextContent('Amount to Assign This Month250,00 zł');
    expect(target).toHaveTextContent('Assigned So Far100,00 zł');
    expect(target).toHaveTextContent('To Go150,00 zł');
    expect(within(target).getByRole('switch', { name: 'Snooze for this month' })).toHaveAttribute('aria-checked', 'false');
    expect(within(sheet).getByRole('button', { name: 'Enter a Note' })).toBeInTheDocument();
    for (const action of ['Rename Category', 'Hide Category', 'Delete Category']) {
      expect(within(sheet).getByRole('button', { name: action })).toBeInTheDocument();
    }
  });

  it('assigns what the target still needs from the yellow callout, and stays open', async () => {
    const { sheet, stack, requests } = await openCategory('c-power', {
      'PUT /api/budget/:month/assignments/:categoryId': () => {
        stack.push('Assign money to "Electricity"');
        return { body: { month: '2026-11', categoryId: 'c-power', amount: 25000 } };
      },
    });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Assign' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Assign money to "Electricity"');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writes(requests)).toEqual([
      { method: 'PUT', path: '/api/budget/2026-11/assignments/c-power', body: { amount: 25000 } },
    ]);
  });

  it('assigns with a keypad expression from "Assigned for", then goes back', async () => {
    const { sheet, open, requests } = await openCategory('c-power', {
      'PUT /api/budget/:month/assignments/:categoryId': { body: { month: '2026-11', categoryId: 'c-power', amount: 25000 } },
    });
    await open(/^Assigned for Nov/);
    expect(within(sheet).getByTestId('keypad-expression')).toHaveTextContent('100');
    for (const key of ['Plus', '1', '5', '0']) await userEvent.click(within(sheet).getByRole('button', { name: key }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Assign' }));
    expect(await within(sheet).findByRole('region', { name: 'Balance' })).toBeInTheDocument();
    expect(writes(requests)).toEqual([
      { method: 'PUT', path: '/api/budget/2026-11/assignments/c-power', body: { amount: 25000 } },
    ]);
  });

  it('shows why an assignment was refused and stays on the keypad', async () => {
    const { sheet, open } = await openCategory('c-power', {
      'PUT /api/budget/:month/assignments/:categoryId': json(
        { code: 'month_out_of_range', message: 'Pick a month from 2026-09 to 2028-11.' },
        422,
      ),
    });
    await open(/^Assigned for Nov/);
    await userEvent.click(within(sheet).getByRole('button', { name: '5' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Assign' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Pick a month from 2026-09 to 2028-11.');
    expect(within(sheet).getByTestId('keypad-expression')).toBeInTheDocument();
  });

  it('goes back from a page without sending anything', async () => {
    const { sheet, open, requests } = await openCategory('c-power');
    await open(/^Assigned for Nov/);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Back' }));
    expect(within(sheet).getByRole('region', { name: 'Balance' })).toBeInTheDocument();
    expect(writes(requests)).toEqual([]);
  });

  it('snoozes the target for this month', async () => {
    const { sheet, requests } = await openCategory('c-power', { 'POST /api/categories/:id/target/snooze': { body: {} } });
    await userEvent.click(within(sheet).getByRole('switch', { name: 'Snooze for this month' }));
    await waitFor(() =>
      expect(writes(requests)).toEqual([
        { method: 'POST', path: '/api/categories/c-power/target/snooze', body: { month: '2026-11' } },
      ]),
    );
  });

  it('shows what a card payment category needs to pay the card in full', async () => {
    const { sheet } = await openCategory('c-visa');
    expect(balance(sheet)).toContain('Needed to pay in full1\u00a0200,00\u00a0zł');
    expect(within(sheet).queryByRole('button', { name: 'Rename Category' })).toBeNull();
  });

  it("edits the category's note", async () => {
    const { sheet, stack, requests } = await openCategory('c-power', {
      'PATCH /api/categories/:id': () => {
        stack.push('Edit category "Electricity"');
        return { body: {} };
      },
    });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Enter a Note' }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Note' }), 'Tariff G11');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save note' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Edit category "Electricity"');
    expect(writes(requests)).toEqual([{ method: 'PATCH', path: '/api/categories/c-power', body: { note: 'Tariff G11' } }]);
  });

  it('hides a category, and unhides a hidden one', async () => {
    const { sheet, requests } = await openCategory('c-power', { 'PATCH /api/categories/:id': { body: {} } });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Hide Category' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: '2 hidden categories' }));
    await userEvent.click(screen.getByTestId('category-c-gifts'));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Gifts' })).getByRole('button', { name: 'Unhide Category' }));
    expect(writes(requests)).toEqual([
      { method: 'PATCH', path: '/api/categories/c-power', body: { hidden: true } },
      { method: 'PATCH', path: '/api/categories/c-gifts', body: { hidden: false } },
    ]);
  });

  it('renames a category on its own page', async () => {
    const { sheet, open, requests } = await openCategory('c-power', { 'PATCH /api/categories/:id': { body: {} } });
    await open(/Rename Category/);
    const name = within(sheet).getByRole('textbox', { name: 'Name' });
    await userEvent.clear(name);
    await userEvent.type(name, '⚡ Electricity');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(writes(requests)).toEqual([
        { method: 'PATCH', path: '/api/categories/c-power', body: { name: '⚡ Electricity' } },
      ]),
    );
  });
});
