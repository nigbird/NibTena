import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * The portal's navigation icons: one set drawn on the same 24px grid with the
 * same stroke and rounded joins, so they read as a family. `active` adds a
 * soft tinted fill to each icon's main shape.
 */

export type NavIconProps = { active?: boolean; className?: string };

function Svg({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn('h-6 w-6', className)}
    >
      {children}
    </svg>
  );
}

/** Fill for the main shape: a light tint of the icon colour when active. */
const body = (active?: boolean) => (active ? { fill: 'currentColor', fillOpacity: 0.16 } : {});

export function HomeIcon({ active, className }: NavIconProps) {
  return (
    <Svg className={className}>
      <path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-5.5h-6v5.5H5A1.5 1.5 0 0 1 3.5 19z" {...body(active)} />
    </Svg>
  );
}

export function DoctorIcon({ active, className }: NavIconProps) {
  return (
    <Svg className={className}>
      <path d="M5 3.5h2M11 3.5h2" />
      <path d="M6 3.5v4.5a3 3 0 0 0 6 0V3.5" />
      <path d="M9 11v3a5 5 0 0 0 10 0v-1.5" />
      <circle cx="19" cy="10.5" r="2" {...body(active)} />
    </Svg>
  );
}

export function HospitalIcon({ active, className }: NavIconProps) {
  return (
    <Svg className={className}>
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" {...body(active)} />
      <path d="M12 7.5v4M10 9.5h4" />
      <path d="M10 20.5V17h4v3.5" />
    </Svg>
  );
}

export function BookingsIcon({ active, className }: NavIconProps) {
  return (
    <Svg className={className}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" {...body(active)} />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
      <path d="m9.2 14.8 1.9 1.9 3.7-3.7" />
    </Svg>
  );
}

export function ProfileIcon({ active, className }: NavIconProps) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="8" r="4" {...body(active)} />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </Svg>
  );
}

export function BackIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </Svg>
  );
}
