import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { countOtherSlotHolders } from '@/lib/appointment-hold';
import { getYagoutSession, type YagoutSession } from '@/lib/yagout-api';
import { resolveYagoutConfigForHospital } from '@/lib/yagout-client';
import { yagoutCallLogger, yagoutLogSelect } from '@/lib/yagout-log';
import { yagoutOutcome } from '@/lib/yagout-outcome';

/**
 * Applies YagoutPay's answer to the appointment it pays for.
 *
 * Webhooks, the patient's return, the confirmation page and the cron all only
 * say "look now": the outcome always comes from the status API, asked with the
 * keys of the hospital the appointment is booked at. That is also the tenant
 * isolation: one hospital's account cannot answer for another's appointment.
 *
 * These arrive in any order, more than once and at the same time, so:
 *
 *  - Every change of status is a conditional update; a repeat changes nothing.
 *  - Once confirmed, a later failure never downgrades it.
 *  - A success does replace an earlier failure or expiry: YagoutPay can confirm
 *    a payment hours after first reporting it as failed.
 */

export type YagoutSettlementResult = {
  action: 'settled' | 'none' | 'not_found';
  appointmentId?: string;
  /** The appointment's status after this call. */
  status?: string;
  /** The session's status at YagoutPay; absent when it has no such session. */
  gatewayStatus?: string;
  reason?: string;
};

// Statuses meaning the patient holds a paid appointment (or did, before a
// later change by staff). A failure post never moves one of these.
const PAID_STATUSES = ['confirmed', 'rescheduled', 'completed', 'checked-in', 'in-progress', 'paid', 'paid-slot-conflict'];

function revalidateAppointmentViews() {
  try {
    revalidatePath('/doctor-portal/appointments');
    revalidatePath('/hospital-admin/appointments');
    revalidatePath('/user/appointments');
  } catch (error) {
    console.warn('[YAGOUT] revalidatePath failed:', (error as Error).message);
  }
}

/** Asks YagoutPay about a payment and records what it says. Throws if YagoutPay cannot be asked. */
export async function syncYagoutPayment(orderNo: string): Promise<YagoutSettlementResult> {
  const appointment = await prisma.appointment.findUnique({
    where: { orderNo },
    select: { ...yagoutLogSelect, status: true, paymentMethod: true, paidAmount: true },
  });
  if (!appointment || appointment.paymentMethod !== 'YAGOUT') {
    return { action: 'not_found', reason: 'APPOINTMENT_NOT_FOUND' };
  }

  const base = { appointmentId: appointment.id, status: appointment.status };
  // Success is final at YagoutPay, so there is nothing left to learn. A
  // paidAmount without a paid status is an amount mismatch awaiting staff.
  if (PAID_STATUSES.includes(appointment.status) || appointment.paidAmount != null) {
    return { ...base, action: 'none', reason: 'ALREADY_SETTLED' };
  }

  const config = await resolveYagoutConfigForHospital(appointment.hospitalId);
  const session = await getYagoutSession(config, orderNo, yagoutCallLogger(appointment, config));
  if (!session || session.requestId !== orderNo) {
    return { ...base, action: 'none', reason: 'SESSION_NOT_FOUND' };
  }
  return { ...(await applyYagoutSession(orderNo, session)), gatewayStatus: session.status };
}

/** How long YagoutPay may still turn a failed or expired payment into a paid one. */
const RECONCILE_WINDOW_MS = 12 * 60 * 60 * 1000;
const RECONCILE_BATCH = 5;

/** Checks every recent payment without a confirmed outcome. For the cron. */
export async function syncRecentYagoutPayments(): Promise<{ checked: number; settled: number; errors: number }> {
  const appointments = await prisma.appointment.findMany({
    where: {
      paymentMethod: 'YAGOUT',
      status: { in: ['pending-payment', 'payment-expired', 'payment-failed'] },
      paidAmount: null,
      orderNo: { not: null },
      createdAt: { gt: new Date(Date.now() - RECONCILE_WINDOW_MS) },
    },
    select: { orderNo: true },
  });

  let settled = 0;
  let errors = 0;
  for (let i = 0; i < appointments.length; i += RECONCILE_BATCH) {
    const results = await Promise.allSettled(
      appointments.slice(i, i + RECONCILE_BATCH).map(({ orderNo }) => syncYagoutPayment(orderNo!)),
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        errors++;
        console.error('[YAGOUT] Reconciliation check failed:', (result.reason as Error).message);
      } else if (result.value.action === 'settled') {
        settled++;
      }
    }
  }
  return { checked: appointments.length, settled, errors };
}

