import * as React from 'react';
import Link from 'next/link';
import { ChevronRight, Hospital as HospitalIcon, MapPin, Search, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { SafeImage } from './safe-image';

// Shared building blocks for the patient portal (/user). Every page composes
// these so spacing, cards, colours and states stay consistent across screens.
// Designed for phones first (one column, large touch targets, actions within
// thumb reach), then widened for tablets and desktops.

/** "Dr. Hawi Bekele" -> "HB"; skips titles so every avatar does not read "D". */
export function initials(name: string) {
  const words = name.replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map(w => w[0]).join('') || name.charAt(0)).toUpperCase();
}

/** Hides the browser's own (blue) clear button on type="search" inputs. */
export const hideNativeClear = '[&::-webkit-search-cancel-button]:appearance-none';

export const isExternalImage = (src: string) => /^https?:\/\//i.test(src);

/** The one filled brand style: buttons, selected chips, dates and slots. */
export const brandFill = 'bg-gradient-to-br from-[hsl(46_95%_76%)] to-[hsl(41_88%_62%)] text-[hsl(28_45%_16%)]';

/** Primary call-to-action sizing; pair with `variant="brand"`. */
export const ctaClass = 'h-12 rounded-2xl text-base font-semibold';
/** Sizing for Select triggers that sit next to a SearchField. */
export const filterTriggerClass = 'h-12 rounded-2xl bg-card shadow-sm';
/** Text inputs on patient forms: tall enough to tap, 16px text so iOS does not zoom. */
export const fieldClass =
  'h-12 rounded-xl border-border bg-background/60 px-4 text-base transition-colors focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-secondary/25 focus-visible:ring-offset-0 md:text-base';

/** Horizontal scroller without a visible scrollbar (chips, date strips, carousels). */
export const scrollRowClass =
  '-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

const pageWidths = {
  wide: 'max-w-6xl',
  medium: 'max-w-3xl',
  narrow: 'max-w-md',
} as const;

export function PageShell({
  size = 'wide',
  className,
  children,
}: {
  size?: keyof typeof pageWidths;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('mx-auto w-full space-y-5 px-4 py-5 sm:py-8', pageWidths[size], className)}>{children}</div>;
}

export const PortalCard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <Card
      ref={ref}
      className={cn('rounded-3xl border-0 bg-card shadow-[0_1px_2px_hsl(28_30%_20%/0.06),0_8px_24px_-12px_hsl(28_30%_20%/0.12)] ring-1 ring-black/[0.04]', className)}
      {...props}
    />
  )
);
PortalCard.displayName = 'PortalCard';

export function SectionTitle({
  title,
  subtitle,
  action,
  href,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  /** Shorthand for a "See all" link on the right. */
  href?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="font-headline text-[17px] font-bold tracking-tight sm:text-xl">{title}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-secondary hover:underline">
          See all <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

const iconTones = {
  brand: 'bg-secondary/10 text-secondary',
  success: 'bg-emerald-50 text-emerald-600',
  warning: 'bg-amber-50 text-amber-600',
  danger: 'bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground',
} as const;

export type Tone = keyof typeof iconTones;

const iconSizes = {
  sm: { box: 'h-9 w-9 rounded-xl', icon: 'h-4 w-4' },
  md: { box: 'h-12 w-12 rounded-2xl', icon: 'h-6 w-6' },
  lg: { box: 'h-16 w-16 rounded-2xl', icon: 'h-8 w-8' },
} as const;

export function IconBadge({
  icon: Icon,
  tone = 'brand',
  size = 'md',
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  size?: keyof typeof iconSizes;
  className?: string;
}) {
  return (
    <div className={cn('flex shrink-0 items-center justify-center', iconSizes[size].box, iconTones[tone], className)}>
      <Icon className={iconSizes[size].icon} />
    </div>
  );
}

const pillTones: Record<Tone, string> = {
  brand: 'bg-secondary/10 text-secondary ring-secondary/20',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  warning: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  danger: 'bg-red-50 text-red-700 ring-red-600/20',
  muted: 'bg-muted text-muted-foreground ring-border',
};

export function StatusPill({ tone = 'brand', className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', pillTones[tone], className)}>
      {children}
    </span>
  );
}

export function SpecialtyPill({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('inline-block max-w-full truncate rounded-full bg-secondary/10 px-2.5 py-0.5 text-xs font-medium text-secondary', className)}>
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="relative">
        <div aria-hidden className="absolute inset-0 -m-3 rounded-full bg-secondary/5" />
        <IconBadge icon={icon} tone="brand" size="lg" className="relative rounded-full" />
      </div>
      <h3 className="mt-5 font-headline text-lg font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-xs text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export const SearchField = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={ref}
        type="search"
        className={cn(
          'h-12 rounded-2xl border-0 bg-card pl-12 text-base shadow-sm ring-1 ring-black/[0.06] focus-visible:ring-2 focus-visible:ring-secondary/30 focus-visible:ring-offset-0 md:text-base',
          hideNativeClear,
          className
        )}
        {...props}
      />
    </div>
  )
);
SearchField.displayName = 'SearchField';

export const PhoneInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <div className="flex">
      <span className="inline-flex h-12 items-center rounded-l-xl border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
        +251
      </span>
      <Input ref={ref} type="tel" className={cn('h-12 rounded-l-none rounded-r-xl text-base', className)} {...props} />
    </div>
  )
);
PhoneInput.displayName = 'PhoneInput';

