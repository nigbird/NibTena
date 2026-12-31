import type { YagoutSession } from '@/lib/yagout-api';

export const YAGOUT_CURRENCY = 'ETB';

/**
 * What a YagoutPay session's status means for the appointment it pays for.
 * Pure and free of app imports, so scripts/yagout-selftest.mjs can run it.
 */
export type YagoutOutcome =
  | { kind: 'paid' }
  /** Paid, but not what we asked for: staff must look before it counts. */
  | { kind: 'paid-mismatch'; reason: 'AMOUNT_MISMATCH' | 'CURRENCY_MISMATCH' }
  | { kind: 'failed' }
  | { kind: 'expired' }
  /** Still open or pending, or a status we do not recognise. */
  | { kind: 'waiting' };

export function yagoutOutcome(
  session: Pick<YagoutSession, 'status' | 'amount' | 'currency'>,
  expectedAmount: number,
): YagoutOutcome {
  switch (session.status) {
    case 'completed':
      // Written so that a missing or NaN amount on either side is a mismatch.
      if (session.amount === null || !(Math.abs(session.amount - expectedAmount) < 0.005)) {
        return { kind: 'paid-mismatch', reason: 'AMOUNT_MISMATCH' };
      }
      if (session.currency !== YAGOUT_CURRENCY) return { kind: 'paid-mismatch', reason: 'CURRENCY_MISMATCH' };
      return { kind: 'paid' };
    case 'failed':
    case 'cancelled':
      return { kind: 'failed' };
    case 'expired':
      return { kind: 'expired' };
    default:
      return { kind: 'waiting' };
  }
}
