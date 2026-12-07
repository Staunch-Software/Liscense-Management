import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { CalendarIcon, FileClock, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCustomerList } from '@/generated/hooks/use-customer';
import { useLicenseList } from '@/generated/hooks/use-license';
import type { Customer } from '@/generated/models/customer-model';
import type { License } from '@/generated/models/license-model';
import { cn } from '@/lib/utils';

type AuditFilters = {
  startDate?: Date;
  endDate?: Date;
  user: string;
  action: string;
  client: string;
  license: string;
  query: string;
};


type AuditRecord = {
  id: string;
  changedAt: Date;
  changedBy: string;
  userEmail: string;
  action: 'Created' | 'Updated' | 'Deleted';
  client: string;
  license: string;
  fieldChanged: string;
  previousValue: string;
  newValue: string;
};

const mockAuditRecords: AuditRecord[] = [
  { id: 'mock-audit-1', changedAt: new Date('2026-09-30T10:25:00+05:30'), changedBy: 'Jai Naveen', userEmail: 'jai.naveen@example.com', action: 'Updated', client: 'KKNPP', license: 'Microsoft 365 E5', fieldChanged: 'Expiry Date', previousValue: '30 Sep 2026', newValue: '30 Sep 2027' },
  { id: 'mock-audit-2', changedAt: new Date('2026-09-29T16:12:00+05:30'), changedBy: 'Priya R', userEmail: 'priya.r@example.com', action: 'Updated', client: 'ABC Marine', license: 'Acronis Backup', fieldChanged: 'Quantity', previousValue: '10', newValue: '15' },
];
const emptyFilters: AuditFilters = { user: 'all', action: 'all', client: 'all', license: 'all', query: '' };

