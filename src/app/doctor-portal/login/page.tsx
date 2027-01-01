'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Stethoscope } from 'lucide-react';
import { StaffLoginPage } from '@/components/staff-portal/auth-page';
import { useToast } from '@/hooks/use-toast';

export default function DoctorLoginPage() {
    const { toast } = useToast();
    const searchParams = useSearchParams();
    const callbackUrl = searchParams.get('callbackUrl') || '/doctor-portal';
    const [error, setError] = useState<string | null>(searchParams.get('error'));

    useEffect(() => {
        const initErr = searchParams.get('error');
        if (initErr) {
            const errStr = typeof initErr === 'string' ? initErr.toLowerCase() : '';
            const isFriendlyLock =
                errStr.includes('temporarily locked') ||
                errStr.includes('too many failed login attempts');
            const message = isFriendlyLock ? initErr : 'Invalid email or password. Please try again.';
            setError(message);
        }
    }, [searchParams]);
    
    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const email = formData.get('email') as string;
        const password = formData.get('password') as string;

        const result = await signIn('credentials', {
            redirect: false,
            email,
            password,
            role: 'doctor',
            callbackUrl,
        });
        if (!result) {
            setError('Sign-in failed. Please try again.');
        } else if (result?.error) {
            // Only surface a known friendly lockout message to users; otherwise show a generic inline error.
            const errStr = typeof result.error === 'string' ? result.error.toLowerCase() : '';
            const isFriendlyLock =
                errStr.includes('temporarily locked') ||
                errStr.includes('too many failed login attempts');
            const message = isFriendlyLock ? result.error : 'Invalid email or password. Please try again.';
            setError(message);
        } else if (result?.url) {
            toast({
                title: 'Login Successful',
                description: 'Redirecting to your dashboard...',
            });
            window.location.href = result.url;
        }
    }

  return (
    <StaffLoginPage
      icon={Stethoscope}
      title="Doctor Portal"
      description="Sign in to manage your appointments and schedule."
      emailPlaceholder="doctor@example.com"
      error={error}
      onSubmit={handleSubmit}
    />
  );
}
