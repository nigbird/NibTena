import { isIP } from 'net';

/**
 * The address of the client, for rate limits and audit logs.
 *
 * Anyone can send an X-Forwarded-For header, and each proxy appends the address
 * it saw to the end, so only the entries our own proxies added can be trusted.
 * TRUSTED_PROXY_COUNT is how many proxies sit in front of the app (default 1):
 * with one, the last entry is the client; with a CDN and nginx it is the one
 * before that.
 */
export function clientIpFromForwardedFor(forwardedFor: string | null | undefined): string {
  const entries = (forwardedFor ?? '').split(',').map(e => e.trim()).filter(Boolean);
  if (entries.length === 0) return 'unknown';

  const configured = Number(process.env.TRUSTED_PROXY_COUNT);
  const proxies = Number.isInteger(configured) && configured > 0 ? configured : 1;
  return normalizeIp(entries[Math.max(0, entries.length - proxies)]);
}

// IIS adds the client's port ("1.2.3.4:50123"), which would make every
// connection look like a new client.
function normalizeIp(entry: string): string {
  let ip = entry.replace(/^\[([^\]]+)\](?::\d+)?$/, '$1').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
  ip = ip.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  return isIP(ip) ? ip.toLowerCase() : 'unknown';
}

/** Same, for the request being handled. Returns 'unknown' outside a request. */
export async function getClientIp(): Promise<string> {
  try {
    const { headers } = await import('next/headers');
    return clientIpFromForwardedFor((await headers()).get('x-forwarded-for'));
  } catch {
    return 'unknown';
  }
}
