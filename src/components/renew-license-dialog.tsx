import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { initialize } from '@microsoft/power-apps/app';
import { format } from 'date-fns';
import { AlertCircle, CalendarIcon, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useLicenseRenewalList } from '@/generated/hooks/use-license-renewal';
import { LicenseRenewalService } from '@/generated/services/license-renewal-service';
import { LicenseService } from '@/generated/services/license-service';
import { type License, LicenseCurrencyKeyToLabel, type LicenseCurrencyKey } from '@/generated/models/license-model';
import { useUser } from '@/hooks/use-user';
import { getMissingLicenseFields, hasInvalidDateRange, requiredFieldsMessage } from '@/lib/license-completeness';

export type RenewalSnapshot = {
  customerId?: string; clientName?: string; productName?: string; licenseType?: string;
  originalStartDate?: string; previousExpiryDate?: string; renewalStartDate?: string; newExpiryDate?: string;
  invoiceNumber?: string; invoiceValue?: number; purchaseOrderNumber?: string; quantity?: number; location?: string;
  currencyKey?: LicenseCurrencyKey; netAmountInLakhs?: number; notes?: string; renewalRequired?: boolean;
  licenseKeyReference?: string; purchaseTeamOwner?: string; exchangeRate?: number;
  createdDate?: string; renewalReferenceId?: string; originalLicenseId?: string;
};

export const parseRenewalSnapshot = (value?: string): RenewalSnapshot | undefined => {
  if (!value?.startsWith('{')) return undefined;
  try { return JSON.parse(value) as RenewalSnapshot; } catch { return undefined; }
};

const dateKey = (value?: string) => value?.slice(0, 10) ?? '';
const numericValue = (form: FormData, name: string) => { const value = String(form.get(name) ?? '').trim(); return value ? Number(value) : undefined; };


