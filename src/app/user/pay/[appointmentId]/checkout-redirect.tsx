'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Sends the patient to YagoutPay's hosted checkout. The link stays usable in
 * case the automatic redirect is blocked, or the patient comes back to this
 * page with the back button.
 */
export function CheckoutRedirect({ href }: { href: string }) {
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    window.location.assign(href);
    const timer = setTimeout(() => setStalled(true), 5000);
    return () => clearTimeout(timer);
  }, [href]);

  return (
    <div>
      <Button asChild variant="brand" className="h-11 w-full rounded-xl font-semibold">
        <a href={href}>
          {stalled ? (
            'Continue to payment'
          ) : (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Redirecting to YagoutPay...
            </>
          )}
        </a>
      </Button>
      {stalled && (
        <p className="pt-3 text-center text-xs text-muted-foreground">
          Not redirected automatically? Use the button above.
        </p>
      )}
    </div>
  );
}
