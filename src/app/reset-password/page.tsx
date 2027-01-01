'use client';

import { useActionState, useState, Suspense, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle, KeyRound } from 'lucide-react';
import { AuthLoading } from '@/components/patient-portal/auth';
import { ctaClass } from '@/components/patient-portal/ui';
import { FormMessage, PasswordField, StaffAuthPage, SubmitButton } from '@/components/staff-portal/auth-page';
import { Button } from '@/components/ui/button';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { cn } from '@/lib/utils';
import { resetPassword, type ResetPasswordState } from './actions';

function ResetPasswordForm({ onStateChange }: { onStateChange: (state: ResetPasswordState) => void }) {
  const searchParams = useSearchParams();
  const [persistedToken, setPersistedToken] = useState<string | null>(null);

  useEffect(() => {
    // 1. Try reading token from the URL search parameters or fragment
    let token = searchParams.get('token');
    if (!token && typeof window !== 'undefined') {
      try {
        const sp = new URLSearchParams(window.location.search);
        token = sp.get('token') || token;
        if (!token && window.location.hash) {
          const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          token = h.get('token') || token;
        }
      } catch (e) {
        // ignore
      }
    }
    
    // 2. If token is found, save it in state AND sessionStorage so it survives refreshes
    if (token) {
      setPersistedToken(token);
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('reset_token', token);
      }
    } 
    // 3. If token is NOT in URL, check if we have one saved in sessionStorage
    else if (typeof window !== 'undefined') {
      const savedToken = window.sessionStorage.getItem('reset_token');
      if (savedToken) {
        setPersistedToken(savedToken);
      }
    }
  }, [searchParams]);

  const initialState: ResetPasswordState = { success: false, message: null };
  const resetPasswordWithToken = resetPassword.bind(null, persistedToken || '');
  const [state, formAction] = useActionState(resetPasswordWithToken, initialState);
  const csrfToken = useCsrfToken();
  const [isClient, setIsClient] = useState(false);
  
  useEffect(() => {
    onStateChange(state);
  }, [state, onStateChange]);

  useEffect(() => {
    setIsClient(true);
  }, []);

  // remove token from URL and history to avoid leaking it in Referer or browser history
  useEffect(() => {
    if (isClient && persistedToken) {
      try {
        console.debug('[reset-password] token present (client) - removing from URL for safety', persistedToken?.slice?.(0,8));
        const u = new URL(window.location.href);
        if (u.searchParams.has('token')) {
          u.searchParams.delete('token');
          // Also clear token if present in hash
          if (u.hash) {
            const h = new URLSearchParams(u.hash.replace(/^#/, ''));
            if (h.has('token')) {
              h.delete('token');
              u.hash = h.toString() ? `#${h.toString()}` : '';
            }
          }
          window.history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
        }
      } catch (e) {
        // ignore
      }
    }
  }, [isClient, persistedToken]);

  // Clean up sessionStorage after successful reset
  useEffect(() => {
    if (state.success && typeof window !== 'undefined') {
      window.sessionStorage.removeItem('reset_token');
    }
  }, [state.success]);

  if (!isClient) {
    return <AuthLoading />;
  }

  if (!persistedToken) {
    return (
      <div className="grid gap-4">
        <FormMessage>The password reset link is missing or invalid.</FormMessage>
        <Button asChild variant="brand" className={cn(ctaClass, 'w-full')}>
          <Link href="/forgot-password">Request new link</Link>
        </Button>
      </div>
    );
  }

  if (state.success) {
    return (
      <div className="grid gap-4">
        <FormMessage tone="success">{state.message}</FormMessage>
        <Button asChild variant="brand" className={cn(ctaClass, 'w-full')}>
          <Link href={state.redirectUrl || '/'}>Proceed to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="_csrf" value={csrfToken} />
      <PasswordField id="newPassword" label="New password" autoComplete="new-password" error={state.errors?.newPassword?.[0]} />
      <PasswordField
        id="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        error={state.errors?.confirmPassword?.[0]}
      />
      <FormMessage>{state.message}</FormMessage>
      <SubmitButton busyLabel="Resetting…">Reset password</SubmitButton>
    </form>
  );
}

export default function ResetPasswordPage() {
  const [formState, setFormState] = useState<ResetPasswordState>({ success: false, message: null });
  const router = useRouter();

  useEffect(() => {
    if (formState.success) {
      const destination = formState.redirectUrl || '/';
      const t = setTimeout(() => {
        router.push(destination);
      }, 1200);
      return () => clearTimeout(t);
    }
  }, [formState, router]);

  return (
    <StaffAuthPage
      icon={formState.success ? CheckCircle : KeyRound}
      tone={formState.success ? 'success' : 'brand'}
      title={formState.success ? 'Password reset' : 'Reset your password'}
      description={formState.success ? undefined : 'Enter and confirm your new password below.'}
    >
      <Suspense fallback={<AuthLoading />}>
        <ResetPasswordForm onStateChange={setFormState} />
      </Suspense>
    </StaffAuthPage>
  );
}
