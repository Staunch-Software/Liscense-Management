import { useMemo, useState, type ChangeEvent } from 'react';
import { endOfYear, format, startOfYear, subYears } from 'date-fns';
import { CalendarIcon, Download, Search } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Bar, BarChart, CartesianGrid, Line, XAxis, YAxis } from 'recharts';
import { parseRenewalSnapshot, type RenewalSnapshot } from '@/components/renew-license-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLicenseRenewalList } from '@/generated/hooks/use-license-renewal';
import { useLicenseList } from '@/generated/hooks/use-license';
import { LicenseCurrencyKeyToLabel, type License } from '@/generated/models/license-model';
import type { LicenseRenewal } from '@/generated/models/license-renewal-model';
import { getRenewalReminder } from '@/lib/renewal-reminders';

type Period = 'current' | 'previous' | 'custom';
type CurrencyCode = 'INR' | 'USD' | 'SGD';
type CurrencyFilter = 'all' | CurrencyCode;
type ReportRow = { renewal: LicenseRenewal; snapshot?: RenewalSnapshot; license?: License; client: string; product: string; licenseType: string; status: string; revenue: number; currency: string; currencyCode?: CurrencyCode };
type CustomerAnalysis = { id: string; name: string; renewals: ReportRow[]; lastRenewal?: string; nextExpiry?: string; value: number };
type ProductAnalysis = { id: string; name: string; renewalCount: number; revenue: number; upcoming: number };
type CurrencyAnalysis = { code: CurrencyCode; symbol: string; licenseInvoiceValue: number; renewalRevenue: number; licenseCount: number; renewalCount: number };
const chartConfig = { renewals: { label: 'Total Renewals', color: 'var(--chart-1)' }, revenue: { label: 'Renewal Revenue', color: 'var(--chart-2)' } } satisfies ChartConfig;
const currencyChartConfig = { renewalRevenue: { label: 'Renewal Revenue', color: 'var(--chart-2)' }, renewalCount: { label: 'Renewal Count', color: 'var(--chart-1)' } } satisfies ChartConfig;
const currencyCodes: CurrencyCode[] = ['INR', 'USD', 'SGD'];
const currencyDetails: Record<CurrencyCode, { symbol: string; label: string }> = { INR: { symbol: '₹', label: 'INR' }, USD: { symbol: '$', label: 'USD' }, SGD: { symbol: 'S$', label: 'SGD' } };
const currencyCode = (key?: License['currencyKey']): CurrencyCode | undefined => key === 'INRIndianRupee' ? 'INR' : key === 'USDUSDollar' ? 'USD' : key === 'SGDSingaporeDollar' ? 'SGD' : undefined;
const safeAmount = (value?: number) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
const currencyAmount = (value: number, code: CurrencyCode) => `${currencyDetails[code].symbol}${value.toLocaleString(code === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: 2 })}`;
const dateValue = (value?: string) => value ? new Date(value) : undefined;
const dateLabel = (value?: string) => value ? format(new Date(value), 'MMM d, yyyy') : '—';
const statusLabel = (value?: string) => value === 'Cancelled' ? 'Cancelled' : value === 'Extended' ? 'Extended' : 'Renewed';
const baseRevenue = (snapshot?: RenewalSnapshot) => {
  const amount = safeAmount(snapshot?.invoiceValue);
  if (!amount) return 0;
  if (snapshot?.currencyKey === 'INRIndianRupee') return amount;
  return snapshot?.exchangeRate && snapshot.exchangeRate > 0 ? amount * snapshot.exchangeRate : 0;
};

