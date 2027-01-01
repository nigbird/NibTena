

'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import type { Appointment } from '@/lib/definitions';
import { format, parseISO, getDay, parse as parseTime, isToday, isPast } from 'date-fns';
import { prisma } from '@/lib/prisma';
import { requireAnyHospitalPermission, requireHospitalPermission, getVerifiedUser, type VerifiedUser } from '@/lib/permissions';
import { verifyCsrfToken } from '@/lib/csrf';
import { isTimeInRanges, isBefore, isEqual, isAfter } from '@/lib/time-utils';
import { createAuditLog } from '@/lib/audit';
import { toCanonicalPhone } from '@/lib/phone';
import { adoptLegacyPatientPhone } from '@/lib/patient-phone';

const AppointmentFormSchema = z.object({
  patientName: z.string().min(2, { message: 'Patient name must be at least 2 characters.' }),
  patientPhone: z.string().min(9, { message: 'Please enter a valid phone number.' }),
  patientAge: z.coerce.number().gt(0, { message: 'Please enter a valid age.' }),
  patientGender: z.enum(['male', 'female'], { error: 'Please select a gender.' }),
  doctorId: z.coerce.number({ error: 'Please select a doctor.' }),
  appointmentDate: z.string({ error: 'Please select a date.' }).min(1, 'Date is required.'),
  appointmentSlot: z.string({ error: 'Please select a time slot.' }).regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Invalid time format. Use HH:mm."),
  symptoms: z.string().optional(),
});

export type AppointmentFormState = {
  errors?: {
    patientName?: string[];
    patientPhone?: string[];
    patientAge?: string[];
    patientGender?: string[];
    doctorId?: string[];
    appointmentDate?: string[];
    appointmentSlot?: string[];
    symptoms?: string[];
  };
  message?: string | null;
  success?: boolean;
};

/**
 * Finds the patient with this phone number, or adds them. A patient record is
 * shared by every hospital, so once the patient has also booked elsewhere this
 * hospital can fill in details that are missing but not replace them.
 */
async function findOrCreatePatient(
  hospitalId: number,
  enteredPhone: string,
  details: { name: string, age: number, gender: 'male' | 'female' },
): Promise<{ id: number, keptName: string | null }> {
  const phone = toCanonicalPhone(enteredPhone);
  await adoptLegacyPatientPhone(phone);

  const include = { appointments: { where: { hospitalId: { not: hospitalId } }, select: { id: true }, take: 1 } };
  const existing = await prisma.patient.findUnique({ where: { phone }, include })
    // This form used to save the number exactly as it was typed.
    ?? await prisma.patient.findUnique({ where: { phone: enteredPhone.trim() }, include });
  if (!existing) {
    const created = await prisma.patient.create({ data: { phone, ...details } });
    return { id: created.id, keptName: null };
  }

  const isShared = existing.appointments.length > 0;
  await prisma.patient.update({
    where: { id: existing.id },
    data: isShared
      ? { phone, age: existing.age ?? details.age, gender: existing.gender ?? details.gender }
      : { phone, ...details },
  });
  return { id: existing.id, keptName: isShared && existing.name !== details.name ? existing.name : null };
}

function auditActorType(user: VerifiedUser): 'SuperAdmin' | 'HospitalAdmin' | 'User' {
  if (user.role === 'superadmin') return 'SuperAdmin';
  return user.entityType === 'hospital' ? 'HospitalAdmin' : 'User';
}

// The statuses staff may set. Payment statuses are set by the payment code only.
const StaffStatusSchema = z.enum(['confirmed', 'completed', 'cancelled', 'rescheduled', 'checked-in', 'in-progress']);

