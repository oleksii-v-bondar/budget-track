import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { version } from '../../../package.json';
import { useSignOut } from '../auth/auth-api';
import { budgetSettingsQuery } from '../budget/budget-api';
import { IncomeForm } from '../budget/edit-sheets';
import { LogOutIcon, WrenchIcon } from '../home/icons';
import { PLAN_NAME } from '../home/home-screen';
import { formatDate, formatMoney } from '../lib/format';
import { useOnline } from '../lib/online';
import { todayIso } from '../lib/today';
import { AccountsIcon } from '../ui/icons';
import { Sheet } from '../ui/sheet';
import { BankSection } from './bank-section';
import { ButtonRow, CloseLink, DoneLink, GroupedList, GroupTitle, LinkRow, SheetBar, ValueRow } from './grouped-list';

/** Settings, as YNAB's sheet: the current plan (→ Plan Settings), bank connections, logging out, the app's version. */
export function SettingsScreen() {
  const online = useOnline();
  const signOut = useSignOut();
  return (
    <>
      <SheetBar right={<DoneLink to="/home" />} />
      <h1 className="px-6 pb-4 text-[34px] leading-tight font-bold tracking-tight">Settings</h1>
      <p className="px-6 text-[15px] text-gray-300">Current Plan</p>
      <GroupTitle>{PLAN_NAME}</GroupTitle>
      <GroupedList label="Current Plan">
        <LinkRow icon={WrenchIcon} label="Plan Settings" to="/settings/plan" />
      </GroupedList>
      <GroupTitle>Account</GroupTitle>
      <GroupedList label="Account">
        <LinkRow icon={AccountsIcon} label="Manage Bank Connections" to="/settings/bank" />
        <ButtonRow
          icon={LogOutIcon}
          label="Log Out"
          chevron={false}
          disabled={!online || signOut.isPending}
          title={online ? undefined : "You're offline"}
          onClick={() => signOut.mutate()}
        />
      </GroupedList>
      <p className="px-6 pt-6 text-center text-sm text-muted">App Version {version}</p>
    </>
  );
}

/**
 * Plan Settings: the plan's name, its currency and formats (fixed: PLN, "123 456,78 zł", dd.mm.yyyy), and the
 * expected monthly income the Edit Plan measures the targets against.
 */
export function PlanSettingsScreen() {
  const settings = useQuery(budgetSettingsQuery);
  const [editing, setEditing] = useState(false);
  const [today] = useState(todayIso);
  const income = settings.data?.expectedMonthlyIncome ?? null;
  return (
    <>
      <SheetBar
        left={<CloseLink to="/settings" label="Close" />}
        title="Plan Settings"
        right={<DoneLink to="/settings" />}
      />
      <div className="flex flex-col gap-4 pt-2">
        <GroupedList label="Plan">
          <li className="px-5 py-4 text-[17px]">{PLAN_NAME}</li>
        </GroupedList>
        <GroupedList label="Currency and number format">
          <ValueRow label="Currency">Polish Zloty - PLN</ValueRow>
          <ValueRow label="Number Format">123 456,78</ValueRow>
          <ValueRow label="Currency Placement">After Amount (123 456,78 zł)</ValueRow>
        </GroupedList>
        <GroupedList label="Date format">
          <ValueRow label="Date Format">{formatDate(today)}</ValueRow>
        </GroupedList>
        <GroupedList label="Income">
          <ButtonRow
            label="Expected Monthly Income"
            value={settings.isPending ? '…' : income === null ? 'Not set' : formatMoney(income)}
            disabled={settings.isPending}
            onClick={() => setEditing(true)}
          />
        </GroupedList>
        <p className="px-6 text-sm text-muted">
          The Edit Plan compares the month’s targets with it. Currency and formats are fixed.
        </p>
      </div>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Monthly Income">
        <IncomeForm income={income} onDone={() => setEditing(false)} />
      </Sheet>
    </>
  );
}

/** Manage Bank Connections: the bank section on a page of its own. */
export function BankConnectionsScreen() {
  return (
    <>
      <SheetBar left={<CloseLink to="/settings" label="Back to Settings" back />} />
      <h1 className="px-6 pb-4 text-[34px] leading-tight font-bold tracking-tight">Bank Connections</h1>
      <BankSection />
    </>
  );
}
