import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveYagoutConfigForHospital, YagoutConfigError, type YagoutConfig } from '@/lib/yagout-client';
import { logYagoutWebhook, yagoutLogSelect } from '@/lib/yagout-log';
import { syncYagoutPayment } from '@/lib/yagout-settlement';
import { verifyYagoutWebhook } from '@/lib/yagout-webhook';

/**
 * YagoutPay's server-to-server notifications. Each hospital's YagoutPay account
 * signs with its own secret, so each has its own URL.
 *
 * A non-2xx answer makes YagoutPay retry (6 times over about 9 hours), so after
 * the signature check it is used only where a retry could help.
 */

const MAX_BODY_BYTES = 64 * 1024;

async function configFor(hospitalId: number): Promise<YagoutConfig | null> {
  if (!Number.isSafeInteger(hospitalId) || hospitalId <= 0) return null;
  try {
    return await resolveYagoutConfigForHospital(hospitalId);
  } catch (error) {
    if (error instanceof YagoutConfigError) return null;
    throw error;
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ hospitalId: string }> }) {
  const hospitalId = Number((await params).hospitalId);

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
  }
  // The signature covers the bytes as received, so parse only after checking it.
  const rawBody = await request.text();

  try {
    const config = await configFor(hospitalId);
    if (!config?.webhookSecret || !verifyYagoutWebhook(rawBody, request.headers.get('x-yagoutpay-signature'), config.webhookSecret)) {
      console.warn('[YAGOUT] Webhook refused', { hospitalId, secretConfigured: !!config?.webhookSecret });
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const type = typeof event?.type === 'string' ? event.type : '';
    const orderNo = typeof event?.data?.requestId === 'string' ? event.data.requestId : '';
    const notHandled = () => {
      // Refunds and disputes are not handled, so leave a trace for support.
      console.warn('[YAGOUT] Webhook not handled', { hospitalId, type, id: event?.id, orderNo });
      return NextResponse.json({ received: true });
    };
    if (!orderNo) return notHandled();

    // One hospital's secret must never touch another hospital's payment.
    const appointment = await prisma.appointment.findUnique({ where: { orderNo }, select: yagoutLogSelect });
    if (appointment?.hospitalId !== hospitalId) {
      console.warn('[YAGOUT] Webhook for a payment this hospital does not own', { hospitalId, type, orderNo });
      return NextResponse.json({ received: true });
    }

    logYagoutWebhook(appointment, config, event);
    if (!/^(payment|checkout)\./.test(type)) return notHandled();

    const result = await syncYagoutPayment(orderNo);
    console.log('[YAGOUT] Webhook applied', { type, orderNo, ...result });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('[YAGOUT] Webhook could not be applied:', (error as Error).message, { hospitalId });
    return NextResponse.json({ error: 'Temporarily unable to process' }, { status: 503 });
  }
}