export default function ReportsPage() {
  const [currency, setCurrency] = useState<CurrencyFilter>('all');
  const { data: renewals = [], isLoading: renewalsLoading } = useLicenseRenewalList();
  const { data: licenses = [], isLoading: licensesLoading } = useLicenseList();
  const now = new Date();
  const [period, setPeriod] = useState<Period>('current');
  const [customRange, setCustomRange] = useState<DateRange>();
  const [client, setClient] = useState('all');
  const [product, setProduct] = useState('all');
  const [licenseType, setLicenseType] = useState('all');
  const [status, setStatus] = useState('all');
  const [customerQuery, setCustomerQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerAnalysis>();
  const range = period === 'previous' ? { from: startOfYear(subYears(now, 1)), to: endOfYear(subYears(now, 1)) } : period === 'custom' ? customRange : { from: startOfYear(now), to: endOfYear(now) };
  const licenseById = useMemo(() => new Map(licenses.map((item: License) => [item.id, item])), [licenses]);
  const rows = useMemo<ReportRow[]>(() => renewals.map((renewal: LicenseRenewal) => {
    const snapshot = parseRenewalSnapshot(renewal.renewalNotes);
    const license = renewal.license?.id ? licenseById.get(renewal.license.id) : undefined;
    const rowCurrencyCode = currencyCode(snapshot?.currencyKey ?? license?.currencyKey);
    return { renewal, snapshot, license, client: snapshot?.clientName ?? license?.customer?.customerName ?? 'Unassigned', product: snapshot?.productName ?? license?.product?.productName ?? 'Unassigned', licenseType: snapshot?.licenseType ?? license?.licenseType ?? 'Unspecified', status: statusLabel(renewal.renewalOutcomeKey), revenue: baseRevenue(snapshot), currency: snapshot?.currencyKey ? LicenseCurrencyKeyToLabel[snapshot.currencyKey] : license?.currencyKey ? LicenseCurrencyKeyToLabel[license.currencyKey] : 'Not recorded', currencyCode: rowCurrencyCode };
  }), [renewals, licenseById]);
  const clientOptions = useMemo(() => [...new Set(rows.map((row: ReportRow) => row.client).filter((value: string) => Boolean(value)))].sort(), [rows]);
  const productOptions = useMemo(() => [...new Set(rows.map((row: ReportRow) => row.product).filter((value: string) => Boolean(value)))].sort(), [rows]);
  const typeOptions = useMemo(() => [...new Set(rows.map((row: ReportRow) => row.licenseType).filter((value: string) => Boolean(value)))].sort(), [rows]);
  const filteredRows = useMemo(() => rows.filter((row: ReportRow) => {
    const renewalDate = dateValue(row.renewal.renewalDate);
    const inRange = !range?.from || !renewalDate ? false : renewalDate >= range.from && (!range.to || renewalDate <= range.to);
    return inRange && (client === 'all' || row.client === client) && (product === 'all' || row.product === product) && (licenseType === 'all' || row.licenseType === licenseType) && (status === 'all' || row.status === status) && (currency === 'all' || row.currencyCode === currency);
  }), [rows, range?.from, range?.to, client, product, licenseType, status, currency]);
  const filteredLicenses = useMemo(() => licenses.filter((item: License) => (client === 'all' || item.customer?.customerName === client) && (product === 'all' || item.product?.productName === product) && (licenseType === 'all' || item.licenseType === licenseType) && (currency === 'all' || currencyCode(item.currencyKey) === currency)), [licenses, client, product, licenseType, currency]);
  const upcoming = filteredLicenses.filter((item: License) => { const category = getRenewalReminder(item)?.category; return category === '7' || category === '15' || category === '30'; });
  const expired = filteredLicenses.filter((item: License) => getRenewalReminder(item)?.category === 'expired');
  const monthly = useMemo(() => Array.from({ length: 12 }, (_value: unknown, index: number) => {
    const monthRows = filteredRows.filter((row: ReportRow) => dateValue(row.renewal.renewalDate)?.getMonth() === index);
    return { month: format(new Date(2020, index, 1), 'MMM'), renewals: monthRows.length, revenue: monthRows.reduce((sum: number, row: ReportRow) => sum + row.revenue, 0) };
  }), [filteredRows]);
  const customerAnalysis = useMemo<CustomerAnalysis[]>(() => {
    const grouped = new Map<string, ReportRow[]>();
    filteredRows.forEach((row: ReportRow) => grouped.set(row.client, [...(grouped.get(row.client) ?? []), row]));
    return [...grouped.entries()].map(([name, customerRows]: [string, ReportRow[]]) => {
      const customerLicenses = filteredLicenses.filter((item: License) => item.customer?.customerName === name);
      const futureExpiries = customerLicenses.map((item: License) => item.expiryDate).filter((value: string | undefined): value is string => Boolean(value) && new Date(value as string) >= now).sort();
      return { id: name, name, renewals: customerRows, lastRenewal: customerRows.map((row: ReportRow) => row.renewal.renewalDate).filter((value: string | undefined): value is string => Boolean(value)).sort().at(-1), nextExpiry: futureExpiries[0], value: customerRows.reduce((sum: number, row: ReportRow) => sum + row.revenue, 0) };
    }).filter((item: CustomerAnalysis) => item.name.toLowerCase().includes(customerQuery.toLowerCase())).sort((a: CustomerAnalysis, b: CustomerAnalysis) => b.value - a.value);
  }, [filteredRows, filteredLicenses, customerQuery]);
  const productAnalysis = useMemo<ProductAnalysis[]>(() => productOptions.map((name: string) => {
    const productRows = filteredRows.filter((row: ReportRow) => row.product === name);
    return { id: name, name, renewalCount: productRows.length, revenue: productRows.reduce((sum: number, row: ReportRow) => sum + row.revenue, 0), upcoming: upcoming.filter((item: License) => item.product?.productName === name).length };
  }).filter((item: ProductAnalysis) => item.renewalCount > 0 || item.upcoming > 0), [productOptions, filteredRows, upcoming]);
  const revenue = filteredRows.reduce((sum: number, row: ReportRow) => sum + row.revenue, 0);
  const thisMonth = filteredRows.filter((row: ReportRow) => { const date = dateValue(row.renewal.renewalDate); return date?.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear(); }).length;
  const currencyAnalysis = useMemo<CurrencyAnalysis[]>(() => currencyCodes.map((code: CurrencyCode) => {
    const currencyLicenses = filteredLicenses.filter((item: License) => currencyCode(item.currencyKey) === code);
    const currencyRenewals = filteredRows.filter((row: ReportRow) => row.currencyCode === code);
    return { code, symbol: currencyDetails[code].symbol, licenseInvoiceValue: currencyLicenses.reduce((sum: number, item: License) => sum + safeAmount(item.invoiceValue), 0), renewalRevenue: currencyRenewals.reduce((sum: number, row: ReportRow) => sum + safeAmount(row.snapshot?.invoiceValue), 0), licenseCount: currencyLicenses.length, renewalCount: currencyRenewals.length };
  }), [filteredLicenses, filteredRows]);
  const visibleCurrencyAnalysis = currency === 'all' ? currencyAnalysis : currencyAnalysis.filter((item: CurrencyAnalysis) => item.code === currency);
  const exportReport = () => {
    const headings = ['Client Name', 'Product', 'License Type', 'Renewal Date', 'New Expiry Date', 'Renewal Status', 'Invoice Value', 'Currency', 'Base Revenue'];
    const values = filteredRows.map((row: ReportRow) => [row.client, row.product, row.licenseType, row.renewal.renewalDate ?? '', row.renewal.newExpiryDate ?? '', row.status, row.snapshot?.invoiceValue ?? '', row.currency, row.revenue]);
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = [headings, ...values].map((line: Array<string | number>) => line.map(escape).join(',')).join('\n');
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); link.download = `renewal-report-${format(now, 'yyyy-MM-dd')}.csv`; link.click(); URL.revokeObjectURL(link.href);
  };
  const loading = renewalsLoading || licensesLoading;
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-3 border-b pb-5"><div></div><Button variant="outline" onClick={exportReport} disabled={filteredRows.length === 0}><Download className="size-4" />Export report</Button></div>
    <Card><CardHeader><CardTitle>Report filters</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-7"><Select value={period} onValueChange={(value: Period) => setPeriod(value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="current">Current Year</SelectItem><SelectItem value="previous">Previous Year</SelectItem><SelectItem value="custom">Custom Date Range</SelectItem></SelectContent></Select>{period === 'custom' && <Popover><PopoverTrigger asChild><Button variant="outline" className="justify-start font-normal"><CalendarIcon className="size-4" />{customRange?.from ? `${format(customRange.from, 'MMM d, yyyy')}${customRange.to ? ` – ${format(customRange.to, 'MMM d, yyyy')}` : ''}` : 'Choose date range'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="range" selected={customRange} onSelect={setCustomRange} numberOfMonths={2} /></PopoverContent></Popover>}<Select value={client} onValueChange={setClient}><SelectTrigger><SelectValue placeholder="All clients" /></SelectTrigger><SelectContent><SelectItem value="all">All clients</SelectItem>{clientOptions.filter((value: string) => value).map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select><Select value={product} onValueChange={setProduct}><SelectTrigger><SelectValue placeholder="All products" /></SelectTrigger><SelectContent><SelectItem value="all">All products</SelectItem>{productOptions.filter((value: string) => value).map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select><Select value={licenseType} onValueChange={setLicenseType}><SelectTrigger><SelectValue placeholder="All license types" /></SelectTrigger><SelectContent><SelectItem value="all">All license types</SelectItem>{typeOptions.filter((value: string) => value).map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="Renewed">Renewed</SelectItem><SelectItem value="Extended">Extended</SelectItem><SelectItem value="Cancelled">Cancelled</SelectItem></SelectContent></Select><Select value={currency} onValueChange={(value: CurrencyFilter) => setCurrency(value)}><SelectTrigger><SelectValue placeholder="All currencies" /></SelectTrigger><SelectContent><SelectItem value="all">All Currencies</SelectItem><SelectItem value="INR">INR</SelectItem><SelectItem value="USD">USD</SelectItem><SelectItem value="SGD">SGD</SelectItem></SelectContent></Select></CardContent></Card>
    <section className="space-y-4"><div><h2 className="text-xl font-semibold">Renewal Analytics</h2><p className="text-sm text-muted-foreground">Revenue uses renewal invoice values converted with the stored exchange rate; records without a usable base conversion contribute zero.</p></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{[{ label: 'Total Renewals', value: filteredRows.length.toLocaleString() }, { label: 'Renewals This Month', value: thisMonth.toLocaleString() }, { label: 'Upcoming Renewals', value: upcoming.length.toLocaleString() }, { label: 'Expired Licenses', value: expired.length.toLocaleString() }, { label: 'Renewal Revenue', value: `₹${revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` }].map((item: { label: string; value: string }) => <Card key={item.label}><CardHeader className="pb-2"><p className="text-sm text-muted-foreground">{item.label}</p><CardTitle className="text-2xl">{loading ? '—' : item.value}</CardTitle></CardHeader></Card>)}</div></section>
    <Card><CardHeader><CardTitle>Monthly renewals and base revenue</CardTitle></CardHeader><CardContent><ChartContainer config={chartConfig} className="h-80 w-full"><BarChart accessibilityLayer data={monthly}><CartesianGrid vertical={false} /><XAxis dataKey="month" tickLine={false} axisLine={false} /><YAxis yAxisId="count" allowDecimals={false} tickLine={false} axisLine={false} /><YAxis yAxisId="revenue" orientation="right" tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent />} /><Bar yAxisId="count" dataKey="renewals" fill="var(--chart-1)" radius={[4, 4, 0, 0]} /><Line yAxisId="revenue" type="monotone" dataKey="revenue" stroke="var(--chart-2)" strokeWidth={3} dot={false} /></BarChart></ChartContainer></CardContent></Card>
    <Card><CardHeader><CardTitle>Customer renewal analysis</CardTitle><div className="relative max-w-sm pt-3"><Search className="absolute left-3 top-5.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search customer name" value={customerQuery} onChange={(event: ChangeEvent<HTMLInputElement>) => setCustomerQuery(event.target.value)} /></div></CardHeader><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Client Name</TableHead><TableHead>Total Renewals</TableHead><TableHead>Last Renewal Date</TableHead><TableHead>Next Expiry Date</TableHead><TableHead className="text-right">Total Renewal Value</TableHead></TableRow></TableHeader><TableBody>{customerAnalysis.map((item: CustomerAnalysis) => <TableRow key={item.id} className="cursor-pointer" onClick={() => setSelectedCustomer(item)}><TableCell className="font-medium">{item.name}</TableCell><TableCell>{item.renewals.length}</TableCell><TableCell>{dateLabel(item.lastRenewal)}</TableCell><TableCell>{dateLabel(item.nextExpiry)}</TableCell><TableCell className="text-right">₹{item.value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</TableCell></TableRow>)}</TableBody></Table>{!loading && customerAnalysis.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No customer renewals match the selected filters.</p>}</CardContent></Card>
    <Card><CardHeader><CardTitle>Product analytics</CardTitle></CardHeader><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Product Name</TableHead><TableHead>Renewal Count</TableHead><TableHead>Total Revenue</TableHead><TableHead>Upcoming Expiry Count</TableHead></TableRow></TableHeader><TableBody>{productAnalysis.map((item: ProductAnalysis) => <TableRow key={item.id}><TableCell className="font-medium">{item.name}</TableCell><TableCell>{item.renewalCount}</TableCell><TableCell>₹{item.revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</TableCell><TableCell>{item.upcoming}</TableCell></TableRow>)}</TableBody></Table>{!loading && productAnalysis.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No product renewals match the selected filters.</p>}</CardContent></Card>
    <section className="space-y-4"><div><h2 className="text-xl font-semibold">Currency revenue analysis</h2><p className="text-sm text-muted-foreground">Native-currency invoice totals are kept separate from Net Amount in Lakhs and are never combined across currencies.</p></div><div className="grid gap-4 lg:grid-cols-3">{visibleCurrencyAnalysis.map((item: CurrencyAnalysis) => <Card key={item.code}><CardHeader className="pb-3"><CardTitle>{item.code} ({item.symbol})</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-4"><div><p className="text-sm text-muted-foreground">License Invoice Value</p><p className="font-semibold">{currencyAmount(item.licenseInvoiceValue, item.code)}</p></div><div><p className="text-sm text-muted-foreground">Renewal Revenue</p><p className="font-semibold">{currencyAmount(item.renewalRevenue, item.code)}</p></div><div><p className="text-sm text-muted-foreground">Licenses</p><p className="text-xl font-semibold">{item.licenseCount.toLocaleString()}</p></div><div><p className="text-sm text-muted-foreground">Renewals</p><p className="text-xl font-semibold">{item.renewalCount.toLocaleString()}</p></div></CardContent></Card>)}</div></section>
    <Card><CardHeader><CardTitle>Renewal revenue by currency</CardTitle></CardHeader><CardContent><ChartContainer config={currencyChartConfig} className="h-72 w-full"><BarChart accessibilityLayer data={visibleCurrencyAnalysis}><CartesianGrid vertical={false} /><XAxis dataKey="code" tickLine={false} axisLine={false} /><YAxis yAxisId="value" tickLine={false} axisLine={false} /><YAxis yAxisId="count" orientation="right" allowDecimals={false} tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent />} /><Bar yAxisId="value" dataKey="renewalRevenue" name="Renewal Revenue" fill="var(--chart-2)" radius={[4, 4, 0, 0]} /><Line yAxisId="count" type="monotone" dataKey="renewalCount" name="Renewal Count" stroke="var(--chart-1)" strokeWidth={3} dot /></BarChart></ChartContainer></CardContent></Card>
    <Dialog open={Boolean(selectedCustomer)} onOpenChange={(open: boolean) => { if (!open) setSelectedCustomer(undefined); }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>{selectedCustomer?.name} renewal history</DialogTitle><DialogDescription>Renewal records matching the active report filters.</DialogDescription></DialogHeader><Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Renewal Date</TableHead><TableHead>New Expiry</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Invoice Value</TableHead></TableRow></TableHeader><TableBody>{selectedCustomer?.renewals.map((row: ReportRow) => <TableRow key={row.renewal.id}><TableCell>{row.product}</TableCell><TableCell>{dateLabel(row.renewal.renewalDate)}</TableCell><TableCell>{dateLabel(row.renewal.newExpiryDate)}</TableCell><TableCell><Badge variant={row.status === 'Cancelled' ? 'destructive' : 'outline'}>{row.status}</Badge></TableCell><TableCell className="text-right">{row.snapshot?.invoiceValue?.toLocaleString('en-IN') ?? '—'} {row.currency}</TableCell></TableRow>)}</TableBody></Table></DialogContent></Dialog>
  </div>;
}
