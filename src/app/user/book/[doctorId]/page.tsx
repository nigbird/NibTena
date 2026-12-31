

'use client';

import { useActionState, useEffect, useState, useContext } from 'react';
import { toCanonicalPhone, toLocalDigits } from '@/lib/phone';
import { useFormStatus } from 'react-dom';
import { useSearchParams, useParams, useRouter } from 'next/navigation';
import { Loader2, User, Users, CreditCard, Calendar, Clock } from 'lucide-react';
import { format } from 'date-fns';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { startBookingProcess, initiateBookingAndPayment, type State, getPhoneNumberFromCookie } from './actions';
import { initiateYagoutBooking, getYagoutAvailability } from './yagout-actions';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { PatientContext } from '@/context/PatientContext';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { CenteredCard, PageShell, PortalCard, StickyActionBar, brandFill, ctaClass, fieldClass } from '@/components/patient-portal/ui';
import { FieldError, PhoneField } from '@/components/patient-portal/auth';


type BookingPageState = State & { redirectTo?: string };

function SubmitButton({ isMiniApp, label }: { isMiniApp: boolean; label?: string }) {
  const { pending } = useFormStatus();

  return (
    <Button variant="brand" type="submit" className={cn(ctaClass, 'w-full px-6')} disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Please wait
        </>
      ) : (
        label ?? (isMiniApp ? 'Continue to payment' : 'Continue')
      )}
    </Button>
  );
}

