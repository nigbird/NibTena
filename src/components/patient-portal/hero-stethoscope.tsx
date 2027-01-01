import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * A glossy gold stethoscope lying behind the home hero and passing under the
 * search bar. The same headset and chest piece are laid out twice:
 *
 * - Tablets and desktops: ear tips on the left, chest piece on the right.
 * - Phones: the headset comes in from the left edge of the screen, the chest
 *   piece sits beside the heading.
 *
 * Both hang off the search bar, not the hero, so the tube passes under the bar
 * however tall the text above is.
 *
 * Tubes get their round look from the same path stroked several times: a dark
 * edge, the body colour, then highlights shifted towards the light (top left).
 */

type Line = readonly [d: string, width: number];

const tube: Line[] = [
  ['M372 259.500C430 292 490 314 580 312C700 309 740 262 850 258C960 254 1010 300 1090 300C1165 300 1226 262 1222 214C1219 176 1186 156 1154 170', 23],
];
/** Phone drawing, in units of its 0.46 scale: diagonally under the bar, one dip below its middle, back under, and up to the chest piece. */
const phoneTube: Line[] = [['M146.3 314.3C217.4 354.3 260.9 371.7 319.6 400.0C369.6 423.9 423.9 452.2 469.6 452.2C521.7 452.2 543.5 404.3 587.0 369.6C641.3 326.1 769.6 358.7 767.4 265.2', 23]];
const arms: Line[] = [
  ['M343.7 243C310.8 224 275.6 256.8 213 225.3', 24],
  ['M343.7 243C310.8 224 321.6 177.2 263 138.7', 24],
  ['M328.1 234L381.8 265', 28],
];
const earTubes: Line[] = [
  ['M223.4 231.300C178.6 208.9 147.8 206.2 127.1 186.100C112.3 171.8 107.8 157.6 109.1 143.3', 9],
  ['M273.4 144.700C231.6 117.1 213.8 91.8 186.1 83.900C166.3 78.2 151.8 81.4 140.1 89.7', 9],
];
const earTips: Line[] = [
  ['M109 144.500L110.7 130.5', 17],
  ['M141 89L129.7 97.5', 17],
];
const stem: Line[] = [['M1168 164L1128 181.5', 14]];
const phoneStem: Line[] = [['M1088.400 276.600L1091.400 234', 14]];
const chest = { x: 1094, y: 197 };

const gold = { edge: 'hsl(33 78% 42%)', body: 'hsl(42 91% 59%)', light: 'hsl(47 100% 82%)' };
const steel = { edge: '#6f6962', body: '#c4beb6', light: '#fff' };
const rubber = { edge: '#2c241e', body: '#51463d', light: '#b3a79c' };

function Strokes({ lines, stroke, scale = 1, grow = 0, cap }: { lines: Line[]; stroke: string; scale?: number; grow?: number; cap?: 'round' }) {
  return (
    <>
      {lines.map(([d, width]) => (
        <path key={d} d={d} stroke={stroke} strokeWidth={width * scale + grow} strokeLinecap={cap} />
      ))}
    </>
  );
}

/** One rounded, shiny material over a set of lines. */
function Glossy({ lines, tone, soft, cap }: { lines: Line[]; tone: typeof gold; soft: string; cap?: 'round' }) {
  return (
    <>
      <Strokes lines={lines} stroke={tone.edge} grow={1.5} cap={cap} />
      <Strokes lines={lines} stroke={tone.body} grow={-1.5} cap={cap} />
      <g transform="translate(-2 -3)" filter={soft}>
        <Strokes lines={lines} stroke={tone.light} scale={0.36} cap={cap} />
        <Strokes lines={lines} stroke="#fff" scale={0.12} cap={cap} />
      </g>
    </>
  );
}

