
'use server';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { validatePasswordAsync } from '@/lib/password-policy';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { verifyCsrfToken } from '@/lib/csrf';
import { isSafeUploadUrl } from '@/lib/image-upload';
import { sendWelcomeEmail, sendSetPasswordEmail } from '@/lib/mailer';
import { Prisma } from '@prisma/client';
import { createAuditLog } from '@/lib/audit';
import { getVerifiedUser } from '@/lib/permissions';
import { YAGOUT_REQUEST, describeYagoutChanges, reviewYagoutRequest } from '@/lib/yagout-change-request';

const HospitalFormSchema = z.object({
  name: z.string().min(2, { message: 'Hospital name must be at least 2 characters.' }),
  description: z.string().min(10, { message: 'Description must be at least 10 characters.' }),
  city: z.string().min(2, 'City is required.'),
  address: z.string().optional(),
  latitude: z.string().optional().transform((val) => val ? parseFloat(val) : undefined),
  longitude: z.string().optional().transform((val) => val ? parseFloat(val) : undefined),
  mapDisplayAddress: z.string().optional(),
  contactEmail: z.string().email({ message: 'Please enter a valid email.' }),
  contactPhone: z.string().min(10, { message: 'Please enter a valid phone number.' }),
  ownerName: z.string().optional(),
  ownerPhone: z.string().optional(),
  bankDistrict: z.string().optional(),
  bankBranch: z.string().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters.').optional().or(z.literal('')),
  accountNumber: z.string().regex(/^[0-9]{6,20}$/, { message: 'Account number must be 6-20 digits.' }),
  imageUrl: z.string().refine(isSafeUploadUrl, { message: 'Invalid image URL.' }).optional(),
});

export type HospitalFormState = {
  errors?: {
    name?: string[];
    description?: string[];
    city?: string[];
    address?: string[];
    latitude?: string[];
    longitude?: string[];
    mapDisplayAddress?: string[];
    contactEmail?: string[];
    contactPhone?: string[];
    ownerName?: string[];
    ownerPhone?: string[];
    bankDistrict?: string[];
    bankBranch?: string[];
    password?: string[];
    accountNumber?: string[];
    image?: string[];
  };
  message?: string | null;
  success?: boolean;
};

