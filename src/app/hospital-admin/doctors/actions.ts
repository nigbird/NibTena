
'use server';

import { prisma } from '@/lib/prisma';
import { requireHospitalPermission, getVerifiedUser } from '@/lib/permissions';
import { createAuditLog } from '@/lib/audit';
import { revalidatePath } from 'next/cache';
import { incrementTokenVersionForRole } from '@/lib/auth-token-version';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { validatePasswordAsync } from '@/lib/password-policy';
import { verifyCsrfToken } from '@/lib/csrf';
import { isSafeUploadUrl } from '@/lib/image-upload';
import crypto from 'crypto';
import { sendWelcomeEmail, sendSetPasswordEmail } from '@/lib/mailer';
import jwt from 'jsonwebtoken';

const DoctorFormSchema = z.object({
  name: z.string().min(2, { message: 'Full name must be at least 2 characters.' }),
  contact: z.string().email({ message: 'A valid email is required for login.'}),
  password: z.string().min(8, 'Password must be at least 8 characters.').optional().or(z.literal('')),
  specialty: z.string().min(2, { message: 'Specialty is required.' }),
  experience: z.coerce.number().min(0, { message: 'Experience cannot be negative.' }),
  consultationFee: z.coerce.number().min(0, { message: 'Fee cannot be negative.' }),
  bio: z.string().min(10, { message: 'Bio must be at least 10 characters.' }),
  imageUrl: z.string().refine(isSafeUploadUrl, { message: 'Invalid image URL.' }).optional(),
});

export type DoctorFormState = {
  errors?: {
    name?: string[];
    contact?: string[];
    password?: string[];
    specialty?: string[];
    experience?: string[];
    consultationFee?: string[];
    bio?: string[];
    image?: string[];
  };
  message?: string | null;
  success?: boolean;
};

// A doctor can work at more than one hospital. Changes that affect all of them
// need the permission at each, or one hospital could switch off or delete a
// doctor together with another hospital's appointments.
async function mayChangeDoctor(permission: string, hospitals: { hospitalId: number }[]): Promise<boolean> {
  for (const { hospitalId } of hospitals) {
    if (!(await requireHospitalPermission(permission, hospitalId))) return false;
  }
  return hospitals.length > 0;
}

