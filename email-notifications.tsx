import { useMemo, useState, type ChangeEvent } from 'react';
import { format } from 'date-fns';
import { CalendarIcon, CheckCircle2, Clock3, Mail, Search, TriangleAlert } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLicenseList } from '@/generated/hooks/use-license';
import { useNotificationHistoryList } from '@/generated/hooks/use-notification-history';
import type { License } from '@/generated/models/license-model';
import type { NotificationHistory, NotificationHistoryDeliveryStatusKey } from '@/generated/models/notification-history-model';
import { cn } from '@/lib/utils';

type EmailStatus = NotificationHistoryDeliveryStatusKey | 'Pending';
type EmailRow = {
  history: NotificationHistory;
  license?: License;
  organization: string;
  licenseName: string;
  customerEmail?: string;
  maintainerEmails?: string;
  status: EmailStatus;
  timestamp?: Date;
  failureReason?: string;
};

const configuredIntervals = new Set([30, 15, 7, 1]);
const safeDate = (value?: string) => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};
const statusVariant = (status: EmailStatus) => status === 'Sent' ? 'default' : status === 'Failed' ? 'destructive' : 'secondary';
const configuredValue = (value?: string) => value?.trim() || 'Not configured';

function DateRangeFilter({ value, onChange }: { value?: DateRange; onChange: (range?: DateRange) => void }) {
  return <div className="space-y-2"><Label>Date range</Label><Popover><PopoverTrigger asChild><Button type="button" variant="outline" className={cn('w-full justify-start font-normal', !value?.from && 'text-muted-foreground')}><CalendarIcon className="size-4" />{value?.from ? `${format(value.from, 'MMM d, yyyy')}${value.to ? ` – ${format(value.to, 'MMM d, yyyy')}` : ''}` : 'All dates'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="range" selected={value} onSelect={onChange} numberOfMonths={2} /></PopoverContent></Popover></div>;
}

export default function EmailNotificationsPage() {
  const { data: histories = [], isLoading: historiesLoading, isError } = useNotificationHistoryList({ orderBy: ['sentAt desc'] });
  const { data: licenses = [], isLoading: licensesLoading } = useLicenseList();
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState('all');
  const [licenseFilter, setLicenseFilter] = useState('all');
  const [interval, setInterval] = useState('all');
  const [status, setStatus] = useState('all');
  const [dateRange, setDateRange] = useState<DateRange>();
  const [selected, setSelected] = useState<EmailRow>();

  const licenseById = useMemo(() => new Map(licenses.map((license: License) => [license.id.toLowerCase(), license])), [licenses]);
  const rows = useMemo<EmailRow[]>(() => histories.map((history: NotificationHistory) => {
    const license = history.license?.id ? licenseById.get(history.license.id.replace(/[{}]/g, '').toLowerCase()) : undefined;
    const status: EmailStatus = history.deliveryStatusKey === 'Sent' || history.deliveryStatusKey === 'Failed' ? history.deliveryStatusKey : 'Pending';
    return {
      history,
      license,
      organization: license?.customer?.customerName ?? 'Not configured',
      licenseName: license?.product?.productName ?? license?.licenseKeyReference ?? history.license?.license ?? 'Not configured',
      customerEmail: undefined,
      maintainerEmails: history.recipientEmail,
      status,
      timestamp: safeDate(history.sentAt),
      failureReason: undefined,
    };
  }).sort((a: EmailRow, b: EmailRow) => (b.timestamp?.getTime() ?? 0) - (a.timestamp?.getTime() ?? 0)), [histories, licenseById]);

  const customerOptions = useMemo(() => [...new Set(rows.map((row: EmailRow) => row.organization).filter((value: string) => value !== 'Not configured'))].sort(), [rows]);
  const licenseOptions = useMemo(() => [...new Map(rows.filter((row: EmailRow) => row.history.license?.id).map((row: EmailRow) => [row.history.license!.id, row.licenseName])).entries()].sort((a: [string, string], b: [string, string]) => a[1].localeCompare(b[1])), [rows]);
  const filteredRows = useMemo(() => rows.filter((row: EmailRow) => {
    const normalizedQuery = query.trim().toLowerCase();
    const rowDate = row.timestamp;
    const endDate = dateRange?.to ? new Date(dateRange.to.getFullYear(), dateRange.to.getMonth(), dateRange.to.getDate(), 23, 59, 59, 999) : undefined;
    return (!normalizedQuery || row.organization.toLowerCase().includes(normalizedQuery))
      && (customer === 'all' || row.organization === customer)
      && (licenseFilter === 'all' || row.history.license?.id === licenseFilter)
      && (interval === 'all' || row.history.milestoneDays === Number(interval))
      && (status === 'all' || row.status === status)
      && (!dateRange?.from || Boolean(rowDate && rowDate >= dateRange.from))
      && (!endDate || Boolean(rowDate && rowDate <= endDate));
  }), [rows, query, customer, licenseFilter, interval, status, dateRange]);

  const summary = useMemo(() => ({
    total: rows.length,
    sent: rows.filter((row: EmailRow) => row.status === 'Sent').length,
    failed: rows.filter((row: EmailRow) => row.status === 'Failed').length,
    pending: rows.filter((row: EmailRow) => row.status === 'Pending').length,
  }), [rows]);
  const loading = historiesLoading || licensesLoading;
  const clearFilters = () => { setQuery(''); setCustomer('all'); setLicenseFilter('all'); setInterval('all'); setStatus('all'); setDateRange(undefined); };
  const metrics = [
    { label: 'Total Emails', value: summary.total, icon: Mail },
    { label: 'Sent Emails', value: summary.sent, icon: CheckCircle2 },
    { label: 'Failed Emails', value: summary.failed, icon: TriangleAlert },
    { label: 'Pending Emails', value: summary.pending, icon: Clock3 },
  ];

  return <div className="space-y-6">
    <div className="border-b pb-5"></div>
    {isError && <div role="alert" className="rounded-md bg-destructive p-4 text-destructive-foreground">Email notification history could not be loaded from Dataverse.</div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Mail }) => <Card key={label}><CardContent className="flex items-center justify-between gap-4 p-5"><div><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{loading ? '—' : value.toLocaleString()}</p></div><div className="rounded-md bg-primary p-2 text-primary-foreground"><Icon className="size-5" /></div></CardContent></Card>)}</div>
    <Card><CardHeader><CardTitle>History filters</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6"><div className="space-y-2"><Label htmlFor="organization-search">Organization</Label><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="organization-search" className="pl-9" placeholder="Search organization" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} /></div></div><div className="space-y-2"><Label>Customer</Label><Select value={customer} onValueChange={setCustomer}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All customers</SelectItem>{customerOptions.filter((value: string) => Boolean(value)).map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>License</Label><Select value={licenseFilter} onValueChange={setLicenseFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All licenses</SelectItem>{licenseOptions.filter(([id]: [string, string]) => Boolean(id)).map(([id, name]: [string, string]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Reminder interval</Label><Select value={interval} onValueChange={setInterval}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All intervals</SelectItem>{[30, 15, 7, 1].map((days: number) => <SelectItem key={days} value={String(days)}>{days} days</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Email status</Label><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="Sent">Sent</SelectItem><SelectItem value="Failed">Failed</SelectItem><SelectItem value="Pending">Pending</SelectItem></SelectContent></Select></div><DateRangeFilter value={dateRange} onChange={setDateRange} /></div><div className="flex justify-end"><Button variant="outline" onClick={clearFilters}>Clear filters</Button></div></CardContent></Card>
    <Card className="overflow-hidden"><CardHeader><CardTitle>Email history</CardTitle><p className="text-sm text-muted-foreground">Select a row to inspect the recorded delivery details.</p></CardHeader><CardContent className="p-0"><div className="overflow-x-auto"><Table className="min-w-[96rem]"><TableHeader className="bg-muted"><TableRow><TableHead>Organization Name</TableHead><TableHead>Customer Email</TableHead><TableHead>Internal Maintainer Emails</TableHead><TableHead>License Name</TableHead><TableHead>Reminder Interval</TableHead><TableHead>Email Status</TableHead><TableHead>Sent Date</TableHead><TableHead>Sent Time</TableHead><TableHead>Failure Reason</TableHead></TableRow></TableHeader><TableBody>{filteredRows.map((row: EmailRow) => <TableRow key={row.history.id} className="cursor-pointer" tabIndex={0} onClick={() => setSelected(row)} onKeyDown={(event: React.KeyboardEvent<HTMLTableRowElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(row); } }}><TableCell className="font-medium">{row.organization}</TableCell><TableCell className="email-value">{configuredValue(row.customerEmail)}</TableCell><TableCell className="email-value">{configuredValue(row.maintainerEmails)}</TableCell><TableCell>{row.licenseName}</TableCell><TableCell>{row.history.milestoneDays !== undefined ? `${row.history.milestoneDays} days${configuredIntervals.has(row.history.milestoneDays) ? '' : ' (flow value)'}` : 'Not configured'}</TableCell><TableCell><Badge variant={statusVariant(row.status)}>{row.status}</Badge></TableCell><TableCell className="whitespace-nowrap">{row.status === 'Sent' && row.timestamp ? format(row.timestamp, 'dd MMM yyyy') : 'Not configured'}</TableCell><TableCell className="whitespace-nowrap">{row.status === 'Sent' && row.timestamp ? format(row.timestamp, 'hh:mm:ss a') : 'Not configured'}</TableCell><TableCell>{row.status === 'Failed' ? configuredValue(row.failureReason) : '—'}</TableCell></TableRow>)}</TableBody></Table></div>{!loading && filteredRows.length === 0 && <Empty className="py-14"><EmptyHeader><EmptyMedia variant="icon"><Mail /></EmptyMedia><EmptyTitle>No email history found</EmptyTitle><EmptyDescription>No Dataverse notification records match the current filters.</EmptyDescription></EmptyHeader></Empty>}</CardContent></Card>
    <Sheet open={Boolean(selected)} onOpenChange={(open: boolean) => { if (!open) setSelected(undefined); }}><SheetContent className="w-full overflow-y-auto sm:max-w-xl"><SheetHeader><SheetTitle>Email notification details</SheetTitle><SheetDescription>Read-only delivery data recorded by Power Automate in Dataverse.</SheetDescription></SheetHeader>{selected && <div className="space-y-6 px-4 pb-6"><div className="flex items-center justify-between gap-3 rounded-md bg-muted p-4 text-muted-foreground"><span className="font-medium text-foreground">Delivery status</span><Badge variant={statusVariant(selected.status)}>{selected.status}</Badge></div><dl className="grid gap-4 sm:grid-cols-2">{[
      ['Organization', selected.organization], ['License', selected.licenseName], ['License record', selected.license?.license ?? selected.history.license?.license ?? 'Not configured'], ['License expiry date', selected.license?.expiryDate ? format(new Date(selected.license.expiryDate), 'dd MMM yyyy') : 'Not configured'], ['Customer recipient', configuredValue(selected.customerEmail)], ['Internal maintainers', configuredValue(selected.maintainerEmails)], ['Reminder interval', selected.history.milestoneDays !== undefined ? `${selected.history.milestoneDays} days` : 'Not configured'], ['Actual sent timestamp', selected.status === 'Sent' && selected.timestamp ? format(selected.timestamp, 'dd MMM yyyy, hh:mm:ss a') : 'Not configured'], ['Failure details', selected.status === 'Failed' ? configuredValue(selected.failureReason) : '—'], ['Deduplication key', configuredValue(selected.history.deduplicationKey)],
    ].map(([label, value]: string[]) => <div key={label} className="min-w-0 rounded-md border bg-card p-3 text-card-foreground"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="email-value mt-1 font-medium">{value}</dd></div>)}</dl></div>}</SheetContent></Sheet>
  </div>;
}
