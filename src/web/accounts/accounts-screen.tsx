import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';
import type { AccountDto } from '../../shared/api/accounts';
import { PlusRingIcon } from '../home/icons';
import { formatMoney } from '../lib/format';
import { ROUND_BUTTON, ScreenHeader } from '../shell/screen-header';
import { cx } from '../ui/cx';
import { AccountsIcon, ChevronDownIcon, ChevronRightIcon, PlusIcon } from '../ui/icons';
import { LoadError, Loading } from '../ui/load-state';
import { Sheet } from '../ui/sheet';
import { groupAccounts, isForeign } from './account-groups';
import { accountsQuery } from './accounts-api';
import { AddAccountForm } from './add-account';

/** A round badge with the account's initial, standing in for the bank's logo. */
export function Monogram({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-xl font-bold text-page',
        className,
      )}
    >
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

/**
 * One account: a blue dot while it has transactions to approve, its initial, its name, and its balance in its own
 * currency (lime, red below zero), with "≈ X zł" at the latest NBP rate for a foreign one (spec §9).
 */
function AccountRow({ account }: { account: AccountDto }) {
  const working = account.balance.working;
  return (
    <Link
      to="/accounts/$accountId"
      params={{ accountId: account.id }}
      className="flex min-h-16 items-center gap-3 py-2 pr-4 pl-3 hover:bg-white/5"
    >
      <span
        aria-hidden="true"
        className={cx('size-2.5 shrink-0 rounded-full', account.unapprovedCount > 0 ? 'bg-brand' : 'bg-transparent')}
      />
      <Monogram name={account.name} />
      <span className="min-w-0 flex-1 truncate text-[17px]">
        {account.name}
        {account.unapprovedCount > 0 && <span className="sr-only">, {account.unapprovedCount} to approve</span>}
      </span>
      <span className="flex flex-col items-end">
        <span
          className={cx(
            'text-[17px] font-semibold tabular-nums whitespace-nowrap',
            working < 0 ? 'text-red-400' : 'text-lime',
          )}
        >
          {formatMoney(working, account.currency)}
        </span>
        {isForeign(account) && account.balanceAtLatestRate !== null && (
          <span className="text-sm whitespace-nowrap text-muted">≈ {formatMoney(account.balanceAtLatestRate)}</span>
        )}
      </span>
      <ChevronRightIcon className="size-5 shrink-0 text-muted" />
    </Link>
  );
}

function AccountList({ accounts, label }: { accounts: AccountDto[]; label: string }) {
  return (
    <ul aria-label={label} className="mx-4 overflow-hidden rounded-3xl bg-surface">
      {accounts.map((account, i) => (
        <li
          key={account.id}
          // The divider starts after the initial, as in an iOS list.
          className={cx('relative', i > 0 && 'before:absolute before:top-0 before:right-8 before:left-22 before:h-px before:bg-line')}
        >
          <AccountRow account={account} />
        </li>
      ))}
    </ul>
  );
}

/** "⌄ Cash 8 324,99 zł": a group's header, which folds the group away. */
function GroupSection({ title, total, children }: { title: string; total?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="flex items-center justify-between px-6 pb-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 items-center gap-2 text-xl font-semibold"
        >
          <ChevronDownIcon className={cx('size-5 transition-transform', !open && '-rotate-90')} />
          {title}
        </button>
        {total}
      </h2>
      {open && children}
    </section>
  );
}

/** A full-width dark pill with indigo text (Add Account, Manage Bank Connections). */
const WIDE_PILL =
  'flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-surface text-[17px] font-semibold text-brand hover:bg-white/10';

/**
 * Spec §11 Accounts, as in YNAB's app: the open accounts in collapsible Cash, Credit and Tracking groups with their
 * PLN totals, the closed accounts in a section of their own, and Add Account and Manage Bank Connections.
 */
export function AccountsScreen() {
  const query = useQuery(accountsQuery);
  const [showClosed, setShowClosed] = useState(false);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const header = (
    <ScreenHeader
      title="Accounts"
      actions={
        <button type="button" aria-label="Add account" className={ROUND_BUTTON} onClick={() => setAdding(true)}>
          <PlusIcon />
        </button>
      }
    />
  );
  const sheet = (
    <Sheet open={adding} onClose={() => setAdding(false)} title="Add Account">
      <AddAccountForm
        onDone={(account) => {
          setAdding(false);
          void navigate({ to: '/accounts/$accountId', params: { accountId: account.id } });
        }}
      />
    </Sheet>
  );
  if (query.isPending) {
    return (
      <>
        {header}
        <Loading />
      </>
    );
  }
  if (query.isError) {
    return (
      <>
        {header}
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  }

  const { accounts } = query.data;
  const { groups, closed } = groupAccounts(accounts);
  return (
    <>
      {header}
      <div className="flex flex-col gap-5 py-2">
        {accounts.length === 0 && (
          <p className="px-4 py-8 text-center text-muted">Add your first account to start budgeting.</p>
        )}

        {groups.map((group) => (
          <GroupSection
            key={group.key}
            title={group.label}
            total={
              <span
                data-testid={`total-${group.key}`}
                className={cx('text-[17px] tabular-nums', group.total < 0 ? 'text-red-400' : 'text-gray-300')}
              >
                {formatMoney(group.total)}
              </span>
            }
          >
            <AccountList accounts={group.accounts} label={`${group.label} accounts`} />
          </GroupSection>
        ))}

        {closed.length > 0 && (
          <GroupSection title="Closed">
            <div className="mx-4 overflow-hidden rounded-3xl bg-surface">
              <button
                type="button"
                aria-expanded={showClosed}
                onClick={() => setShowClosed(!showClosed)}
                className="flex min-h-14 w-full items-center justify-between px-5 text-left text-[17px] hover:bg-white/5"
              >
                {closed.length} closed account{closed.length === 1 ? '' : 's'}
                <ChevronRightIcon className={cx('size-5 text-muted transition-transform', showClosed && 'rotate-90')} />
              </button>
            </div>
            {showClosed && (
              <div className="mt-3">
                <AccountList accounts={closed} label="Closed accounts" />
              </div>
            )}
          </GroupSection>
        )}

        <div className="flex flex-col gap-3 px-4">
          <button type="button" className={WIDE_PILL} onClick={() => setAdding(true)}>
            <PlusRingIcon className="size-6" />
            Add Account
          </button>
          <Link to="/settings/bank" className={WIDE_PILL}>
            <AccountsIcon className="size-6" />
            Manage Bank Connections
          </Link>
        </div>
      </div>
      {sheet}
    </>
  );
}