/** Records one session's state. `session` must come from the status API. */
async function applyYagoutSession(orderNo: string, session: YagoutSession): Promise<YagoutSettlementResult> {
  const appointment = await prisma.appointment.findUnique({
    where: { orderNo },
    select: {
      id: true,
      status: true,
      hospitalId: true,
      doctorId: true,
      appointmentDate: true,
      appointmentSlot: true,
      paymentExpiresAt: true,
      paymentRequest: true,
      doctor: { select: { consultationFee: true } },
    },
  });
  if (!appointment) return { action: 'not_found', reason: 'APPOINTMENT_NOT_FOUND' };

  const base = { appointmentId: appointment.id, status: appointment.status };
  const stored = (appointment.paymentRequest ?? {}) as { amount?: string };
  // The amount we raised is the consultation fee at the time of booking; the
  // fee may have been edited since, so the stored figure is the one to match.
  const expectedAmount = stored.amount != null ? Number(stored.amount) : Number(appointment.doctor?.consultationFee);
  const outcome = yagoutOutcome(session, expectedAmount);
  if (outcome.kind === 'waiting') return { ...base, action: 'none', reason: 'AWAITING_PAYMENT' };

  // Never null: staff lists flag an unconfirmed payment by its paidAmount.
  const paidAmount = session.amount ?? 0;
  const settledAt = new Date();

  const paymentRaw = {
    ...session,
    amountMismatch: outcome.kind === 'paid-mismatch',
    settledAt: settledAt.toISOString(),
  };

  const audit = (action: string, changes: Record<string, unknown>) =>
    createAuditLog({
      actorId: 'yagout',
      actorType: 'System',
      action,
      targetId: appointment.id,
      targetType: 'Appointment',
      changes: {
        orderNo,
        hospitalId: appointment.hospitalId,
        previousStatus: appointment.status,
        sessionId: session.sessionId,
        gatewayStatus: session.status,
        gatewayAmount: session.amount,
        gatewayCurrency: session.currency,
        gatewayPaymentMethod: session.paymentMethod,
        expectedAmount,
        ...changes,
      },
    });

  // ---- Failure or expiry ----------------------------------------------------
  if (outcome.kind === 'failed' || outcome.kind === 'expired') {
    const status = outcome.kind === 'failed' ? 'payment-failed' : 'payment-expired';
    const updated = await prisma.appointment.updateMany({
      where: {
        id: appointment.id,
        status: { in: outcome.kind === 'failed' ? ['pending-payment', 'payment-expired'] : ['pending-payment'] },
      },
      data: { status, paymentRaw, paymentExpiresAt: settledAt },
    });
    if (updated.count === 0) return { ...base, action: 'none', reason: 'ALREADY_RECORDED' };
    await audit(outcome.kind === 'failed' ? 'YAGOUT_PAYMENT_FAILED' : 'YAGOUT_PAYMENT_EXPIRED', { status });
    revalidateAppointmentViews();
    return { ...base, action: 'settled', status };
  }

  // ---- Success --------------------------------------------------------------
  if (PAID_STATUSES.includes(appointment.status)) {
    return { ...base, action: 'none', reason: 'ALREADY_SETTLED' };
  }

  if (outcome.kind === 'paid-mismatch') {
    // The gateway says money moved, but not the amount (or currency) we raised. Do not
    // confirm; record what was paid so staff can refund or reconcile. The
    // admin list flags any unconfirmed appointment with a paidAmount.
    console.error('[YAGOUT] AMOUNT MISMATCH — payment taken but not confirmed', {
      orderNo,
      appointmentId: appointment.id,
      expectedAmount,
      gatewayAmount: session.amount,
    });
    const updated = await prisma.appointment.updateMany({
      where: { id: appointment.id, status: { in: ['pending-payment', 'payment-expired', 'payment-failed'] } },
      data: { status: 'payment-failed', paymentRef: session.sessionId, paidAmount, paidAt: settledAt, paymentRaw, paymentExpiresAt: settledAt },
    });
    if (updated.count === 0) return { ...base, action: 'none', reason: 'ALREADY_SETTLED' };
    await audit('YAGOUT_AMOUNT_MISMATCH', { status: 'payment-failed', reason: outcome.reason });
    revalidateAppointmentViews();
    return { ...base, action: 'settled', status: 'payment-failed', reason: outcome.reason };
  }

  const paidData = { paymentRef: session.sessionId, paidAmount, paidAt: settledAt, paymentRaw };

  const holdActive =
    appointment.status === 'pending-payment' &&
    (!appointment.paymentExpiresAt || appointment.paymentExpiresAt > settledAt);

  if (holdActive) {
    const updated = await prisma.appointment.updateMany({
      where: { id: appointment.id, status: 'pending-payment' },
      data: { status: 'confirmed', ...paidData },
    });
    if (updated.count > 0) {
      await audit('YAGOUT_PAYMENT_CONFIRMED', { status: 'confirmed' });
      console.log('[YAGOUT] Appointment confirmed', { orderNo, appointmentId: appointment.id, sessionId: session.sessionId });
      revalidateAppointmentViews();
      return { ...base, action: 'settled', status: 'confirmed' };
    }
    // Lost a race (another post, or expiry ran in between): re-read and fall
    // through to the late-success rules with the current status.
    const current = await prisma.appointment.findUnique({ where: { id: appointment.id }, select: { status: true } });
    if (!current || PAID_STATUSES.includes(current.status)) {
      return { ...base, action: 'none', reason: 'ALREADY_SETTLED' };
    }
    appointment.status = current.status;
  }

  // The hold lapsed (or a failure was recorded first) but the money has moved.
  // Confirm if the slot is still free; otherwise the patient has paid for a
  // slot someone else now holds, which needs a refund or a rebooking.
  const others = await countOtherSlotHolders(appointment);
  const finalStatus = others === 0 ? 'confirmed' : 'paid-slot-conflict';
  const updated = await prisma.appointment.updateMany({
    where: { id: appointment.id, status: { in: ['pending-payment', 'payment-expired', 'payment-failed'] } },
    data: { status: finalStatus, ...paidData },
  });
  if (updated.count === 0) {
    const current = await prisma.appointment.findUnique({ where: { id: appointment.id }, select: { status: true } });
    if (current && PAID_STATUSES.includes(current.status)) {
      return { ...base, action: 'none', reason: 'ALREADY_SETTLED' };
    }
    // e.g. staff cancelled the booking while the patient was paying. The money
    // still moved, so make it impossible to miss.
    console.error('[YAGOUT] Successful payment NOT applied: appointment no longer payable', {
      orderNo,
      appointmentId: appointment.id,
      status: appointment.status,
      sessionId: session.sessionId,
    });
    await audit('YAGOUT_SUCCESS_NOT_APPLIED', { reason: 'APPOINTMENT_NOT_PAYABLE' });
    return { ...base, action: 'none', reason: 'ALREADY_SETTLED' };
  }

  if (finalStatus === 'paid-slot-conflict') {
    console.error('[YAGOUT] PAID SLOT CONFLICT — payment received after hold lapsed and slot was taken; refund or rebook', {
      orderNo,
      appointmentId: appointment.id,
      hospitalId: appointment.hospitalId,
      sessionId: session.sessionId,
      amount: session.amount,
    });
    await audit('YAGOUT_PAID_SLOT_CONFLICT', { status: finalStatus });
  } else {
    await audit('YAGOUT_PAYMENT_CONFIRMED', { status: finalStatus, late: true });
    console.log('[YAGOUT] Late payment confirmed', { orderNo, appointmentId: appointment.id, sessionId: session.sessionId });
  }

  revalidateAppointmentViews();
  return { ...base, action: 'settled', status: finalStatus };
}
