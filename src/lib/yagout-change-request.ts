import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { decryptHospitalSecret } from '@/lib/hospital-secret';
import { checkYagoutCredentials } from '@/lib/yagout-credentials';

/**
 * A maker's proposed YagoutPay keys, waiting in HospitalRequest for a checker.
 *
 * The secrets in proposedChanges are already encrypted, are never sent to a
 * browser, and are removed from the request once it has been reviewed.
 */

export const YAGOUT_REQUEST = 'yagout';

export type YagoutProposedChanges = {
  yagoutPublishableKey: string;
  /** Encrypted. Absent when the saved one is kept. */
  yagoutSecretKey?: string;
  yagoutWebhookSecret?: string;
};

/** What a checker may see: which secrets change, never their values. */
export function describeYagoutChanges(changes: YagoutProposedChanges) {
  return {
    yagoutPublishableKey: changes.yagoutPublishableKey,
    ...(changes.yagoutSecretKey ? { yagoutSecretKey: 'New key provided (hidden)' } : {}),
    ...(changes.yagoutWebhookSecret ? { yagoutWebhookSecret: 'New secret provided (hidden)' } : {}),
  };
}

type Review = { requestId: number; hospitalId: number; checkerId: number; comments: string | null };

/**
 * Closes the request and, if approved, applies it, as one transaction: a
 * request must never read as approved while the hospital keeps its old keys.
 */
export async function reviewYagoutRequest(
  review: Review,
  changes: YagoutProposedChanges,
  decision: 'approved' | 'rejected',
): Promise<{ success: boolean; message: string }> {
  if (decision === 'approved') {
    const hospital = await prisma.hospital.findUnique({
      where: { id: review.hospitalId },
      select: { yagoutSecretKey: true },
    });
    const secret = changes.yagoutSecretKey ?? hospital?.yagoutSecretKey;
    if (!secret) return { success: false, message: 'This request has no secret key. Reject it and submit a new one.' };
    // The keys may have been revoked since the maker submitted them.
    const check = await checkYagoutCredentials({
      publishableKey: changes.yagoutPublishableKey,
      secretKey: decryptHospitalSecret(secret),
    });
    if (check.status === 'fail') return { success: false, message: `Not approved. ${check.detail}` };
  }

  try {
    const reviewed = await prisma.$transaction(async (tx) => {
      const closed = await tx.hospitalRequest.updateMany({
        where: { id: review.requestId, status: 'pending' },
        data: {
          status: decision,
          checkerId: review.checkerId,
          reviewedAt: new Date(),
          comments: review.comments,
          proposedChanges: describeYagoutChanges(changes),
        },
      });
      if (closed.count === 0) return false;
      if (decision === 'approved') {
        await tx.hospital.update({
          where: { id: review.hospitalId },
          data: { ...changes, yagoutUpdatedAt: new Date() },
        });
      }
      return true;
    });
    if (!reviewed) return { success: false, message: 'Request has already been reviewed.' };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { success: false, message: 'These YagoutPay keys are already used by another hospital.' };
    }
    throw error;
  }
  return { success: true, message: `YagoutPay setup ${decision}.` };
}
