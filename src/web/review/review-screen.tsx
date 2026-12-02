import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, Outlet, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { AccountDto } from '../../shared/api/accounts';
import type { TransactionDto, UpdateTransactionRequest } from '../../shared/api/transactions';
import { isOnBudget } from '../accounts/account-groups';
import { accountsQuery } from '../accounts/accounts-api';
import { budgetMonthQuery } from '../budget/budget-api';
import { api, unwrap } from '../lib/api';
import { errorMessage, useCommand, useUndoRedo } from '../lib/commands';
import { useOnline } from '../lib/online';
import { registerParams } from '../register/filters';
import { registerQuery } from '../register/register-api';
import { needsCategory } from '../register/register-days';
import { PILL_BUTTON, ROUND_BUTTON } from '../shell/screen-header';
import { CategoryPicker } from '../transactions/category-picker';
import { FullSheet } from '../transactions/full-sheet';
import { ListIcon } from '../transactions/icons';
import { categoriesQuery } from '../transactions/lookups';
import { TransactionSheet } from '../transactions/transaction-sheet';
import { Button } from '../ui/button';
import { cx } from '../ui/cx';
import { FormError } from '../ui/field';
import { CheckIcon, ChevronLeftIcon } from '../ui/icons';
import { LoadError, Loading } from '../ui/load-state';
import { ReviewCard } from './review-card';
import { reviewQueue, type SwipeDirection, toGo } from './review-model';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The router's `validateSearch` for `/review`: `?accountId=…` reviews one account's transactions only. */
export function reviewSearch(search: Record<string, unknown>): { accountId?: string } {
  const { accountId } = search;
  return typeof accountId === 'string' && UUID.test(accountId) ? { accountId } : {};
}

/** Full-screen pages of the signed-in app, without the tab bar and "+ Transaction" (Review). */
export function FullScreenLayout() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col">
      <Outlet />
    </main>
  );
}

/** How long a decided card takes to fly off. */
const LEAVE_MS = 280;


const without = (set: ReadonlySet<string>, id: string) => {
  const next = new Set(set);
  next.delete(id);
  return next;
};

/**
 * YNAB's review of new transactions (bank imports waiting for approval), one card at a time with the next one
 * peeking out: swipe right or tap Approve to approve it, swipe left or tap Skip for Now to leave it for later. A card
 * that needs a category says so and its button is Categorize, which picks one and approves. "N to go" counts what is
 * left; Undo takes back the last approval (the app's undo); the list icon shows them as Spending's list.
 */
