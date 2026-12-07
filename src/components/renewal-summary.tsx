import { useMemo } from 'react';
import { CalendarCheck, CircleDollarSign, Clock3, ShieldCheck } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { useLicenseRenewalList } from '@/generated/hooks/use-license-renewal';
import { useLicenseList } from '@/generated/hooks/use-license';
import type { LicenseRenewal } from '@/generated/models/license-renewal-model';
import type { License } from '@/generated/models/license-model';
import { parseRenewalSnapshot } from '@/components/renew-license-dialog';

const validDate = (value?: string) => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

export function RenewalSummary() {
  const { data: renewals = [] } = useLicenseRenewalList();
  const { data: licenses = [] } = useLicenseList();

  const metrics = useMemo(() => {
    const now = new Date();
    const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    const quarterEnd = new Date(now.getFullYear(), quarterStart.getMonth() + 3, 1);
    const nextThirtyDays = new Date(now);
    nextThirtyDays.setDate(nextThirtyDays.getDate() + 30);

    const renewed = renewals.filter((renewal: LicenseRenewal) => renewal.renewalOutcomeKey === 'Renewed');
    const thisQuarter = renewed.filter((renewal: LicenseRenewal) => {
      const date = validDate(renewal.renewalDate);
      return Boolean(date && date >= quarterStart && date < quarterEnd);
    }).length;
    const invoiceValue = renewals.reduce((total: number, renewal: LicenseRenewal) => total + (parseRenewalSnapshot(renewal.renewalNotes)?.invoiceValue ?? 0), 0);
    const expiringSoon = licenses.filter((license: License) => {
      const date = validDate(license.expiryDate);
      return Boolean(date && date >= now && date <= nextThirtyDays);
    }).length;
    const onTime = renewed.filter((renewal: LicenseRenewal) => {
      const renewalDate = validDate(renewal.renewalDate);
      const previousExpiry = validDate(renewal.previousExpiryDate);
      return Boolean(renewalDate && previousExpiry && renewalDate <= previousExpiry);
    }).length;

    return {
      thisQuarter,
      invoiceValue,
      expiringSoon,
      onTimeRate: renewed.length ? Math.round((onTime / renewed.length) * 100) : 0,
    };
  }, [licenses, renewals]);

  const cards = [
    { label: 'Renewals this quarter', value: metrics.thisQuarter.toLocaleString('en-IN'), icon: CalendarCheck },
    { label: 'Total invoice value', value: metrics.invoiceValue.toLocaleString('en-IN', { maximumFractionDigits: 2 }), icon: CircleDollarSign },
    { label: 'Expiring in next 30 days', value: metrics.expiringSoon.toLocaleString('en-IN'), icon: Clock3 },
    { label: 'Renewed on time', value: `${metrics.onTimeRate}%`, icon: ShieldCheck },
  ];

  return (
    <section aria-label="Renewals summary" className="grid gap-4 sm:grid-cols-2">
      {cards.map(({ label, value, icon: Icon }: { label: string; value: string; icon: typeof CalendarCheck }) => (
        <Card key={label}>
          <CardContent className="flex items-start justify-between gap-4 p-5 sm:p-6">
            <div className="min-w-0">
              <p className="text-sm font-medium text-muted-foreground">{label}</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-card-foreground">{value}</p>
            </div>
            <div className="rounded-md bg-primary p-2.5 text-primary-foreground">
              <Icon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
