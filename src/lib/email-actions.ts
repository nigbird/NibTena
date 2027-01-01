
"use server";

import { prisma } from '@/lib/prisma';
import { requireHospitalPermission, getVerifiedUser } from '@/lib/permissions';
import { revalidatePath } from 'next/cache';
import type { EmailSettings } from '@prisma/client';
import { z } from 'zod';
import { createAuditLog } from '@/lib/audit';
import { ImapFlow } from 'imapflow';
import { encryptEmailPassword } from '@/lib/email-secret';
import { createMailTransport, readSavedPassword } from '@/lib/mailer';
import { resolveMailHost } from '@/lib/mail-host';

const EmailSettingsSchema = z.object({
  id: z.number().optional(),
  hospitalId: z.number().optional().nullable(),
  isGlobal: z.boolean().optional(),
  name: z.string().min(1, 'Configuration name is required.'),

  smtpHost: z.string().min(1, 'SMTP Host is required.'),
  smtpPort: z.coerce.number().min(1, 'SMTP Port is required.'),
  smtpUser: z.string().min(1, 'SMTP User is required.'),
  smtpPass: z.string().optional(),
  smtpEncryption: z.enum(['tls', 'ssl', 'none']),

  imapHost: z.string().optional().nullable(),
  imapPort: z.coerce.number().optional().nullable(),
  imapUser: z.string().optional().nullable(),
  imapPass: z.string().optional().nullable(),
  imapEncryption: z.enum(['tls', 'ssl']).optional().nullable(),

  configured: z.boolean().optional(),
});


export type EmailSettingsType = z.infer<typeof EmailSettingsSchema>;

export type SaveEmailSettingsResult = { success: boolean; message: string };

const PASSWORD_NEEDED_AGAIN = 'Please enter the password again: it is needed when the server, port, encryption or email address changes.';

// Saved passwords never leave the server; the forms show an empty field instead.
function withoutPasswords<T extends EmailSettings>(settings: T): T {
  return { ...settings, smtpPass: '', imapPass: null };
}

type MailAccount = { smtpHost: string; smtpPort: number; smtpUser: string; smtpEncryption: string };

// A saved password may only be used with the account it was saved for. Otherwise
// someone could point the settings at their own server and receive it.
function isSameMailAccount(a: MailAccount, b: MailAccount): boolean {
  return a.smtpHost.trim().toLowerCase() === b.smtpHost.trim().toLowerCase()
    && a.smtpPort === b.smtpPort
    && a.smtpUser === b.smtpUser
    && a.smtpEncryption === b.smtpEncryption;
}

// Only super admins and hospital users allowed to manage settings may test
// SMTP/IMAP connections; otherwise this is an open SSRF / port-scan endpoint.
async function emailSettingsManager(): Promise<'platform' | 'hospital' | null> {
  const user = await getVerifiedUser();
  if (!user) return null;
  if (user.role === 'superadmin') return user.superAdminRole === 'both' ? 'platform' : null;
  if (user.role === 'hospital' && typeof user.hospitalId === 'number') {
    return (await requireHospitalPermission('Settings:Update', user.hospitalId)) ? 'hospital' : null;
  }
  return null;
}

