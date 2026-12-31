"use client";
import { MapPin, Mail, Navigation, Phone } from 'lucide-react';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import { PortalCard, SectionTitle } from './ui';

// Leaflet touches `window` on import, so the map must never render on the server.
const HospitalMapClient = dynamic(() => import('./HospitalMapClient'), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-2xl bg-muted sm:h-72" />,
});

interface HospitalMapDisplayProps {
  latitude: number | null;
  longitude: number | null;
  mapDisplayAddress: string | null;
  city: string;
  address?: string | null;
  contactEmail: string;
  contactPhone: string;
}

function directionsUrl(lat: number | null, lng: number | null, query: string) {
  const destination = lat !== null && lng !== null ? `${lat},${lng}` : query;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/** Call / Directions / Email as three large buttons: what a patient wants from a hospital page. */
export function HospitalQuickActions({
  latitude,
  longitude,
  name,
  city,
  address,
  contactEmail,
  contactPhone,
}: Omit<HospitalMapDisplayProps, 'mapDisplayAddress'> & { name: string }) {
  const actions = [
    contactPhone && { href: `tel:${contactPhone.replace(/\s+/g, '')}`, label: 'Call', icon: Phone },
    {
      href: directionsUrl(latitude, longitude, [name, address, city].filter(Boolean).join(', ')),
      label: 'Directions',
      icon: Navigation,
      external: true,
    },
    contactEmail && { href: `mailto:${contactEmail}`, label: 'Email', icon: Mail },
  ].filter(Boolean) as { href: string; label: string; icon: typeof Phone; external?: boolean }[];

  return (
    <div className={cn('grid gap-2 sm:gap-3', actions.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {actions.map(({ href, label, icon: Icon, external }) => (
        <a
          key={label}
          href={href}
          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="flex flex-col items-center gap-1.5 rounded-2xl bg-card py-3 text-sm font-semibold text-foreground ring-1 ring-black/[0.05] transition-all hover:ring-[hsl(40_80%_58%/0.55)] active:scale-[0.97] sm:flex-row sm:justify-center sm:gap-2 sm:py-3.5"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary/10 text-secondary sm:h-8 sm:w-8">
            <Icon className="h-[18px] w-[18px]" />
          </span>
          {label}
        </a>
      ))}
    </div>
  );
}

export default function HospitalMapDisplay({
  latitude,
  longitude,
  mapDisplayAddress,
  city,
  address,
  contactEmail,
  contactPhone,
}: HospitalMapDisplayProps) {
  const displayAddress = address && city ? `${address}, ${city}` : city || 'Address not available';
  const hasLocation = latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined;

  return (
    <PortalCard className="space-y-4 p-4 sm:p-6">
      <SectionTitle title="Location & contact" />
      <div className={cn('grid grid-cols-1 gap-4', hasLocation && 'md:grid-cols-5 md:gap-6')}>
        <ul className="space-y-3 text-sm md:col-span-2">
          <li className="flex gap-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
            <div>
              <p className="font-medium">{displayAddress}</p>
              {mapDisplayAddress && mapDisplayAddress !== displayAddress && (
                <p className="mt-0.5 text-xs text-muted-foreground">{mapDisplayAddress}</p>
              )}
            </div>
          </li>
          {contactPhone && (
            <li className="flex gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
              <a href={`tel:${contactPhone.replace(/\s+/g, '')}`} className="font-medium hover:text-secondary hover:underline">
                {contactPhone}
              </a>
            </li>
          )}
          {contactEmail && (
            <li className="flex gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
              <a href={`mailto:${contactEmail}`} className="break-all font-medium hover:text-secondary hover:underline">
                {contactEmail}
              </a>
            </li>
          )}
        </ul>
        {hasLocation && (
          <div className="overflow-hidden rounded-2xl md:col-span-3 [&>div]:!h-56 sm:[&>div]:!h-72 [&>div]:!rounded-2xl">
            <HospitalMapClient latitude={latitude} longitude={longitude} />
          </div>
        )}
      </div>
    </PortalCard>
  );
}
