

'use server';

import { prisma } from '@/lib/prisma';
import { addMinutes } from 'date-fns';
import { cookies } from 'next/headers';
import type { Patient } from '@/lib/definitions';
import { allowOtpVerifyAttempt, requestOtp, verifyAndConsumeOtp } from '@/lib/otp';
import { createPatientSessionToken, verifyPatientSessionCookie } from '@/lib/session';
import { getVerifiedUser } from '@/lib/permissions';
import { isValidEthiopianMobile, legacyPhoneForm, toCanonicalPhone as normalizePhoneNumber } from '@/lib/phone';
import { adoptLegacyPatientPhone } from '@/lib/patient-phone';
import { maskPhone } from '@/lib/mask';

export async function getMyAppointments(patientId: number) {
  if (!patientId) return [];

  let isAuthorized = false;

  // 1. Check NextAuth session
  const user = await getVerifiedUser();
  if (user) {
    if (user.role === 'patient') {
       if (user.id === patientId) {
          isAuthorized = true;
       } else {
          console.error('[getMyAppointments] Unauthorized access attempt', { userId: user.id, requestedId: patientId });
       }
    }
  } 
  
  // 2. Check Standalone Patient Session (nib-tena-patient-session)
  if (!isAuthorized) {
     const cookieStore = await cookies();
     const patientSession = cookieStore.get('nib-tena-patient-session')?.value;
     if (patientSession) {
         const verified = verifyPatientSessionCookie(patientSession);
         if (verified && verified.patient && verified.patient.id === patientId) {
             isAuthorized = true;
         }
     }
  }

  if (!isAuthorized) {
     // No session? Maybe it's the MiniApp flow which doesn't use standard NextAuth session but cookies?
     // If so, this function shouldn't be called directly without auth, or it should rely on the caller to verify?
     // But wait, this is a server action. If called from client, we need verification.
     // The "MiniApp" flow uses `getMyAppointmentsForMiniApp` which verifies cookie.
     // The "Web" flow uses `getMyAppointments` and SHOULD have a session.
     // If no session is found, we should probably deny access to protect data.
     return [];
  }

  try {
    const appointments = await prisma.appointment.findMany({
      where: { patientId: patientId },
      include: {
        doctor: {
          select: {
            id: true,
            name: true,
            contact: true,
            specialty: true,
            imageUrl: true,
            bio: true,
            consultationFee: true,
            rating: true,
            experience: true,
            status: true,
          }
        },
        hospital: {
          select: {
            id: true,
            name: true,
            city: true,
            imageUrl: true,
            contactEmail: true,
            contactPhone: true,
            status: true,
            bookingWindow: true,
          }
        }
      },
      orderBy: { appointmentDate: 'desc' },
    });
    return appointments;
  } catch (error) {
    console.error('Failed to fetch appointments:', error);
    return [];
  }
}

// Not exported: exports of a 'use server' file are client-callable, and this
// trusts the phone argument. Callers must derive the phone from a verified session.
async function getMyAppointmentsByPhone(phone: string) {
  if (!phone) return [];

  const normalized = normalizePhoneNumber(phone);

  try {
    // findFirst lets us check multiple possible formats
    const patient = await prisma.patient.findFirst({
      where: {
        OR: [
          { phone: phone },        // as the Super App sent it
          { phone: normalized },   // canonical, e.g. "251912345678"
          ...(legacyPhoneForm(normalized) ? [{ phone: legacyPhoneForm(normalized)! }] : []), // stored before normalization was fixed
        ],
      },
    });

    if (!patient) return [];

    return prisma.appointment.findMany({
      where: { patientId: patient.id },
      include: {
        doctor: {
          select: {
            id: true,
            name: true,
            contact: true,
            specialty: true,
            imageUrl: true,
            bio: true,
            consultationFee: true,
            rating: true,
            experience: true,
            status: true,
          }
        },
        hospital: {
          select: {
            id: true,
            name: true,
            city: true,
            imageUrl: true,
            contactEmail: true,
            contactPhone: true,
            status: true,
            bookingWindow: true,
          }
        }
      },
      orderBy: { appointmentDate: 'desc' },
    });
  } catch (error) {
    console.error('Failed to fetch appointments by phone:', error);
    return [];
  }
}

