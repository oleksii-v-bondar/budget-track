import type { FlagColor, TransactionDto } from '../../shared/api/transactions';
import { formatMoney } from '../lib/format';
import { ClearedIcon, ClockIcon } from '../transactions/icons';
import { cx } from '../ui/cx';
import { CalendarIcon, CategoryNeededIcon, FlagIcon, LockIcon } from '../ui/icons';
import { categoryLabel, needsCategory, payeeLabel, shownAmount } from './register-days';

export const FLAG_CLASSES: Record<FlagColor, string> = {
  red: 'text-red-500',
  orange: 'text-orange-500',
  yellow: 'text-yellow-500',
  green: 'text-green-600',
  blue: 'text-blue-500',
  purple: 'text-purple-500',
};

/**
 * Spec §11 Register: the flag, then a grey clock while the bank hasn't booked it, a lock once reconciled, or the
 * cleared "c" (green when cleared).
 */
export function StatusIcons({ transaction }: { transaction: TransactionDto }) {
  const { flag, cleared, bankPending } = transaction;
  return (
    <span className="flex items-center gap-1.5">
      {flag && (
        <span role="img" aria-label={`${flag[0]!.toUpperCase()}${flag.slice(1)} flag`} className={FLAG_CLASSES[flag]}>
          <FlagIcon className="size-4" fill="currentColor" />
        </span>
      )}
      {bankPending ? (
        <span role="img" aria-label="Pending" className="text-muted">
          <ClockIcon className="size-[18px]" />
        </span>
      ) : cleared === 'reconciled' ? (
        <span role="img" aria-label="Reconciled" className="text-lime">
          <LockIcon className="size-4" />
        </span>
      ) : (
        <span role="img" aria-label={cleared === 'cleared' ? 'Cleared' : 'Uncleared'}>
          <ClearedIcon cleared={cleared === 'cleared'} />
        </span>
      )}
    </span>
  );
}

/** The yellow "⊡ Category Needed" chip. */
export function CategoryNeededChip({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-yellow-400/15 px-2.5 py-1 text-[15px] text-yellow-200',
        className,
      )}
    >
      <CategoryNeededIcon className="size-4 text-yellow-400" />
      Category Needed
    </span>
  );
}

/** A category in a dark rounded chip (its emoji is part of its name). */
export function CategoryChip({ children, className }: { children: string; className?: string }) {
  return <span className={cx('min-w-0 truncate rounded-lg bg-raised px-2.5 py-1 text-[15px]', className)}>{children}</span>;
}

/** A transaction entered from a scheduled one. */
export function ScheduledChip() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-raised px-1.5 py-0.5 text-xs text-muted">
      <CalendarIcon className="size-3.5" />
      Scheduled
    </span>
  );
}

/** The colour of a row's left edge: yellow while it needs a category, indigo while it waits for approval. */
export function edgeOf(transaction: TransactionDto, onBudget: boolean): 'category' | 'unapproved' | null {
  if (needsCategory(transaction, onBudget)) return 'category';
  return transaction.approved ? null : 'unapproved';
}

export interface TransactionRowProps {
  transaction: TransactionDto;
  /** Whether the transaction's account is on the budget (for "Category Needed"). */
  onBudget: boolean;
  /** Spending (all accounts) names each row's account on the right of its second line. */
  showAccount: boolean;
}

/**
 * One Spending or register row, as in YNAB: the payee ("Scheduled" when a schedule entered it) and the amount with
 * its status (grey for a pending bank import); the category in a chip ("Category Needed" in yellow when a budget
 * transaction has none), the memo and the account; a grey line for a Revolut round-up. A yellow left edge marks a
 * missing category, an indigo one a transaction waiting for approval.
 */
export function TransactionRow({ transaction, onBudget, showAccount }: TransactionRowProps) {
  const missing = needsCategory(transaction, onBudget);
  const label = categoryLabel(transaction, onBudget);
  const amount = shownAmount(transaction);
  const edge = edgeOf(transaction, onBudget);
  const { roundUp } = transaction;
  return (
    <span className="relative flex flex-col gap-1.5 py-3 pr-4 pl-5">
      {edge && (
        <span
          role={transaction.approved ? undefined : 'img'}
          aria-label={transaction.approved ? undefined : 'Unapproved'}
          aria-hidden={transaction.approved ? true : undefined}
          data-edge={edge}
          className={cx('absolute inset-y-0 left-0 w-1', edge === 'category' ? 'bg-yellow-400' : 'bg-brand')}
        />
      )}
      <span className="flex min-w-0 items-center gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-[17px] font-semibold">{payeeLabel(transaction)}</span>
          {transaction.scheduledFrom && <ScheduledChip />}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span
            className={cx(
              'text-[17px] font-semibold whitespace-nowrap tabular-nums',
              transaction.bankPending ? 'text-gray-300' : amount > 0 && 'text-lime',
            )}
          >
            {formatMoney(amount, transaction.currency)}
          </span>
          <StatusIcons transaction={transaction} />
        </span>
      </span>
      {(label || transaction.memo || showAccount) && (
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            {missing ? <CategoryNeededChip /> : label && <CategoryChip>{label}</CategoryChip>}
            {transaction.memo && <span className="min-w-0 truncate text-sm text-muted">{transaction.memo}</span>}
          </span>
          {showAccount && <span className="max-w-36 shrink-0 truncate text-[15px] text-muted">{transaction.accountName}</span>}
        </span>
      )}
      {roundUp && (
        <span className="self-end text-xs whitespace-nowrap text-muted">
          incl. {formatMoney(-roundUp.amount, transaction.currency)} round-up
        </span>
      )}
    </span>
  );
}
