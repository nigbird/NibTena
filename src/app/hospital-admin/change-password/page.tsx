'use client';

import { useActionState, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { StaffChangePasswordPage } from '@/components/staff-portal/auth-page';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { useToast } from '@/hooks/use-toast';
import { revokeThenSignOut } from '@/lib/auth-client';
import { updateHospitalUserPasswordFirstLogin, type PasswordChangeState } from '../profile/actions';

export default function HospitalChangePasswordPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const csrfToken = useCsrfToken();
  const [formKey, setFormKey] = useState(Date.now());

  const userId = session?.user?.id ? Number(session.user.id) : null;
  const passwordInitialState: PasswordChangeState = { message: null, errors: {} };
  const updatePasswordAction = userId ? updateHospitalUserPasswordFirstLogin.bind(null, userId) : null;
  const [passwordState, dispatchPassword] = useActionState(
    updatePasswordAction || (async () => passwordInitialState),
    passwordInitialState
  );

  useEffect(() => {
    if (passwordState.success) {
      toast({ title: 'Password Updated', description: passwordState.message });
      setFormKey(Date.now());
      setTimeout(() => revokeThenSignOut({ callbackUrl: '/hospital-admin/login' }), 1500);
    } else if (passwordState.message) {
      toast({ variant: 'destructive', title: 'Update Failed', description: passwordState.message });
    }
  }, [passwordState, toast]);

  return (
    <StaffChangePasswordPage
      description="For security reasons, you must set a new password before accessing the dashboard."
      notice="This account is using a temporary password. Update it now to continue."
      formKey={formKey}
      formAction={dispatchPassword}
      csrfToken={csrfToken}
      errors={passwordState.errors}
      onBackToLogin={() => revokeThenSignOut({ callbackUrl: '/hospital-admin/login' })}
    />
  );
}
