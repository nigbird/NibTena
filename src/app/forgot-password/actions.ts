
'use server';

import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import jwt from 'jsonwebtoken';
import { sendPasswordResetEmail } from '@/lib/mailer';
import { verifyCsrfToken } from '@/lib/csrf';
import { createResetTokenRecord } from '@/lib/reset-token';
import { after } from 'next/server';
import { getClientIp } from '@/lib/client-ip';
import { consumeWindowedLimit } from '@/lib/rate-limit';

// Reset emails one address can be sent, and one client can ask for
const WINDOW_MINUTES = 15;
const MAX_PER_EMAIL = 3;
const MAX_PER_IP = 10;

const RequestResetSchema = z.object({
  email: z.string().email({ message: 'Please enter a valid email address.' }),
});

export type RequestResetState = {
  success: boolean;
  message: string | null;
};

type UserIdentity = {
  id: number;
  type: 'superadmin' | 'hospital' | 'user' | 'doctor';
  email: string;
  hospitalId?: number | null;
};

export async function requestPasswordReset(
  prevState: RequestResetState,
  formData: FormData
): Promise<RequestResetState> {
  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const validatedFields = RequestResetSchema.safeParse({
    email: formData.get('email'),
  });

  if (!validatedFields.success) {
    return {
      success: false,
      message: validatedFields.error.flatten().fieldErrors.email?.[0] || 'Invalid email format.',
    };
  }

  const { email } = validatedFields.data;

  try {
    const emailOk = await consumeWindowedLimit(`reset:email:${email.toLowerCase()}`, 'email', MAX_PER_EMAIL, WINDOW_MINUTES);
    const ipOk = await consumeWindowedLimit(`reset:ip:${await getClientIp()}`, 'ip', MAX_PER_IP, WINDOW_MINUTES);
    if (!emailOk || !ipOk) {
      return { success: false, message: 'Too many password reset requests. Please try again in 15 minutes.' };
    }
  } catch (error) {
    console.error('Error during password reset request:', error);
    return { success: false, message: 'An unexpected error occurred.' };
  }

  // The account is looked up and the email sent after the response, so neither
  // the message nor the time it takes shows whether the account exists.
  after(() => sendResetLink(email));
  return {
    success: true,
    message: `If an account exists for ${email}, a password reset link has been sent.`,
  };
}

async function sendResetLink(email: string): Promise<void> {
  try {
    let user: UserIdentity | null = null;

    const superAdmin = await prisma.superAdmin.findUnique({ where: { email }, select: { id: true, email: true } });
    if (superAdmin) {
      user = { id: superAdmin.id, type: 'superadmin', email: superAdmin.email, hospitalId: null };
    }

    if (!user) {
      const hospital = await prisma.hospital.findUnique({ where: { contactEmail: email }, select: { id: true, contactEmail: true } });
      if (hospital) {
        user = { id: hospital.id, type: 'hospital', email: hospital.contactEmail, hospitalId: hospital.id };
      }
    }

    if (!user) {
      const staffUser = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, hospitalId: true } });
      if (staffUser) {
        user = { id: staffUser.id, type: 'user', email: staffUser.email, hospitalId: staffUser.hospitalId ?? null };
      }
    }
    
    if (!user) {
      const doctor = await prisma.doctor.findUnique({ where: { contact: email }, select: { id: true, contact: true } });
      if (doctor) {
        const hospitals = await prisma.doctorsOnHospitals.findMany({ where: { doctorId: doctor.id }, take: 2 });
        // The link opens the doctor's work at every hospital, so it may only go
        // through a hospital's own mail server if that is the only one.
        user = { id: doctor.id, type: 'doctor', email: doctor.contact, hospitalId: hospitals.length === 1 ? hospitals[0].hospitalId : null };
      }
    }
    
    if (!user) {
      console.warn('[requestPasswordReset] reset requested for an email without an account');
      return;
    }

    // User found, create JWT
    const secret = process.env.AUTH_SECRET;
    if (!secret) {
      throw new Error('AUTH_SECRET is not set.');
    }

    const token = jwt.sign(
      { userId: user.id, userType: user.type, email: user.email },
      secret,
      { expiresIn: '15m', jwtid: crypto.randomUUID() } // the id keeps links made in the same second apart
    );

    // Persist hashed token for single-use verification, then send email with reset link
    await createResetTokenRecord(token, user.id, user.type, 15 * 60);
    await sendPasswordResetEmail(user.email, token, user.hospitalId ?? undefined); // logs its own failures
  } catch (error) {
    console.error('Error during password reset request:', error);
  }
}