export async function saveAppointment(
  hospitalId: number,
  appointmentId: string | null, // null for add, string for edit
  prevState: AppointmentFormState, 
  formData: FormData
): Promise<AppointmentFormState> {
  const user = await getVerifiedUser();
  if (!user) return { success: false, message: 'Unauthorized' };

  // require granular permissions: create vs update
  const isUpdate = !!appointmentId;
  const requiredPerm = isUpdate ? 'Appointments:Update' : 'Appointments:Create';
  const allowed = await requireHospitalPermission(requiredPerm, hospitalId);
  if (!allowed) return { success: false, message: 'Unauthorized' };
  const _csrf = formData.get('_csrf') as string | null;
  if (!(await verifyCsrfToken(_csrf))) {
    return { success: false, message: 'Invalid or missing CSRF token.' };
  }

  const validatedFields = AppointmentFormSchema.safeParse(Object.fromEntries(formData));

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
      message: 'Failed to save appointment. Please check the fields.',
      success: false,
    };
  }
  
  const { appointmentDate, doctorId, appointmentSlot, patientName, patientPhone, patientAge, patientGender, ...rest } = validatedFields.data;

  if (!/^251\d{9}$/.test(toCanonicalPhone(patientPhone))) {
    const message = 'Please enter a valid phone number.';
    return { success: false, message, errors: { patientPhone: [message] } };
  }

  if (appointmentId) {
    // The permission above is for hospitalId; make sure the appointment is that hospital's too.
    const existing = await prisma.appointment.findFirst({ where: { id: appointmentId, hospitalId }, select: { id: true } });
    if (!existing) return { success: false, message: 'Appointment not found.' };
  }

  // Parse the date string as a local date to avoid timezone shifts caused by `new Date('YYYY-MM-DD')`
  const appointmentDateObj = parseTime(appointmentDate, 'yyyy-MM-dd', new Date());

  if (isToday(appointmentDateObj)) {
    const appointmentTime = parseTime(appointmentSlot, 'HH:mm', new Date());
    if (isPast(appointmentTime)) {
      return {
        success: false,
        message: 'Cannot book an appointment in the past. Please select a future time.',
        errors: {
          appointmentSlot: ['This time has already passed.'],
        },
      };
    }
  }

  const appointmentDay = getDay(appointmentDateObj); // Sunday - 0, Monday - 1, etc.
  const weekDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayOfWeek = weekDays[appointmentDay];

  try {
    const doctorSchedule = await prisma.doctorSchedule.findUnique({
      where: {
        doctorId_hospitalId_dayOfWeek: {
          doctorId,
          hospitalId,
          dayOfWeek,
        },
      },
    });

    let formattedSlot = appointmentSlot;

    if (doctorSchedule) {
      const workingHours = doctorSchedule.workingHours as { startTime: string, endTime: string }[];
      const breakHours = doctorSchedule.breakHours as { startTime: string, endTime: string }[];
      
      const appointmentTime = parseTime(appointmentSlot, 'HH:mm', new Date());

      const isInWorkingHours = isTimeInRanges(appointmentTime, workingHours);
      const isInBreakHours = isTimeInRanges(appointmentTime, breakHours);
      
      if (!isInWorkingHours || isInBreakHours) {
        return {
          success: false,
          message: `The selected time ${appointmentSlot} is outside the doctor's available hours for that day.`
        }
      }
      
      const patientsPerHour = (doctorSchedule as any).patientsPerHour || 2;
      const slotDuration = 60 / patientsPerHour;
      
      const slotStart = parseTime(appointmentSlot, 'HH:mm', new Date());
      const slotEnd = new Date(slotStart.getTime() + slotDuration * 60000);
      
      formattedSlot = `${format(slotStart, 'hh:mm a')} - ${format(slotEnd, 'hh:mm a')}`;

    } else {
        // If no specific schedule, you might fall back to hospital hours or deny
        return { success: false, message: "This doctor does not have a schedule for the selected day." };
    }

    const patient = await findOrCreatePatient(hospitalId, patientPhone, { name: patientName, age: patientAge, gender: patientGender });

    const dataToSave = {
      ...rest,
      doctorId,
      appointmentSlot: formattedSlot,
      hospitalId,
      patientId: patient.id,
      // store appointmentDate as a parsed local date (start of day)
      appointmentDate: appointmentDateObj,
      symptoms: validatedFields.data.symptoms || '',
    };

    const saved = appointmentId
      ? await prisma.appointment.update({ where: { id: appointmentId, hospitalId }, data: dataToSave })
      : await prisma.appointment.create({ data: { ...dataToSave, status: 'confirmed' } });

    await createAuditLog({
      actorId: user.id,
      actorType: auditActorType(user),
      action: appointmentId ? 'UPDATE_APPOINTMENT' : 'CREATE_APPOINTMENT',
      targetId: saved.id,
      targetType: 'Appointment',
      changes: { hospitalId, doctorId, patientId: patient.id, appointmentDate, appointmentSlot: formattedSlot },
    });

    revalidatePath('/hospital-admin/appointments');
    const keptNote = patient.keptName
      ? ` This phone number is already registered to ${patient.keptName}, so the patient's own details were kept.`
      : '';
    return {
      success: true,
      message: `Appointment ${appointmentId ? 'updated' : 'added'} successfully.${keptNote}`,
    };
  } catch (error) {
    console.error('Save appointment error:', error);
    return {
      message: 'Database Error: Failed to save appointment.',
      success: false,
    };
  }
}

