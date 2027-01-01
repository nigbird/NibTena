import crypto from 'crypto';
import { addMinutes } from 'date-fns';
import { prisma } from '@/lib/prisma';
import { getSmsProvider } from '@/lib/sms';
import { getClientIp } from '@/lib/client-ip';
import { deriveKey } from '@/lib/derived-key';
import { maskPhone } from '@/lib/mask';
import { clearAttempts, consumeLockoutAttempt, consumeWindowedLimit } from '@/lib/rate-limit';

const OTP_LENGTH = 6;
const DEFAULT_EXPIRY_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
// Wrong codes are remembered this long, so after a lock each further wrong code locks again.
const FAILURE_MEMORY_MINUTES = 24 * 60;

// Windowed limits on sending and verifying, independent of the per-phone
// failed-attempt lock below. Sending costs money and spams a real person, so
// it is limited per phone and per IP; verifying is limited per IP so one
// client cannot spread guesses across many phones.
const SEND_WINDOW_MINUTES = 15;
const SEND_MAX_PER_PHONE = 3;
const SEND_MAX_PER_IP = 10;
const VERIFY_WINDOW_MINUTES = 15;
const VERIFY_MAX_PER_IP = 30;

function getHmacKey() {
  return process.env.OTP_HMAC_KEY || process.env.OTP_SECRET || deriveKey('otp');
}

export function generateNumericOtp(length = OTP_LENGTH) {
  const min = 10 ** (length - 1);
  const max = 10 ** length;
  // crypto.randomInt is cryptographically secure
  return String(crypto.randomInt(min, max));
}

export function hashOtp(otp: string) {
  const h = crypto.createHmac('sha256', getHmacKey());
  h.update(otp);
  return h.digest('hex');
}

/**
 * TEMPORARY: OTP_MOCK=true skips SMS and makes every phone's code
 * OTP_MOCK_CODE (default 123456). Anyone can then verify as any phone number,
 * so this must be turned off before real patients use the site.
 */
function mockOtpCode(): string | null {
  if (process.env.OTP_MOCK !== 'true') return null;
  const code = process.env.OTP_MOCK_CODE?.trim() || '123456';
  return /^\d{6}$/.test(code) ? code : '123456';
}

export async function createAndStoreOtp(phone: string, expiryMinutes = DEFAULT_EXPIRY_MINUTES) {
  const otp = mockOtpCode() ?? generateNumericOtp();
  const hashed = hashOtp(otp);
  const expiresAt = addMinutes(new Date(), expiryMinutes);

  await prisma.otp.upsert({
    where: { phone },
    update: { code: hashed, expiresAt },
    create: { phone, code: hashed, expiresAt },
  });

  return otp;
}

export async function verifyAndConsumeOtp(phone: string, providedOtp: string) {
  const key = `otp:${phone}`;
  const now = new Date();

  const otpRecord = await prisma.otp.findUnique({ where: { phone } });
  if (!otpRecord) {
    return { success: false, message: 'Invalid or expired OTP.' };
  }

  if (otpRecord.expiresAt <= now) {
    await prisma.otp.deleteMany({ where: { id: otpRecord.id, expiresAt: { lte: now } } });
    return { success: false, message: 'Invalid or expired OTP.' };
  }

  // Counted before the code is compared, so guesses sent at the same time
  // cannot all be checked before the first failure is recorded.
  const attempt = await consumeLockoutAttempt(key, 'phone', {
    max: MAX_ATTEMPTS,
    windowMinutes: FAILURE_MEMORY_MINUTES,
    lockMinutes: LOCK_MINUTES,
  });
  if (!attempt.allowed) {
    return { success: false, message: 'Too many failed attempts. Try again later.' };
  }

  const providedHash = hashOtp(String(providedOtp));
  const storedHash = otpRecord.code;

  const providedBuf = Buffer.from(providedHash, 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  let matched = false;
  try {
    if (providedBuf.length === storedBuf.length) {
      matched = crypto.timingSafeEqual(providedBuf, storedBuf);
    }
  } catch (err) {
    matched = false;
  }

  if (!matched) {
    return { success: false, message: 'Invalid or expired OTP.' };
  }

  // Success: consume the OTP and clear the rate limit. Only one request can
  // delete the row, so a code sent twice at the same time works once.
  const consumed = await prisma.otp.deleteMany({ where: { id: otpRecord.id, code: storedHash } });
  if (consumed.count !== 1) {
    return { success: false, message: 'Invalid or expired OTP.' };
  }
  await clearAttempts(key);

  return { success: true };
}

export async function sendOtpSms(phone: string, code: string): Promise<void> {
  const minutes = DEFAULT_EXPIRY_MINUTES;
  await getSmsProvider().send(phone, `Your NibAppointment verification code is ${code}. It expires in ${minutes} minutes.`);
}

/**
 * Rate-limits, creates, stores and sends an OTP. The code never leaves this
 * function except through the SMS provider; callers only learn whether it was sent.
 */
export async function requestOtp(phone: string): Promise<{ success: boolean; message: string }> {
  const ip = await getClientIp();
  const phoneOk = await consumeWindowedLimit(`otp-send:phone:${phone}`, 'phone', SEND_MAX_PER_PHONE, SEND_WINDOW_MINUTES);
  const ipOk = await consumeWindowedLimit(`otp-send:ip:${ip}`, 'ip', SEND_MAX_PER_IP, SEND_WINDOW_MINUTES);
  if (!phoneOk || !ipOk) {
    return { success: false, message: 'Too many verification codes requested. Please try again later.' };
  }

  const code = await createAndStoreOtp(phone);
  if (mockOtpCode()) {
    console.warn(`[otp] OTP_MOCK is ON: no SMS sent to ${maskPhone(phone)}; the fixed mock code is accepted. Turn OTP_MOCK off before going live.`);
    return { success: true, message: 'An OTP has been sent.' };
  }
  try {
    await sendOtpSms(phone, code);
  } catch (error) {
    console.error('OTP SMS delivery failed:', (error as Error).message);
    return { success: false, message: 'Could not send the verification code. Please try again.' };
  }
  return { success: true, message: 'An OTP has been sent.' };
}

/** Per-IP limit on verification attempts, checked before verifyAndConsumeOtp. */
export async function allowOtpVerifyAttempt(): Promise<boolean> {
  const ip = await getClientIp();
  return consumeWindowedLimit(`otp-verify:ip:${ip}`, 'ip', VERIFY_MAX_PER_IP, VERIFY_WINDOW_MINUTES);
}
