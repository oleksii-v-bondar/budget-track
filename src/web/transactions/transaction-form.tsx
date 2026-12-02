import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { convertToBase, effectiveRate } from '../../engine/fx';
import { type AccountDto, BASE_CURRENCY, fxRateSchema } from '../../shared/api/accounts';
import type { CategoryGroupDto } from '../../shared/api/categories';
import type { ScheduledDto } from '../../shared/api/scheduled';
import {
  type CreateTransactionInput,
  FLAG_COLORS,
  type FlagColor,
  type TransactionDto,
  type UpdateTransactionRequest,
} from '../../shared/api/transactions';
import { isOnBudget } from '../accounts/account-groups';
import { accountsQuery } from '../accounts/accounts-api';
import { budgetMonthQuery } from '../budget/budget-api';
import { api, unwrap } from '../lib/api';
import { amountToExpression, evaluateAmount } from '../lib/amount-expression';
import { useCommand } from '../lib/commands';
import { formErrorsOf } from '../lib/form-errors';
import { formatDate, formatMoney, parseDate } from '../lib/format';
import { formatRate, fxRateQuery, rateInput } from '../lib/fx';
import { todayIso } from '../lib/today';
import { CategoryChip, CategoryNeededChip, FLAG_CLASSES } from '../register/transaction-row';
import { readAmount } from '../ui/amount-field';
import { AmountKeypad } from '../ui/amount-keypad';
import { Button } from '../ui/button';
import { cx } from '../ui/cx';
import { FormError } from '../ui/field';
import { CalendarIcon, CloseIcon, FlagIcon, LockIcon, NoteIcon, PlanIcon, TransferIcon } from '../ui/icons';
import { LoadError, Loading } from '../ui/load-state';
import { useToast } from '../ui/toast';
import { CategoryPicker } from './category-picker';
import { ConfirmReconciled, needsConfirmation } from './confirm-reconciled';
import {
  categoryRule,
  checkForm,
  createTransactionBody,
  type Direction,
  editValues,
  type FormContext,
  FORM_FIELDS,
  type FormValues,
  lineFields,
  needsTransferAmount,
  newLine,
  newValues,
  NO_OTHER_ACCOUNT,
  type PayeeValue,
  type Prefill,
  rateCurrency,
  signedAmount,
  transactionOfSchedule,
  transferPayeeValue,
  transferTarget,
  updateScheduledBody,
  updateTransactionBody,
} from './form-model';
import {
  CheckCircleIcon,
  ClearedIcon,
  ClockIcon,
  MinusSquareIcon,
  PayeeIcon,
  PlusSquareIcon,
  SplitIcon,
  UpDownIcon,
} from './icons';
import { categoriesQuery, payeesQuery, RTA_LABEL, transactionQuery } from './lookups';
import { PayeeField } from './payee-field';
import { Card, Chevron, Monogram, Row, RowDate, RowSelect, RowText, Toggle } from './sheet-rows';
import { SplitEditor } from './split-editor';

/** The transaction sheet (spec §11): adds a transaction, or edits `transaction`. */
export interface TransactionFormProps {
  /** Editing a transaction. Without it (or `schedule`) the form adds a new one. */
  transaction?: TransactionDto;
  /** Editing a scheduled transaction instead: no cleared state, and no delete (its sheet has that). */
  schedule?: ScheduledDto;
  /** A new transaction's account. */
  prefill?: Prefill;
  /** After a save or delete, with the account it is in. */
  onDone: (accountId: string) => void;
  /**
   * In a full-height sheet of its own (TransactionSheet): the hero header spans the sheet and holds a round close
   * button. Without it the form sits in another container (the kit's Sheet, a page).
   */
  onClose?: () => void;
  /** On a page of its own (`/transactions/new`): the floating button keeps clear of the tab bar. */
  page?: boolean;
}

/** One save: what the form sends. */
type SavePlan = { kind: 'create'; body: CreateTransactionInput } | { kind: 'update'; body: UpdateTransactionRequest };

/** What a save did: scheduled a future transaction, or linked a new transfer to the row already in the other account. */
interface Saved {
  scheduledFor: string | null;
  linkedTo: string | null;
}

