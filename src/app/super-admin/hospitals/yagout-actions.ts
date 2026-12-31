'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/audit';
import { verifyCsrfToken } from '@/lib/csrf';
import { decryptHospitalSecret, encryptHospitalSecret } from '@/lib/hospital-secret';
import { getVerifiedUser, type VerifiedUser } from '@/lib/permissions';
import { yagoutModeOf, type YagoutCredentials } from '@/lib/yagout-api';
import { YAGOUT_REQUEST, describeYagoutChanges, type YagoutProposedChanges } from '@/lib/yagout-change-request';
import { appBaseUrl, resolveYagoutConfigForHospital, yagoutWebhookUrl, YagoutConfigError } from '@/lib/yagout-client';
import { checkYagoutCredentials, type YagoutCheck } from '@/lib/yagout-credentials';

/**
 * Each hospital's YagoutPay account, set up by the bank's admins: a maker
 * submits the keys here, and they take effect only when a different admin
 * approves them on the Approvals page (reviewHospitalRequest).
 *
 * The secret key and webhook secret are write-only: no action returns them.
 */

async function requireMaker(): Promise<VerifiedUser | null> {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') return null;
  return ['maker', 'both'].includes(user.superAdminRole || 'maker') ? user : null;
}

export type YagoutSettingsView = {
  publishableKey: string | null;
  hasSecretKey: boolean;
  hasWebhookSecret: boolean;
  /** To register in the hospital's YagoutPay portal. Null if the server has no base URL. */
  webhookUrl: string | null;
  updatedAt: string | null;
  /** Who submitted the change now waiting for approval, if any. */
  pendingFrom: string | null;
};

export async function getYagoutSettings(hospitalId: number): Promise<YagoutSettingsView | null> {
  if (!(await requireMaker())) return null;

  const [hospital, pending] = await Promise.all([
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { yagoutPublishableKey: true, yagoutSecretKey: true, yagoutWebhookSecret: true, yagoutUpdatedAt: true },
    }),
    prisma.hospitalRequest.findFirst({
      where: { hospitalId, actionType: YAGOUT_REQUEST, status: 'pending' },
      select: { maker: { select: { name: true } } },
    }),
  ]);
  if (!hospital) return null;

  const baseUrl = appBaseUrl();
  return {
    publishableKey: hospital.yagoutPublishableKey,
    hasSecretKey: !!hospital.yagoutSecretKey,
    hasWebhookSecret: !!hospital.yagoutWebhookSecret,
    webhookUrl: baseUrl ? yagoutWebhookUrl(baseUrl, hospitalId) : null,
    updatedAt: hospital.yagoutUpdatedAt?.toISOString() ?? null,
    pendingFrom: pending?.maker.name ?? null,
  };
}

const YagoutSettingsSchema = z.object({
  yagoutPublishableKey: z
    .string()
    .trim()
    .max(200)
    .regex(/^yp_pk_(live|test)_\S+$/, 'The publishable key starts with yp_pk_live_ or yp_pk_test_.'),
  // Blank keeps the saved value.
  yagoutSecretKey: z
    .string()
    .trim()
    .max(200)
    .regex(/^(yp_sk_(live|test)_\S+)?$/, 'The secret key starts with yp_sk_live_ or yp_sk_test_.'),
  yagoutWebhookSecret: z
    .string()
    .trim()
    .max(200)
    .regex(/^(whsec_\S+)?$/, 'The webhook secret starts with whsec_.'),
});

export type YagoutSettingsState = {
  errors?: { yagoutPublishableKey?: string[]; yagoutSecretKey?: string[]; yagoutWebhookSecret?: string[] };
  message?: string;
  success?: boolean;
};

