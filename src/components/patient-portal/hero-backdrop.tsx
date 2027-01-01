import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * Home hero background: a cream wash with layered gold hexagons clustered on
 * the right (large overlapping filled ones where it is dense, outlines and
 * small ones where it thins out). Filled ones are lit tiles: a bright top-left
 * edge and a soft shadow. Shapes come from a fixed seed, so the server and the
 * browser always draw the same picture.
 */

type Density = (x: number, y: number) => number; // x, y in 0..1; returns 0..1

type Layout = { width: number; height: number; radius: number; density: Density; seed: number };

type Shape = { cx: number; cy: number; r: number; kind: 'fill' | 'outline'; tone: number; opacity: number };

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

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Points of a flat-top hexagon of radius r centred on (cx, cy). */
function hexPoints(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function buildShapes({ width, height, radius: R, density, seed }: Layout): Shape[] {
  const rand = random(seed);
  const stepX = 1.5 * R;
  const stepY = Math.sqrt(3) * R;
  const back: Shape[] = [];
  const middle: Shape[] = [];
  const front: Shape[] = [];

  for (let col = -1; col * stepX < width + R; col++) {
    for (let row = -1; row * stepY < height + R; row++) {
      const cx = col * stepX;
      const cy = row * stepY + (col % 2 !== 0 ? stepY / 2 : 0);
      const d = clamp(density(cx / width, cy / height));
      const roll = rand();
      const pick = rand();
      const tone = Math.floor(rand() * 4);
      const size = rand();

      if (roll < d * 0.85) {
        // Dense area: filled hexagons, a few of them oversized so they overlap.
        if (pick < 0.16) {
          back.push({ cx, cy, r: R * (1.45 + size * 0.5), kind: 'fill', tone, opacity: 0.35 + d * 0.45 });
        } else if (pick < 0.78) {
          middle.push({ cx, cy, r: R * (0.86 + size * 0.1), kind: 'fill', tone, opacity: 0.3 + d * 0.6 });
        } else {
          front.push({ cx, cy, r: R * (0.92 + size * 0.3), kind: 'outline', tone, opacity: 0.45 + d * 0.4 });
        }
      } else if (roll < d * 0.85 + 0.12 * Math.sqrt(d)) {
        // Where it thins out: lone outlines and small hexagons.
        front.push(
          pick < 0.5
            ? { cx, cy, r: R * (0.75 + size * 0.2), kind: 'outline', tone, opacity: 0.35 + d * 0.3 }
            : { cx, cy, r: R * (0.4 + size * 0.2), kind: 'fill', tone, opacity: 0.35 + d * 0.4 }
        );
      }
    }
  }
  return [...back, ...middle, ...front];
}

// Gold, cream, amber and sand; each lit from the top left.
const tones = [
  ['hsl(46 95% 82%)', 'hsl(41 88% 64%)'],
  ['hsl(40 80% 99%)', 'hsl(38 55% 89%)'],
  ['hsl(40 90% 74%)', 'hsl(33 75% 58%)'],
  ['hsl(40 75% 90%)', 'hsl(35 60% 76%)'],
] as const;
const outlineColors = ['hsl(40 90% 98%)', 'hsl(40 85% 58%)', 'hsl(36 70% 52%)', 'hsl(40 90% 98%)'];

/** Keeps the strip under the see-through header clear (y in 0..1). */
const topClear = (y: number, edge: number) => (y < edge ? (edge - y) * 6 : 0);

const layouts = {
  /** Desktop: packed on the right, clear of the centred heading. */
  desktop: { width: 1440, height: 450, radius: 54, seed: 3, density: (x: number, y: number) => (x - 0.66) * 2.8 - topClear(y, 0.4) },
  /** Phone: a cluster in the top-right corner, thinning out before the stethoscope's tube below. */
  phone: { width: 420, height: 320, radius: 34, seed: 5, density: (x: number, y: number) => 1.05 - Math.hypot(1 - x, (y - 0.38) * 1.7) * 1.8 - topClear(y, 0.32) },
} satisfies Record<string, Layout>;

const shapeCache = new Map<keyof typeof layouts, Shape[]>();
function shapesFor(key: keyof typeof layouts) {
  let shapes = shapeCache.get(key);
  if (!shapes) {
    shapes = buildShapes(layouts[key]);
    shapeCache.set(key, shapes);
  }
  return shapes;
}

function HexLayer({ layout, className }: { layout: keyof typeof layouts; className?: string }) {
  const id = React.useId().replace(/:/g, '');
  const { width, height } = layouts[layout];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMaxYMid slice" className={cn('absolute inset-0 h-full w-full', className)}>
      <defs>
        {tones.map(([from, to], i) => (
          <linearGradient key={i} id={`hx${id}-${i}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
        <linearGradient id={`edge${id}`} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.25" />
          <stop offset="1" stopColor="hsl(34 70% 45%)" stopOpacity="0.25" />
        </linearGradient>
        <filter id={`drop${id}`} x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="3" dy="9" stdDeviation="8" floodColor="hsl(32 65% 32%)" floodOpacity="0.22" />
        </filter>
      </defs>
      {shapesFor(layout).map((s, i) =>
        s.kind === 'fill' ? (
          <polygon
            key={i}
            points={hexPoints(s.cx, s.cy, s.r)}
            fill={`url(#hx${id}-${s.tone})`}
            stroke={`url(#edge${id})`}
            strokeWidth={1.5}
            strokeLinejoin="round"
            filter={`url(#drop${id})`}
            opacity={s.opacity.toFixed(2)}
          />
        ) : (
          <polygon
            key={i}
            points={hexPoints(s.cx, s.cy, s.r)}
            fill="none"
            stroke={outlineColors[s.tone]}
            strokeWidth={1.6}
            strokeLinejoin="round"
            opacity={s.opacity.toFixed(2)}
          />
        )
      )}
    </svg>
  );
}

/** Decorative hero background; place it inside a `relative isolate` container. */
export function HeroBackdrop({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)}>
      <div className="absolute inset-0 bg-gradient-to-br from-[hsl(42_70%_97%)] via-[hsl(40_60%_94%)] to-[hsl(36_50%_89%)]" />
      <div className="absolute -right-24 -top-40 h-[28rem] w-[28rem] rounded-full bg-[hsl(44_95%_72%/0.35)] blur-3xl" />
      <div className="absolute -bottom-40 -left-24 hidden h-[24rem] w-[24rem] rounded-full bg-[hsl(44_95%_72%/0.25)] blur-3xl xl:block" />
      {/* A pool of light behind the heading and search. */}
      <div className="absolute inset-0 hidden bg-[radial-gradient(ellipse_46%_60%_at_50%_45%,rgba(255,255,255,0.85),transparent)] md:block" />
      <HexLayer layout="phone" className="md:hidden" />
      <HexLayer layout="desktop" className="hidden md:left-[20%] md:block xl:left-0" />
    </div>
  );
}
