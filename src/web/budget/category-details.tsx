import { type ReactNode, useState } from 'react';
import { addMonths } from '../../engine/dates';
import type { BudgetCategoryDto, BudgetGroupDto, BudgetMonthDto } from '../../shared/api/budget';
import { api, unwrap } from '../lib/api';
import { useCommand } from '../lib/commands';
import { formErrorsOf } from '../lib/form-errors';
import { formatMoney, formatMonth } from '../lib/format';
import { useOnline } from '../lib/online';
import { AmountKeypad } from '../ui/amount-keypad';
import { Button } from '../ui/button';
import { cx } from '../ui/cx';
import { FormError, Switch } from '../ui/field';
import { ChevronLeftIcon, ChevronRightIcon, EyeOffIcon, RenameIcon, SnoozeIcon, TrashIcon } from '../ui/icons';
import { Pill } from '../ui/pill';
import { ProgressRing } from '../ui/progress-ring';
import { SHEET_ROUND_BUTTON, Sheet } from '../ui/sheet';
import { ActivityPanel } from './activity-panel';
import { DeleteCategory, RenameMoveForm } from './edit-sheets';
import { MoveMoneyForm } from './move-money-form';
import { NoteForm } from './note-form';
import { targetHeadline } from './target-form';
import { TargetPanel } from './target-panel';
import { categoryHint, findCategory, HINT_TONES } from './view-model';

/** The sheet's pages: its details, and what a row of them opens (with a back button). */
type Page = 'details' | 'assign' | 'activity' | 'move' | 'target' | 'note' | 'rename' | 'delete';

const short = (month: string) => formatMonth(month).slice(0, 3);

function Card({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      {title && <h3 className="px-4 text-[17px] font-semibold">{title}</h3>}
      <div className={cx('rounded-[1.5rem] bg-raised px-5', className)}>{children}</div>
    </section>
  );
}

