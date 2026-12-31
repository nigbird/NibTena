'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useDebounce } from '@/hooks/use-debounce';
import { ChipRow, SearchField } from '@/components/patient-portal/ui';

type DoctorSearchProps = {
  specialties: string[];
  initialSpecialty?: string;
  initialQuery?: string;
};

export default function DoctorSearch({ specialties, initialSpecialty, initialQuery }: DoctorSearchProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [specialty, setSpecialty] = useState<string>(
    initialSpecialty && specialties.includes(initialSpecialty) ? initialSpecialty : 'all'
  );
  const [query, setQuery] = useState(initialQuery || '');
  const debouncedQuery = useDebounce(query.trim(), 300);

  useEffect(() => {
    const next = new URLSearchParams(searchParams.toString());
    if (specialty === 'all') next.delete('specialty');
    else next.set('specialty', specialty);
    if (debouncedQuery) next.set('q', debouncedQuery);
    else next.delete('q');
    next.delete('page');

    const nextSearch = next.toString();
    if (nextSearch === searchParams.toString()) return;
    router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
  }, [specialty, debouncedQuery, pathname, router, searchParams]);

  return (
    <div className="space-y-3">
      <SearchField
        placeholder="Search doctors or hospitals"
        value={query}
        onChange={e => setQuery(e.target.value)}
        aria-label="Search doctors or hospitals"
      />
      {specialties.length > 0 && (
        <ChipRow options={specialties} value={specialty} onChange={setSpecialty} allLabel="All specialties" />
      )}
    </div>
  );
}