export async function saveDoctor(
  hospitalId: number, 
  doctorId: number | null,
  prevState: DoctorFormState, 
  formData: FormData
): Promise<DoctorFormState> {
  const user = await getVerifiedUser();
  if (!user) return { message: 'Unauthorized', success: false };

  // require different permissions depending on whether we're creating or updating
  const isUpdate = !!doctorId;
  const requiredPerm = isUpdate ? 'Doctors:Update' : 'Doctors:Create';
  const allowed = await requireHospitalPermission(requiredPerm, hospitalId);
  if (!allowed) return { message: 'Unauthorized', success: false };

  const rawData = Object.fromEntries(formData.entries());
  // Validate CSRF double-submit token
  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { message: 'Invalid or missing CSRF token.', success: false };
  }

  // Password can only be set at creation time (via activation link or an explicit
  // temporary password). Edits never touch the password field.
  if (doctorId) {
    delete rawData.password;
  }

  const imageUrl = (formData.get('imageUrl') as string) || undefined;
  if (!imageUrl) delete rawData.imageUrl;

  const validatedFields = DoctorFormSchema.safeParse(rawData);

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
      message: 'Failed to save doctor. Please check the fields.',
      success: false,
    };
  }

  const { password, imageUrl: validatedImageUrl, ...doctorData } = validatedFields.data;

  try {
    const dataToUpdate: any = { ...doctorData };
    
    if (validatedImageUrl) {
      dataToUpdate.imageUrl = validatedImageUrl as string;
    }
    
    if (doctorId) {
      // Prevent IDOR: the doctor being edited must belong to this hospital.
      const current = await prisma.doctor.findFirst({
        where: { id: doctorId, hospitals: { some: { hospitalId } } },
        select: { contact: true, hospitals: { select: { hospitalId: true } } },
      });
      if (!current) {
        return { message: 'Unauthorized: this doctor does not belong to your hospital.', success: false };
      }
      // The contact email is the doctor's login, which they use for every hospital they work at.
      const emailChanged = current.contact !== dataToUpdate.contact;
      if (emailChanged && !(await mayChangeDoctor('Doctors:Update', current.hospitals))) {
        return { message: 'This doctor also works at another hospital, so only the doctor can change this email.', success: false };
      }

      await prisma.doctor.update({ where: { id: doctorId }, data: dataToUpdate });
      if (emailChanged) await incrementTokenVersionForRole('doctor', doctorId);

      await createAuditLog({
        actorId: user.id,
        actorType: 'User',
        action: 'UPDATE_DOCTOR_PROFILE',
        targetId: doctorId,
        targetType: 'Doctor',
        changes: dataToUpdate
      });
    } else {
      const dataToCreate: any = {
        ...dataToUpdate,
        mustChangePassword: true,
        rating: Math.floor(Math.random() * (5 - 3 + 1)) + 3,
        hospitals: { create: { hospitalId } },
      };

      if (password) {
        const pwCheck = await validatePasswordAsync(password);
        if (!pwCheck.valid) {
          return { message: pwCheck.errors.join(' '), success: false };
        }
        dataToCreate.password = await bcrypt.hash(password, 10);
        const newDoctor = await prisma.doctor.create({ data: dataToCreate });

        await createAuditLog({
          actorId: user.id,
          actorType: 'User',
          action: 'CREATE_DOCTOR',
          targetId: newDoctor.id,
          targetType: 'Doctor',
          changes: { ...dataToCreate, password: '***' }
        });

        // Send email asynchronously
        sendWelcomeEmail('doctor', { name: newDoctor.name, email: newDoctor.contact! }, hospitalId)
          .then(result => {
             if (!result.success) console.error('[saveDoctor] Welcome email failed:', result.error);
          })
          .catch(err => console.error('[saveDoctor] Welcome email error:', err));
      } else {
        const tempPassword = crypto.randomBytes(16).toString('hex');
        dataToCreate.password = await bcrypt.hash(tempPassword, 10);

        const newDoctor = await prisma.doctor.create({ data: dataToCreate });

        await createAuditLog({
          actorId: user.id,
          actorType: 'User',
          action: 'CREATE_DOCTOR',
          targetId: newDoctor.id,
          targetType: 'Doctor',
          changes: { ...dataToCreate, password: '***' }
        });

        const secret = process.env.AUTH_SECRET;
        if (!secret) throw new Error('AUTH_SECRET is not set.');
        
        const token = jwt.sign({ userId: newDoctor.id, userType: 'doctor', email: newDoctor.contact }, secret, { expiresIn: '1h', jwtid: crypto.randomUUID() });
        try {
          const { createResetTokenRecord } = await import('@/lib/reset-token');
          await createResetTokenRecord(token, newDoctor.id, 'doctor', 60 * 60);
        } catch (e) {
          console.error('Failed to persist set-password token for doctor', e);
        }

        // Send email asynchronously
        sendSetPasswordEmail(newDoctor.contact, token, hospitalId)
          .then(result => {
             if (!result.success) console.error('[saveDoctor] Set password email failed:', result.error);
          })
          .catch(err => console.error('[saveDoctor] Set password email error:', err));
      }
    }
    revalidatePath('/hospital-admin/doctors');
    return {
      success: true,
      message: `Doctor ${doctorId ? 'updated' : 'added'} successfully.`,
    };
  } catch (error) {
    console.error('[saveDoctor] caught error', error);
    if ((error as any)?.code === 'P2002') {
      return { message: `A doctor with this contact email already exists.`, success: false };
    }
    return { message: 'Database Error: Failed to save doctor.', success: false };
  }
}

export async function updateDoctorStatus(doctorId: number, status: 'active' | 'inactive') {
  try {
    // ensure permission for the hospital(s) the doctor is associated with
    const doc = await prisma.doctor.findUnique({ where: { id: doctorId }, select: { hospitals: { select: { hospitalId: true } } } });
    const hospitalId = doc?.hospitals?.[0]?.hospitalId;
    if (!hospitalId) return { success: false, message: 'Not found.' };
    const user = await getVerifiedUser();
    if (!user) return { success: false, message: 'Unauthorized' };
    if (status !== 'active' && status !== 'inactive') return { success: false, message: 'Invalid status.' };
    const allowed = await mayChangeDoctor('Doctors:Update', doc.hospitals);
    if (!allowed) return { success: false, message: 'Unauthorized' };

    await prisma.doctor.update({ where: { id: doctorId }, data: { status } });
    
    // Revoke sessions if doctor is deactivated
    if (status === 'inactive') {
        await incrementTokenVersionForRole('doctor', doctorId);
    }

    await createAuditLog({
      actorId: user.id,
      actorType: 'User',
      action: 'UPDATE_DOCTOR_STATUS',
      targetId: doctorId,
      targetType: 'Doctor',
      changes: { status }
    });

    revalidatePath('/hospital-admin/doctors');
    return { success: true, message: `Doctor has been ${status === 'active' ? 'activated' : 'deactivated'}.` };
  } catch (error) {
    return { success: false, message: 'Database Error: Failed to update doctor status.' };
  }
}

