import { useMemo, useState, type ChangeEvent } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { pageData, type RecordRow } from '@/lib/license-data';

const badgeVariant = (status: RecordRow['status']) => status === 'Failed' || status === 'Expired' ? 'destructive' : status === 'Due soon' || status === 'Pending' ? 'secondary' : 'outline';

export default function RecordsPage({ kind }: { kind: keyof typeof pageData }) {
  const data = pageData[kind];
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const rows = useMemo(() => data.rows.filter((row: RecordRow) => {
    const matchesQuery = `${row.id} ${row.primary} ${row.secondary} ${row.tertiary}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (status === 'all' || row.status === status);
  }), [data.rows, query, status]);

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 border-b pb-5 md:flex-row md:items-end md:justify-between">
      <div></div>
      <Button onClick={() => toast.info('Record actions activate when the existing Dataverse table is connected.')}>Open in Dataverse</Button>
    </div>
    <div className="flex flex-col gap-3 sm:flex-row">
      <div className="relative max-w-md flex-1"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder={`Search ${data.title.toLowerCase()}`} value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} /></div>
      <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-full sm:w-48"><SlidersHorizontal className="size-4" /><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{['Active','Due soon','Pending','Sent','Failed','Expired'].filter((value: string) => value).map((value: string) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
    </div>
    <Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead className="w-28">ID</TableHead><TableHead>{data.columns[0]}</TableHead><TableHead>{data.columns[1]}</TableHead><TableHead>{data.columns[2]}</TableHead><TableHead className="text-right">Status</TableHead></TableRow></TableHeader><TableBody>{rows.map((row: RecordRow) => <TableRow key={row.id} className="cursor-pointer" onClick={() => toast.info(`${row.id} details require the connected Dataverse record.`)}><TableCell className="font-medium">{row.id}</TableCell><TableCell>{row.primary}</TableCell><TableCell>{row.secondary}</TableCell><TableCell>{row.tertiary}</TableCell><TableCell className="text-right"><Badge variant={badgeVariant(row.status)}>{row.status}</Badge></TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
    {rows.length === 0 && <div className="rounded-lg border bg-card p-10 text-center text-card-foreground"><p className="font-medium">No matching records</p><p className="mt-1 text-sm">Adjust the search or status filter.</p></div>}
    <p className="text-xs text-muted-foreground">Preview records illustrate the intended binding. Production data must come only from the specified existing Dataverse table.</p>
  </div>;
}
