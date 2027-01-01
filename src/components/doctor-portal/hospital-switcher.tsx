'use client';

import { useContext } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DoctorPortalContext } from './doctor-portal-context';

/** Lets a doctor who works at several hospitals choose which one to see. */
export default function HospitalSwitcher() {
  const { doctorHospitals, activeHospitalId, setActiveHospitalId, doctor } = useContext(DoctorPortalContext);

  if (!doctor || !doctorHospitals || doctorHospitals.length <= 1) {
    return null;
  }

  return (
    <Select value={activeHospitalId?.toString()} onValueChange={value => setActiveHospitalId(Number(value))}>
      <SelectTrigger aria-label="Hospital" className="h-9 w-[132px] rounded-full bg-card md:h-11 md:w-full md:rounded-2xl">
        <SelectValue placeholder="Select hospital" />
      </SelectTrigger>
      <SelectContent>
        {doctorHospitals.map(hospital => (
          <SelectItem key={hospital.id} value={hospital.id.toString()}>
            {hospital.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