export async function saveHospital(
  hospitalId: number | null,
  prevState: HospitalFormState,
  formData: FormData
): Promise<HospitalFormState> {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return {
      message: 'Unauthorized: only admins can manage hospitals.',
      success: false,
    };
  }
  const superAdminRole = user.superAdminRole || 'maker';
  const canMake = superAdminRole === 'maker' || superAdminRole === 'both';
  if (!canMake) {
    return {
      message: 'Only makers can create or edit hospitals.',
      success: false,
    };
  }
  const actingSuperAdminId = user.id;

  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const rawData = Object.fromEntries(formData.entries());

  // Password can only be set at creation time. Edits go through the maker/checker
  // request flow and never touch the password (use "Resend Activation Link" instead).
  if (hospitalId) {
    delete rawData.password;
  }
  const imageUrl = (formData.get('imageUrl') as string) || undefined;
  if (!imageUrl) delete rawData.imageUrl;

  const validatedFields = HospitalFormSchema.safeParse(rawData);

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
      message: 'Failed to save hospital. Please check the fields.',
      success: false,
    };
  }

  const { password, imageUrl: validatedImageUrl, ...hospitalData } = validatedFields.data;

  const dataToSave: any = {
    ...hospitalData,
    status: formData.get('status') === 'on' ? 'active' : 'inactive',
    approvalStatus: hospitalId ? undefined : 'pending',
    createdBySuperAdminId: hospitalId ? undefined : actingSuperAdminId,
    // Handle location fields - only include if they exist
    ...(hospitalData.latitude !== undefined && hospitalData.longitude !== undefined && {
      latitude: hospitalData.latitude,
      longitude: hospitalData.longitude,
      mapDisplayAddress: hospitalData.mapDisplayAddress || null,
    }),
  };

  try {
    if (validatedImageUrl) {
      dataToSave.imageUrl = validatedImageUrl as string;
    }

    if (hospitalId) {
      // For edits, create a pending request instead of updating directly
      const existingHospital = await prisma.hospital.findUnique({ 
        where: { id: hospitalId },
        select: {
          id: true,
          name: true,
          description: true,
          city: true,
          address: true,
          latitude: true,
          longitude: true,
          mapDisplayAddress: true,
          contactEmail: true,
          contactPhone: true,
          ownerName: true,
          ownerPhone: true,
          bankDistrict: true,
          bankBranch: true,
          accountNumber: true,
          imageUrl: true,
          status: true,
        } as any,
      });

      if (!existingHospital) {
        return {
          message: 'Hospital not found.',
          success: false,
        };
      }

      // Check if there's already a pending edit request for this hospital
      const existingPendingRequest = await prisma.hospitalRequest.findFirst({
        where: {
          hospitalId: hospitalId,
          actionType: 'edit',
          status: 'pending',
        } as any,
      });

      if (existingPendingRequest) {
        return {
          message: 'A pending edit request already exists for this hospital. Please wait for it to be reviewed.',
          success: false,
        };
      }

      // Prepare proposed changes. Password is never part of an edit request —
      // use "Resend Activation Link" if the hospital needs to (re)set its password.
      const proposedChanges: any = { ...dataToSave };
      delete proposedChanges.password;
      delete proposedChanges.mustChangePassword;

      // Create pending edit request
      await prisma.hospitalRequest.create({
        data: {
          actionType: 'edit',
          hospitalId: hospitalId,
          proposedChanges: proposedChanges as any,
          makerId: actingSuperAdminId,
          status: 'pending',
        } as any,
      });

      await createAuditLog({
        actorId: actingSuperAdminId,
        actorType: 'SuperAdmin',
        action: 'CREATE_HOSPITAL_EDIT_REQUEST',
        targetId: hospitalId,
        targetType: 'Hospital',
        changes: proposedChanges
      });

      revalidatePath('/super-admin/hospitals');
      revalidatePath('/super-admin/hospital-approvals');
      return {
        success: true,
        message: 'Hospital edit request submitted and is pending approval.',
      };
    } else {
       // If admin provided a password, hash it and force change on first login.
      if (password) {
        const pwCheck = await validatePasswordAsync(password);
        if (!pwCheck.valid) {
          return { errors: { password: [pwCheck.errors.join(' ')] }, message: pwCheck.errors.join(' '), success: false };
        }
        dataToSave.password = await bcrypt.hash(password, 10);
        dataToSave.mustChangePassword = true;
        dataToSave.status = 'inactive'; // keep inactive until approved
        
        const created = await prisma.hospital.create({ data: { ...dataToSave, startTime: '08:00', endTime: '18:00', bookingWindow: 30 } });
        
          // NOTE: sending welcome emails is deferred until a hospital is approved

        await createAuditLog({
          actorId: actingSuperAdminId,
          actorType: 'SuperAdmin',
          action: 'CREATE_HOSPITAL',
          targetId: created.id,
          targetType: 'Hospital',
          changes: { ...dataToSave, password: '***' }
        });

      } else {
        // If no password was provided, create with a temp hash and send a "set password" link.
        const tempPassword = crypto.randomBytes(16).toString('hex');
        dataToSave.password = await bcrypt.hash(tempPassword, 10);
        dataToSave.mustChangePassword = true;
        dataToSave.status = 'inactive'; // keep inactive until approved

        const created = await prisma.hospital.create({ data: { ...dataToSave, startTime: '08:00', endTime: '18:00', bookingWindow: 30 } });
        
        const secret = process.env.AUTH_SECRET;
        if (!secret) throw new Error('AUTH_SECRET is not set.');
        const token = jwt.sign({ userId: created.id, userType: 'hospital', email: created.contactEmail }, secret, { expiresIn: '1h', jwtid: crypto.randomUUID() });
        // store hashed one-time token
        try {
          const { createResetTokenRecord } = await import('@/lib/reset-token');
          await createResetTokenRecord(token, created.id, 'hospital', 60 * 60);
        } catch (e) {
          console.error('Failed to persist set-password token record', e);
        }
        
        // NOTE: sending set-password emails is deferred until a hospital is approved

        await createAuditLog({
          actorId: actingSuperAdminId,
          actorType: 'SuperAdmin',
          action: 'CREATE_HOSPITAL',
          targetId: created.id,
          targetType: 'Hospital',
          changes: { ...dataToSave, password: '***' }
        });
      }
      
      // Create the Owner role for the new hospital regardless of password flow
      const hospitalRecord = await prisma.hospital.findFirst({ where: { contactEmail: dataToSave.contactEmail }});
      if (hospitalRecord) {
        try {
            const ownerRole = await prisma.role.create({ data: { name: 'Owner', hospitalId: hospitalRecord.id, isAdmin: true } });
            const allPerms = await prisma.permission.findMany({ select: { id: true } });
            if (allPerms.length > 0) {
            const rp = allPerms.map((p) => ({ roleId: ownerRole.id, permissionId: p.id, allowed: true }));
            await prisma.rolePermission.createMany({ data: rp });
            }
        } catch (err) {
            console.error('[create hospital owner role] error', err);
        }
      }
    }

    revalidatePath('/super-admin/hospitals');
    revalidatePath('/super-admin/hospital-approvals');
    return {
      success: true,
      message: `Hospital ${hospitalId ? 'updated' : 'added'} successfully.`,
    };
  } catch (error: any) {
    console.error('[saveHospital] caught error', error);
    if (error?.code === 'P2002') {
      return {
        message: `A hospital with the same unique information already exists.`,
        success: false,
      };
    }
    return {
      message: `Database Error: Failed to save hospital.`,
      success: false,
    };
  }
}

