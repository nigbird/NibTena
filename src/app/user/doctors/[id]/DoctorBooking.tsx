'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Doctor, Hospital } from '@/lib/definitions';
import { addDays, format, isToday, isTomorrow, startOfToday } from 'date-fns';
import { ArrowRight, CalendarX2, Moon, Sun, Sunrise } from 'lucide-react';
import { ChipRow, StickyActionBar, brandFill, ctaClass, scrollRowClass } from '@/components/patient-portal/ui';

import { getAvailableTimeWindows } from './actions';

type DoctorBookingProps = {
  doctor: Pick<Doctor, 'id'>;
  doctorHospitals: (Pick<Hospital, 'id' | 'name'> & { bookingWindow?: number | null })[];
  searchParams?: { [key: string]: string | string[] | undefined };
  consultationFee?: number | string | null;
};

/** "09:00 AM - 09:30 AM" -> { start: "9:00", period: "AM", hour24: 9 } */
function parseSlot(slot: string) {
  const match = slot.match(/^(\d{1,2}):(\d{2})\s*([AP]M)/i);
  if (!match) return { start: slot, period: '', hour24: 12 };
  const hour = Number(match[1]);
  const period = match[3].toUpperCase();
  const hour24 = (hour % 12) + (period === 'PM' ? 12 : 0);
  return { start: `${hour}:${match[2]}`, period, hour24 };
}

const dayParts = [
  { key: 'morning', label: 'Morning', icon: Sunrise, test: (h: number) => h < 12 },
  { key: 'afternoon', label: 'Afternoon', icon: Sun, test: (h: number) => h >= 12 && h < 17 },
  { key: 'evening', label: 'Evening', icon: Moon, test: (h: number) => h >= 17 },
] as const;

function dayLabel(date: Date) {
  if (isToday(date)) return 'Today';
  if (isTomorrow(date)) return 'Tomorrow';
  return format(date, 'EEE');
}

export default function DoctorBooking({ doctor, doctorHospitals, searchParams, consultationFee }: DoctorBookingProps) {
  const router = useRouter();

  const initialHospitalId = (() => {
    const fromUrl = Number(searchParams?.hospitalId);
    return doctorHospitals.some(h => h.id === fromUrl) ? fromUrl : doctorHospitals[0]?.id;
  })();

  const [selectedHospitalId, setSelectedHospitalId] = useState<number | undefined>(initialHospitalId);
  const [dates] = useState(() => {
    const hospital = doctorHospitals.find(h => h.id === initialHospitalId);
    const bookingWindow = hospital?.bookingWindow ?? 14;
    const today = startOfToday();
    return Array.from({ length: bookingWindow }, (_, i) => addDays(today, i));
  });
  const [selectedDate, setSelectedDate] = useState<Date>(dates[0]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [timeWindows, setTimeWindows] = useState<string[]>([]);
  const [isLoadingSchedule, setIsLoadingSchedule] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    if (!selectedHospitalId || !selectedDate) return;
    const id = ++requestId.current;
    setIsLoadingSchedule(true);
    setSelectedSlot(null);
    getAvailableTimeWindows(doctor.id, format(selectedDate, 'yyyy-MM-dd'), selectedHospitalId)
      .then(windows => {
        if (id === requestId.current) setTimeWindows(windows);
      })
      .catch(() => {
        if (id === requestId.current) setTimeWindows([]);
      })
      .finally(() => {
        if (id === requestId.current) setIsLoadingSchedule(false);
      });
  }, [doctor.id, selectedHospitalId, selectedDate]);

  const groups = useMemo(
    () =>
      dayParts
        .map(part => ({ ...part, slots: timeWindows.filter(w => part.test(parseSlot(w).hour24)) }))
        .filter(part => part.slots.length > 0),
    [timeWindows]
  );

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

      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-semibold">Date</p>
          <p className="text-xs text-muted-foreground">{format(selectedDate, 'MMMM yyyy')}</p>
        </div>
        <div className={scrollRowClass} role="listbox" aria-label="Choose a date">
          {dates.map(date => {
            const isSelected = selectedDate.toDateString() === date.toDateString();
            return (
              <button
                key={date.toISOString()}
                type="button"
                role="option"
                aria-selected={isSelected}
                aria-label={format(date, 'EEEE, MMMM d')}
                onClick={() => setSelectedDate(date)}
                className={cn(
                  'flex h-[4.5rem] w-[3.75rem] shrink-0 snap-start flex-col items-center justify-center rounded-2xl transition-all active:scale-95',
                  isSelected
                    ? cn('shadow-md', brandFill)
                    : 'bg-card ring-1 ring-black/[0.06] hover:ring-[hsl(40_80%_58%/0.55)]'
                )}
              >
                <span className={cn('text-[11px] font-medium', !isSelected && 'text-muted-foreground')}>
                  {dayLabel(date)}
                </span>
                <span className="text-xl font-bold leading-tight">{format(date, 'd')}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-semibold">Time</p>
        {isLoadingSchedule ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl bg-muted/50 px-4 py-8 text-center">
            <CalendarX2 className="h-7 w-7 text-muted-foreground" />
            <p className="mt-2 font-semibold">No open times on {format(selectedDate, 'EEE, MMM d')}</p>
            <p className="text-sm text-muted-foreground">Try another day.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map(group => (
              <div key={group.key} className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <group.icon className="h-3.5 w-3.5" /> {group.label}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {group.slots.map(slot => {
                    const { start, period } = parseSlot(slot);
                    const isSelected = selectedSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={slot}
                        onClick={() => setSelectedSlot(slot)}
                        className={cn(
                          'h-12 rounded-xl text-sm font-semibold tabular-nums transition-all active:scale-95',
                          isSelected ? cn('shadow-md', brandFill) : 'bg-card ring-1 ring-black/[0.06] hover:ring-[hsl(40_80%_58%/0.55)]'
                        )}
                      >
                        {start}
                        <span className={cn('ml-1 text-[11px] font-medium', !isSelected && 'text-muted-foreground')}>{period}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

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