/** A Balance row: a label and an amount, and "›" when it opens a page. */
function BalanceRow({ label, children, onClick }: { label: string; children: ReactNode; onClick?: () => void }) {
  const content = (
    <>
      <span className="flex-1 text-[17px]">{label}</span>
      <span className="text-[17px] font-semibold tabular-nums">{children}</span>
      {onClick && <ChevronRightIcon aria-hidden="true" className="size-5 text-muted" />}
    </>
  );
  const row = 'flex min-h-[3.25rem] w-full items-center gap-3 py-2 text-left';
  return (
    <li className="border-line [&+&]:border-t">
      {onClick ? (
        <button type="button" onClick={onClick} className={row}>
          {content}
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

/** Spec §5.1: what makes up Available this month (Carry + Assigned + Activity), each opening what it is about. */
function BalanceCard({ view, category, go }: { view: BudgetMonthDto; category: BudgetCategoryDto; go: (page: Page) => void }) {
  const uncategorized = category.kind === 'uncategorized';
  const hint = categoryHint(category, { cardNeed: false });
  const need = category.needToPayInFull;
  return (
    <Card title="Balance">
      <ul>
        {!uncategorized && (
          <BalanceRow label={`From ${short(addMonths(view.month, -1))}`}>{formatMoney(category.carry)}</BalanceRow>
        )}
        {!uncategorized && (
          <BalanceRow label={`Assigned for ${short(view.month)}`} onClick={() => go('assign')}>
            {formatMoney(category.assigned)}
          </BalanceRow>
        )}
        <BalanceRow label={`Activity in ${short(view.month)}`} onClick={() => go('activity')}>
          {formatMoney(category.activity)}
        </BalanceRow>
        <BalanceRow label="Available" onClick={uncategorized ? undefined : () => go('move')}>
          <Pill tone={category.pill}>{formatMoney(category.available)}</Pill>
        </BalanceRow>
        {need !== null && (
          <BalanceRow label={need > 0 ? 'Needed to pay in full' : 'Enough to pay the card in full'}>
            {need > 0 ? formatMoney(need) : ''}
          </BalanceRow>
        )}
      </ul>
      {hint && (category.available < 0 || uncategorized) && (
        <p className={cx('pb-4 text-[15px]', HINT_TONES[hint.tone])}>{hint.text}</p>
      )}
    </Card>
  );
}

function useAssign(month: string, category: BudgetCategoryDto) {
  return useCommand((amount: number) =>
    unwrap(
      api.api.budget[':month'].assignments[':categoryId'].$put({
        param: { month, categoryId: category.id },
        json: { amount },
      }),
    ),
  );
}

/** YNAB's Target card: how far the month's target is, what to assign, the target in words, snooze and edit. */
function TargetCard({ view, category, go }: { view: BudgetMonthDto; category: BudgetCategoryDto; go: (page: Page) => void }) {
  const target = category.target;
  const evaluation = category.targetEvaluation;
  const online = useOnline();
  const assign = useAssign(view.month, category);
  const id = { param: { id: category.id } };
  const snooze = useCommand((on: boolean) =>
    on
      ? unwrap(api.api.categories[':id'].target.snooze.$post({ ...id, json: { month: view.month } }))
      : unwrap(api.api.categories[':id'].target.snooze.$delete(id)),
  );
  const errors = formErrorsOf(assign.error ?? snooze.error, []);
  if (!target) {
    return (
      <Card title="Target" className="flex flex-col items-center gap-3 py-5 text-center">
        <p className="text-[15px] text-muted">How much does {category.name} need? A target says it, and shows what to assign.</p>
        <Button variant="tinted" block onClick={() => go('target')}>
          Create Target
        </Button>
      </Card>
    );
  }
  const snoozed = target.snoozedMonth === view.month;
  const toGo = evaluation?.underfunded ?? 0;
  const headline = targetHeadline(target);
  return (
    <Card title="Target" className="flex flex-col py-5">
      {evaluation ? (
        <div className="flex justify-center pb-4">
          <ProgressRing value={evaluation.progress} tone={toGo > 0 ? 'yellow' : 'lime'} />
        </div>
      ) : (
        <p className="pb-4 text-center text-[15px] text-muted">It starts in {formatMonth(target.startMonth)}.</p>
      )}
      {toGo > 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-[1.25rem] bg-warn-dark p-4 text-center">
          <p className="text-[17px]">
            Assign <span className="rounded-md bg-warn/40 px-1.5 font-semibold tabular-nums">{formatMoney(toGo)}</span> to meet
            your target
          </p>
          <button
            type="button"
            disabled={!online || assign.isPending}
            aria-busy={assign.isPending || undefined}
            onClick={() => assign.mutate(category.assigned + toGo)}
            className="min-h-11 rounded-full bg-warn text-[17px] font-semibold text-[#1d1700] disabled:opacity-60"
          >
            Assign
          </button>
        </div>
      )}
      <p className="text-[16px] font-semibold">{headline.title}</p>
      {headline.detail && <p className="text-[16px] text-muted">{headline.detail}</p>}
      {evaluation && (
        <dl className="mt-3 border-t border-line pt-3 text-[15.5px]">
          <div className="flex justify-between gap-3">
            <dt>Amount to Assign This Month</dt>
            <dd className="tabular-nums">{formatMoney(evaluation.need)}</dd>
          </div>
          <div className="flex justify-between gap-3 pb-3">
            <dt>Assigned So Far</dt>
            <dd className="tabular-nums">{formatMoney(category.assigned)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-line pt-3">
            <dt>To Go</dt>
            <dd className="tabular-nums">{formatMoney(toGo)}</dd>
          </div>
        </dl>
      )}
      <FormError message={errors.form} />
      <Button variant="tinted" block className="mt-4" onClick={() => go('target')}>
        Edit Target
      </Button>
      <Switch
        icon={<SnoozeIcon className="size-5" />}
        label="Snooze for this month"
        checked={snoozed}
        disabled={!online || snooze.isPending}
        onChange={(on) => snooze.mutate(on)}
      />
    </Card>
  );
}

const ACTION = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-raised text-[17px] font-semibold disabled:opacity-60';

/** Rename, Hide and Delete: rename and delete only for your own categories (the rest follow their account). */
function Actions({ category, go, onClose }: { category: BudgetCategoryDto; go: (page: Page) => void; onClose: () => void }) {
  const own = category.kind === 'normal';
  const online = useOnline();
  const hide = useCommand((hidden: boolean) =>
    unwrap(api.api.categories[':id'].$patch({ param: { id: category.id }, json: { hidden } })),
  );
  const errors = formErrorsOf(hide.error, []);
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-6">
      <FormError message={errors.form} />
      {own && (
        <button type="button" className={cx(ACTION, 'text-link')} onClick={() => go('rename')}>
          <RenameIcon className="size-6" />
          Rename Category
        </button>
      )}
      <button
        type="button"
        disabled={!online || hide.isPending}
        aria-busy={hide.isPending || undefined}
        className={cx(ACTION, 'text-link')}
        onClick={() => hide.mutate(!category.hidden, { onSuccess: onClose })}
      >
        <EyeOffIcon className="size-6" />
        {category.hidden ? 'Unhide Category' : 'Hide Category'}
      </button>
      {own && (
        <button type="button" className={cx(ACTION, 'text-red-400')} onClick={() => go('delete')}>
          <TrashIcon className="size-6" />
          Delete Category
        </button>
      )}
      {!own && (
        <p className="px-2 text-center text-sm text-muted">This category follows its account: rename or delete the account instead.</p>
      )}
    </div>
  );
}

const PAGE_TITLES: Record<Exclude<Page, 'details'>, (month: string) => string> = {
  assign: (month) => `Assigned for ${formatMonth(month)}`,
  activity: (month) => `Activity in ${formatMonth(month)}`,
  move: () => 'Move Money',
  target: () => 'Target',
  note: () => 'Note',
  rename: () => 'Rename Category',
  delete: () => 'Delete Category',
};

interface DetailsProps {
  view: BudgetMonthDto;
  category: BudgetCategoryDto;
  group: BudgetGroupDto | null;
  page: Page;
  go: (page: Page) => void;
  onClose: () => void;
}

function Details({ view, category, group, page, go, onClose }: DetailsProps) {
  const assign = useAssign(view.month, category);
  const assignErrors = formErrorsOf(assign.error, []);
  const back = () => go('details');
  if (page !== 'details') {
    return (
      <div className="flex flex-col gap-4">
        <h3 className="text-[22px] font-bold">{PAGE_TITLES[page](view.month)}</h3>
        {page === 'assign' && (
          <>
            <FormError message={assignErrors.form} />
            <AmountKeypad
              value={category.assigned}
              doneLabel="Assign"
              mutating
              busy={assign.isPending}
              // Unchanged: nothing to send (and nothing to undo).
              onDone={(amount) => (amount === category.assigned ? back() : assign.mutate(amount, { onSuccess: back }))}
            />
          </>
        )}
        {page === 'activity' && <ActivityPanel month={view.month} category={category} />}
        {page === 'move' && <MoveMoneyForm view={view} category={category} onDone={back} />}
        {page === 'target' && <TargetPanel view={view} category={category} onDone={back} />}
        {page === 'note' && (
          <NoteForm
            label="Note"
            initial={category.note}
            send={(note) => unwrap(api.api.categories[':id'].$patch({ param: { id: category.id }, json: { note } }))}
            onDone={back}
          />
        )}
        {page === 'rename' && group && <RenameMoveForm view={view} category={category} group={group} onDone={back} />}
        {page === 'delete' && <DeleteCategory view={view} category={category} onDone={onClose} />}
      </div>
    );
  }
  const uncategorized = category.kind === 'uncategorized';
  return (
    <div className="flex flex-col gap-6">
      <BalanceCard view={view} category={category} go={go} />
      {!uncategorized && <TargetCard view={view} category={category} go={go} />}
      {!uncategorized && (
        <section aria-label="Notes" className="flex flex-col gap-2">
          <h3 className="px-4 text-[17px] font-semibold">Notes</h3>
          <button
            type="button"
            onClick={() => go('note')}
            className="min-h-14 rounded-[1.5rem] bg-raised px-5 py-4 text-left text-[17px]"
          >
            {category.note ? (
              <span className="line-clamp-4 whitespace-pre-line">{category.note}</span>
            ) : (
              <span className="text-muted">Enter a Note</span>
            )}
          </button>
        </section>
      )}
      {!uncategorized && <Actions category={category} go={go} onClose={onClose} />}
    </div>
  );
}

interface CategoryDetailsSheetProps {
  view: BudgetMonthDto;
  /** The category to show; null keeps the sheet closed. */
  categoryId: string | null;
  onClose: () => void;
}

/**
 * YNAB's Category Details: the emoji and name as a large title and ✓, then the Balance (from last month, assigned,
 * activity, available), the Target, Notes, and Rename / Hide / Delete. Its rows open pages in the sheet (the keypad,
 * the month's activity, Move Money, the target form, …) with a back button. It closes by itself if the category goes
 * away (deleted, undone).
 */
export function CategoryDetailsSheet({ view, categoryId, onClose }: CategoryDetailsSheetProps) {
  const [page, setPage] = useState<{ categoryId: string | null; page: Page }>({ categoryId, page: 'details' });
  // Another category (or the sheet reopening) starts on its details again.
  const current = page.categoryId === categoryId ? page.page : 'details';
  const go = (next: Page) => setPage({ categoryId, page: next });
  const category = categoryId === null ? null : findCategory(view, categoryId);
  const group = category ? (view.groups.find((g) => g.categories.some((c) => c.id === category.id)) ?? null) : null;
  return (
    <Sheet
      open={category !== null}
      onClose={onClose}
      title={category?.name ?? ''}
      size="full"
      onDone={onClose}
      largeTitle={current === 'details' ? true : undefined}
      left={
        current === 'details' ? null : (
          <button type="button" aria-label="Back" onClick={() => go('details')} className={SHEET_ROUND_BUTTON}>
            <ChevronLeftIcon className="size-6" />
          </button>
        )
      }
    >
      {category && <Details view={view} category={category} group={group} page={current} go={go} onClose={onClose} />}
    </Sheet>
  );
}
