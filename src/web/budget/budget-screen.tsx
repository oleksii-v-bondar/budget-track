import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { BudgetMonthDto } from '../../shared/api/budget';
import { api, ApiError, unwrap } from '../lib/api';
import { errorMessage } from '../lib/commands';
import { formatMoney, formatMonth } from '../lib/format';
import { MoreMenu } from '../shell/more-menu';
import { ScreenHeader } from '../shell/screen-header';
import { Button } from '../ui/button';
import { cx } from '../ui/cx';
import { BarsIcon, ChevronRightIcon, EditIcon, ExpandIcon, FilterIcon, NoteIcon } from '../ui/icons';
import { MenuItem } from '../ui/menu';
import { Sheet } from '../ui/sheet';
import { AssignPanel, useAssignMode } from './assign-panel';
import { AutoAssignList } from './auto-assign';
import { budgetMonthQuery } from './budget-api';
import { CategoryDetailsSheet } from './category-details';
import { CategoryList } from './category-list';
import { type CollapsedGroups, useCollapsedGroups, useHideProgressBars } from './collapsed-groups';
import { EditPlan } from './edit-plan';
import type { BudgetFilter } from './filters';
import { MonthSwitcher } from './month-picker';
import { MoveMoneyForm } from './move-money-form';
import { NoteForm } from './note-form';
import { RtaSheetContent } from './rta-sheet';
import { findCategory, type RtaTone, rtaTone } from './view-model';
import { ViewsList } from './views-sheet';

const BANNER_TONES: Record<RtaTone, string> = {
  green: 'bg-lime text-lime-ink',
  red: 'bg-danger text-white',
  grey: 'bg-zero text-white',
};

/** Spec §11: Ready to Assign, lime above 0, red below, grey at 0; tapping it opens the breakdown. */
function RtaBanner({ amount, onOpen }: { amount: number; onOpen: () => void }) {
  const tone = rtaTone(amount);
  return (
    <button
      type="button"
      data-testid="rta-banner"
      data-tone={tone}
      aria-haspopup="dialog"
      onClick={onOpen}
      className={cx(
        'mt-2 flex min-h-14 w-full flex-wrap items-center justify-between gap-x-3 rounded-full px-5 py-2.5 text-left',
        BANNER_TONES[tone],
      )}
    >
      <span className="text-[24px] leading-tight font-bold tabular-nums">{formatMoney(amount)}</span>
      <span className="flex items-center gap-1 text-[17px] whitespace-nowrap">
        Ready to Assign
        <ChevronRightIcon className="size-5" strokeWidth={2.5} />
      </span>
    </button>
  );
}

/** The overspent categories (hidden ones too), in the Plan's order; Uncategorized takes no money, so it isn't one. */
function overspentIds(view: BudgetMonthDto): string[] {
  return view.groups
    .flatMap((group) => group.categories)
    .filter((category) => category.available < 0)
    .map((category) => category.id);
}

/** "1 Overspent category [Cover]": Cover moves money to the first one. */
function OverspentCard({ count, onCover }: { count: number; onCover: () => void }) {
  return (
    <div className="mx-4 mt-3 flex min-h-14 items-center gap-3 rounded-full bg-surface py-2 pr-2 pl-4">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#5c0f22] text-[15px] font-semibold text-white">
        {count}
      </span>
      <span className="flex-1 text-[17px]">Overspent {count === 1 ? 'category' : 'categories'}</span>
      <Button variant="tinted" aria-haspopup="dialog" className="min-h-10 px-6" onClick={onCover}>
        Cover
      </Button>
    </div>
  );
}

/** The month note (spec §11), when there is one; the "…" menu adds one. */
function MonthNote({ note, onOpen }: { note: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className="mx-4 mt-3 flex w-[calc(100%-2rem)] items-start gap-2 rounded-2xl bg-surface px-4 py-3 text-left text-[15px] text-gray-200"
    >
      <NoteIcon className="size-5 shrink-0 text-muted" />
      <span className="line-clamp-2 whitespace-pre-line">{note}</span>
    </button>
  );
}

function BudgetSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 px-4 pt-2">
      <span className="sr-only">Loading the budget…</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface" />
      ))}
    </div>
  );
}

