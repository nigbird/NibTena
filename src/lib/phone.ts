// Ethiopian phone numbers. Client-safe: no server imports.
//
// Canonical storage form is 251 followed by the 9-digit national number with no
// leading 0, e.g. 251911234567. People type numbers many ways (0911 23 45 67,
// +251 911 234 567, 911234567), and all of them must map to that one form, or
// the same person gets several patient records and the SMS goes nowhere.

/** Any typed or stored form -> "251XXXXXXXXX" ('' when there are no digits). */
export function toCanonicalPhone(input?: string | null): string {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('251')) digits = digits.slice(3);
  digits = digits.replace(/^0+/, '');
  return digits ? `251${digits}` : '';
}

/**
 * Keeps what a phone field shows to the 9 national digits as the person types:
 * a leading 0 is dropped, and a pasted +251 / 00251 prefix is removed.
 */
export function toLocalDigits(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.length > 9 && digits.startsWith('00251')) digits = digits.slice(5);
  else if (digits.length > 9 && digits.startsWith('251')) digits = digits.slice(3);
  return digits.replace(/^0+/, '').slice(0, 9);
}

/** Ethio telecom (9…) and Safaricom (7…) mobile numbers. */
export function isValidEthiopianMobile(input?: string | null): boolean {
  return /^251[79]\d{8}$/.test(toCanonicalPhone(input));
}

/** "949602907" -> "949 602 907", partial input formatted as far as it goes. */
export function formatLocalDigits(local: string): string {
  return [local.slice(0, 3), local.slice(3, 6), local.slice(6, 9)].filter(Boolean).join(' ');
}

/** Any form -> "+251 949 602 907". */
export function formatPhone(input?: string | null): string {
  const canonical = toCanonicalPhone(input);
  return canonical ? `+251 ${formatLocalDigits(canonical.slice(3))}` : '';
}

/**
 * The form an older normalizer stored for a number typed with its leading 0
 * (it prefixed 251 without dropping the 0): 251911… was saved as 2510911….
 */
export function legacyPhoneForm(canonical: string): string | null {
  return /^251\d{9}$/.test(canonical) ? `2510${canonical.slice(3)}` : null;
}
