
'use server';

import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { validatePasswordAsync } from '@/lib/password-policy';
import { verifyCsrfToken } from '@/lib/csrf';
import { verifyAndConsumeResetToken, invalidateAllResetTokensFor } from '@/lib/reset-token';
import { incrementTokenVersionForRole } from '@/lib/auth-token-version';
import { createAuditLog, type AuditLogParams } from '@/lib/audit';

const ResetPasswordSchema = z
  .object({
    newPassword: z.string().min(8, { message: 'Password must be at least 8 characters long.' }),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match.",
    path: ['confirmPassword'],
  });

export type ResetPasswordState = {
  success: boolean;
  message: string | null;
  errors?: {
    newPassword?: string[];
    confirmPassword?: string[];
  };
  redirectUrl?: string;
};

type DecodedToken = {
  userId: number;
  userType: 'superadmin' | 'hospital' | 'user' | 'doctor';
  email: string;
  iat: number;
  exp: number;
};

const AUDIT_ACTOR: Record<DecodedToken['userType'], AuditLogParams['actorType']> = {
  superadmin: 'SuperAdmin',
  hospital: 'HospitalAdmin',
  user: 'User',
  doctor: 'Doctor',
};

export async function resetPassword(
  token: string,
  prevState: ResetPasswordState,
  formData: FormData
): Promise<ResetPasswordState> {
  // ✅ Add server-side validation for the token
  if (!token) {
    return { success: false, message: 'Invalid or missing reset token.' };
  }
  
  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const validatedFields = ResetPasswordSchema.safeParse(
    Object.fromEntries(formData.entries())
  );

  if (!validatedFields.success) {
    return {
      success: false,
      message: 'Please check your input.',
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }

  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    console.error('AUTH_SECRET is not set.');
    return { success: false, message: 'Server configuration error.' };
  }

  try {
    const decoded = jwt.verify(token, secret) as DecodedToken;

    const { userId, userType } = decoded;

    const { newPassword } = validatedFields.data;

    // Enforce password policy including breach check. Before the link is used
    // up, so that a refused password can be corrected with the same link.
    const pwCheck = await validatePasswordAsync(newPassword);
    if (!pwCheck.valid) {
      return { success: false, message: pwCheck.errors.join(' '), errors: { newPassword: [pwCheck.errors.join(' ')] } };
    }

    // Ensure token was stored and not used/expired, then mark as used
    const ok = await verifyAndConsumeResetToken(token, userId, userType);
    if (!ok) {
      return { success: false, message: 'Invalid or already used reset link. Please request a new one.' };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    let redirectUrl = '/';

    switch (userType) {
      case 'superadmin':
        await prisma.superAdmin.update({
          where: { id: userId },
          data: { password: hashedPassword, mustChangePassword: false },
        });
        redirectUrl = '/super-admin/login';
        break;
      case 'hospital':
         await prisma.hospital.update({
          where: { id: userId },
          data: { password: hashedPassword, mustChangePassword: false },
        });
        redirectUrl = '/hospital-admin/login';
        break;
      case 'user':
        await prisma.user.update({
          where: { id: userId },
          data: { password: hashedPassword, mustChangePassword: false },
        });
         redirectUrl = '/hospital-admin/login';
        break;
      case 'doctor':
        await prisma.doctor.update({
          where: { id: userId },
          data: { password: hashedPassword, mustChangePassword: false },
        });
        redirectUrl = '/doctor-portal/login';
        break;
      default:
        throw new Error('Invalid user type in token.');
    }
    // Invalidate any other outstanding reset tokens for this user (defense-in-depth)
    try {
      await invalidateAllResetTokensFor(userId, userType);
    } catch (e) {
      console.error('Failed to invalidate other reset tokens:', e);
    }

    // Sign out everyone using the old password.
    if (userType === 'user') await incrementTokenVersionForRole('hospital', userId, true);
    else await incrementTokenVersionForRole(userType, userId, false);

    await createAuditLog({
      actorId: userId,
      actorType: AUDIT_ACTOR[userType],
      action: 'RESET_OWN_PASSWORD',
      targetId: userId,
      targetType: userType === 'superadmin' ? 'SuperAdmin' : userType === 'hospital' ? 'Hospital' : userType === 'doctor' ? 'Doctor' : 'User',
    });

    return {
      success: true,
      message: 'Your password has been successfully reset. You can now log in with your new password.',
      redirectUrl: redirectUrl,
    };
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      return { success: false, message: 'Your password reset link has expired. Please request a new one.' };
    }
    if (error.name === 'JsonWebTokenError') {
      return { success: false, message: 'Invalid reset link. Please try again.' };
    }
    console.error('Error resetting password:', error);
    return { success: false, message: 'An unexpected error occurred.' };
  }
}
