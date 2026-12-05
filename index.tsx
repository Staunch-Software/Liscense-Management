import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, KeyRound, RefreshCw, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Customer } from '@/generated/models/customer-model';
import type { Product } from '@/generated/models/product-model';
import { useCustomerList } from '@/generated/hooks/use-customer';
import { useProductList } from '@/generated/hooks/use-product';
import { LicenseCurrencyKeyToLabel, type License, type LicenseCurrencyKey } from '@/generated/models/license-model';
import { useDashboardLicenses } from '@/hooks/use-dashboard-licenses';
import { getExpiryStatus, isExpiringSoon, type ExpiryStatus } from '@/lib/expiry-status';
import { isActiveLicense, isExpiredLicense, isRenewalRequiredLicense } from '@/lib/license-classification';
import { getRenewalReminders, isRenewalReminderInCategory, type RenewalReminder, type RenewalReminderCategory } from '@/lib/renewal-reminders';


const formatDate = (value?: string) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

const statusVariant = (status: ExpiryStatus) => status === 'Expired' ? 'destructive' : isExpiringSoon(status) ? 'secondary' : 'outline';
const currencyCode = (key?: LicenseCurrencyKey) => key?.startsWith('USD') ? 'USD' : key?.startsWith('SGD') ? 'SGD' : 'INR';
const formatMoney = (value?: number, currency?: LicenseCurrencyKey) => value === undefined ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: currencyCode(currency), maximumFractionDigits: 0 }).format(value);
const renewalStatusLabel = (category: RenewalReminderCategory) => category === 'expired' ? 'Expired Licenses' : `Expiring in ${category} Days`;
const financialYearStart = 2023;
const currentDate = new Date();
const currentFinancialYearStart = currentDate.getMonth() >= 3 ? currentDate.getFullYear() : currentDate.getFullYear() - 1;
const financialYearEnd = Math.max(2030, currentFinancialYearStart + 5);
const financialYears = Array.from({ length: financialYearEnd - financialYearStart + 1 }, (_: unknown, index: number) => {
  const startYear = financialYearStart + index;
  return { value: String(startYear), label: `FY ${startYear}-${startYear + 1}` };
});
const months = [
  { value: '3', label: 'April' }, { value: '4', label: 'May' }, { value: '5', label: 'June' },
  { value: '6', label: 'July' }, { value: '7', label: 'August' }, { value: '8', label: 'September' },
  { value: '9', label: 'October' }, { value: '10', label: 'November' }, { value: '11', label: 'December' },
  { value: '0', label: 'January' }, { value: '1', label: 'February' }, { value: '2', label: 'March' },
];

type DashboardMetric = {
  label: string;
  value: number;
  icon: typeof KeyRound;
  destination?: string;
  onSelect?: () => void;
  tone: string;
  valueClass: string;
  barClass: string;
  caption: (value: number, total: number) => string;
};

const percentOf = (value: number, total: number) => total ? Math.min(100, Math.round((value / total) * 100)) : 0;

