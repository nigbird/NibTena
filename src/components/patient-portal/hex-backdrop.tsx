import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * Soft embossed honeycomb: a seamless tile of pointy-top white hexagons, each
 * lit from the top left with a faint shadow below, and a few raised a little
 * higher than the rest. Drawn as an SVG pattern so it covers any screen size
 * without an image file. Which hexagons are raised comes from a fixed seed, so
 * the server and the browser draw the same picture.
 */

type Tile = { radius: number; cols: number; rows: number; seed: number; raised: number };

/** Small deterministic random generator (mulberry32). */
function random(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points of a pointy-top hexagon of radius r centred on (cx, cy). */
function hexPoints(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

const tiles = {
  phone: { radius: 30, cols: 6, rows: 6, seed: 5, raised: 4 },
  desktop: { radius: 46, cols: 9, rows: 6, seed: 9, raised: 6 },
} satisfies Record<string, Tile>;

function cellsFor({ radius: R, cols, rows, seed, raised }: Tile) {
  const rand = random(seed);
  const lifted = new Set<string>();
  while (lifted.size < raised) lifted.add(`${Math.floor(rand() * cols)},${Math.floor(rand() * rows)}`);

  const w = Math.sqrt(3) * R;
  const h = 1.5 * R;
  const cells: { cx: number; cy: number; raised: boolean }[] = [];
  // One extra ring around the tile, so hexagons cut by its edges continue on the next tile.
  for (let row = -1; row <= rows; row++) {
    for (let col = -1; col <= cols; col++) {
      const c = ((col % cols) + cols) % cols;
      const r = ((row % rows) + rows) % rows;
      cells.push({ cx: col * w + (r % 2 ? w / 2 : 0), cy: row * h, raised: lifted.has(`${c},${r}`) });
    }
  }
  return { cells, width: cols * w, height: rows * h, r: R - 3 };
}

function HexPattern({ tile, className, fade }: { tile: keyof typeof tiles; className?: string; fade: string }) {
  const id = React.useId().replace(/:/g, '');
  const { cells, width, height, r } = React.useMemo(() => cellsFor(tiles[tile]), [tile]);
  const flat = cells.filter(c => !c.raised);
  const raised = cells.filter(c => c.raised);
  return (
    <svg className={cn('absolute inset-0 h-full w-full', className)} style={{ maskImage: fade, WebkitMaskImage: fade }}>
      <defs>
        <linearGradient id={`face${id}`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="hsl(40 33% 99.5%)" />
          <stop offset="1" stopColor="hsl(34 16% 94%)" />
        </linearGradient>
        <linearGradient id={`lift${id}`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="hsl(36 18% 96%)" />
        </linearGradient>
        <filter id={`soft${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={tile === 'phone' ? 2.5 : 3.5} />
        </filter>
        <pattern id={`hex${id}`} width={width} height={height} patternUnits="userSpaceOnUse">
          {/* Shadows first, blurred together, then the faces on top. */}
          <g filter={`url(#soft${id})`} fill="hsl(30 25% 30%)">
            {flat.map((c, i) => (
              <polygon key={i} points={hexPoints(c.cx + 1.5, c.cy + 3, r)} opacity={0.07} />
            ))}
            {raised.map((c, i) => (
              <polygon key={i} points={hexPoints(c.cx + 3, c.cy + 7, r)} opacity={0.13} />
            ))}
          </g>
          {flat.map((c, i) => (
            <polygon key={i} points={hexPoints(c.cx, c.cy, r)} fill={`url(#face${id})`} stroke="#fff" strokeOpacity={0.9} strokeWidth={1} />
          ))}
          {raised.map((c, i) => (
            <polygon key={i} points={hexPoints(c.cx, c.cy - 2, r)} fill={`url(#lift${id})`} stroke="#fff" strokeWidth={1.2} />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#hex${id})`} />
    </svg>
  );
}

// The honeycomb grows in from both side edges (high on the left, low on the
// right) and fades out before the content, so text and cards sit on a plain
// background.
const fades = {
  phone: [
    'radial-gradient(ellipse 85% 50% at 0% 22%, #000 0%, rgba(0,0,0,0.55) 45%, transparent 100%)',
    'radial-gradient(ellipse 85% 45% at 100% 82%, #000 0%, rgba(0,0,0,0.5) 45%, transparent 100%)',
  ].join(', '),
  desktop: [
    'radial-gradient(ellipse 42% 80% at 0% 40%, #000 0%, rgba(0,0,0,0.6) 45%, transparent 100%)',
    'radial-gradient(ellipse 38% 75% at 100% 68%, #000 0%, rgba(0,0,0,0.55) 45%, transparent 100%)',
  ].join(', '),
};

/**
 * Page background for the patient portal: fixed behind everything, so it stays
 * put while the content scrolls. Place it once, inside a `relative isolate` root.
 */
export function HexBackdrop({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background', className)}>
      <HexPattern tile="phone" fade={fades.phone} className="md:hidden" />
      <HexPattern tile="desktop" fade={fades.desktop} className="hidden md:block" />
    </div>
  );
}
