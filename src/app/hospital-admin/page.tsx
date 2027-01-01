
import { getVerifiedUser } from '@/lib/permissions';
import { PageHeading } from '@/components/staff-portal/dashboard';
import { prisma } from '@/lib/prisma';
import { format, startOfDay, endOfDay } from 'date-fns';
import { HospitalAdminDashboardClient } from '@/components/hospital-admin/HospitalAdminDashboardClient';
import { redirect } from 'next/navigation';
import type { Appointment, Doctor } from '@/lib/definitions';

export default async function HospitalAdminDashboard() {
  const user = await getVerifiedUser();
  if (!user || !user.hospitalId) {
    redirect('/hospital-admin/login');
  }

  const hospitalId = user.hospitalId;

  // Enforce that the user has at least one hospital-level view permission or is an admin
  const { requireHospitalPermission } = await import('@/lib/permissions');
  const canView = user.isAdmin === true
    || await requireHospitalPermission('Appointments:View', hospitalId)
    || await requireHospitalPermission('Doctors:View', hospitalId)
    || await requireHospitalPermission('Users:View', hospitalId)
    || await requireHospitalPermission('Queue:View', hospitalId)
    || await requireHospitalPermission('Reports:View', hospitalId)
    || await requireHospitalPermission('Settings:View', hospitalId);

  if (!canView) {
    redirect('/hospital-admin/profile');
  }

  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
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
  });

  if (!hospital) {
    return <div>Hospital not found. Please log out and try again.</div>;
  }

  const doctors = await prisma.doctor.findMany({
    where: { hospitals: { some: { hospitalId } } },
    select: {
      id: true,
      name: true,
      specialty: true,
      imageUrl: true,
      contact: true,
      status: true,
    }
  });

  const appointments: (Appointment & { doctor: Doctor | null, patient: any })[] = await prisma.appointment.findMany({
    where: { hospitalId },
    include: {
        doctor: {
          select: {
            id: true,
            name: true,
            contact: true,
            specialty: true,
            imageUrl: true,
            status: true,
          }
        },
        patient: true,
    }
  });

  const today = new Date();
  const todaysAppointments = appointments.filter(
    (appointment) => format(new Date(appointment.appointmentDate), 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd')
  );

  const statusCounts = {
    'Confirmed': appointments.filter(a => a.status === 'confirmed' || a.status === 'rescheduled').length,
    'Completed': appointments.filter(a => a.status === 'completed').length,
    'Cancelled': appointments.filter(a => a.status === 'cancelled').length,
  };
  
  const appointmentStatusData = [
    { name: 'Confirmed', value: statusCounts['Confirmed'] },
    { name: 'Completed', value: statusCounts['Completed'] },
    { name: 'Cancelled', value: statusCounts['Cancelled'] },
  ];

  return (
    <>
      <PageHeading title="Dashboard" subtitle={`An overview of ${hospital.name}.`} />

      <HospitalAdminDashboardClient
        initialReportData={{
            appointments: appointments,
            doctors: doctors,
        }}
        todaysCount={todaysAppointments.length}
        appointmentStatusData={appointmentStatusData}
      />
    </>
  );
}