export default function BookingPage() {
  const params = useParams();
  const doctorId = Number(params.doctorId);
  const searchParams = useSearchParams();
  const router = useRouter();
  const { patient, superAppToken } = useContext(PatientContext);
  const csrfToken = useCsrfToken();

  const isMiniApp = !!superAppToken;

  const slot = searchParams.get('slot') || 'Not specified';
  const hospitalId = Number(searchParams.get('hospitalId'));
  const dateParam = searchParams.get('date');
  const date = dateParam 
    ? format(new Date(dateParam), 'yyyy-MM-dd')
    : new Date().toISOString().split('T')[0];
  
  const displayDate = dateParam
    ? format(new Date(dateParam), 'EEEE, MMMM d, yyyy')
    : new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const [bookingFor, setBookingFor] = useState<'myself' | 'someoneElse'>('myself');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  useEffect(() => {
    const own = patient?.gender === 'male' || patient?.gender === 'female' ? patient.gender : '';
    setGender(bookingFor === 'myself' ? own : '');
  }, [bookingFor, patient?.gender]);
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  // Web only: the number the payer uses on YagoutPay. Follows the patient's
  // phone until the user edits it.
  const [paymentPhone, setPaymentPhone] = useState<string>('');
  const [paymentPhoneEdited, setPaymentPhoneEdited] = useState(false);
  useEffect(() => {
    if (!paymentPhoneEdited) setPaymentPhone(phoneNumber);
  }, [phoneNumber, paymentPhoneEdited]);
  // Web only: whether this hospital can take YagoutPay payments (null = checking).
  const [yagoutAvailable, setYagoutAvailable] = useState<boolean | null>(isMiniApp ? true : null);

  useEffect(() => {
    if (isMiniApp) return;
    getYagoutAvailability(hospitalId)
      .then(result => setYagoutAvailable(result.available))
      .catch(() => setYagoutAvailable(false));
  }, [isMiniApp, hospitalId]);

  // A web patient already verified for this phone goes straight to payment;
  // anyone else verifies by OTP first. The server re-checks both.
  const isVerifiedForPhone = !isMiniApp && !!patient?.phone && toCanonicalPhone(phoneNumber) === String(patient.phone);

  const initialState: BookingPageState = { message: null, errors: {} };

  const webAction = async (prevState: BookingPageState, formData: FormData): Promise<BookingPageState> => {
    if (isVerifiedForPhone) {
      const result = await initiateYagoutBooking(doctorId, hospitalId, slot, date, {}, formData);
      if (result.success) return { success: true, redirectTo: result.redirectTo };
      // Session expired since the page loaded: fall back to OTP verification.
      if (result.message !== 'Please verify your phone number to book.') {
        return { success: false, message: result.message, errors: result.errors as State['errors'] };
      }
    }
    return startBookingProcess(doctorId, hospitalId, slot, date, prevState, formData);
  };

  const actionToDispatch = isMiniApp 
    ? initiateBookingAndPayment.bind(null, doctorId, hospitalId, slot, date, superAppToken || '')
    : webAction;

  const [state, dispatch] = useActionState<BookingPageState, FormData>(actionToDispatch, initialState);
  const { toast } = useToast();
  
  useEffect(() => {
    const fetchPhoneNumber = async () => {
      try {
        // Booking for self: prefer patient.phone, otherwise (mini-app) try cookie/token
        if (bookingFor === 'myself') {
          if (patient?.phone) {
            setPhoneNumber(String(patient.phone).replace(/^\+?251/, ''));
          } else if (isMiniApp && superAppToken) {
            const phoneFromCookie = await getPhoneNumberFromCookie();
            if (phoneFromCookie) {
              setPhoneNumber(String(phoneFromCookie).replace(/^\+?251/, ''));
            }
          }
        }

        // Booking for someone else:
        // - In mini-app: fetch phone from super-app token/cookie and keep it (uneditable)
        // - In standalone web: clear so the user can type a different phone
        if (bookingFor === 'someoneElse') {
          if (isMiniApp && superAppToken) {
            const phoneFromCookie = await getPhoneNumberFromCookie();
            if (phoneFromCookie) {
              setPhoneNumber(String(phoneFromCookie).replace(/^\+?251/, ''));
            }
          } else {
            // standalone: clear the phone so it's editable for someone else
            setPhoneNumber('');
          }
        }
      } catch (error) {
        console.error('Error fetching phone number:', error);
      }
    };

    fetchPhoneNumber();
  }, [patient, isMiniApp, superAppToken, bookingFor]);

  
  useEffect(() => {
    if (state?.success) {
      if (isMiniApp) {
        if (state.paymentToken) {
          if (typeof window !== 'undefined' && (window as any).myJsChannel?.postMessage) {
            toast({
              title: "Redirecting to Payment",
              description: "Please complete your payment in the Super App.",
            });
            (window as any).myJsChannel.postMessage({ token: state.paymentToken });
            
            const transactionId = state.transactionId;
            if (transactionId) {
              let attempts = 0;
              const maxAttempts = 15; // Poll for 30 seconds
              const pollInterval = setInterval(async () => {
                try {
                  attempts++;
                  const response = await fetch(`/api/appointments/status?transactionId=${transactionId}`);
                  const data = await response.json();
                  
                  if (data.status === 'confirmed') {
                    clearInterval(pollInterval);
                    toast({
                      title: "Payment Successful",
                      description: "Your appointment has been confirmed!",
                    });
                    const redirectUrl = `/user/confirmation/${data.id}?success=true`;
                    router.push(redirectUrl);

                  } else if (attempts >= maxAttempts) {
                    clearInterval(pollInterval);
                    toast({
                      variant: "destructive",
                      title: "Payment Verification Timed Out",
                      description: "Please check your appointments list later to see if your booking was confirmed.",
                    });
                     router.push('/user/appointments');
                  }
                } catch (error) {
                  console.error("Error polling appointment status:", error);
                  if (attempts >= maxAttempts) {
                    clearInterval(pollInterval);
                    router.push('/user');
                  }
                }
              }, 2000);
            }
          } else {
            console.error("NIB Super App channel (window.myJsChannel) not found.");
            toast({
              variant: "destructive",
              title: "Integration Error",
              description: "Could not communicate with the payment app.",
            });
          }
        }
      } else { // Standalone app flow
        if (state.redirectTo) {
          toast({
            title: 'Redirecting to Payment',
            description: 'Taking you to YagoutPay to complete your payment.',
          });
          router.push(state.redirectTo);
        } else if (state.data) {
          toast({
            title: 'OTP Sent',
            description: 'A verification code has been sent to your phone.',
          });

          const bookingDetails = {
            bookingFor: state.data.bookingFor,
            fullName: state.data.fullName,
            phone: state.data.phone,
            age: state.data.age,
            gender: state.data.gender,
            symptoms: state.data.symptoms,
            paymentPhone,
            doctorId,
            hospitalId,
            appointmentSlot: slot,
            appointmentDate: date,
          };
          
          const params = new URLSearchParams({
            bookingData: JSON.stringify(bookingDetails),
            phone: state.data.phone,
          });
          router.push(`/user/verify/otp?${params.toString()}`);
        }
      }
    } else if (state?.success === false && state.message) {
      toast({
        variant: 'destructive',
        title: 'Booking Failed',
        description: state.message,
      });
    }
  }, [state, toast, router, doctorId, hospitalId, slot, date, isMiniApp, patient]);
  
  const isBookingForSelf = bookingFor === 'myself';

  if (!isMiniApp && yagoutAvailable === null) {
    return (
      <div className="flex w-full justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isMiniApp && !yagoutAvailable) {
    return (
      <CenteredCard
        icon={CreditCard}
        tone="muted"
        title="Online payment not yet available"
        description="This hospital is not accepting online payments yet, so appointments cannot be booked here on the web. Please contact the hospital directly or choose another hospital."
      >
        <Button variant="brandOutline" className={cn(ctaClass, 'w-full')} onClick={() => router.back()}>Go back</Button>
      </CenteredCard>
    );
  }

  const errors = state.errors as Record<string, string[] | undefined> | undefined;
  const slotStart = slot.split(' - ')[0]?.replace(/^0/, '') || slot;

  return (
    <PageShell size="medium" className="space-y-4">
      <PortalCard className="flex items-center gap-3 p-3 sm:p-4">
        <div className={cn('flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl', brandFill)}>
          <span className="text-[10px] font-semibold uppercase leading-none tracking-wide opacity-80">{dateParam ? format(new Date(dateParam), 'MMM') : ''}</span>
          <span className="text-xl font-bold leading-tight">{dateParam ? format(new Date(dateParam), 'd') : ''}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-sm font-semibold"><Calendar className="h-4 w-4 shrink-0 text-secondary" /> {displayDate}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4 shrink-0 text-secondary" /> {slot}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" className="shrink-0 rounded-xl text-secondary" onClick={() => router.back()}>Change</Button>
      </PortalCard>

      <form action={dispatch} className="space-y-4">
        <input type="hidden" name="_csrf" value={csrfToken} />
        <input type="hidden" name="bookingFor" value={bookingFor} />
        <input type="hidden" name="gender" value={gender} />
        <input type="hidden" name="phone" value={toLocalDigits(phoneNumber)} />
        {!isMiniApp && <input type="hidden" name="paymentPhone" value={toLocalDigits(paymentPhone)} />}

        <PortalCard className="space-y-5 p-4 sm:p-6">
          <div className="space-y-2.5">
            <p className="text-sm font-semibold">Who is this visit for?</p>
            <div role="radiogroup" aria-label="Who is this visit for?" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
              {([['myself', 'Me', User], ['someoneElse', 'Someone else', Users]] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={bookingFor === value}
                  onClick={() => setBookingFor(value)}
                  className={cn(
                    'flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all',
                    bookingFor === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="fullName">Full name</Label>
            <Input key={`name-${bookingFor}`} id="fullName" name="fullName" autoComplete={isBookingForSelf ? 'name' : 'off'} placeholder="e.g. Abebe Kebede" defaultValue={isBookingForSelf && patient ? patient.name : ''} required className={fieldClass} />
            <FieldError>{errors?.fullName?.[0]}</FieldError>
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone-display">Phone number</Label>
            <PhoneField
              id="phone-display"
              value={toLocalDigits(phoneNumber)}
              onValueChange={setPhoneNumber}
              placeholder="9X XXX XXXX"
              readOnly={isMiniApp}
              required
              className="h-12 rounded-xl"
              error={errors?.phone?.[0]}
            />
          </div>

          <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-3">
            <div className="space-y-2">
              <Label htmlFor="age">Age</Label>
              <Input key={`age-${bookingFor}`} id="age" name="age" type="number" inputMode="numeric" min={0} max={120} placeholder="30" defaultValue={isBookingForSelf && patient && patient.age ? patient.age.toString() : ''} required className={fieldClass} />
              <FieldError>{errors?.age?.[0]}</FieldError>
            </div>
            <div className="space-y-2">
              <Label id="gender-label">Gender</Label>
              <div role="radiogroup" aria-labelledby="gender-label" className="grid h-12 grid-cols-2 gap-1 rounded-xl bg-muted p-1">
                {(['male', 'female'] as const).map(value => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={gender === value}
                    onClick={() => setGender(value)}
                    className={cn(
                      'rounded-lg text-sm font-semibold capitalize transition-all',
                      gender === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <FieldError>{errors?.gender?.[0]}</FieldError>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="symptoms">
              What&apos;s the visit about? <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="symptoms"
              name="symptoms"
              placeholder="A few words help the doctor prepare."
              className="min-h-[96px] rounded-xl bg-background/60 px-4 py-3 text-base md:text-base"
            />
            <FieldError>{errors?.symptoms?.[0]}</FieldError>
          </div>
        </PortalCard>

        {!isMiniApp && (
          <PortalCard className="space-y-2 p-4 sm:p-6">
            <Label htmlFor="paymentPhone-display" className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-secondary" /> Pay with this number
            </Label>
            <PhoneField
              id="paymentPhone-display"
              value={toLocalDigits(paymentPhone)}
              onValueChange={v => { setPaymentPhoneEdited(true); setPaymentPhone(v); }}
              placeholder="9X XXX XXXX"
              required
              className="h-12 rounded-xl"
              error={errors?.paymentPhone?.[0]}
            />
            <p className="text-xs text-muted-foreground">Used on YagoutPay. It can be different from the patient&apos;s number.</p>
          </PortalCard>
        )}

        <StickyActionBar>
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1 lg:hidden">
              <p className="truncate text-sm font-semibold">{dateParam ? format(new Date(dateParam), 'EEE, MMM d') : displayDate} · {slotStart}</p>
              <p className="text-xs text-muted-foreground">{isMiniApp || isVerifiedForPhone ? 'Next: payment' : 'Next: verify your phone'}</p>
            </div>
            <div className="shrink-0 lg:w-full">
              <SubmitButton isMiniApp={isMiniApp} label={isVerifiedForPhone ? 'Continue to payment' : undefined} />
            </div>
          </div>
        </StickyActionBar>
      </form>
    </PageShell>
  );
}
