'use client';

import * as React from 'react';
import { AlertCircle, Check, CheckCircle2, Lock, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatLocalDigits, toLocalDigits } from '@/lib/phone';
import { brandFill, type Tone } from './ui';

// Sign-in and verification screens, shared by every portal: one simple card
// centred on a light honeycomb background, on phones and desktop alike.

export function Stepper({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="mb-6 flex items-center gap-2" aria-label="Progress">
      {steps.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={label} className={cn('flex items-center gap-2', index < steps.length - 1 && 'flex-1')}>
            <span
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors',
                done && brandFill,
                active && 'bg-secondary/10 text-secondary ring-2 ring-secondary',
                !done && !active && 'bg-muted text-muted-foreground'
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className={cn('text-xs font-semibold', active ? 'text-foreground' : 'text-muted-foreground')}>{label}</span>
            {index < steps.length - 1 && (
              <span className={cn('h-px flex-1 rounded-full', done ? 'bg-secondary' : 'bg-border')} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

const iconTones: Record<Tone, string> = {
  brand: 'bg-secondary/10 text-secondary ring-secondary/15',
  success: 'bg-emerald-50 text-emerald-600 ring-emerald-600/15',
  warning: 'bg-amber-50 text-amber-600 ring-amber-600/15',
  danger: 'bg-red-50 text-red-600 ring-red-600/15',
  muted: 'bg-muted text-muted-foreground ring-border',
};

export function AuthShell({
  icon: Icon,
  tone = 'brand',
  title,
  description,
  steps,
  currentStep = 0,
  children,
  footer,
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  description?: React.ReactNode;
  steps?: readonly string[];
  currentStep?: number;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** Adjusts the height, for pages without the patient portal's header. */
  className?: string;
}) {
  return (
    <div className={cn('relative isolate flex min-h-[calc(100dvh-7.5rem)] items-center justify-center px-4 pb-10 pt-14 md:min-h-[calc(100dvh-4rem)] md:py-16', className)}>
      <div className="relative w-full max-w-[400px] animate-in fade-in-0 duration-500">
        {/* The icon sits on the card's top edge. */}
        <span
          className={cn(
            'absolute left-1/2 top-0 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ring-[6px] ring-card shadow-lg shadow-[hsl(28_40%_30%/0.12)]',
            tone === 'brand' ? brandFill : iconTones[tone]
          )}
        >
          <Icon className="h-7 w-7" />
        </span>
        <section className="rounded-[28px] bg-card/95 px-6 pb-7 pt-12 shadow-[0_30px_70px_-30px_hsl(28_45%_18%/0.40)] ring-1 ring-black/[0.04] backdrop-blur sm:px-8 sm:pb-8">
          {steps && <Stepper steps={steps} current={currentStep} />}
          <div className="text-center">
            <h1 className="font-headline text-[22px] font-bold leading-tight tracking-tight sm:text-2xl">{title}</h1>
            {description && <p className="mx-auto mt-1.5 max-w-xs text-balance text-sm leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          {children && <div className="mt-6">{children}</div>}
          {footer && <div className="mt-5 text-center text-xs text-muted-foreground">{footer}</div>}
        </section>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[hsl(28_20%_40%)]">
          <Lock className="h-3.5 w-3.5" /> Protected by NIB International Bank
        </p>
      </div>
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-2 flex items-center gap-1.5 text-sm font-medium text-destructive">
      <AlertCircle className="h-4 w-4 shrink-0" /> {children}
    </p>
  );
}

function EthiopiaFlag() {
  return (
    <svg viewBox="0 0 24 16" aria-hidden className="h-4 w-6 shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/10">
      <rect width="24" height="16" fill="#DA121A" />
      <rect width="24" height="10.67" fill="#FCDD09" />
      <rect width="24" height="5.33" fill="#078930" />
      <circle cx="12" cy="8" r="3.6" fill="#0F47AF" />
      <path
        fill="#FCDD09"
        d="M12 5.4l.6 1.85h1.95l-1.58 1.15.6 1.85L12 9.1l-1.57 1.15.6-1.85-1.58-1.15h1.95z"
      />
    </svg>
  );
}

/**
 * Phone number field with a fixed +251 prefix. `value` holds only the 9 national
 * digits; a leading 0 or a pasted +251 is removed as the person types.
 */
export const PhoneField = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    value: string;
    onValueChange: (localDigits: string) => void;
    valid?: boolean;
    error?: string;
  }
>(({ value, onValueChange, valid, error, className, id, ...props }, ref) => {
  const errorId = id ? `${id}-error` : undefined;
  return (
    <div>
      <div
        className={cn(
          'flex h-14 items-center rounded-2xl border bg-background/60 transition-all',
          'focus-within:border-secondary focus-within:bg-card focus-within:ring-4 focus-within:ring-secondary/15',
          error && 'border-destructive focus-within:border-destructive focus-within:ring-destructive/15',
          className
        )}
      >
        <span className="flex items-center gap-2 pl-4 pr-3 font-headline text-[15px] font-semibold text-foreground">
          <EthiopiaFlag /> +251
        </span>
        <span aria-hidden className="h-6 w-px bg-border" />
        <input
          ref={ref}
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          value={formatLocalDigits(value)}
          onChange={e => onValueChange(toLocalDigits(e.target.value))}
          className="h-full w-full min-w-0 bg-transparent px-3 font-headline text-lg font-medium tracking-wide outline-none placeholder:font-normal placeholder:text-muted-foreground/45 disabled:cursor-not-allowed disabled:opacity-60"
          {...props}
        />
        {valid && <CheckCircle2 aria-hidden className="mr-4 h-5 w-5 shrink-0 text-emerald-600 animate-in zoom-in-50" />}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
});
PhoneField.displayName = 'PhoneField';

/** Six single-digit boxes. Typing advances, Backspace goes back, a pasted code fills them all. */
export function OtpField({
  value,
  onChange,
  onComplete,
  length = 6,
  disabled,
  error,
}: {
  value: string;
  onChange: (code: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  disabled?: boolean;
  error?: string;
}) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  const focusAt = (index: number) => refs.current[Math.max(0, Math.min(length - 1, index))]?.focus();

  // Clearing the code (after a wrong attempt) sends the cursor back to the start.
  React.useEffect(() => {
    if (value === '' && !disabled) focusAt(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, disabled]);

  const commit = (next: string) => {
    const code = next.replace(/\D/g, '').slice(0, length);
    onChange(code);
    if (code.length === length) onComplete?.(code);
    return code;
  };

  const handleInput = (index: number, raw: string) => {
    const typed = raw.replace(/\D/g, '');
    if (!typed) return;
    // Several digits at once: autofill or paste into a single box.
    if (typed.length > 1) {
      const code = commit(value.slice(0, index) + typed);
      focusAt(code.length);
      return;
    }
    const chars = digits.slice();
    chars[index] = typed;
    const code = commit(chars.join('').slice(0, length));
    focusAt(Math.min(index + 1, code.length));
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[index]) {
        onChange(value.slice(0, index) + value.slice(index + 1));
      } else if (index > 0) {
        onChange(value.slice(0, index - 1));
        focusAt(index - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusAt(index - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusAt(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    e.preventDefault();
    const code = commit(pasted);
    focusAt(code.length);
  };

  return (
    <div>
      <div
        className={cn('grid gap-2 sm:gap-3', error && 'animate-shake')}
        style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
        role="group"
        aria-label="Verification code"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={el => {
              refs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${index + 1} of ${length}`}
            aria-invalid={!!error}
            maxLength={index === 0 ? length : 1}
            value={digit}
            disabled={disabled}
            autoFocus={index === 0}
            onChange={e => handleInput(index, e.target.value)}
            onKeyDown={e => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={e => e.target.select()}
            className={cn(
              'aspect-square h-auto w-full min-w-0 rounded-2xl border bg-background/60 text-center font-headline text-2xl font-bold caret-secondary outline-none transition-all',
              'focus:border-secondary focus:bg-card focus:ring-4 focus:ring-secondary/15',
              'disabled:cursor-not-allowed disabled:opacity-60',
              digit && 'border-secondary/40 bg-secondary/5',
              error && 'border-destructive bg-red-50/60 text-destructive focus:border-destructive focus:ring-destructive/15'
            )}
          />
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

/** Centred spinner for Suspense fallbacks on the auth screens. */
export function AuthLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" aria-busy="true" aria-live="polite">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-secondary/20 border-t-secondary" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
