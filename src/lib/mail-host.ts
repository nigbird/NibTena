import dns from 'dns';
import net from 'net';
import { prisma } from '@/lib/prisma';

/**
 * Where to connect for a mail server. The name is resolved here and the
 * connection made to that address, so the address that was checked is the one used.
 */
export type MailHost = { host: string; servername?: string };

const PRIVATE_V4 = new net.BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) {
  PRIVATE_V4.addSubnet(network, prefix, 'ipv4');
}
const PUBLIC_V6 = new net.BlockList();
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address: string): boolean {
  if (net.isIPv4(address)) return !PRIVATE_V4.check(address, 'ipv4');
  if (net.isIPv6(address)) return PUBLIC_V6.check(address, 'ipv6');
  return false;
}

const MAIL_PORTS = [25, 465, 587, 2525];

/**
 * Mail servers the platform itself uses may be inside the network; a hospital
 * may use them too, on the port the platform uses. Null when it is not one.
 */
async function platformMailPorts(hostname: string): Promise<number[] | null> {
  const name = hostname.trim().toLowerCase();
  const isSame = (host: string | undefined) => host?.trim().toLowerCase() === name;
  const shared = await prisma.emailSettings.findMany({
    where: { isGlobal: true, smtpHost: { equals: name, mode: 'insensitive' } },
    select: { smtpPort: true },
  });
  const ports = shared.map(s => s.smtpPort);
  if (isSame(process.env.SMTP_HOST)) ports.push(Number(process.env.SMTP_PORT || 587));
  const isListed = (process.env.EMAIL_PRIVATE_HOSTS ?? '').split(',').some(isSame);
  return ports.length > 0 || isListed ? [...MAIL_PORTS, ...ports] : null;
}

async function resolveAddress(hostname: string): Promise<string | null> {
  if (net.isIP(hostname)) return hostname;
  try {
    const [address] = await dns.promises.resolve4(hostname);
    if (address) return address;
  } catch {
    // not in DNS; the hosts file may still know it
  }
  try {
    return (await dns.promises.lookup(hostname)).address;
  } catch {
    return null;
  }
}

/**
 * Hospitals choose their own mail server, so theirs must be a public address on
 * a mail port: otherwise "Test connection" could be used to look around the
 * internal network. Settings made by the platform are not restricted.
 */
export async function resolveMailHost(
  hostname: string,
  port: number,
  { chosenByHospital }: { chosenByHospital: boolean },
): Promise<MailHost> {
  const address = await resolveAddress(hostname);
  if (chosenByHospital) {
    const platformPorts = await platformMailPorts(hostname);
    if (!(platformPorts ?? MAIL_PORTS).includes(port)) {
      throw new Error(`Port ${port} is not a mail port. Use ${MAIL_PORTS.join(', ')}.`);
    }
    if (!platformPorts) {
      if (!address) throw new Error('This mail server could not be found. Please check the host name.');
      if (!isPublicAddress(address)) throw new Error('This mail server address is not allowed.');
    }
  }
  if (!address || address === hostname) return { host: hostname };
  return { host: address, servername: hostname };
}