/** Submits a hospital's YagoutPay keys for a checker's approval. */
export async function submitYagoutSettings(hospitalId: number, formData: FormData): Promise<YagoutSettingsState> {
  const user = await requireMaker();
  if (!user) return { success: false, message: 'Only makers can change YagoutPay settings.' };
  if (!(await verifyCsrfToken(formData.get('_csrf') as string | null))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const parsed = YagoutSettingsSchema.safeParse({
    yagoutPublishableKey: String(formData.get('yagoutPublishableKey') ?? ''),
    yagoutSecretKey: String(formData.get('yagoutSecretKey') ?? ''),
    yagoutWebhookSecret: String(formData.get('yagoutWebhookSecret') ?? ''),
  });
  if (!parsed.success) {
    return { success: false, errors: parsed.error.flatten().fieldErrors, message: 'Please correct the highlighted fields.' };
  }
  const { yagoutPublishableKey, yagoutSecretKey, yagoutWebhookSecret } = parsed.data;
  const secretError = (text: string): YagoutSettingsState => ({
    success: false,
    errors: { yagoutSecretKey: [text] },
    message: 'Please correct the highlighted fields.',
  });

  const [existing, pending, owner] = await Promise.all([
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { yagoutPublishableKey: true, yagoutSecretKey: true },
    }),
    prisma.hospitalRequest.findFirst({ where: { hospitalId, actionType: YAGOUT_REQUEST, status: 'pending' }, select: { id: true } }),
    prisma.hospital.findUnique({ where: { yagoutPublishableKey }, select: { id: true } }),
  ]);
  if (!existing) return { success: false, message: 'Hospital not found.' };
  if (pending) {
    return { success: false, message: 'A YagoutPay change is already waiting for approval for this hospital.' };
  }
  if (owner && owner.id !== hospitalId) {
    const message = 'These YagoutPay keys are already used by another hospital.';
    return { success: false, errors: { yagoutPublishableKey: [message] }, message };
  }
  if (!yagoutSecretKey && !existing.yagoutSecretKey) {
    return secretError('The secret key is required the first time.');
  }
  if (!yagoutSecretKey && !yagoutWebhookSecret && yagoutPublishableKey === existing.yagoutPublishableKey) {
    return { success: false, message: 'Nothing has changed.' };
  }

  let credentials: YagoutCredentials;
  let changes: YagoutProposedChanges;
  try {
    credentials = {
      publishableKey: yagoutPublishableKey,
      secretKey: yagoutSecretKey || decryptHospitalSecret(existing.yagoutSecretKey!),
    };
    changes = {
      yagoutPublishableKey,
      ...(yagoutSecretKey ? { yagoutSecretKey: encryptHospitalSecret(yagoutSecretKey) } : {}),
      ...(yagoutWebhookSecret ? { yagoutWebhookSecret: encryptHospitalSecret(yagoutWebhookSecret) } : {}),
    };
  } catch (error) {
    console.error('[submitYagoutSettings] secret encryption failed:', (error as Error).message);
    return { success: false, message: 'Cannot save payment keys: the server encryption key is missing or has changed.' };
  }

  if (!yagoutModeOf(credentials)) {
    return secretError('The two keys must both be live or both be test keys.');
  }
  // Keys YagoutPay rejects would otherwise only surface as a patient's failed payment.
  const check = await checkYagoutCredentials(credentials);
  if (check.status === 'fail') {
    return { success: false, message: `Not submitted. ${check.detail}` };
  }

  try {
    await prisma.hospitalRequest.create({
      data: { actionType: YAGOUT_REQUEST, hospitalId, proposedChanges: changes, makerId: user.id, status: 'pending' },
    });
  } catch (error) {
    console.error('[submitYagoutSettings] create failed:', (error as Error).message);
    return { success: false, message: 'Failed to submit the YagoutPay settings.' };
  }

  await createAuditLog({
    actorId: user.id,
    actorType: 'SuperAdmin',
    action: 'CREATE_HOSPITAL_YAGOUT_REQUEST',
    targetId: hospitalId,
    targetType: 'Hospital',
    changes: { ...describeYagoutChanges(changes), previousYagoutPublishableKey: existing.yagoutPublishableKey },
  });

  revalidatePath('/super-admin/hospitals');
  revalidatePath('/super-admin/hospital-approvals');
  return {
    success: true,
    message: `YagoutPay settings submitted for approval.${check.status === 'warn' ? ` ${check.detail}` : ''}`,
  };
}

/** Tests a hospital's approved settings against YagoutPay without raising a payment. */
export async function testYagoutConfiguration(hospitalId: number): Promise<YagoutCheck[]> {
  if (!(await requireMaker())) return [{ label: 'Access', status: 'fail', detail: 'Unauthorized.' }];

  let config;
  try {
    config = await resolveYagoutConfigForHospital(hospitalId);
  } catch (error) {
    const detail = error instanceof YagoutConfigError
      ? 'No approved keys yet.'
      : 'The saved keys could not be decrypted on this server (check HOSPITAL_SECRET_KEY).';
    return [{ label: 'Saved keys', status: 'fail', detail }];
  }

  const live = yagoutModeOf(config) === 'live';
  const baseUrl = appBaseUrl();
  return [
    {
      label: 'Environment',
      status: live ? 'pass' : 'warn',
      detail: live ? 'Live keys.' : 'Test keys: no money moves, but bookings are still confirmed. Do not use them for real patients.',
    },
    await checkYagoutCredentials(config),
    baseUrl?.startsWith('https://')
      ? { label: 'Return address', status: 'pass', detail: baseUrl }
      : { label: 'Return address', status: 'fail', detail: `YagoutPay needs https, but NEXT_PUBLIC_BASE_URL is ${baseUrl ?? 'not set'}.` },
  ];
}
