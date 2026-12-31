'use client';

import { useContext } from 'react';
import { LogOut, UserPen, CalendarCheck, ChevronRight, Phone, Stethoscope, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PatientContext } from '@/context/PatientContext';
import PatientAuth from '../appointments/PatientAuth';
import { formatPhone } from '@/lib/phone';
import { IconBadge, PageShell, PortalCard, brandFill, initials } from '@/components/patient-portal/ui';
import { cn } from '@/lib/utils';

function MenuRow({ href, icon, label, hint }: { href: string; icon: LucideIcon; label: string; hint?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/60 active:bg-muted">
      <IconBadge icon={icon} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}
      </span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </Link>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const { patient, setPatient, superAppToken } = useContext(PatientContext);

  const handleLogout = () => {
    setPatient(null);
    router.push('/user');
  };

  if (!patient) {
    return <PatientAuth />;
  }

  const details = [
    patient.age ? `${patient.age} years` : null,
    patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : null,
  ].filter(Boolean);

  return (
    <PageShell size="narrow" className="space-y-4">
      <PortalCard className="flex items-center gap-4 p-4">
        <div className={cn('flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-xl font-bold', brandFill)}>
          {initials(patient.name || 'P')}
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-headline text-xl font-bold tracking-tight">{patient.name}</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Phone className="h-3.5 w-3.5" /> {formatPhone(String(patient.phone))}
          </p>
          {details.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{details.join(' · ')}</p>}
        </div>
      </PortalCard>

      <PortalCard className="divide-y overflow-hidden">
        <MenuRow href="/user/appointments" icon={CalendarCheck} label="My bookings" hint="Upcoming and past visits" />
        <MenuRow href="/user/doctors" icon={Stethoscope} label="Book a doctor" />
        <MenuRow href="/user/profile/setup" icon={UserPen} label="Edit profile" hint="Name, age and gender" />
      </PortalCard>

      {!superAppToken && (
        <PortalCard className="overflow-hidden">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-destructive transition-colors hover:bg-destructive/5"
          >
            <IconBadge icon={LogOut} size="sm" tone="danger" />
            <span className="text-[15px] font-medium">Sign out</span>
          </button>
        </PortalCard>
      )}
    </PageShell>
  );
}
