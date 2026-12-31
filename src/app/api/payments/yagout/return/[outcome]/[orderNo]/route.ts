import { NextResponse } from 'next/server';
import { appBaseUrl } from '@/lib/yagout-client';
import { syncYagoutPayment } from '@/lib/yagout-settlement';
import { prisma } from '@/lib/prisma';

/**
 * Where YagoutPay sends the patient back: /success, /fail or /cancel.
 *
 * Anyone can open these URLs, so the outcome in the path decides nothing. It
 * only prompts a status check with YagoutPay, and the person always ends on a
 * page. The confirmation page itself checks that the visitor owns the booking.
 */
async function handleReturn(
  request: Request,
  { params }: { params: Promise<{ outcome: string; orderNo: string }> },
) {
  const baseUrl = appBaseUrl() ?? new URL(request.url).origin;
  const { outcome, orderNo } = await params;

  try {
    const result = await syncYagoutPayment(orderNo);
    console.log('[YAGOUT] Patient returned', { outcome, orderNo, ...result });
  } catch (error) {
    // The webhook, the confirmation page's own check or the cron will settle it.
    console.error('[YAGOUT] Status check on return failed:', (error as Error).message, { orderNo });
  }

  const appointment = await prisma.appointment
    .findUnique({ where: { orderNo }, select: { id: true, paymentMethod: true } })
    .catch(() => null);
  const path = appointment?.paymentMethod === 'YAGOUT'
    ? `/user/confirmation/${encodeURIComponent(appointment.id)}`
    : '/user/payment-error';
  return NextResponse.redirect(`${baseUrl}${path}`, { status: 303 });
}

export { handleReturn as GET, handleReturn as POST };
