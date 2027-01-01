
'use client';

import { SuperAdminFrame } from '@/components/super-admin/portal-frame';
// layout for super-admin
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/super-admin/login';
  const isChangePasswordPage = pathname === '/super-admin/change-password';
  const { data: session, status } = useSession();
  const router = useRouter();

  // Redirect to login if session is unauthenticated (client-side safeguard)
  useEffect(() => {
    if (!isLoginPage && status === 'unauthenticated') {
      router.push('/super-admin/login');
    }
  }, [isLoginPage, status, router]);

  if (isLoginPage || isChangePasswordPage) {
    return <>{children}</>;
  }
  
  return <SuperAdminFrame>{children}</SuperAdminFrame>;
}
