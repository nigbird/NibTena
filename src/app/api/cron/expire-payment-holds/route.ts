import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { expireStalePaymentHolds } from '@/lib/appointment-hold';
import { syncRecentYagoutPayments } from '@/lib/yagout-settlement';

/**
 * Asks YagoutPay about recent unsettled payments, so one is not lost when the
 * patient never returns and no webhook arrives, then marks lapsed slot holds as
 * payment-expired (availability also does that lazily).
 *
 * Call with header `x-cron-secret: $CRON_SECRET`, e.g. every 5 minutes.
 */

function authorized(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get('x-cron-secret');
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const payments = await syncRecentYagoutPayments();
  const expired = await expireStalePaymentHolds();
  if (expired > 0) console.log('[cron] expired payment holds:', expired);
  if (payments.settled > 0 || payments.errors > 0) console.log('[cron] YagoutPay payments checked:', payments);
  return NextResponse.json({ expired, payments });
}

export const POST = handle;
export const GET = handle;
