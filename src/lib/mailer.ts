import 'server-only';

import nodemailer from 'nodemailer';
import type { EmailSettings } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { decryptEmailPassword, encryptEmailPassword, isEncryptedEmailPassword } from '@/lib/email-secret';
import { resolveMailHost } from '@/lib/mail-host';
import { maskEmail, maskEmailsIn } from '@/lib/mask';

// Sends the app's emails. Deliberately not a 'use server' module: everything
// exported from one of those can be called from a browser, without signing in.

type MailConfig = Pick<EmailSettings, 'id' | 'name' | 'smtpHost' | 'smtpPort' | 'smtpUser' | 'smtpPass' | 'smtpEncryption'>;

/** Opens a connection to a mail server. `smtpPass` is the plain password here. */
export async function createMailTransport(
  config: Pick<MailConfig, 'smtpHost' | 'smtpPort' | 'smtpUser' | 'smtpPass' | 'smtpEncryption'>,
  { chosenByHospital }: { chosenByHospital: boolean },
) {
  const isSsl = config.smtpPort === 465 || config.smtpEncryption === 'ssl';
  const isStartTls = !isSsl && (config.smtpEncryption === 'tls' || config.smtpPort === 587);
  const tlsRejectUnauthorized = process.env.NODE_ENV === 'production' && process.env.EMAIL_ALLOW_INSECURE !== 'true';
  const resolvedHost = await resolveMailHost(config.smtpHost, config.smtpPort, { chosenByHospital });

  return nodemailer.createTransport({
    host: resolvedHost.host,
    port: config.smtpPort,
    secure: isSsl, // true for port 465 (SSL)
    requireTLS: isStartTls, // enforce STARTTLS when using TLS/port 587
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
    tls: {
      rejectUnauthorized: tlsRejectUnauthorized,
      servername: resolvedHost.servername,
    },
  });
}

/** The plain password of a saved configuration. Encrypts it in the database if it was saved before encryption was added. */
export async function readSavedPassword(config: Pick<MailConfig, 'id' | 'smtpPass'>): Promise<string> {
  const password = decryptEmailPassword(config.smtpPass);
  if (password && !isEncryptedEmailPassword(config.smtpPass)) {
    try {
      // Only if it is still the value we read, so a password saved meanwhile is kept.
      await prisma.emailSettings.updateMany({
        where: { id: config.id, smtpPass: config.smtpPass },
        data: { smtpPass: encryptEmailPassword(password) },
      });
    } catch (error) {
      console.error('[mailer] could not encrypt a saved email password:', (error as Error).message);
    }
  }
  return password;
}

async function getEmailTransporter(hospitalId?: number) {
  let config: EmailSettings | null = null;
  let chosenByHospital = false;

  // If hospitalId is provided, try to find its specific configuration
  if (hospitalId) {
    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { useGlobalEmail: true, customEmail: true },
    });
    if (hospital?.useGlobalEmail) {
      config = hospital.useGlobalEmail;
    } else if (hospital?.customEmail) {
      config = hospital.customEmail;
      chosenByHospital = true;
    }
  }

  // If no hospital-specific config is found (or no hospitalId was given),
  // fall back to the first available global setting.
  if (!config) {
    config = await prisma.emailSettings.findFirst({ where: { isGlobal: true } });
  }

  if (config) {
    if (!config.configured) {
      throw new Error(`Email is not configured ${hospitalId ? `for hospital ID ${hospitalId}` : 'globally'}.`);
    }
    const smtpPass = await readSavedPassword(config);
    return {
      transporter: await createMailTransport({ ...config, smtpPass }, { chosenByHospital }),
      from: { name: config.name ?? '', address: config.smtpUser },
    };
  }

  // Env-var fallback: use if SMTP_HOST + SMTP_EMAIL_USER are set in .env
  if (process.env.SMTP_HOST && process.env.SMTP_EMAIL_USER) {
    const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
    return {
      transporter: await createMailTransport({
        smtpHost: process.env.SMTP_HOST,
        smtpPort,
        smtpUser: process.env.SMTP_EMAIL_USER,
        smtpPass: process.env.SMTP_EMAIL_PASS || '',
        // Encryption must match the port's actual protocol (465 = implicit
        // TLS/SSL, everything else = STARTTLS), not the SMTP_SECURE flag —
        // a mismatch here (e.g. port 587 with SMTP_SECURE=true) makes
        // nodemailer attempt a TLS handshake on a plaintext port, which
        // fails with "wrong version number".
        smtpEncryption: smtpPort === 465 ? 'ssl' : 'tls',
      }, { chosenByHospital: false }),
      from: { name: process.env.COMPANY_NAME || 'NibAppointment', address: process.env.SMTP_EMAIL_USER },
    };
  }

  throw new Error(`Email is not configured ${hospitalId ? `for hospital ID ${hospitalId}` : 'globally'}.`);
}

