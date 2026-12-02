import { type FormEvent, type ReactNode, useState } from 'react';
import type { AccountDto } from '../../shared/api/accounts';
import type { BudgetMonthDto } from '../../shared/api/budget';
import type { CategoryDto, CategoryGroupDto } from '../../shared/api/categories';
import { api, unwrap } from '../lib/api';
import { useCommand } from '../lib/commands';
import { formErrorsOf } from '../lib/form-errors';
import { formatMoney } from '../lib/format';
import { Button } from '../ui/button';
import { cx } from '../ui/cx';
import { FormError } from '../ui/field';
import { CheckIcon, ChevronLeftIcon, CloseIcon, PlusCircleIcon, SearchIcon } from '../ui/icons';
import { CardIcon, SplitIcon } from './icons';
import { systemCategory, usableGroups } from './lookups';

export interface CategoryPickerProps {
  /** GET /api/categories */
  groups: CategoryGroupDto[];
  /** The budget of the transaction's month, for each category's Available; undefined while (or if not) loaded. */
  month: BudgetMonthDto | undefined;
  value: string | null;
  /** Offer "No category" (a budget transaction without one counts as Uncategorized). */
  allowNone: boolean;
  onPick: (categoryId: string | null) => void;
  onCancel: () => void;
  /** "Category" with a back chevron (the transaction sheet), or "Select Category" with a close X (Review). */
  title?: string;
  cancel?: 'back' | 'close';
  /** "Split Between Categories". */
  onSplit?: () => void;
  /** "Credit Cards: Credit Card Payment": the open credit cards a payment can go to. */
  cards?: AccountDto[];
  onPayCard?: (card: AccountDto) => void;
  /** "Inflow: Ready to Assign" first (for an inflow), or last. */
  inflowFirst?: boolean;
}

/** Available as the picker shows it: green when positive, white at zero, red when negative. */
const toneOf = (amount: number) => (amount > 0 ? 'green' : amount < 0 ? 'red' : 'grey');
const TONE_CLASSES = { green: 'text-lime', red: 'text-red-400', grey: 'text-white' } as const;

/** "+ New Category": a name and the group it goes in; the new category is picked once it exists. */
function NewCategory({ groups, name: typed, onCreated }: { groups: CategoryGroupDto[]; name: string; onCreated: (id: string) => void }) {
  const targets = groups.filter((g) => g.kind === 'normal' && !g.hidden);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState(targets[0]?.id ?? '');
  const create = useCommand((body: { groupId: string; name: string }) => unwrap(api.api.categories.$post({ json: body })));
  const errors = formErrorsOf(create.error, ['name', 'groupId']);
  if (targets.length === 0) return null;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setName(typed.trim());
          setOpen(true);
        }}
        className="flex min-h-13 w-full items-center gap-3 rounded-2xl bg-raised px-4 pl-11 text-left text-[17px] text-brand hover:bg-white/5"
      >
        <PlusCircleIcon className="size-6" />
        New Category
      </button>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    create.mutate({ groupId, name: name.trim() }, { onSuccess: (created) => onCreated(created.id) });
  };
  const control =
    'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/30';
  return (
    <form aria-label="New Category" onSubmit={submit} className="flex flex-col gap-3 rounded-2xl bg-raised p-4">
      <label className="flex flex-col gap-1 text-sm text-muted">
        Category name
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={errors.fields.name ? true : undefined}
          className={control}
        />
        {errors.fields.name && <span className="text-red-400">{errors.fields.name}</span>}
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        In group
        <select value={groupId} onChange={(event) => setGroupId(event.target.value)} className={control}>
          {targets.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
      <FormError message={errors.form} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" className="min-h-10" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" mutating busy={create.isPending} disabled={name.trim() === ''} className="min-h-10">
          Add category
        </Button>
      </div>
    </form>
  );
}

/**
 * Spec §11 category picker, a page of the transaction sheet as in YNAB: search, "+ New Category", "Split Between
 * Categories", then the regular categories (and loans' paired ones) by group with their Available in the
 * transaction's month, hidden categories after them, "Credit Card Payment" (a transfer to a card) and "Inflow: Ready to
 * Assign". Credit card payment categories and Uncategorized are never offered as categories (spec §5.5).
 */
