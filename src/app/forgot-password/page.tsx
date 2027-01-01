'use client';

import { useActionState } from 'react';
import { KeyRound, MailCheck } from 'lucide-react';
import { FormMessage, StaffAuthPage, SubmitButton, TextField } from '@/components/staff-portal/auth-page';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { requestPasswordReset } from './actions';
import type { RequestResetState } from './actions';

export default function ForgotPasswordPage() {
  const initialState: RequestResetState = { success: false, message: null };
  const [state, formAction] = useActionState(requestPasswordReset, initialState);
  const csrfToken = useCsrfToken();

  if (state.success) {
    return <StaffAuthPage icon={MailCheck} tone="success" title="Check your email" description={state.message} />;
  }

  return (
    <StaffAuthPage
      icon={KeyRound}
      title="Forgot password"
      description="Enter your email and we'll send you a link to reset your password."
    >
      <form action={formAction} className="grid gap-4">
        <input type="hidden" name="_csrf" value={csrfToken} />
        <TextField id="email" label="Email address" type="email" placeholder="you@example.com" autoComplete="username" required />
        <FormMessage>{state.message}</FormMessage>
        <SubmitButton busyLabel="Sending…">Send reset link</SubmitButton>
      </form>
    </StaffAuthPage>
  );
}