export async function updateHospitalStatus(hospitalId: number, status: 'active' | 'inactive') {
  try {
    const user = await getVerifiedUser();
    if (!user || user.role !== 'superadmin') {
      return { success: false, message: 'Unauthorized: only admins can update hospital status.' };
    }
    const superAdminRole = user.superAdminRole || 'maker';
    const canMake = superAdminRole === 'maker' || superAdminRole === 'both';
    if (!canMake) {
      return { success: false, message: 'Only makers can update hospital status.' };
    }

    // Convert direct status update to a request-based flow for Maker/Checker
    // Check if there's already a pending request for this hospital
    const existingPendingRequest = await prisma.hospitalRequest.findFirst({
      where: {
        hospitalId: hospitalId,
        status: 'pending',
      } as any,
    });

    if (existingPendingRequest) {
      return {
        success: false,
        message: 'A pending request already exists for this hospital. Please wait for it to be reviewed.',
      };
    }

    // Create pending status change request
    await prisma.hospitalRequest.create({
      data: {
        actionType: 'edit', // We reuse 'edit' for status changes
        hospitalId: hospitalId,
        proposedChanges: { status } as any,
        makerId: user.id,
        status: 'pending',
      } as any,
    });

    await createAuditLog({
      actorId: user.id,
      actorType: 'SuperAdmin',
      action: 'CREATE_HOSPITAL_STATUS_REQUEST',
      targetId: hospitalId,
      targetType: 'Hospital',
      changes: { status }
    });

    revalidatePath('/super-admin/hospitals');
    revalidatePath('/super-admin/hospital-approvals');
    return { success: true, message: `Status change request (${status}) submitted for approval.` };
  } catch (error) {
    console.error('[updateHospitalStatus] error', error);
    return { success: false, message: 'Database Error: Failed to create status update request.' };
  }
}