function LoadError({ error, onRetry, onThisMonth }: { error: unknown; onRetry: () => void; onThisMonth: () => void }) {
  const outOfRange = error instanceof ApiError && error.code === 'month_out_of_range';
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-gray-200">{errorMessage(error)}</p>
      {outOfRange ? (
        <Button onClick={onThisMonth}>Go to this month</Button>
      ) : (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

const TOOL = 'flex h-11 w-12 items-center justify-center rounded-full hover:bg-white/10';

/** The top bar's left end: a glass pill with Edit Plan and Views. */
function PlanTools({ filter, onEdit, onViews }: { filter: BudgetFilter; onEdit: () => void; onViews: () => void }) {
  return (
    <div className="flex items-center rounded-full bg-glass px-0.5 shadow-lg ring-1 ring-white/10 backdrop-blur-xl">
      <button type="button" aria-label="Edit Plan" className={TOOL} onClick={onEdit}>
        <EditIcon className="size-[26px]" />
      </button>
      <button type="button" aria-label="Views" aria-haspopup="dialog" className={cx(TOOL, 'relative')} onClick={onViews}>
        <FilterIcon className="size-[26px]" />
        {filter !== 'all' && <span data-testid="view-dot" className="absolute top-2 right-2.5 size-2 rounded-full bg-link" />}
      </button>
    </div>
  );
}

interface PlanMenuProps {
  month: string;
  groupIds: string[];
  collapsed: CollapsedGroups;
  bars: ReturnType<typeof useHideProgressBars>;
  hasNote: boolean;
  onNote: () => void;
}

/** "Collapse/Expand ›", which shows Collapse All and Expand All under it (closed again each time the menu opens). */
function CollapseExpand({ groupIds, collapsed }: { groupIds: string[]; collapsed: CollapsedGroups }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <MenuItem icon={<ExpandIcon />} chevron aria-expanded={shown} onSelect={() => setShown(!shown)}>
        Collapse/Expand
      </MenuItem>
      {shown && (
        <div className="ml-3">
          <MenuItem onSelect={() => collapsed.collapseAll(groupIds)}>Collapse All</MenuItem>
          <MenuItem onSelect={() => collapsed.expandAll()}>Expand All</MenuItem>
        </div>
      )}
    </>
  );
}

/** The Plan's "…": Undo and Redo, Collapse/Expand (all groups), Hide Progress Bars, the month's note, Settings. */
function PlanMenu({ month, groupIds, collapsed, bars, hasNote, onNote }: PlanMenuProps) {
  return (
    <MoreMenu>
      <CollapseExpand groupIds={groupIds} collapsed={collapsed} />
      <MenuItem icon={<BarsIcon />} onSelect={bars.toggle}>
        {bars.hidden ? 'Show Progress Bars' : 'Hide Progress Bars'}
      </MenuItem>
      <MenuItem
        icon={<NoteIcon />}
        aria-label={hasNote ? `Edit the note for ${formatMonth(month)}` : `Add a note for ${formatMonth(month)}`}
        onSelect={onNote}
      >
        {hasNote ? 'Edit Month Note' : 'Add Month Note'}
      </MenuItem>
    </MoreMenu>
  );
}

/** The sticky top bar's height, for the group bands to stick under it. */
function useHeight() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, height };
}

type Open =
  | { type: 'rta' | 'note' | 'views' }
  | { type: 'details' | 'move' | 'auto-assign'; categoryId: string }
  | null;

export interface BudgetScreenProps {
  /** 'YYYY-MM' */
  month: string;
  filter: BudgetFilter;
  /** Without a month: this month. */
  onMonthChange: (month?: string) => void;
  onFilterChange: (filter: BudgetFilter) => void;
}

/**
 * The Plan (Budget) screen (spec §11) for `month`, as in YNAB's iOS app. Switching months keeps the last month on
 * screen, dimmed, until the new one arrives. Tapping a category opens its details; tapping its amounts starts inline
 * assign mode, with a keypad docked in place of the tab bar.
 */
