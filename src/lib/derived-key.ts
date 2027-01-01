import crypto from 'crypto';

/**
 * A 32-byte key for one purpose, derived from AUTH_SECRET. Used where a
 * dedicated key is optional, so a missing setting never falls back to a value
 * that is written in the source code.
 */
export function deriveKey(purpose: string): Buffer {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not configured');
  return Buffer.from(crypto.hkdfSync('sha256', secret, 'nib-appointment', purpose, 32));
}