export async function getEmailSettings(hospitalId: number) {
  const allowed = await requireHospitalPermission('Settings:View', hospitalId);
  if (!allowed) throw new Error('Unauthorized');

  const [customSettings, globalSettings] = await Promise.all([
    prisma.emailSettings.findFirst({
      where: { hospitalId },
    }),
    prisma.emailSettings.findMany({
      where: { isGlobal: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return {
    customSettings: customSettings && withoutPasswords(customSettings),
    globalSettings: globalSettings.map(withoutPasswords),
  };
}

export async function updateEmailSettings(hospitalId: number, data: Partial<EmailSettingsType>): Promise<SaveEmailSettingsResult> {
  const allowed = await requireHospitalPermission('Settings:Update', hospitalId);
  if (!allowed) return { success: false, message: 'Unauthorized' };
    const validated = EmailSettingsSchema.safeParse(data);
    if (!validated.success) return { success: false, message: validated.error.issues.map(i => i.message).join(' ') };
    const parsed = validated.data;

    const settingsData: any = {
        name: parsed.name,
        smtpHost: parsed.smtpHost,
        smtpPort: parsed.smtpPort,
        smtpUser: parsed.smtpUser,
        smtpEncryption: parsed.smtpEncryption,
        configured: true,
        isGlobal: false,
        hospitalId,
    };

    const existingSettings = await prisma.emailSettings.findFirst({ where: { hospitalId } });

    if (parsed.smtpPass) {
        settingsData.smtpPass = encryptEmailPassword(parsed.smtpPass);
    } else if (!existingSettings) {
        return { success: false, message: 'Password is required for a new email configuration.' };
    } else if (!isSameMailAccount(existingSettings, parsed)) {
        return { success: false, message: PASSWORD_NEEDED_AGAIN };
    }

    let result: EmailSettings | null = null;
    if (existingSettings) {
        result = await prisma.emailSettings.update({
            where: { id: existingSettings.id },
            data: settingsData,
        });
    } else {
        result = await prisma.emailSettings.create({
            data: settingsData,
        });
    }

  try {
    const actor = await getVerifiedUser();
    await createAuditLog({
      actorId: actor?.id ?? 'system',
      actorType: actor?.role === 'superadmin' ? 'SuperAdmin' : 'User',
      action: existingSettings ? 'UPDATE_EMAIL_SETTINGS' : 'CREATE_EMAIL_SETTINGS',
      targetId: result.id,
      targetType: 'EmailSettings',
      changes: {
        name: result.name,
        isGlobal: result.isGlobal,
        hospitalId: result.hospitalId,
      },
    });
  } catch (err) {
    console.error('[audit] failed to log email settings change', err);
  }

  return { success: true, message: 'Your email configuration has been updated.' };
}

/**
 * Tries to sign in to a mail server. With a password in `settings` that account
 * is tested; without one, the saved configuration `settings.id` is, using the
 * password on the server.
 */
export async function testEmailConnection(settings: EmailSettingsType) {
  const failed = (error: string) => ({
    smtp: { success: false, error },
    imap: { success: false, error },
  });

  const manager = await emailSettingsManager();
  if (!manager) return failed('Unauthorized');

  const validated = EmailSettingsSchema.safeParse(settings);
  if (!validated.success) return failed(validated.error.issues.map(i => i.message).join(' '));
  const requested = validated.data;

  let password = requested.smtpPass;
  let chosenByHospital = manager === 'hospital';
  if (!password) {
    const saved = requested.id ? await prisma.emailSettings.findUnique({ where: { id: requested.id } }) : null;
    const allowed = saved?.isGlobal
      || (typeof saved?.hospitalId === 'number' && await requireHospitalPermission('Settings:Update', saved.hospitalId));
    if (!saved || !allowed) return failed('SMTP settings are incomplete.');
    if (!isSameMailAccount(saved, requested)) return failed(PASSWORD_NEEDED_AGAIN);
    if (saved.isGlobal) chosenByHospital = false;
    try {
      password = await readSavedPassword(saved);
    } catch (error) {
      console.error('[email-actions] could not read a saved email password:', (error as Error).message);
      return failed('The saved password could not be read. Please enter it again and save.');
    }
  }

  const results = {
    smtp: { success: false, error: 'Unknown error' },
    imap: { success: true, error: '' }, // stays like this when there is no IMAP server to test
  };

  try {
    const transporter = await createMailTransport({ ...requested, smtpPass: password }, { chosenByHospital });
    await transporter.verify();
    results.smtp = { success: true, error: '' };
  } catch (error: any) {
    results.smtp = { success: false, error: error.message };
  }

  // Only Gmail's IMAP server is known from the SMTP settings. The password must
  // not be tried anywhere else.
  if (requested.smtpHost.trim().toLowerCase() === 'smtp.gmail.com') {
    let client: ImapFlow | null = null;
    try {
      const resolvedHost = await resolveMailHost('imap.gmail.com', 993, { chosenByHospital: false });
      client = new ImapFlow({
        host: resolvedHost.host,
        servername: resolvedHost.servername,
        port: 993,
        secure: true,
        auth: { user: requested.smtpUser, pass: password },
        tls: { rejectUnauthorized: process.env.NODE_ENV === 'production' && process.env.EMAIL_ALLOW_INSECURE !== 'true' },
        logger: false,
      });

      // Simple test: connect and immediately logout to verify credentials and connectivity
      await client.connect();
      await client.logout();
      results.imap = { success: true, error: '' };
    } catch (error: any) {
      results.imap = { success: false, error: error.message };
      client?.close();
    }
  }

  return results;
}

// ---- Super Admin Actions ----

export async function getGlobalEmailSettings() {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
    return [];
  }
  const settings = await prisma.emailSettings.findMany({
    where: { isGlobal: true },
    orderBy: { name: 'asc' },
  });
  return settings.map(withoutPasswords);
}

export async function saveGlobalEmailSettings(data: Omit<EmailSettingsType, 'hospitalId'>): Promise<SaveEmailSettingsResult> {
    const user = await getVerifiedUser();
    if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
      return { success: false, message: 'Unauthorized' };
    }
    const validated = EmailSettingsSchema.safeParse(data);
    if (!validated.success) return { success: false, message: validated.error.issues.map(i => i.message).join(' ') };
    const validatedData = validated.data;

    const settingsData: any = {
        name: validatedData.name,
        smtpHost: validatedData.smtpHost,
        smtpPort: validatedData.smtpPort,
        smtpUser: validatedData.smtpUser,
        smtpEncryption: validatedData.smtpEncryption,
        configured: true,
        isGlobal: true,
        hospitalId: null,
    };

    let result: EmailSettings | null = null;
    if (validatedData.smtpPass) {
        settingsData.smtpPass = encryptEmailPassword(validatedData.smtpPass);
    }
    if (validatedData.id) {
        const existing = await prisma.emailSettings.findFirst({ where: { id: validatedData.id, isGlobal: true } });
        if (!existing) return { success: false, message: 'Configuration not found.' };
        if (!validatedData.smtpPass && !isSameMailAccount(existing, validatedData)) {
            return { success: false, message: PASSWORD_NEEDED_AGAIN };
        }
        result = await prisma.emailSettings.update({ where: { id: existing.id }, data: settingsData });
    } else {
        if (!validatedData.smtpPass) {
            return { success: false, message: 'Password is required for a new email configuration.' };
        }
        const existing = await prisma.emailSettings.findFirst({ where: { name: validatedData.name, isGlobal: true } });
        if (existing) {
            return { success: false, message: 'A global email configuration with this name already exists.' };
        }
        result = await prisma.emailSettings.create({ data: settingsData });
    }

    try {
      const actor = await getVerifiedUser();
      await createAuditLog({
      actorId: actor?.id ?? 'system',
      actorType: actor?.role === 'superadmin' ? 'SuperAdmin' : 'User',
      action: validatedData.id ? 'UPDATE_GLOBAL_EMAIL_SETTINGS' : 'CREATE_GLOBAL_EMAIL_SETTINGS',
      targetId: result.id,
      targetType: 'EmailSettings',
      changes: { name: result.name },
      });
    } catch (err) {
      console.error('[audit] failed to log global email settings change', err);
    }

    return { success: true, message: 'Global email configuration has been saved.' };
}

export async function deleteGlobalEmailSetting(id: number): Promise<void> {
   const user = await getVerifiedUser();
   if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
     throw new Error('Unauthorized');
   }
   await prisma.emailSettings.delete({ where: { id, isGlobal: true } });
   try {
     const actor = await getVerifiedUser();
     await createAuditLog({
       actorId: actor?.id ?? 'system',
       actorType: actor?.role === 'superadmin' ? 'SuperAdmin' : 'User',
       action: 'DELETE_GLOBAL_EMAIL_SETTING',
       targetId: id,
       targetType: 'EmailSettings',
     });
   } catch (err) {
     console.error('[audit] failed to log delete global email setting', err);
   }
}

export async function setHospitalEmailPreference(hospitalId: number, type: 'custom' | 'global', globalId: number | null) {
  const allowed = await requireHospitalPermission('Settings:Update', hospitalId);
  if (!allowed) throw new Error('Unauthorized');
  if (type === 'global' && globalId) {
    // Another hospital's own settings have an id too; only shared ones may be chosen.
    const shared = await prisma.emailSettings.findFirst({ where: { id: globalId, isGlobal: true }, select: { id: true } });
    if (!shared) throw new Error('Email configuration not found.');
    await prisma.hospital.update({
      where: { id: hospitalId },
      data: { useGlobalEmailId: globalId }
    });
    // Disconnect any custom email setting if they are choosing a global one.
    const customEmail = await prisma.emailSettings.findFirst({ where: { hospitalId } });
    if (customEmail) {
      await prisma.hospital.update({ where: { id: hospitalId }, data: { customEmail: { disconnect: true } } });
    }
  } else {
    await prisma.hospital.update({
      where: { id: hospitalId },
      data: { useGlobalEmailId: null }
    });
  }
  revalidatePath('/hospital-admin/settings');

  try {
    const actor = await getVerifiedUser();
    await createAuditLog({
      actorId: actor?.id ?? 'system',
      actorType: actor?.role === 'superadmin' ? 'SuperAdmin' : 'User',
      action: 'SET_HOSPITAL_EMAIL_PREFERENCE',
      targetId: hospitalId,
      targetType: 'Hospital',
      changes: { type, globalId }
    });
  } catch (err) {
    console.error('[audit] failed to log hospital email preference change', err);
  }
}