export async function deleteHospital(hospitalId: number): Promise<{ success: boolean; message: string }> {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return { success: false, message: 'Unauthorized: only admins can delete hospitals.' };
  }
  const superAdminRole = user.superAdminRole || 'maker';
  const canMake = superAdminRole === 'maker' || superAdminRole === 'both';
  if (!canMake) {
    return { success: false, message: 'Only makers can delete hospitals.' };
  }
  const actingSuperAdminId = user.id;

  try {
    // Verify hospital exists
    const hospital = await prisma.hospital.findUnique({ 
      where: { id: hospitalId },
      select: { id: true, name: true } as any,
    });
    
    if (!hospital) {
      return { success: false, message: 'Hospital not found.' };
    }

    // Check if there's already a pending delete request for this hospital
    const existingPendingRequest = await prisma.hospitalRequest.findFirst({
      where: {
        hospitalId: hospitalId,
        actionType: 'delete',
        status: 'pending',
      } as any,
    });

    if (existingPendingRequest) {
      return { 
        success: false, 
        message: 'A pending delete request already exists for this hospital. Please wait for it to be reviewed.' 
      };
    }

    // Create pending delete request instead of deleting immediately
    await prisma.hospitalRequest.create({
      data: {
        actionType: 'delete',
        hospitalId: hospitalId,
        makerId: actingSuperAdminId,
        status: 'pending',
      } as any,
    });

    await createAuditLog({
      actorId: actingSuperAdminId,
      actorType: 'SuperAdmin',
      action: 'CREATE_HOSPITAL_DELETE_REQUEST',
      targetId: hospitalId,
      targetType: 'Hospital'
    });

    revalidatePath('/super-admin/hospitals');
    revalidatePath('/super-admin/hospital-approvals');
    return { success: true, message: 'Hospital delete request submitted and is pending approval.' };
  } catch (error: any) {
    console.error("Failed to create delete request:", error);
    if (error?.code === 'P2002') {
      return { success: false, message: 'A pending delete request for this hospital already exists.' };
    }
    return { success: false, message: 'Database Error: Failed to create delete request.' };
  }
}

export async function getHospitals(page: number, limit: number, query: string) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return []; // Or throw error, but empty array is safer for UI
  }

  const where = query
    ? {
        OR: [
          { name: { contains: query, mode: 'insensitive' as Prisma.QueryMode } },
          { city: { contains: query, mode: 'insensitive' as Prisma.QueryMode } },
        ],
      }
    : {};
  const results = await prisma.hospital.findMany({
    where: where as any,
    select: {
      id: true,
      name: true,
      description: true,
      city: true,
      address: true,
      latitude: true,
      longitude: true,
      mapDisplayAddress: true,
      ownerName: true,
      ownerPhone: true,
      bankDistrict: true,
      bankBranch: true,
      contactEmail: true,
      contactPhone: true,
      status: true,
      approvalStatus: true as any,
      createdBySuperAdminId: true as any,
      approvedBySuperAdminId: true as any,
      approvedAt: true as any,
      imageUrl: true,
      accountNumber: true,
      mustChangePassword: true,
      yagoutPublishableKey: true,
      yagoutSecretKey: true,
    } as any,
    orderBy: { name: 'asc' },
    skip: (page - 1) * limit,
    take: limit,
  });
  // The keys are read only to work out whether YagoutPay is configured.
  return results.map(({ yagoutPublishableKey, yagoutSecretKey, ...hospital }: any) => ({
    ...hospital,
    yagoutConfigured: !!yagoutPublishableKey && !!yagoutSecretKey,
  }));
}

export async function resendActivationLink(hospitalId: number) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return { success: false, message: 'Unauthorized.' };
  }

  const hosp = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { contactEmail: true, name: true, mustChangePassword: true, approvalStatus: true as any },
  }) as any;

  if (!hosp) return { success: false, message: 'Hospital not found.' };
  if (hosp.approvalStatus !== 'approved') return { success: false, message: 'Hospital is not yet approved.' };
  if (!hosp.mustChangePassword) return { success: false, message: 'Hospital has already activated their account.' };
  if (!hosp.contactEmail) return { success: false, message: 'Hospital has no contact email.' };

  const secret = process.env.AUTH_SECRET;
  if (!secret) return { success: false, message: 'Server configuration error.' };

  try {
    const token = jwt.sign({ userId: hospitalId, userType: 'hospital', email: hosp.contactEmail }, secret, { expiresIn: '1h', jwtid: crypto.randomUUID() });
    const { createResetTokenRecord } = await import('@/lib/reset-token');
    await createResetTokenRecord(token, hospitalId, 'hospital', 60 * 60);
    const result = await sendSetPasswordEmail(hosp.contactEmail, token);
    if (!result.success) {
      console.error('[resendHospitalActivationLink] Set password email failed:', result.error);
      return { success: false, message: 'Email could not be sent. Please check the email configuration and try again.' };
    }

    try {
      await createAuditLog({
        actorId: user.id,
        actorType: 'SuperAdmin',
        action: 'RESEND_ACTIVATION_LINK',
        targetId: hospitalId,
        targetType: 'Hospital',
        changes: { email: hosp.contactEmail },
      });
    } catch (e) {
      console.error('[audit] failed to log resend activation link', e);
    }

    return { success: true, message: `Activation link sent to ${hosp.contactEmail}.` };
  } catch (err: any) {
    console.error('[resendActivationLink] error:', err);
    return { success: false, message: 'Failed to resend activation link.' };
  }
}