export function ReviewScreen({ accountId }: { accountId?: string }) {
  const accounts = useQuery(accountsQuery);
  const categories = useQuery(categoriesQuery);
  const register = useInfiniteQuery(registerQuery(registerParams(accountId, { unapproved: true })));
  const navigate = useNavigate();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const online = useOnline();
  const { undo, busy: undoing } = useUndoRedo();
  /** Skipped for now (this visit only). */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  /** Approvals sent and not answered yet. */
  const [approving, setApproving] = useState<ReadonlySet<string>>(new Set());
  /** This visit's approvals, newest last, for Undo. */
  const [approved, setApproved] = useState<string[]>([]);
  /** A card Undo brought back, shown first. */
  const [first, setFirst] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ id: string; direction: SwipeDirection } | null>(null);
  const [progress, setProgress] = useState(0);
  const [editing, setEditing] = useState<TransactionDto | null>(null);
  const [picking, setPicking] = useState<{ transaction: TransactionDto; approve: boolean } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const approve = useCommand((id: string) =>
    unwrap(api.api.transactions.bulk.$post({ json: { ids: [id], action: { type: 'approve' }, confirmReconciled: false } })),
  );
  const update = useCommand(({ id, body }: { id: string; body: UpdateTransactionRequest }) =>
    unwrap(api.api.transactions[':id'].$patch({ param: { id }, json: body })),
  );
  const month = picking?.transaction.date.slice(0, 7);
  const budget = useQuery({ ...budgetMonthQuery(month ?? ''), enabled: month !== undefined, retry: false });

  const transactions = register.data?.pages.flatMap((page) => page.transactions) ?? [];
  // A card being approved leaves the stack once it has flown off.
  const gone = new Set([...skipped, ...[...approving].filter((id) => id !== leaving?.id)]);
  const queue = reviewQueue(transactions, gone, first);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = register;
  useEffect(() => {
    if (queue.length < 3 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [queue.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const back = () => {
    if (canGoBack) router.history.back();
    else void navigate({ to: '/transactions' });
  };
  const header = (title: string) => (
    <header className="grid min-h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="flex">
        <button type="button" aria-label="Back" onClick={back} className={ROUND_BUTTON}>
          <ChevronLeftIcon />
        </button>
      </div>
      <h1 className="text-[17px] font-semibold tabular-nums">{title}</h1>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          aria-label="Undo the last approval"
          disabled={approved.length === 0 || undoing || !online}
          onClick={() => {
            const id = approved.at(-1);
            if (id === undefined) return;
            setApproved((list) => list.slice(0, -1));
            setFirst(id);
            setLeaving(null);
            undo();
          }}
          className={cx(PILL_BUTTON, 'disabled:pointer-events-none disabled:text-white/30')}
        >
          Undo
        </button>
        {accountId ? (
          <Link
            to="/accounts/$accountId"
            params={{ accountId }}
            search={{ unapproved: true }}
            aria-label="Show as a list"
            className={ROUND_BUTTON}
          >
            <ListIcon />
          </Link>
        ) : (
          <Link to="/transactions" search={{ unapproved: true }} aria-label="Show as a list" className={ROUND_BUTTON}>
            <ListIcon />
          </Link>
        )}
      </div>
    </header>
  );

  for (const query of [accounts, register]) {
    if (query.isError) {
      return (
        <>
          {header('Review')}
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        </>
      );
    }
  }
  if (!accounts.data || !register.data) {
    return (
      <>
        {header('Review')}
        <Loading />
      </>
    );
  }

  const byId = new Map(accounts.data.accounts.map((a) => [a.id, a]));
  const onBudget = (t: TransactionDto) => {
    const owner = byId.get(t.accountId);
    return owner ? isOnBudget(owner) : true;
  };
  const owner = accountId ? byId.get(accountId) : undefined;
  const unapproved = owner ? owner.unapprovedCount : accounts.data.accounts.reduce((n, a) => n + a.unapprovedCount, 0);
  const remaining = toGo(unapproved, skipped.size + approving.size);
  const top = queue[0];
  const next = queue[1];

  /** Sends an approval (`send`), the card flying off to the right meanwhile; a failure brings it back on top. */
  const sendApproval = (id: string, send: () => Promise<unknown>) => {
    setFailure(null);
    setLeaving({ id, direction: 'approve' });
    setApproving((set) => new Set(set).add(id));
    setTimeout(() => setLeaving((current) => (current?.id === id ? null : current)), LEAVE_MS);
    send().then(
      () => {
        setApproved((list) => [...list, id]);
        setApproving((set) => without(set, id));
        setFirst((current) => (current === id ? null : current));
      },
      (error: unknown) => {
        setFailure(errorMessage(error));
        setApproving((set) => without(set, id));
        setFirst(id);
      },
    );
  };
  const decide = (transaction: TransactionDto, direction: SwipeDirection) => {
    if (leaving) return;
    if (direction === 'skip') {
      setLeaving({ id: transaction.id, direction });
      setTimeout(() => {
        setLeaving(null);
        setSkipped((set) => new Set(set).add(transaction.id));
        setFirst((current) => (current === transaction.id ? null : current));
      }, LEAVE_MS);
      return;
    }
    if (!online) return;
    if (needsCategory(transaction, onBudget(transaction))) {
      setPicking({ transaction, approve: true });
      return;
    }
    sendApproval(transaction.id, () => approve.mutateAsync(transaction.id));
  };
  const save = (transaction: TransactionDto, approving: boolean, body: Omit<UpdateTransactionRequest, 'confirmReconciled'>) => {
    setPicking(null);
    const request = { id: transaction.id, body: { ...body, ...(approving ? { approved: true } : {}), confirmReconciled: false } };
    if (approving) sendApproval(transaction.id, () => update.mutateAsync(request));
    else {
      setFailure(null);
      update.mutateAsync(request).catch((error: unknown) => setFailure(errorMessage(error)));
    }
  };
  const cards = (t: TransactionDto): AccountDto[] =>
    accounts.data.accounts.filter(
      (a) => !a.closed && a.accountClass === 'credit' && a.id !== t.accountId && a.currency === t.currency,
    );

  const done = !top && !hasNextPage;
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      {header(done ? 'Review' : `${remaining} to go`)}
      {done ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 pb-16 text-center">
          <span className="flex size-24 items-center justify-center rounded-full bg-lime/15 text-lime">
            <CheckIcon className="size-12" strokeWidth={2.5} />
          </span>
          <h2 className="text-[28px] font-bold">All caught up</h2>
          <p className="text-[17px] text-muted">
            {skipped.size > 0
              ? `${skipped.size} transaction${skipped.size === 1 ? '' : 's'} skipped for now.`
              : 'Every new transaction is approved.'}
          </p>
          {skipped.size > 0 && (
            <Button variant="secondary" onClick={() => setSkipped(new Set())}>
              Review skipped
            </Button>
          )}
          <Link to="/transactions" className="font-semibold text-brand">
            Back to Spending
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-1 flex-col justify-center px-6 py-4">
            <div className="relative h-[min(62dvh,520px)] w-full">
              {queue[2] && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 translate-y-[56px] scale-[0.88] rounded-[32px] bg-[#1b1d31] ring-1 ring-white/10 brightness-75"
                />
              )}
              {next && (
                <ReviewCard
                  key={next.id}
                  transaction={next}
                  onBudget={onBudget(next)}
                  top={false}
                  progress={leaving ? 1 : progress}
                  leaving={null}
                  onDecide={() => {}}
                  onEdit={() => {}}
                  onOther={() => {}}
                />
              )}
              {top ? (
                <ReviewCard
                  key={top.id}
                  transaction={top}
                  onBudget={onBudget(top)}
                  top
                  leaving={leaving?.id === top.id ? leaving.direction : null}
                  onDecide={(direction) => decide(top, direction)}
                  onEdit={() => setEditing(top)}
                  onOther={() => setPicking({ transaction: top, approve: false })}
                  onDrag={(state) => setProgress(state.progress)}
                />
              ) : (
                <Loading />
              )}
            </div>
          </div>
          {failure && (
            <div className="px-4 pb-2">
              <FormError message={failure} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              disabled={!top || leaving !== null}
              onClick={() => top && decide(top, 'skip')}
              className="min-h-14 rounded-full bg-raised text-[17px] font-semibold ring-1 ring-white/10 hover:bg-white/10 disabled:text-muted"
            >
              Skip for Now
            </button>
            {top && needsCategory(top, onBudget(top)) ? (
              <button
                type="button"
                disabled={leaving !== null || !online}
                title={online ? undefined : "You're offline"}
                onClick={() => decide(top, 'approve')}
                className="min-h-14 rounded-full bg-yellow-400 text-[17px] font-semibold text-page hover:bg-yellow-300 disabled:opacity-50"
              >
                Categorize
              </button>
            ) : (
              <button
                type="button"
                disabled={!top || leaving !== null || !online}
                title={online ? undefined : "You're offline"}
                onClick={() => top && decide(top, 'approve')}
                className="min-h-14 rounded-full bg-brand text-[17px] font-semibold text-white hover:bg-brand-dark disabled:bg-zero disabled:text-muted"
              >
                Approve
              </button>
            )}
          </div>
        </>
      )}
      <TransactionSheet transaction={editing} onClose={() => setEditing(null)} />
      <FullSheet open={picking !== null} onClose={() => setPicking(null)} label="Select Category">
        {picking && categories.data && (
          <CategoryPicker
            title="Select Category"
            cancel="close"
            groups={categories.data.groups}
            month={budget.data}
            value={picking.transaction.categoryId}
            allowNone={false}
            onPick={(categoryId) => save(picking.transaction, picking.approve, { categoryId })}
            onCancel={() => setPicking(null)}
            cards={cards(picking.transaction)}
            onPayCard={(card) => save(picking.transaction, picking.approve, { payeeId: card.transferPayeeId })}
            inflowFirst
          />
        )}
        {picking && !categories.data && (categories.isError ? <LoadError error={categories.error} onRetry={() => void categories.refetch()} /> : <Loading />)}
      </FullSheet>
    </div>
  );
}
