import { notFound } from 'next/navigation';
import { MapPin, Stethoscope } from 'lucide-react';
import type { Doctor } from '@/lib/definitions';
import { getHospitalData } from './actions';
import HospitalDoctorsList from '@/components/patient-portal/hospital-doctors-list';
import HospitalMapDisplay, { HospitalQuickActions } from '@/components/patient-portal/hospital-map-display';
import { SafeImage } from '@/components/patient-portal/safe-image';
import { PageShell } from '@/components/patient-portal/ui';

export default async function HospitalDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hospitalId = Number(id);
  if (!Number.isInteger(hospitalId)) notFound();
  const { hospital, doctors, specialties } = await getHospitalData(hospitalId);

  if (!hospital) {
    notFound();
  }

  const h = hospital as typeof hospital & {
    latitude?: number | null;
    longitude?: number | null;
    mapDisplayAddress?: string | null;
    address?: string | null;
  };
  const location = {
    latitude: h.latitude ?? null,
    longitude: h.longitude ?? null,
    city: hospital.city,
    address: h.address,
    contactEmail: hospital.contactEmail,
    contactPhone: hospital.contactPhone,
  };

  return (
    <div className="flex flex-col">
      <div className="relative h-52 w-full overflow-hidden bg-[hsl(28_45%_16%)] sm:h-72 md:mx-auto md:mt-6 md:w-[calc(100%-2rem)] md:max-w-[70rem] md:rounded-3xl">
        <SafeImage src={hospital.imageUrl} alt={hospital.name} priority sizes="(min-width: 1152px) 1152px, 100vw" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-4 pb-5 text-white sm:px-6 sm:pb-6">
          <h1 className="font-headline text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{hospital.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/85">
            <span className="flex items-center gap-1">
              <MapPin className="h-4 w-4" /> {hospital.city}
            </span>
            <span className="flex items-center gap-1">
              <Stethoscope className="h-4 w-4" /> {doctors.length} {doctors.length === 1 ? 'doctor' : 'doctors'}
            </span>
          </p>
        </div>
      </div>

      <PageShell className="pt-4 sm:pt-6">
        <HospitalQuickActions name={hospital.name} {...location} />

        <HospitalDoctorsList hospitalId={hospitalId} doctors={doctors as Doctor[]} specialties={specialties} />

        <HospitalMapDisplay mapDisplayAddress={h.mapDisplayAddress ?? null} {...location} />
      </PageShell>
    </div>
  );
}
