import { initialize } from '@microsoft/power-apps/app';
import { format } from 'date-fns';
import { AlertCircle, BellRing, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { RenewLicenseDialog } from '@/components/renew-license-dialog';
import type { License } from '@/generated/models/license-model';
import type { NotificationHistory } from '@/generated/models/notification-history-model';
import { LicenseService } from '@/generated/services/license-service';
import { NotificationHistoryService } from '@/generated/services/notification-history-service';
import { getDaysRemaining } from '@/lib/expiry-status';
import { getRenewalReminders, renewalCategoryLabel, type RenewalReminder, type RenewalReminderCategory } from '@/lib/renewal-reminders';
import { useAppSettings } from '@/lib/app-settings';

const milestones = new Set<number>([30, 15, 7, 1]);
const fiveHours = 5 * 60 * 60 * 1000;

type NotificationFilter = 'upcoming' | 'all' | '30' | '15' | '7' | '1' | 'today' | 'expired';
type NotificationRow = {
  license: License;
  daysRemaining: number;
};

const normalizeId = (id: string) => id.replace(/[{}]/g, '').toLowerCase();
const normalizeDate = (date: string) => date.slice(0, 10);
const deduplicationKeyFor = (licenseId: string, expiryDate: string, milestoneDays: number) =>
  `${normalizeId(licenseId)}|${normalizeDate(expiryDate)}|${milestoneDays}`;

const errorDetails = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return 'Unknown Dataverse error';
  }
};

const displayDate = (date: string) => {
  const [year, month, day] = normalizeDate(date).split('-').map(Number);
  return format(new Date(year, month - 1, day), 'MMM d, yyyy');
};

