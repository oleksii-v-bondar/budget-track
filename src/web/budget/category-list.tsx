import { type ReactNode, useState } from 'react';
import type { BudgetCategoryDto, BudgetGroupDto, BudgetMonthDto } from '../../shared/api/budget';
import { formatMoney } from '../lib/format';
import { cx } from '../ui/cx';
import { ChevronDownIcon, ChevronRightIcon } from '../ui/icons';
import { Pill } from '../ui/pill';
import type { CollapsedGroups } from './collapsed-groups';
import { type BudgetFilter, EMPTY_FILTER_MESSAGES, filterBudget } from './filters';
import { barPieces, type CategoryStatus, categoryStatus, HINT_TONES, type HiddenCategory } from './view-model';

const SOLID: Record<CategoryStatus['bar'], string> = {
  lime: 'bg-lime',
  yellow: 'bg-warn',
  red: 'bg-danger',
  empty: 'bg-zero',
};
const HOLLOW: Record<CategoryStatus['bar'], string> = {
  lime: 'border-lime',
  yellow: 'border-warn',
  red: 'border-danger',
  empty: 'border-zero',
};

/** The bar under a category's name: funded solid, spent hollow, the rest grey; one segment per week if weekly. */
function StatusBar({ status }: { status: CategoryStatus }) {
  return (
    <span aria-hidden="true" data-testid="status-bar" className="mt-2 flex h-[5px] gap-1">
      {barPieces(status).map((piece, i) => (
        <span
          key={i}
          data-piece={piece.kind}
          style={{ flexGrow: piece.size }}
          className={cx(
            'basis-0 rounded-full',
            piece.kind === 'empty' && SOLID.empty,
            piece.kind === 'funded' && SOLID[status.bar],
            piece.kind === 'spent' && cx('border-[1.5px]', HOLLOW[status.bar]),
          )}
        />
      ))}
    </span>
  );
}

/** The Plan in assign mode: which row the keypad edits, and what to show as its Assigned while typing. */
export interface AssignState {
  categoryId: string;
  /** The value being typed, with its caret. */
  editor: ReactNode;
}

/** The widths of the amount columns, shared by rows and group headers so they line up. */
const AVAILABLE_COLUMN = 'flex min-w-[6.5rem] shrink-0 justify-end';

interface RowContext {
  month: string;
  hideBars: boolean;
  assign: AssignState | null;
  /** Opens a category's details. */
  onOpen: (categoryId: string) => void;
  /** Starts (or moves) assign mode on a category. */
  onAssign: (categoryId: string) => void;
}

interface CategoryRowProps extends RowContext {
  category: BudgetCategoryDto;
  /** Shown in the hidden section. */
  groupName?: string;
}

/**
 * One budget row: the name, the Available pill (spec §6 colours), the bar and the status line; in assign mode also
 * the Assigned amount. Tapping the row opens its details, tapping its amounts assigns money to it.
 */
function CategoryRow({ category, groupName, month, hideBars, assign, onOpen, onAssign }: CategoryRowProps) {
  const status = categoryStatus(category, month);
  const active = assign?.categoryId === category.id;
  return (
    <li className={cx(active && 'bg-brand-light')} data-active={active || undefined}>
      <div className="relative mx-4 border-line [li+li>&]:border-t">
        <button
          type="button"
          data-testid={`category-${category.id}`}
          aria-haspopup="dialog"
          onClick={() => onOpen(category.id)}
          className="block w-full py-3 text-left"
        >
          <span className="flex min-h-7 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[17px]">{category.name}</span>
            {assign && category.kind !== 'uncategorized' && (
              <span
                data-testid={active ? 'assign-editor' : undefined}
                className={cx('shrink-0 text-right text-[17px] font-semibold tabular-nums', active ? 'text-link' : 'text-white')}
              >
                {active ? assign.editor : formatMoney(category.assigned)}
              </span>
            )}
            <span className={AVAILABLE_COLUMN}>
              <Pill tone={category.pill}>{formatMoney(category.available)}</Pill>
            </span>
          </span>
          {groupName && <span className="block truncate text-sm text-muted">{groupName}</span>}
          {!hideBars && <StatusBar status={status} />}
          {status.text && (
            <span className={cx('mt-1.5 block truncate text-[15px]', HINT_TONES[status.tone])}>{status.text}</span>
          )}
        </button>
        {category.kind !== 'uncategorized' && (
          <button
            type="button"
            aria-label={`Assign ${category.name}`}
            aria-pressed={active}
            onClick={() => onAssign(category.id)}
            className={cx('absolute top-0 right-0 h-13', assign ? 'w-60' : 'w-36')}
          />
        )}
      </div>
    </li>
  );
}

function CategoryRows({ children }: { children: ReactNode }) {
  return <ul className="bg-surface">{children}</ul>;
}

const BAND = 'flex min-h-[3.75rem] w-full items-center gap-3 bg-header px-4 text-left';

