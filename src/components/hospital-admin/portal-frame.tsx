'use client';

import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ClipboardPlus,
  LayoutGrid,
  LineChart,
  ListOrdered,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import { StaffFrame, type StaffNavLink } from '@/components/staff-portal/frame';
import { revokeThenSignOut } from '@/lib/auth-client';

// Each link shows when the user holds any one of its permissions.
const navLinks: (StaffNavLink & { permissions: string[] })[] = [
  { href: '/hospital-admin', label: 'Dashboard', icon: LayoutGrid, permissions: ['Dashboard:View'] },
  { href: '/hospital-admin/doctors', label: 'Doctors', icon: Users, permissions: ['Doctors:View'] },
  { href: '/hospital-admin/appointments', label: 'Appointments', icon: ClipboardPlus, permissions: ['Appointments:View'] },
  { href: '/hospital-admin/schedule', label: 'Schedule', icon: CalendarDays, permissions: ['Schedules:View'] },
  { href: '/hospital-admin/queue', label: 'Queue', icon: ListOrdered, permissions: ['Queue:View'] },
  { href: '/hospital-admin/reports', label: 'Reports', icon: LineChart, permissions: ['Reports:View'] },
  { href: '/hospital-admin/roles', label: 'Roles & Users', icon: Shield, permissions: ['Roles:View', 'Users:View'] },
  { href: '/hospital-admin/settings', label: 'Settings', icon: Settings, permissions: ['Settings:View', 'Settings:Update'] },
];

/** The signed-in hospital's name and photo; refreshed when its details are edited. */
function useHospitalDetails(hospitalId?: number) {
  const [details, setDetails] = useState<{ name: string | null; imageUrl: string | null }>({ name: null, imageUrl: null });

  useEffect(() => {
    if (!hospitalId) return;
    let mounted = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/hospital/${hospitalId}`);
        if (!res.ok) return;
        const data = await res.json();
        if (mounted) setDetails({ name: data?.name ?? null, imageUrl: data?.imageUrl ?? null });
      } catch {
        // Keep showing the name from the session.
      }
    };
    load();
    window.addEventListener('hospital-updated', load);
    return () => {
      mounted = false;
      window.removeEventListener('hospital-updated', load);
    };
  }, [hospitalId]);

  return details;
}

export function HospitalAdminFrame({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const user = (session as any)?.user;
  const hospital = useHospitalDetails(user?.hospitalId);
  const isAdmin = user?.isAdmin === true;
  const granted: string[] = user?.permissionKeys || [];
  const roleName = isAdmin ? 'Admin' : user?.roleName || 'Staff';

  return (
    <StaffFrame
      home="/hospital-admin"
      links={navLinks.filter(link => isAdmin || link.permissions.some(key => granted.includes(key)))}
      account={
        user
          ? {
              name: user.name || hospital.name || 'Hospital Admin',
              detail: hospital.name && hospital.name !== user.name ? `${roleName} · ${hospital.name}` : roleName,
              imageUrl: hospital.imageUrl ?? user.image,
              profileHref: '/hospital-admin/profile',
              onSignOut: () => revokeThenSignOut({ callbackUrl: '/hospital-admin/login' }),
            }
          : undefined
      }
    >
      {children}
    </StaffFrame>
  );
}
