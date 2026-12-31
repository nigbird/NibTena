'use client';

import { useState, useEffect, useContext, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  ChevronRight,
  LayoutGrid,
  Search,
} from 'lucide-react';
import type { Hospital as HospitalType, Doctor } from '@prisma/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/use-debounce';
import { PatientContext } from '@/context/PatientContext';
import { SpecialtyBadge } from '@/components/patient-portal/specialty-icons';
import { HeroBackdrop } from '@/components/patient-portal/hero-backdrop';
import { DoctorRow, HospitalCard, SectionTitle, hideNativeClear, initials, scrollRowClass } from '@/components/patient-portal/ui';

type PublicHospital = Pick<HospitalType, 'id' | 'name' | 'city' | 'imageUrl'>;
type PublicDoctor = Pick<Doctor, 'id' | 'name' | 'specialty' | 'imageUrl'>;

type UserHomepageClientProps = {
  topHospitals: PublicHospital[];
  featuredDoctors: PublicDoctor[];
  allData: { doctors: PublicDoctor[]; hospitals: PublicHospital[]; specialties: string[] };
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function Highlight({ text, highlight }: { text: string; highlight: string }) {
  const term = highlight.trim();
  if (!term) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegExp(term)})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === term.toLowerCase() ? (
          <mark key={i} className="bg-transparent font-bold text-secondary">
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
}

function SuggestionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li>
      <p className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{title}</p>
      <ul>{children}</ul>
    </li>
  );
}

function Suggestion({ href, onPick, leading, title, subtitle }: { href: string; onPick: (href: string) => void; leading: React.ReactNode; title: React.ReactNode; subtitle?: string }) {
  return (
    <li>
      <button
        type="button"
        onMouseDown={e => e.preventDefault()}
        onClick={() => onPick(href)}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/70 active:bg-muted"
      >
        {leading}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
      </button>
    </li>
  );
}

function HomeSearch({ allData }: { allData: UserHomepageClientProps['allData'] }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const debounced = useDebounce(query, 150);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    if (!q) return null;
    return {
      specialties: allData.specialties.filter(s => s.toLowerCase().includes(q)).slice(0, 4),
      hospitals: allData.hospitals.filter(h => h.name.toLowerCase().includes(q) || h.city.toLowerCase().includes(q)).slice(0, 4),
      doctors: allData.doctors.filter(d => d.name.toLowerCase().includes(q)).slice(0, 5),
    };
  }, [debounced, allData]);

  const hasResults = !!results && (results.specialties.length + results.hospitals.length + results.doctors.length > 0);

  const pick = (href: string) => {
    setOpen(false);
    inputRef.current?.blur();
    router.push(href);
  };

  return (
    <div className="relative">
      <form
        role="search"
        onSubmit={e => {
          e.preventDefault();
          if (query.trim()) pick(`/user/search?q=${encodeURIComponent(query.trim())}`);
        }}
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          aria-label="Search doctors, hospitals or specialties"
          placeholder="Doctor, hospital or specialty"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          className={cn(
            'h-12 w-full rounded-2xl bg-card pl-12 pr-4 text-base text-foreground shadow-lg shadow-[hsl(28_40%_30%/0.10)] outline-none ring-1 ring-black/[0.06] transition-shadow placeholder:text-muted-foreground/70 focus:ring-4 focus:ring-secondary/20 md:h-14',
            hideNativeClear
          )}
        />
      </form>

      {open && results && (
        <div className="absolute inset-x-0 z-50 mt-2 overflow-hidden rounded-2xl bg-card text-left text-foreground shadow-2xl ring-1 ring-black/5 animate-in fade-in-0 slide-in-from-top-1">
          {hasResults ? (
            <ul className="max-h-[60vh] overflow-y-auto pb-2">
              {results.specialties.length > 0 && (
                <SuggestionGroup title="Specialties">
                  {results.specialties.map(specialty => (
                    <Suggestion
                      key={specialty}
                      href={`/user/doctors?specialty=${encodeURIComponent(specialty)}`}
                      onPick={pick}
                      leading={<SpecialtyBadge specialty={specialty} className="h-9 w-9 rounded-xl" iconClassName="h-[18px] w-[18px]" />}
                      title={<Highlight text={specialty} highlight={debounced} />}
                    />
                  ))}
                </SuggestionGroup>
              )}
              {results.hospitals.length > 0 && (
                <SuggestionGroup title="Hospitals">
                  {results.hospitals.map(hospital => (
                    <Suggestion
                      key={hospital.id}
                      href={`/user/hospitals/${hospital.id}`}
                      onPick={pick}
                      leading={<span className="flex h-9 w-9 items-center justify-center rounded-xl bg-secondary/10 text-secondary"><Building2 className="h-4 w-4" /></span>}
                      title={<Highlight text={hospital.name} highlight={debounced} />}
                      subtitle={hospital.city}
                    />
                  ))}
                </SuggestionGroup>
              )}
              {results.doctors.length > 0 && (
                <SuggestionGroup title="Doctors">
                  {results.doctors.map(doctor => (
                    <Suggestion
                      key={doctor.id}
                      href={`/user/doctors/${doctor.id}`}
                      onPick={pick}
                      leading={
                        <Avatar className="h-9 w-9 rounded-xl">
                          {doctor.imageUrl && <AvatarImage src={doctor.imageUrl} alt="" className="object-cover" />}
                          <AvatarFallback className="rounded-xl bg-secondary/10 text-xs font-bold text-secondary">{initials(doctor.name)}</AvatarFallback>
                        </Avatar>
                      }
                      title={<Highlight text={doctor.name} highlight={debounced} />}
                      subtitle={doctor.specialty}
                    />
                  ))}
                </SuggestionGroup>
              )}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Nothing matches &ldquo;{debounced}&rdquo;. Try a doctor&apos;s name, a hospital or a specialty.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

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

  return (
    <div className="flex flex-col">
      {/* Hero: sits under the transparent header; light honeycomb, and search first. */}
      <section className="relative isolate -mt-14 rounded-b-[28px] pb-7 pt-[4.5rem] md:-mt-16 md:rounded-b-[40px] md:pb-14 md:pt-28">
        <HeroBackdrop className="rounded-b-[28px] md:rounded-b-[40px]" />
        <div className="mx-auto max-w-2xl px-4 md:text-center">
          <h1 className="font-headline text-2xl font-bold leading-tight tracking-tight text-[hsl(28_45%_16%)] md:text-5xl">
            {firstName ? <>Hi {firstName},<br className="md:hidden" /> </> : null}
            <span className="bg-gradient-to-r from-[hsl(28_45%_34%)] to-[hsl(36_75%_42%)] bg-clip-text text-transparent">
              {firstName ? 'how can we help?' : 'Find the right doctor'}
            </span>
          </h1>
          <p className="mt-1.5 text-sm text-[hsl(28_20%_35%)] md:mt-3 md:text-lg">Book trusted doctors and hospitals in minutes.</p>
          <div className="mt-4 md:mt-8">
            <HomeSearch allData={allData} />
          </div>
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
            <SectionTitle title="Popular hospitals" href="/user/hospitals" />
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
