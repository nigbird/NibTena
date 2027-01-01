
'use client';

import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { DoctorPortalFrame } from '@/components/doctor-portal/portal-frame';
import { StaffBackdrop, StaffLoading } from '@/components/staff-portal/frame';
import { DoctorPortalProvider } from '@/components/doctor-portal/doctor-portal-context';
import type { Doctor, Hospital } from '@/lib/definitions';
import { useEffect, useState } from 'react';

export default function DoctorPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [doctorData, setDoctorData] = useState<{ doctor: Doctor | null; doctorHospitals: Hospital[] }>({ doctor: null, doctorHospitals: [] });
  const [isLoadingData, setIsLoadingData] = useState(true);
  const isLoginPage = pathname === '/doctor-portal/login';
  const isChangePasswordPage = pathname === '/doctor-portal/change-password';
  const skipChrome = isLoginPage || isChangePasswordPage;

  // Redirect to login if session is unauthenticated
  useEffect(() => {
    if (!skipChrome && status === 'unauthenticated') {
      router.push('/doctor-portal/login');
    }
  }, [skipChrome, status, router]);

  // Redirect if session exists but doctor data load finished with no doctor
  useEffect(() => {
    if (status === 'authenticated' && !isLoadingData && !doctorData.doctor && !skipChrome) {
      router.push('/doctor-portal/login');
    }
  }, [status, isLoadingData, doctorData, skipChrome, router]);

  useEffect(() => {
    if (skipChrome) {
      setIsLoadingData(false);
      return;
    }
    if (session?.user?.id) {
      setIsLoadingData(true);
      fetch(`/api/doctor-data?id=${session.user.id}`)
        .then(res => {
            if (!res.ok) {
                // Throw an error to be caught by the catch block
                throw new Error('Failed to fetch doctor data');
            }
            return res.json();
        })
        .then(data => {
          setDoctorData(data);
          setIsLoadingData(false);
        })
        .catch(error => {
            console.error("Error fetching doctor data:", error);
            setIsLoadingData(false);
            // Optionally, handle the error state in the UI
        });
    } else if (status !== 'loading') {
      // If there's no session and not loading, we can stop loading
      setIsLoadingData(false);
    }
  }, [session, status, skipChrome]);

  if (skipChrome) {
    return <>{children}</>;
  }

  if (status === 'loading' || isLoadingData) {
    return <StaffLoading />;
  }

  if (!session || !doctorData.doctor) {
    // Session missing or doctor data not loaded yet — render nothing while
    // the other effects (above) handle redirects. Do NOT call hooks here.
    return null;
  }

  const mustChangePassword = (session?.user as any)?.mustChangePassword === true;
  if (mustChangePassword) {
    return (
      <DoctorPortalProvider doctor={doctorData.doctor} doctorHospitals={doctorData.doctorHospitals}>
        <StaffBackdrop>
          <main className="flex flex-col gap-4 p-4 lg:gap-6 lg:p-6">{children}</main>
        </StaffBackdrop>
      </DoctorPortalProvider>
    );
  }

  return (
    <DoctorPortalProvider
      doctor={doctorData.doctor}
      doctorHospitals={doctorData.doctorHospitals}
    >
      <DoctorPortalFrame>{children}</DoctorPortalFrame>
    </DoctorPortalProvider>
  );
}