export async function updateAppointmentStatus(appointmentId: string, status: 'confirmed' | 'completed' | 'cancelled' | 'rescheduled' | 'checked-in' | 'in-progress') {
  try {
    if (!StaffStatusSchema.safeParse(status).success) return { success: false, message: 'Invalid status.' };
    const appt = await prisma.appointment.findUnique({ where: { id: appointmentId }, select: { hospitalId: true, status: true } });
    if (!appt) return { success: false, message: 'Not found.' };
    const user = await getVerifiedUser();
    if (!user) return { success: false, message: 'Unauthorized' };
    const allowed = await requireHospitalPermission('Appointments:Update', appt.hospitalId);
    if (!allowed) return { success: false, message: 'Unauthorized' };

    await prisma.appointment.update({ where: { id: appointmentId }, data: { status } });
    await createAuditLog({
      actorId: user.id,
      actorType: auditActorType(user),
      action: 'UPDATE_APPOINTMENT_STATUS',
      targetId: appointmentId,
      targetType: 'Appointment',
      changes: { from: appt.status, to: status },
    });
    revalidatePath('/hospital-admin/appointments');
    revalidatePath(`/doctor-portal/appointments`);
    // Ensure queue views refresh when appointment status changes
    revalidatePath('/hospital-admin/queue');
    revalidatePath('/hospital-admin/queue/projection');
    return { success: true, message: `Appointment status updated to ${status}.` };
  } catch (error) {
    return { success: false, message: 'Database Error: Failed to update appointment status.' };
  }
}

export async function deleteAppointment(appointmentId: string) {
  try {
    const appt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { hospitalId: true, doctorId: true, patientId: true, appointmentDate: true, appointmentSlot: true, status: true },
    });
    if (!appt) return { success: false, message: 'Not found.' };
    const user = await getVerifiedUser();
    if (!user) return { success: false, message: 'Unauthorized' };
    const allowed = await requireHospitalPermission('Appointments:Delete', appt.hospitalId);
    if (!allowed) return { success: false, message: 'Unauthorized' };

    await prisma.appointment.delete({ where: { id: appointmentId } });
    await createAuditLog({
      actorId: user.id,
      actorType: auditActorType(user),
      action: 'DELETE_APPOINTMENT',
      targetId: appointmentId,
      targetType: 'Appointment',
      changes: { ...appt, appointmentDate: appt.appointmentDate.toISOString() },
    });
    revalidatePath('/hospital-admin/appointments');
    return { success: true, message: 'Appointment deleted successfully.' };
  } catch (error) {
    return { success: false, message: 'Database Error: Failed to delete appointment.' };
  }
}

export async function getAppointments(hospitalId: number, page: number, limit: number, query: string) {
    const allowed = await requireHospitalPermission('Appointments:View', hospitalId);
    if (!allowed) return [];

    const where = {
        hospitalId,
        ...(query && {
          OR: [
            { patient: { name: { contains: query, mode: 'insensitive' } } },
            { doctor: { name: { contains: query, mode: 'insensitive' } } },
          ],
        }),
    };

    const appointments = await prisma.appointment.findMany({
      where,
      include: { 
        doctor: { 
          select: { 
            id: true, 
            name: true, 
            contact: true, 
            specialty: true, 
            imageUrl: true, 
            status: true 
          } 
        }, 
        patient: {
          select: {
            id: true,
            name: true,
            phone: true,
            gender: true,
            age: true,
          }
        } 
      },
      orderBy: { appointmentDate: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return appointments.map(a => ({...a, appointmentDate: format(new Date(a.appointmentDate), 'yyyy-MM-dd')}));
}

export async function getAppointmentsCount(hospitalId: number, query: string) {
    const user = await getVerifiedUser();
    if (!user) return 0;
    const allowed = await requireHospitalPermission('Appointments:View', hospitalId);
    if (!allowed) return 0;

    const where = {
        hospitalId,
        ...(query && {
          OR: [
            { patient: { name: { contains: query, mode: 'insensitive' } } },
            { doctor: { name: { contains: query, mode: 'insensitive' } } },
          ],
        }),
    };
    return await prisma.appointment.count({ where });
}

export async function getDoctorsByHospitalId(hospitalId: number) {
    if (!(await requireAnyHospitalPermission(['Appointments:View', 'Doctors:View'], hospitalId))) return [];
    return await prisma.doctor.findMany({ where: { hospitals: { some: { hospitalId } } }, select: { id: true, name: true, specialty: true, imageUrl: true, status: true } });
}

export async function getDoctorScheduleForDate(doctorId: number, date: string, hospitalId: number) {
  if (!doctorId || !date) return null;
  const allowed = await requireAnyHospitalPermission(
    ['Appointments:View', 'Appointments:Create', 'Appointments:Update', 'Schedules:View'],
    hospitalId,
  );
  if (!allowed) return null;
  // Parse the date string as local date to avoid shifting to previous/next day due to UTC parsing
  const parsedDate = parseTime(date, 'yyyy-MM-dd', new Date());
  const dayIndex = getDay(parsedDate);
  const weekDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayOfWeek = weekDays[dayIndex];

  return await prisma.doctorSchedule.findUnique({
    where: {
      doctorId_hospitalId_dayOfWeek: {
        doctorId,
        hospitalId,
        dayOfWeek
      }
    },
    select: {
      workingHours: true,
      breakHours: true,
    }
  });
}

    