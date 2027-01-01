
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getVerifiedUser, requireHospitalPermission } from '@/lib/permissions';
import { getPatientFromCookie } from '@/lib/session';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const appointmentId = searchParams.get('appointmentId');
    if (!appointmentId) {
      return NextResponse.json({ error: 'Appointment ID is required' }, { status: 400 });
    }

    // Patients sign in through the Super App or by OTP, which is separate from
    // the staff session.
    const [patient, user] = await Promise.all([getPatientFromCookie(), getVerifiedUser()]);
    if (!patient && !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const appointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        status: true,
        patientId: true,
        doctorId: true,
        hospitalId: true,
        appointmentDate: true,
        appointmentSlot: true,
        updatedAt: true
      }
    });

    if (!appointment) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // Ids are only comparable within one kind of account, and a hospital admin
    // is an admin of their own hospital only.
    const isPatient = patient?.id === appointment.patientId;
    const isDoctor = user?.role === 'doctor' && user.id === appointment.doctorId;
    const isStaff = !!user && (await requireHospitalPermission('Appointments:View', appointment.hospitalId));

    if (!(isPatient || isDoctor || isStaff)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json({
      id: appointment.id,
      status: appointment.status,
      patientId: appointment.patientId,
      doctorId: appointment.doctorId,
      appointmentDate: appointment.appointmentDate,
      appointmentSlot: appointment.appointmentSlot,
      updatedAt: appointment.updatedAt
    });
    
  } catch (error) {
    console.error('Error checking appointment status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
