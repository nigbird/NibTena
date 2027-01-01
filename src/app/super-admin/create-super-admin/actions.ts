'use server';

import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { validatePasswordAsync } from '@/lib/password-policy';
import { revalidatePath } from 'next/cache';
import { createAuditLog } from '@/lib/audit';
import { getVerifiedUser } from '@/lib/permissions';
import { verifyCsrfToken } from '@/lib/csrf';

const SuperAdminSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8).optional().or(z.literal('')),
  role: z.enum(['maker', 'checker', 'both']),
});

export async function getSuperAdmins() {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
    return [];
  }
  return prisma.superAdmin.findMany({
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, email: true, role: true, approvalStatus: true, createdById: true, createdAt: true },
  });
}

export async function createSuperAdmin(formData: FormData) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
    return { success: false, message: 'Unauthorized' };
  }

  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const parsed = SuperAdminSchema.safeParse({
    name: String(formData.get('name') || ''),
    email: String(formData.get('email') || ''),
    // Normalize password: FormData.get may return null if the field wasn't set
    // (e.g., when editing and left blank). Use empty string to satisfy the
    // schema's allowance for an empty literal and make password optional.
    password: String(formData.get('password') || ''),
    role: String(formData.get('role') || ''),
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues.map(e => e.message).join(', '),
    };
  }

  const { name, email, password, role } = parsed.data;

  if (!password) {
    return { success: false, message: 'Password is required for new users.' };
  }

  const pwCheck = await validatePasswordAsync(password);
  if (!pwCheck.valid) {
    return { success: false, message: pwCheck.errors.join(' ') };
  }

  const hashed = await bcrypt.hash(password, 10);

  try {
    // Someone else has to approve the account, unless there is nobody else yet.
    const otherAdmins = await prisma.superAdmin.count({ where: { id: { not: user.id }, approvalStatus: 'approved' } });
    const approvalStatus = otherAdmins > 0 ? 'pending' : 'approved';
    const newAdmin = await prisma.superAdmin.create({
      data: { name, email: email.toLowerCase(), password: hashed, role, approvalStatus, createdById: user.id },
    });

    await createAuditLog({
      actorId: user.id,
      actorType: 'SuperAdmin',
      action: 'CREATE_SUPER_ADMIN',
      targetId: newAdmin.id,
      targetType: 'SuperAdmin',
      changes: { name, email, role, approvalStatus }
    });

    revalidatePath('/super-admin/create-super-admin');
    return {
      success: true,
      message: approvalStatus === 'pending'
        ? 'User created. Another Maker & Checker admin must approve the account before it can be used.'
        : 'User created.',
    };
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return { success: false, message: 'A user with this email already exists.' };
    }
    return { success: false, message: 'Failed to create user.' };
  }
}

export async function updateSuperAdmin(id: number, formData: FormData) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
    return { success: false, message: 'Unauthorized' };
  }

  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const parsed = SuperAdminSchema.safeParse({
    name: String(formData.get('name') || ''),
    email: String(formData.get('email') || ''),
    // Normalize password so that null becomes an empty string and does not
    // fail validation; update logic will treat empty string as "no change".
    password: String(formData.get('password') || ''),
    role: String(formData.get('role') || ''),
  });

  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues.map(e => e.message).join(', '),
    };
  }
  
  const { name, email, password, role } = parsed.data;

  if (password) {
    return {
      success: false,
      message: user.id === id ? 'Please change your password on your profile page.' : 'You can only change your own password.',
    };
  }

  const target = await prisma.superAdmin.findUnique({ where: { id }, select: { email: true } });
  if (!target) return { success: false, message: 'User not found.' };
  // Whoever controls the email can reset the password, so changing someone
  // else's would be a way to take over their account.
  if (user.id !== id && target.email.toLowerCase() !== email.toLowerCase()) {
    return { success: false, message: 'Only the account owner can change this email, on their profile page.' };
  }

  const dataToUpdate = {
    name,
    email: target.email.toLowerCase() === email.toLowerCase() ? target.email : email.toLowerCase(),
    role,
  };

  try {
    await prisma.superAdmin.update({ where: { id }, data: dataToUpdate });

    await createAuditLog({
      actorId: user.id,
      actorType: 'SuperAdmin',
      action: 'UPDATE_SUPER_ADMIN',
      targetId: id,
      targetType: 'SuperAdmin',
      changes: dataToUpdate
    });

    revalidatePath('/super-admin/create-super-admin');
    return { success: true, message: 'User updated.' };
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return { success: false, message: 'A user with this email already exists.' };
    }
    return { success: false, message: 'Failed to update user.' };
  }
}

export async function approveSuperAdmin(id: number) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
    return { success: false, message: 'Unauthorized' };
  }

  // One statement, so the account is approved only while it is still waiting
  // and only by someone other than the person who made it.
  const approved = await prisma.superAdmin.updateMany({
    where: { id, approvalStatus: 'pending', OR: [{ createdById: null }, { createdById: { not: user.id } }] },
    data: { approvalStatus: 'approved' },
  });
  if (approved.count !== 1) {
    return { success: false, message: 'You cannot approve this account. Someone other than the person who created it must do so.' };
  }

  await createAuditLog({
    actorId: user.id,
    actorType: 'SuperAdmin',
    action: 'APPROVE_SUPER_ADMIN',
    targetId: id,
    targetType: 'SuperAdmin'
  });

  revalidatePath('/super-admin/create-super-admin');
  return { success: true, message: 'Account approved.' };
}

export async function deleteSuperAdmin(id: number) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin' || (user.superAdminRole !== 'both')) {
    return { success: false, message: 'Unauthorized' };
  }

  // Prevent self-deletion
  if (user.id === id) {
    return { success: false, message: "You cannot delete your own account." };
  }

  try {
    await prisma.superAdmin.delete({ where: { id } });

    await createAuditLog({
      actorId: user.id,
      actorType: 'SuperAdmin',
      action: 'DELETE_SUPER_ADMIN',
      targetId: id,
      targetType: 'SuperAdmin'
    });

    revalidatePath('/super-admin/create-super-admin');
    return { success: true, message: 'User deleted.' };
  } catch (error) {
    return { success: false, message: 'Failed to delete user.' };
  }
}
