
import { notFound } from 'next/navigation';
import { ChevronDown, Wallet, Hospital as HospitalIcon } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import DoctorBooking from './DoctorBooking';
import { prisma } from '@/lib/prisma';
import { PageShell, PortalCard, SectionTitle, SpecialtyPill, initials } from '@/components/patient-portal/ui';


async function getDoctorData(doctorId: number) {
  // Only fields rendered here or by DoctorBooking; this data is serialized
  // into the RSC payload, so never add contact, bank or status fields.
  const doctor = await prisma.doctor.findFirst({
      where: { id: doctorId, status: 'active' },
      select: {
        id: true,
        name: true,
        specialty: true,
        imageUrl: true,
        bio: true,
        consultationFee: true,
        hospitals: {
          where: { hospital: { status: 'active' } },
          select: {
            hospital: {
              select: {
                id: true,
                name: true,
              }
            }
          }
        }
      }
  });

  if (!doctor) {
    return { doctor: null, doctorHospitals: [] };
  }

  const doctorHospitals = doctor.hospitals.map(h => h.hospital);

  return { doctor, doctorHospitals };
}


export default async function DoctorProfilePage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const doctorId = Number(id);
  if (!Number.isInteger(doctorId)) notFound();

  const { doctor, doctorHospitals } = await getDoctorData(doctorId);

  if (!doctor) {
    notFound();
  }

  const resolvedSearchParams = await searchParams;
  const hospitalIdParam = resolvedSearchParams?.hospitalId;
  const initialHospitalId = hospitalIdParam
    ? Number(hospitalIdParam)
    : (doctorHospitals[0]?.id || null);

  const selectedHospital = doctorHospitals.find(h => h.id === initialHospitalId) || doctorHospitals[0];

  const fee = Number(doctor.consultationFee);

  return (
    <PageShell size="wide" className="max-w-5xl">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:items-start lg:gap-6">
        <div className="space-y-4 lg:sticky lg:top-24">
          <PortalCard className="p-4 sm:p-5">
            <div className="flex items-center gap-4">
              <Avatar className="h-20 w-20 shrink-0 rounded-2xl sm:h-24 sm:w-24">
                {doctor.imageUrl && <AvatarImage src={doctor.imageUrl} alt={doctor.name} className="object-cover" />}
                <AvatarFallback className="rounded-2xl bg-gradient-to-br from-secondary/15 to-primary/30 text-2xl font-bold text-secondary">
                  {initials(doctor.name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <h1 className="font-headline text-xl font-bold leading-tight tracking-tight sm:text-2xl">{doctor.name}</h1>
                <SpecialtyPill className="mt-1.5">{doctor.specialty}</SpecialtyPill>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-2xl bg-muted/50 px-3 py-2.5">
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Wallet className="h-3.5 w-3.5" /> Fee
                </dt>
                <dd className="mt-0.5 font-bold">{Number.isFinite(fee) ? `${fee.toLocaleString()} ETB` : '—'}</dd>
              </div>
              <div className="min-w-0 rounded-2xl bg-muted/50 px-3 py-2.5">
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <HospitalIcon className="h-3.5 w-3.5" /> {doctorHospitals.length > 1 ? `${doctorHospitals.length} hospitals` : 'Hospital'}
                </dt>
                <dd className="mt-0.5 truncate font-bold">{selectedHospital?.name ?? '—'}</dd>
              </div>
            </dl>
            {doctor.bio && (
              <details className="group mt-4 border-t pt-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  About {doctor.name.split(' ').slice(0, 2).join(' ')}
                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{doctor.bio}</p>
              </details>
            )}
          </PortalCard>
        </div>

        <PortalCard className="p-4 sm:p-6">
          <SectionTitle title="Book a visit" subtitle="Pick a day and time that suits you" />
          <div className="mt-4">
            <DoctorBooking
              doctor={{ id: doctor.id }}
              doctorHospitals={doctorHospitals}
              searchParams={resolvedSearchParams}
              consultationFee={doctor.consultationFee}
            />
          </div>
        </PortalCard>
      </div>
    </PageShell>
  );
}
