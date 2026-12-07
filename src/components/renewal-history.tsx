import { useMemo, useState, type ChangeEvent } from 'react';
import { format } from 'date-fns';
import { CalendarIcon, Search, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLicenseRenewalList } from '@/generated/hooks/use-license-renewal';
import { useLicenseList } from '@/generated/hooks/use-license';
import { LicenseCurrencyKeyToLabel } from '@/generated/models/license-model';
import type { LicenseRenewal } from '@/generated/models/license-renewal-model';
import type { License } from '@/generated/models/license-model';
import { parseRenewalSnapshot, type RenewalSnapshot } from '@/components/renew-license-dialog';
import { isRenewalRequiredLicense } from '@/lib/license-classification';

const showDate = (value?: string) => value ? format(new Date(value), 'MMM d, yyyy') : '—';
const dateKey = (value?: string) => value?.slice(0, 10) ?? '';
type SortKey = 'latest-renewal' | 'oldest-renewal' | 'newest-expiry' | 'oldest-expiry';
type HistoryRow = { renewal: LicenseRenewal; snapshot?: RenewalSnapshot; license?: License; client: string; product: string; licenseType: string };

function DateFilter({ label, value, onChange }: { label: string; value?: Date; onChange: (date: Date | undefined) => void }) {
  return <div className="min-w-0 space-y-1"><Label className="text-xs">{label}</Label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start font-normal sm:w-44"><CalendarIcon className="size-4" />{value ? format(value, 'MMM d, yyyy') : 'Any date'}</Button></PopoverTrigger><PopoverContent align="start" side="bottom" sideOffset={8} collisionPadding={16} className="z-[70] w-auto max-w-[calc(100vw-2rem)] p-0"><Calendar mode="single" selected={value} defaultMonth={value} onSelect={onChange} initialFocus /></PopoverContent></Popover></div>;
}

function statusLabel(value?: string) {
  if (value === 'Cancelled') return 'Cancelled';
  if (value === 'Expired') return 'Expired';
  if (value === 'Pending' || value === 'Pending Renewal') return 'Pending Renewal';
  return 'Renewed';
}

function StatusBadge({ value }: { value?: string }) {
  const label = statusLabel(value);
  return <Badge variant={label === 'Cancelled' || label === 'Expired' ? 'destructive' : label === 'Pending Renewal' ? 'secondary' : 'outline'}>{label}</Badge>;
}

