import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type MouseEvent } from 'react';
import { initialize } from '@microsoft/power-apps/app';
import { useQueryClient } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { BellRing, CalendarIcon, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCreateCustomer, useCustomerList } from '@/generated/hooks/use-customer';
import { useCreateLicense, useLicenseList, useUpdateLicense } from '@/generated/hooks/use-license';
import { useProductList } from '@/generated/hooks/use-product';
import { type License, LicenseCurrencyKeyToLabel, type LicenseCurrencyKey } from '@/generated/models/license-model';
import { LicenseService } from '@/generated/services/license-service';
import { CustomerService } from '@/generated/services/customer-service';
import { LicenseRenewalService } from '@/generated/services/license-renewal-service';
import { NotificationHistoryService } from '@/generated/services/notification-history-service';
import { LicenseImportDialog } from '@/components/license-import-dialog';
import { RenewLicenseDialog } from '@/components/renew-license-dialog';
import { getExpiryStatus, isExpiringSoon, type ExpiryStatus } from '@/lib/expiry-status';
import { isActiveLicense, isExpiredLicense, isExpiringSoonLicense } from '@/lib/license-classification';
import { getLicenseMissingFields, hasInvalidDateRange, isLicenseIncomplete } from '@/lib/license-completeness';
import { useAppSettings } from '@/lib/app-settings';

const formatDate = (value?: string) => value ? format(new Date(value), 'MMM d, yyyy') : '—';
const currencyCode = (key?: LicenseCurrencyKey) => key?.startsWith('USD') ? 'USD' : key?.startsWith('SGD') ? 'SGD' : 'INR';

