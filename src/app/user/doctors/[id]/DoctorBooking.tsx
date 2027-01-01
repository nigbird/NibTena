'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Doctor, Hospital } from '@/lib/definitions';
import { format } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { ChipRow, StickyActionBar, ctaClass } from '@/components/patient-portal/ui';
import { SlotPicker, bookingDates, parseSlot } from '@/components/patient-portal/slot-picker';

type DoctorBookingProps = {
  doctor: Pick<Doctor, 'id'>;
  doctorHospitals: (Pick<Hospital, 'id' | 'name'> & { bookingWindow?: number | null })[];
  searchParams?: { [key: string]: string | string[] | undefined };
  consultationFee?: number | string | null;
};

export default function DoctorBooking({ doctor, doctorHospitals, searchParams, consultationFee }: DoctorBookingProps) {
  const router = useRouter();

  const initialHospitalId = (() => {
    const fromUrl = Number(searchParams?.hospitalId);
    return doctorHospitals.some(h => h.id === fromUrl) ? fromUrl : doctorHospitals[0]?.id;
  })();

  const [selectedHospitalId, setSelectedHospitalId] = useState<number | undefined>(initialHospitalId);
  const [dates] = useState(() => bookingDates(doctorHospitals.find(h => h.id === initialHospitalId)?.bookingWindow));
  const [selectedDate, setSelectedDate] = useState<Date>(dates[0]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);

  const handleBookNow = () => {
    if (!selectedHospitalId || !selectedDate || !selectedSlot) return;
    setIsNavigating(true);
    const params = new URLSearchParams({
      hospitalId: String(selectedHospitalId),
      date: format(selectedDate, 'yyyy-MM-dd'),
      slot: selectedSlot,
    });
    router.push(`/user/book/${doctor.id}?${params.toString()}`);
  };

  const hospitalNames = doctorHospitals.map(h => h.name);
  const selectedHospitalName = doctorHospitals.find(h => h.id === selectedHospitalId)?.name;
  const fee = consultationFee !== null && consultationFee !== undefined ? Number(consultationFee) : null;

  return (
    <div className="space-y-6">
      {doctorHospitals.length > 1 && (
        <div className="space-y-2.5">
          <p className="text-sm font-semibold">Hospital</p>
          <ChipRow
            options={hospitalNames}
            value={selectedHospitalName ?? 'all'}
            onChange={name => {
              const match = doctorHospitals.find(h => h.name === name);
              if (match) setSelectedHospitalId(match.id);
            }}
            hideAll
          />
        </div>
      )}

      <SlotPicker
        doctorId={doctor.id}
        hospitalId={selectedHospitalId}
        dates={dates}
        date={selectedDate}
        onDateChange={setSelectedDate}
        slot={selectedSlot}
        onSlotChange={setSelectedSlot}
      />

      <StickyActionBar>
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1 lg:hidden">
            {selectedSlot ? (
              <>
                <p className="truncate text-sm font-semibold">
                  {format(selectedDate, 'EEE, MMM d')} · {parseSlot(selectedSlot).start} {parseSlot(selectedSlot).period}
                </p>
                {fee !== null && <p className="text-xs text-muted-foreground">{fee.toLocaleString()} ETB</p>}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Pick a time to continue</p>
            )}
          </div>
          <Button
            className={cn(ctaClass, 'shrink-0 px-6 lg:w-full')}
            onClick={handleBookNow}
            disabled={!selectedHospitalId || !selectedSlot || isNavigating}
            variant="brand"
          >
            Continue <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      </StickyActionBar>
    </div>
  );
}
