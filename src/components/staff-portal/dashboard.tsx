import * as React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { IconBadge, PortalCard } from '@/components/patient-portal/ui';
import { cn } from '@/lib/utils';

// Building blocks for the staff dashboards, so all three read the same.

/**
 * Chart colours: gold first, brown second. Checked for contrast on white and
 * for telling apart with colour blindness; keep the order.
 */
export const chartColors = { gold: '#bf8308', brown: '#8a4b14', grid: 'hsl(30 20% 92%)', text: 'hsl(20 10% 40%)' } as const;

export const chartTooltipStyle = {
  backgroundColor: '#fff',
  border: '1px solid hsl(30 20% 90%)',
  borderRadius: 14,
  boxShadow: '0 8px 24px -12px hsl(28 30% 20% / 0.35)',
  fontSize: 13,
} as const;

export function PageHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="font-headline text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-[15px] text-muted-foreground sm:text-base">{subtitle}</p>}
    </div>
  );
}

/** One headline number. With `href` the whole card is a link. */
export function StatCard({
  label,
  value,
  hint,
  icon,
  href,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: LucideIcon;
  href?: string;
  className?: string;
}) {
  const card = (
    <PortalCard
      className={cn(
        'h-full p-4 sm:p-5',
        href && 'transition-all group-hover:shadow-md group-hover:ring-[hsl(40_80%_58%/0.55)] group-active:scale-[0.99]',
        !href && className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug text-muted-foreground">{label}</p>
        <IconBadge icon={icon} size="sm" className="-mr-1 -mt-1" />
      </div>
      <p className="mt-2 font-headline text-2xl font-bold tracking-tight sm:text-[28px]">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </PortalCard>
  );
  if (!href) return card;
  return (
    <Link href={href} className={cn('group rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-secondary/40', className)}>
      {card}
    </Link>
  );
}

export function DashboardCard({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <PortalCard className={cn('flex min-w-0 flex-col p-5 sm:p-6', className)}>
      <h2 className="font-headline text-[17px] font-bold tracking-tight">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5 min-w-0 flex-1">{children}</div>
    </PortalCard>
  );
}

const statusStyles: Record<string, { bar: string; dot: string }> = {
  Confirmed: { bar: 'fill-[#bf8308]', dot: 'bg-[#bf8308]' },
  Completed: { bar: 'fill-[#8a4b14]', dot: 'bg-[#8a4b14]' },
  Cancelled: { bar: 'fill-[#c9c0b6]', dot: 'bg-[#c9c0b6]' },
};
const otherStatus = { bar: 'fill-muted-foreground', dot: 'bg-muted-foreground' };

/** Share of appointments in each status: one divided bar, then the exact numbers. */
export function StatusBreakdown({ data }: { data: { name: string; value: number }[] }) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  // Widths are SVG attributes, not inline styles, which the security policy blocks.
  const gap = 0.8;
  const shown = data.filter(item => item.value > 0);
  const scale = (100 - gap * Math.max(0, shown.length - 1)) / (total || 1);
  let x = 0;

  return (
    <div>
      <p className="font-headline text-3xl font-bold tracking-tight">{total.toLocaleString()}</p>
      <p className="text-xs text-muted-foreground">{total === 1 ? 'appointment in total' : 'appointments in total'}</p>
      <svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden className="mt-4 h-3.5 w-full overflow-hidden rounded-full">
        {total === 0 && <rect width="100" height="4" className="fill-muted" />}
        {shown.map(item => {
          const width = item.value * scale;
          const rect = <rect key={item.name} x={x} width={width} height="4" className={(statusStyles[item.name] ?? otherStatus).bar} />;
          x += width + gap;
          return rect;
        })}
      </svg>
      <ul className="mt-4 divide-y divide-black/[0.05]">
        {data.map(item => (
          <li key={item.name} className="flex items-center gap-3 py-3 text-sm">
            <span aria-hidden className={cn('h-2.5 w-2.5 shrink-0 rounded-full', (statusStyles[item.name] ?? otherStatus).dot)} />
            <span className="font-medium">{item.name}</span>
            <span className="ml-auto font-semibold tabular-nums">{item.value.toLocaleString()}</span>
            <span className="w-11 text-right tabular-nums text-muted-foreground">
              {total ? Math.round((item.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