/** "1 EUR = 4,30 zł" for a transfer between currencies. */
function rateLabel(from: { amount: number; currency: string }, to: { amount: number; currency: string }): string | null {
  const [foreign, other] = from.currency === BASE_CURRENCY ? [to, from] : [from, to];
  const rate = effectiveRate(foreign.amount, other.amount);
  if (rate === null || other.amount === 0) return null;
  return `1 ${foreign.currency} = ${formatRate(rate)} ${other.currency === BASE_CURRENCY ? 'zł' : other.currency}`;
}

const capitalized = (word: string) => `${word[0]!.toUpperCase()}${word.slice(1)}`;

/** YNAB's transaction types: Spending and Income are outflows and inflows, Transfer is "This is a transfer". */
type Kind = 'spending' | 'income' | 'transfer';

const KINDS: { value: Kind; label: string; icon: (props: { className?: string }) => ReactNode }[] = [
  { value: 'spending', label: 'Spending', icon: MinusSquareIcon },
  { value: 'income', label: 'Income', icon: PlusSquareIcon },
  { value: 'transfer', label: 'Transfer', icon: TransferIcon },
];

/** "⊟ Spending ⌃⌄": the type, a native picker under a pill. */
function TypePill({ kind, canTransfer, onChange }: { kind: Kind; canTransfer: boolean; onChange: (kind: Kind) => void }) {
  const current = KINDS.find((k) => k.value === kind)!;
  const Icon = current.icon;
  return (
    <span className="relative inline-flex h-12 items-center gap-2 rounded-full bg-raised px-5 text-[17px] font-medium shadow-lg ring-1 ring-white/10">
      <Icon className="size-6" />
      {current.label}
      <UpDownIcon className="size-4 text-muted" />
      <select
        aria-label="Type"
        value={kind}
        onChange={(event) => onChange(event.target.value as Kind)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
      >
        {KINDS.filter((k) => k.value !== 'transfer' || canTransfer || kind === 'transfer').map((k) => (
          <option key={k.value} value={k.value}>
            {k.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/** A transfer's direction: out of this account to the other, or into it. */
function DirectionRow({ value, onChange }: { value: Direction; onChange: (direction: Direction) => void }) {
  const option = (direction: Direction, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={value === direction}
      onClick={() => onChange(direction)}
      className={cx('min-h-8 rounded-full px-3 text-sm font-semibold', value === direction ? 'bg-brand text-white' : 'text-muted')}
    >
      {label}
    </button>
  );
  return (
    <Row icon={<TransferIcon className="size-6" />}>
      <span className="flex items-center justify-between gap-3">
        <span className="text-[17px]">Direction</span>
        <span role="radiogroup" aria-label="Direction" className="flex gap-1 rounded-full bg-surface p-1">
          {option('outflow', 'Out')}
          {option('inflow', 'In')}
        </span>
      </span>
    </Row>
  );
}

/** "Flag None ⌃⌄": the flag, a native picker; its icon takes the flag's colour. */
function FlagRow({ value, onChange }: { value: FlagColor | null; onChange: (flag: FlagColor | null) => void }) {
  return (
    <RowSelect
      icon={<FlagIcon className={cx('size-6', value && FLAG_CLASSES[value])} fill={value ? 'currentColor' : 'none'} />}
      label="Flag"
      value={value ?? ''}
      onChange={(event) => onChange((event.target.value || null) as FlagColor | null)}
      display={
        <span className="inline-flex items-center gap-1">
          {value ? capitalized(value) : 'None'}
          <UpDownIcon className="size-4 text-muted" />
        </span>
      }
    >
      <option value="">None</option>
      {FLAG_COLORS.map((flag) => (
        <option key={flag} value={flag}>
          {capitalized(flag)}
        </option>
      ))}
    </RowSelect>
  );
}

/** The amount in the other currency of a transfer between currencies, with what the text comes to underneath. */
function TransferAmountRow({
  label,
  currency,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  currency: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint: string;
}) {
  const result = value.trim() === '' ? null : evaluateAmount(value);
  return (
    <RowText
      icon={<TransferIcon className="size-6" />}
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      error={error}
      hint={result?.ok ? `= ${formatMoney(result.value, currency)}` : hint}
      inputMode="decimal"
      autoComplete="off"
    />
  );
}

/** The sheet's floating submit button: "✓ Approve" for a transaction waiting for approval, otherwise Save. */
function SubmitButton({ busy, approve, page, children }: { busy: boolean; approve: boolean; page: boolean; children: ReactNode }) {
  return (
    <div
      className={cx(
        'pointer-events-none sticky z-10 -mb-2 flex justify-end pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        page ? 'bottom-[5.5rem]' : 'bottom-0',
      )}
    >
      <Button
        type="submit"
        mutating
        busy={busy}
        className="pointer-events-auto min-h-13 px-7 text-[17px] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
      >
        {approve && !busy && <CheckCircleIcon className="size-6 text-white" />}
        {children}
      </Button>
    </div>
  );
}

interface BodyProps extends Omit<TransactionFormProps, 'schedule'> {
  scheduled: boolean;
  initial: FormValues;
  context: FormContext;
  groups: CategoryGroupDto[];
}

function TransactionFormBody({ transaction, scheduled, initial, context, groups, onDone, onClose, page = false }: BodyProps) {
  const [today] = useState(todayIso);
  const [values, setValues] = useState(initial);
  const [checked, setChecked] = useState<Record<string, string>>({});
  const [keypad, setKeypad] = useState(transaction === undefined);
  const toast = useToast();
  /** The category picker, for the transaction or one of its split lines. */
  const [picking, setPicking] = useState<'main' | number | null>(null);
  const set = (patch: Partial<FormValues>) => setValues((current) => ({ ...current, ...patch }));
  /** The payee to give back when "This is a transfer" is switched off. */
  const [plainPayee, setPlainPayee] = useState<PayeeValue>(initial.transfer ? { kind: 'none' } : initial.payee);

  const account = context.accounts.find((a) => a.id === values.accountId);
  const target = transferTarget(values.payee, context);
  const initialTarget = transferTarget(initial.payee, context);
  // Until the other account is chosen, a transfer shows no category.
  const rule = values.transfer && !target ? 'none' : categoryRule(account, target);
  // A saved plain transaction that becomes a transfer may link to its other side already in the other account.
  const linkable = Boolean(!scheduled && transaction && !transaction.transfer && !transaction.isSplit);
  const rateCode = rateCurrency(account, target, values.direction);
  const isoDate = parseDate(values.date);
  const month = isoDate?.slice(0, 7);
  const budget = useQuery({ ...budgetMonthQuery(month ?? ''), enabled: month !== undefined && rule !== 'none', retry: false });
  const nbpEnabled = rateCode !== null && isoDate !== null && isoDate <= today;
  const nbp = useQuery({ ...fxRateQuery(rateCode ?? '', isoDate ?? ''), enabled: nbpEnabled });

  const id = transaction?.id ?? '';
  const save = useCommand(async (plan: SavePlan): Promise<Saved> => {
    if (plan.kind === 'update' && scheduled) {
      await unwrap(api.api.scheduled[':id'].$patch({ param: { id }, json: updateScheduledBody(plan.body) }));
      return { scheduledFor: null, linkedTo: null };
    }
    if (plan.kind === 'update') {
      const updated = await unwrap(api.api.transactions[':id'].$patch({ param: { id }, json: plan.body }));
      return { scheduledFor: null, linkedTo: updated.linkedTo ?? null };
    }
    const created = await unwrap(api.api.transactions.$post({ json: plan.body }));
    return { scheduledFor: created.kind === 'scheduled' ? created.date : null, linkedTo: null };
  });
  const remove = useCommand((confirmReconciled: boolean) =>
    unwrap(api.api.transactions[':id'].$delete({ param: { id }, json: { confirmReconciled } })),
  );
  const [pending, setPending] = useState<SavePlan | null>(null);
  const failure = save.error ?? remove.error;
  const server = formErrorsOf(needsConfirmation(failure) ? null : failure, [...FORM_FIELDS, ...lineFields(values.lines)]);
  const errors: Record<string, string | undefined> = { ...server.fields, ...checked };
  const done = () => onDone(values.accountId);
  // Spec §5.6: the server saves a transaction dated after today as a one-time scheduled transaction.
  const saved = ({ scheduledFor, linkedTo }: Saved) => {
    if (scheduledFor !== null) toast.show({ message: `Scheduled for ${formatDate(scheduledFor)}` });
    if (linkable && target) {
      const created = `Transfer ${values.direction === 'outflow' ? 'to' : 'from'} ${target.name} created`;
      toast.show({ message: linkedTo ? `Linked with the matching transaction in ${target.name}` : created });
    }
    done();
  };

  // The split line counterpart and FX revaluations keep their amounts: only memo, flag and cleared change here.
  const locked = Boolean(transaction && (transaction.transfer?.splitLineId || (transaction.amount === 0 && transaction.amountBase !== 0)));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problems = locked ? {} : checkForm(values, context, linkable);
    setChecked(problems);
    if (Object.keys(problems).length > 0) return;
    const plan: SavePlan = transaction
      ? { kind: 'update', body: { ...updateTransactionBody(values, initial, context), confirmReconciled: false } }
      : { kind: 'create', body: createTransactionBody(values, context) };
    if (plan.kind === 'update' && Object.keys(plan.body).length === 1) {
      done();
      return;
    }
    setPending(plan);
    save.mutate(plan, { onSuccess: saved });
  };
  const confirm = () => {
    if (needsConfirmation(remove.error)) remove.mutate(true, { onSuccess: done });
    else if (pending?.kind === 'update') {
      save.mutate({ ...pending, body: { ...pending.body, confirmReconciled: true } }, { onSuccess: saved });
    }
  };

  const onPayee = (payee: FormValues['payee']) =>
    setValues((current) => {
      const chosen = payee.kind === 'existing' ? context.payees.find((p) => p.id === payee.id) : undefined;
      if (chosen?.kind === 'transfer') return { ...current, payee, transfer: true };
      const categoryId = current.categoryId ?? chosen?.lastCategoryId ?? null;
      return { ...current, payee, categoryId };
    });

  // The other open accounts (and a closed one the transfer already goes to).
  const transferAccounts = context.accounts.filter(
    (a) => a.id !== values.accountId && (!a.closed || a.id === initialTarget?.id),
  );
  const canTransfer = !values.lines && !transaction?.isStartingBalance;
  const toggleTransfer = () => {
    if (values.transfer) {
      set({ transfer: false, payee: plainPayee, transferAmount: '' });
      return;
    }
    setPlainPayee(values.payee);
    set({ transfer: true, payee: initialTarget ? initial.payee : { kind: 'none' }, transferAmount: initial.transferAmount });
  };
  const pickTarget = (accountId: string) => {
    const chosen = transferAccounts.find((a) => a.id === accountId);
    if (!chosen) return;
    const transferAmount = chosen.id === initialTarget?.id ? initial.transferAmount : '';
    set({ payee: transferPayeeValue(chosen, context), transferAmount });
  };

  const categories = groups.flatMap((g) => g.categories);
  const category = categories.find((c) => c.id === values.categoryId);
  const categoryName = category?.kind === 'rta' ? RTA_LABEL : category?.name;
  const accountOptions = context.accounts.filter(
    (a) =>
      a.id === values.accountId ||
      (!a.closed && (!transaction || a.currency === context.accounts.find((o) => o.id === transaction.accountId)?.currency)),
  );
  const currency = account?.currency ?? BASE_CURRENCY;
  const signed = signedAmount(values);

  const typedRate = values.fxRate.trim() === '' ? null : fxRateSchema.safeParse(rateInput(values.fxRate));
  const shownRate = typedRate?.success ? typedRate.data : (nbp.data?.rate ?? null);
  let rateHint: string;
  if (transaction?.fxRate && values.fxRate === initial.fxRate && values.date === initial.date) {
    rateHint = transaction.fxRateManual ? 'The rate you entered.' : 'The NBP rate it was booked at.';
  } else if (isoDate !== null && isoDate > today) {
    rateHint = 'Left empty, it takes the NBP rate of the day it is entered.';
  } else if (nbp.data) {
    rateHint = `Left empty: the NBP rate of ${formatDate(nbp.data.effectiveDate)}, ${formatRate(nbp.data.rate)}.`;
  } else if (nbp.isError) {
    rateHint = `There's no NBP rate for this day: enter the rate.`;
  } else rateHint = 'Looking up the NBP rate…';
  const preview =
    rateCode !== null && !target && shownRate !== null && account?.currency === rateCode
      ? ` = ${formatMoney(convertToBase(signed, shownRate))}`
      : '';

  // Splitting starts from the current category with the whole amount, plus an empty line.
  const split = () => {
    const first = newLine({ amount: values.amount === 0 ? '' : amountToExpression(values.amount), categoryId: values.categoryId });
    set({ lines: [first, newLine()] });
  };
  const dateHint =
    !transaction && isoDate !== null && isoDate > today ? 'A future date saves it as a scheduled transaction.' : undefined;

  const transferAmount = needsTransferAmount(account, target) ? readAmount(values.transferAmount) : null;
  const effective =
    target && transferAmount?.ok && transferAmount.value !== 0 && values.amount !== 0
      ? rateLabel({ amount: values.amount, currency }, { amount: Math.abs(transferAmount.value), currency: target.currency })
      : null;

  const kind: Kind = values.transfer ? 'transfer' : values.direction === 'inflow' ? 'income' : 'spending';
  const setKind = (next: Kind) => {
    if (next === kind) return;
    if (next === 'transfer') {
      toggleTransfer();
      return;
    }
    const direction: Direction = next === 'income' ? 'inflow' : 'outflow';
    if (values.transfer) set({ transfer: false, payee: plainPayee, transferAmount: '', direction });
    else set({ direction });
  };
  // "Credit Card Payment" in the picker: a transfer to one of the credit cards.
  const cards =
    canTransfer && account && isOnBudget(account)
      ? context.accounts.filter((a) => !a.closed && a.accountClass === 'credit' && a.id !== values.accountId)
      : [];
  const payCard = (card: AccountDto) => {
    if (!values.transfer) setPlainPayee(values.payee);
    set({ transfer: true, direction: 'outflow', payee: transferPayeeValue(card, context), transferAmount: '' });
    setPicking(null);
  };

  const sheet = onClose !== undefined;
  const unapproved = Boolean(transaction && !scheduled && !transaction.approved);
  const clearedId = useId();
  const reconciled = transaction?.cleared === 'reconciled' && values.cleared;
  const missingCategory = rule === 'optional' && !categoryName;

  const categoryRow = (
    <Row icon={<PlanIcon className="size-6" />} trailing={<Chevron />}>
      <span className="block text-[13px] leading-5 text-muted">Category</span>
      <span className="mt-0.5 flex min-h-7 items-center">
        {categoryName ? (
          <CategoryChip className="bg-surface">{categoryName}</CategoryChip>
        ) : missingCategory ? (
          <CategoryNeededChip />
        ) : (
          <span className="text-[17px] text-muted">Choose a category</span>
        )}
      </span>
      {errors.categoryId && <p className="mt-1 text-sm text-red-400">{errors.categoryId}</p>}
      <button
        type="button"
        aria-label={`Category: ${categoryName ?? (rule === 'optional' ? 'Uncategorized' : 'none')}`}
        aria-invalid={errors.categoryId ? true : undefined}
        onClick={() => setPicking('main')}
        className="absolute inset-0 size-full rounded-2xl"
      />
    </Row>
  );

  return (
    <>
      <form noValidate onSubmit={submit} hidden={picking !== null} className={cx('flex min-h-full flex-col', !sheet && 'gap-0')}>
        <div
          className={cx(
            'relative bg-linear-to-b from-[#4c4e63] to-[#2b2d42] px-4 pb-14 text-center',
            sheet ? 'pt-16' : 'pt-6',
            sheet ? '[border-bottom-left-radius:50%_32px] [border-bottom-right-radius:50%_32px]' : 'rounded-3xl',
          )}
        >
          {onClose && (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="absolute top-3 left-3 flex size-11 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/15 hover:bg-white/20"
            >
              <CloseIcon />
            </button>
          )}
          {locked ? (
            <p className="px-12 text-[44px] leading-tight font-bold tabular-nums">{formatMoney(Math.abs(signed), currency)}</p>
          ) : (
            <button
              type="button"
              aria-label="Amount"
              aria-expanded={keypad}
              onClick={() => setKeypad((open) => !open)}
              className={cx(
                'mx-auto block max-w-full rounded-xl px-12 text-[44px] leading-tight font-bold tabular-nums',
                kind === 'income' && 'text-lime',
              )}
            >
              {formatMoney(Math.abs(signed), currency)}
            </button>
          )}
          {errors.amount && <p className="mt-1 text-sm text-red-300">{errors.amount}</p>}
          {transaction?.roundUp && (
            <p className="mt-1 text-sm text-gray-300">
              + {formatMoney(-transaction.roundUp.amount, transaction.currency)} Revolut round-up (same category)
            </p>
          )}
        </div>
        {!locked && (
          <div className="relative z-[1] -mt-7 flex justify-center">
            <TypePill kind={kind} canTransfer={canTransfer} onChange={setKind} />
          </div>
        )}

        <div className={cx('flex flex-1 flex-col gap-4 pt-5', sheet && 'px-4')}>
          {keypad && !locked && (
            <AmountKeypad
              value={values.amount}
              currency={currency}
              onDone={(amount) => {
                set({ amount: Math.abs(amount), direction: amount < 0 ? 'outflow' : values.direction });
                setKeypad(false);
              }}
            />
          )}
          {transaction?.bankPending && (
            <p className="flex items-center gap-3 rounded-2xl bg-raised px-4 py-3 text-sm text-muted">
              <ClockIcon className="size-5 shrink-0" />
              <span>
                <span className="font-semibold text-gray-200">Pending at the bank</span>. It clears when the bank books
                it.
              </span>
            </p>
          )}
          {locked && (
            <p className="rounded-2xl bg-raised px-4 py-3 text-sm text-gray-200">
              {transaction?.transfer?.splitLineId
                ? `This is one line of a split in ${transaction.transfer.accountName}. Change its amount, date or category on the split.`
                : 'An FX revaluation keeps its amounts; you can change its memo, flag and cleared state.'}
            </p>
          )}
          {!locked && (
            <Card>
              {values.transfer ? (
                <>
                  <DirectionRow value={values.direction} onChange={(direction) => set({ direction })} />
                  <RowSelect
                    icon={<PayeeIcon className="size-6" />}
                    label={values.direction === 'outflow' ? 'To account' : 'From account'}
                    value={target?.id ?? ''}
                    onChange={(event) => pickTarget(event.target.value)}
                    error={errors.payeeId}
                    disabled={transferAccounts.length === 0}
                    hint={transferAccounts.length === 0 ? NO_OTHER_ACCOUNT : undefined}
                    display={target ? target.name : <span className="text-muted">Choose an account</span>}
                  >
                    <option value="" disabled>
                      {transferAccounts.length === 0 ? 'No other account' : 'Choose an account'}
                    </option>
                    {transferAccounts.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                        {option.currency !== BASE_CURRENCY && ` (${option.currency})`}
                      </option>
                    ))}
                  </RowSelect>
                </>
              ) : (
                <Row icon={<PayeeIcon className="size-6" />} trailing={<Chevron />}>
                  <PayeeField
                    label="Payee"
                    variant="row"
                    value={values.payee}
                    onChange={onPayee}
                    payees={context.payees}
                    accounts={context.accounts}
                    accountId={values.accountId}
                    error={errors.payeeId ?? errors.payeeName}
                  />
                </Row>
              )}
              {!values.lines && rule !== 'none' && categoryRow}
              {!values.lines && rule === 'none' && target && (
                <Row icon={<PlanIcon className="size-6" />}>
                  <p className="text-sm text-muted">
                    A transfer between two {isOnBudget(target) ? 'budget' : 'tracking'} accounts takes no category.
                  </p>
                </Row>
              )}
              {!values.lines && rule === 'none' && !values.transfer && (
                <Row icon={<SplitIcon className="size-6" />} trailing={<Chevron />}>
                  <button type="button" onClick={split} className="w-full text-left text-[17px] text-brand after:absolute after:inset-0">
                    Split
                  </button>
                </Row>
              )}
              <RowSelect
                icon={<Monogram name={account?.name ?? '?'} />}
                label="Account"
                value={values.accountId}
                onChange={(event) => set({ accountId: event.target.value })}
                error={errors.accountId}
                display={
                  account ? (
                    <>
                      {account.name}
                      {account.currency !== BASE_CURRENCY && <span className="text-muted"> ({account.currency})</span>}
                    </>
                  ) : (
                    <span className="text-muted">Choose an account</span>
                  )
                }
              >
                {accountOptions.map((option: AccountDto) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                    {option.currency !== BASE_CURRENCY && ` (${option.currency})`}
                  </option>
                ))}
              </RowSelect>
              {target && needsTransferAmount(account, target) && (
                <>
                  <TransferAmountRow
                    label={`Amount in ${target.currency} (${values.direction === 'outflow' ? 'received' : 'sent'})`}
                    currency={target.currency}
                    value={values.transferAmount}
                    onChange={(transferAmount) => set({ transferAmount })}
                    error={errors.transferAmount}
                    hint={
                      linkable
                        ? 'Leave it empty to take the amount of the matching transaction there.'
                        : 'What the other account receives or sends, in its currency.'
                    }
                  />
                  {effective && (
                    <p className="px-4 pb-3 pl-15 text-sm text-muted" data-testid="effective-rate">
                      Effective rate: {effective}
                    </p>
                  )}
                </>
              )}
              <RowDate
                icon={<CalendarIcon className="size-6" />}
                label="Date"
                value={values.date}
                onChange={(date) => set({ date })}
                error={errors.date}
                hint={dateHint}
              />
              {rateCode !== null && (
                <RowText
                  icon={<span className="text-sm font-bold">FX</span>}
                  label={`Exchange rate (PLN per ${rateCode})`}
                  value={values.fxRate}
                  onChange={(event) => set({ fxRate: event.target.value })}
                  placeholder={nbp.data ? formatRate(nbp.data.rate) : undefined}
                  error={errors.fxRate}
                  hint={`${rateHint}${preview}`}
                  inputMode="decimal"
                  autoComplete="off"
                />
              )}
            </Card>
          )}
          {!locked && values.lines && account && (
            <SplitEditor
              lines={values.lines}
              onChange={(lines) => set({ lines })}
              amount={values.amount}
              account={account}
              context={context}
              groups={groups}
              errors={errors}
              onPickCategory={setPicking}
              onUnsplit={() => set({ lines: null, categoryId: null })}
            />
          )}
          <Card>
            <RowText
              icon={<NoteIcon className="size-6" />}
              label="Memo"
              hideLabel
              placeholder="Memo"
              value={values.memo}
              onChange={(event) => set({ memo: event.target.value })}
              error={errors.memo}
            />
          </Card>
          <Card>
            <FlagRow value={values.flag} onChange={(flag) => set({ flag })} />
            {!scheduled && (
              <Row
                icon={
                  reconciled ? <LockIcon className="size-5 text-lime" /> : <ClearedIcon cleared={values.cleared} className="size-5" />
                }
                trailing={<Toggle checked={values.cleared} onChange={(cleared) => set({ cleared })} labelledBy={clearedId} />}
              >
                <span id={clearedId} className="text-[17px]">
                  {reconciled ? 'Cleared (reconciled)' : 'Cleared'}
                </span>
              </Row>
            )}
          </Card>
          <FormError message={server.form} />
          {needsConfirmation(failure) && <ConfirmReconciled busy={save.isPending || remove.isPending} onConfirm={confirm} />}
          {transaction && !scheduled && (
            <Button
              mutating
              busy={remove.isPending}
              block
              className="min-h-13 bg-red-950 text-[17px] text-red-100 ring-1 ring-red-900/60 hover:bg-red-900"
              onClick={() => {
                save.reset();
                remove.mutate(false, { onSuccess: done });
              }}
            >
              {unapproved
                ? 'Reject Transaction'
                : transaction.transfer
                  ? 'Delete both sides of the transfer'
                  : 'Delete transaction'}
            </Button>
          )}
          <SubmitButton busy={save.isPending} approve={unapproved} page={page}>
            {transaction ? (unapproved ? 'Approve' : 'Save') : 'Add transaction'}
          </SubmitButton>
        </div>
      </form>
      {picking !== null && (
        <CategoryPicker
          groups={groups}
          month={budget.data}
          value={picking === 'main' ? values.categoryId : (values.lines?.[picking]?.categoryId ?? null)}
          allowNone={picking === 'main' ? rule === 'optional' : true}
          onPick={(categoryId) => {
            if (picking === 'main') set({ categoryId });
            else set({ lines: values.lines!.map((line, i) => (i === picking ? { ...line, categoryId } : line)) });
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
          onSplit={
            picking === 'main' && !target && !values.lines
              ? () => {
                  split();
                  setPicking(null);
                }
              : undefined
          }
          cards={picking === 'main' ? cards : []}
          onPayCard={payCard}
          inflowFirst={values.direction === 'inflow'}
        />
      )}
    </>
  );
}

/**
 * Spec §11 Transaction sheet, for a new transaction (from ＋ or a register) or a saved one, laid out like YNAB's: the
 * amount big in a hero header (tap it for the keypad) with the type pill Spending / Income / Transfer (outflow, inflow,
 * "This is a transfer"); then grouped rows: payee (new names and "Transfer : <Account>" payees) or the account the
 * money goes to or comes from, category (with its Available in the picker), account, date, FX rate for foreign
 * accounts (NBP's by default), the other amount of a transfer between currencies; memo; flag and cleared. A
 * transaction waiting for approval gets "Reject Transaction" (deletes it) and a floating "✓ Approve"; otherwise Delete
 * (a transfer's both sides) and Save. Changes to reconciled transactions ask first. A saved transaction that becomes
 * a transfer toasts whether it was linked to the matching transaction in the other account.
 */
export function TransactionForm({ transaction: saved, schedule, prefill, onDone, onClose, page }: TransactionFormProps) {
  const transaction = saved ?? (schedule && transactionOfSchedule(schedule));
  const [today] = useState(todayIso);
  const accounts = useQuery(accountsQuery);
  const payees = useQuery(payeesQuery);
  const categories = useQuery(categoriesQuery);
  // A budget↔tracking transfer keeps its category on the budget side: seen from the tracking side, read it there.
  const other = accounts.data?.accounts.find((a) => a.id === transaction?.transfer?.accountId);
  const own = accounts.data?.accounts.find((a) => a.id === transaction?.accountId);
  const counterpartId =
    !schedule &&
    transaction?.transfer && transaction.categoryId === null && own && other && !isOnBudget(own) && isOnBudget(other)
      ? transaction.transfer.transactionId
      : null;
  const counterpart = useQuery({ ...transactionQuery(counterpartId ?? ''), enabled: counterpartId !== null });

  for (const query of [accounts, payees, categories, ...(counterpartId ? [counterpart] : [])]) {
    if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (!accounts.data || !payees.data || !categories.data || (counterpartId !== null && !counterpart.data)) {
    return <Loading />;
  }
  const context = { accounts: accounts.data.accounts, payees: payees.data.payees };
  if (!transaction && !context.accounts.some((a) => !a.closed)) {
    return <p className="py-8 text-center text-muted">Add an account first: every transaction belongs to one.</p>;
  }
  const initial = transaction
    ? editValues(transaction, counterpart.data?.categoryId ?? transaction.categoryId)
    : newValues(today, context, prefill);
  return (
    <TransactionFormBody
      transaction={transaction}
      scheduled={schedule !== undefined}
      initial={initial}
      context={context}
      groups={categories.data.groups}
      onDone={onDone}
      onClose={onClose}
      page={page}
    />
  );
}