export async function getHospitalsCount(query: string) {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return 0;
  }
  const where = query
    ? {
        OR: [
          { name: { contains: query, mode: 'insensitive' as Prisma.QueryMode } },
          { city: { contains: query, mode: 'insensitive' as Prisma.QueryMode } },
        ],
      }
    : {};
  return await prisma.hospital.count({ where: where as any });
}

export async function getPendingHospitals() {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return [];
  }
  return prisma.hospital.findMany({
    where: { approvalStatus: 'pending' } as any,
    select: {
      id: true,
      name: true,
      description: true,
      city: true,
      address: true,
      latitude: true,
      longitude: true,
      mapDisplayAddress: true,
      contactEmail: true,
      contactPhone: true,
      ownerName: true,
      ownerPhone: true,
      bankDistrict: true,
      bankBranch: true,
      accountNumber: true,
      imageUrl: true,
      status: true,
      approvalStatus: true as any,
      createdAt: true,
      createdBySuperAdmin: { select: { id: true, name: true, email: true } } as any,
    } as any,
    orderBy: { createdAt: 'desc' },
  });
}

export async function reviewHospital(hospitalId: number, decision: 'approved' | 'rejected') {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return { success: false, message: 'Unauthorized: only admins can review hospitals.' };
  }

  const actingSuperAdminId = user.id;
  const superAdminRole = user.superAdminRole || 'maker';

  const canCheck = superAdminRole === 'checker' || superAdminRole === 'both';
  if (!canCheck) {
    return { success: false, message: 'Only checkers can approve or reject hospitals.' };
  }

  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { createdBySuperAdminId: true as any, approvalStatus: true as any } as any }) as any;
  if (!hospital) return { success: false, message: 'Hospital not found.' };
  if (hospital.approvalStatus !== 'pending') {
    return { success: false, message: 'Hospital has already been reviewed.' };
  }
  if (hospital.createdBySuperAdminId && hospital.createdBySuperAdminId === actingSuperAdminId) {
    return { success: false, message: 'Makers cannot approve their own hospital creations.' };
  }

  await prisma.hospital.update({
    where: { id: hospitalId },
    data: {
      approvalStatus: decision as any,
      approvedBySuperAdminId: actingSuperAdminId as any,
      approvedAt: new Date() as any,
      status: decision === 'approved' ? 'active' : 'inactive',
    } as any,
  });

  // If approved, send set-password / welcome email to hospital contact.
  if (decision === 'approved') {
    try {
      const hosp = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { contactEmail: true, name: true, mustChangePassword: true } });
      if (hosp?.contactEmail) {
        const secret = process.env.AUTH_SECRET;
        if (secret) {
          const token = jwt.sign({ userId: hospitalId, userType: 'hospital', email: hosp.contactEmail }, secret, { expiresIn: '1h', jwtid: crypto.randomUUID() });
          // Persist hashed token for single-use verification (same as hospital creation flow)
          try {
            const { createResetTokenRecord } = await import('@/lib/reset-token');
            await createResetTokenRecord(token, hospitalId, 'hospital', 60 * 60);
          } catch (e) {
            console.error('[reviewHospital] Failed to persist set-password token record', e);
          }
          // Send set-password email asynchronously (non-blocking)
          sendSetPasswordEmail(hosp.contactEmail, token).then(res => {
            if (!res.success) console.error('[reviewHospital] Set password email failed:', res.error);
          }).catch(err => console.error('[reviewHospital] Set password email error:', err));
        } else {
          console.warn('[reviewHospital] AUTH_SECRET not set; skipping set-password email.');
        }
      }
    } catch (err) {
      console.error('[reviewHospital] failed to send approval email:', err);
    }
  }

  await createAuditLog({
    actorId: actingSuperAdminId,
    actorType: 'SuperAdmin',
    action: 'REVIEW_HOSPITAL_CREATION',
    targetId: hospitalId,
    targetType: 'Hospital',
    changes: { decision }
  });

  revalidatePath('/super-admin/hospitals');
  revalidatePath('/super-admin/hospital-approvals');
  return { success: true, message: `Hospital ${decision}.` };
}

