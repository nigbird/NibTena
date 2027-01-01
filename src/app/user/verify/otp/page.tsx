'use client';

import { Suspense, useState, useEffect, useTransition, useContext } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Clock, KeyRound, Loader2, Lock, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { AuthLoading, AuthShell, OtpField } from '@/components/patient-portal/auth';
import { ctaClass } from '@/components/patient-portal/ui';
import { cn } from '@/lib/utils';
import { formatPhone } from '@/lib/phone';
import { sameSitePath } from '@/lib/same-site-path';
import { initiateYagoutBooking } from '../../book/[doctorId]/yagout-actions';
import { verifyOtpAndGetPatient, generateAndSendOtp } from '@/app/user/appointments/actions';
import { PatientContext } from '@/context/PatientContext';
import { useCsrfToken } from '@/hooks/use-csrf-token';

const BOOKING_STEPS = ['Details', 'Verify', 'Payment'] as const;
const RESEND_SECONDS = 30;

function OtpForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const phone = searchParams.get('phone');
  const bookingDataString = searchParams.get('bookingData');
  const isBooking = !!bookingDataString;
  // Where the patient was before being asked to sign in; appointments by default.
  const redirectUrl = sameSitePath(searchParams.get('redirectUrl')) ?? '/user/appointments';

  const { setPatient } = useContext(PatientContext);
  const { toast } = useToast();
  const csrfToken = useCsrfToken();

  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [isVerifiedForBooking, setIsVerifiedForBooking] = useState(false);
  const [isVerifying, startVerification] = useTransition();
  const [isResending, startResend] = useTransition();
  const [isStartingPayment, startPayment] = useTransition();
  const [countdown, setCountdown] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (!phone) {
      router.push('/user/appointments');
      toast({ variant: 'destructive', title: 'Phone number is missing', description: 'Please sign in again.' });
    }
  }, [phone, router, toast]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleResend = () => {
    if (!phone) return;
    startResend(async () => {
      const result = await generateAndSendOtp(phone);
      if (result.success) {
        setCode('');
        setError(undefined);
        setCountdown(RESEND_SECONDS);
        toast({ title: 'New code sent', description: 'Check your messages for the latest code.' });
      } else {
        setError(result.message);
      }
    });
  };

  const verify = (enteredCode: string) => {
    if (!phone || enteredCode.length < 6 || isVerifying) return;
    setError(undefined);
    startVerification(async () => {
      const result = await verifyOtpAndGetPatient(phone, enteredCode);
      if (!result.success || !result.patient) {
        setCode('');
        setError(result.message === 'Invalid or expired OTP.' ? "That code didn't match or has expired. Try again." : result.message);
        return;
      }
      // Saves the patient to context (and localStorage) for the rest of the portal.
      setPatient(result.patient);
      if (isBooking) {
        setIsVerifiedForBooking(true);
      } else {
        toast({ title: 'Welcome back', description: 'You are now signed in.' });
        router.push(redirectUrl);
      }
    });
  };

  // Web booking: the server takes the patient from the session cookie set by
  // verifyOtpAndGetPatient, and the fee from the database, not from this payload.
  const handleProceedToPayment = () => {
    if (!bookingDataString) return;
    startPayment(async () => {
      let parsed: any;
      try {
        parsed = JSON.parse(bookingDataString);
      } catch {
        toast({ variant: 'destructive', title: 'Booking failed', description: 'Booking details are missing. Please start again.' });
        return;
      }
      const fd = new FormData();
      fd.set('_csrf', csrfToken);
      fd.set('bookingFor', parsed.bookingFor === 'someoneElse' ? 'someoneElse' : 'myself');
      fd.set('fullName', String(parsed.fullName ?? ''));
      fd.set('phone', String(parsed.phone ?? ''));
      fd.set('age', String(parsed.age ?? ''));
      fd.set('gender', String(parsed.gender ?? ''));
      fd.set('symptoms', String(parsed.symptoms ?? ''));
      fd.set('paymentPhone', String(parsed.paymentPhone ?? ''));

      const result = await initiateYagoutBooking(
        Number(parsed.doctorId),
        Number(parsed.hospitalId),
        String(parsed.appointmentSlot ?? ''),
        String(parsed.appointmentDate ?? ''),
        {},
        fd,
      );
      if (result.success && result.redirectTo) {
        router.push(result.redirectTo);
      } else {
        toast({ variant: 'destructive', title: 'Booking failed', description: result.message || 'Could not start the payment.' });
      }
    });
  };

  if (isVerifiedForBooking) {
    return (
      <AuthShell
        icon={CheckCircle2}
        tone="success"
        steps={BOOKING_STEPS}
        currentStep={2}
        title="You're verified"
        description="One last step: pay the consultation fee to confirm your appointment."
        footer={
          <p className="flex items-center gap-2 text-xs">
            <Lock className="h-3.5 w-3.5 shrink-0" /> You'll complete payment securely on YagoutPay.
          </p>
        }
      >
        <div className="mb-6 flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-600/15">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>Your time slot is held for a few minutes while you pay. Finish soon to keep it.</p>
        </div>
        <Button
          variant="brand"
          className={cn(ctaClass, 'group h-12 w-full rounded-2xl text-base')}
          onClick={handleProceedToPayment}
          disabled={isStartingPayment}
        >
          {isStartingPayment ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Starting payment…
            </>
          ) : (
            <>
              Continue to payment <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </Button>
      </AuthShell>
    );
  }

  const minutes = Math.floor(countdown / 60);
  const seconds = String(countdown % 60).padStart(2, '0');

  return (
    <AuthShell
      icon={KeyRound}
      steps={isBooking ? BOOKING_STEPS : undefined}
      currentStep={1}
      title="Enter verification code"
      description={
        <>
          We sent a 6-digit code to{' '}
          <span className="whitespace-nowrap font-semibold text-foreground">{formatPhone(phone)}</span>.{' '}
          <button
            type="button"
            onClick={() => router.back()}
            className="font-semibold text-secondary underline-offset-4 hover:underline"
          >
            Change
          </button>
        </>
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <span>Didn&apos;t get a code?</span>
          {countdown > 0 ? (
            <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
              <Clock className="h-3.5 w-3.5" /> Resend in {minutes}:{seconds}
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={isResending}
              className="inline-flex items-center gap-1.5 font-semibold text-secondary hover:underline disabled:opacity-60"
            >
              {isResending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}
              Resend code
            </button>
          )}
        </div>
      }
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          verify(code);
        }}
        className="space-y-6"
      >
        <OtpField
          value={code}
          onChange={next => {
            setCode(next);
            if (error) setError(undefined);
          }}
          onComplete={verify}
          disabled={isVerifying}
          error={error}
        />
        <Button
          type="submit"
          variant="brand"
          className={cn(ctaClass, 'h-12 w-full rounded-2xl text-base')}
          disabled={isVerifying || code.length < 6}
        >
          {isVerifying ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying…
            </>
          ) : (
            'Verify & continue'
          )}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function OtpVerificationPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <OtpForm />
    </Suspense>
  );
}
