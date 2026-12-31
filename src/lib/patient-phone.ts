import { prisma } from '@/lib/prisma';
import { legacyPhoneForm } from '@/lib/phone';

/**
 * Patients who typed their number with a leading 0 were stored as 2510XXXXXXXXX
 * before phone numbers were normalized properly. When such a patient signs in
 * or books again, move their record to the canonical number so they keep their
 * appointment history instead of getting a second, empty record.
 *
 * Does nothing when a record already exists under the canonical number.
 */
export async function adoptLegacyPatientPhone(canonical: string): Promise<void> {
  const legacy = legacyPhoneForm(canonical);
  if (!legacy) return;
  try {
    const [current, old] = await Promise.all([
      prisma.patient.findUnique({ where: { phone: canonical }, select: { id: true } }),
      prisma.patient.findUnique({ where: { phone: legacy }, select: { id: true } }),
    ]);
    if (current || !old) return;
    await prisma.patient.update({ where: { id: old.id }, data: { phone: canonical } });
  } catch (error) {
    // A concurrent request may have created or moved the record first; the
    // caller's own lookup or upsert then finds it under the canonical number.
    console.warn('[adoptLegacyPatientPhone] could not move legacy record:', (error as Error).message);
  }
}