export async function getPendingHospitalRequests() {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return [];
  }
  const requests = await prisma.hospitalRequest.findMany({
    where: { status: 'pending' },
    include: {
      hospital: {
        select: {
          id: true,
          name: true,
          description: true,
          city: true,
          address: true,
          latitude: true,
          longitude: true,
          mapDisplayAddress: true,
          contactEmail: true,
          contactPhone: true,
          accountNumber: true,
          ownerName: true,
          ownerPhone: true,
          bankDistrict: true,
          bankBranch: true,
          imageUrl: true,
          status: true,
          yagoutPublishableKey: true,
          yagoutSecretKey: true,
          yagoutWebhookSecret: true,
        },
      },
      maker: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Filter out passwords and YagoutPay secrets: this goes to the browser.
  return requests.map(({ hospital: { yagoutPublishableKey, yagoutSecretKey, yagoutWebhookSecret, ...hospital }, ...request }) => {
    const req = { ...request, hospital };
    const proposedChanges = req.proposedChanges as any;
    if (req.actionType === YAGOUT_REQUEST) {
      return {
        ...req,
        hospital: {
          ...hospital,
          yagoutPublishableKey,
          yagoutSecretKey: yagoutSecretKey ? 'Saved (hidden)' : null,
          yagoutWebhookSecret: yagoutWebhookSecret ? 'Saved (hidden)' : null,
        },
        proposedChanges: describeYagoutChanges(proposedChanges),
      };
    }
    if (proposedChanges && typeof proposedChanges === 'object') {
      const { password, ...safeChanges } = proposedChanges;
      return { ...req, proposedChanges: safeChanges };
    }
    return req;
  });
}

export async function reviewHospitalRequest(
  requestId: number,
  decision: 'approved' | 'rejected',
  comments?: string
): Promise<{ success: boolean; message: string }> {
  const user = await getVerifiedUser();
  if (!user || user.role !== 'superadmin') {
    return { success: false, message: 'Unauthorized: only admins can review requests.' };
  }

  const actingSuperAdminId = user.id;
  const superAdminRole = user.superAdminRole || 'maker';

  const canCheck = superAdminRole === 'checker' || superAdminRole === 'both';
  if (!canCheck) {
    return { success: false, message: 'Only checkers can approve or reject requests.' };
  }

  try {
    const request = await prisma.hospitalRequest.findUnique({
      where: { id: requestId },
      include: {
        hospital: {
          select: {
            id: true,
            name: true,
            city: true,
            address: true,
            contactEmail: true,
            contactPhone: true,
            imageUrl: true,
            status: true,
          }
        }
      } as any,
    }) as any;

    if (!request) {
      return { success: false, message: 'Request not found.' };
    }

    if (request.status !== 'pending') {
      return { success: false, message: 'Request has already been reviewed.' };
    }

    if (request.makerId === actingSuperAdminId) {
      return { success: false, message: 'Makers cannot approve their own requests.' };
    }

    if (request.actionType === YAGOUT_REQUEST) {
      const result = await reviewYagoutRequest(
        { requestId, hospitalId: request.hospitalId, checkerId: actingSuperAdminId, comments: comments || null },
        request.proposedChanges,
        decision,
      );
      if (result.success) {
        await createAuditLog({
          actorId: actingSuperAdminId,
          actorType: 'SuperAdmin',
          action: 'REVIEW_HOSPITAL_REQUEST',
          targetId: request.hospitalId,
          targetType: 'Hospital',
          changes: { requestId, decision, actionType: request.actionType, ...describeYagoutChanges(request.proposedChanges) },
        });
        revalidatePath('/super-admin/hospitals');
        revalidatePath('/super-admin/hospital-approvals');
      }
      return result;
    }

    // Update request status
    await prisma.hospitalRequest.update({
      where: { id: requestId },
      data: {
        status: decision,
        checkerId: actingSuperAdminId,
        reviewedAt: new Date(),
        comments: comments || null,
      } as any,
    });

    await createAuditLog({
      actorId: actingSuperAdminId,
      actorType: 'SuperAdmin',
      action: 'REVIEW_HOSPITAL_REQUEST',
      targetId: request.hospitalId,
      targetType: 'Hospital',
      changes: { requestId, decision, actionType: request.actionType }
    });

    // If approved, apply the changes
    if (decision === 'approved') {
      if (request.actionType === 'edit') {
        const proposedChanges = request.proposedChanges as any;
        // Remove password from update if it wasn't changed (to avoid unnecessary updates)
        const updateData: any = { ...proposedChanges };
        if (!proposedChanges.password) {
          delete updateData.password;
          delete updateData.mustChangePassword;
        }

        await prisma.hospital.update({
          where: { id: request.hospitalId },
          data: updateData as any,
        });

        // If hospital status is changed to inactive, revoke all sessions
        if (updateData.status === 'inactive') {
            const { incrementTokenVersionForRole } = await import('@/lib/auth-token-version');
            // Revoke main hospital account sessions
            await incrementTokenVersionForRole('hospital', request.hospitalId);
            // Revoke all staff user sessions for this hospital
            const staffUsers = await prisma.user.findMany({ where: { hospitalId: request.hospitalId }, select: { id: true } });
            for (const staff of staffUsers) {
                await incrementTokenVersionForRole('hospital', staff.id, true);
            }
            // Revoke all doctor sessions for this hospital
            const doctors = await prisma.doctor.findMany({ where: { hospitals: { some: { hospitalId: request.hospitalId } } }, select: { id: true } });
            for (const doc of doctors) {
                await incrementTokenVersionForRole('doctor', doc.id);
            }
        }
      } else if (request.actionType === 'delete') {
        // Perform soft delete (set status to inactive) or hard delete as per policy
        // Using soft delete by setting status to 'inactive' and adding a deleted flag
        // You can change this to hard delete if preferred
        await prisma.$transaction(async (tx) => {
          const doctorsInHospital = await tx.doctor.findMany({
            where: { hospitals: { some: { hospitalId: request.hospitalId } } },
            select: { id: true, _count: { select: { hospitals: true } } },
          });

          const doctorsToDelete = doctorsInHospital
            .filter((d: any) => d._count.hospitals === 1)
            .map((d: any) => d.id);

          await tx.appointment.deleteMany({ where: { hospitalId: request.hospitalId } });
          await tx.doctorSchedule.deleteMany({ where: { hospitalId: request.hospitalId } });
          await tx.rolePermission.deleteMany({ where: { role: { hospitalId: request.hospitalId } } });
          await tx.role.deleteMany({ where: { hospitalId: request.hospitalId } });
          await tx.user.deleteMany({ where: { hospitalId: request.hospitalId } });
          await tx.specialty.deleteMany({ where: { hospitalId: request.hospitalId } });
          await tx.emailSettings.deleteMany({ where: { hospitalId: request.hospitalId } });
          
          await tx.doctorsOnHospitals.deleteMany({ where: { hospitalId: request.hospitalId } });

          if (doctorsToDelete.length > 0) {
            await tx.doctor.deleteMany({ where: { id: { in: doctorsToDelete } } });
          }

          await tx.hospital.delete({ where: { id: request.hospitalId } });
        });
      }
    }

    revalidatePath('/super-admin/hospitals');
    revalidatePath('/super-admin/hospital-approvals');
    return { 
      success: true, 
      message: `Hospital ${request.actionType} request ${decision}${comments ? `: ${comments}` : '.'}` 
    };
  } catch (error: any) {
    console.error('[reviewHospitalRequest] error', error);
    return { success: false, message: `Database Error: Failed to review request.` };
  }
}
