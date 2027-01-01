'use client';

import { useActionState, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { StaffChangePasswordPage } from '@/components/staff-portal/auth-page';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { useToast } from '@/hooks/use-toast';
import { revokeThenSignOut } from '@/lib/auth-client';
import { updateSuperAdminPassword, type PasswordChangeState } from './actions';

export default function SuperAdminChangePasswordPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [formKey, setFormKey] = useState(Date.now());
  const csrfToken = useCsrfToken();

  const userId = session?.user?.id ? Number(session.user.id) : null;
  const passwordInitialState: PasswordChangeState = { message: null, errors: {} };
  const updatePasswordAction = userId ? updateSuperAdminPassword.bind(null, userId) : null;
  const [passwordState, dispatchPassword] = useActionState(
    updatePasswordAction || (async () => passwordInitialState),
    passwordInitialState
  );

  useEffect(() => {
    if (passwordState.success) {
      toast({ title: 'Password Updated', description: passwordState.message });
      setFormKey(Date.now());
      setTimeout(() => revokeThenSignOut({ callbackUrl: '/super-admin/login' }), 1500);
    } else if (passwordState.message) {
      toast({ variant: 'destructive', title: 'Update Failed', description: passwordState.message });
    }
  }, [passwordState, toast]);

  return (
    <StaffChangePasswordPage
      description="Update your password to keep your account secure."
      formKey={formKey}
      formAction={dispatchPassword}
      csrfToken={csrfToken}
      errors={passwordState.errors}
      onBackToLogin={() => revokeThenSignOut({ callbackUrl: '/super-admin/login' })}
    />
  );
}