export default function NotificationWorkspace() {
  const { settings } = useAppSettings();
  const navigate = useNavigate();
  const [licenses, setLicenses] = useState<License[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>(() => settings.defaultNotificationFilter);
  const [renewalFilter, setRenewalFilter] = useState<RenewalReminderCategory | 'all'>('all');
  const [isChecking, setIsChecking] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string>();
  const checking = useRef(false);

  const refreshNotifications = useCallback(async (showConfirmation: boolean) => {
    if (checking.current) return;
    checking.current = true;
    setIsChecking(true);
    setErrorMessage(undefined);

    try {
      await initialize();
      const [activeLicenses, existingHistory] = await Promise.all([
        LicenseService.getAll({ filter: 'statecode eq 0' }),
        NotificationHistoryService.getAll(),
      ]);
      const existingKeys = new Set(
        existingHistory
          .map((item: NotificationHistory) => item.deduplicationKey)
          .filter((key: string | undefined): key is string => Boolean(key)),
      );
      let created = 0;
      const creationErrors: string[] = [];

      for (const license of activeLicenses) {
        const expiryDate = license.expiryDate ? normalizeDate(license.expiryDate) : '';
        const daysRemaining = getDaysRemaining(expiryDate);
        const deduplicationKey = daysRemaining === undefined
          ? `${normalizeId(license.id)}|${expiryDate || 'missing'}|invalid`
          : deduplicationKeyFor(license.id, expiryDate, daysRemaining);
        const decision = daysRemaining !== undefined
          && milestones.has(daysRemaining)
          && !existingKeys.has(deduplicationKey) ? 'CREATE' : 'SKIP';

        console.log('[Notifications]', {
          licenseId: license.id,
          calculatedDaysRemaining: daysRemaining ?? 'INVALID EXPIRY DATE',
          deduplicationKey,
          decision,
        });

        if (decision === 'SKIP' || daysRemaining === undefined) continue;

        try {
          await NotificationHistoryService.create({
            notificationHistory: `License expiry alert: ${license.license}`,
            deduplicationKey,
            license: { id: normalizeId(license.id), license: license.license },
            milestoneDays: daysRemaining,
            notifiedExpiryDate: expiryDate,
          });
          existingKeys.add(deduplicationKey);
          created += 1;
        } catch (error: unknown) {
          const details = errorDetails(error);
          creationErrors.push(`${license.license || license.id}: ${details}`);
          console.error('[Notifications] Dataverse record creation failed', {
            licenseId: license.id,
            calculatedDaysRemaining: daysRemaining,
            deduplicationKey,
            decision: 'CREATE',
            dataverseError: error,
            dataverseErrorDetails: details,
          });
        }
      }

      setLicenses(activeLicenses);

      if (creationErrors.length > 0) {
        const message = `Dataverse failed to create ${creationErrors.length} notification${creationErrors.length === 1 ? '' : 's'}: ${creationErrors.join(' | ')}`;
        setErrorMessage(message);
        toast.error(message);
      } else if (showConfirmation) {
        toast.success(created > 0
          ? `${created} expiry notification${created === 1 ? '' : 's'} created`
          : 'Notifications are up to date');
      }
    } catch (error: unknown) {
      const details = errorDetails(error);
      const message = `Unable to refresh notifications from Dataverse: ${details}`;
      console.error('[Notifications] Dataverse refresh failed', { dataverseError: error, dataverseErrorDetails: details });
      setErrorMessage(message);
      toast.error(message);
    } finally {
      checking.current = false;
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshNotifications(false);
    if (!settings.automaticRefreshEnabled) return undefined;
    const intervalId = window.setInterval(() => void refreshNotifications(false), fiveHours);
    return () => window.clearInterval(intervalId);
  }, [refreshNotifications, settings.automaticRefreshEnabled]);



  const notifications = useMemo(() => licenses.flatMap((license: License): NotificationRow[] => {
    if (!license.expiryDate) return [];
    const daysRemaining = getDaysRemaining(license.expiryDate);
    return daysRemaining === undefined ? [] : [{ license, daysRemaining }];
  }).sort((left: NotificationRow, right: NotificationRow) => {
    const leftExpiry = left.license.expiryDate ?? '';
    const rightExpiry = right.license.expiryDate ?? '';
    return normalizeDate(leftExpiry).localeCompare(normalizeDate(rightExpiry));
  }), [licenses]);

  const filteredNotifications = useMemo(() => notifications.filter((row: NotificationRow) => {
    if (filter === 'all' || filter === 'upcoming') return row.daysRemaining >= 0;
    if (filter === 'expired') return row.daysRemaining < 0;
    if (filter === 'today') return row.daysRemaining === 0;
    const maximumDays = Number(filter);
    return row.daysRemaining >= 0 && row.daysRemaining <= maximumDays;
  }), [filter, notifications]);

  const renewalReminders = useMemo(() => getRenewalReminders(licenses), [licenses]);
  const filteredRenewalReminders = useMemo(() => renewalReminders.filter((reminder: RenewalReminder) => renewalFilter === 'all' || reminder.category === renewalFilter), [renewalFilter, renewalReminders]);

  const statusFor = (daysRemaining: number) => {
    if (daysRemaining < 0) return 'Expired';
    if (daysRemaining === 0) return 'Expiring Today';
    return `Expiring in ${daysRemaining} Days`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0"></div>
        <Button className="w-full sm:w-auto" onClick={() => void refreshNotifications(true)} disabled={isChecking}><RefreshCw className={isChecking ? 'animate-spin' : ''} />{isChecking ? 'Checking…' : 'Check Alerts'}</Button>
      </div>

      <Card><CardContent className="flex min-w-0 flex-col items-start gap-3 p-[clamp(1rem,2vw,1.25rem)] sm:flex-row sm:items-center"><div className="shrink-0 rounded-md bg-primary p-2 text-primary-foreground"><BellRing className="size-4" /></div><div className="min-w-0"><p className="font-medium">Upcoming license monitoring</p><p className="break-words text-sm text-muted-foreground">Reads active licenses directly from Dataverse on page open, on demand{settings.automaticRefreshEnabled ? ', and every five hours' : ''}.</p></div></CardContent></Card>

      {errorMessage && <div role="alert" className="flex items-start gap-3 rounded-md bg-destructive p-4 text-destructive-foreground"><AlertCircle className="mt-0.5 size-4 shrink-0" /><p className="text-sm font-medium">{errorMessage}</p></div>}

      <Card>
        <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center"><div className="min-w-0"><CardTitle>Upcoming Renewals</CardTitle><p className="mt-1 text-sm text-muted-foreground">Renewal-required licenses grouped by their current expiry window.</p></div><Select value={renewalFilter} onValueChange={(value: RenewalReminderCategory | 'all') => setRenewalFilter(value)}><SelectTrigger className="w-full sm:w-[210px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All reminder categories</SelectItem><SelectItem value="7">Expiring in 7 days</SelectItem><SelectItem value="15">Expiring in 15 days</SelectItem><SelectItem value="30">Expiring in 30 days</SelectItem><SelectItem value="expired">Already expired</SelectItem></SelectContent></Select></CardHeader>
        <CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Client Name</TableHead><TableHead>Product</TableHead><TableHead>License Type</TableHead><TableHead>Expiry Date</TableHead><TableHead>Days Remaining</TableHead><TableHead>Renewal Status</TableHead><TableHead className="text-right">Renewal Action</TableHead></TableRow></TableHeader><TableBody>{filteredRenewalReminders.map((reminder: RenewalReminder) => <TableRow key={reminder.license.id} className="cursor-pointer" onClick={() => navigate(`/licenses?license=${encodeURIComponent(reminder.license.id)}`)}><TableCell className="font-medium">{reminder.license.customer?.customerName ?? '—'}</TableCell><TableCell>{reminder.license.product?.productName ?? '—'}</TableCell><TableCell>{reminder.license.licenseType ?? '—'}</TableCell><TableCell>{reminder.license.expiryDate ? displayDate(reminder.license.expiryDate) : '—'}</TableCell><TableCell>{reminder.daysRemaining}</TableCell><TableCell><Badge variant={reminder.category === 'expired' ? 'destructive' : 'secondary'}>{renewalCategoryLabel(reminder.category)}</Badge></TableCell><TableCell className="text-right" onClick={(event: MouseEvent<HTMLTableCellElement>) => event.stopPropagation()}><RenewLicenseDialog license={reminder.license} /></TableCell></TableRow>)}</TableBody></Table>{!isChecking && filteredRenewalReminders.length === 0 && <Empty className="border-0 py-12"><EmptyHeader><EmptyMedia variant="icon"><BellRing /></EmptyMedia><EmptyTitle>No upcoming renewals</EmptyTitle><EmptyDescription>No renewal-required licenses match this reminder category.</EmptyDescription></EmptyHeader></Empty>}</CardContent>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm font-medium">{filteredNotifications.length} license{filteredNotifications.length === 1 ? '' : 's'}</p><Select value={filter} onValueChange={(value: NotificationFilter) => setFilter(value)}><SelectTrigger className="w-full sm:w-[220px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="upcoming">All Upcoming Licenses</SelectItem><SelectItem value="all">All</SelectItem><SelectItem value="30">30 days</SelectItem><SelectItem value="15">15 days</SelectItem><SelectItem value="7">7 days</SelectItem><SelectItem value="1">1 day</SelectItem><SelectItem value="today">Today</SelectItem><SelectItem value="expired">Expired</SelectItem></SelectContent></Select></div>

      <Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Client Name</TableHead><TableHead>Product</TableHead><TableHead>License Type</TableHead><TableHead>Expiry Date</TableHead><TableHead>Days Remaining</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{filteredNotifications.map(({ license, daysRemaining }: NotificationRow) => <TableRow key={license.id}><TableCell className="font-medium">{license.customer?.customerName ?? '—'}</TableCell><TableCell>{license.product?.productName ?? '—'}</TableCell><TableCell>{license.licenseType ?? '—'}</TableCell><TableCell>{displayDate(license.expiryDate!)}</TableCell><TableCell>{daysRemaining}</TableCell><TableCell><Badge variant={daysRemaining <= 0 ? 'destructive' : 'secondary'}>{statusFor(daysRemaining)}</Badge></TableCell></TableRow>)}</TableBody></Table>{!isChecking && filteredNotifications.length === 0 && <Empty className="border-0 py-12"><EmptyHeader><EmptyMedia variant="icon"><BellRing /></EmptyMedia><EmptyTitle>No matching licenses</EmptyTitle><EmptyDescription>No active licenses match the selected expiry filter.</EmptyDescription></EmptyHeader></Empty>}</CardContent></Card>
    </div>
  );
}
