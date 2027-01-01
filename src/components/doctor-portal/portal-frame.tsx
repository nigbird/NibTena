'use client';

import { useContext } from 'react';
import { CalendarDays, ClipboardList, LayoutGrid } from 'lucide-react';
import { StaffFrame, type StaffNavLink } from '@/components/staff-portal/frame';
import { revokeThenSignOut } from '@/lib/auth-client';
import { DoctorPortalContext } from './doctor-portal-context';
import HospitalSwitcher from './hospital-switcher';

const navLinks: StaffNavLink[] = [
  { href: '/doctor-portal', label: 'Dashboard', icon: LayoutGrid },
  { href: '/doctor-portal/appointments', label: 'My Appointments', icon: ClipboardList },
  { href: '/doctor-portal/schedule', label: 'My Schedule', icon: CalendarDays },
];

export function DoctorPortalFrame({ children }: { children: React.ReactNode }) {
  const { doctor } = useContext(DoctorPortalContext);

  return (
    <StaffFrame
      home="/doctor-portal"
      links={navLinks}
      account={
        doctor
          ? {
              name: doctor.name,
              detail: doctor.specialty,
              imageUrl: doctor.imageUrl,
              profileHref: '/doctor-portal/profile',
              onSignOut: () => revokeThenSignOut({ callbackUrl: '/doctor-portal/login' }),
            }
          : undefined
      }
      tools={<HospitalSwitcher />}
    >
      {children}
    </StaffFrame>
  );
}
