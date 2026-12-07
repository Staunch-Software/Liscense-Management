import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { RenewalHistory } from '@/components/renewal-history';
import { useCreateCustomer, useCustomerList, useDeleteCustomer, useUpdateCustomer } from '@/generated/hooks/use-customer';
import { useLicenseList } from '@/generated/hooks/use-license';
import type { Customer } from '@/generated/models/customer-model';
import type { License } from '@/generated/models/license-model';

type CustomerForm = { customerName: string; company: string; customerEmail: string; contactNumber: string; notes: string };
const emptyForm: CustomerForm = { customerName: '', company: '', customerEmail: '', contactNumber: '', notes: '' };

export default function CustomersPage() {
  const { data: customers = [], isLoading, isError } = useCustomerList();
  const { data: licenses = [] } = useLicenseList();
  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer();
  const deleteCustomer = useDeleteCustomer();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Customer | null>(null);
  const [historyCustomerId, setHistoryCustomerId] = useState<string>();
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const filtered = useMemo(() => customers.filter((customer: Customer) => `${customer.customerName} ${customer.company ?? ''} ${customer.customerEmail ?? ''} ${customer.contactNumber ?? ''} ${customer.notes ?? ''}`.toLowerCase().includes(query.toLowerCase())), [customers, query]);
  const busy = createCustomer.isPending || updateCustomer.isPending || deleteCustomer.isPending;
  const selectedCount = selectedIds.size;
  const allVisibleSelected = filtered.length > 0 && filtered.every((customer: Customer) => selectedIds.has(customer.id));
  const openCreate = () => { setEditing(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (customer: Customer) => { setEditing(customer); setForm({ customerName: customer.customerName, company: customer.company ?? '', customerEmail: customer.customerEmail ?? '', contactNumber: customer.contactNumber ?? '', notes: customer.notes ?? '' }); setOpen(true); };
  const setField = (field: keyof CustomerForm, value: string) => setForm((current: CustomerForm) => ({ ...current, [field]: value }));
  const toggleCustomer = (id: string, checked: boolean) => setSelectedIds((current: Set<string>) => { const next = new Set(current); if (checked) next.add(id); else next.delete(id); return next; });
  const toggleVisible = (checked: boolean) => setSelectedIds((current: Set<string>) => { const next = new Set(current); filtered.forEach((customer: Customer) => { if (checked) next.add(customer.id); else next.delete(customer.id); }); return next; });
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!form.customerName.trim()) { toast.error('Customer Name is required.'); return; } try { const payload = { customerName: form.customerName.trim(), company: form.company.trim() || undefined, customerEmail: form.customerEmail.trim() || undefined, contactNumber: form.contactNumber.trim() || undefined, notes: form.notes.trim() || undefined }; if (editing) await updateCustomer.mutateAsync({ id: editing.id, changedFields: payload }); else await createCustomer.mutateAsync(payload); toast.success(editing ? 'Customer updated.' : 'Customer added.'); setOpen(false); } catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'Customer could not be saved.'); } };
  const confirmDelete = async () => {
    const selectedCustomers = customers.filter((customer: Customer) => selectedIds.has(customer.id));
    const linkedIds = new Set(licenses.filter((license: License) => license.customer?.id).map((license: License) => license.customer?.id as string));
    const deletable = selectedCustomers.filter((customer: Customer) => !linkedIds.has(customer.id));
    const blocked = selectedCustomers.filter((customer: Customer) => linkedIds.has(customer.id));
    let deleted = 0;
    const failures: string[] = [];
    for (const customer of deletable) {
      try { await deleteCustomer.mutateAsync(customer.id); deleted += 1; }
      catch (error: unknown) { failures.push(`${customer.customerName}: ${error instanceof Error ? error.message : 'Deletion failed.'}`); }
    }
    setSelectedIds((current: Set<string>) => { const next = new Set(current); deletable.forEach((customer: Customer) => { if (!failures.some((failure: string) => failure.startsWith(`${customer.customerName}:`))) next.delete(customer.id); }); return next; });
    setDeleteOpen(false);
    if (deleted > 0) toast.success(`${deleted} ${deleted === 1 ? 'Customer' : 'Customers'} deleted.`);
    if (blocked.length > 0) toast.error('This Customer is linked to existing Licenses and cannot be deleted.', { description: blocked.map((customer: Customer) => customer.customerName).join(', ') });
    if (failures.length > 0) toast.error('Some Customers could not be deleted.', { description: failures.join(' | ') });
  };

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between"><div className="min-w-0"></div><div className="flex w-full flex-wrap gap-2 sm:w-auto"><Button className="max-sm:flex-1" variant="destructive" disabled={selectedCount === 0 || busy} onClick={() => setDeleteOpen(true)}><Trash2 />{selectedCount === 1 ? 'Delete 1 Customer' : `Delete ${selectedCount} Customers`}</Button><Button className="max-sm:flex-1" onClick={openCreate}><Plus />Add Customer</Button></div></div>
    <div className="relative w-full max-w-md"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search customers" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} /></div>
    <Dialog open={Boolean(historyCustomerId)} onOpenChange={(nextOpen: boolean) => { if (!nextOpen) setHistoryCustomerId(undefined); }}><DialogContent className="max-h-[90vh] max-w-[95vw] overflow-auto"><DialogHeader><DialogTitle>Customer Renewal History</DialogTitle><DialogDescription>All renewal records linked through this customer's licenses.</DialogDescription></DialogHeader>{historyCustomerId && <RenewalHistory customerId={historyCustomerId} />}</DialogContent></Dialog>
    {isError && <div className="rounded-md bg-destructive p-4 text-destructive-foreground">Customers could not be loaded from Dataverse.</div>}
    <Card className="min-w-0 overflow-hidden"><CardContent className="p-0">
      <div className="desktop-table"><Table><TableHeader><TableRow><TableHead className="w-12"><Checkbox checked={allVisibleSelected} onCheckedChange={(checked: boolean | 'indeterminate') => toggleVisible(checked === true)} aria-label="Select all visible customers" /></TableHead><TableHead>Customer Name</TableHead><TableHead>Company</TableHead><TableHead>Customer Email</TableHead><TableHead>Contact Number</TableHead><TableHead>Notes</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((customer: Customer) => <TableRow key={customer.id} data-state={selectedIds.has(customer.id) ? 'selected' : undefined}><TableCell><Checkbox checked={selectedIds.has(customer.id)} onCheckedChange={(checked: boolean | 'indeterminate') => toggleCustomer(customer.id, checked === true)} aria-label={`Select ${customer.customerName}`} /></TableCell><TableCell className="min-w-40 font-medium">{customer.customerName}</TableCell><TableCell className="min-w-36">{customer.company ?? '—'}</TableCell><TableCell className="email-value min-w-56">{customer.customerEmail ?? '—'}</TableCell><TableCell className="min-w-36 whitespace-nowrap">{customer.contactNumber ?? '—'}</TableCell><TableCell className="min-w-48 max-w-xs">{customer.notes ?? '—'}</TableCell><TableCell className="min-w-64 text-right"><div className="flex max-w-full flex-wrap justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setHistoryCustomerId(customer.id)}>Renewals</Button><Button variant="ghost" size="sm" onClick={() => openEdit(customer)}><Pencil />Edit</Button><Button variant="ghost" size="icon-sm" aria-label={`Delete ${customer.customerName}`} onClick={() => { setSelectedIds(new Set([customer.id])); setDeleteOpen(true); }}><Trash2 /></Button></div></TableCell></TableRow>)}</TableBody></Table></div>
      <div className="mobile-record-list">{filtered.map((customer: Customer) => <article key={customer.id} className="mobile-record-card"><div className="mb-3 flex items-start gap-3"><Checkbox checked={selectedIds.has(customer.id)} onCheckedChange={(checked: boolean | 'indeterminate') => toggleCustomer(customer.id, checked === true)} aria-label={`Select ${customer.customerName}`} /><div className="min-w-0 flex-1"><p className="font-semibold break-words">{customer.customerName}</p><p className="text-sm text-muted-foreground break-words">{customer.company ?? '—'}</p></div></div><div className="mobile-record-grid"><div className="mobile-record-field"><span className="mobile-record-label">Email</span><span className="mobile-record-value">{customer.customerEmail ?? '—'}</span></div><div className="mobile-record-field"><span className="mobile-record-label">Contact</span><span className="mobile-record-value">{customer.contactNumber ?? '—'}</span></div><div className="mobile-record-field"><span className="mobile-record-label">Notes</span><span className="mobile-record-value">{customer.notes ?? '—'}</span></div><div className="flex flex-wrap gap-2 pt-1"><Button variant="outline" size="sm" onClick={() => setHistoryCustomerId(customer.id)}>Renewals</Button><Button variant="outline" size="sm" onClick={() => openEdit(customer)}><Pencil />Edit</Button><Button variant="destructive" size="icon-sm" aria-label={`Delete ${customer.customerName}`} onClick={() => { setSelectedIds(new Set([customer.id])); setDeleteOpen(true); }}><Trash2 /></Button></div></div></article>)}</div>
      {!isLoading && filtered.length === 0 && <div className="p-10 text-center"><p className="font-medium">No matching customers</p><p className="mt-1 text-sm text-muted-foreground">Add a customer or adjust your search.</p></div>}
    </CardContent></Card>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{editing ? 'Edit Customer' : 'Add Customer'}</DialogTitle><DialogDescription>Save customer information directly to Dataverse.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={submit}><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2 sm:col-span-2"><Label htmlFor="customer-name">Customer Name</Label><Input id="customer-name" value={form.customerName} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('customerName', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="company">Company</Label><Input id="company" value={form.company} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('company', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="customer-email">Customer Email</Label><Input id="customer-email" type="email" value={form.customerEmail} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('customerEmail', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="contact-number">Contact Number</Label><Input id="contact-number" value={form.contactNumber} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('contactNumber', event.target.value)} /></div><div className="space-y-2 sm:col-span-2"><Label htmlFor="customer-notes">Notes</Label><Textarea id="customer-notes" value={form.notes} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setField('notes', event.target.value)} /></div></div><DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save Customer'}</Button></DialogFooter></form></DialogContent></Dialog>
    <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{selectedCount === 1 ? 'Delete this record?' : `Delete ${selectedCount} selected customers?`}</AlertDialogTitle><AlertDialogDescription>This action cannot be undone. Customers associated with existing licenses or renewals cannot be deleted.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