type SendResult = { success: true; messageId: string } | { success: false; error: string };

async function send(
  kind: string,
  message: { to: string; subject: string; html: string },
  hospitalId?: number,
): Promise<SendResult> {
  try {
    const { transporter, from } = await getEmailTransporter(hospitalId);
    const info = await transporter.sendMail({ from, ...message });
    console.log(`[mailer] ${kind} email sent to ${maskEmail(message.to)}: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    const reason = maskEmailsIn((error as Error).message);
    console.error(`[mailer] ${kind} email to ${maskEmail(message.to)} failed: ${reason}`);
    return { success: false, error: reason };
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

export async function sendWelcomeEmail(
    entityType: 'hospital' | 'doctor' | 'staff',
    details: { name: string; email: string; role?: string },
    hospitalId?: number
) {
    const subject = `Welcome to Nib Appointment - Your Account is Ready`;
    const loginUrl = entityType === 'doctor'
        ? `${process.env.NEXT_PUBLIC_BASE_URL}/doctor-portal/login`
        : `${process.env.NEXT_PUBLIC_BASE_URL}/hospital-admin/login`;

    const html = `
        <div style="font-family: sans-serif; padding: 20px; color: #333;">
            <h2>Welcome to NibAppointment, ${escapeHtml(details.name)}!</h2>
            <p>Your ${entityType === 'hospital' ? '' : `${escapeHtml(details.role || '')} `}account has been created.</p>
            <p>You have been assigned a temporary password by your administrator. You will be required to change it upon your first login.</p>
             <p style="margin: 20px 0;">
                <a href="${loginUrl}" style="background-color: #F7D488; color: #2E2E2E; padding: 12px 20px; text-decoration: none; border-radius: 8px; font-weight: bold;">
                    Login to Your Account
                </a>
            </p>
            <p>Thank you!</p>
        </div>
    `;

    return send('Welcome', { to: details.email, subject, html }, hospitalId);
}

export async function sendSetPasswordEmail(email: string, token: string, hospitalId?: number) {
    const subject = `Set Your Password for NibAppointment`;
    const setPasswordUrl = `${process.env.NEXT_PUBLIC_BASE_URL}/reset-password?token=${token}`;

    const html = `
        <div style="font-family: sans-serif; padding: 20px; color: #333;">
            <h2>Activate Your NibAppointment Account</h2>
            <p>An account has been created for you. To get started, you need to set your password by clicking the link below.</p>
            <p>This link is valid for 1 hour.</p>
            <p style="margin: 20px 0;">
                <a href="${setPasswordUrl}" style="background-color: #F7D488; color: #2E2E2E; padding: 12px 20px; text-decoration: none; border-radius: 8px; font-weight: bold;">
                    Set Your Password
                </a>
            </p>
            <p>If you did not expect this, you can safely ignore this email.</p>
            <p>Thank you!</p>
        </div>
    `;

    return send('Set password', { to: email, subject, html }, hospitalId);
}

export async function sendPasswordResetEmail(email: string, token: string, hospitalId?: number) {
    const subject = `Reset Your NibAppointment Password`;
    const resetUrl = `${process.env.NEXT_PUBLIC_BASE_URL}/reset-password?token=${token}`;

    const html = `
        <div style="font-family: sans-serif; padding: 20px; color: #333;">
            <h2>Password Reset Request</h2>
            <p>You are receiving this email because a password reset was requested for your account.</p>
            <p>To reset your password, please click the link below. This link is valid for 15 minutes.</p>
            <p style="margin: 20px 0;">
                <a href="${resetUrl}" style="background-color: #F7D488; color: #2E2E2E; padding: 12px 20px; text-decoration: none; border-radius: 8px; font-weight: bold;">
                    Reset Your Password
                </a>
            </p>
            <p>If you did not request a password reset, you can safely ignore this email.</p>
            <p>Thank you!</p>
        </div>
    `;

    return send('Password reset', { to: email, subject, html }, hospitalId);
}
