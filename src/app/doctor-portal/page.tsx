
import { getVerifiedUser } from '@/lib/permissions';
import { redirect } from 'next/navigation';
import { Calendar, CalendarCheck2, Users } from 'lucide-react';
import { EmptyState, StatusPill } from '@/components/patient-portal/ui';
import { DashboardCard, PageHeading, StatCard } from '@/components/staff-portal/dashboard';
import { prisma } from '@/lib/prisma';
import { format } from 'date-fns';

export default async function DoctorPortalPage() {
    const user = await getVerifiedUser();
    if (!user || user.role !== 'doctor') {
        redirect('/doctor-portal/login');
    }
    const doctorId = user.id;

  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId }, select: { id: true, name: true } });

  const allAppointments = await prisma.appointment.findMany({
    where: { doctorId: doctorId },
    orderBy: {
      appointmentDate: 'asc',
    },
    include: {
        patient: true,
    }
  });

  const upcomingAppointments = allAppointments.filter(a => a.status === 'confirmed' || a.status === 'rescheduled');
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  
  const todaysAppointments = upcomingAppointments.filter(a => {
    const appointmentDate = new Date(a.appointmentDate);
    return format(appointmentDate, 'yyyy-MM-dd') === todayStr;
  });

  const uniquePatients = new Set(allAppointments.map(a => a.patient?.name));

  const stats = {
    upcoming: upcomingAppointments.length,
    todays: todaysAppointments.length,
    totalPatients: uniquePatients.size
  };
  
  const todaysUpcomingAppointments = allAppointments
    .filter(a => {
        const appointmentDate = new Date(a.appointmentDate);
        return format(appointmentDate, 'yyyy-MM-dd') === todayStr && (a.status === 'confirmed' || a.status === 'rescheduled');
    })
    .sort((a,b) => a.appointmentSlot.localeCompare(b.appointmentSlot));

  return (
    <>
      <PageHeading title={`Welcome, ${doctor?.name ?? 'Doctor'}`} subtitle="Here's a summary of your day." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Today's appointments" value={stats.todays} hint="scheduled for today" icon={Calendar} href="/doctor-portal/appointments" />
        <StatCard label="Total upcoming" value={stats.upcoming} hint="confirmed & rescheduled" icon={CalendarCheck2} href="/doctor-portal/appointments" />
        <StatCard className="col-span-2 lg:col-span-1" label="Total patients" value={stats.totalPatients} hint="in your appointment history" icon={Users} />
      </div>

      <DashboardCard title="Today's schedule" description="Your upcoming appointments for today.">
        {todaysUpcomingAppointments.length > 0 ? (
          <ul className="space-y-3">
            {todaysUpcomingAppointments.map(appointment => {
              const [time, period] = appointment.appointmentSlot.split(' ');
              return (
                <li key={appointment.id} className="flex items-center gap-4 rounded-2xl bg-background/70 p-3 ring-1 ring-black/[0.05]">
                  <div className="flex w-[72px] shrink-0 flex-col items-center justify-center rounded-xl bg-[hsl(43_90%_70%/0.3)] py-2 text-[hsl(28_45%_16%)]">
                    <span className="font-headline text-lg font-bold leading-tight">{time}</span>
                    {period && <span className="text-xs">{period}</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{appointment.patient.name}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      Age {appointment.patient.age}, {appointment.patient.gender}
                    </p>
                  </div>
                  <StatusPill tone={appointment.status === 'rescheduled' ? 'muted' : 'brand'} className="capitalize">
                    {appointment.status}
                  </StatusPill>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={Calendar} title="No appointments today" description="Your schedule is clear. Enjoy your day!" />
        )}
      </DashboardCard>
    </>
  );
}
