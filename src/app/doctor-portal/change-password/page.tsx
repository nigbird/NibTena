'use client';

import { useActionState, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { StaffChangePasswordPage } from '@/components/staff-portal/auth-page';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { useToast } from '@/hooks/use-toast';
import { revokeThenSignOut } from '@/lib/auth-client';
import { updateDoctorPasswordFirstLogin, type PasswordChangeState } from '../profile/actions';

export default function DoctorChangePasswordPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [formKey, setFormKey] = useState(Date.now());
  const csrfToken = useCsrfToken();

  const doctorId = session?.user?.id ? Number(session.user.id) : null;
  const passwordInitialState: PasswordChangeState = { message: null, errors: {} };
  const updatePasswordAction = doctorId ? updateDoctorPasswordFirstLogin.bind(null, doctorId) : null;
  const [passwordState, dispatchPassword] = useActionState(
    updatePasswordAction || (async () => passwordInitialState),
    passwordInitialState
  );

  useEffect(() => {
    if (passwordState.success) {
      toast({ title: 'Password Updated', description: passwordState.message });
      setFormKey(Date.now());
      setTimeout(() => revokeThenSignOut({ callbackUrl: '/doctor-portal/login' }), 1500);
    } else if (passwordState.message) {
      toast({ variant: 'destructive', title: 'Update Failed', description: passwordState.message });
    }
  }, [passwordState, toast]);

  return (
    <StaffChangePasswordPage
      description="Update your password to secure your account and continue to the portal."
      notice="Complete this step to finish setting up your account."
      formKey={formKey}
      formAction={dispatchPassword}
      csrfToken={csrfToken}
      errors={passwordState.errors}
      onBackToLogin={() => revokeThenSignOut({ callbackUrl: '/doctor-portal/login' })}
    />
  );
}
