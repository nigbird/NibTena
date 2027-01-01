import crypto from 'crypto';
import { prisma } from './prisma';

export function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Store a hashed reset token for single-use verification
 */
export async function createResetTokenRecord(token: string, userId: number, userType: string, expiresInSeconds: number) {
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
  return await prisma.passwordResetToken.create({
    data: {
      userId,
      userType,
      tokenHash,
      expiresAt,
    },
  });
}

/**
 * Uses up a token: true only for the one request that finds it unused and not
 * expired, even when the same link is submitted twice at the same time.
 */
export async function verifyAndConsumeResetToken(token: string, userId: number, userType: string) {
  const now = new Date();
  const consumed = await prisma.passwordResetToken.updateMany({
    where: { userId, userType, tokenHash: hashToken(token), used: false, expiresAt: { gt: now } },
    data: { used: true, usedAt: now },
  });
  return consumed.count === 1;
}

export async function invalidateAllResetTokensFor(userId: number, userType: string) {
  await prisma.passwordResetToken.updateMany({ where: { userId, userType, used: false }, data: { used: true, usedAt: new Date() } });
}

export default { hashToken, createResetTokenRecord, verifyAndConsumeResetToken, invalidateAllResetTokensFor };