export function RenewalHistory({ customerId }: { customerId?: string }) {
  const { data: renewals = [], isLoading } = useLicenseRenewalList();
  const { data: licenses = [] } = useLicenseList();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFilter = searchParams.get('filter');
  const [query, setQuery] = useState('');
  const [client, setClient] = useState('all');
  const [product, setProduct] = useState('all');
  const [licenseType, setLicenseType] = useState('all');
  const [status, setStatus] = useState(requestedFilter === 'required' ? 'Renewal Required' : 'all');
  const [renewalDate, setRenewalDate] = useState<Date>();
  const [expiryDate, setExpiryDate] = useState<Date>();
  const [sort, setSort] = useState<SortKey>('latest-renewal');
  const [selected, setSelected] = useState<LicenseRenewal>();
  const licenseById = useMemo(() => new Map(licenses.map((license: License) => [license.id, license])), [licenses]);
  const allRows = useMemo<HistoryRow[]>(() => renewals.map((renewal: LicenseRenewal) => {
    const snapshot = parseRenewalSnapshot(renewal.renewalNotes);
    const license = renewal.license?.id ? licenseById.get(renewal.license.id) : undefined;
    return { renewal, snapshot, license, client: snapshot?.clientName ?? license?.customer?.customerName ?? '', product: snapshot?.productName ?? license?.product?.productName ?? '', licenseType: snapshot?.licenseType ?? license?.licenseType ?? '' };
  }), [renewals, licenseById]);
  const requiredLicenses = useMemo(() => licenses.filter((license: License) => isRenewalRequiredLicense(license)), [licenses]);
  const options = (key: 'client' | 'product' | 'licenseType') => [...new Set(allRows.map((row: HistoryRow) => row[key]).filter((value: string) => Boolean(value)))].sort();
  const rows = useMemo(() => allRows.filter((row: HistoryRow) => {
    const searchable = `${row.client} ${row.product} ${row.licenseType} ${row.renewal.renewedBy ?? ''}`.toLowerCase();
    return (!customerId || row.snapshot?.customerId === customerId || row.license?.customer?.id === customerId) && (client === 'all' || row.client === client) && (product === 'all' || row.product === product) && (licenseType === 'all' || row.licenseType === licenseType) && (status === 'all' || (status === 'Renewal Required' ? row.license?.renewalRequired === true : statusLabel(row.renewal.renewalOutcomeKey) === status)) && (!renewalDate || dateKey(row.renewal.renewalDate) === format(renewalDate, 'yyyy-MM-dd')) && (!expiryDate || dateKey(row.renewal.newExpiryDate) === format(expiryDate, 'yyyy-MM-dd')) && searchable.includes(query.toLowerCase());
  }).sort((a: HistoryRow, b: HistoryRow) => {
    if (sort === 'oldest-renewal') return dateKey(a.renewal.renewalDate).localeCompare(dateKey(b.renewal.renewalDate));
    if (sort === 'newest-expiry') return dateKey(b.renewal.newExpiryDate).localeCompare(dateKey(a.renewal.newExpiryDate));
    if (sort === 'oldest-expiry') return dateKey(a.renewal.newExpiryDate).localeCompare(dateKey(b.renewal.newExpiryDate));
    return dateKey(b.renewal.renewalDate).localeCompare(dateKey(a.renewal.renewalDate));
  }), [allRows, customerId, client, product, licenseType, status, renewalDate, expiryDate, query, sort]);
  const detail = selected ? parseRenewalSnapshot(selected.renewalNotes) : undefined;
  const clearFilters = () => { setQuery(''); setClient('all'); setProduct('all'); setLicenseType('all'); setStatus('all'); setRenewalDate(undefined); setExpiryDate(undefined); setSort('latest-renewal'); setSearchParams({}); };
  const handleStatusChange = (value: string) => {
    setStatus(value);
    setSearchParams(value === 'Renewal Required' ? { filter: 'required' } : {});
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="space-y-5 border-b">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{customerId ? 'Customer Renewal History' : 'Renewal History'}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Search, filter, and review completed renewal records.</p>
          </div>
        </div>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-12">
            <div className="relative sm:col-span-2 xl:col-span-4">
              <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search client, product, license type, or renewed by" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} />
            </div>
            <div className="xl:col-span-2"><Select value={client} onValueChange={setClient}><SelectTrigger className="w-full"><SelectValue placeholder="All clients" /></SelectTrigger><SelectContent><SelectItem value="all">All clients</SelectItem>{options('client').map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <div className="xl:col-span-2"><Select value={product} onValueChange={setProduct}><SelectTrigger className="w-full"><SelectValue placeholder="All products" /></SelectTrigger><SelectContent><SelectItem value="all">All products</SelectItem>{options('product').map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <div className="xl:col-span-2"><Select value={licenseType} onValueChange={setLicenseType}><SelectTrigger className="w-full"><SelectValue placeholder="All license types" /></SelectTrigger><SelectContent><SelectItem value="all">All license types</SelectItem>{options('licenseType').map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <div className="xl:col-span-2"><Select value={status} onValueChange={handleStatusChange}><SelectTrigger className="w-full"><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="Renewal Required">Renewal Required</SelectItem><SelectItem value="Renewed">Renewed</SelectItem><SelectItem value="Pending Renewal">Pending Renewal</SelectItem><SelectItem value="Expired">Expired</SelectItem><SelectItem value="Cancelled">Cancelled</SelectItem></SelectContent></Select></div>
          </div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <DateFilter label="Renewal date" value={renewalDate} onChange={setRenewalDate} />
              <DateFilter label="New expiry date" value={expiryDate} onChange={setExpiryDate} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Select value={sort} onValueChange={(value: SortKey) => setSort(value)}><SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="latest-renewal">Latest renewal</SelectItem><SelectItem value="oldest-renewal">Oldest renewal</SelectItem><SelectItem value="newest-expiry">Newest expiry</SelectItem><SelectItem value="oldest-expiry">Oldest expiry</SelectItem></SelectContent></Select>
              <Button variant="ghost" onClick={clearFilters}><X className="size-4" />Clear filters</Button>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {status === 'Renewal Required' ? (
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>License</TableHead><TableHead>Client</TableHead><TableHead>Product</TableHead><TableHead>License type</TableHead><TableHead>Expiry date</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {requiredLicenses.map((license: License) => <TableRow key={license.id}><TableCell className="font-medium">{license.license}</TableCell><TableCell>{license.customer?.customerName ?? '—'}</TableCell><TableCell>{license.product?.productName ?? '—'}</TableCell><TableCell>{license.licenseType ?? '—'}</TableCell><TableCell>{showDate(license.expiryDate)}</TableCell><TableCell><Badge variant="secondary">Renewal Required</Badge></TableCell></TableRow>)}
              </TableBody>
            </Table>
            {!isLoading && requiredLicenses.length === 0 && <div className="p-10 text-center"><p className="font-medium">No renewal-required licenses found</p><p className="mt-1 text-sm text-muted-foreground">Clear the status filter to review renewal history.</p></div>}
          </div>
        ) : (
          <>
            <div className="w-full overflow-x-auto">
              <Table className="min-w-[1760px] table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[150px] whitespace-nowrap">Status</TableHead><TableHead className="w-[180px] whitespace-nowrap">Client</TableHead><TableHead className="w-[180px] whitespace-nowrap">Product</TableHead><TableHead className="w-[150px] whitespace-nowrap">License type</TableHead><TableHead className="w-[140px] whitespace-nowrap">Prev. expiry</TableHead><TableHead className="w-[140px] whitespace-nowrap">New expiry</TableHead><TableHead className="w-[140px] whitespace-nowrap">Renewal date</TableHead><TableHead className="w-[140px] whitespace-nowrap text-right">Invoice value</TableHead><TableHead className="w-[170px] whitespace-nowrap">PO number</TableHead><TableHead className="w-[80px] whitespace-nowrap text-right">Qty</TableHead><TableHead className="w-[150px] whitespace-nowrap">Renewal start date</TableHead><TableHead className="w-[140px] whitespace-nowrap">Location</TableHead><TableHead className="w-[120px] whitespace-nowrap">Currency</TableHead><TableHead className="w-[150px] whitespace-nowrap">Renewed by</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row: HistoryRow) => (
                    <TableRow key={row.renewal.id} className="cursor-pointer" tabIndex={0} onClick={() => setSelected(row.renewal)} onKeyDown={(event: React.KeyboardEvent<HTMLTableRowElement>) => { if (event.key === 'Enter') setSelected(row.renewal); }}>
                      <TableCell className="w-[150px] whitespace-nowrap"><StatusBadge value={row.renewal.renewalOutcomeKey} /></TableCell><TableCell className="w-[180px] truncate font-medium" title={row.client || undefined}>{row.client || '—'}</TableCell><TableCell className="w-[180px] truncate" title={row.product || undefined}>{row.product || '—'}</TableCell><TableCell className="w-[150px] truncate" title={row.licenseType || undefined}>{row.licenseType || '—'}</TableCell><TableCell className="w-[140px] whitespace-nowrap">{showDate(row.renewal.previousExpiryDate)}</TableCell><TableCell className="w-[140px] whitespace-nowrap">{showDate(row.renewal.newExpiryDate)}</TableCell><TableCell className="w-[140px] whitespace-nowrap">{showDate(row.renewal.renewalDate)}</TableCell><TableCell className="w-[140px] whitespace-nowrap text-right tabular-nums">{row.snapshot?.invoiceValue?.toLocaleString('en-IN') ?? '—'}</TableCell><TableCell className="w-[170px] truncate" title={row.snapshot?.purchaseOrderNumber}>{row.snapshot?.purchaseOrderNumber ?? '—'}</TableCell><TableCell className="w-[80px] whitespace-nowrap text-right tabular-nums">{row.snapshot?.quantity ?? '—'}</TableCell><TableCell className="w-[150px] whitespace-nowrap">{showDate(row.snapshot?.renewalStartDate)}</TableCell><TableCell className="w-[140px] truncate" title={row.snapshot?.location}>{row.snapshot?.location ?? '—'}</TableCell><TableCell className="w-[120px] truncate" title={row.snapshot?.currencyKey ? LicenseCurrencyKeyToLabel[row.snapshot.currencyKey] : undefined}>{row.snapshot?.currencyKey ? LicenseCurrencyKeyToLabel[row.snapshot.currencyKey] : '—'}</TableCell><TableCell className="w-[150px] truncate" title={row.renewal.renewedBy}>{row.renewal.renewedBy ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {!isLoading && rows.length === 0 && <div className="p-10 text-center"><p className="font-medium">No renewal history found</p><p className="mt-1 text-sm text-muted-foreground">Try adjusting the search or filters.</p></div>}
          </>
        )}
      </CardContent>
      <Dialog open={Boolean(selected)} onOpenChange={(open: boolean) => { if (!open) setSelected(undefined); }}>
        <DialogContent className="flex max-h-[92vh] w-[calc(100%-1.5rem)] max-w-5xl flex-col overflow-hidden p-0 sm:w-full">
          <DialogHeader className="shrink-0 border-b bg-muted px-5 py-5 pr-12 text-left sm:px-7 sm:py-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><DialogTitle className="text-xl font-semibold tracking-tight sm:text-2xl">Renewal Details</DialogTitle><DialogDescription className="mt-1.5">Complete historical record for <span className="font-medium text-foreground">{selected?.license?.license ?? 'this license'}</span>.</DialogDescription></div><div className="shrink-0"><StatusBadge value={selected?.renewalOutcomeKey} /></div></div></DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto"><div className="grid gap-4 p-4 sm:gap-5 sm:p-6 lg:grid-cols-2 lg:p-7"><DetailSection title="License Information" items={[["License", selected?.license?.license], ["Product", detail?.productName], ["License Type", detail?.licenseType], ["Original License ID", detail?.originalLicenseId ?? selected?.license?.id]]} /><DetailSection title="Customer Information" items={[["Client Name", detail?.clientName], ["Location", detail?.location], ["Renewed By", selected?.renewedBy], ["Renewal Reference ID", detail?.renewalReferenceId ?? selected?.id]]} /><DetailSection title="Previous Expiry Details" items={[["Original Start Date", showDate(detail?.originalStartDate)], ["Previous Expiry Date", showDate(selected?.previousExpiryDate)], ["Created Date", detail?.createdDate ? format(new Date(detail.createdDate), 'MMM d, yyyy, h:mm a') : showDate(selected?.renewalDate)]]} /><DetailSection title="New Renewal Details" items={[["Renewal Start Date", showDate(detail?.renewalStartDate)], ["New Expiry Date", showDate(selected?.newExpiryDate)], ["Renewal Date", showDate(selected?.renewalDate)], ["Renewal Status", statusLabel(selected?.renewalOutcomeKey)]]} /><DetailSection title="Commercial Information" className="lg:col-span-2" columns="three" items={[["Invoice Value", detail?.invoiceValue?.toLocaleString('en-IN')], ["Currency", detail?.currencyKey ? LicenseCurrencyKeyToLabel[detail.currencyKey] : undefined], ["Net Amount in Lakhs", detail?.netAmountInLakhs?.toString()], ["Purchase Order Number", detail?.purchaseOrderNumber], ["Quantity", detail?.quantity?.toString()]]} /><DetailSection title="Renewal Notes" className="lg:col-span-2" columns="one" items={[["Notes", detail?.notes]]} /></div></div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function DetailSection({ title, items, className = '', columns = 'two' }: { title: string; items: Array<[string, string | undefined]>; className?: string; columns?: 'one' | 'two' | 'three' }) {
  const gridClass = columns === 'one' ? 'grid-cols-1' : columns === 'three' ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2';
  return (
    <section className={`overflow-hidden rounded-lg border bg-card text-card-foreground ${className}`}>
      <div className="flex items-center gap-3 border-b bg-muted px-4 py-3 sm:px-5">
        <span className="h-5 w-1 rounded-full bg-primary" aria-hidden="true" />
        <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
      </div>
      <dl className={`grid gap-x-8 gap-y-0 p-4 sm:p-5 ${gridClass}`}>
        {items.map(([label, value]: [string, string | undefined]) => (
          <div key={label} className="min-w-0 border-b py-3 first:pt-0 last:border-b-0 last:pb-0 sm:[&:nth-last-child(-n+2)]:border-b-0">
            <dt className="text-xs font-medium leading-5 text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-sm font-semibold leading-6 text-card-foreground">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}