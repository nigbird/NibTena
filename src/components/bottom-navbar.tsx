'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BookingsIcon, DoctorIcon, HomeIcon, HospitalIcon, ProfileIcon } from '@/components/patient-portal/nav-icons';
import { cn } from '@/lib/utils';

const allNavLinks = [
  { href: '/user', label: 'Home', icon: HomeIcon },
  { href: '/user/doctors', label: 'Doctors', icon: DoctorIcon },
  { href: '/user/hospitals', label: 'Hospitals', icon: HospitalIcon },
  { href: '/user/appointments', label: 'Bookings', icon: BookingsIcon },
  { href: '/user/profile', label: 'Profile', icon: ProfileIcon },
];

/** Mini-app users have no Profile page: their identity comes from the Super App. */
export const navLinksFor = (hasMiniAppSession: boolean) =>
  hasMiniAppSession ? allNavLinks.filter(link => link.href !== '/user/profile') : allNavLinks;

export const isNavLinkActive = (href: string, pathname: string) =>
  href === '/user' ? pathname === '/user' : pathname.startsWith(href);

/** Phone-only tab bar; wider screens use the links in the header instead. */
export default function BottomNavbar({ hasMiniAppSession }: { hasMiniAppSession: boolean }) {
  const pathname = usePathname();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    // Hide the bar while the on-screen keyboard is up, so it does not cover the field being typed in.
    const vv = window.visualViewport;
    const detectKeyboard = () => {
      if (vv) setKeyboardOpen(window.innerHeight - vv.height > 120);
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) setKeyboardOpen(true);
    };
    const onFocusOut = () => setKeyboardOpen(false);

    vv?.addEventListener('resize', detectKeyboard);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      vv?.removeEventListener('resize', detectKeyboard);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  if (!pathname.startsWith('/user')) return null;
  const navLinks = navLinksFor(hasMiniAppSession);

  return (
    <nav
      aria-label="Main"
      aria-hidden={keyboardOpen}
      className={cn(
        'fixed inset-x-0 bottom-0 z-50 bg-background/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_hsl(30_20%_40%/0.05),0_-8px_24px_-12px_hsl(30_30%_25%/0.28)] backdrop-blur-xl transition-transform duration-300 ease-out md:hidden',
        keyboardOpen ? 'translate-y-full' : 'translate-y-0'
      )}
    >
      <div className="mx-auto grid h-16 max-w-lg" style={{ gridTemplateColumns: `repeat(${navLinks.length}, minmax(0, 1fr))` }}>
        {navLinks.map(({ href, label, icon: Icon }) => {
          const isActive = isNavLinkActive(href, pathname);
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors',
                isActive ? 'font-semibold text-[hsl(28_45%_16%)]' : 'font-medium text-[hsl(28_10%_48%)] active:text-[hsl(28_45%_16%)]'
              )}
            >
              {/* The current tab sits in a soft gold pill, matching the portal's buttons. */}
              <span
                className={cn(
                  'flex h-8 w-14 items-center justify-center rounded-full transition-all duration-200',
                  isActive
                    ? 'bg-gradient-to-br from-[hsl(46_95%_80%)] to-[hsl(42_90%_66%)] shadow-[0_2px_8px_-2px_hsl(40_80%_45%/0.45)]'
                    : 'group-active:bg-[hsl(43_90%_70%/0.2)]'
                )}
              >
                <Icon active={isActive} className="h-[22px] w-[22px]" />
              </span>
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
