import { initialize } from '@microsoft/power-apps/app';
import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { License } from '@/generated/models/license-model';
import { LicenseService } from '@/generated/services/license-service';
import { getDaysRemaining } from '@/lib/expiry-status';
import { useAppSettings } from '@/lib/app-settings';

type ExpiringLicense = {
  license: License;
  daysRemaining: number;
};

const formatExpiryDate = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return format(new Date(year, month - 1, day), 'd MMM yyyy');
};

export default function StartupExpiryAlert() {
  const { settings } = useAppSettings();
  const [expiringLicenses, setExpiringLicenses] = useState<ExpiringLicense[]>([]);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;

    const checkExpiringLicenses = async () => {
      if (!settings.expiryAlertsEnabled) return;
        await initialize();
      try {
        const licenses = await LicenseService.getAll({ filter: 'statecode eq 0' });
        const matches = licenses.flatMap((license: License): ExpiringLicense[] => {
          const daysRemaining = getDaysRemaining(license.expiryDate);
          return daysRemaining !== undefined && daysRemaining > 0 && daysRemaining <= settings.alertThresholdDays
            ? [{ license, daysRemaining }]
            : [];
        }).sort((left: ExpiringLicense, right: ExpiringLicense) => left.daysRemaining - right.daysRemaining);

        if (active && matches.length > 0) {
          setExpiringLicenses(matches);
          setOpen(true);
        }
      } catch (error: unknown) {
        if (active) {
          toast.error(error instanceof Error ? `Unable to check license expiry alerts: ${error.message}` : 'Unable to check license expiry alerts.');
        }
      }
    };

    void checkExpiringLicenses();
    return () => { active = false; };
  }, [settings.alertThresholdDays, settings.expiryAlertsEnabled]);

  const dismissAlert = () => {
    setDismissed(true);
    setOpen(false);
  };

  return (
    <Dialog open={open && !dismissed}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" onEscapeKeyDown={(event) => event.preventDefault()} onPointerDownOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-primary p-2 text-primary-foreground"><AlertTriangle className="size-5" /></div>
            <DialogTitle>License Expiry Alert</DialogTitle>
          </div>
          <DialogDescription>{expiringLicenses.length} active license{expiringLicenses.length === 1 ? '' : 's'} expire within the next {settings.alertThresholdDays} days.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {expiringLicenses.map(({ license, daysRemaining }: ExpiringLicense) => (
            <div key={license.id} className="rounded-md border bg-card p-4 text-card-foreground">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Client</dt><dd className="font-medium">{license.customer?.customerName ?? '—'}</dd></div>
                <div><dt className="text-muted-foreground">Product</dt><dd className="font-medium">{license.product?.productName ?? '—'}</dd></div>
                <div><dt className="text-muted-foreground">License Type</dt><dd className="font-medium">{license.licenseType ?? '—'}</dd></div>
                <div><dt className="text-muted-foreground">Expiry Date</dt><dd className="font-medium">{license.expiryDate ? formatExpiryDate(license.expiryDate) : '—'}</dd></div>
                <div><dt className="text-muted-foreground">Days Remaining</dt><dd className="font-medium">{daysRemaining} {daysRemaining === 1 ? 'day' : 'days'}</dd></div>
              </dl>
            </div>
          ))}
        </div>
        <DialogFooter><Button onClick={dismissAlert}>OK</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