export function BudgetScreen({ month, filter, onMonthChange, onFilterChange }: BudgetScreenProps) {
  const query = useQuery({ ...budgetMonthQuery(month), placeholderData: keepPreviousData });
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const collapsed = useCollapsedGroups();
  const bars = useHideProgressBars();
  const bar = useHeight();
  const view = query.data;
  const assign = useAssignMode(view);
  const close = () => setOpen(null);
  const openFor = (type: 'details' | 'move' | 'auto-assign') => (categoryId: string) => setOpen({ type, categoryId });
  const categoryOf = (type: string) => (open && 'categoryId' in open && open.type === type ? open.categoryId : null);

  if (view && editing) return <EditPlan view={view} onClose={() => setEditing(false)} />;
  const overspent = view ? overspentIds(view) : [];
  const moving = view && categoryOf('move') ? findCategory(view, categoryOf('move')!) : null;
  const autoAssigning = view && categoryOf('auto-assign') ? findCategory(view, categoryOf('auto-assign')!) : null;
  return (
    <div className="pb-4">
      <h1 className="sr-only">Plan</h1>
      <ScreenHeader
        barRef={bar.ref}
        left={<PlanTools filter={filter} onEdit={() => setEditing(true)} onViews={() => setOpen({ type: 'views' })} />}
        center={<MonthSwitcher month={month} bounds={view ?? null} onPick={(picked) => onMonthChange(picked)} />}
        more={
          <PlanMenu
            month={month}
            groupIds={view?.groups.map((g) => g.id) ?? []}
            collapsed={collapsed}
            bars={bars}
            hasNote={Boolean(view?.note)}
            onNote={() => setOpen({ type: 'note' })}
          />
        }
        below={view && <RtaBanner amount={view.rta.readyToAssign} onOpen={() => setOpen({ type: 'rta' })} />}
      />
      {view ? (
        <div aria-busy={query.isPlaceholderData || undefined} className={cx(query.isPlaceholderData && 'opacity-60')}>
          {overspent.length > 0 && <OverspentCard count={overspent.length} onCover={() => setOpen({ type: 'move', categoryId: overspent[0]! })} />}
          {view.note && <MonthNote note={view.note} onOpen={() => setOpen({ type: 'note' })} />}
          <div className="h-3" />
          <CategoryList
            view={view}
            filter={filter}
            collapsed={collapsed}
            stickyTop={bar.height}
            month={view.month}
            hideBars={bars.hidden}
            assign={assign.category ? { categoryId: assign.category.id, editor: assign.editor } : null}
            // In assign mode a tap on another category moves the keypad there (Details opens it from the panel).
            onOpen={(id) => (assign.category && id !== view.uncategorized?.id ? assign.start(id) : openFor('details')(id))}
            onAssign={assign.start}
          />
          {assign.category && (
            <>
              {/* Room to scroll the last rows above the docked keypad. */}
              <div aria-hidden="true" className="h-56" />
              <AssignPanel
                view={view}
                mode={assign}
                category={assign.category}
                onAutoAssign={() => openFor('auto-assign')(assign.category!.id)}
                onMoveMoney={() => openFor('move')(assign.category!.id)}
                onDetails={() => openFor('details')(assign.category!.id)}
              />
            </>
          )}
          <Sheet open={open?.type === 'rta'} onClose={close} title="Ready to Assign">
            <RtaSheetContent view={view} onDone={close} />
          </Sheet>
          {/* A new key each time it opens, so it starts on the details again. */}
          <CategoryDetailsSheet key={categoryOf('details') ?? 'closed'} view={view} categoryId={categoryOf('details')} onClose={close} />
          <Sheet open={moving !== null} onClose={close} title={moving && moving.available < 0 ? `Cover ${moving.name}` : `Move Money: ${moving?.name ?? ''}`}>
            {moving && <MoveMoneyForm view={view} category={moving} onDone={close} />}
          </Sheet>
          <Sheet open={autoAssigning !== null} onClose={close} title={`Auto-Assign: ${autoAssigning?.name ?? ''}`}>
            {autoAssigning && (
              <AutoAssignList month={view.month} scope={{ type: 'category', id: autoAssigning.id }} onDone={close} />
            )}
          </Sheet>
          <Sheet open={open?.type === 'note'} onClose={close} title={`Note for ${formatMonth(view.month)}`}>
            <NoteForm
              label="Note"
              initial={view.note}
              send={(note) =>
                unwrap(api.api.budget[':month'].note.$put({ param: { month: view.month }, json: { note } }))
              }
              onDone={close}
            />
          </Sheet>
          <Sheet open={open?.type === 'views'} onClose={close} title="Views">
            <ViewsList
              value={filter}
              onChange={(picked) => {
                close();
                onFilterChange(picked);
              }}
            />
          </Sheet>
        </div>
      ) : query.isError ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} onThisMonth={() => onMonthChange()} />
      ) : (
        <BudgetSkeleton />
      )}
    </div>
  );
}
