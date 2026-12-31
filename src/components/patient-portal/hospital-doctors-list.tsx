
'use client';

import { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import type { Doctor } from '@/lib/definitions';
import { ChipRow, DoctorRow, EmptyState, SectionTitle } from '@/components/patient-portal/ui';

export default function HospitalDoctorsList({
  hospitalId,
  doctors,
  specialties,
}: {
  hospitalId: number;
  doctors: Doctor[];
  specialties: string[];
}) {
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('all');

  const filteredDoctors =
    selectedSpecialty === 'all'
      ? doctors
      : doctors.filter((doctor) => doctor.specialty === selectedSpecialty);

  return (
    <section className="space-y-3">
      <SectionTitle title="Doctors" subtitle="Choose a doctor to see open times" />
      {specialties.length > 1 && (
        <ChipRow options={specialties} value={selectedSpecialty} onChange={setSelectedSpecialty} allLabel="All" />
      )}

      {filteredDoctors.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredDoctors.map((doctor) => (
            <DoctorRow
              key={doctor.id}
              doctor={doctor}
              href={`/user/doctors/${doctor.id}?hospitalId=${hospitalId}`}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Stethoscope}
          title="No doctors found"
          description={doctors.length > 0 ? 'No doctors match the selected specialty.' : 'This hospital has no doctors available for booking yet.'}
        />
      )}
    </section>
  );
}
