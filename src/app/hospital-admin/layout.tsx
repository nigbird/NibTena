
'use client';

import { HospitalAdminFrame } from '@/components/hospital-admin/portal-frame';
import { StaffBackdrop, StaffLoading } from '@/components/staff-portal/frame';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function HospitalAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const isLoginPage = pathname === '/hospital-admin/login';
  const isChangePasswordPage = pathname === '/hospital-admin/change-password';
  const router = useRouter();

  useEffect(() => {
    if (!isLoginPage && !isChangePasswordPage && status === 'unauthenticated') {
      router.push('/hospital-admin/login');
    }
  }, [isLoginPage, isChangePasswordPage, status, router]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (status === 'loading') {
    return <StaffLoading />;
  }
  if (status === 'unauthenticated') {
    return null;
  }

  if (isChangePasswordPage) {
    return <>{children}</>;
  }

  const mustChangePassword = (session?.user as any)?.mustChangePassword === true;
  if (mustChangePassword) {
    return (
      <StaffBackdrop>
        <main className="flex flex-col gap-4 p-4 lg:gap-6 lg:p-6">{children}</main>
      </StaffBackdrop>
    );
  }

  return <HospitalAdminFrame>{children}</HospitalAdminFrame>;
}
