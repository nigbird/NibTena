import { prisma } from '@/lib/prisma';
import { decryptHospitalSecret } from '@/lib/hospital-secret';
import type { YagoutCredentials } from '@/lib/yagout-api';

/**
 * Resolves which YagoutPay account a payment belongs to.
 *
 * Every hospital is its own Yagout merchant, so there is deliberately no
 * platform-wide fallback here: a hospital without its own keys cannot take web
 * payments at all, rather than having its patients' money settle to somebody
 * else's account.
 */

export type YagoutConfig = YagoutCredentials & {
  /** Null until the webhook is registered; deliveries are refused without it. */
  webhookSecret: string | null;
};

export class YagoutConfigError extends Error {
  readonly code = 'YAGOUT_NOT_CONFIGURED';
  constructor(detail: string) {
    super(`YAGOUT_NOT_CONFIGURED: ${detail}`);
    this.name = 'YagoutConfigError';
  }
}

export async function resolveYagoutConfigForHospital(hospitalId: number): Promise<YagoutConfig> {
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { yagoutPublishableKey: true, yagoutSecretKey: true, yagoutWebhookSecret: true },
  });

  if (!hospital?.yagoutPublishableKey || !hospital.yagoutSecretKey) {
    throw new YagoutConfigError(`hospital ${hospitalId} has no YagoutPay keys configured`);
  }

  return {
    publishableKey: hospital.yagoutPublishableKey,
    secretKey: decryptHospitalSecret(hospital.yagoutSecretKey),
    webhookSecret: hospital.yagoutWebhookSecret ? decryptHospitalSecret(hospital.yagoutWebhookSecret) : null,
  };
}

/** Whether a hospital can take web payments, without decrypting anything. */
export async function isYagoutConfiguredForHospital(hospitalId: number): Promise<boolean> {
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { yagoutPublishableKey: true, yagoutSecretKey: true },
  });
  return !!hospital?.yagoutPublishableKey && !!hospital.yagoutSecretKey;
}

/** This app's public origin, or null when unset. */
export function appBaseUrl(): string | null {
  return process.env.NEXT_PUBLIC_BASE_URL?.trim().replace(/\/$/, '') || null;
}

/** Where YagoutPay sends the patient back. The outcome in the path is only a hint. */
export function yagoutReturnUrls(baseUrl: string, orderNo: string) {
  const url = (outcome: string) =>
    `${baseUrl}/api/payments/yagout/return/${outcome}/${encodeURIComponent(orderNo)}`;
  return { successUrl: url('success'), failUrl: url('fail'), cancelUrl: url('cancel') };
}

/** The URL a hospital registers under Payment gateway > Webhooks in its YagoutPay portal. */
export function yagoutWebhookUrl(baseUrl: string, hospitalId: number): string {
  return `${baseUrl}/api/payments/yagout/webhook/${hospitalId}`;
}