function DateFilter({ label, value, onChange }: { label: string; value?: Date; onChange: (date?: Date) => void }) {
  return <div className="space-y-2"><Label>{label}</Label><Popover><PopoverTrigger asChild><Button type="button" variant="outline" className={cn('w-full justify-start font-normal', !value && 'text-muted-foreground')}><CalendarIcon className="size-4" />{value ? format(value, 'MMM d, yyyy') : 'Select date'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={value} onSelect={onChange} /></PopoverContent></Popover></div>;
}

export default function AuditLogsPage() {
  const { data: customers = [], isLoading: customersLoading } = useCustomerList();
  const { data: licenses = [], isLoading: licensesLoading } = useLicenseList();
  const [filters, setFilters] = useState<AuditFilters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<AuditFilters>(emptyFilters);

  const userOptions = useMemo(() => Array.from(new Map(mockAuditRecords.map((record: AuditRecord) => [record.userEmail, record])).values()).sort((a: AuditRecord, b: AuditRecord) => a.changedBy.localeCompare(b.changedBy)), []);
  const customerOptions = useMemo(() => customers.filter((item: Customer) => Boolean(item.id && item.customerName)).sort((a: Customer, b: Customer) => a.customerName.localeCompare(b.customerName)), [customers]);
  const licenseOptions = useMemo(() => licenses.filter((item: License) => Boolean(item.id && item.license)).sort((a: License, b: License) => a.license.localeCompare(b.license)), [licenses]);
  const filteredRecords = useMemo(() => mockAuditRecords.filter((record: AuditRecord) => {
    const query = appliedFilters.query.trim().toLowerCase();
    return (!appliedFilters.startDate || record.changedAt >= appliedFilters.startDate)
      && (!appliedFilters.endDate || record.changedAt <= new Date(appliedFilters.endDate.getFullYear(), appliedFilters.endDate.getMonth(), appliedFilters.endDate.getDate(), 23, 59, 59, 999))
      && (appliedFilters.user === 'all' || record.userEmail === appliedFilters.user)
      && (appliedFilters.action === 'all' || record.action.toLowerCase() === appliedFilters.action)
      && (appliedFilters.client === 'all' || record.client === appliedFilters.client)
      && (appliedFilters.license === 'all' || record.license === appliedFilters.license)
      && (!query || `${record.fieldChanged} ${record.previousValue} ${record.newValue}`.toLowerCase().includes(query));
  }).sort((a: AuditRecord, b: AuditRecord) => b.changedAt.getTime() - a.changedAt.getTime()), [appliedFilters]);
  const clearFilters = () => { setFilters(emptyFilters); setAppliedFilters(emptyFilters); };

  return <div className="space-y-6">
    <div className="border-b pb-5"></div>
    <Card><CardHeader><CardTitle>Audit filters</CardTitle><CardDescription>Filter live Dataverse audit history after an audit source is enabled.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <DateFilter label="Start date" value={filters.startDate} onChange={(date?: Date) => setFilters((current: AuditFilters) => ({ ...current, startDate: date }))} />
        <DateFilter label="End date" value={filters.endDate} onChange={(date?: Date) => setFilters((current: AuditFilters) => ({ ...current, endDate: date }))} />
        <div className="space-y-2"><Label>User</Label><Select value={filters.user} onValueChange={(value: string) => setFilters((current: AuditFilters) => ({ ...current, user: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Users</SelectItem>{userOptions.filter((record: AuditRecord) => record.userEmail).map((record: AuditRecord) => <SelectItem key={record.userEmail} value={record.userEmail}>{record.changedBy}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label>Action</Label><Select value={filters.action} onValueChange={(value: string) => setFilters((current: AuditFilters) => ({ ...current, action: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Actions</SelectItem><SelectItem value="created">Created</SelectItem><SelectItem value="updated">Updated</SelectItem><SelectItem value="deleted">Deleted</SelectItem></SelectContent></Select></div>
        <div className="space-y-2"><Label>Client</Label><Select value={filters.client} onValueChange={(value: string) => setFilters((current: AuditFilters) => ({ ...current, client: value }))} disabled={customersLoading}><SelectTrigger><SelectValue placeholder="All Clients" /></SelectTrigger><SelectContent><SelectItem value="all">All Clients</SelectItem>{customerOptions.filter((item: Customer) => item.id).map((item: Customer) => <SelectItem key={item.id} value={item.id}>{item.customerName}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label>License</Label><Select value={filters.license} onValueChange={(value: string) => setFilters((current: AuditFilters) => ({ ...current, license: value }))} disabled={licensesLoading}><SelectTrigger><SelectValue placeholder="All Licenses" /></SelectTrigger><SelectContent><SelectItem value="all">All Licenses</SelectItem>{licenseOptions.filter((item: License) => item.id).map((item: License) => <SelectItem key={item.id} value={item.id}>{item.license}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2 md:col-span-2 xl:col-span-4"><Label htmlFor="audit-search">Search</Label><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="audit-search" className="pl-9" placeholder="Search by field name, old value, new value..." value={filters.query} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setFilters((current: AuditFilters) => ({ ...current, query: event.target.value }))} /></div></div>
      </div>
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={clearFilters}>Clear Filters</Button><Button type="button" onClick={() => setAppliedFilters(filters)}><Search className="size-4" />Search</Button></div>
    </CardContent></Card>
    <Card className="overflow-hidden"><CardHeader><CardTitle>License audit history</CardTitle><CardDescription>Newest audit records appear first.</CardDescription></CardHeader><CardContent className="p-0">
      <div className="overflow-x-auto"><Table className="min-w-[76rem]"><TableHeader className="bg-muted"><TableRow><TableHead>Date &amp; Time</TableHead><TableHead>Changed By</TableHead><TableHead>User Email</TableHead><TableHead>Action</TableHead><TableHead>Client</TableHead><TableHead>License</TableHead><TableHead>Field Changed</TableHead><TableHead>Previous Value</TableHead><TableHead>New Value</TableHead></TableRow></TableHeader><TableBody>{filteredRecords.map((record: AuditRecord) => <TableRow key={record.id}><TableCell className="whitespace-nowrap">{format(record.changedAt, 'dd MMM yyyy hh:mm a')}</TableCell><TableCell>{record.changedBy}</TableCell><TableCell><a className="email-value underline" href={`mailto:${record.userEmail}`}>{record.userEmail}</a></TableCell><TableCell><Badge variant={record.action === 'Deleted' ? 'destructive' : record.action === 'Created' ? 'default' : 'secondary'}>{record.action}</Badge></TableCell><TableCell>{record.client}</TableCell><TableCell>{record.license}</TableCell><TableCell>{record.fieldChanged}</TableCell><TableCell>{record.previousValue}</TableCell><TableCell>{record.newValue}</TableCell></TableRow>)}{filteredRecords.length === 0 && <TableRow><TableCell colSpan={9} className="h-40 text-center"><p className="font-medium">No audit records match the filters</p><p className="mt-1 text-sm text-muted-foreground">Clear or adjust the filters to view the mock records.</p></TableCell></TableRow>}</TableBody></Table></div>
      <div className="flex flex-col gap-3 border-t p-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-muted-foreground">Showing {filteredRecords.length === 0 ? 0 : 1} to {filteredRecords.length} of {filteredRecords.length} records</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled>Previous</Button><Button variant="outline" size="sm" disabled>Next</Button></div></div>
    </CardContent></Card>
  </div>;
}
