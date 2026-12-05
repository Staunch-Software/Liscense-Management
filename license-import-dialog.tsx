import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { format } from 'date-fns';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { readSpreadsheet, type SpreadsheetCell, type SpreadsheetGrid } from '@/lib/spreadsheet-reader';
import { CustomerService } from '@/generated/services/customer-service';
import { LicenseService } from '@/generated/services/license-service';
import { ProductService } from '@/generated/services/product-service';
import type { Customer } from '@/generated/models/customer-model';
import type { License, LicenseCurrencyKey } from '@/generated/models/license-model';
import type { Product } from '@/generated/models/product-model';
import { useAppSettings } from '@/lib/app-settings';
import { withTimeout } from '@/lib/with-timeout';

type ImportStatus = 'Ready to Import' | 'Missing Information' | 'Duplicate' | 'Invalid' | 'Imported' | 'Failed';
type FieldKey = 'license' | 'clientName' | 'productName' | 'licenseType' | 'startDate' | 'expiryDate' | 'quantity' | 'invoiceNumber' | 'invoiceValue' | 'currency' | 'location' | 'netAmountInLakhs' | 'purchaseOrderNumber' | 'purchaseTeamOwner' | 'licenseKeyReference' | 'notes' | 'renewalRequired';
type Mapping = Record<FieldKey, string>;
type Step = 'upload' | 'mapping' | 'preview' | 'complete';

type ImportRow = {
  rowNumber: number; license: string; clientName: string; productName: string; licenseType: string; startDate?: Date; expiryDate?: Date; quantity?: number; invoiceNumber: string; invoiceValue?: number; currencyKey?: LicenseCurrencyKey; location: string; netAmountInLakhs?: number; purchaseOrderNumber: string; purchaseTeamOwner: string; licenseKeyReference: string; notes: string; renewalRequired: boolean; status: ImportStatus; reason: string;
};

type Props = { licenses: License[]; customers: Customer[]; products: Product[] };
type FieldDefinition = { key: FieldKey; label: string; aliases: string[] };
type HeaderOption = { value: string; label: string; columnIndex: number; normalizedLabel: string };