export async function resendDoctorActivationLink(doctorId: number): Promise<{ success: boolean; message: string }> {
  const doc = await prisma.doctor.findUnique({
    where: { id: doctorId },
    select: { name: true, contact: true, mustChangePassword: true, hospitals: { select: { hospitalId: true } } },
  });
  const hospitalId = doc?.hospitals?.[0]?.hospitalId;
  if (!doc || !hospitalId) return { success: false, message: 'Doctor not found.' };

  const user = await getVerifiedUser();
  if (!user) return { success: false, message: 'Unauthorized' };
  const allowed = await requireHospitalPermission('Doctors:Update', hospitalId);
  if (!allowed) return { success: false, message: 'Unauthorized' };

  if (!doc.mustChangePassword) return { success: false, message: 'Doctor has already activated their account.' };
  if (!doc.contact) return { success: false, message: 'Doctor has no contact email.' };

  const secret = process.env.AUTH_SECRET;
  if (!secret) return { success: false, message: 'Server configuration error.' };

  try {
    const token = jwt.sign({ userId: doctorId, userType: 'doctor', email: doc.contact }, secret, { expiresIn: '1h', jwtid: crypto.randomUUID() });
    const { createResetTokenRecord } = await import('@/lib/reset-token');
    await createResetTokenRecord(token, doctorId, 'doctor', 60 * 60);
    // Same rule as for password resets: not through one hospital's mail server if the doctor works at others too.
    const result = await sendSetPasswordEmail(doc.contact, token, doc.hospitals.length === 1 ? hospitalId : undefined);
    if (!result.success) {
      console.error('[resendDoctorActivationLink] Set password email failed:', result.error);
      return { success: false, message: 'Email could not be sent. Please check the email configuration and try again.' };
    }

    await createAuditLog({
      actorId: user.id,
      actorType: 'User',
      action: 'RESEND_DOCTOR_ACTIVATION_LINK',
      targetId: doctorId,
      targetType: 'Doctor',
      changes: { email: doc.contact },
    });

    return { success: true, message: `Activation link sent to ${doc.contact}.` };
  } catch (err) {
    console.error('[resendDoctorActivationLink] error:', err);
    return { success: false, message: 'Failed to resend activation link.' };
  }
}

export async function deleteDoctor(doctorId: number): Promise<{ success: boolean; message: string }> {
  try {
    const doc = await prisma.doctor.findUnique({ where: { id: doctorId }, select: { hospitals: { select: { hospitalId: true } } } });
    const hospitalId = doc?.hospitals?.[0]?.hospitalId;
    if (!hospitalId) return { success: false, message: 'Doctor not found or not associated with a hospital.' };
    
    const user = await getVerifiedUser();
    if (!user) return { success: false, message: 'Unauthorized' };
    
    const allowed = await mayChangeDoctor('Doctors:Delete', doc.hospitals);
    if (!allowed) return { success: false, message: 'Unauthorized' };

    await prisma.$transaction(async (tx) => {
        await tx.appointment.deleteMany({ where: { doctorId } });
        await tx.doctorSchedule.deleteMany({ where: { doctorId } });
        await tx.doctorsOnHospitals.deleteMany({ where: { doctorId } });
        await tx.doctor.delete({ where: { id: doctorId } });
    });

    await createAuditLog({
      actorId: user.id,
      actorType: 'User',
      action: 'DELETE_DOCTOR',
      targetId: doctorId,
      targetType: 'Doctor'
    });

    revalidatePath('/hospital-admin/doctors');
    return { success: true, message: 'Doctor deleted successfully.' };
  } catch (error) {
    console.error("Failed to delete doctor:", error);
    return { success: false, message: 'Database Error: Failed to delete doctor.' };
  }
}

export async function getDoctors(hospitalId: number, page: number, limit: number, query: string) {
    const user = await getVerifiedUser();
    if (!user) return [];
    const allowed = await requireHospitalPermission('Doctors:View', hospitalId);
    if (!allowed) return [];

    const where = {
        hospitals: { some: { hospitalId } },
        ...(query && {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { specialty: { contains: query, mode: 'insensitive' } },
          ],
        }),
    };

    return await prisma.doctor.findMany({
        where,
        select: {
            id: true, name: true, specialty: true, imageUrl: true,
            bio: true, consultationFee: true, rating: true,
            experience: true, contact: true, status: true,
            mustChangePassword: true
        },
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
    });
}

export async function getDoctorsCount(hospitalId: number, query: string) {
  const user = await getVerifiedUser();
  if (!user) return 0;
  const allowed = await requireHospitalPermission('Doctors:View', hospitalId);
  if (!allowed) return 0;

  const where = {
        hospitals: { some: { hospitalId } },
        ...(query && {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { specialty: { contains: query, mode: 'insensitive' } },
          ],
        }),
    };
  return await prisma.doctor.count({ where });
}

    