export function CategoryPicker({
  groups,
  month,
  value,
  allowNone,
  onPick,
  onCancel,
  title = 'Category',
  cancel = 'back',
  onSplit,
  cards = [],
  onPayCard,
  inflowFirst = false,
}: CategoryPickerProps) {
  const [search, setSearch] = useState('');
  const available = new Map(month?.groups.flatMap((g) => g.categories.map((c) => [c.id, c] as const)) ?? []);
  const query = search.trim().toLowerCase();
  const rta = systemCategory(groups, 'rta');
  const visible = (name: string) => name.toLowerCase().includes(query);
  const sections = usableGroups(groups)
    .map((group) => ({ ...group, categories: group.categories.filter((c) => !c.hidden && !group.hidden && visible(c.name)) }))
    .filter((group) => group.categories.length > 0);
  const hidden = usableGroups(groups).flatMap((group) => group.categories.filter((c) => (c.hidden || group.hidden) && visible(c.name)));
  const payable = onPayCard ? cards.filter((card) => visible('Credit Card Payment') || visible(card.name)) : [];

  const row = (key: string, selected: boolean, onChoose: () => void, children: ReactNode) => (
    <li
      key={key}
      role="option"
      aria-selected={selected}
      tabIndex={0}
      onClick={onChoose}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onChoose();
        }
      }}
      className="group/option flex cursor-pointer items-stretch pl-3 hover:bg-white/5 focus:bg-white/5 focus:outline-none"
    >
      <span className="flex w-8 shrink-0 items-center text-brand">{selected && <CheckIcon className="size-5" />}</span>
      <span
        className={cx(
          'flex min-h-13 min-w-0 flex-1 items-center justify-between gap-3 border-t border-line py-2 pr-4 text-[17px] group-first/option:border-t-0',
          selected && 'font-semibold text-brand',
        )}
      >
        {children}
      </span>
    </li>
  );
  const option = (category: Pick<CategoryDto, 'id' | 'name'> | null, name: string, amount: number | undefined) =>
    row(category?.id ?? 'none', (category?.id ?? null) === value, () => onPick(category?.id ?? null), (
      <>
        <span className="min-w-0 truncate">{name}</span>
        {amount !== undefined && (
          <span data-tone={toneOf(amount)} className={cx('shrink-0 font-semibold tabular-nums whitespace-nowrap', TONE_CLASSES[toneOf(amount)])}>
            {formatMoney(amount)}
          </span>
        )}
      </>
    ));
  const group = (key: string, name: string | null, items: ReactNode[]) => (
    <li key={key} role="presentation" className="flex flex-col gap-2">
      {name && (
        <p className="px-6 text-[15px] font-semibold" aria-hidden="true">
          {name}
        </p>
      )}
      <ul role="group" aria-label={name ?? undefined} className="overflow-hidden rounded-2xl bg-raised">
        {items}
      </ul>
    </li>
  );
  const inflow =
    rta && visible('Income: Ready to Assign')
      ? group('inflow', 'Inflow', [option(rta, 'Income: Ready to Assign', month?.rta.readyToAssign)])
      : null;

  return (
    <div className="flex min-h-full flex-col">
      <div className="sticky top-0 z-10 flex flex-col gap-3 bg-surface/85 px-4 pt-3 pb-3 backdrop-blur-md">
        <div className="relative flex min-h-11 items-center justify-center">
          <button
            type="button"
            aria-label={cancel === 'back' ? 'Back' : 'Close'}
            onClick={onCancel}
            className="absolute left-0 flex size-11 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/10 hover:bg-white/15"
          >
            {cancel === 'back' ? <ChevronLeftIcon /> : <CloseIcon />}
          </button>
          <h2 className="text-[17px] font-semibold">{title}</h2>
        </div>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search categories"
            placeholder="Search Categories"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-h-11 w-full rounded-full bg-raised pr-4 pl-11 text-[17px] text-white ring-1 ring-white/10 outline-none placeholder:text-muted focus:ring-2 focus:ring-brand/50"
          />
        </div>
      </div>
      <div className="flex flex-col gap-3 px-4 pt-1 pb-8">
        <NewCategory groups={groups} name={search} onCreated={(id) => onPick(id)} />
        {onSplit && (
          <button
            type="button"
            onClick={onSplit}
            className="flex min-h-13 w-full items-center gap-3 rounded-2xl bg-raised px-4 pl-11 text-left text-[17px] text-brand hover:bg-white/5"
          >
            <SplitIcon className="size-6" />
            Split Between Categories
          </button>
        )}
        <ul role="listbox" aria-label="Categories" className="mt-2 flex flex-col gap-5">
          {allowNone && value !== null && query === '' && group('none', null, [option(null, 'No category', undefined)])}
          {inflowFirst && inflow}
          {sections.map((section) =>
            group(
              section.id,
              section.name,
              section.categories.map((c) => option(c, c.name, available.get(c.id)?.available)),
            ),
          )}
          {hidden.length > 0 &&
            group(
              'hidden',
              'Hidden categories',
              hidden.map((c) => option(c, c.name, available.get(c.id)?.available)),
            )}
          {payable.length > 0 &&
            group(
              'cards',
              'Credit Cards',
              payable.map((card) =>
                row(`card-${card.id}`, false, () => onPayCard!(card), (
                  <>
                    <span className="flex min-w-0 items-center gap-2 text-brand">
                      <CardIcon className="size-5 shrink-0" />
                      Credit Card Payment
                    </span>
                    <span className="min-w-0 truncate text-[15px] text-muted">{card.name}</span>
                  </>
                )),
              ),
            )}
          {!inflowFirst && inflow}
        </ul>
      </div>
    </div>
  );
}
