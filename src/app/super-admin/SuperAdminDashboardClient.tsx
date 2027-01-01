'use client';

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Hospital } from 'lucide-react';
import { EmptyState } from '@/components/patient-portal/ui';
import { DashboardCard, StatusBreakdown, chartColors, chartTooltipStyle } from '@/components/staff-portal/dashboard';
import { cn } from '@/lib/utils';

interface SuperAdminDashboardClientProps {
  chartData: { name: string; doctors: number; appointments: number }[];
  appointmentStatusData: { name: string; value: number }[];
}

const tick = { fontSize: 11, fill: chartColors.text };

/** First word of a hospital's name, short enough to fit under its bars. */
const shortName = (name: string) => {
  const first = name.split(' ')[0];
  return first.length > 9 ? `${first.slice(0, 8)}…` : first;
};

export default function SuperAdminDashboardClient({ chartData, appointmentStatusData }: SuperAdminDashboardClientProps) {
  return (
    <div className="grid gap-4 lg:gap-6 xl:grid-cols-3">
      <DashboardCard
        title="Hospital activity"
        description="Doctors and appointments at each hospital."
        className="xl:col-span-2"
      >
        {chartData.length === 0 ? (
          <EmptyState icon={Hospital} title="No hospitals yet" description="Activity shows here once a hospital is added." />
        ) : (
          // With many hospitals the chart scrolls sideways on phones, so every name stays readable.
          <div className="-mx-1 overflow-x-auto px-1">
            <div className={cn('h-[300px]', chartData.length > 5 && 'min-w-[620px]')}>
              <ResponsiveContainer width="100%" height="100%" className="h-full">
                <BarChart data={chartData} barGap={2} maxBarSize={20} margin={{ top: 5, right: 20, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={chartColors.grid} />
                  <XAxis dataKey="name" tickFormatter={shortName} tick={tick} tickLine={false} axisLine={false} interval={0} />
                  <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'hsl(43 90% 70% / 0.18)' }} />
                  <Legend
                    verticalAlign="top"
                    align="left"
                    iconType="circle"
                    iconSize={9}
                    height={36}
                    wrapperStyle={{ paddingLeft: 18 }}
                    formatter={value => <span className="text-sm text-foreground">{value}</span>}
                  />
                  <Bar dataKey="doctors" name="Doctors" fill={chartColors.brown} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="appointments" name="Appointments" fill={chartColors.gold} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </DashboardCard>
      <DashboardCard title="Appointment status" description="Across the platform. Confirmed includes rescheduled bookings.">
        <StatusBreakdown data={appointmentStatusData} />
      </DashboardCard>
    </div>
  );
}
