
'use client';

import { useState, useEffect, useMemo } from 'react';
import { Hospital as HospitalIcon } from 'lucide-react';
import { getHospitalsAndCities } from './actions';
import type { Hospital } from '@/lib/definitions';
import { Skeleton } from '@/components/ui/skeleton';
import { ChipRow, EmptyState, HospitalCard, PageShell, PortalCard, SearchField } from '@/components/patient-portal/ui';


function HospitalListSkeleton() {
    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...Array(3)].map((_, i) => (
                <PortalCard key={i} className="flex items-center gap-4 overflow-hidden p-3 sm:block sm:p-0">
                    <Skeleton className="h-16 w-16 shrink-0 rounded-2xl sm:aspect-[16/10] sm:h-auto sm:w-full sm:rounded-none" />
                    <div className="flex-1 space-y-2 sm:p-4">
                        <Skeleton className="h-5 w-3/4" />
                        <Skeleton className="h-4 w-1/2" />
                    </div>
                </PortalCard>
            ))}
        </div>
    )
}


export default function HospitalsPage() {
    const [hospitals, setHospitals] = useState<Hospital[]>([]);
    const [cities, setCities] = useState<string[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCity, setSelectedCity] = useState('all');

    useEffect(() => {
        setIsLoading(true);
        getHospitalsAndCities()
            .then(({ hospitals, cities }) => {
                setHospitals(hospitals as Hospital[]);
                setCities(cities);
            })
            .finally(() => setIsLoading(false));
    }, []);

    const filteredHospitals = useMemo(() => {
        return hospitals.filter(hospital => {
            const cityMatch = selectedCity === 'all' || hospital.city === selectedCity;
            const term = searchTerm.trim().toLowerCase();
            const searchTermMatch = term === '' || hospital.name.toLowerCase().includes(term) || hospital.city.toLowerCase().includes(term);
            return cityMatch && searchTermMatch;
        });
    }, [hospitals, searchTerm, selectedCity]);

    return (
        <PageShell>
            <div className="space-y-3">
                <SearchField
                    placeholder="Search hospitals"
                    aria-label="Search hospitals"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
                {cities.length > 1 && (
                    <ChipRow options={cities} value={selectedCity} onChange={setSelectedCity} allLabel="All cities" />
                )}
            </div>
            {isLoading ? (
                <HospitalListSkeleton />
            ) : filteredHospitals.length > 0 ? (
                <>
                    <p className="text-sm text-muted-foreground">
                        {filteredHospitals.length} {filteredHospitals.length === 1 ? 'hospital' : 'hospitals'}
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                        {filteredHospitals.map((hospital) => (
                            <HospitalCard key={hospital.id} hospital={hospital} />
                        ))}
                    </div>
                </>
            ) : (
                <EmptyState
                    icon={HospitalIcon}
                    title="No hospitals found"
                    description="No hospitals match your search. Try a different name or city."
                />
            )}
        </PageShell>
    );
}