export default function DashboardPage() {
  const navigate = useNavigate();
  const { data: licenses = [], isLoading, isError, refetch, isFetching } = useDashboardLicenses();
  const { data: customers = [] } = useCustomerList();
  const { data: products = [] } = useProductList();
  const [year, setYear] = useState(String(currentFinancialYearStart));
  const [selectedMonths, setSelectedMonths] = useState<string[]>([String(currentDate.getMonth())]);
  const [customer, setCustomer] = useState('all');
  const [licenseType, setLicenseType] = useState('all');
  const [licenseName, setLicenseName] = useState('all');
  const [renewalFilter, setRenewalFilter] = useState<RenewalReminderCategory>('7');



  const customerOptions = useMemo(() => customers
    .filter((item: Customer) => Boolean(item.id && item.customerName))
    .sort((a: Customer, b: Customer) => a.customerName.localeCompare(b.customerName)), [customers]);
  const licenseTypeOptions = useMemo(() => Array.from(new Set(licenses
    .map((license: License) => license.licenseType?.trim())
    .filter((value: string | undefined): value is string => Boolean(value))))
    .sort((a: string, b: string) => a.localeCompare(b)), [licenses]);
  const licenseNameOptions = useMemo(() => products
    .filter((item: Product) => Boolean(item.id && item.productName))
    .sort((a: Product, b: Product) => a.productName.localeCompare(b.productName)), [products]);

  const filtered = useMemo(() => licenses.filter((license: License) => {
    const matchesCustomer = customer === 'all' || license.customer?.id === customer;
    const matchesLicenseType = licenseType === 'all' || license.licenseType === licenseType;
    const matchesLicenseName = licenseName === 'all' || license.product?.id === licenseName;
    if (!matchesCustomer || !matchesLicenseType || !matchesLicenseName) return false;
    if (!license.expiryDate) return year === 'all' && selectedMonths.length === 0;
    const expiry = new Date(license.expiryDate);
    if (Number.isNaN(expiry.getTime())) return year === 'all' && selectedMonths.length === 0;

    const expiryMonth = expiry.getMonth();
    const expiryYear = expiry.getFullYear();
    const matchesFinancialYear = year === 'all' || (() => {
      const selectedStartYear = Number(year);
      const expectedYear = expiryMonth >= 3 ? selectedStartYear : selectedStartYear + 1;
      return expiryYear === expectedYear;
    })();

    return matchesFinancialYear && (selectedMonths.length === 0 || selectedMonths.includes(String(expiryMonth)));
  }), [customer, licenseName, licenses, licenseType, selectedMonths, year]);

  const renewalReminders = useMemo(() => getRenewalReminders(filtered), [filtered]);
  const renewalCounts = useMemo(() => ({
    '7': renewalReminders.filter((reminder: RenewalReminder) => isRenewalReminderInCategory(reminder.daysRemaining, '7')).length,
    '15': renewalReminders.filter((reminder: RenewalReminder) => isRenewalReminderInCategory(reminder.daysRemaining, '15')).length,
    '30': renewalReminders.filter((reminder: RenewalReminder) => isRenewalReminderInCategory(reminder.daysRemaining, '30')).length,
    expired: renewalReminders.filter((reminder: RenewalReminder) => isRenewalReminderInCategory(reminder.daysRemaining, 'expired')).length,
  }), [renewalReminders]);
  const dashboard = useMemo(() => {
    const recent = [...filtered].sort((a: License, b: License) => (b.startDate ? new Date(b.startDate).getTime() : 0) - (a.startDate ? new Date(a.startDate).getTime() : 0)).slice(0, 6);
    return {
      total: licenses.length,
      active: licenses.filter((license: License) => isActiveLicense(license)).length,
      expiringSoon: renewalCounts['30'],
      expired: licenses.filter((license: License) => isExpiredLicense(license)).length,
      renewals: licenses.filter((license: License) => isRenewalRequiredLicense(license)).length,
      recent,
    };
  }, [filtered, licenses, renewalCounts]);
  const selectedRenewals = useMemo(() => renewalReminders
    .filter((reminder: RenewalReminder) => isRenewalReminderInCategory(reminder.daysRemaining, renewalFilter))
    .sort((a: RenewalReminder, b: RenewalReminder) => a.daysRemaining - b.daysRemaining), [renewalFilter, renewalReminders]);
  const duplicateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    filtered.forEach((license: License) => {
      const key = [license.customer?.id ?? license.customer?.customerName, license.product?.id ?? license.product?.productName, license.licenseType].join('|').toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
  }, [filtered]);
  const duplicateCount = (license: License) => duplicateCounts.get([license.customer?.id ?? license.customer?.customerName, license.product?.id ?? license.product?.productName, license.licenseType].join('|').toLowerCase()) ?? 1;
  const metrics: DashboardMetric[] = [
    { label: 'Total Licenses', value: dashboard.total, icon: KeyRound, destination: '/licenses?filter=all', tone: 'bg-primary/10 text-primary', valueClass: 'text-primary', barClass: 'bg-primary', caption: () => 'All records' },
    { label: 'Active Licenses', value: dashboard.active, icon: CheckCircle2, destination: '/licenses?filter=active', tone: 'bg-emerald-50 text-emerald-700', valueClass: 'text-primary', barClass: 'bg-emerald-600', caption: (value: number, total: number) => `${percentOf(value, total)}% of total` },
    { label: 'Expiring Soon', value: dashboard.expiringSoon, icon: CalendarClock, onSelect: () => setRenewalFilter('30'), tone: 'bg-amber-50 text-amber-700', valueClass: 'text-amber-700', barClass: 'bg-amber-500', caption: () => 'Within 30 days' },
    { label: 'Expired Licenses', value: dashboard.expired, icon: AlertTriangle, destination: '/licenses?filter=expired', tone: 'bg-destructive/10 text-destructive', valueClass: 'text-destructive', barClass: 'bg-destructive', caption: () => 'Past expiry date' },
    { label: 'Renewals Required', value: dashboard.renewals, icon: RefreshCw, destination: '/renewals?filter=required', tone: 'bg-primary/10 text-primary', valueClass: 'text-primary', barClass: 'bg-primary', caption: () => 'Needs renewal action' },
  ];
  const openMetric = (metric: DashboardMetric) => {
    if (metric.onSelect) metric.onSelect();
    else if (metric.destination) navigate(metric.destination);
  };
  const monthFilterLabel = selectedMonths.length === 0
    ? 'All Months'
    : selectedMonths.length === 1
      ? months.find((item: { value: string; label: string }) => item.value === selectedMonths[0])?.label ?? '1 month'
      : `${selectedMonths.length} months selected`;
  const toggleMonth = (value: string) => {
    setSelectedMonths((current: string[]) => current.includes(value)
      ? current.filter((monthValue: string) => monthValue !== value)
      : [...current, value]);
  };
  const clearFilters = () => { setYear('all'); setSelectedMonths([]); setCustomer('all'); setLicenseType('all'); setLicenseName('all'); };
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const pillClass = (isSet: boolean) => `w-full min-w-0 rounded-full ${isSet ? 'border-primary/40 bg-primary/5 text-primary' : ''}`;

  return <div className="dashboard-marine min-w-0 space-y-[clamp(1rem,2vw,1.5rem)] bg-background text-foreground">
    <div className="flex min-w-0 flex-col gap-4 border-b pb-5"><div className="min-w-0"><h1 className="font-semibold tracking-tight text-foreground">{greeting}</h1><p className="mt-1 text-sm text-muted-foreground">{todayLabel}</p></div><div className="dashboard-filter-controls flex w-full min-w-0 flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 shadow-sm"><div className="order-last flex shrink-0 items-center gap-2"><div className="flex items-center gap-1"><Button variant="ghost" size="sm" className="text-primary" onClick={clearFilters}><X className="size-4" />Clear all</Button><Button size="icon" aria-label="Refresh" title="Refresh" onClick={() => void refetch()} disabled={isFetching}><RefreshCw className={isFetching ? 'animate-spin' : ''} /></Button></div></div><div className="grid min-w-0 flex-1 grid-cols-5 gap-2 md:max-w-[48rem]"><Select value={year} onValueChange={setYear}><SelectTrigger className={pillClass(year !== 'all')}><SelectValue placeholder="Financial Year" /></SelectTrigger><SelectContent className="max-h-[min(18rem,50vh)] overflow-y-auto"><SelectItem value="all">All Financial Years</SelectItem>{financialYears.filter((item: { value: string; label: string }) => item.value).map((item: { value: string; label: string }) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select><Popover><PopoverTrigger asChild><Button type="button" variant="outline" className={`w-full min-w-0 justify-between rounded-full px-3 font-normal ${selectedMonths.length > 0 ? 'border-primary/40 bg-primary/5 text-primary' : ''}`} aria-label="Select expiry months"><span className="truncate">{monthFilterLabel}</span><ChevronDown className="size-4 shrink-0" /></Button></PopoverTrigger><PopoverContent align="start" className="w-[min(19rem,calc(100vw-1.5rem))] p-0"><div className="flex flex-wrap items-center justify-between border-b p-2"><Button type="button" variant="ghost" size="sm" onClick={() => setSelectedMonths([])}>All Months</Button><Button type="button" variant="ghost" size="sm" onClick={() => setSelectedMonths(months.map((item: { value: string; label: string }) => item.value))}>Select all</Button></div><div className="max-h-[min(18rem,50vh)] overflow-y-auto p-1">{months.map((item: { value: string; label: string }) => <label key={item.value} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"><Checkbox checked={selectedMonths.includes(item.value)} onCheckedChange={() => toggleMonth(item.value)} /><span>{item.label}</span></label>)}</div></PopoverContent></Popover><Select value={customer} onValueChange={setCustomer}><SelectTrigger className={pillClass(customer !== 'all')}><SelectValue placeholder="Customer" /></SelectTrigger><SelectContent className="max-h-[min(18rem,50vh)] overflow-y-auto"><SelectItem value="all">All Customers</SelectItem>{customerOptions.filter((item: Customer) => item.id).map((item: Customer) => <SelectItem key={item.id} value={item.id}>{item.customerName}</SelectItem>)}</SelectContent></Select><Select value={licenseType} onValueChange={setLicenseType}><SelectTrigger className={pillClass(licenseType !== 'all')}><SelectValue placeholder="License Type" /></SelectTrigger><SelectContent className="max-h-[min(18rem,50vh)] overflow-y-auto"><SelectItem value="all">All License Types</SelectItem>{licenseTypeOptions.filter((value: string) => Boolean(value)).map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select><Select value={licenseName} onValueChange={setLicenseName}><SelectTrigger className={pillClass(licenseName !== 'all')}><SelectValue placeholder="License Name" /></SelectTrigger><SelectContent className="max-h-[min(18rem,50vh)] overflow-y-auto"><SelectItem value="all">All License Names</SelectItem>{licenseNameOptions.filter((item: Product) => item.id).map((item: Product) => <SelectItem key={item.id} value={item.id}>{item.productName}</SelectItem>)}</SelectContent></Select></div></div></div>
    {isError && <div className="rounded-md bg-destructive p-4 text-destructive-foreground">Dashboard data could not be loaded from Dataverse.</div>}
    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">{metrics.map((metric: DashboardMetric) => { const Icon = metric.icon; return <Card key={metric.label} role="link" tabIndex={0} aria-label={`${metric.label}: ${metric.value}. Open filtered records.`} className="min-w-0 cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => openMetric(metric)} onKeyDown={(event: React.KeyboardEvent<HTMLDivElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openMetric(metric); } }}><CardContent className="p-3"><div className="flex min-w-0 items-center justify-between gap-3"><p className="min-w-0 text-sm font-medium text-muted-foreground">{metric.label}</p><div className={`shrink-0 rounded-lg p-2 ${metric.tone}`}><Icon className="size-4" /></div></div><p className={`mt-1.5 text-[clamp(1.35rem,2vw,1.5rem)] font-semibold tabular-nums ${metric.valueClass}`}>{isLoading ? '—' : metric.value.toLocaleString('en-IN')}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full transition-[width] ${metric.barClass}`} style={{ width: `${isLoading ? 0 : percentOf(metric.value, dashboard.total)}%` }} /></div><p className="mt-1.5 text-xs text-muted-foreground">{metric.caption(metric.value, dashboard.total)}</p></CardContent></Card>; })}</div>
    <div>
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="flex flex-col items-start justify-between gap-2 border-b sm:flex-row sm:gap-4">
          <div className="min-w-0"><CardTitle className="text-primary">Upcoming renewals</CardTitle><p className="mt-1 text-sm text-muted-foreground">Licenses requiring attention.</p></div>
                  </CardHeader>
        <CardContent className="p-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-b p-[clamp(0.75rem,2vw,1rem)]">
            {([{ category: '7', label: 'Expiring in 7 Days' }, { category: '15', label: 'Expiring in 15 Days' }, { category: '30', label: 'Expiring in 30 Days' }, { category: 'expired', label: 'Expired Licenses' }] as const).map((item: { category: RenewalReminderCategory; label: string }) => <Button key={item.category} type="button" variant={renewalFilter === item.category ? 'default' : 'outline'} className="min-w-0 justify-between whitespace-normal text-left" size="sm" onClick={() => setRenewalFilter(item.category)}><span className="min-w-0">{item.label}</span><span className="shrink-0">{renewalCounts[item.category]}</span></Button>)}<Button type="button" variant="ghost" size="sm" className="ml-auto text-primary" onClick={() => setRenewalFilter('7')}><X className="size-4" />Clear</Button>
          </div>
          <div className="w-full max-w-full overflow-x-auto">
            <Table className="w-full min-w-[40rem] table-fixed">
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead className="w-[28%]">Client</TableHead>
                  <TableHead className="w-[32%]">Product Description</TableHead>
                  <TableHead className="w-[18%]">Expiry Date</TableHead>
                  <TableHead className="w-[22%]">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedRenewals.map((reminder: RenewalReminder) => <TableRow key={reminder.license.id} className="cursor-pointer" tabIndex={0} onClick={() => navigate(`/licenses?license=${encodeURIComponent(reminder.license.id)}`)} onKeyDown={(event: React.KeyboardEvent<HTMLTableRowElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigate(`/licenses?license=${encodeURIComponent(reminder.license.id)}`); } }}>
                  <TableCell className="break-words font-medium" title={reminder.license.customer?.customerName}>{reminder.license.customer?.customerName ?? '—'}</TableCell>
                  <TableCell className="break-words" title={reminder.license.licenseKeyReference}>{reminder.license.licenseKeyReference?.trim() || '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(reminder.license.expiryDate)}</TableCell>
                  <TableCell><Badge variant="outline" className={`border-transparent font-medium ${reminder.daysRemaining < 0 ? 'bg-destructive/10 text-destructive' : 'bg-amber-50 text-amber-800'}`}>{renewalStatusLabel(renewalFilter)}</Badge></TableCell>
                </TableRow>)}
                {selectedRenewals.length === 0 && <TableRow><TableCell colSpan={4} className="h-28 text-center"><p className="font-medium">No licenses in this reminder window</p><p className="mt-1 text-sm text-muted-foreground">Choose another renewal category to continue.</p></TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
    <Card className="min-w-0 overflow-hidden">
      <CardHeader className="flex flex-col items-start justify-between gap-3 border-b sm:flex-row"><div className="min-w-0"><CardTitle className="text-primary">Recent licenses</CardTitle><p className="mt-1 text-sm text-muted-foreground">Latest matching records by start date.</p></div><Button variant="link" className="h-auto shrink-0 p-0" onClick={() => navigate('/licenses')}>View all</Button></CardHeader>
      <CardContent className="p-0">
        <div className="w-full max-w-full overflow-x-auto">
          <Table className="w-full min-w-[44rem] table-fixed"><TableHeader className="bg-muted"><TableRow><TableHead className="w-[24%]">Client</TableHead><TableHead className="w-[26%]">Product Description</TableHead><TableHead className="w-[18%]">Expiry date</TableHead><TableHead className="w-[15%] text-right">Cost</TableHead><TableHead className="w-[17%]">Status</TableHead></TableRow></TableHeader><TableBody>{dashboard.recent.map((license: License) => { const licenseStatus = getExpiryStatus(license.expiryDate); const duplicates = duplicateCount(license); return <TableRow key={license.id}><TableCell className="font-medium"><div className="flex min-w-0 flex-wrap items-center gap-2"><span className="min-w-0 break-words">{license.customer?.customerName ?? '—'}</span>{duplicates > 1 && <Badge variant="secondary" className="shrink-0">duplicate ×{duplicates}</Badge>}</div></TableCell><TableCell className="break-words" title={license.licenseKeyReference}>{license.licenseKeyReference?.trim() || '—'}</TableCell><TableCell className="whitespace-nowrap">{formatDate(license.expiryDate)}</TableCell><TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-primary" title={license.currencyKey ? LicenseCurrencyKeyToLabel[license.currencyKey] : undefined}>{formatMoney(license.invoiceValue, license.currencyKey)}</TableCell><TableCell><Badge variant={statusVariant(licenseStatus)}>{licenseStatus}</Badge></TableCell></TableRow>; })}</TableBody></Table>
        </div>
        {!isLoading && dashboard.recent.length === 0 && <div className="p-10 text-center"><p className="font-medium">No matching licenses</p><p className="mt-1 text-sm text-muted-foreground">Adjust the filters to expand the dashboard view.</p></div>}
      </CardContent>
    </Card>
  </div>;
}