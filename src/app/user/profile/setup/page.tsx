
'use client';

import { useActionState, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { PageShell, PortalCard, StickyActionBar, ctaClass, fieldClass } from '@/components/patient-portal/ui';
import { FieldError } from '@/components/patient-portal/auth';
import { formatPhone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { PatientContext } from '@/context/PatientContext';
import { updatePatientProfile, type ProfileSetupState } from './actions';
import { useFormStatus } from 'react-dom';
import type { Patient } from '@/lib/definitions';
import { useCsrfToken } from '@/hooks/use-csrf-token';

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" className={cn(ctaClass, 'w-full')} variant="brand" disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving
        </>
      ) : (
        'Save changes'
      )}
    </Button>
  );
}

export default function ProfileSetupPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { patient, setPatient } = useContext(PatientContext);
  const csrfToken = useCsrfToken();
  const [gender, setGender] = useState<string>(patient?.gender ?? '');

  const initialState: ProfileSetupState = {
    message: null,
    errors: {},
    success: false,
  };

  const [state, dispatch] = useActionState(
    async (prevState: ProfileSetupState, formData: FormData) => {
      if (!patient) return prevState;
      const result = await updatePatientProfile(patient.id, formData);
      // After a successful DB update, update the client-side context
      if (result.success) {
        setPatient({
          ...patient,
          name: formData.get('name') as string,
          age: Number(formData.get('age')),
          gender: formData.get('gender') as 'male' | 'female',
        });
      }
      return result;
    },
    initialState
  );

  useEffect(() => {
    if (!patient) {
      router.replace('/user/profile');
    }
  }, [patient, router]);

  useEffect(() => {
    if (state.success) {
      toast({
        title: 'Profile saved',
        description: state.message ?? 'Your changes have been saved successfully.',
      });
      router.push('/user/profile');
    } else if (state.message && !state.success) {
      toast({
        variant: 'destructive',
        title: "Couldn't save",
        description: state.message,
      });
    }
  }, [state, toast, router]);

  if (!patient) {
    return (
      <div className="flex w-full justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <PageShell size="narrow" className="space-y-4">
      <form action={dispatch} className="space-y-4">
        <input type="hidden" name="_csrf" value={csrfToken} />
        <input type="hidden" name="phone" value={patient.phone} />
        {gender && <input type="hidden" name="gender" value={gender} />}
        <PortalCard className="space-y-5 p-4 sm:p-6">
          <div className="space-y-2">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" name="name" autoComplete="name" defaultValue={patient.name ?? ''} required className={fieldClass} />
            <FieldError>{state.errors?.name?.[0]}</FieldError>
          </div>

          <div className="space-y-2">
            <Label>Phone number</Label>
            <p className="flex h-12 items-center rounded-xl bg-muted px-4 text-base text-muted-foreground">
              {formatPhone(String(patient.phone)) || patient.phone}
            </p>
            <FieldError>{state.errors?.phone?.[0]}</FieldError>
          </div>

          <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-3">
            <div className="space-y-2">
              <Label htmlFor="age">Age</Label>
              <Input id="age" name="age" type="number" inputMode="numeric" min={0} max={120} placeholder="30" defaultValue={patient.age?.toString() ?? ''} className={fieldClass} />
              <FieldError>{state.errors?.age?.[0]}</FieldError>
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
              <FieldError>{state.errors?.gender?.[0]}</FieldError>
            </div>
          </div>
        </PortalCard>

        <StickyActionBar>
          <SubmitButton />
        </StickyActionBar>
      </form>
    </PageShell>
  );
}
