'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Shield } from 'lucide-react';
import { StaffLoginPage } from '@/components/staff-portal/auth-page';
import { useToast } from '@/hooks/use-toast';

export default function SuperAdminLoginPage() {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/super-admin';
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
            role: 'superadmin',
            callbackUrl
        });

        if (!result) {
            setError('Sign-in failed. Please try again.');
        } else if (result?.error) {
              const errStr = typeof result.error === 'string' ? result.error.toLowerCase() : '';
              const isFriendlyLock =
                 errStr.includes('temporarily locked') ||
                 errStr.includes('too many failed login attempts');
              const message = isFriendlyLock ? result.error : 'Invalid email or password. Please try again.';
              // Show inline error only; do not trigger a destructive toast for auth failures.
              setError(message);
        } else if (result?.url) {
            toast({
                title: 'Login Successful',
                description: 'Redirecting to your dashboard...',
            });
            router.push(result.url);
        }
    }

  return (
    <StaffLoginPage
      icon={Shield}
      title="Admin Portal"
      description="Global platform management access."
      emailPlaceholder="super@NibAppointment.com"
      error={error}
      onSubmit={handleSubmit}
    />
  );
}