async function getPhoneNumberFromCookie() {
  const cookieStore = await cookies();
  const sessionCookies = cookieStore.getAll('miniapp_session');

  if (sessionCookies.length === 0) {
    return null;
  }

  // Collect all valid sessions
  const validSessions: any[] = [];

  // Iterate over all cookies to find valid ones
  for (const cookie of sessionCookies) {
    if (!cookie.value) continue;
    try {
      const { parseMiniAppSessionCookie } = await import('@/lib/session');
      const session = parseMiniAppSessionCookie(cookie.value);
      
      if (!session) {
         continue;
      }

      if (session.phoneNumber) {
          validSessions.push(session);
      }
    } catch (err) {
      console.warn("Failed to parse one of the miniapp_session cookies:", err);
    }
  }

  if (validSessions.length === 0) {
      return null;
  }

  // Sort by iat descending (newest first)
  validSessions.sort((a, b) => (b.iat || 0) - (a.iat || 0));
  const latestSession = validSessions[0];

  console.log('appointments.getPhoneNumberFromCookie: phoneNumber (masked):', maskPhone(latestSession.phoneNumber), 'from session iat:', latestSession.iat);
  return latestSession.phoneNumber;
}

export async function getMyAppointmentsForMiniApp() {
  const phoneFromCookie = await getPhoneNumberFromCookie();
  
  if (!phoneFromCookie) {
    return [];
  }
  console.log('getMyAppointmentsForMiniApp: phoneFromCookie (masked):', maskPhone(phoneFromCookie));
  const appointments = await getMyAppointmentsByPhone(phoneFromCookie);
  if (!appointments) {
    return [];
  }
  return appointments;
}

// Never return the code to the caller: it must only reach the user via SMS,
// otherwise anyone can verify as any phone number.
export async function generateAndSendOtp(phone: string): Promise<{ success: boolean; message: string }> {
  if (!phone) {
    return { success: false, message: 'Invalid phone number.' };
  }
  const fullPhone = normalizePhoneNumber(phone);
  if (!isValidEthiopianMobile(fullPhone)) {
    return { success: false, message: 'Please enter a valid Ethiopian mobile number.' };
  }
  try {
    return await requestOtp(fullPhone);
  } catch (error) {
    console.error('OTP generation failed:', error);
    return { success: false, message: 'Could not send OTP. Please try again.' };
  }
}

export async function verifyOtpAndGetPatient(phone: string, code: string): Promise<{ success: boolean; message: string; patient?: Patient | null;}> {
  if (!phone) {
    return { success: false, message: 'Invalid phone number format for verification.' };
  }
  const fullPhone = normalizePhoneNumber(phone);
  try {
    if (!(await allowOtpVerifyAttempt())) {
      return { success: false, message: 'Too many attempts. Please try again later.' };
    }
    const result = await verifyAndConsumeOtp(fullPhone, code);
    if (!result.success) {
      return { success: false, message: result.message };
    }

    await adoptLegacyPatientPhone(fullPhone);
    let patient = await prisma.patient.findUnique({ where: { phone: fullPhone } });
    if (!patient) {
      patient = await prisma.patient.create({ data: { phone: fullPhone, name: `Patient ${phone.substring(5)}` } });
    }

    const mappedPatient = patient
      ? ({ ...patient, gender: patient.gender === 'male' ? 'male' : patient.gender === 'female' ? 'female' : null } as Patient)
      : null;

    if (mappedPatient) {
        const sessionToken = createPatientSessionToken(mappedPatient);
        const cookieStore = await cookies();
        cookieStore.set('nib-tena-patient-session', sessionToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 15 * 60 // 15 minutes
        });
    }

    return { success: true, message: 'Verification successful.', patient: mappedPatient };
  } catch (error) {
    console.error('OTP verification failed:', error);
    return { success: false, message: 'An error occurred during verification.' };
  }
}

export async function logoutPatient() {
  const cookieStore = await cookies();
  cookieStore.delete('nib-tena-patient-session');
  return { success: true };
}
