'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleUser, LogOut, Menu, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/icons';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { HexBackdrop } from '@/components/patient-portal/hex-backdrop';
import { PortalModal } from '@/components/patient-portal/modal';
import { initials } from '@/components/patient-portal/ui';
import { cn } from '@/lib/utils';

// The frame around every signed-in staff page (super admin, hospital admin and
// doctor): sidebar on larger screens, top bar with a pop-up menu on phones, and
// the same honeycomb background and gold highlights as the patient portal.
// Each portal only supplies its own links and account details.

export type StaffNavLink = { href: string; label: string; icon: LucideIcon };

export type StaffAccount = {
  name: string;
  /** Second line under the name: role, specialty, … */
  detail: string;
  imageUrl?: string | null;
  profileHref: string;
  onSignOut: () => void;
};

const activeTint = 'bg-[hsl(43_90%_70%/0.35)] text-[hsl(28_45%_16%)]';
const idleTint = 'text-[hsl(28_10%_38%)] hover:bg-[hsl(43_90%_70%/0.2)] hover:text-[hsl(28_45%_16%)]';
const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-secondary/40';

/** Page root with the honeycomb behind it. */
export function StaffBackdrop({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn('relative isolate min-h-[100dvh] w-full', className)}>
      <HexBackdrop />
      {children}
    </div>
  );
}

/** Shown while the session is being checked. */
export function StaffLoading() {
  return (
    <StaffBackdrop className="flex items-center justify-center">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-secondary/20 border-t-secondary" />
      <span role="status" className="sr-only">
        Loading…
      </span>
    </StaffBackdrop>
  );
}

function AccountAvatar({ account, className }: { account: StaffAccount; className?: string }) {
  return (
    <Avatar className={cn('h-10 w-10 shadow-sm ring-2 ring-white', className)}>
      {account.imageUrl && <AvatarImage src={account.imageUrl} alt="" className="object-cover" />}
      <AvatarFallback className="bg-gradient-to-br from-[hsl(46_95%_76%)] to-[hsl(41_88%_62%)] text-sm font-semibold text-[hsl(28_45%_16%)]">
        {initials(account.name)}
      </AvatarFallback>
    </Avatar>
  );
}

function AccountMenu({ account, side, children }: { account: StaffAccount; side: 'top' | 'bottom'; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="end" sideOffset={8} className="w-56 rounded-2xl border-black/[0.06] p-1.5">
        <DropdownMenuLabel className="px-2.5">
          <span className="block truncate">{account.name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">{account.detail}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer rounded-xl px-2.5 py-2">
          <Link href={account.profileHref}>
            <CircleUser /> Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer rounded-xl px-2.5 py-2" onClick={account.onSignOut}>
          <LogOut /> Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Phone navigation: a pop-up with one large tile per section. */
function MobileMenu({ links, isActive }: { links: StaffNavLink[]; isActive: (href: string) => boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-card text-[hsl(28_45%_16%)] shadow-[0_1px_3px_hsl(30_25%_30%/0.12)] ring-1 ring-black/[0.04] active:scale-95',
          focusRing
        )}
      >
        <Menu className="h-5 w-5" />
        <span className="sr-only">Open menu</span>
      </button>
      <PortalModal open={open} onOpenChange={setOpen} title="Menu" size="sm">
        <nav aria-label="Main" className="grid grid-cols-3 gap-2 pt-1">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  'flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-2xl px-1 py-3 text-center text-[13px] font-semibold leading-tight transition-colors',
                  active ? activeTint : cn('bg-background', idleTint),
                  focusRing
                )}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={1.8} />
                {label}
              </Link>
            );
          })}
        </nav>
      </PortalModal>
    </>
  );
}

export function StaffFrame({
  home,
  links,
  account,
  tools,
  children,
}: {
  /** The portal's dashboard, e.g. `/super-admin`. */
  home: string;
  links: StaffNavLink[];
  /** Leave out while the session is still loading. */
  account?: StaffAccount;
  /** Portal-specific control: above the account in the sidebar, in the top bar on phones. */
  tools?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href !== home && pathname.startsWith(`${href}/`));
  const sectionTitle =
    links.find(link => isActive(link.href))?.label ?? (account && pathname.startsWith(account.profileHref) ? 'Profile' : 'NibAppointment');

  return (
    <StaffBackdrop className="flex">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[228px] flex-col bg-background/80 shadow-[1px_0_0_hsl(30_20%_40%/0.06),8px_0_28px_-14px_hsl(30_30%_25%/0.25)] backdrop-blur-md md:flex lg:w-[264px]">
        <div className="flex h-16 items-center px-5">
          <Link href={home} className={cn('rounded-xl', focusRing)}>
            <Logo />
          </Link>
        </div>
        <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {account
            ? links.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] transition-colors',
                      active ? cn('font-semibold', activeTint) : cn('font-medium', idleTint),
                      focusRing
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.1 : 1.8} />
                    {label}
                  </Link>
                );
              })
            : [0, 1, 2, 3].map(i => <Skeleton key={i} className="h-11 rounded-2xl" />)}
        </nav>
        <div className="space-y-3 p-3">
          {tools}
          {account ? (
            <AccountMenu account={account} side="top">
              <button
                type="button"
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl bg-card/80 p-2.5 text-left shadow-sm ring-1 ring-black/[0.05] transition-colors hover:bg-card hover:ring-[hsl(40_80%_58%/0.55)]',
                  focusRing
                )}
              >
                <AccountAvatar account={account} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold leading-tight">{account.name}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{account.detail}</span>
                </span>
              </button>
            </AccountMenu>
          ) : (
            <Skeleton className="h-[60px] rounded-2xl" />
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:ml-[228px] lg:ml-[264px]">
        {/* Phones only: the sidebar is hidden there, so this holds the menu and account. */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 bg-background/90 px-4 shadow-[0_1px_0_hsl(30_20%_40%/0.05),0_8px_24px_-12px_hsl(30_30%_25%/0.28)] backdrop-blur-xl md:hidden">
          <MobileMenu links={links} isActive={isActive} />
          <p className="truncate font-headline text-base font-bold tracking-tight">{sectionTitle}</p>
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {tools}
            {account && (
              <AccountMenu account={account} side="bottom">
                <button type="button" aria-label="Your account" className={cn('shrink-0 rounded-full', focusRing)}>
                  <AccountAvatar account={account} className="h-9 w-9" />
                </button>
              </AccountMenu>
            )}
          </div>
        </header>
        <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:py-6 lg:gap-6 lg:p-8">{children}</main>
      </div>
    </StaffBackdrop>
  );
}
