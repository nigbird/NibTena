'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { AlertTriangle, CheckCircle, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useCsrfToken } from '@/hooks/use-csrf-token';
import { useToast } from '@/hooks/use-toast';
import type { Hospital } from '@/lib/definitions';
import type { YagoutCheck } from '@/lib/yagout-credentials';
import {
  getYagoutSettings,
  submitYagoutSettings,
  testYagoutConfiguration,
  type YagoutSettingsState,
  type YagoutSettingsView,
} from '@/app/super-admin/hospitals/yagout-actions';

type YagoutDrawerProps = {
  hospital: Hospital | null;
  onClose: () => void;
  onSubmitted: () => void;
};

export default function YagoutDrawer({ hospital, onClose, onSubmitted }: YagoutDrawerProps) {
  return (
    <Sheet open={!!hospital} onOpenChange={open => { if (!open) onClose(); }}>
      <SheetContent className="overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>YagoutPay</SheetTitle>
          <SheetDescription>
            Web payments for {hospital?.name} go to the YagoutPay account these keys belong to. Changes take effect after a checker approves them.
          </SheetDescription>
        </SheetHeader>
        {hospital && <YagoutForm key={hospital.id} hospitalId={hospital.id} onSubmitted={onSubmitted} />}
      </SheetContent>
    </Sheet>
  );
}

// The secrets are write-only: the server never sends them back, so their fields
// always start empty and the placeholder is the only sign one exists.
function YagoutForm({ hospitalId, onSubmitted }: { hospitalId: number; onSubmitted: () => void }) {
  const { toast } = useToast();
  const csrfToken = useCsrfToken();
  const [settings, setSettings] = useState<YagoutSettingsView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [errors, setErrors] = useState<YagoutSettingsState['errors']>({});
  const [checks, setChecks] = useState<YagoutCheck[] | null>(null);
  const [isSubmitting, startSubmit] = useTransition();
  const [isTesting, startTest] = useTransition();

  const load = useCallback(async () => {
    const view = await getYagoutSettings(hospitalId).catch(() => null);
    setSettings(view);
    setLoadFailed(!view);
  }, [hospitalId]);

  useEffect(() => { load(); }, [load]);

  if (loadFailed) return <p className="py-6 text-sm text-destructive">YagoutPay settings could not be loaded.</p>;
  if (!settings) return <p className="py-6 text-sm text-muted-foreground">Loading...</p>;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('_csrf', csrfToken);
    startSubmit(async () => {
      const result = await submitYagoutSettings(hospitalId, formData);
      setErrors(result.errors ?? {});
      if (result.success) {
        toast({ title: 'Submitted', description: result.message });
        onSubmitted();
      } else {
        toast({ variant: 'destructive', title: 'Not submitted', description: result.message });
      }
    });
  };

  const field = (
    name: 'yagoutPublishableKey' | 'yagoutSecretKey' | 'yagoutWebhookSecret',
    label: string,
    props: React.ComponentProps<typeof Input>,
  ) => (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} autoComplete="off" {...props} />
      {errors?.[name] && <p className="text-sm text-destructive">{errors[name]![0]}</p>}
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6 py-6">
      {settings.pendingFrom && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          A change from {settings.pendingFrom} is waiting for approval. You can submit another once it has been reviewed.
        </p>
      )}

      <fieldset disabled={!!settings.pendingFrom || isSubmitting} className="space-y-6">
        {field('yagoutPublishableKey', 'Publishable key', {
          defaultValue: settings.publishableKey ?? '',
          placeholder: 'yp_pk_live_...',
          required: true,
        })}
        {field('yagoutSecretKey', 'Secret key', {
          type: 'password',
          autoComplete: 'new-password',
          placeholder: settings.hasSecretKey ? 'Saved. Leave blank to keep it' : 'yp_sk_live_...',
          required: !settings.hasSecretKey,
        })}

        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Instant payment notifications (optional{settings.hasWebhookSecret ? ', set up' : ''})
          </summary>
          <div className="space-y-3 pt-3">
            <p className="text-xs text-muted-foreground">
              Payments are confirmed without this, but a patient who closes the browser early is confirmed sooner with it.
              {settings.webhookUrl && (
                <>
                  {' '}In the YagoutPay portal, open Payment gateway &gt; Webhooks, add{' '}
                  <span className="break-all font-mono">{settings.webhookUrl}</span> with the payment and checkout events, then paste its signing secret here.
                </>
              )}
            </p>
            {field('yagoutWebhookSecret', 'Webhook signing secret', {
              type: 'password',
              autoComplete: 'new-password',
              placeholder: settings.hasWebhookSecret ? 'Saved. Leave blank to keep it' : 'whsec_...',
            })}
          </div>
        </details>
      </fieldset>

      {checks && (
        <div className="space-y-2 rounded-md border p-3">
          {checks.map(check => (
            <div key={check.label} className="flex items-start gap-2 text-sm">
              {check.status === 'pass' && <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />}
              {check.status === 'warn' && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
              {check.status === 'fail' && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
              <div>
                <span className="font-medium">{check.label}:</span>{' '}
                <span className="break-all text-muted-foreground">{check.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent" disabled={isSubmitting || !!settings.pendingFrom}>
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Submit for approval
        </Button>
        {settings.hasSecretKey && (
          <Button
            type="button"
            variant="outline"
            disabled={isTesting}
            onClick={() => startTest(async () => setChecks(await testYagoutConfiguration(hospitalId)))}
          >
            {isTesting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Test current keys
          </Button>
        )}
      </div>
      {settings.updatedAt && (
        <p className="text-xs text-muted-foreground">Last changed {new Date(settings.updatedAt).toLocaleString()}</p>
      )}
    </form>
  );
}
