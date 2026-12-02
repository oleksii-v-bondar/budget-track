import { z } from 'zod';
import type { Frequency } from '../../engine';
import { fxRateSchema } from './accounts';
import { boundedMoneySchema, idSchema, nameSchema } from './common';
import { type FlagColor, flagSchema, memoSchema, splitLinesSchema, transactionDateSchema } from './transactions';

export interface ScheduledLineDto {
  id: string;
  amount: number;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  memo: string | null;
}

/**
 * A scheduled transaction (spec §5.6): a transaction dated after today, entered as an unapproved transaction on its
 * `nextDate` (then the schedule moves to its next occurrence, or a one-time one is deleted).
 */
export interface ScheduledDto {
  id: string;
  accountId: string;
  accountName: string;
  currency: string;
  payeeId: string | null;
  /** The payee's name; a transfer's is "Transfer : <account>". */
  payeeName: string | null;
  /** As entered; a transfer between a budget and a tracking account puts it on the budget side when entered. */
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  memo: string | null;
  flag: FlagColor | null;
  /** A rate the owner entered; null: the NBP rate of the day it is entered. */
  fxRate: string | null;
  /** The other account of a transfer. */
  transferAccountId: string | null;
  frequency: Frequency;
  nextDate: string;
  isSplit: boolean;
  /** A split's lines in order; [] unless `isSplit`. */
  lines: ScheduledLineDto[];
}

/** GET /api/scheduled: every schedule, the next one first. */
export interface ScheduledListResponse {
  scheduled: ScheduledDto[];
}

/**
 * PATCH /api/scheduled/:id: omitted fields stay as they are. The schedule is checked like a new transaction (a
 * transfer payee makes it a transfer, `lines` a split). A new `date` (after today) moves the next occurrence and the
 * schedule's anchor.
 */
export const updateScheduledRequestSchema = z
  .object({
    accountId: idSchema.optional(),
    date: transactionDateSchema.optional(),
    payeeId: idSchema.nullable().optional(),
    payeeName: nameSchema.optional(),
    categoryId: idSchema.nullable().optional(),
    memo: memoSchema.optional(),
    amount: boundedMoneySchema.optional(),
    /** A new manual rate; without it the stored one stays. */
    fxRate: fxRateSchema.optional(),
    flag: flagSchema.nullable().optional(),
    /** New lines replace the split's lines; null turns a split into a plain transaction. */
    lines: splitLinesSchema.nullable().optional(),
  })
  .refine((body) => body.payeeId === undefined || body.payeeName === undefined, {
    path: ['payeeName'],
    message: 'Choose a payee or type a new name, not both.',
  })
  .refine((body) => !body.lines || !body.categoryId, {
    path: ['categoryId'],
    message: "A split's categories go on its lines.",
  });

export type UpdateScheduledRequest = z.infer<typeof updateScheduledRequestSchema>;
