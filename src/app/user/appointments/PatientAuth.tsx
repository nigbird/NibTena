'use client';

import { useState, useTransition } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { ArrowRight, Loader2, Lock, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { generateAndSendOtp } from './actions';
import { AuthShell, PhoneField } from '@/components/patient-portal/auth';
import { ctaClass } from '@/components/patient-portal/ui';
import { isValidEthiopianMobile, toCanonicalPhone } from '@/lib/phone';
import { cn } from '@/lib/utils';

export default function PatientAuth() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string>();

  const isValid = isValidEthiopianMobile(phone);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValid) {
      setError(phone.length < 9 ? 'Enter your 9-digit mobile number.' : 'Mobile numbers start with 9 or 7.');
      return;
    }
    const canonical = toCanonicalPhone(phone);

    startTransition(async () => {
      const result = await generateAndSendOtp(canonical);
      if (!result.success) {
        setError(result.message);
        return;
      }
      toast({ title: 'Code sent', description: 'Check your messages for a 6-digit code.' });
      const params = new URLSearchParams(searchParams);
      params.set('phone', canonical);
      // Send people back to the page that asked them to sign in, except the
      // profile page, which would just show the sign-in form again.
      params.set('redirectUrl', pathname && pathname.startsWith('/user/profile') ? '/user' : pathname || '/user');
      router.push(`/user/verify/otp?${params.toString()}`);
    });
  };

  return (
    <AuthShell
      icon={Smartphone}
      title="Sign in"
      description="Enter your mobile number. We'll text you a 6-digit code."
      footer="New here? Your account is created automatically."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="phone" className="sr-only">
            Mobile number
          </Label>
          <PhoneField
            id="phone"
            name="phone"
            placeholder="9XX XXX XXX"
            value={phone}
            onValueChange={value => {
              setPhone(value);
              setError(undefined);
            }}
            valid={isValid}
            error={error}
            disabled={isPending}
            autoFocus
          />
        </div>
        <Button type="submit" variant="brand" className={cn(ctaClass, 'group h-12 w-full rounded-2xl text-base')} disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending code…
            </>
          ) : (
            <>
              Send code <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </Button>
      </form>
    </AuthShell>
  );
}
