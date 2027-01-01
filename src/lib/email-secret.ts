import { deriveKey } from '@/lib/derived-key';
import {
  decryptHospitalSecret,
  encryptHospitalSecret,
  isEncryptedHospitalSecret,
  openSecret,
  sealSecret,
} from '@/lib/hospital-secret';

/**
 * At-rest encryption for saved SMTP passwords. Uses HOSPITAL_SECRET_KEY when it
 * is set, and otherwise a key derived from AUTH_SECRET. The prefix records
 * which one, so adding HOSPITAL_SECRET_KEY later keeps older values readable.
 */
const DERIVED_PREFIX = 'enc:auth1';

export function isEncryptedEmailPassword(value: string): boolean {
  return isEncryptedHospitalSecret(value) || value.startsWith(`${DERIVED_PREFIX}:`);
}

export function encryptEmailPassword(password: string): string {
  return process.env.HOSPITAL_SECRET_KEY
    ? encryptHospitalSecret(password)
    : sealSecret(password, deriveKey('email-password'), DERIVED_PREFIX);
}

/** Passwords saved before encryption was added have no prefix and are returned as they are. */
export function decryptEmailPassword(stored: string): string {
  if (isEncryptedHospitalSecret(stored)) return decryptHospitalSecret(stored);
  if (stored.startsWith(`${DERIVED_PREFIX}:`)) return openSecret(stored, deriveKey('email-password'), DERIVED_PREFIX);
  return stored;
}
