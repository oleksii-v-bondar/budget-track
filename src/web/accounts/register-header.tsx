import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';
import type { AccountBalances, AccountDto } from '../../shared/api/accounts';
import { LinkIcon, ExpandIcon } from '../home/icons';
import { formatMoney } from '../lib/format';
import { bankStatusQuery } from '../settings/bank-section';
import { BackLink } from '../shell/screen-header';
import { cx } from '../ui/cx';
import { Sheet } from '../ui/sheet';
import { isForeign } from './account-groups';
import { AccountSettings } from './account-settings';
import { ReconcileForm } from './reconcile';
import { RevalueForm } from './revalue';

/** Whether a bank connection syncs into the account. */
function useLinked(accountId: string): boolean {
  const status = useQuery(bankStatusQuery);
  return status.data?.connections.some((c) => c.accounts.some((a) => a.accountId === accountId)) ?? false;
}

/** The register's top bar, left end: back to Accounts, the account's name and "Linked" when a bank syncs it. */
export function AccountTitle({ account }: { account: AccountDto }) {
  const linked = useLinked(account.id);
  const note = [linked && 'Linked', account.closed && 'Closed'].filter(Boolean).join(' · ');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BackLink to="/accounts" label="Accounts" />
      <div className="min-w-0">
        <h1 className="truncate text-[17px] leading-tight font-semibold">{account.name}</h1>
        {note && (
          <p className="flex items-center gap-1 text-[13px] text-muted">
            {linked && <LinkIcon className="size-3.5" />}
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

function BalanceRow({ label, minor, currency }: { label: string; minor: number; currency: string }) {
  return (
    <div className="flex justify-between gap-3 px-5 py-3 text-[17px]">
      <dt className="text-gray-300">{label}</dt>
      <dd className={cx('font-semibold tabular-nums whitespace-nowrap', minor < 0 && 'text-red-400')}>
        {formatMoney(minor, currency)}
      </dd>
    </div>
  );
}

/** The account's actions under its balances. */
function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 items-center rounded-full bg-raised px-5 text-[15px] font-semibold text-brand ring-1 ring-white/5 hover:bg-white/10"
    >
      {children}
    </button>
  );
}

/**
 * Under the register's top bar: the Working Balance, big and centred, in the account's currency (and "≈ X zł" for a
 * foreign one). Tapping it shows the cleared and uncleared balances and the account's actions: Reconcile, Revalue
 * (foreign currency) and Edit account.
 */
export function RegisterHeader({ account, balance }: { account: AccountDto; balance: AccountBalances }) {
  const [details, setDetails] = useState(false);
  const [open, setOpen] = useState<'edit' | 'reconcile' | 'revalue' | null>(null);
  const navigate = useNavigate();
  const id = useId();
  const close = () => setOpen(null);
  const money = (minor: number) => formatMoney(minor, account.currency);
  return (
    <section aria-label="Balances" className="px-4 pb-3">
      <button
        type="button"
        aria-expanded={details}
        aria-controls={id}
        onClick={() => setDetails(!details)}
        className="mx-auto flex flex-col items-center rounded-2xl px-4 py-1 hover:bg-white/5"
      >
        <span
          className={cx(
            'flex items-center gap-1.5 text-[22px] leading-tight font-bold tabular-nums',
            balance.working < 0 && 'text-red-400',
          )}
        >
          {money(balance.working)}
          <ExpandIcon className="size-4 text-muted" />
        </span>
        <span className="text-[17px]">Working Balance</span>
      </button>
      {isForeign(account) && account.balanceAtLatestRate !== null && (
        <p className="text-center text-sm text-muted">≈ {formatMoney(account.balanceAtLatestRate)}</p>
      )}
      {details && (
        <div id={id} className="mt-3 flex flex-col gap-3">
          <dl className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
            <BalanceRow label="Cleared Balance" minor={balance.cleared} currency={account.currency} />
            <BalanceRow label="Uncleared Balance" minor={balance.uncleared} currency={account.currency} />
            <BalanceRow label="Working Balance" minor={balance.working} currency={account.currency} />
          </dl>
          <div className="flex flex-wrap justify-center gap-2">
            {!account.closed && <Action onClick={() => setOpen('reconcile')}>Reconcile</Action>}
            {!account.closed && isForeign(account) && <Action onClick={() => setOpen('revalue')}>Revalue</Action>}
            <Action onClick={() => setOpen('edit')}>Edit account</Action>
          </div>
        </div>
      )}
      <Sheet open={open === 'edit'} onClose={close} title="Edit account">
        <AccountSettings account={account} onDone={close} onDeleted={() => void navigate({ to: '/accounts' })} />
      </Sheet>
      <Sheet open={open === 'reconcile'} onClose={close} title={`Reconcile ${account.name}`}>
        <ReconcileForm account={account} onDone={close} />
      </Sheet>
      <Sheet open={open === 'revalue'} onClose={close} title={`Revalue ${account.name}`}>
        <RevalueForm account={account} onDone={close} />
      </Sheet>
    </section>
  );
}
