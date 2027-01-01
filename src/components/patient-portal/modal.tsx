'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Loader2, X, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { IconBadge, ctaClass, type Tone } from './ui';

const widths = { sm: 'max-w-sm', md: 'max-w-lg' } as const;

type PortalModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  size?: keyof typeof widths;
  /** Buttons, kept in view while the body scrolls. */
  footer?: React.ReactNode;
  /** While saving: the modal cannot be dismissed. */
  busy?: boolean;
  /** A question that needs an answer: tapping outside does not dismiss it. */
  alert?: boolean;
  children?: React.ReactNode;
};

/**
 * The patient portal's one popup: a centred card on every screen size that
 * fades in over a dimmed page. Use it instead of drawers and sheets.
 */
export function PortalModal({ open, onOpenChange, title, description, icon, tone, size = 'md', footer, busy, alert, children }: PortalModalProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={next => !busy && onOpenChange(next)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[hsl(28_45%_10%/0.45)] backdrop-blur-[3px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        {/* Centred with auto margins, not a transform, so the zoom animation does not shift it. */}
        <DialogPrimitive.Content
          role={alert ? 'alertdialog' : 'dialog'}
          onInteractOutside={e => alert && e.preventDefault()}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-[28px] bg-card shadow-[0_30px_80px_-20px_hsl(28_45%_12%/0.55)] outline-none ring-1 ring-black/[0.05] duration-200',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            widths[size]
          )}
        >
          <div className="flex items-start gap-3 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
            {icon && <IconBadge icon={icon} tone={tone} className="h-11 w-11" />}
            <div className="min-w-0 flex-1 pt-0.5">
              <DialogPrimitive.Title className="font-headline text-lg font-bold leading-snug tracking-tight">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{description}</DialogPrimitive.Description>}
            </div>
            {!alert && (
              <DialogPrimitive.Close
                disabled={busy}
                className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-[hsl(43_90%_70%/0.3)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/40 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            )}
          </div>
          {children && <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>}
          {footer && <div className="grid auto-cols-fr grid-flow-col gap-3 border-t border-black/[0.06] px-5 py-4 sm:px-6">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ModalError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm font-medium text-destructive">
      {children}
    </p>
  );
}

/** A yes/no question. Closes once `onConfirm` succeeds; if it throws, stays open and shows `errorMessage`. */
export function ConfirmModal({
  open,
  onOpenChange,
  title,
  description,
  icon,
  confirmLabel,
  cancelLabel,
  errorMessage,
  onConfirm,
}: Pick<PortalModalProps, 'open' | 'onOpenChange' | 'title' | 'description' | 'icon'> & {
  confirmLabel: string;
  cancelLabel: string;
  errorMessage: string;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (open) setFailed(false);
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onConfirm();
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
      title={title}
      description={description}
      icon={icon}
      tone="danger"
      size="sm"
      busy={busy}
      alert
      footer={
        <>
          <Button variant="brandOutline" className={ctaClass} disabled={busy} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button variant="destructive" className={ctaClass} disabled={busy} onClick={confirm}>
            {busy && <Loader2 className="animate-spin" />} {confirmLabel}
          </Button>
        </>
      }
    >
      {failed && <ModalError>{errorMessage}</ModalError>}
    </PortalModal>
  );
}
