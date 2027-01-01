
import { BriefcaseMedical, Hospital as HospitalIcon, Stethoscope, Users } from 'lucide-react';
import { PageHeading, StatCard } from '@/components/staff-portal/dashboard';
import { prisma } from '@/lib/prisma';
import SuperAdminDashboardClient from './SuperAdminDashboardClient';
import type { Appointment, Doctor, Hospital } from '@prisma/client';

export default async function SuperAdminDashboard() {
  const [hospitals, doctorsCount, appointments, patientsCount] = await Promise.all([
    prisma.hospital.findMany({
      select: {
        id: true,
        name: true,
        _count: { select: { doctors: true } }
      }
    }),
    prisma.doctor.count(),
    prisma.appointment.findMany({
      include: {
        hospital: { select: { id: true, name: true, _count: { select: { doctors: true } } } }
      }
    }),
    prisma.patient.count(),
  ]);

  const totalUsers = patientsCount + doctorsCount + hospitals.length;

  const hospitalStats: { [key: number]: { name: string; doctors: number; appointments: number } } = {};

  hospitals.forEach(h => {
    hospitalStats[h.id] = {
        name: h.name,
        doctors: h._count.doctors,
        appointments: 0
    }
  });

  appointments.forEach(a => {
      if (a.hospital && hospitalStats[a.hospitalId]) {
          hospitalStats[a.hospitalId].appointments++;
      }
  });
  
  const chartData = Object.values(hospitalStats);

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
      <PageHeading title="Admin Dashboard" subtitle="Global overview of the NibAppointment platform." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total hospitals" value={hospitals.length} hint="on the platform" icon={HospitalIcon} href="/super-admin/hospitals" />
        <StatCard label="Total doctors" value={doctorsCount} hint="registered" icon={Stethoscope} />
        <StatCard label="Total appointments" value={appointments.length} hint="booked system-wide" icon={BriefcaseMedical} />
        <StatCard label="Total users" value={totalUsers} hint="patients, doctors & admins" icon={Users} />
      </div>

      <SuperAdminDashboardClient chartData={chartData} appointmentStatusData={appointmentStatusData} />
    </>
  );
}
