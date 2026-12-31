'use client';

import * as React from 'react';
import Image, { type ImageProps } from 'next/image';
import { Hospital as HospitalIcon, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * next/image that falls back to a branded placeholder when the URL is missing
 * or fails to load. Admins paste image URLs from anywhere, and a broken link
 * otherwise shows the browser's broken-image icon and raw alt text.
 */
export function SafeImage({
  src,
  alt,
  fallbackIcon: Icon = HospitalIcon,
  className,
  ...props
}: Omit<ImageProps, 'src'> & { src?: string | null; fallbackIcon?: LucideIcon }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-secondary/15 via-secondary/10 to-primary/20"
      >
        <Icon className="h-1/3 max-h-12 w-1/3 max-w-12 text-secondary/40" />
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      unoptimized={/^https?:\/\//i.test(src)}
      onError={() => setFailed(true)}
      className={cn('object-cover', className)}
      {...props}
    />
  );
}
