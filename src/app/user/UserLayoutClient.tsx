'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Stethoscope } from 'lucide-react';
import { BackIcon } from '@/components/patient-portal/nav-icons';
import BottomNavbar, { navLinksFor, isNavLinkActive } from '@/components/bottom-navbar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useContext, useEffect, useState } from 'react';
import { PatientContext } from '@/context/PatientContext';
import Link from 'next/link';
import { initials } from '@/components/patient-portal/ui';
import { HexBackdrop } from '@/components/patient-portal/hex-backdrop';

const pageTitles: { [key: string]: string } = {
  '/user': 'Home',
  '/user/doctors': 'Doctors',
  '/user/hospitals': 'Hospitals',
  '/user/appointments': 'My bookings',
  '/user/profile': 'Profile',
  '/user/payment-error': 'Payment',
};

const getTitleForPath = (path: string) => {
  if (pageTitles[path]) return pageTitles[path];
  if (path.startsWith('/user/doctors/')) return 'Doctor';
  if (path.startsWith('/user/hospitals/')) return 'Hospital';
  if (path.startsWith('/user/book/')) return 'Your details';
  if (path.startsWith('/user/search')) return 'Search';
  if (path.startsWith('/user/confirmation')) return 'Booking';
  if (path.startsWith('/user/pay/')) return 'Payment';
  if (path.startsWith('/user/verify')) return 'Verify';
  if (path.startsWith('/user/profile/setup')) return 'Edit profile';
  return 'NibAppointment';
};

/**
 * Task screens (choosing a time, filling in details, verifying, paying) hide
 * the bottom navigation so the screen's own action button can sit at the
 * bottom, within thumb reach, and nothing pulls the patient out of the flow.
 */
const isTaskRoute = (path: string) =>
  /^\/user\/doctors\/[^/]+/.test(path) ||
  ['/user/book/', '/user/verify', '/user/pay/', '/user/confirmation/', '/user/profile/setup'].some(prefix => path.startsWith(prefix));

function BrandMark({ light }: { light?: boolean }) {
  return (
    <Link href="/user" className="flex items-center gap-2.5">
      <span
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-xl md:h-9 md:w-9',
          light ? 'bg-white/10 ring-1 ring-white/20' : 'bg-gradient-to-br from-[hsl(28_31%_46%)] to-[hsl(28_40%_28%)]'
        )}
      >
        <Stethoscope className="h-[18px] w-[18px] text-[hsl(43_90%_75%)] md:h-5 md:w-5" />
      </span>
      <span className={cn('font-headline text-base font-bold tracking-tight md:text-lg', light ? 'text-white' : 'text-foreground')}>NibAppointment</span>
    </Link>
  );
}

function DesktopNav({ hasMiniAppSession, light }: { hasMiniAppSession: boolean; light?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
      {navLinksFor(hasMiniAppSession).map(({ href, label }) => {
        const active = isNavLinkActive(href, pathname);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-semibold transition-colors',
              light
                ? active
                  ? 'bg-white/15 text-white'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
                : active
                  ? 'bg-[hsl(43_90%_70%/0.35)] text-[hsl(28_45%_16%)]'
                  : 'text-[hsl(28_10%_42%)] hover:bg-[hsl(43_90%_70%/0.2)] hover:text-[hsl(28_45%_16%)]'
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function UserLayoutClient({
  children,
  hasMiniAppSession,
}: {
  children: React.ReactNode;
  hasMiniAppSession: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const { patient } = useContext(PatientContext);
  const isHomePage = pathname === '/user';
  // The home header is see-through over the hero until the page scrolls.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!isHomePage) return;
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isHomePage]);
  const pageTitle = getTitleForPath(pathname);
  const taskRoute = isTaskRoute(pathname);

  const isAuthenticated = !!session?.user || !!patient;
  const displayName = patient?.name || session?.user?.name || '';
  // The sign-in button is only for standalone web visitors who are not signed in.
  // Hidden on pages that already show the sign-in form (profile, bookings, verify).
  const showsSignInForm = /^\/user\/(profile|appointments|verify)(\/|$)/.test(pathname);
  const showLoginButton = !hasMiniAppSession && !isAuthenticated && !showsSignInForm;

  return (
    <div className="relative isolate flex min-h-[100dvh] flex-col">
      <HexBackdrop />
      <header
        className={cn(
          'sticky top-0 z-40 w-full',
          'transition-[background-color,box-shadow,backdrop-filter] duration-200',
          isHomePage && !scrolled
            ? 'bg-transparent'
            : 'bg-background/90 shadow-[0_1px_0_hsl(30_20%_40%/0.05),0_8px_24px_-12px_hsl(30_30%_25%/0.28)] backdrop-blur-xl'
        )}
      >
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 md:h-16">
          {isHomePage ? (
            <>
              <BrandMark />
            </>
          ) : (
            <>
              {!hasMiniAppSession && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="-ml-1 h-9 w-9 shrink-0 rounded-full bg-card text-[hsl(28_45%_16%)] shadow-[0_1px_3px_hsl(30_25%_30%/0.12)] ring-1 ring-black/[0.04] hover:bg-[hsl(43_90%_70%/0.25)] active:scale-95 md:hidden"
                  onClick={() => router.back()}
                >
                  <BackIcon className="h-5 w-5" />
                  <span className="sr-only">Back</span>
                </Button>
              )}
              <div className="hidden items-center gap-3 md:flex">
                <BrandMark />
                <span aria-hidden className="h-5 w-px bg-border" />
              </div>
              <h1 className="truncate font-headline text-base font-bold tracking-tight text-foreground md:text-base md:font-semibold md:text-muted-foreground">
                {pageTitle}
              </h1>
            </>
          )}

          <div className="ml-auto flex items-center gap-2">
            <DesktopNav hasMiniAppSession={hasMiniAppSession} />
            {isHomePage && isAuthenticated && (
              <Link href="/user/profile" aria-label="Your profile" className="md:hidden">
                <Avatar className="h-9 w-9 ring-2 ring-white shadow-sm">
                  <AvatarFallback className="bg-gradient-to-br from-[hsl(46_95%_76%)] to-[hsl(41_88%_62%)] text-[hsl(28_45%_16%)] text-sm font-semibold">
                    {displayName ? initials(displayName) : 'NA'}
                  </AvatarFallback>
                </Avatar>
              </Link>
            )}
            {showLoginButton && (
              <Button
                asChild
                size="sm"
                className={cn(
                  'h-8 rounded-full bg-[hsl(44_93%_70%)] px-4 text-[13px] font-semibold text-[hsl(28_45%_16%)] shadow-sm hover:bg-[hsl(41_88%_62%)] md:h-9 md:px-5 md:text-sm'
                )}
              >
                <Link href="/user/profile">Sign in</Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <main className={cn('flex-1', taskRoute ? 'pb-32 lg:pb-12' : 'pb-28 md:pb-12')}>{children}</main>
      {!taskRoute && <BottomNavbar hasMiniAppSession={hasMiniAppSession} />}
    </div>
  );
}