const statusVariant = (status: ExpiryStatus) => status === 'Expired' ? 'destructive' : isExpiringSoon(status) ? 'secondary' : 'outline';
const numberValue = (form: FormData, name: string) => { const raw = String(form.get(name) ?? '').trim(); return raw === '' ? undefined : Number(raw); };
const normalizeDuplicateText = (value: string | null | undefined) => String(value ?? '').trim().toLocaleLowerCase();
const normalizeDuplicateDate = (value: string | Date | null | undefined) => {
  if (!value) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : format(value, 'yyyy-MM-dd');
  const rawValue = value.trim();
  const dateOnlyMatch = rawValue.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnlyMatch?.[1]) return dateOnlyMatch[1];
  const parsedDate = new Date(rawValue);
  return Number.isNaN(parsedDate.getTime()) ? '' : format(parsedDate, 'yyyy-MM-dd');
};
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const MOCK_LICENSE_STORAGE_KEY = 'license-management.dismissed-mock-license-ids';
const isDataverseId = (value: string) => UUID_PATTERN.test(value);
const readDismissedMockLicenseIds = () => {
  try {
    const value = window.localStorage.getItem(MOCK_LICENSE_STORAGE_KEY);
    const parsed: unknown = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed.filter((id: unknown): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};
const getDataverseId = (value: string | null | undefined, recordType: string) => {
  const id = String(value ?? '').match(UUID_PATTERN)?.[0];
  if (!id) throw new Error(`Dataverse did not return a valid ${recordType} primary key.`);
  return id;
};
const isNotFoundError = (error: unknown) => {
  const details = error instanceof Error ? `${error.name} ${error.message} ${error.stack ?? ''}` : String(error);
  return /(?:http\s*)?404|does not exist|not found/i.test(details);
};

type CreateLicenseDraft = {
  serialNumber: number;
  accountHolder: string;
  clientName: string;
  licenseType: string;
  productDescription: string;
  location: string;
  netAmountWithoutGst?: number;
  netAmountInLakhs?: number;
  quantity: number;
  notes?: string;
  currencyKey: LicenseCurrencyKey;
  startDate: Date;
  expiryDate: Date;
};

export default function LicenseWorkspace() {
  const { settings } = useAppSettings();
  const queryClient = useQueryClient();
  const [dismissedMockLicenseIds, setDismissedMockLicenseIds] = useState<string[]>(readDismissedMockLicenseIds);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [pendingDuplicateLicense, setPendingDuplicateLicense] = useState<CreateLicenseDraft>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: licenses = [], isLoading, isError } = useLicenseList();
  const { data: customers = [] } = useCustomerList();
  const { data: products = [] } = useProductList();

  const createLicense = useCreateLicense();
  const updateLicense = useUpdateLicense();
  const createCustomer = useCreateCustomer();

  const [query, setQuery] = useState('');
  const [selectedDeleteIds, setSelectedDeleteIds] = useState<string[]>([]);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [startDate, setStartDate] = useState<Date>();
  const [expiryDate, setExpiryDate] = useState<Date>();

  const [editStartDate, setEditStartDate] = useState<Date>();
  const [editExpiryDate, setEditExpiryDate] = useState<Date>();
  const [currencyKey, setCurrencyKey] = useState<LicenseCurrencyKey>();
  const [editCurrencyKey, setEditCurrencyKey] = useState<LicenseCurrencyKey>();
  const [renewalRequired, setRenewalRequired] = useState(false);
  const [editRenewalRequired, setEditRenewalRequired] = useState(false);
  const [isCreatingTest, setIsCreatingTest] = useState(false);
  const requestedFilter = searchParams.get('filter');
  const requestedLicenseId = searchParams.get('license');
  const completenessFilter = requestedFilter === 'missing' ? 'missing' : 'all';
  const statusFilter = requestedFilter === 'all' ? 'all' : requestedFilter && ['active', 'expiring', 'expired'].includes(requestedFilter) ? requestedFilter : settings.defaultLicenseFilter;

  const visibleLicenses = useMemo(() => licenses.filter((license: License) => !dismissedMockLicenseIds.includes(license.id)), [licenses, dismissedMockLicenseIds]);
  const filtered = useMemo(() => visibleLicenses
    .filter((license: License) => completenessFilter === 'all' || isLicenseIncomplete(license))
    .filter((license: License) => {
      if (statusFilter === 'active') return isActiveLicense(license);
      if (statusFilter === 'expiring') return isExpiringSoonLicense(license);
      if (statusFilter === 'expired') return isExpiredLicense(license);
      return true;
    })
    .filter((license: License) => `${license.license} ${license.customer?.customerName ?? ''} ${license.product?.productName ?? ''} ${license.licenseType ?? ''} ${license.purchaseOrderNumber ?? ''} ${license.location ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a: License, b: License) => {
      const aExpiry = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.POSITIVE_INFINITY;
      const bExpiry = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY;
      return aExpiry - bExpiry;
    }), [visibleLicenses, query, completenessFilter, statusFilter]);
  const selected = visibleLicenses.find((license: License) => license.id === selectedId) ?? visibleLicenses.find((license: License) => license.id === requestedLicenseId) ?? filtered[0];
  const filteredLicenseIds = useMemo(() => filtered.map((license: License) => license.id), [filtered]);
  const selectedVisibleIds = useMemo(() => {
    const visibleIds = new Set(filteredLicenseIds);
    return selectedDeleteIds.filter((licenseId: string) => visibleIds.has(licenseId));
  }, [filteredLicenseIds, selectedDeleteIds]);
  const selectedVisibleCount = selectedVisibleIds.length;
  const allVisibleSelected = filteredLicenseIds.length > 0 && selectedVisibleCount === filteredLicenseIds.length;
  const nextSerialNumber = useMemo(() => {
    const highestSerial = licenses.reduce((highest: number, license: License) => {
      const serial = Number.parseInt(license.license, 10);
      return Number.isInteger(serial) && serial > highest ? serial : highest;
    }, 0);
    return highestSerial + 1;
  }, [licenses]);
  const selectAllState: boolean | 'indeterminate' = allVisibleSelected ? true : selectedVisibleCount > 0 ? 'indeterminate' : false;

  useEffect(() => {
    if (!selected || !editOpen) return;
    setEditStartDate(selected.startDate ? new Date(selected.startDate) : undefined);
    setEditExpiryDate(selected.expiryDate ? new Date(selected.expiryDate) : undefined);
    setEditCurrencyKey(selected.currencyKey);
    setEditRenewalRequired(selected.renewalRequired ?? false);
  }, [selected, editOpen]);





  const saveNewLicense = async (draft: CreateLicenseDraft) => {
    const currentCustomers = await CustomerService.getAll();
    const existingCustomer = currentCustomers.find((customer) => normalizeDuplicateText(customer.customerName) === normalizeDuplicateText(draft.clientName));
    const customer = existingCustomer ?? await createCustomer.mutateAsync({ customerName: draft.clientName });
    const customerId = getDataverseId(customer.id, 'Customer');
    const created = await createLicense.mutateAsync({
      license: String(draft.serialNumber),
      notes: draft.notes,
      purchaseTeamOwner: draft.accountHolder,
      customer: { id: customerId, customerName: customer.customerName },
      startDate: draft.startDate.toISOString(),
      expiryDate: draft.expiryDate.toISOString(),
      licenseKeyReference: draft.productDescription || undefined,
      licenseType: draft.licenseType,
      currencyKey: draft.currencyKey,
      location: draft.location || undefined,
      netAmountInLakhs: draft.netAmountInLakhs,
      invoiceValue: draft.netAmountWithoutGst,
      quantity: draft.quantity,
    });
    if (!created.id) throw new Error('License was added, but its Dataverse ID was not returned.');
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ['license-list'] }),
      queryClient.refetchQueries({ queryKey: ['customer-list'] }),
    ]);
    toast.success('License added');
    setOpen(false);
    setStartDate(undefined);
    setExpiryDate(undefined);
    setCurrencyKey(undefined);
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const serialNumber = numberValue(form, 'serialNumber');
    const accountHolder = String(form.get('accountHolder') ?? '').trim();
    const clientName = String(form.get('clientName') ?? '').trim();
    const licenseType = String(form.get('licenseType') ?? '').trim();
    const productDescription = String(form.get('productDescription') ?? '').trim();
    const location = String(form.get('location') ?? '').trim();
    const netAmountWithoutGst = numberValue(form, 'netAmountWithoutGst');
    const quantity = numberValue(form, 'quantity');
    if (!serialNumber || !Number.isInteger(serialNumber)) { toast.error('SI. No is required and must be an integer.'); return; }
    if (!accountHolder) { toast.error('Account Holder is required.'); return; }
    if (!clientName) { toast.error('Client Name is required.'); return; }
    if (!startDate) { toast.error('Start Date is required.'); return; }
    if (!expiryDate) { toast.error('Expiry Date is required.'); return; }
    if (hasInvalidDateRange(startDate, expiryDate)) { toast.error('Expiry Date cannot be earlier than Start Date.'); return; }
    if (!licenseType) { toast.error('License Type is required.'); return; }
    if (!currencyKey) { toast.error('Currency is required.'); return; }
    if (quantity === undefined || !Number.isInteger(quantity) || quantity <= 0) { toast.error('Qty is required and must be greater than 0.'); return; }

    const draft: CreateLicenseDraft = {
      serialNumber,
      accountHolder,
      clientName,
      licenseType,
      productDescription,
      location,
      netAmountWithoutGst,
      netAmountInLakhs: numberValue(form, 'netAmountInLakhs'),
      quantity,
      notes: String(form.get('info') ?? '').trim() || undefined,
      currencyKey,
      startDate,
      expiryDate,
    };

    try {
      const [currentLicenses, currentCustomers] = await Promise.all([
        LicenseService.getAll(),
        CustomerService.getAll(),
      ]);
      const customerNamesById = new Map(
        currentCustomers.map((customer) => [customer.id.toLocaleLowerCase(), customer.customerName] as const),
      );
      const duplicateLicense = currentLicenses.find((license: License) => {
        const existingCustomerName = license.customer?.customerName
          || (license.customer?.id ? customerNamesById.get(license.customer.id.toLocaleLowerCase()) : undefined);
        return normalizeDuplicateText(existingCustomerName) === normalizeDuplicateText(draft.clientName)
          && normalizeDuplicateText(license.licenseType) === normalizeDuplicateText(draft.licenseType)
          && normalizeDuplicateText(license.licenseKeyReference) === normalizeDuplicateText(draft.productDescription)
          && normalizeDuplicateDate(license.startDate) === normalizeDuplicateDate(draft.startDate)
          && normalizeDuplicateDate(license.expiryDate) === normalizeDuplicateDate(draft.expiryDate);
      });
      if (duplicateLicense) {
        setPendingDuplicateLicense(draft);
        setDuplicateDialogOpen(true);
        return;
      }
      await saveNewLicense(draft);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'License could not be added');
    }
  };

  const keepDuplicateLicense = async () => {
    if (!pendingDuplicateLicense) return;
    try {
      await saveNewLicense(pendingDuplicateLicense);
      setDuplicateDialogOpen(false);
      setPendingDuplicateLicense(undefined);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'License could not be added');
    }
  };

  const handleEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const clientName = String(form.get('clientName') ?? '').trim();
    try {
      let customer: License['customer'];
      if (clientName) {
        const normalizeCustomerName = (value: string | null | undefined) => String(value ?? '').trim().toLocaleLowerCase();
        const currentCustomers = await CustomerService.getAll();
        const existingCustomer = currentCustomers.find((item) => normalizeCustomerName(item.customerName) === normalizeCustomerName(clientName));
        const resolvedCustomer = existingCustomer ?? await createCustomer.mutateAsync({ customerName: clientName });
        customer = { id: getDataverseId(resolvedCustomer.id, 'Customer'), customerName: resolvedCustomer.customerName };
      }
      await updateLicense.mutateAsync({ id: selected.id, changedFields: {
        license: String(form.get('serialNumber') ?? '').trim(),
        notes: String(form.get('info') ?? '').trim(),
        purchaseTeamOwner: String(form.get('accountHolder') ?? '').trim(),
        customer,
        startDate: editStartDate?.toISOString(),
        expiryDate: editExpiryDate?.toISOString(),
        licenseKeyReference: String(form.get('productDescription') ?? '').trim(),
        licenseType: String(form.get('licenseType') ?? '').trim(),
        currencyKey: editCurrencyKey,
        location: String(form.get('location') ?? '').trim(),
        netAmountInLakhs: numberValue(form, 'netAmountInLakhs'),
        invoiceValue: numberValue(form, 'netAmountWithoutGst'),
        quantity: numberValue(form, 'quantity'),
      } });
      toast.success('License updated'); setEditOpen(false);
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'License could not be updated'); }
  };

  const dismissMockLicense = (licenseId: string) => {
    setDismissedMockLicenseIds((currentIds: string[]) => {
      const nextIds = [...new Set([...currentIds, licenseId])];
      window.localStorage.setItem(MOCK_LICENSE_STORAGE_KEY, JSON.stringify(nextIds));
      return nextIds;
    });
  };

  const createTestExpiryAlert = async () => {
    const customer = customers[0]; const product = products[0];
    if (!customer || !product) { toast.error('An existing customer and product are required for the test license.'); return; }
    setIsCreatingTest(true);
    try {
      const expiry = addDays(new Date(), 7); const testName = `7-Day Expiry Test ${format(new Date(), 'yyyyMMdd-HHmmss')}`;
      await createLicense.mutateAsync({ license: testName, customer: { id: customer.id, customerName: customer.customerName }, product: { id: product.id, productName: product.productName }, licenseType: 'Test License', startDate: new Date().toISOString(), expiryDate: expiry.toISOString(), purchaseOrderNumber: 'TEST-PO-7DAY', currencyKey: 'INRIndianRupee', renewalRequired: true });
      toast.success('Test license and queued 7-day alert created. Power Automate will mark it Sent after email delivery.');
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'Test expiry alert could not be created'); } finally { setIsCreatingTest(false); }
  };

  const deleteLicenseCascade = async (sourceLicenseId: string) => {
    if (!isDataverseId(sourceLicenseId)) {
      dismissMockLicense(sourceLicenseId);
      return { source: 'mock' as const };
    }

    const licenseId = getDataverseId(sourceLicenseId, 'License');
    await initialize();
    const [relatedNotifications, relatedRenewals] = await Promise.all([
      NotificationHistoryService.getAll({ filter: `license/id eq '${licenseId}'` }),
      LicenseRenewalService.getAll({ filter: `license/id eq '${licenseId}'` }),
    ]);

    for (const notificationReference of relatedNotifications) {
      const notificationId = getDataverseId(notificationReference.id, 'Notification History');
      if (notificationReference.license?.id) {
        const relatedLicenseId = getDataverseId(notificationReference.license.id, 'Notification History License lookup');
        if (relatedLicenseId.toLocaleLowerCase() !== licenseId.toLocaleLowerCase()) continue;
      }
      await NotificationHistoryService.delete(notificationId);
    }
    for (const renewalReference of relatedRenewals) {
      const renewalId = getDataverseId(renewalReference.id, 'License Renewal');
      if (renewalReference.license?.id) {
        const relatedLicenseId = getDataverseId(renewalReference.license.id, 'License Renewal License lookup');
        if (relatedLicenseId.toLocaleLowerCase() !== licenseId.toLocaleLowerCase()) continue;
      }
      await LicenseRenewalService.delete(renewalId);
    }
    await LicenseService.delete(licenseId);
    return { source: 'dataverse' as const };
  };

  const refreshDeletedData = async () => {
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ['license-list'] }),
      queryClient.refetchQueries({ queryKey: ['notificationHistory-list'] }),
      queryClient.refetchQueries({ queryKey: ['licenseRenewal-list'] }),
    ]);
  };

  const toggleDeleteSelection = (licenseId: string, checked: boolean) => {
    setSelectedDeleteIds((currentIds: string[]) => checked
      ? [...new Set([...currentIds, licenseId])]
      : currentIds.filter((id: string) => id !== licenseId));
  };

  const toggleAllVisibleLicenses = (checked: boolean) => {
    setSelectedDeleteIds(checked ? filteredLicenseIds : []);
  };

  const handleDeleteSelected = async () => {
    if (selectedVisibleIds.length === 0) return;
    setIsBulkDeleting(true);
    let deletedCount = 0;
    let missingCount = 0;
    let failureCount = 0;
    try {
      await initialize();
      const currentLicenses = await LicenseService.getAll();
      const licensesById = new Map(
        currentLicenses
          .filter((license: License) => isDataverseId(license.id))
          .map((license: License) => [getDataverseId(license.id, 'License').toLocaleLowerCase(), license] as const),
      );

      for (const selectedRecordId of selectedVisibleIds) {
        if (!isDataverseId(selectedRecordId)) {
          dismissMockLicense(selectedRecordId);
          continue;
        }

        const selectedPrimaryKey = getDataverseId(selectedRecordId, 'License').toLocaleLowerCase();
        const currentLicense = licensesById.get(selectedPrimaryKey);
        if (!currentLicense) {
          missingCount += 1;
          continue;
        }

        try {
          const actualPrimaryKey = getDataverseId(currentLicense.id, 'License');
          await deleteLicenseCascade(actualPrimaryKey);
          deletedCount += 1;
          if (selectedId === selectedRecordId) setSelectedId(undefined);
        } catch (error: unknown) {
          console.error('License deletion failed.', error);
          if (isNotFoundError(error)) missingCount += 1;
          else failureCount += 1;
        }
      }
    } catch (error: unknown) {
      console.error('Unable to refresh licenses before deletion.', error);
      failureCount += 1;
    } finally {
      await refreshDeletedData();
      setSelectedDeleteIds([]);
      setBulkDeleteDialogOpen(false);
      setIsBulkDeleting(false);
    }

    if (deletedCount > 0 && settings.showSuccessMessages) {
      toast.success(`Deleted ${deletedCount} ${deletedCount === 1 ? 'license' : 'licenses'} from Dataverse.`);
    }
    if (missingCount > 0) {
      toast.warning('Some selected licenses could not be deleted because they no longer exist. The license list has been refreshed.');
    }
    if (failureCount > 0) toast.error('Unable to delete this license. Please try again.');
  };

  const datePicker = (label: string, date: Date | undefined, setDate: (value: Date | undefined) => void) => (
    <div className="space-y-2"><Label>{label}</Label><Popover><PopoverTrigger asChild><Button type="button" variant="outline" className="w-full justify-start font-normal"><CalendarIcon className="size-4" />{date ? format(date, 'PPP') : 'Pick a date'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={date} onSelect={setDate} defaultMonth={date} captionLayout="dropdown" startMonth={new Date(2020, 0)} endMonth={new Date(2040, 11)} initialFocus /></PopoverContent></Popover></div>
  );

  const licenseForm = (license: License | undefined, editing: boolean) => {
    if (!editing) {
      return (
        <>
          <AlertDialog open={duplicateDialogOpen} onOpenChange={(nextOpen: boolean) => { setDuplicateDialogOpen(nextOpen); if (!nextOpen) setPendingDuplicateLicense(undefined); }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Duplicate License Already Exists</AlertDialogTitle>
                <AlertDialogDescription>A license with the same Customer, License Type, Product Description, Start Date and Expiry Date already exists.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void keepDuplicateLicense()} disabled={createLicense.isPending || createCustomer.isPending}>{createLicense.isPending || createCustomer.isPending ? 'Saving…' : 'Keep Both'}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="serial-number">SI. No</Label><Input id="serial-number" name="serialNumber" type="number" min="1" step="1" value={nextSerialNumber} readOnly required /></div>
            <div className="space-y-2"><Label htmlFor="info">Info</Label><Input id="info" name="info" /></div>
            <div className="space-y-2"><Label htmlFor="account-holder">Account Holder</Label><Input id="account-holder" name="accountHolder" required /></div>
            <div className="space-y-2"><Label htmlFor="client-name">Client Name</Label><Input id="client-name" name="clientName" placeholder="Enter client name" required /></div>
            {datePicker('Start Date', startDate, setStartDate)}
            {datePicker('Expiry Date', expiryDate, setExpiryDate)}
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="product-description">Product Description</Label><Input id="product-description" name="productDescription" /></div>
            <div className="space-y-2"><Label htmlFor="license-type">License Type</Label><Input id="license-type" name="licenseType" required /></div>
            <div className="space-y-2"><Label htmlFor="currency">Currency</Label><Select value={currencyKey} onValueChange={(value: string) => setCurrencyKey(value as LicenseCurrencyKey)}><SelectTrigger id="currency"><SelectValue placeholder="Select currency" /></SelectTrigger><SelectContent>{Object.entries(LicenseCurrencyKeyToLabel).filter(([key]: [string, string]) => key).map(([key, label]: [string, string]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="location">Location</Label><Input id="location" name="location" /></div>
            <div className="space-y-2"><Label htmlFor="net-amount-lakhs">Net Amount with Lakhs</Label><Input id="net-amount-lakhs" name="netAmountInLakhs" type="number" min="0" step="0.01" /></div>
            <div className="space-y-2"><Label htmlFor="net-amount-without-gst">Net Amount without GST</Label><Input id="net-amount-without-gst" name="netAmountWithoutGst" type="number" min="0" step="0.01" /></div>
            <div className="space-y-2"><Label htmlFor="quantity">Qty</Label><Input id="quantity" name="quantity" type="number" min="1" step="1" required /></div>
            <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={createLicense.isPending || createCustomer.isPending}>{createLicense.isPending || createCustomer.isPending ? 'Adding…' : 'Add License'}</Button></div>
          </form>
        </>
      );
    }
    return (
      <form onSubmit={handleEdit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="space-y-2"><Label htmlFor="edit-serial-number">SI. No</Label><Input id="edit-serial-number" name="serialNumber" type="number" step="1" defaultValue={license?.license ?? ''} /></div>
        <div className="space-y-2"><Label htmlFor="edit-info">Info</Label><Input id="edit-info" name="info" defaultValue={license?.notes ?? ''} /></div>
        <div className="space-y-2"><Label htmlFor="edit-account-holder">Account Holder</Label><Input id="edit-account-holder" name="accountHolder" defaultValue={license?.purchaseTeamOwner ?? ''} /></div>
        <div className="space-y-2"><Label htmlFor="edit-client-name">Client Name</Label><Input id="edit-client-name" name="clientName" defaultValue={license?.customer?.customerName ?? ''} /></div>
        {datePicker('Start Date', editStartDate, setEditStartDate)}
        {datePicker('Expiry Date', editExpiryDate, setEditExpiryDate)}
        <div className="space-y-2 sm:col-span-2"><Label htmlFor="edit-product-description">Product Description</Label><Input id="edit-product-description" name="productDescription" defaultValue={license?.licenseKeyReference ?? ''} /></div>
        <div className="space-y-2"><Label htmlFor="edit-license-type">License Type</Label><Input id="edit-license-type" name="licenseType" defaultValue={license?.licenseType ?? ''} /></div>
        <div className="space-y-2"><Label htmlFor="edit-currency">Currency</Label><Select value={editCurrencyKey} onValueChange={(value: string) => setEditCurrencyKey(value as LicenseCurrencyKey)}><SelectTrigger id="edit-currency"><SelectValue placeholder="Select currency" /></SelectTrigger><SelectContent>{Object.entries(LicenseCurrencyKeyToLabel).filter(([key]: [string, string]) => key).map(([key, label]: [string, string]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2 sm:col-span-2"><Label htmlFor="edit-location">Location</Label><Input id="edit-location" name="location" defaultValue={license?.location ?? ''} /></div>
        <div className="space-y-2"><Label htmlFor="edit-net-amount-lakhs">Net Amount with Lakhs</Label><Input id="edit-net-amount-lakhs" name="netAmountInLakhs" type="number" step="0.01" defaultValue={license?.netAmountInLakhs} /></div>
        <div className="space-y-2"><Label htmlFor="edit-net-amount-without-gst">Net Amount without GST</Label><Input id="edit-net-amount-without-gst" name="netAmountWithoutGst" type="number" step="0.01" defaultValue={license?.invoiceValue} /></div>
        <div className="space-y-2"><Label htmlFor="edit-quantity">Qty</Label><Input id="edit-quantity" name="quantity" type="number" step="1" defaultValue={license?.quantity} /></div>
        <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button><Button type="submit" disabled={updateLicense.isPending || createCustomer.isPending}>{updateLicense.isPending ? 'Saving…' : 'Save Changes'}</Button></div>
      </form>
    );
  };


  return <div className="space-y-6">
    <div className="flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-end lg:justify-between"><div className="min-w-0"></div><div className="flex w-full flex-wrap gap-2 lg:w-auto"><LicenseImportDialog licenses={licenses} customers={customers} products={products} /><Button className="max-sm:w-full" variant="outline" onClick={() => void createTestExpiryAlert()} disabled={isCreatingTest || createLicense.isPending}><BellRing />{isCreatingTest ? 'Creating test…' : 'Create 7-day test alert'}</Button><Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button className="max-sm:w-full"><Plus />Add License</Button></DialogTrigger><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Add License</DialogTitle><DialogDescription>Complete all important fields before saving.</DialogDescription></DialogHeader>{licenseForm(undefined, false)}</DialogContent></Dialog></div></div>
    <div className="flex min-w-0 flex-col gap-3 md:flex-row md:flex-wrap"><div className="relative min-w-0 flex-1 md:min-w-72"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search client, product, type, PO, or location" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} /></div><Select value={statusFilter} onValueChange={(value: string) => setSearchParams(value === 'all' ? {} : { filter: value })}><SelectTrigger className="w-full md:w-[210px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Licenses</SelectItem><SelectItem value="active">Active Licenses</SelectItem><SelectItem value="expiring">Expiring Soon</SelectItem><SelectItem value="expired">Expired</SelectItem><SelectItem value="missing">Missing Information</SelectItem></SelectContent></Select><AlertDialog open={bulkDeleteDialogOpen} onOpenChange={setBulkDeleteDialogOpen}><AlertDialogTrigger asChild><Button className="w-full md:w-auto" variant="destructive" disabled={selectedVisibleCount === 0 || isBulkDeleting}><Trash2 />{selectedVisibleCount === 0 ? 'Delete Selected' : `Delete ${selectedVisibleCount} ${selectedVisibleCount === 1 ? 'License' : 'Licenses'}`}</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{selectedVisibleCount === 1 ? 'Delete this record?' : `Delete ${selectedVisibleCount} selected licenses?`}</AlertDialogTitle><AlertDialogDescription>This action cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={isBulkDeleting}>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void handleDeleteSelected()} disabled={isBulkDeleting}>{isBulkDeleting ? 'Deleting…' : 'Delete'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>
    {isError && <div className="rounded-md bg-destructive p-4 text-destructive-foreground">Licenses could not be loaded from Dataverse.</div>}
    <Card className="min-w-0 overflow-hidden"><CardContent className="p-0">
      <div className="desktop-table"><Table><TableHeader><TableRow><TableHead className="w-12"><Checkbox aria-label="Select all displayed licenses" checked={selectAllState} onCheckedChange={(checked: boolean | 'indeterminate') => toggleAllVisibleLicenses(checked === true)} /></TableHead><TableHead>Client Name</TableHead><TableHead>License Type</TableHead><TableHead>Product Description</TableHead><TableHead>Expiry Date</TableHead><TableHead>Status</TableHead><TableHead>Edit License</TableHead><TableHead>Data Completeness</TableHead></TableRow></TableHeader><TableBody>{filtered.map((license: License) => { const status = getExpiryStatus(license.expiryDate); const missing = getLicenseMissingFields(license); return <TableRow key={license.id} className="cursor-pointer" data-state={selected?.id === license.id ? 'selected' : undefined} onClick={() => setSelectedId(license.id)}><TableCell onClick={(event: MouseEvent<HTMLTableCellElement>) => event.stopPropagation()}><Checkbox aria-label={`Select ${license.license}`} checked={selectedDeleteIds.includes(license.id)} onCheckedChange={(checked: boolean | 'indeterminate') => toggleDeleteSelection(license.id, checked === true)} /></TableCell><TableCell className="min-w-40 font-medium">{license.customer?.customerName ?? '—'}</TableCell><TableCell className="min-w-32">{license.licenseType ?? '—'}</TableCell><TableCell className="min-w-48">{license.licenseKeyReference?.trim() || '—'}</TableCell><TableCell className="min-w-52"><div className="flex flex-wrap items-center gap-2"><span className="whitespace-nowrap">{formatDate(license.expiryDate)}</span><span className="shrink-0" onClick={(event: MouseEvent<HTMLSpanElement>) => event.stopPropagation()}><RenewLicenseDialog license={license} /></span></div></TableCell><TableCell><Badge variant={statusVariant(status)}>{status}</Badge></TableCell><TableCell onClick={(event: MouseEvent<HTMLTableCellElement>) => event.stopPropagation()}><Button type="button" variant="outline" size="sm" onClick={() => { setSelectedId(license.id); setEditOpen(true); }}><Pencil className="size-3.5" />Edit</Button></TableCell><TableCell className="min-w-48">{missing.length ? <div><Badge variant="destructive">Missing Information</Badge><p className="mt-1 max-w-56 text-xs text-muted-foreground">{missing.join(', ')}</p></div> : <Badge variant="outline">Complete</Badge>}</TableCell></TableRow>; })}</TableBody></Table></div>
      <div className="mobile-record-list">{filtered.map((license: License) => { const status = getExpiryStatus(license.expiryDate); const missing = getLicenseMissingFields(license); return <article key={license.id} className="mobile-record-card" onClick={() => setSelectedId(license.id)}><div className="mb-3 flex items-start gap-3" onClick={(event: MouseEvent<HTMLDivElement>) => event.stopPropagation()}><Checkbox aria-label={`Select ${license.license}`} checked={selectedDeleteIds.includes(license.id)} onCheckedChange={(checked: boolean | 'indeterminate') => toggleDeleteSelection(license.id, checked === true)} /><p className="min-w-0 flex-1 font-semibold break-words">{license.customer?.customerName ?? '—'}</p><Badge variant={statusVariant(status)}>{status}</Badge></div><div className="mobile-record-grid"><div><span className="mobile-record-label">License Type</span><span className="mobile-record-value">{license.licenseType ?? '—'}</span></div><div><span className="mobile-record-label">Product Description</span><span className="mobile-record-value">{license.licenseKeyReference?.trim() || '—'}</span></div><div><span className="mobile-record-label">Expiry Date</span><span className="mobile-record-value whitespace-nowrap">{formatDate(license.expiryDate)}</span></div>{missing.length > 0 && <div><span className="mobile-record-label">Data Completeness</span><span className="mobile-record-value">{missing.join(', ')}</span></div>}<div className="flex flex-wrap gap-2 pt-1" onClick={(event: MouseEvent<HTMLDivElement>) => event.stopPropagation()}><RenewLicenseDialog license={license} /><Button type="button" variant="outline" size="sm" onClick={() => { setSelectedId(license.id); setEditOpen(true); }}><Pencil className="size-3.5" />Edit</Button></div></div></article>; })}</div>
      {!isLoading && filtered.length === 0 && <div className="p-10 text-center"><p className="font-medium">No licenses found</p><p className="mt-1 text-sm text-muted-foreground">Try a different search or filter.</p></div>}
    </CardContent></Card>
    <Dialog open={editOpen} onOpenChange={setEditOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Edit License</DialogTitle><DialogDescription>Update any fields needed, then save the Dataverse record.</DialogDescription></DialogHeader>{licenseForm(selected, true)}</DialogContent></Dialog>
  </div>;
}
