import * as React from 'react';
import {
  Baby,
  Bone,
  Brain,
  Ear,
  Eye,
  HeartPulse,
  Microscope,
  Pill,
  Ribbon,
  ScanFace,
  Stethoscope,
  Venus,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/*
 * Each specialty gets its own icon, drawn in the portal's dark brown on a
 * plain white tile. Specialties the rules do not know get the stethoscope.
 */

function Tooth({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M7.5 3.5C5 3.5 3.6 5.6 4 8.3c.4 2.4 1.5 3.6 1.9 6.1.4 2.7.9 6.1 2.5 6.1 1.8 0 1.4-5 3.6-5s1.8 5 3.6 5c1.6 0 2.1-3.4 2.5-6.1.4-2.5 1.5-3.7 1.9-6.1.4-2.7-1-4.8-3.5-4.8-1.9 0-2.8 1.2-4.5 1.2S9.4 3.5 7.5 3.5z" />
    </svg>
  );
}

type Icon = LucideIcon | typeof Tooth;

const rules: [RegExp, Icon][] = [
  [/cardio|heart/i, HeartPulse],
  [/neuro|brain|psych/i, Brain],
  [/pediat|paediat|child/i, Baby],
  [/ortho|bone|physio/i, Bone],
  [/dent|oral/i, Tooth],
  [/derma|skin|cosmet/i, ScanFace],
  [/ophthal|eye|optom/i, Eye],
  [/\bent\b|otolar|ear/i, Ear],
  [/gyn|obstet|women|matern/i, Venus],
  [/onco|cancer/i, Ribbon],
  [/lab|patho/i, Microscope],
  [/pharm/i, Pill],
  [/internal|general|family/i, Stethoscope],
];

const iconFor = (name: string): Icon => rules.find(([re]) => re.test(name))?.[1] ?? Stethoscope;

/** The specialty's icon tile. Size and rounding come from `className`. */
export function SpecialtyBadge({ specialty, className, iconClassName }: { specialty: string; className?: string; iconClassName?: string }) {
  const Icon = iconFor(specialty);
  return (
    <span
      className={cn(
        'flex items-center justify-center bg-card text-[hsl(28_40%_24%)] shadow-[0_1px_2px_hsl(30_25%_30%/0.08)] ring-1 ring-inset ring-black/[0.06]',
        className
      )}
    >
      <Icon className={cn('h-5 w-5', iconClassName)} strokeWidth={1.8} />
    </span>
  );
}
