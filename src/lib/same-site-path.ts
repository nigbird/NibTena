/**
 * Returns `target` only if it is a path on this site, otherwise null. Used for
 * "where to go next" values from the address bar, which anyone can put a link to
 * another site into. Browsers treat "//host" and "/\host" as other sites.
 */
export function sameSitePath(target: string | null | undefined): string | null {
  if (!target || !target.startsWith('/')) return null;
  try {
    const base = 'https://same-site.invalid';
    const url = new URL(target, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}
