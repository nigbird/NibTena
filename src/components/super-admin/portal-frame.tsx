'use client';

import { Bell, CircleUser, Hospital, LayoutGrid, LineChart, Mail } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { StaffFrame, type StaffNavLink } from '@/components/staff-portal/frame';
import { revokeThenSignOut } from '@/lib/auth-client';

type SuperAdminRole = 'maker' | 'checker' | 'both';

// `roles` lists who sees a link; links without it are for everyone.
const navLinks: (StaffNavLink & { roles?: SuperAdminRole[] })[] = [
  { href: '/super-admin', label: 'Dashboard', icon: LayoutGrid },
  { href: '/super-admin/hospitals', label: 'Hospitals', icon: Hospital, roles: ['maker', 'checker', 'both'] },
  { href: '/super-admin/hospital-approvals', label: 'Approvals', icon: Bell, roles: ['checker', 'both'] },
  { href: '/super-admin/create-super-admin', label: 'Users', icon: CircleUser, roles: ['both'] },
  { href: '/super-admin/email', label: 'Email', icon: Mail, roles: ['both'] },
  { href: '/super-admin/reports', label: 'Reports', icon: LineChart, roles: ['both'] },
];

const roleLabels: Record<SuperAdminRole, string> = {
  maker: 'Maker',
  checker: 'Checker',
  both: 'Admin (Maker + Checker)',
};

export function SuperAdminFrame({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const role = (session?.user as any)?.superAdminRole as SuperAdminRole | undefined;

  return (
    <StaffFrame
      home="/super-admin"
      links={navLinks.filter(link => !link.roles || (role && link.roles.includes(role)))}
      account={
        session
          ? {
              name: session.user?.name || 'Admin',
              detail: role ? roleLabels[role] : 'NibAppointment Platform',
              profileHref: '/super-admin/profile',
              onSignOut: () => revokeThenSignOut({ callbackUrl: '/super-admin/login' }),
            }
          : undefined
      }
    >
      {children}
    </StaffFrame>
  );
}