/** A slice of the chest piece's brushed-steel face, from its centre outwards. */
function wedge(from: number, to: number) {
  const point = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(chest.x + 60 * Math.cos(a)).toFixed(1)} ${(chest.y + 60 * Math.sin(a)).toFixed(1)}`;
  };
  return `M${chest.x} ${chest.y}L${point(from)}L${point(to)}Z`;
}

type Url = (name: string) => string;

/** Gradients and blurs, given a prefix so two drawings on one page do not clash. */
function Defs({ id, height }: { id: string; height: number }) {
  return (
    <defs>
      <linearGradient id={`steel${id}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fdfcfa" />
        <stop offset="0.45" stopColor="#b9b4ad" />
        <stop offset="0.6" stopColor="#efece7" />
        <stop offset="1" stopColor="#77716a" />
      </linearGradient>
      <linearGradient id={`rim${id}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6b6058" />
        <stop offset="1" stopColor="#2c241e" />
      </linearGradient>
      <clipPath id={`face${id}`}>
        <circle cx={chest.x} cy={chest.y} r="37" />
      </clipPath>
      {(
        [
          ['soft', 1.6],
          ['brushed', 3],
          ['shadow', 9],
        ] as const
      ).map(([name, blur]) => (
        <filter key={name} id={`${name}${id}`} filterUnits="userSpaceOnUse" x="40" y="0" width="1360" height={height}>
          <feGaussianBlur stdDeviation={blur} />
        </filter>
      ))}
    </defs>
  );
}

/** The gold tube with its shadow. */
function Tube({ lines, url }: { lines: Line[]; url: Url }) {
  return (
    <>
      <g transform="translate(9 16)" opacity="0.4" filter={url('shadow')}>
        <Strokes lines={lines} stroke="hsl(30 60% 26%)" />
      </g>
      <Glossy lines={lines} tone={gold} soft={url('soft')} />
    </>
  );
}

/** Ear tips, ear tubes and the two arms that join into the sleeve. */
function Headset({ url }: { url: Url }) {
  return (
    <>
      <g transform="translate(9 16)" opacity="0.4" filter={url('shadow')}>
        <Strokes lines={[...arms, ...earTubes, ...earTips]} stroke="hsl(30 60% 26%)" />
      </g>
      <Glossy lines={earTubes} tone={steel} soft={url('soft')} />
      <Glossy lines={earTips} tone={rubber} soft={url('soft')} cap="round" />
      <Glossy lines={arms} tone={gold} soft={url('soft')} />
      {/* Edges where the sleeve ends and where the gold meets the steel. */}
      <path
        d="M374.8 277.100L388.8 252.900M207.4 235.900L218.6 214.700M269.4 128.600L256.6 148.8"
        stroke={gold.edge}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  );
}

/** The bell underneath, a dark rubber rim, then the brushed face. */
function ChestPiece({ url }: { url: Url }) {
  return (
    <>
      <circle cx={chest.x + 9} cy={chest.y + 26} r="42" fill="hsl(30 60% 22%)" opacity="0.4" filter={url('shadow')} />
      <circle cx={chest.x + 4} cy={chest.y + 18} r="42" fill={url('rim')} />
      <circle cx={chest.x + 3} cy={chest.y + 14} r="41" fill={url('steel')} />
      <circle cx={chest.x + 2} cy={chest.y + 7} r="37" fill="#5a534c" />
      <circle cx={chest.x} cy={chest.y} r="44" fill={url('rim')} />
      <circle cx={chest.x} cy={chest.y} r="39" fill={url('steel')} />
      <g clipPath={url('face')}>
        <circle cx={chest.x} cy={chest.y} r="37" fill="#cbc6bf" />
        <g filter={url('brushed')}>
          <path d={wedge(-118, -62)} fill="#8b857e" />
          <path d={wedge(-58, -12)} fill="#fff" />
          <path d={wedge(2, 44)} fill="#a19b94" />
          <path d={wedge(52, 112)} fill="#fff" />
          <path d={wedge(122, 168)} fill="#9a948c" />
          <path d={wedge(176, 232)} fill="#fff" />
        </g>
      </g>
      <circle cx={chest.x} cy={chest.y} r="37" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.2" />
      <circle cx={chest.x} cy={chest.y} r="2.5" fill="#3a332d" />
    </>
  );
}

/** Heartbeat ring. Kept out of the drawing, so each beat does not redraw its blurs. */
function Heartbeat({ className }: { className: string }) {
  return (
    <span className={cn('absolute aspect-square -translate-x-1/2 -translate-y-1/2', className)}>
      <span className="block h-full w-full rounded-full border-2 border-[hsl(38_85%_48%)] opacity-0 motion-safe:animate-ping-soft" />
    </span>
  );
}

function useDrawing() {
  const id = React.useId().replace(/:/g, '');
  const url: Url = name => `url(#${name}${id})`;
  return { id, url };
}

const fadeIn = 'duration-700 motion-safe:animate-in motion-safe:fade-in-0';

function PhoneDrawing() {
  const { id, url } = useDrawing();
  return (
    // The centre of the search bar is at (195, 150) of the 390 x 265 drawing. Scales with the screen's width.
    <div className="absolute left-1/2 top-1/2 w-[calc(100%+2rem)] max-w-[520px] -translate-x-1/2 -translate-y-[56.6%] opacity-60 md:hidden">
      <svg viewBox="0 0 390 265" fill="none" className={cn('block h-auto w-full overflow-visible', fadeIn)}>
        <Defs id={id} height={640} />
        <g transform="translate(356 84) scale(0.54) translate(-1094 -197)">
          <Glossy lines={phoneStem} tone={steel} soft={url('soft')} />
        </g>
        <g transform="scale(0.46)">
          <Tube lines={phoneTube} url={url} />
        </g>
        <g transform="translate(54 137) scale(0.46) translate(-343.7 -243)">
          <Headset url={url} />
        </g>
        <g transform="translate(356 84) scale(0.54) translate(-1094 -197)">
          <ChestPiece url={url} />
        </g>
      </svg>
      <Heartbeat className="left-[91.3%] top-[31.7%] w-[12.5%]" />
    </div>
  );
}

function WideDrawing() {
  const { id, url } = useDrawing();
  return (
    // Drawn 1:1 in pixels at full size; the centre of the search bar is at (720, 260). Tablets show it smaller.
    <div className="absolute left-1/2 top-1/2 -ml-[630px] -mt-[200px] hidden h-[310px] w-[1260px] origin-[50%_200px] scale-[0.6] opacity-50 md:block lg:scale-[0.8] xl:scale-100">
      <svg viewBox="90 60 1260 310" fill="none" className={cn('h-full w-full overflow-visible', fadeIn)}>
        <Defs id={id} height={420} />
        <Glossy lines={stem} tone={steel} soft={url('soft')} />
        <Tube lines={tube} url={url} />
        <path d="M1149 159.500L1159 181" stroke={gold.edge} strokeWidth="2" strokeLinecap="round" />
        <Headset url={url} />
        <ChestPiece url={url} />
      </svg>
      <Heartbeat className="left-[79.7%] top-[44.2%] w-[7.2%]" />
    </div>
  );
}

/** Decorative; place it in the `relative` wrapper around the search bar. */
export function HeroStethoscope() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <PhoneDrawing />
      <WideDrawing />
    </div>
  );
}
