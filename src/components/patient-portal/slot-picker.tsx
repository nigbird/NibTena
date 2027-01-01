'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, format, isToday, isTomorrow, startOfToday } from 'date-fns';
import { CalendarX2, Moon, Sun, Sunrise } from 'lucide-react';
import { getAvailableTimeWindows } from '@/app/user/doctors/[id]/actions';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { brandFill, scrollRowClass } from './ui';

/** "09:00 AM - 09:30 AM" -> { start: "9:00", period: "AM", hour24: 9 } */
export function parseSlot(slot: string) {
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

/** The days a hospital takes bookings for, starting today. */
export function bookingDates(bookingWindow?: number | null) {
  const today = startOfToday();
  return Array.from({ length: bookingWindow ?? 14 }, (_, i) => addDays(today, i));
}

type SlotPickerProps = {
  doctorId: number;
  hospitalId?: number | null;
  dates: Date[];
  date: Date;
  onDateChange: (date: Date) => void;
  slot: string | null;
  /** Called with null whenever the day changes, since its times are different. Pass a stable function. */
  onSlotChange: (slot: string | null) => void;
  /** Overrides the date strip's edge padding, e.g. to match a modal's. */
  stripClassName?: string;
};

/** Date strip plus the doctor's open times, grouped by part of the day. */
export function SlotPicker({ doctorId, hospitalId, dates, date, onDateChange, slot, onSlotChange, stripClassName }: SlotPickerProps) {
  const [timeWindows, setTimeWindows] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const requestId = useRef(0);
  const selectedDay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!hospitalId) return;
    const id = ++requestId.current;
    setIsLoading(true);
    onSlotChange(null);
    getAvailableTimeWindows(doctorId, format(date, 'yyyy-MM-dd'), hospitalId)
      .then(windows => {
        if (id === requestId.current) setTimeWindows(windows);
      })
      .catch(() => {
        if (id === requestId.current) setTimeWindows([]);
      })
      .finally(() => {
        if (id === requestId.current) setIsLoading(false);
      });
  }, [doctorId, hospitalId, date, onSlotChange]);

  // A day picked in advance may start off screen: bring it into the strip, without moving the page.
  useEffect(() => {
    const day = selectedDay.current;
    const strip = day?.parentElement;
    if (day && strip) strip.scrollLeft = day.offsetLeft - strip.offsetLeft - (strip.clientWidth - day.clientWidth) / 2;
  }, []);

  const groups = useMemo(
    () =>
      dayParts
        .map(part => ({ ...part, slots: timeWindows.filter(w => part.test(parseSlot(w).hour24)) }))
        .filter(part => part.slots.length > 0),
    [timeWindows]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-semibold">Date</p>
          <p className="text-xs text-muted-foreground">{format(date, 'MMMM yyyy')}</p>
        </div>
        <div className={cn(scrollRowClass, stripClassName)} role="listbox" aria-label="Choose a date">
          {dates.map(day => {
            const isSelected = date.toDateString() === day.toDateString();
            return (
              <button
                key={day.toISOString()}
                ref={isSelected ? selectedDay : undefined}
                type="button"
                role="option"
                aria-selected={isSelected}
                aria-label={format(day, 'EEEE, MMMM d')}
                onClick={() => onDateChange(day)}
                className={cn(
                  'flex h-[4.5rem] w-[3.75rem] shrink-0 snap-start flex-col items-center justify-center rounded-2xl transition-all active:scale-95',
                  isSelected
                    ? cn('shadow-md', brandFill)
                    : 'bg-card ring-1 ring-inset ring-black/[0.08] hover:ring-[hsl(40_80%_58%/0.55)]'
                )}
              >
                <span className={cn('text-[11px] font-medium', !isSelected && 'text-muted-foreground')}>{dayLabel(day)}</span>
                <span className="text-xl font-bold leading-tight">{format(day, 'd')}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-semibold">Time</p>
        {isLoading ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl bg-muted/50 px-4 py-8 text-center">
            <CalendarX2 className="h-7 w-7 text-muted-foreground" />
            <p className="mt-2 font-semibold">No open times on {format(date, 'EEE, MMM d')}</p>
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
                  {group.slots.map(option => {
                    const { start, period } = parseSlot(option);
                    const isSelected = slot === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={option}
                        onClick={() => onSlotChange(option)}
                        className={cn(
                          'h-12 rounded-xl text-sm font-semibold tabular-nums transition-all active:scale-95',
                          isSelected ? cn('shadow-md', brandFill) : 'bg-card ring-1 ring-inset ring-black/[0.08] hover:ring-[hsl(40_80%_58%/0.55)]'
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
    </div>
  );
}
