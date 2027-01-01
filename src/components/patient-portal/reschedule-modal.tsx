'use client';

import { useEffect, useState } from 'react';
import { format, isSameDay } from 'date-fns';
import { CalendarClock, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Appointment } from '@/lib/definitions';
import { ModalError, PortalModal } from './modal';
import { SlotPicker, bookingDates, parseSlot } from './slot-picker';
import { ctaClass } from './ui';

type RescheduleModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: Appointment;
  doctorName?: string;
  /** Saves the new time; throws if it could not be saved. */
  onReschedule: (date: string, slot: string) => Promise<void>;
};

const slotLabel = (date: Date, slot: string) => {
  const { start, period } = parseSlot(slot);
  return `${format(date, 'EEE, MMM d')}, ${start} ${period}`.trim();
};

export function RescheduleModal({ open, onOpenChange, appointment, doctorName, onReschedule }: RescheduleModalProps) {
  const booked = new Date(appointment.appointmentDate);
  const hospital = (appointment as { hospital?: { bookingWindow?: number | null } | null }).hospital;
  const [dates] = useState(() => bookingDates(hospital?.bookingWindow));
  const bookedDay = dates.find(d => isSameDay(d, booked)) ?? dates[0];
  const [date, setDate] = useState(bookedDay);
  const [slot, setSlot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Every opening starts afresh: the booked day, and no time chosen.
  useEffect(() => {
    if (!open) return;
    setDate(bookedDay);
    setSlot(null);
    setFailed(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!slot) return;
    setBusy(true);
    setFailed(false);
    try {
      await onReschedule(format(date, 'yyyy-MM-dd'), slot);
      onOpenChange(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalModal
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      icon={CalendarClock}
      title="Choose a new time"
      description={
        <>
          {doctorName ? `${doctorName}. ` : ''}Now booked for <span className="font-medium text-foreground">{slotLabel(booked, appointment.appointmentSlot)}</span>.
        </>
      }
      footer={
        <Button variant="brand" className={ctaClass} disabled={!slot || busy} onClick={save}>
          {busy && <Loader2 className="animate-spin" />}
          {slot ? `Move to ${slotLabel(date, slot)}` : 'Pick a time'}
        </Button>
      }
    >
      <div className="space-y-4">
        {failed && <ModalError>We couldn&apos;t move your appointment. That time may have just been taken, so please try another one.</ModalError>}
        <SlotPicker
          doctorId={appointment.doctorId}
          hospitalId={appointment.hospitalId}
          dates={dates}
          date={date}
          onDateChange={setDate}
          slot={slot}
          onSlotChange={setSlot}
          stripClassName="-mx-5 scroll-px-5 px-5 sm:-mx-6 sm:scroll-px-6 sm:px-6"
        />
      </div>
    </PortalModal>
  );
}
