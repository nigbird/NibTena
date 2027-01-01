'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthShell, FieldError } from '@/components/patient-portal/auth';
import { HexBackdrop } from '@/components/patient-portal/hex-backdrop';
import { ctaClass, fieldClass } from '@/components/patient-portal/ui';
import { cn } from '@/lib/utils';

// Sign-in and password screens for the staff portals. Same card, background
// and gold button as the patient sign-in; each page keeps its own auth logic.

/** Whole page: just the centred card on the honeycomb. */
export function StaffAuthPage(props: Omit<React.ComponentProps<typeof AuthShell>, 'className'>) {
  return (
    <main className="relative isolate">
      <HexBackdrop />
      <AuthShell {...props} className="min-h-[100dvh] md:min-h-[100dvh]" />
    </main>
  );
}

export const TextField = ({ label, id, className, ...props }: { label: string; id: string } & React.ComponentProps<'input'>) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} name={id} className={cn(fieldClass, className)} {...props} />
  </div>
);

/** Password input with a show/hide button. `action` sits on the right of the label. */
export function PasswordField({
  label,
  id,
  error,
  action,
  ...props
}: { label: string; id: string; error?: string; action?: React.ReactNode } & React.ComponentProps<'input'>) {
  const [visible, setVisible] = React.useState(false);
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      <div className="relative">
        <Input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          required
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className={cn(fieldClass, 'pr-12', error && 'border-destructive')}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-1 my-auto flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-secondary/40"
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

export function FormMessage({ tone = 'error', children }: { tone?: 'error' | 'success'; children?: React.ReactNode }) {
  if (!children) return null;
  const Icon = tone === 'error' ? AlertCircle : CheckCircle2;
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
        tone === 'error' ? 'bg-destructive/10 text-[hsl(0_65%_42%)]' : 'bg-emerald-50 text-emerald-800'
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" /> <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}

/** Full-width gold button. Shows the spinner while its form's action runs, or while `busy`. */
export function SubmitButton({ busy, busyLabel, children }: { busy?: boolean; busyLabel: string; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  const waiting = pending || busy;
  return (
    <Button type="submit" variant="brand" className={cn(ctaClass, 'w-full')} disabled={waiting}>
      {waiting ? (
        <>
          <Loader2 className="animate-spin" /> {busyLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/** Email and password sign-in, used by all three staff portals. */
export function StaffLoginPage({
  emailPlaceholder,
  error,
  onSubmit,
  ...shell
}: {
  emailPlaceholder: string;
  error: string | null;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
} & Pick<React.ComponentProps<typeof AuthShell>, 'icon' | 'title' | 'description'>) {
  const [busy, setBusy] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    setBusy(true);
    try {
      await onSubmit(event);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StaffAuthPage {...shell}>
      <form onSubmit={handleSubmit} className="grid gap-4">
        <TextField id="email" label="Email" type="email" placeholder={emailPlaceholder} autoComplete="username" required />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          action={
            <Link href="/forgot-password" prefetch={false} className="text-sm font-semibold text-secondary hover:underline">
              Forgot password?
            </Link>
          }
        />
        <FormMessage>{error}</FormMessage>
        <SubmitButton busy={busy} busyLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>
    </StaffAuthPage>
  );
}

/** Setting a new password while signed in, used by all three staff portals. */
export function StaffChangePasswordPage({
  description,
  notice,
  formKey,
  formAction,
  csrfToken,
  errors,
  onBackToLogin,
}: {
  description: string;
  notice?: string;
  /** Changes after a successful save, to clear the fields. */
  formKey: React.Key;
  formAction: (formData: FormData) => void;
  csrfToken: string;
  errors?: { newPassword?: string[]; confirmPassword?: string[] };
  onBackToLogin: () => void;
}) {
  return (
    <StaffAuthPage
      icon={KeyRound}
      title="Change password"
      description={description}
      footer="You will be signed out after a successful change."
    >
      <form action={formAction} key={formKey} className="grid gap-4">
        <input type="hidden" name="_csrf" value={csrfToken} />
        {notice && <p className="rounded-xl bg-[hsl(43_90%_70%/0.25)] px-3 py-2.5 text-sm text-[hsl(28_45%_16%)]">{notice}</p>}
        <PasswordField id="newPassword" label="New password" autoComplete="new-password" error={errors?.newPassword?.[0]} />
        <PasswordField
          id="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          error={errors?.confirmPassword?.[0]}
        />
        <SubmitButton busyLabel="Updating…">Update password</SubmitButton>
        <Button type="button" variant="ghost" className="h-11 rounded-2xl" onClick={onBackToLogin}>
          Back to sign in
        </Button>
      </form>
    </StaffAuthPage>
  );
}
