import type { ScheduledDto } from '../../shared/api/scheduled';
import type { TransactionDto } from '../../shared/api/transactions';
import { FullSheet } from './full-sheet';
import { TransactionForm } from './transaction-form';

export interface TransactionSheetProps {
  /** The transaction to edit; the sheet is open while there is one (or a `schedule`). */
  transaction?: TransactionDto | null;
  /** A scheduled transaction to edit instead. */
  schedule?: ScheduledDto | null;
  onClose: () => void;
  /** After a save or delete; closing by default. */
  onDone?: () => void;
}

/** YNAB's full-height transaction sheet for a saved transaction or schedule (see TransactionForm). */
export function TransactionSheet({ transaction, schedule, onClose, onDone = onClose }: TransactionSheetProps) {
  const open = Boolean(transaction ?? schedule);
  return (
    <FullSheet open={open} onClose={onClose} label={schedule ? 'Edit scheduled transaction' : 'Edit transaction'}>
      {open && (
        <TransactionForm
          transaction={transaction ?? undefined}
          schedule={schedule ?? undefined}
          onDone={() => onDone()}
          onClose={onClose}
        />
      )}
    </FullSheet>
  );
}
