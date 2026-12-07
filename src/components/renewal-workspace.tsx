import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { format } from 'date-fns';
import { CalendarIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useLicenseList } from '@/generated/hooks/use-license';
import { useCreateLicenseRenewal, useDeleteLicenseRenewal, useLicenseRenewalList, useUpdateLicenseRenewal } from '@/generated/hooks/use-license-renewal';
import type { License } from '@/generated/models/license-model';
import { LicenseRenewalRenewalOutcomeKeyToLabel, type LicenseRenewal, type LicenseRenewalRenewalOutcomeKey } from '@/generated/models/license-renewal-model';

const formatDate = (value?: string) => value ? format(new Date(value), 'MMM d, yyyy') : '—';

export default function RenewalWorkspace() {
  const { data: renewals = [], isLoading, isError } = useLicenseRenewalList();
  const { data: licenses = [] } = useLicenseList();
  const createRenewal = useCreateLicenseRenewal();
  const updateRenewal = useUpdateLicenseRenewal();
  const deleteRenewal = useDeleteLicenseRenewal();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LicenseRenewal>();
  const [deleting, setDeleting] = useState<LicenseRenewal>();
  const [licenseId, setLicenseId] = useState('');
  const [previousExpiryDate, setPreviousExpiryDate] = useState<Date>();
  const [newExpiryDate, setNewExpiryDate] = useState<Date>();
  const [renewalDate, setRenewalDate] = useState<Date>();
  const [renewedBy, setRenewedBy] = useState('');
  const [outcome, setOutcome] = useState<LicenseRenewalRenewalOutcomeKey>('Renewed');
  const [notes, setNotes] = useState('');

  const sortedRenewals = useMemo(() => [...renewals].sort((a: LicenseRenewal, b: LicenseRenewal) => {
    const aDate = a.renewalDate ? new Date(a.renewalDate).getTime() : 0;
    const bDate = b.renewalDate ? new Date(b.renewalDate).getTime() : 0;
    return bDate - aDate;
  }), [renewals]);

  const resetForm = () => {
    setEditing(undefined);
    setLicenseId('');
    setPreviousExpiryDate(undefined);
    setNewExpiryDate(undefined);
    setRenewalDate(undefined);
    setRenewedBy('');
    setOutcome('Renewed');
    setNotes('');
  };

  useEffect(() => {
    if (!editing) return;
    setLicenseId(editing.license?.id ?? '');
    setPreviousExpiryDate(editing.previousExpiryDate ? new Date(editing.previousExpiryDate) : undefined);
    setNewExpiryDate(editing.newExpiryDate ? new Date(editing.newExpiryDate) : undefined);
    setRenewalDate(editing.renewalDate ? new Date(editing.renewalDate) : undefined);
    setRenewedBy(editing.renewedBy ?? '');
    setOutcome(editing.renewalOutcomeKey ?? 'Renewed');
    setNotes(editing.renewalNotes ?? '');
  }, [editing]);

  const handleLicenseChange = (value: string) => {
    setLicenseId(value);
    const license = licenses.find((item: License) => item.id === value);
    if (!editing) setPreviousExpiryDate(license?.expiryDate ? new Date(license.expiryDate) : undefined);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) resetForm();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const license = licenses.find((item: License) => item.id === licenseId);
    if (!license || !renewalDate) {
      toast.error('License and renewal date are required.');
      return;
    }
    const values = {
      licenseRenewal: editing?.licenseRenewal ?? `${license.license} · ${format(renewalDate, 'yyyy-MM-dd')}`,
      license: { id: license.id, license: license.license },
      previousExpiryDate: previousExpiryDate?.toISOString(),
      newExpiryDate: newExpiryDate?.toISOString(),
      renewalDate: renewalDate.toISOString(),
      renewedBy: renewedBy || undefined,
      renewalOutcomeKey: outcome,
      renewalNotes: notes || undefined,
    };
    const callbacks = {
      onSuccess: () => {
        toast.success(editing ? 'Renewal updated' : 'Renewal added');
        handleOpenChange(false);
      },
      onError: () => toast.error('Renewal could not be saved'),
    };
    if (editing) updateRenewal.mutate({ id: editing.id, changedFields: values }, callbacks);
    else createRenewal.mutate(values, callbacks);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await deleteRenewal.mutateAsync(deleting.id);
      toast.success('Renewal deleted.');
      setDeleting(undefined);
    } catch {
      toast.error('Unable to delete this record. Please try again.');
    }
  };

  const datePicker = (label: string, date: Date | undefined, setDate: (value: Date | undefined) => void, required = false) => (
    <div className="space-y-2">
      <Label>{label}{required ? ' *' : ''}</Label>
      <Popover>
        <PopoverTrigger asChild><Button type="button" variant="outline" className="w-full justify-start font-normal"><CalendarIcon className="size-4" />{date ? format(date, 'PPP') : 'Pick a date'}</Button></PopoverTrigger>
        <PopoverContent className="w-auto p-0"><Calendar mode="single" selected={date} onSelect={setDate} initialFocus /></PopoverContent>
      </Popover>
    </div>
  );

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div></div>
      <Button onClick={() => { resetForm(); setOpen(true); }}><Plus />Add Renewal</Button>
    </div>
    {isError && <div className="rounded-md bg-destructive p-4 text-destructive-foreground">Renewals could not be loaded from Dataverse.</div>}
    <Card><CardContent className="p-0">
      <div className="desktop-table"><Table><TableHeader><TableRow><TableHead>License</TableHead><TableHead>Previous Expiry Date</TableHead><TableHead>New Expiry Date</TableHead><TableHead>Renewal Date</TableHead><TableHead>Renewed By</TableHead><TableHead>Renewal Outcome</TableHead><TableHead>Renewal Notes</TableHead><TableHead className="w-28 text-right">Actions</TableHead></TableRow></TableHeader>
        <TableBody>{sortedRenewals.map((renewal: LicenseRenewal) => <TableRow key={renewal.id}><TableCell className="font-medium">{renewal.license?.license ?? '—'}</TableCell><TableCell className="whitespace-nowrap">{formatDate(renewal.previousExpiryDate)}</TableCell><TableCell className="whitespace-nowrap font-medium">{formatDate(renewal.newExpiryDate)}</TableCell><TableCell className="whitespace-nowrap">{formatDate(renewal.renewalDate)}</TableCell><TableCell>{renewal.renewedBy ?? '—'}</TableCell><TableCell>{renewal.renewalOutcomeKey ? <Badge variant="outline">{LicenseRenewalRenewalOutcomeKeyToLabel[renewal.renewalOutcomeKey]}</Badge> : '—'}</TableCell><TableCell className="min-w-64 max-w-80">{renewal.renewalNotes ?? '—'}</TableCell><TableCell className="text-right"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon-sm" aria-label={`Edit ${renewal.license?.license ?? 'renewal'}`} onClick={() => { setEditing(renewal); setOpen(true); }}><Pencil /></Button><Button variant="ghost" size="icon-sm" aria-label={`Delete ${renewal.license?.license ?? 'renewal'}`} onClick={() => setDeleting(renewal)}><Trash2 /></Button></div></TableCell></TableRow>)}</TableBody>
      </Table></div>
      <div className="mobile-record-list">{sortedRenewals.map((renewal: LicenseRenewal) => <article key={renewal.id} className="mobile-record-card"><div className="mb-3 flex items-start justify-between gap-3"><p className="font-semibold break-words">{renewal.license?.license ?? '—'}</p>{renewal.renewalOutcomeKey && <Badge variant="outline">{LicenseRenewalRenewalOutcomeKeyToLabel[renewal.renewalOutcomeKey]}</Badge>}</div><div className="mobile-record-grid"><div><span className="mobile-record-label">Previous Expiry</span><span className="mobile-record-value whitespace-nowrap">{formatDate(renewal.previousExpiryDate)}</span></div><div><span className="mobile-record-label">New Expiry</span><span className="mobile-record-value whitespace-nowrap">{formatDate(renewal.newExpiryDate)}</span></div><div><span className="mobile-record-label">Renewal Date</span><span className="mobile-record-value whitespace-nowrap">{formatDate(renewal.renewalDate)}</span></div><div><span className="mobile-record-label">Renewed By</span><span className="mobile-record-value">{renewal.renewedBy ?? '—'}</span></div><div><span className="mobile-record-label">Notes</span><span className="mobile-record-value">{renewal.renewalNotes ?? '—'}</span></div><div className="flex gap-2 pt-1"><Button variant="outline" size="sm" onClick={() => { setEditing(renewal); setOpen(true); }}><Pencil />Edit</Button><Button variant="destructive" size="icon-sm" aria-label={`Delete ${renewal.license?.license ?? 'renewal'}`} onClick={() => setDeleting(renewal)}><Trash2 /></Button></div></div></article>)}</div>
    <AlertDialog open={Boolean(deleting)} onOpenChange={(nextOpen: boolean) => { if (!nextOpen) setDeleting(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this record?</AlertDialogTitle><AlertDialogDescription>This action cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={deleteRenewal.isPending}>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void handleDelete()} disabled={deleteRenewal.isPending}>{deleteRenewal.isPending ? 'Deleting…' : 'Delete'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      {!isLoading && sortedRenewals.length === 0 && <div className="p-10 text-center"><p className="font-medium">No renewals found</p><p className="mt-1 text-sm text-muted-foreground">Add the first renewal record.</p></div>}
    </CardContent></Card>
    <Dialog open={open} onOpenChange={handleOpenChange}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing ? 'Edit Renewal' : 'Add Renewal'}</DialogTitle><DialogDescription>{editing ? 'Update the renewal record in Dataverse.' : 'Create a renewal using an existing license.'}</DialogDescription></DialogHeader>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
        <div className="space-y-2 sm:col-span-2"><Label>License *</Label><Select value={licenseId || undefined} onValueChange={handleLicenseChange}><SelectTrigger><SelectValue placeholder="Select a license" /></SelectTrigger><SelectContent>{licenses.filter((license: License) => license.id).map((license: License) => <SelectItem key={license.id} value={license.id}>{license.license}</SelectItem>)}</SelectContent></Select></div>
        {datePicker('Previous Expiry Date', previousExpiryDate, setPreviousExpiryDate)}
        {datePicker('New Expiry Date', newExpiryDate, setNewExpiryDate)}
        {datePicker('Renewal Date', renewalDate, setRenewalDate, true)}
        <div className="space-y-2"><Label htmlFor="renewed-by">Renewed By</Label><Input id="renewed-by" value={renewedBy} onChange={(event: ChangeEvent<HTMLInputElement>) => setRenewedBy(event.target.value)} /></div>
        <div className="space-y-2"><Label>Renewal Outcome</Label><Select value={outcome} onValueChange={(value: LicenseRenewalRenewalOutcomeKey) => setOutcome(value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(LicenseRenewalRenewalOutcomeKeyToLabel).filter(([key]: [string, string]) => key).map(([key, label]: [string, string]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2 sm:col-span-2"><Label htmlFor="renewal-notes">Renewal Notes</Label><Textarea id="renewal-notes" value={notes} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setNotes(event.target.value)} /></div>
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>Cancel</Button><Button type="submit" disabled={createRenewal.isPending || updateRenewal.isPending}>{createRenewal.isPending || updateRenewal.isPending ? 'Saving…' : editing ? 'Save Changes' : 'Add Renewal'}</Button></div>
      </form>
    </DialogContent></Dialog>
  </div>;
}