/** The two-line labels and amounts at the right of a group's band. */
function BandAmounts({ group, assigning }: { group: BudgetGroupDto; assigning: boolean }) {
  if (!assigning) {
    return (
      <span aria-hidden="true" className="text-right text-[13px] leading-tight font-medium text-white/90">
        Available
        <br />
        to Spend
      </span>
    );
  }
  const total = (pick: (c: BudgetCategoryDto) => number) => group.categories.reduce((sum, c) => sum + pick(c), 0);
  const column = (label: string, amount: number) => (
    <span className="flex flex-col items-end leading-tight">
      <span className="text-[13px] font-medium text-white/90">{label}</span>
      <span className="text-[16px] font-semibold tabular-nums">{formatMoney(amount)}</span>
    </span>
  );
  return (
    <span aria-hidden="true" className="flex items-center gap-2">
      {column('Assigned', total((c) => c.assigned))}
      <span className={AVAILABLE_COLUMN}>{column('Available', total((c) => c.available))}</span>
    </span>
  );
}

interface GroupSectionProps extends RowContext {
  group: BudgetGroupDto;
  collapsed: boolean;
  onToggle: () => void;
  /** Where the group's band sticks: under the Plan's top bar. */
  stickyTop: number;
}

function GroupSection({ group, collapsed, onToggle, stickyTop, ...row }: GroupSectionProps) {
  return (
    <section aria-label={group.name}>
      <h3 className="sticky z-10" style={{ top: `calc(var(--offline-banner-height, 0px) + ${stickyTop}px)` }}>
        <button type="button" aria-expanded={!collapsed} onClick={onToggle} className={BAND}>
          <ChevronDownIcon
            strokeWidth={2.5}
            className={cx('size-5 shrink-0 transition-transform', collapsed && '-rotate-90')}
          />
          <span className="min-w-0 flex-1 truncate text-[18px] font-semibold">{group.name}</span>
          <BandAmounts group={group} assigning={row.assign !== null} />
        </button>
      </h3>
      {!collapsed && (
        <CategoryRows>
          {group.categories.map((category) => (
            <CategoryRow key={category.id} category={category} {...row} />
          ))}
          {group.categories.length === 0 && <li className="px-4 py-3 text-sm text-muted">No categories yet.</li>}
        </CategoryRows>
      )}
    </section>
  );
}

/** Spec §11: hidden categories sit in their own section at the bottom, behind "N hidden categories". */
function HiddenSection({ hidden, stickyTop, ...row }: RowContext & { hidden: HiddenCategory[]; stickyTop: number }) {
  const [open, setOpen] = useState(true);
  const [listed, setListed] = useState(false);
  const count = `${hidden.length} hidden ${hidden.length === 1 ? 'category' : 'categories'}`;
  return (
    <section aria-label="Hidden categories">
      <h3 className="sticky z-10" style={{ top: `calc(var(--offline-banner-height, 0px) + ${stickyTop}px)` }}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={BAND}>
          <ChevronDownIcon strokeWidth={2.5} className={cx('size-5 shrink-0 transition-transform', !open && '-rotate-90')} />
          <span className="flex-1 text-[18px] font-semibold">Hidden</span>
        </button>
      </h3>
      {open && (
        <div className="bg-surface">
          <button
            type="button"
            aria-expanded={listed}
            onClick={() => setListed(!listed)}
            className="flex min-h-13 w-full items-center gap-3 px-4 text-left text-[17px]"
          >
            <span className="flex-1">{count}</span>
            <ChevronRightIcon className={cx('size-5 text-muted transition-transform', listed && 'rotate-90')} />
          </button>
          {listed && (
            <ul className="border-t border-line">
              {hidden.map(({ category, groupName }) => (
                <CategoryRow key={category.id} category={category} groupName={groupName} {...row} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

interface CategoryListProps extends RowContext {
  view: BudgetMonthDto;
  filter: BudgetFilter;
  collapsed: CollapsedGroups;
  stickyTop: number;
}

/** The month's categories by group (spec §11), Uncategorized first while it has activity or money. */
export function CategoryList({ view, filter, collapsed, stickyTop, ...row }: CategoryListProps) {
  const { uncategorized, groups, hidden } = filterBudget(view, filter);
  return (
    <div>
      {uncategorized && (
        <section aria-label="Uncategorized">
          <CategoryRows>
            <CategoryRow category={uncategorized} {...row} />
          </CategoryRows>
        </section>
      )}
      {groups.map((group) => (
        <GroupSection
          key={group.id}
          group={group}
          collapsed={collapsed.isCollapsed(group.id)}
          onToggle={() => collapsed.toggle(group.id)}
          stickyTop={stickyTop}
          {...row}
        />
      ))}
      {groups.length === 0 && !uncategorized && (
        <p className="px-4 py-8 text-center text-muted">{EMPTY_FILTER_MESSAGES[filter]}</p>
      )}
      {hidden.length > 0 && <HiddenSection hidden={hidden} stickyTop={stickyTop} {...row} />}
    </div>
  );
}
