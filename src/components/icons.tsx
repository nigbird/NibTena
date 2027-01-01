import { Stethoscope } from 'lucide-react';

/** Brand mark used in every portal's header, sidebar and sign-in page. */
export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[hsl(28_31%_46%)] to-[hsl(28_40%_28%)] md:h-9 md:w-9">
        <Stethoscope aria-hidden className="h-[18px] w-[18px] text-[hsl(43_90%_75%)] md:h-5 md:w-5" />
      </span>
      <span className="font-headline text-base font-bold tracking-tight text-foreground md:text-lg">NibAppointment</span>
    </span>
  );
}
