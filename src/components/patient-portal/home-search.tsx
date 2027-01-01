'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, Search, X } from 'lucide-react';
import type { Doctor, Hospital } from '@prisma/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { useDebounce } from '@/hooks/use-debounce';
import { cn } from '@/lib/utils';
import { SpecialtyBadge } from './specialty-icons';
import { hideNativeClear, initials } from './ui';

export type HomeSearchData = {
  doctors: Pick<Doctor, 'id' | 'name' | 'specialty' | 'imageUrl'>[];
  hospitals: Pick<Hospital, 'id' | 'name' | 'city' | 'imageUrl'>[];
  specialties: string[];
};

type Item = { href: string; title: string; subtitle?: string; leading: React.ReactNode };
type Group = { title: string; items: Item[] };

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 0 = starts with the term, 1 = one of its words does, 2 = contains it, null = no match. */
function rank(text: string, term: string) {
  const value = text.toLowerCase();
  if (value.startsWith(term)) return 0;
  if (new RegExp(`[\\s.(-]${escapeRegExp(term)}`).test(value)) return 1;
  return value.includes(term) ? 2 : null;
}

/** The `limit` best matches, closest first; `fields` are in order of importance. */
function best<T>(list: T[], term: string, fields: (item: T) => string[], limit: number) {
  return list
    .flatMap(item => {
      const scores = fields(item).flatMap((text, i) => {
        const score = rank(text, term);
        return score === null ? [] : [score + i * 3];
      });
      return scores.length ? [{ item, score: Math.min(...scores) }] : [];
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(match => match.item);
}

function search(data: HomeSearchData, term: string): Group[] {
  const specialties = data.specialties
    .map(s => s.trim())
    .filter((s, i, all) => s && all.findIndex(o => o.toLowerCase() === s.toLowerCase()) === i);
  const tile = 'h-10 w-10 shrink-0 rounded-xl';
  return [
    {
      title: 'Specialties',
      items: best(specialties, term, s => [s], 3).map(specialty => ({
        href: `/user/doctors?specialty=${encodeURIComponent(specialty)}`,
        title: specialty,
        leading: <SpecialtyBadge specialty={specialty} className={tile} />,
      })),
    },
    {
      title: 'Doctors',
      items: best(data.doctors, term, d => [d.name, d.specialty], 4).map(doctor => ({
        href: `/user/doctors/${doctor.id}`,
        title: doctor.name,
        subtitle: doctor.specialty,
        leading: (
          <Avatar className={tile}>
            {doctor.imageUrl && <AvatarImage src={doctor.imageUrl} alt="" className="object-cover" />}
            <AvatarFallback className="rounded-xl bg-[hsl(43_90%_70%/0.3)] text-xs font-bold text-[hsl(28_45%_22%)]">{initials(doctor.name)}</AvatarFallback>
          </Avatar>
        ),
      })),
    },
    {
      title: 'Hospitals',
      items: best(data.hospitals, term, h => [h.name, h.city], 4).map(hospital => ({
        href: `/user/hospitals/${hospital.id}`,
        title: hospital.name,
        subtitle: hospital.city,
        leading: (
          <span className={cn(tile, 'flex items-center justify-center bg-card text-[hsl(28_40%_24%)] shadow-[0_1px_2px_hsl(30_25%_30%/0.08)] ring-1 ring-inset ring-black/[0.06]')}>
            <Building2 className="h-5 w-5" strokeWidth={1.8} />
          </span>
        ),
      })),
    },
  ].filter(group => group.items.length > 0);
}

function Highlight({ text, term }: { text: string; term: string }) {
  const parts = text.split(new RegExp(`(${escapeRegExp(term)})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === term ? (
          <mark key={i} className="rounded-[3px] bg-[hsl(44_95%_70%/0.5)] text-inherit">
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
}

/** Home search with suggestions: type, then click, or move with the arrow keys and press Enter. */
export function HomeSearch({ data }: { data: HomeSearchData }) {
  const router = useRouter();
  const id = React.useId();
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const term = useDebounce(query, 120).trim().toLowerCase();

  const groups = React.useMemo(() => (term ? search(data, term) : []), [term, data]);
  const items = groups.flatMap(group => group.items);
  const showPanel = open && term !== '' && query.trim() !== '';
  const allResultsHref = `/user/search?q=${encodeURIComponent(query.trim())}`;
  const optionId = (index: number) => `${id}-option-${index}`;

  React.useEffect(() => setActive(-1), [term]);
  React.useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);

  const go = (href: string) => {
    setOpen(false);
    inputRef.current?.blur();
    router.push(href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && showPanel) {
      e.preventDefault(); // otherwise the browser also clears the text
      setOpen(false);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length > 0) {
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(current => (current < 0 && step < 0 ? items.length - 1 : (current + step + items.length) % items.length));
    }
  };

  let index = -1;
  return (
    <div className="relative text-left">
      <form
        role="search"
        onSubmit={e => {
          e.preventDefault();
          if (showPanel && items[active]) go(items[active].href);
          else if (query.trim()) go(allResultsHref);
          else inputRef.current?.focus();
        }}
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-[hsl(28_20%_40%)] md:left-5" />
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && active >= 0 ? optionId(active) : undefined}
          aria-label="Search doctors, hospitals or specialties"
          placeholder="Doctor, hospital or specialty"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          // Frosted glass floating above the hero's stethoscope, solid while typing.
          className={cn(
            'h-12 w-full rounded-2xl bg-card/75 pl-12 pr-11 text-base text-foreground shadow-[inset_0_1px_0_#fff,0_2px_5px_hsl(30_50%_20%/0.12),0_16px_28px_-12px_hsl(30_55%_20%/0.40)] outline-none backdrop-blur-[5px] ring-1 ring-black/[0.06] transition-[box-shadow,background-color] placeholder:text-muted-foreground/80',
            'focus:bg-card focus:ring-2 focus:ring-[hsl(41_88%_60%)] md:h-16 md:rounded-[20px] md:pl-[3.25rem] md:pr-44',
            'md:bg-card/70 md:shadow-[inset_0_1px_0_#fff,0_3px_6px_hsl(30_50%_20%/0.12),0_24px_40px_-12px_hsl(30_55%_20%/0.40)] md:backdrop-blur-[6px] md:focus:bg-card',
            hideNativeClear
          )}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:right-[8.25rem]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <Button type="submit" variant="brand" className="absolute right-2 top-2 hidden h-12 w-28 rounded-[14px] text-[15px] md:inline-flex">
          Search
        </Button>
      </form>

      {showPanel && (
        <div
          // Keep focus in the field, so a click (or dragging the scrollbar) does not close the list.
          onMouseDown={e => e.preventDefault()}
          className="absolute inset-x-0 top-full z-50 mt-2 origin-top overflow-hidden rounded-[20px] bg-card text-foreground shadow-[0_24px_60px_-16px_hsl(28_45%_18%/0.45)] ring-1 ring-black/[0.06] duration-150 animate-in fade-in-0 zoom-in-[0.98]"
        >
          {/* Keyed by the term, so new results always start at the top. */}
          <div key={term} id={`${id}-list`} role="listbox" aria-label="Suggestions" className="max-h-[min(25rem,52vh)] overflow-y-auto overscroll-contain [scrollbar-color:hsl(30_15%_80%)_transparent] [scrollbar-width:thin]">
            {groups.map(group => (
              <div key={group.title} role="group" aria-label={group.title} className="pb-1.5">
                <p aria-hidden className="sticky top-0 z-10 bg-card/95 px-4 pb-1.5 pt-3 text-xs font-semibold text-muted-foreground backdrop-blur-sm md:px-5">
                  {group.title}
                </p>
                {group.items.map(item => {
                  const i = ++index;
                  return (
                    <div
                      key={item.href}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === active}
                      onMouseMove={() => i !== active && setActive(i)}
                      onClick={() => go(item.href)}
                      className={cn(
                        'mx-2 flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 transition-colors md:px-3',
                        i === active && 'bg-[hsl(43_90%_70%/0.2)]'
                      )}
                    >
                      {item.leading}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold"><Highlight text={item.title} term={term} /></span>
                        {item.subtitle && <span className="block truncate text-[13px] text-muted-foreground"><Highlight text={item.subtitle} term={term} /></span>}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
            {groups.length === 0 && (
              <div className="px-5 py-8 text-center">
                <p className="font-semibold">No match for &ldquo;{query.trim()}&rdquo;</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Try a doctor&apos;s name, a hospital, a city or a specialty.</p>
              </div>
            )}
          </div>
          {groups.length > 0 && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => go(allResultsHref)}
              className="flex w-full items-center justify-between gap-3 border-t border-black/[0.06] px-4 py-3 text-left text-sm font-semibold text-[hsl(28_45%_22%)] transition-colors hover:bg-[hsl(43_90%_70%/0.2)] md:px-5"
            >
              <span className="truncate">See all results for &ldquo;{query.trim()}&rdquo;</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
