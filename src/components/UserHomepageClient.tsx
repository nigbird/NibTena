'use client';

import { useState, useEffect, useContext, useMemo } from 'react';
import Link from 'next/link';
import { Building2, CalendarCheck, LayoutGrid, Stethoscope } from 'lucide-react';
import type { Hospital as HospitalType, Doctor } from '@prisma/client';
import { cn } from '@/lib/utils';
import { PatientContext } from '@/context/PatientContext';
import { SpecialtyBadge } from '@/components/patient-portal/specialty-icons';
import { HeroBackdrop } from '@/components/patient-portal/hero-backdrop';
import { HeroStethoscope } from '@/components/patient-portal/hero-stethoscope';
import { HomeSearch, type HomeSearchData } from '@/components/patient-portal/home-search';
import { DoctorRow, HospitalCard, SectionTitle, scrollRowClass } from '@/components/patient-portal/ui';

type PublicHospital = Pick<HospitalType, 'id' | 'name' | 'city' | 'imageUrl'>;
type PublicDoctor = Pick<Doctor, 'id' | 'name' | 'specialty' | 'imageUrl'>;

type UserHomepageClientProps = {
  topHospitals: PublicHospital[];
  featuredDoctors: PublicDoctor[];
  allData: HomeSearchData;
};

export default function UserHomepageClient({ topHospitals, featuredDoctors, allData }: UserHomepageClientProps) {
  const { patient } = useContext(PatientContext);
  const [firstName, setFirstName] = useState('');
  useEffect(() => setFirstName(patient?.name?.trim().split(/\s+/)[0] ?? ''), [patient]);

  const specialties = useMemo(
    () =>
      allData.specialties
        .map(s => s.trim())
        .filter((s, i, all) => s && all.findIndex(o => o.toLowerCase() === s.toLowerCase()) === i)
        .slice(0, 11),
    [allData.specialties]
  );
  // Desktop shows hospitals three to a row: only whole rows, so no gap at the end.
  const desktopHospitalCount = topHospitals.length < 3 ? topHospitals.length : topHospitals.length - (topHospitals.length % 3);
  // Rows of four on phones, counting the "All" tile: 3 or 7 specialties.
  const mobileSpecialtyCount = specialties.length >= 7 ? 7 : specialties.length >= 3 ? 3 : specialties.length;

  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const heroLinks = [
    { href: '/user/doctors', icon: Stethoscope, label: count(allData.doctors.length, 'doctor') },
    { href: '/user/hospitals', icon: Building2, label: count(allData.hospitals.length, 'hospital') },
    { href: '/user/appointments', icon: CalendarCheck, label: 'My bookings' },
  ];

  return (
    <div className="flex flex-col">
      {/* Hero: sits under the transparent header; above the sections below, so search results open over them. */}
      <section className="relative isolate z-20 -mt-14 overflow-x-clip rounded-b-[28px] pb-[clamp(3.5rem,15.5vw,5rem)] pt-[4.5rem] md:-mt-16 md:rounded-b-[40px] md:pb-12 md:pt-28 xl:pt-32">
        <HeroBackdrop className="rounded-b-[28px] md:rounded-b-[40px]" />
        <div className="mx-auto max-w-2xl px-4 md:text-center">
          <h1
            className={cn(
              'font-headline text-2xl font-bold leading-tight tracking-tight text-[hsl(28_45%_16%)] md:text-5xl md:leading-[1.1]',
              !firstName && 'xl:text-6xl xl:leading-[1.1]'
            )}
          >
            {firstName ? <>Hi {firstName},<br className="md:hidden" /> </> : null}
            <span className="bg-gradient-to-r from-[hsl(28_45%_34%)] to-[hsl(36_75%_42%)] bg-clip-text text-transparent">
              {firstName ? 'how can we help?' : 'Find the right doctor'}
            </span>
          </h1>
          <p className="mt-1.5 text-sm text-[hsl(28_20%_35%)] md:mt-3 md:text-lg">Book trusted doctors and hospitals in minutes.</p>
          <div className="relative mt-4 md:mt-8">
            <HeroStethoscope />
            <HomeSearch data={allData} />
          </div>
          {/* Phones have these in the tab bar. */}
          <nav aria-label="Shortcuts" className="mt-8 hidden justify-center gap-2.5 md:flex">
            {heroLinks.map(({ href, icon: Icon, label }) => (
              <Link
                key={href}
                href={href}
                className="flex h-10 items-center gap-2 rounded-full bg-white/60 px-4 text-sm font-semibold text-[hsl(28_40%_24%)] shadow-[inset_0_1px_0_#fff,0_6px_16px_-8px_hsl(30_55%_20%/0.35)] ring-1 ring-[hsl(38_60%_70%/0.35)] backdrop-blur-[6px] transition-colors hover:bg-white"
              >
                <Icon className="h-4 w-4 text-[hsl(34_75%_40%)]" /> {label}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-4 pt-6 md:space-y-10 md:pt-10">
        {specialties.length > 0 && (
          <section className="space-y-4">
            <SectionTitle title="Specialties" />
            {/* Phones: a 4-wide icon grid. Larger screens: one row of pills, whatever the count. */}
            <div className="grid grid-cols-4 gap-x-3 gap-y-4 md:flex md:flex-wrap md:gap-2.5">
              {specialties.map((specialty, i) => {
                return (
                  <Link
                    key={specialty}
                    href={`/user/doctors?specialty=${encodeURIComponent(specialty)}`}
                    className={cn(
                      'group flex-col items-center gap-1.5 text-center md:flex-row md:gap-2.5 md:rounded-2xl md:bg-card md:py-2 md:pl-2 md:pr-4 md:ring-1 md:ring-black/[0.05] md:transition-all md:hover:shadow-md md:hover:ring-[hsl(40_80%_58%/0.55)]',
                      // Phones: keep whole rows of four, the "All" tile covers the rest.
                      i >= mobileSpecialtyCount ? 'hidden md:flex' : 'flex'
                    )}
                  >
                    <SpecialtyBadge
                      specialty={specialty}
                      className="aspect-square w-full max-w-[64px] rounded-[20px] transition-transform duration-200 group-hover:-translate-y-0.5 group-active:scale-95 md:h-9 md:w-9 md:rounded-xl md:group-hover:translate-y-0"
                      iconClassName="h-[26px] w-[26px] md:h-[18px] md:w-[18px]"
                    />
                    <span className="line-clamp-2 w-full text-xs font-medium leading-tight text-[hsl(28_20%_30%)] md:w-auto md:whitespace-nowrap md:text-sm md:font-semibold md:text-foreground">{specialty}</span>
                  </Link>
                );
              })}
              <Link
                href="/user/doctors"
                className="group flex flex-col items-center gap-1.5 text-center md:flex-row md:gap-2 md:rounded-2xl md:bg-gradient-to-br md:from-[hsl(46_95%_80%)] md:to-[hsl(41_88%_64%)] md:px-4 md:py-2 md:text-[hsl(28_45%_16%)] md:shadow-sm md:transition-shadow md:hover:shadow-md"
              >
                <span className="flex aspect-square w-full max-w-[64px] items-center justify-center rounded-[20px] bg-gradient-to-br from-[hsl(46_95%_80%)] to-[hsl(41_88%_64%)] text-[hsl(28_45%_16%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] ring-1 ring-inset ring-[hsl(40_80%_55%/0.35)] transition-transform duration-200 group-hover:-translate-y-0.5 group-active:scale-95 md:aspect-auto md:h-auto md:w-auto md:bg-none md:shadow-none md:ring-0 md:group-hover:translate-y-0">
                  <LayoutGrid className="h-[24px] w-[24px] md:h-[18px] md:w-[18px]" strokeWidth={1.8} />
                </span>
                <span className="text-xs font-semibold text-[hsl(28_45%_16%)] md:text-sm"><span className="md:hidden">All</span><span className="hidden md:inline">All specialties</span></span>
              </Link>
            </div>
          </section>
        )}

        {topHospitals.length > 0 && (
          <section className="space-y-4">
            <SectionTitle title="Hospitals" href="/user/hospitals" />
            <div className={cn(scrollRowClass, 'gap-3 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0')}>
              {topHospitals.map((hospital, i) => (
                <div
                  key={hospital.id}
                  className={cn('w-[78%] shrink-0 snap-start sm:w-[46%] md:w-auto', i >= desktopHospitalCount && 'md:hidden')}
                >
                  <HospitalCard hospital={hospital} layout="card" />
                </div>
              ))}
            </div>
          </section>
        )}

        {featuredDoctors.length > 0 && (
          <section className="space-y-4">
            <SectionTitle title="Doctors you can book" href="/user/doctors" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {featuredDoctors.map(doctor => (
                <DoctorRow key={doctor.id} doctor={doctor} href={`/user/doctors/${doctor.id}`} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
