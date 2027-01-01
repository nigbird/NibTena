// Shortened forms of personal data for logs: enough to match two log lines,
// not enough to identify the person.

export function maskPhone(phone?: string | null): string {
  const value = String(phone ?? '');
  if (!value) return 'none';
  return value.length <= 6 ? '****' : `${value.slice(0, 3)}****${value.slice(-2)}`;
}

export function maskEmail(email?: string | null): string {
  const value = String(email ?? '');
  const at = value.lastIndexOf('@');
  if (at < 1) return value ? '****' : 'none';
  return `${value[0]}***${value.slice(at)}`;
}

/** Masks every email address inside a longer text, such as a mail server's error message. */
export function maskEmailsIn(text: string): string {
  return text.replace(/[^\s<>"',;:]+@[^\s<>"',;:]+/g, match => maskEmail(match));
}
