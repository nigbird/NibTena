import type { YagoutCredentials, YagoutObserver } from '@/lib/yagout-api';

/**
 * Copies YagoutPay traffic to the bank's central log (Yagout_log), where
 * support, finance and auditors trace payments across systems.
 *
 * A record only, never a source of truth: nothing here is awaited, throws, or
 * can otherwise affect a payment. Off unless YAGOUT_LOG_BASE_URL and
 * YAGOUT_LOG_API_KEY are set.
 *
 * Shared in design with payget. Free of database imports so
 * scripts/yagout-selftest.mjs can run it directly.
 */

const LOG_TIMEOUT_MS = 2_500;
const MAX_MASK_DEPTH = 8;

const SECRET_FIELD = /secret|token|authorization|password|api_?key|^(pin|cvv|cvc|otp|card_?number|pan)$/i;
const SECRET_VALUE = /\b(?:yp_sk_|ypat_|whsec_)[\w-]+/g;

/** What a query must select for its appointment to be logged. */
export const yagoutLogSelect = {
  id: true,
  orderNo: true,
  hospitalId: true,
  paymentRequest: true,
  hospital: { select: { name: true } },
  patient: { select: { phone: true } },
} as const;

/** An appointment read with yagoutLogSelect. */
export type LoggedAppointment = {
  id: string;
  orderNo: string | null;
  hospitalId: number;
  /** Holds the amount raised, once the checkout session exists. */
  paymentRequest: unknown;
  hospital: { name: string };
  patient: { phone: string };
};

type LogEvent = {
  eventType: 'YAGOUT_AUTH' | 'YAGOUT_CHECKOUT' | 'YAGOUT_BY_REQUEST' | 'YAGOUT_WEBHOOK';
  endpoint: string;
  httpMethod: 'GET' | 'POST';
  httpStatus?: number;
  status?: string;
  resCode?: string;
  resMessage?: string;
  rawRequest?: unknown;
  rawResponse?: unknown;
};

function maskSecret(value: string): string {
  return value.length <= 16 ? '****' : `${value.slice(0, 8)}...${value.slice(-4)}`;
}

/** A copy safe to log: secrets are masked by field name and by their known prefixes. */
export function maskYagoutSecrets(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.replace(SECRET_VALUE, maskSecret);
  if (!value || typeof value !== 'object') return value;
  if (depth >= MAX_MASK_DEPTH) return '[truncated]';
  if (Array.isArray(value)) return value.map((item) => maskYagoutSecrets(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SECRET_FIELD.test(key) && item !== null && typeof item !== 'object' && !/^(token_type|.*expires.*)$/i.test(key)
        ? maskSecret(String(item))
        : maskYagoutSecrets(item, depth + 1),
    ]),
  );
}

function referenceIn(rawResponse: unknown): string | undefined {
  const data = (rawResponse as { data?: Record<string, unknown> } | null | undefined)?.data;
  const found = [data?.gatewayTransactionId, data?.gatewayOrderId, data?.orderNumber, data?.sessionId].find(
    (value) => typeof value === 'string' && value,
  );
  return found as string | undefined;
}

function send(appointment: LoggedAppointment, publishableKey: string, event: LogEvent): void {
  const url = process.env.YAGOUT_LOG_BASE_URL?.trim();
  const apiKey = process.env.YAGOUT_LOG_API_KEY?.trim();
  if (!url || !apiKey || !appointment.orderNo) return;

  try {
    const body = JSON.stringify({
      sourceSystem: process.env.SYSTEM_NAME?.trim() || 'nib-appointment',
      sourceSystemRef: appointment.orderNo,
      eventType: event.eventType,
      endpoint: event.endpoint,
      httpMethod: event.httpMethod,
      httpStatus: event.httpStatus,
      timestamp: new Date().toISOString(),
      gateway: {
        type: 'YAGOUTPAY',
        merchantId: publishableKey,
        orderNo: appointment.orderNo,
        amount: (appointment.paymentRequest as { amount?: unknown } | null)?.amount,
        currency: 'ETB',
        status: event.status,
        ref: referenceIn(event.rawResponse),
        resCode: event.resCode,
        resMessage: maskYagoutSecrets(event.resMessage),
        rawRequest: maskYagoutSecrets(event.rawRequest),
        rawResponse: maskYagoutSecrets(event.rawResponse),
      },
      // Enough to find the payment. The log is read outside the hospital, so the
      // patient's name, doctor, specialty and symptoms must never be added here.
      sourceContext: {
        appointmentId: appointment.id,
        hospitalId: appointment.hospitalId,
        hospitalName: appointment.hospital.name,
        customerPhone: appointment.patient.phone,
      },
    });

    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(LOG_TIMEOUT_MS),
    })
      .then(async (response) => {
        if (!response.ok) console.warn(`[YAGOUT] Central log answered HTTP ${response.status}; ignored`);
        await response.body?.cancel();
      })
      .catch((error) => console.warn('[YAGOUT] Central log unreachable; ignored:', error?.name));
  } catch (error) {
    console.warn('[YAGOUT] Central log entry skipped:', error instanceof Error ? error.name : 'unknown error');
  }
}

const EVENT_TYPE = {
  auth: 'YAGOUT_AUTH',
  checkout: 'YAGOUT_CHECKOUT',
  lookup: 'YAGOUT_BY_REQUEST',
} as const;

/** Logs every YagoutPay API call made on behalf of one appointment's payment. */
export function yagoutCallLogger(appointment: LoggedAppointment, credentials: YagoutCredentials): YagoutObserver {
  return (call) => {
    const reported = (call.response as { data?: { status?: unknown } } | null | undefined)?.data?.status;
    const status = !call.error && typeof reported === 'string' ? reported.trim().toLowerCase() : undefined;
    send(appointment, credentials.publishableKey, {
      eventType: EVENT_TYPE[call.step],
      endpoint: call.endpoint,
      httpMethod: call.method,
      httpStatus: call.httpStatus || undefined,
      status,
      resCode: call.httpStatus ? String(call.httpStatus) : call.error?.code,
      resMessage: call.error?.message ?? status ?? (call.step === 'auth' ? 'Token acquired' : 'ok'),
      rawRequest: call.request,
      rawResponse: call.response,
    });
  };
}

/** Logs a webhook whose signature has been verified. Its status is left to the lookup that follows. */
export function logYagoutWebhook(
  appointment: LoggedAppointment,
  credentials: YagoutCredentials,
  event: { type?: unknown },
): void {
  send(appointment, credentials.publishableKey, {
    eventType: 'YAGOUT_WEBHOOK',
    endpoint: `/api/payments/yagout/webhook/${appointment.hospitalId}`,
    httpMethod: 'POST',
    resMessage: String(event.type ?? ''),
    rawRequest: event,
  });
}
