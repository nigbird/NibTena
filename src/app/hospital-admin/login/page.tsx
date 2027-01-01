'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Hospital } from 'lucide-react';
import { StaffLoginPage } from '@/components/staff-portal/auth-page';
import { useToast } from '@/hooks/use-toast';

export default function HospitalAdminLoginPage() {
    const { toast } = useToast();
    const router = useRouter();
    const searchParams = useSearchParams();
    const callbackUrl = searchParams.get('callbackUrl') || '/hospital-admin';
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        const formData = new FormData(event.currentTarget);
        const email = formData.get('email') as string;
        const password = formData.get('password') as string;

        const result = await signIn('credentials', {
            redirect: false,
            email,
            password,
            role: 'hospital',
            callbackUrl
        });

        if (!result) {
            setError('Sign-in failed. Please try again.');
        } else if (result?.error) {
            const errStr = typeof result.error === 'string' ? result.error.toLowerCase() : '';
            const isFriendlyLock =
                errStr.includes('temporarily locked') ||
                errStr.includes('too many failed login attempts');
            const message = isFriendlyLock ? result.error : 'Invalid email or password.';
            setError(message);
        } else if (result?.url) {
            toast({
                title: 'Login Successful',
                description: 'Redirecting to your portal...',
            });
            // Let the server-side middleware handle the final redirect based on permissions.
            // The middleware will send the user to the dashboard, their first allowed page, or their profile.
            router.push(result.url);
        }
    }

  return (
    <StaffLoginPage
      icon={Hospital}
      title="Hospital Admin Portal"
      description="Sign in to manage your hospital's operations."
      emailPlaceholder="admin@hospital.com"
      error={error}
      onSubmit={handleSubmit}
    />
  );
}