export function FilterChip({
  active,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'shrink-0 snap-start whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-all',
        active
          ? cn('shadow-sm', brandFill)
          : 'bg-card text-foreground/80 ring-1 ring-black/[0.08] hover:bg-[hsl(43_90%_70%/0.20)] hover:text-foreground hover:ring-[hsl(40_80%_58%/0.55)]',
        className
      )}
      {...props}
    />
  );
}

/** A horizontally scrolling row of FilterChips with a single selected value. */
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  allLabel = 'All',
  hideAll = false,
}: {
  options: readonly T[];
  value: T | 'all';
  onChange: (value: T | 'all') => void;
  allLabel?: string;
  /** Leave out the "All" chip when one option must always be chosen. */
  hideAll?: boolean;
}) {
  return (
    <div className={scrollRowClass} role="group">
      {!hideAll && (
        <FilterChip active={value === 'all'} onClick={() => onChange('all')}>
          {allLabel}
        </FilterChip>
      )}
      {options.map(option => (
        <FilterChip key={option} active={value === option} onClick={() => onChange(option)}>
          {option}
        </FilterChip>
      ))}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="grid rounded-2xl bg-black/[0.04] p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(option => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'rounded-xl px-3 py-2.5 text-sm font-semibold capitalize transition-all',
            value === option ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

export function DetailRow({ icon, label, children }: { icon: LucideIcon; label?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <IconBadge icon={icon} size="sm" />
      <div className="min-w-0 text-sm">
        {label && <p className="text-xs text-muted-foreground">{label}</p>}
        <div className="font-medium text-foreground">{children}</div>
      </div>
    </div>
  );
}

/** Single-card screens: payment notices, profile forms, errors. */
export function CenteredCard({
  icon,
  tone = 'brand',
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <PageShell size="narrow" className="sm:py-12">
      <PortalCard className="p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <IconBadge icon={icon} tone={tone} size="lg" />
          <h1 className="mt-5 font-headline text-2xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{description}</p>}
        </div>
        {children && <div className="mt-7">{children}</div>}
      </PortalCard>
    </PageShell>
  );
}

/**
 * The screen's main action. On phones it is pinned to the bottom of the screen
 * (within thumb reach, above the safe area); from `lg` it sits in the page flow.
 * Pages that use it must leave room at the bottom (the layout does this for
 * routes without the bottom navigation).
 */
export function StickyActionBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.15)] backdrop-blur',
        'lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none',
        className
      )}
    >
      <div className="mx-auto max-w-3xl">{children}</div>
    </div>
  );
}

export function DoctorRow({
  doctor,
  href,
  hospitalName,
}: {
  doctor: { name: string; specialty: string; imageUrl?: string | null };
  href: string;
  hospitalName?: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-4 rounded-3xl bg-card p-3 pr-4 ring-1 ring-black/[0.05] transition-all hover:shadow-md hover:ring-[hsl(40_80%_58%/0.55)] active:scale-[0.99]"
    >
      <Avatar className="h-16 w-16 rounded-2xl">
        {doctor.imageUrl && <AvatarImage src={doctor.imageUrl} alt={doctor.name} className="object-cover" />}
        <AvatarFallback className="rounded-2xl bg-gradient-to-br from-secondary/15 to-primary/30 text-lg font-bold text-secondary">
          {initials(doctor.name)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-semibold text-foreground">{doctor.name}</h3>
        <p className="truncate text-sm font-medium text-secondary">{doctor.specialty}</p>
        {hospitalName && (
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
            <HospitalIcon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{hospitalName}</span>
          </p>
        )}
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-[hsl(36_75%_42%)]" />
    </Link>
  );
}

/**
 * A hospital as a compact row on phones (thumbnail, name, city) and as an image
 * card from `sm` up, so long lists stay short to scroll on a phone.
 */
export function HospitalCard({
  hospital,
  layout = 'responsive',
}: {
  hospital: { id: number; name: string; city: string; imageUrl?: string | null };
  /** `card` always shows the large image card, e.g. in a horizontal scroller. */
  layout?: 'responsive' | 'card';
}) {
  const card = layout === 'card';
  return (
    <Link
      href={`/user/hospitals/${hospital.id}`}
      className={cn(
        'group flex h-full overflow-hidden rounded-3xl bg-card ring-1 ring-black/[0.05] transition-all hover:shadow-lg hover:ring-[hsl(40_80%_58%/0.55)] active:scale-[0.99]',
        card ? 'flex-col' : 'items-center gap-4 p-3 pr-4 sm:flex-col sm:items-stretch sm:gap-0 sm:p-0'
      )}
    >
      <div
        className={cn(
          'relative shrink-0 overflow-hidden bg-muted',
          card ? 'aspect-[16/10] w-full' : 'h-16 w-16 rounded-2xl sm:aspect-[16/10] sm:h-auto sm:w-full sm:rounded-none'
        )}
      >
        <SafeImage
          src={hospital.imageUrl}
          alt={hospital.name}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 64px"
          className="transition-transform duration-500 group-hover:scale-105"
        />
        <div aria-hidden className={cn('absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent', !card && 'hidden sm:block')} />
      </div>
      <div className={cn('flex min-w-0 flex-1 items-center justify-between gap-3', card ? 'p-4' : 'sm:p-4')}>
        <div className="min-w-0">
          <h3 className="truncate font-headline font-bold">{hospital.name}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-secondary" /> {hospital.city}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-[hsl(36_75%_42%)]" />
      </div>
    </Link>
  );
}