export function RenewLicenseDialog({ license }: { license: License }) {
  const queryClient = useQueryClient();
  const { data: renewals = [] } = useLicenseRenewalList();

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const { data: user } = useUser();
  const [open, setOpen] = useState(false);
  const [startDate, setStartDate] = useState<Date | undefined>(license.expiryDate ? new Date(license.expiryDate) : undefined);
  const resetRenewalForm = () => {
    setStartDate(license.expiryDate ? new Date(license.expiryDate) : undefined);
    setExpiryDate(undefined);
    setCurrencyKey(license.currencyKey ?? 'INRIndianRupee');
    setRenewalRequired(license.renewalRequired ?? false);
  };
  const handleOpenChange = (nextOpen: boolean) => { setOpen(nextOpen); if (nextOpen) { resetRenewalForm(); setSaveError(undefined); } };
  const [expiryDate, setExpiryDate] = useState<Date>();
  const [currencyKey, setCurrencyKey] = useState<LicenseCurrencyKey>(license.currencyKey ?? 'INRIndianRupee');
  const [renewalRequired, setRenewalRequired] = useState(license.renewalRequired ?? false);

  const pickDate = (label: string, date: Date | undefined, setDate: (value: Date | undefined) => void) => <div className="space-y-2"><Label>{label}</Label><Popover><PopoverTrigger asChild><Button type="button" variant="outline" className="w-full justify-start font-normal"><CalendarIcon />{date ? format(date, 'PPP') : 'Pick a date'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={date} onSelect={setDate} initialFocus /></PopoverContent></Popover></div>;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError(undefined);
    const form = new FormData(event.currentTarget);
    const values = { customerName: String(form.get('customerName') ?? '').trim(), productName: String(form.get('productName') ?? '').trim(), licenseType: String(form.get('licenseType') ?? '').trim(), startDate, expiryDate, invoiceValue: numericValue(form, 'invoiceValue'), quantity: numericValue(form, 'quantity'), purchaseOrderNumber: String(form.get('purchaseOrderNumber') ?? '').trim(), location: String(form.get('location') ?? '').trim() };
    const missing = getMissingLicenseFields(values);
    if (missing.length) { toast.error(requiredFieldsMessage(missing)); return; }
    if (!startDate || !expiryDate) { toast.error('New Start Date and New Expiry Date are required.'); return; }
    if (hasInvalidDateRange(startDate, expiryDate)) { toast.error('New Expiry Date cannot be earlier than New Start Date.'); return; }
    const normalizedLicenseId = license.id.replace(/[{}]/g, '').toLowerCase();
    const renewalStartDate = dateKey(startDate.toISOString());
    const newExpiryDate = dateKey(expiryDate.toISOString());
    const createdDate = new Date().toISOString();
    const renewalReferenceId = `${normalizedLicenseId}:${renewalStartDate}:${newExpiryDate}`;
    const isDuplicate = (renewalList: typeof renewals) => renewalList.some((renewal) => renewal.license?.id.replace(/[{}]/g, '').toLowerCase() === normalizedLicenseId && dateKey(renewal.newExpiryDate) === newExpiryDate && parseRenewalSnapshot(renewal.renewalNotes)?.renewalStartDate === renewalStartDate);
    if (isDuplicate(renewals)) { toast.error('A renewal already exists for this license and renewal period.'); return; }
    const snapshot: RenewalSnapshot = { customerId: license.customer?.id, clientName: values.customerName, productName: values.productName, licenseType: values.licenseType, originalStartDate: license.startDate, previousExpiryDate: license.expiryDate, renewalStartDate, newExpiryDate, invoiceNumber: String(form.get('invoiceNumber') ?? '').trim(), invoiceValue: values.invoiceValue, purchaseOrderNumber: values.purchaseOrderNumber, quantity: values.quantity, location: values.location, currencyKey, netAmountInLakhs: numericValue(form, 'netAmountInLakhs'), notes: String(form.get('notes') ?? '').trim(), renewalRequired, licenseKeyReference: String(form.get('licenseKeyReference') ?? '').trim(), purchaseTeamOwner: String(form.get('purchaseTeamOwner') ?? '').trim(), exchangeRate: numericValue(form, 'exchangeRate'), createdDate, renewalReferenceId, originalLicenseId: license.id };
    setSaving(true);
    let createdRenewalId: string | undefined;
      await initialize();
    try {
      await initialize();
      const latestRenewals = await LicenseRenewalService.getAll();
      if (isDuplicate(latestRenewals)) { toast.error('A renewal already exists for this license and renewal period.'); return; }
        await initialize();
      const createdRenewal = await LicenseRenewalService.create({ licenseRenewal: `${license.license} · ${renewalStartDate}–${newExpiryDate}`, license: { id: license.id, license: license.license }, previousExpiryDate: dateKey(license.expiryDate), newExpiryDate, renewalDate: dateKey(createdDate), renewalNotes: JSON.stringify(snapshot), renewalOutcomeKey: 'Renewed', renewedBy: user?.fullName ?? user?.userPrincipalName ?? license.purchaseTeamOwner ?? 'Purchase Team' });
        await initialize();
      createdRenewalId = createdRenewal.id;
      try {
        await LicenseService.update(license.id, { customer: license.customer, product: license.product, licenseType: values.licenseType, startDate: startDate.toISOString(), expiryDate: expiryDate.toISOString(), invoiceNumber: snapshot.invoiceNumber, invoiceValue: values.invoiceValue, purchaseOrderNumber: values.purchaseOrderNumber, quantity: values.quantity, location: values.location, currencyKey, netAmountInLakhs: snapshot.netAmountInLakhs, notes: snapshot.notes, renewalRequired, licenseKeyReference: snapshot.licenseKeyReference, purchaseTeamOwner: snapshot.purchaseTeamOwner, exchangeRate: snapshot.exchangeRate });
      } catch (updateError: unknown) {
        await LicenseRenewalService.delete(createdRenewal.id);
        createdRenewalId = undefined;
        throw updateError;
      }
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['license-list'] }), queryClient.invalidateQueries({ queryKey: ['licenseRenewal-list'] })]);
      toast.success('License renewed and renewal history saved.');
      setOpen(false);
    } catch (error: unknown) {
      const message = createdRenewalId ? 'The license update failed and the incomplete history record could not be removed. Contact an administrator before retrying.' : error instanceof Error ? error.message : 'License renewal could not be saved. Your entries are retained; review them and retry.';
      setSaveError(message);
      toast.error(message);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['license-list'] }), queryClient.invalidateQueries({ queryKey: ['licenseRenewal-list'] })]);
    } finally {
      setSaving(false);
    }
  };

  const busy = saving;
  return <Dialog open={open} onOpenChange={handleOpenChange}><DialogTrigger asChild><Button variant="outline" size="sm"><RefreshCw />Renew</Button></DialogTrigger><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Renew License</DialogTitle><DialogDescription>Review the existing details and enter the new renewal period.</DialogDescription></DialogHeader>{saveError && <Alert variant="destructive"><AlertCircle /><AlertTitle>Renewal was not saved</AlertTitle><AlertDescription>{saveError} No changes were applied. Use Confirm Renewal to retry safely.</AlertDescription></Alert>}<form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
    <div className="space-y-2 sm:col-span-2"><Label>License Name</Label><Input value={license.license} readOnly /></div><div className="space-y-2"><Label>Client Name</Label><Input name="customerName" defaultValue={license.customer?.customerName ?? ''} /></div><div className="space-y-2"><Label>Product</Label><Input name="productName" defaultValue={license.product?.productName ?? ''} /></div><div className="space-y-2"><Label>License Type</Label><Input name="licenseType" defaultValue={license.licenseType ?? ''} /></div><div className="space-y-2"><Label>Purchase Order Number</Label><Input name="purchaseOrderNumber" defaultValue={license.purchaseOrderNumber ?? ''} /></div>
    <div className="space-y-2"><Label>Original Start Date</Label><Input value={license.startDate ? format(new Date(license.startDate), 'PPP') : '—'} readOnly /></div><div className="space-y-2"><Label>Previous Expiry Date</Label><Input value={license.expiryDate ? format(new Date(license.expiryDate), 'PPP') : '—'} readOnly /></div>{pickDate('New Start Date *', startDate, setStartDate)}{pickDate('New Expiry Date *', expiryDate, setExpiryDate)}
    <div className="space-y-2"><Label>Invoice Number</Label><Input name="invoiceNumber" defaultValue={license.invoiceNumber ?? ''} /></div><div className="space-y-2"><Label>Invoice Value</Label><Input name="invoiceValue" type="number" min="0" step="0.01" defaultValue={license.invoiceValue} /></div><div className="space-y-2"><Label>Currency</Label><Select value={currencyKey} onValueChange={(value: LicenseCurrencyKey) => setCurrencyKey(value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(LicenseCurrencyKeyToLabel).filter(([key]: [string, string]) => key).map(([key, label]: [string, string]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Exchange Rate</Label><Input name="exchangeRate" type="number" min="0" step="0.0001" defaultValue={license.exchangeRate} /></div>
    <div className="space-y-2"><Label>Net Amount in Lakhs</Label><Input name="netAmountInLakhs" type="number" min="0" step="0.01" defaultValue={license.netAmountInLakhs} /></div><div className="space-y-2"><Label>Quantity</Label><Input name="quantity" type="number" min="0" step="1" defaultValue={license.quantity} /></div><div className="space-y-2"><Label>License Key Reference</Label><Input name="licenseKeyReference" defaultValue={license.licenseKeyReference ?? ''} /></div><div className="space-y-2"><Label>Purchase Team Owner</Label><Input name="purchaseTeamOwner" defaultValue={license.purchaseTeamOwner ?? ''} /></div><div className="space-y-2 sm:col-span-2"><Label>Location</Label><Input name="location" defaultValue={license.location ?? ''} /></div><div className="space-y-2 sm:col-span-2"><Label>Notes</Label><Textarea name="notes" defaultValue={license.notes ?? ''} /></div><div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2"><Label>Renewal Required</Label><Switch checked={renewalRequired} onCheckedChange={setRenewalRequired} /></div><div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Confirm Renewal'}</Button></div>
  </form></DialogContent></Dialog>;
}
