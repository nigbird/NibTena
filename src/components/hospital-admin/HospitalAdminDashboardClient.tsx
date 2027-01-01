
'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Banknote, BriefcaseMedical, Calendar, Stethoscope, Users } from 'lucide-react';
import { EmptyState } from '@/components/patient-portal/ui';
import { DashboardCard, StatCard, StatusBreakdown, chartColors, chartTooltipStyle } from '@/components/staff-portal/dashboard';
import type { Appointment, Doctor, Patient } from '@/lib/definitions';
import { useMemo, useState } from 'react';
import { addDays, format, parseISO, startOfDay } from 'date-fns';
import { countsAsRevenue } from '@/lib/payment-display';

const tick = { fontSize: 12, fill: chartColors.text };

interface HospitalAdminDashboardClientProps {
    initialReportData: {
        appointments: (Appointment & { patient: Patient, doctor: Doctor | null })[],
        doctors: Doctor[],
    };
    todaysCount: number;
    appointmentStatusData: { name: string; value: number }[];
}

export function HospitalAdminDashboardClient({ initialReportData, todaysCount, appointmentStatusData }: HospitalAdminDashboardClientProps) {
    
    const [reportData] = useState(initialReportData);

    const filteredData = useMemo(() => {
        if (!reportData) return null;
        
        const filteredAppointments = reportData.appointments;

        const totalRevenue = filteredAppointments
            .filter((a) => countsAsRevenue(a.status) && a.doctor)
            .reduce((sum, a) => {
                if (!a.doctor) return sum; // Guard against null doctor
                return sum + (a.doctor.consultationFee || 0);
            }, 0);

        const appointmentsTrendData = (() => {
            const dateRange = {
                from: startOfDay(addDays(new Date(), -29)),
                to: startOfDay(new Date()),
            };
            const trendData: { [key: string]: number } = {};
            let currentDate = new Date(dateRange.from);
            while (currentDate <= dateRange.to) {
                trendData[format(currentDate, 'yyyy-MM-dd')] = 0;
                currentDate = addDays(currentDate, 1);
            }
            filteredAppointments.forEach((appt) => {
                const dateStr = format(new Date(appt.createdAt), 'yyyy-MM-dd');
                if (trendData[dateStr] !== undefined) trendData[dateStr]++;
            });
            return Object.entries(trendData).map(([date, count]) => ({ date: format(parseISO(date), 'MMM d'), count }));
        })();

        const doctorRevenueData = (() => {
            const revenueByDoctor: { [key: number]: { name: string, revenue: number, appointments: number } } = {};
             reportData.doctors.forEach((doc: Doctor) => {
              revenueByDoctor[doc.id] = { name: doc.name.replace('Dr. ', ''), revenue: 0, appointments: 0 };
            });
            filteredAppointments
                .filter((a) => countsAsRevenue(a.status) && a.doctor)
                .forEach((appt) => {
                    if (appt.doctor && revenueByDoctor[appt.doctorId]) {
                        revenueByDoctor[appt.doctorId].revenue += appt.doctor.consultationFee || 0;
                        revenueByDoctor[appt.doctorId].appointments++;
                    }
                });
            return Object.values(revenueByDoctor).filter(r => r.revenue > 0).sort((a,b) => b.revenue - a.revenue);
        })();
        
        const uniquePatientIds = new Set<number>();
        filteredAppointments.forEach(a => {
          if (a.patient && typeof a.patient.id === 'number') uniquePatientIds.add(a.patient.id as number);
        });

        return {
          totalPatients: uniquePatientIds.size,
          cancelledAppointments: filteredAppointments.filter((a) => a.status === 'cancelled').length,
          rescheduledAppointments: filteredAppointments.filter((a) => a.status === 'rescheduled').length,
          totalRevenue: totalRevenue,
          appointmentsTrendData,
          doctorRevenueData,
        };

  }, [reportData]);

    const doctorRevenue = filteredData?.doctorRevenueData ?? [];

    return (
        <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6 2xl:grid-cols-5">
                <StatCard className="lg:col-span-2 2xl:col-span-1" label="Today's appointments" value={todaysCount} hint="scheduled for today" icon={Calendar} href="/hospital-admin/queue" />
                <StatCard className="lg:col-span-2 2xl:col-span-1" label="Total appointments" value={reportData.appointments.length} hint="upcoming and past" icon={BriefcaseMedical} href="/hospital-admin/appointments" />
                <StatCard className="lg:col-span-2 2xl:col-span-1" label="Total doctors" value={reportData.doctors.length} hint="at this hospital" icon={Stethoscope} href="/hospital-admin/doctors" />
                <StatCard className="lg:col-span-3 2xl:col-span-1" label="Total patients" value={filteredData?.totalPatients} hint="booked an appointment" icon={Users} />
                <StatCard className="col-span-2 lg:col-span-3 2xl:col-span-1" label="Total revenue" value={`${(filteredData?.totalRevenue ?? 0).toLocaleString()} ETB`} hint="from paid appointments" icon={Banknote} />
            </div>

            <div className="grid gap-4 lg:gap-6 xl:grid-cols-3">
                <DashboardCard title="Appointments trend" description="New bookings made each day, last 30 days." className="xl:col-span-2">
                    <div className="h-[280px]">
                        <ResponsiveContainer width="100%" height="100%" className="h-full">
                            <AreaChart data={filteredData?.appointmentsTrendData} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                                <CartesianGrid vertical={false} stroke={chartColors.grid} />
                                <XAxis dataKey="date" tick={tick} tickLine={false} axisLine={false} minTickGap={28} />
                                <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
                                <Tooltip contentStyle={chartTooltipStyle} cursor={{ stroke: 'hsl(30 20% 75%)' }} />
                                <Area type="monotone" dataKey="count" name="Appointments" stroke={chartColors.gold} strokeWidth={2} fill={chartColors.gold} fillOpacity={0.1} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </DashboardCard>
                <DashboardCard title="Appointment status" description="Confirmed includes rescheduled bookings.">
                    <StatusBreakdown data={appointmentStatusData} />
                </DashboardCard>
            </div>

            <DashboardCard title="Doctor revenue" description="Revenue from each doctor's paid appointments.">
                {doctorRevenue.length === 0 ? (
                    <EmptyState icon={Banknote} title="No revenue yet" description="Paid appointments will show here, by doctor." />
                ) : (
                    <div className="h-[300px]">
                        <ResponsiveContainer width="100%" height="100%" className="h-full">
                            <BarChart data={doctorRevenue} layout="vertical" maxBarSize={22} margin={{ left: 10, right: 30, top: 5, bottom: 5 }}>
                                <CartesianGrid horizontal={false} stroke={chartColors.grid} />
                                <XAxis type="number" tickFormatter={(value: number) => value.toLocaleString()} tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
                                <YAxis type="category" dataKey="name" tick={tick} tickLine={false} axisLine={false} width={110} interval={0} />
                                <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'hsl(43 90% 70% / 0.18)' }} formatter={(value: number) => `${value.toLocaleString()} ETB`} />
                                <Bar dataKey="revenue" name="Total revenue" fill={chartColors.gold} radius={[0, 4, 4, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </DashboardCard>
        </>
    );
}
