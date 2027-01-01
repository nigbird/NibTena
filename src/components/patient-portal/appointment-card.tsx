
'use client';

import { useState } from 'react';
import type { Appointment, Doctor } from '@/lib/definitions';
import { CalendarX2, Clock, Hospital as HospitalIcon, RefreshCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { updateAppointment } from '@/lib/actions';
import { format } from 'date-fns';
import { ConfirmModal } from './modal';
import { RescheduleModal } from './reschedule-modal';
import { PortalCard, StatusPill, brandFill, type Tone } from './ui';

type AppointmentCardProps = {
  appointment: Appointment & { doctor: Doctor };
  onActionSuccess: (message: string) => void;
};

const statusConfig: Record<string, { tone: Tone; label: string }> = {
  confirmed: { tone: 'success', label: 'Upcoming' },
  rescheduled: { tone: 'brand', label: 'Rescheduled' },
  completed: { tone: 'muted', label: 'Completed' },
  cancelled: { tone: 'danger', label: 'Canceled' },
  'pending-payment': { tone: 'warning', label: 'Awaiting payment' },
  'payment-failed': { tone: 'danger', label: 'Payment failed' },
  'payment-expired': { tone: 'muted', label: 'Payment expired' },
  'paid-slot-conflict': { tone: 'danger', label: 'Paid - contact hospital' },
};

export default function AppointmentCard({
  appointment,
  onActionSuccess,
}: AppointmentCardProps) {
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);

  const doctor = appointment.doctor;
  const status = statusConfig[appointment.status] || statusConfig.confirmed;

  const handleConfirmCancel = async () => {
    await updateAppointment(appointment.id, { status: 'cancelled' });
    onActionSuccess('Your appointment has been successfully canceled.');
  };

  const handleRescheduleSave = async (date: string, slot: string) => {
    await updateAppointment(appointment.id, {
      appointmentDate: date,
      appointmentSlot: slot,
      status: 'rescheduled',
    });
    onActionSuccess('Your appointment has been successfully rescheduled.');
  };

  const date = new Date(appointment.appointmentDate);
  const hospitalName = (appointment as { hospital?: { name?: string } | null }).hospital?.name;
  const canChange = appointment.status === 'confirmed' || appointment.status === 'rescheduled';
  const isPast = !canChange;

  return (
    <>
      <PortalCard className="overflow-hidden">
        <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
          <div
            className={cn(
              'flex w-16 shrink-0 flex-col items-center justify-center rounded-2xl py-2.5',
              isPast ? 'bg-muted text-muted-foreground' : brandFill
            )}
          >
            <span className="text-[11px] font-semibold uppercase leading-none tracking-wide opacity-80">{format(date, 'MMM')}</span>
            <span className="mt-0.5 text-2xl font-bold leading-none">{format(date, 'd')}</span>
            <span className="mt-1 text-[11px] font-medium leading-none opacity-80">{format(date, 'EEE')}</span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="truncate font-semibold">{doctor?.name || 'Doctor'}</p>
              <StatusPill tone={status.tone} className="shrink-0">{status.label}</StatusPill>
            </div>
            <p className="truncate text-sm text-secondary">{doctor?.specialty}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1 font-medium text-foreground">
                <Clock className="h-3.5 w-3.5 text-secondary" /> {appointment.appointmentSlot}
              </span>
              {hospitalName && (
                <span className="flex min-w-0 items-center gap-1">
                  <HospitalIcon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{hospitalName}</span>
                </span>
              )}
            </div>
            {appointment.symptoms && (
              <p className="mt-1.5 line-clamp-1 text-xs text-muted-foreground">“{appointment.symptoms}”</p>
            )}
          </div>
        </div>

        {canChange && (
          <div className="grid grid-cols-2 border-t text-sm font-semibold">
            <button
              type="button"
              className="flex h-11 items-center justify-center gap-2 text-secondary transition-colors hover:bg-secondary/5"
              onClick={() => setIsRescheduleOpen(true)}
            >
              <RefreshCw className="h-4 w-4" /> Reschedule
            </button>
            <button
              type="button"
              className="flex h-11 items-center justify-center gap-2 border-l text-destructive transition-colors hover:bg-destructive/5"
              onClick={() => setIsCancelOpen(true)}
            >
              <X className="h-4 w-4" /> Cancel
            </button>
          </div>
        )}
      </PortalCard>

      <ConfirmModal
        open={isCancelOpen}
        onOpenChange={setIsCancelOpen}
        icon={CalendarX2}
        title="Cancel this appointment?"
        description={`Your visit with ${doctor?.name ?? 'the doctor'} on ${format(date, 'EEE, MMM d')} will be canceled. This cannot be undone.`}
        cancelLabel="Keep it"
        confirmLabel="Yes, cancel"
        errorMessage="We couldn't cancel your appointment. Please try again."
        onConfirm={handleConfirmCancel}
      />

      <RescheduleModal
        open={isRescheduleOpen}
        onOpenChange={setIsRescheduleOpen}
        appointment={appointment}
        doctorName={doctor?.name}
        onReschedule={handleRescheduleSave}
      />
    </>
  );
}