const fields: FieldDefinition[] = [
  { key: 'license', label: 'License', aliases: ['license', 'license name', 'record name'] },
  { key: 'clientName', label: 'Client Name', aliases: ['client name', 'customer name', 'customer', 'client'] },
  { key: 'productName', label: 'Product', aliases: ['product', 'product name', 'product license name'] },
  { key: 'licenseType', label: 'License Type', aliases: ['license type', 'type'] },
  { key: 'startDate', label: 'Start Date', aliases: ['start date', 'contract start date', 'contract start'] },
  { key: 'expiryDate', label: 'Expiry Date', aliases: ['expiry date', 'expiration date', 'end date', 'contract end date', 'contract end'] },
  { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
  { key: 'invoiceNumber', label: 'Invoice Number', aliases: ['invoice number', 'invoice no', 'invoice no.'] },
  { key: 'invoiceValue', label: 'Invoice Value', aliases: ['invoice value', 'invoice amount'] },
  { key: 'currency', label: 'Currency', aliases: ['currency', 'currency code'] },
  { key: 'location', label: 'Location', aliases: ['location', 'site', 'office location'] },
  { key: 'netAmountInLakhs', label: 'Net Amount in Lakhs', aliases: ['net amount in lakhs', 'amount in lakhs'] },
  { key: 'purchaseTeamOwner', label: 'Purchase Team Owner', aliases: ['purchase team owner', 'purchase owner', 'owner'] },
  { key: 'licenseKeyReference', label: 'License Key Reference', aliases: ['license key reference', 'license key', 'key reference'] },
  { key: 'purchaseOrderNumber', label: 'Purchase Order Number', aliases: ['purchase order number', 'purchase order no', 'purchase order no.', 'po number', 'po no', 'po'] },
  { key: 'notes', label: 'Notes', aliases: ['notes', 'comments', 'comment', 'remarks'] },
  { key: 'renewalRequired', label: 'Renewal Required', aliases: ['renewal required', 'renewal'] },
];

const emptyMapping = Object.fromEntries(fields.map((field: FieldDefinition) => [field.key, 'unmapped'])) as Mapping;
const normalize = (value: string | null | undefined) => String(value ?? '').trim().toLocaleLowerCase().replace(/[_\s]+/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const displayCell = (value: SpreadsheetCell | undefined) => value instanceof Date ? value.toISOString() : String(value ?? '').trim();
const dateKey = (value?: string | Date | null) => value ? format(new Date(value), 'yyyy-MM-dd') : '';
const duplicateKey = (client?: string | null, product?: string | null, type?: string | null, start?: string | Date | null, expiry?: string | Date | null, invoice?: string | null, po?: string | null) => [client, product, type, dateKey(start), dateKey(expiry), invoice, po].map((value: string | null | undefined) => normalize(value)).join('|');

const createHeaderOptions = (headerRow: SpreadsheetCell[]): HeaderOption[] => {
  const seen = new Set<string>();
  return headerRow.reduce((options: HeaderOption[], cell: SpreadsheetCell, columnIndex: number) => {
    const label = displayCell(cell).replace(/\s+/g, ' ').trim();
    const normalizedLabel = normalize(label);
    if (!label || !normalizedLabel || seen.has(normalizedLabel)) return options;
    seen.add(normalizedLabel);
    options.push({ value: String(columnIndex), label, columnIndex, normalizedLabel });
    return options;
  }, []);
};

const findHeaderRow = (grid: SpreadsheetGrid) => {
  let bestIndex = 0; let bestScore = -1;
  grid.slice(0, 25).forEach((row: SpreadsheetCell[], index: number) => {
    const score = row.reduce((total: number, cell: SpreadsheetCell) => total + (fields.some((field: FieldDefinition) => field.aliases.some((alias: string) => normalize(alias) === normalize(displayCell(cell)))) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; bestIndex = index; }
  });
  return bestIndex;
};

const autoMap = (headerOptions: HeaderOption[]): Mapping => {
  const mapping = { ...emptyMapping };
  fields.forEach((field: FieldDefinition) => {
    const match = field.aliases
      .map((alias: string) => headerOptions.find((header: HeaderOption) => header.normalizedLabel === normalize(alias)))
      .find((header: HeaderOption | undefined) => header !== undefined);
    mapping[field.key] = match?.value ?? 'unmapped';
  });
  return mapping;
};

const parseDate = (value: string): Date | undefined => {
  if (!value.trim()) return undefined;
  const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(value.trim());
  if (dayFirst) {
    const day = Number(dayFirst[1]); const month = Number(dayFirst[2]); const year = dayFirst[3].length === 2 ? 2000 + Number(dayFirst[3]) : Number(dayFirst[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCDate() === day && date.getUTCMonth() === month - 1 ? date : undefined;
  }
  const excelSerial = Number(value);
  const parsed = Number.isFinite(excelSerial) && excelSerial > 1 && excelSerial < 100000 ? new Date(Date.UTC(1899, 11, 30) + excelSerial * 86400000) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};
const parseNumber = (value: string): number | undefined => { const cleaned = value.replace(/[^0-9.-]/g, ''); if (!cleaned) return undefined; const parsed = Number(cleaned); return Number.isFinite(parsed) ? parsed : undefined; };
const parseCurrency = (value: string): LicenseCurrencyKey | undefined => { const item = normalize(value); if (item === 'inr' || item.includes('indian rupee')) return 'INRIndianRupee'; if (item === 'usd' || item.includes('us dollar')) return 'USDUSDollar'; if (item === 'sgd' || item.includes('singapore dollar')) return 'SGDSingaporeDollar'; return undefined; };
const statusVariant = (status: ImportStatus) => status === 'Ready to Import' || status === 'Imported' ? 'default' : status === 'Duplicate' ? 'secondary' : 'destructive';

export function LicenseImportDialog({ licenses, customers, products }: Props) {
  const { settings } = useAppSettings();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [filename, setFilename] = useState('');
  const [headers, setHeaders] = useState<HeaderOption[]>([]);
  const [sourceRows, setSourceRows] = useState<SpreadsheetCell[][]>([]);
  const [mapping, setMapping] = useState<Mapping>(emptyMapping);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [step, setStep] = useState<Step>('upload');
  const [isImporting, setIsImporting] = useState(false);
  const existingKeys = useMemo(() => new Set(licenses.map((license: License) => duplicateKey(license.customer?.customerName ?? '', license.product?.productName ?? '', license.licenseType ?? '', license.startDate, license.expiryDate, license.invoiceNumber, license.purchaseOrderNumber))), [licenses]);
  const totals = useMemo(() => rows.reduce((result: Record<ImportStatus, number>, row: ImportRow) => ({ ...result, [row.status]: result[row.status] + 1 }), { 'Ready to Import': 0, 'Missing Information': 0, Duplicate: 0, Invalid: 0, Imported: 0, Failed: 0 }), [rows]);
  const availableHeaderValues = useMemo(() => new Set(headers.map((header: HeaderOption) => header.value)), [headers]);
  const unmappedFields = fields.filter((field: FieldDefinition) => mapping[field.key] === 'unmapped' || !availableHeaderValues.has(mapping[field.key]));

  const reset = () => { setFilename(''); setHeaders([]); setSourceRows([]); setMapping(emptyMapping); setRows([]); setStep('upload'); if (fileRef.current) fileRef.current.value = ''; };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const grid = await readSpreadsheet(file);
      const headerIndex = findHeaderRow(grid);
      const detectedHeaders = createHeaderOptions(grid[headerIndex] ?? []);
      const detectedRows = grid.slice(headerIndex + 1).filter((row: SpreadsheetCell[]) => row.some((cell: SpreadsheetCell) => displayCell(cell) !== ''));
      if (!detectedHeaders.length || !detectedRows.length) throw new Error('The file does not contain a readable header row and license data rows.');
      setFilename(file.name); setHeaders(detectedHeaders); setSourceRows(detectedRows); setMapping(settings.automaticColumnMapping ? autoMap(detectedHeaders) : emptyMapping); setRows([]); setStep('mapping');
    } catch (error: unknown) { reset(); toast.error(error instanceof Error ? error.message : 'The spreadsheet could not be read.'); }
  };

  const buildPreview = () => {
    const seen = new Set(existingKeys);
    const column = (cells: SpreadsheetCell[], key: FieldKey) => { const selected = headers.find((header: HeaderOption) => header.value === mapping[key]); return selected ? displayCell(cells[selected.columnIndex]) : ''; };
    const nextRows = sourceRows.map((cells: SpreadsheetCell[], index: number): ImportRow => {
      const license = column(cells, 'license'); const clientName = column(cells, 'clientName'); const productName = column(cells, 'productName'); const licenseType = column(cells, 'licenseType');
      const startRaw = column(cells, 'startDate'); const expiryRaw = column(cells, 'expiryDate'); const quantityRaw = column(cells, 'quantity'); const invoiceValueRaw = column(cells, 'invoiceValue'); const currencyRaw = column(cells, 'currency');
      const startDate = parseDate(startRaw); const expiryDate = parseDate(expiryRaw); const quantity = parseNumber(quantityRaw); const invoiceValue = parseNumber(invoiceValueRaw); const currencyKey = parseCurrency(currencyRaw);
      const location = column(cells, 'location'); const purchaseOrderNumber = column(cells, 'purchaseOrderNumber'); const invoiceNumber = column(cells, 'invoiceNumber');
      const invalid = [startRaw && !startDate ? 'Start Date is invalid' : '', expiryRaw && !expiryDate ? 'Expiry Date is invalid' : '', quantityRaw && quantity === undefined ? 'Quantity is invalid' : '', invoiceValueRaw && invoiceValue === undefined ? 'Invoice Value is invalid' : '', currencyRaw && !currencyKey ? 'Currency is not supported' : '', startDate && expiryDate && expiryDate < startDate ? 'Expiry Date is earlier than Start Date' : ''].filter(Boolean);
      const key = duplicateKey(clientName, productName, licenseType, startDate, expiryDate, invoiceNumber, purchaseOrderNumber);
      const hasDuplicateIdentity = Boolean(clientName || productName || licenseType || startDate || expiryDate || invoiceNumber || purchaseOrderNumber);
      let status: ImportStatus = 'Ready to Import'; let reason = unmappedFields.length ? 'Ready; fields marked Not available in Excel will be left blank or use defaults' : 'Validated and ready';
      if (invalid.length) { status = 'Invalid'; reason = invalid.join('; '); } else if (hasDuplicateIdentity && seen.has(key)) { status = 'Duplicate'; reason = 'Matching license already exists or is repeated in this file'; }
      if (status === 'Ready to Import' && hasDuplicateIdentity) seen.add(key);
      return { rowNumber: index + 2, license, clientName, productName, licenseType, startDate, expiryDate, quantity, invoiceNumber, invoiceValue, currencyKey, location, netAmountInLakhs: parseNumber(column(cells, 'netAmountInLakhs')), purchaseOrderNumber, purchaseTeamOwner: column(cells, 'purchaseTeamOwner'), licenseKeyReference: column(cells, 'licenseKeyReference'), notes: column(cells, 'notes'), renewalRequired: ['yes', 'true', '1', 'required'].includes(normalize(column(cells, 'renewalRequired'))), status, reason };
    });
    setRows(nextRows); setStep('preview');
  };

  const handleImport = async () => {
    const readyRows = rows.filter((row: ImportRow) => row.status === 'Ready to Import'); if (!readyRows.length) { toast.info('There are no valid records to import.'); return; }
    setIsImporting(true); const customerCache = new Map(customers.map((customer: Customer) => [normalize(customer.customerName), customer])); const productCache = new Map(products.map((product: Product) => [normalize(product.productName), product])); const updated = [...rows];
    for (const row of readyRows) {
      const rowIndex = updated.findIndex((item: ImportRow) => item.rowNumber === row.rowNumber);
      try {
        let customer = row.clientName ? customerCache.get(normalize(row.clientName)) : undefined;
        if (row.clientName && !customer) { customer = await withTimeout(CustomerService.create({ customerName: row.clientName }), 'Creating the customer'); customerCache.set(normalize(row.clientName), customer); }
        let product = row.productName ? productCache.get(normalize(row.productName)) : undefined;
        if (row.productName && !product) { product = await withTimeout(ProductService.create({ productName: row.productName }), 'Creating the product'); productCache.set(normalize(row.productName), product); }
        const licenseName = row.license || [row.clientName, row.productName].filter((value: string) => Boolean(value)).join(' - ') || `Imported license row ${row.rowNumber}`;
        await withTimeout(LicenseService.create({ license: licenseName, customer: customer ? { id: customer.id, customerName: customer.customerName } : undefined, product: product ? { id: product.id, productName: product.productName } : undefined, licenseType: row.licenseType || undefined, startDate: row.startDate?.toISOString(), expiryDate: row.expiryDate?.toISOString(), quantity: row.quantity, invoiceNumber: row.invoiceNumber || undefined, invoiceValue: row.invoiceValue, currencyKey: row.currencyKey, location: row.location || undefined, netAmountInLakhs: row.netAmountInLakhs, purchaseOrderNumber: row.purchaseOrderNumber || undefined, purchaseTeamOwner: row.purchaseTeamOwner || undefined, licenseKeyReference: row.licenseKeyReference || undefined, notes: row.notes || undefined, renewalRequired: row.renewalRequired }), 'Saving the license');
        updated[rowIndex] = { ...row, status: 'Imported', reason: 'Imported successfully' };
      } catch (error: unknown) { updated[rowIndex] = { ...row, status: 'Failed', reason: error instanceof Error ? error.message : 'Dataverse import failed' }; }
      setRows([...updated]);
    }
    await Promise.all(['license-list', 'customer-list', 'product-list'].map((key: string) => queryClient.invalidateQueries({ queryKey: [key] })));
    setRows(updated); setStep('complete'); setIsImporting(false); toast.success('Import Completed');
  };

  const downloadErrorReport = () => {
    const failedRows = rows.filter((row: ImportRow) => !['Imported', 'Ready to Import'].includes(row.status));
    const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const csv = [['Row Number', 'Client', 'Product', 'License Type', 'Status', 'Reason'], ...failedRows.map((row: ImportRow) => [row.rowNumber, row.clientName, row.productName, row.licenseType, row.status, row.reason])].map((values: (string | number)[]) => values.map(escape).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'license-import-errors.csv'; link.click(); URL.revokeObjectURL(url);
  };

  return <Dialog open={open} onOpenChange={(value: boolean) => { setOpen(value); if (!value && !isImporting) reset(); }}>
    <DialogTrigger asChild><Button variant="outline"><Upload />Import License File</Button></DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
      <DialogHeader><DialogTitle>Import License File</DialogTitle><DialogDescription>Upload XLSX, XLS, or CSV. Review column mapping and validation before anything is added to Dataverse.</DialogDescription></DialogHeader>
      <div className="grid grid-cols-3 gap-2 text-sm"><Badge variant={step === 'upload' ? 'default' : 'secondary'}>1. Upload</Badge><Badge variant={step === 'mapping' ? 'default' : 'secondary'}>2. Column Mapping</Badge><Badge variant={step === 'preview' || step === 'complete' ? 'default' : 'secondary'}>3. Import Preview</Badge></div>
      <div className="rounded-md border bg-muted p-4 text-muted-foreground"><Label htmlFor="license-file" className="text-foreground">License spreadsheet</Label><Input ref={fileRef} id="license-file" className="mt-2 bg-background text-foreground" type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" onChange={(event: ChangeEvent<HTMLInputElement>) => void handleFile(event)} disabled={isImporting} /><p className="mt-2 text-sm">Supported files: XLSX, XLS, CSV</p>{filename && <p className="mt-2 text-sm"><FileSpreadsheet className="mr-2 inline size-4" />{filename} · {sourceRows.length} data rows</p>}</div>
      {step === 'mapping' && <div className="space-y-3"><div><h3 className="font-semibold">Column Mapping</h3><p className="text-sm text-muted-foreground">Excel source column → License target field</p></div>{unmappedFields.length > 0 && <div className="rounded-md border bg-muted p-3 text-muted-foreground"><strong className="text-foreground">Some target fields are not available in Excel</strong><p className="text-sm">You can continue. Those fields will be left blank or use existing defaults.</p></div>}<div className="grid gap-3 md:grid-cols-2">{fields.map((field: FieldDefinition) => <div key={field.key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-md border bg-card p-3 text-card-foreground"><Select value={mapping[field.key]} onValueChange={(value: string) => setMapping((current: Mapping) => ({ ...current, [field.key]: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unmapped">Not available in Excel</SelectItem>{headers.filter((header: HeaderOption) => header.value && header.label).map((header: HeaderOption) => <SelectItem key={header.value} value={header.value}>{header.label}</SelectItem>)}</SelectContent></Select><span>→</span><span className="font-medium">{field.label}</span></div>)}</div></div>}
      {(step === 'preview' || step === 'complete') && <><div className="flex flex-wrap gap-2"><Badge>Ready: {totals['Ready to Import']}</Badge><Badge variant="secondary">Duplicates: {totals.Duplicate}</Badge><Badge variant="destructive">Invalid: {totals.Invalid + totals['Missing Information']}</Badge>{totals.Imported > 0 && <Badge>Imported: {totals.Imported}</Badge>}{totals.Failed > 0 && <Badge variant="destructive">Failed: {totals.Failed}</Badge>}</div>{step === 'complete' && <div className="rounded-md border bg-card p-4 text-card-foreground"><h3 className="font-semibold">Import Completed</h3><p>Imported: {totals.Imported} · Duplicates: {totals.Duplicate} · Invalid: {totals.Invalid + totals['Missing Information']} · Failed: {totals.Failed}</p></div>}<div className="max-h-96 overflow-auto rounded-md border"><Table><TableHeader><TableRow><TableHead>Row Number</TableHead><TableHead>Client</TableHead><TableHead>Product</TableHead><TableHead>License Type</TableHead><TableHead>Start Date</TableHead><TableHead>Expiry Date</TableHead><TableHead>Quantity</TableHead><TableHead>Invoice Value</TableHead><TableHead>Validation Status</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader><TableBody>{rows.map((row: ImportRow) => <TableRow key={row.rowNumber}><TableCell>{row.rowNumber}</TableCell><TableCell>{row.clientName || '—'}</TableCell><TableCell>{row.productName || '—'}</TableCell><TableCell>{row.licenseType || '—'}</TableCell><TableCell>{row.startDate ? format(row.startDate, 'MMM d, yyyy') : '—'}</TableCell><TableCell>{row.expiryDate ? format(row.expiryDate, 'MMM d, yyyy') : '—'}</TableCell><TableCell>{row.quantity ?? '—'}</TableCell><TableCell>{row.invoiceValue ?? '—'}</TableCell><TableCell><Badge variant={statusVariant(row.status)}>{row.status}</Badge></TableCell><TableCell className="min-w-64 text-sm">{row.reason}</TableCell></TableRow>)}</TableBody></Table></div></>}
      <div className="flex flex-wrap justify-between gap-2"><div>{step === 'complete' && totals.Duplicate + totals.Invalid + totals['Missing Information'] + totals.Failed > 0 && <Button variant="outline" onClick={downloadErrorReport}><Download />Download Error Report</Button>}</div><div className="flex gap-2"><Button variant="outline" onClick={() => setOpen(false)} disabled={isImporting}>Close</Button>{step === 'mapping' && <Button onClick={buildPreview}>Review Import Preview</Button>}{step === 'preview' && <Button onClick={() => void handleImport()} disabled={isImporting || totals['Ready to Import'] === 0}>{isImporting ? 'Importing…' : `Import ${totals['Ready to Import']} Ready Rows`}</Button>}</div></div>
    </DialogContent>
  </Dialog>;
}