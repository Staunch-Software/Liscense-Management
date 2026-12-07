import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Product } from '@/generated/models/product-model';
import { ProductService } from '@/generated/services/product-service';
import { CreateProductSchema } from '@/generated/validators/product-validator';
import { readSpreadsheet, type SpreadsheetCell, type SpreadsheetGrid } from '@/lib/spreadsheet-reader';
import { withTimeout } from '@/lib/with-timeout';

const acceptedExtensions = ['xls', 'xlsx', 'csv'];
const fields = [
  { key: 'productName', label: 'Product Name', required: true, maxLength: 850 },
  { key: 'licenseType', label: 'License Type', required: false, maxLength: 100 },
  { key: 'publisher', label: 'Publisher', required: false, maxLength: 100 },
] as const;
type ProductField = typeof fields[number]['key'];
type ColumnMapping = Record<ProductField, string>;
type ImportRow = { rowNumber: number; values: Record<string, SpreadsheetCell>; product: Omit<Product, 'id'>; errors: string[] };
type ImportFailure = { rowNumber: number; values: Record<string, SpreadsheetCell>; reason: string };
type ImportResult = { total: number; succeeded: number; failures: ImportFailure[] };
const emptyMapping: ColumnMapping = { productName: '', licenseType: '', publisher: '' };
const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
const aliases: Record<ProductField, string[]> = {
  productName: ['productname', 'product', 'name', 'crcceproductname'],
  licenseType: ['licensetype', 'type', 'crccelicensetype'],
  publisher: ['publisher', 'vendor', 'manufacturer', 'crccepublisher'],
};
const cellText = (value: SpreadsheetCell | undefined) => value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value).trim();
const escapeCsv = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
const downloadBlob = (content: BlobPart, type: string, filename: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};
const formatSize = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function ProductImportDialog({ open, onOpenChange, existingProducts }: { open: boolean; onOpenChange: (open: boolean) => void; existingProducts: Product[] }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [headers, setHeaders] = useState<string[]>([]);
  const [sourceRows, setSourceRows] = useState<Array<Record<string, SpreadsheetCell>>>([]);
  const [mapping, setMapping] = useState<ColumnMapping>(emptyMapping);
  const [fileError, setFileError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult>();

  const reset = () => { setFile(undefined); setHeaders([]); setSourceRows([]); setMapping(emptyMapping); setFileError(''); setResult(undefined); if (inputRef.current) inputRef.current.value = ''; };
  const close = (nextOpen: boolean) => { if (!nextOpen && !importing) reset(); onOpenChange(nextOpen); };
  const loadFile = async (selected: File) => {
    const extension = selected.name.toLocaleLowerCase().split('.').pop() ?? '';
    if (!acceptedExtensions.includes(extension)) { reset(); setFileError('Unsupported file. Upload an XLS, XLSX, or CSV file.'); return; }
    setFileError(''); setResult(undefined);
    try {
      const grid: SpreadsheetGrid = await readSpreadsheet(selected);
      const headerRow = (grid[0] ?? []).map((cell: SpreadsheetCell, index: number) => cellText(cell) || `Column ${index + 1}`);
      if (headerRow.length === 0 || grid.length < 2) throw new Error('The first worksheet must contain a header row and at least one data row.');
      const records = grid.slice(1).filter((row: SpreadsheetCell[]) => row.some((cell: SpreadsheetCell) => cellText(cell) !== '')).map((row: SpreadsheetCell[]) => Object.fromEntries(headerRow.map((header: string, index: number) => [header, row[index] ?? null])));
      if (records.length === 0) throw new Error('No product records were found in the first worksheet.');
      const automatic = { ...emptyMapping };
      fields.forEach((field: typeof fields[number]) => { automatic[field.key] = headerRow.find((header: string) => aliases[field.key].includes(normalize(header))) ?? ''; });
      setFile(selected); setHeaders(headerRow); setSourceRows(records); setMapping(automatic);
    } catch (error: unknown) { reset(); setFileError(error instanceof Error ? error.message : 'The file could not be read.'); }
  };
  const handleInput = (event: ChangeEvent<HTMLInputElement>) => { const selected = event.target.files?.[0]; if (selected) void loadFile(selected); };
  const handleDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); const selected = event.dataTransfer.files[0]; if (selected) void loadFile(selected); };

  const rows = useMemo<ImportRow[]>(() => {
    const existingNames = new Set(existingProducts.map((product: Product) => normalize(product.productName)));
    const fileNames = new Map<string, number>();
    return sourceRows.map((values: Record<string, SpreadsheetCell>, index: number) => {
      const product = {
        productName: cellText(values[mapping.productName]),
        licenseType: cellText(values[mapping.licenseType]) || undefined,
        publisher: cellText(values[mapping.publisher]) || undefined,
      };
      const errors: string[] = [];
      if (!mapping.productName) errors.push('Product Name column is not mapped.');
      const parsed = CreateProductSchema.safeParse(product);
      if (!parsed.success) parsed.error.issues.forEach((issue) => errors.push(issue.message));
      fields.forEach((field: typeof fields[number]) => { const value = product[field.key]; if (value && value.length > field.maxLength) errors.push(`${field.label} exceeds ${field.maxLength} characters.`); });
      const key = normalize(product.productName);
      if (key && existingNames.has(key)) errors.push('A Product with this name already exists in Dataverse.');
      if (key) { const count = (fileNames.get(key) ?? 0) + 1; fileNames.set(key, count); if (count > 1) errors.push('Duplicate Product Name in this file.'); }
      return { rowNumber: index + 2, values, product, errors: [...new Set(errors)] };
    });
  }, [existingProducts, mapping, sourceRows]);
  const validRows = rows.filter((row: ImportRow) => row.errors.length === 0);
  const invalidRows = rows.filter((row: ImportRow) => row.errors.length > 0);

  const importProducts = async () => {
    setImporting(true);
    const failures: ImportFailure[] = invalidRows.map((row: ImportRow) => ({ rowNumber: row.rowNumber, values: row.values, reason: row.errors.join(' | ') }));
    let succeeded = 0;
    for (const row of validRows) {
      try {
        await withTimeout(ProductService.create(row.product), 'Saving the product');
        succeeded += 1;
      } catch (error: unknown) {
        failures.push({ rowNumber: row.rowNumber, values: row.values, reason: error instanceof Error ? error.message : 'Dataverse create failed.' });
      }
    }
    await queryClient.invalidateQueries({ queryKey: ['product-list'] });
    setResult({ total: rows.length, succeeded, failures: failures.sort((a: ImportFailure, b: ImportFailure) => a.rowNumber - b.rowNumber) });
    setImporting(false);
    if (succeeded > 0) toast.success(`${succeeded} ${succeeded === 1 ? 'product' : 'products'} imported.`);
    if (failures.length > 0) toast.error(`${failures.length} ${failures.length === 1 ? 'row failed' : 'rows failed'}.`);
  };
  const downloadTemplate = () => {
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Products"><Table><Row><Cell><Data ss:Type="String">Product Name</Data></Cell><Cell><Data ss:Type="String">License Type</Data></Cell><Cell><Data ss:Type="String">Publisher</Data></Cell></Row><Row><Cell><Data ss:Type="String">Example Product</Data></Cell><Cell><Data ss:Type="String">Subscription</Data></Cell><Cell><Data ss:Type="String">Example Publisher</Data></Cell></Row></Table></Worksheet></Workbook>`;
    downloadBlob(xml, 'application/vnd.ms-excel', 'product-import-template.xls');
  };
  const downloadFailures = () => {
    if (!result?.failures.length) return;
    const failureHeaders = ['Row Number', ...headers, 'Error Reason'];
    const lines = result.failures.map((failure: ImportFailure) => [failure.rowNumber, ...headers.map((header: string) => cellText(failure.values[header])), failure.reason]);
    downloadBlob([failureHeaders, ...lines].map((line: Array<string | number>) => line.map(escapeCsv).join(',')).join('\n'), 'text/csv;charset=utf-8', 'failed-product-import-rows.csv');
  };

  return <Dialog open={open} onOpenChange={close}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl"><DialogHeader><DialogTitle>Import Products</DialogTitle><DialogDescription>Upload XLS, XLSX, or CSV data, map columns, validate every row, and create valid Products in Dataverse.</DialogDescription></DialogHeader>
    {!file && <div className={`rounded-lg border-2 border-dashed p-8 text-center ${dragging ? 'border-primary bg-accent text-accent-foreground' : 'border-border bg-muted text-muted-foreground'}`} onDragEnter={(event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(true); }} onDragOver={(event: DragEvent<HTMLDivElement>) => event.preventDefault()} onDragLeave={() => setDragging(false)} onDrop={handleDrop}><Upload className="mx-auto size-8" /><p className="mt-3 font-medium text-foreground">Drag and drop a spreadsheet here</p><p className="mt-1 text-sm">Only .xls, .xlsx, and .csv files are accepted.</p><Input ref={inputRef} type="file" accept=".xls,.xlsx,.csv" className="hidden" onChange={handleInput} /><div className="mt-4 flex flex-wrap justify-center gap-2"><Button type="button" onClick={() => inputRef.current?.click()}>Browse Files</Button><Button type="button" variant="outline" onClick={downloadTemplate}><Download />Download Sample Excel Template</Button></div></div>}
    {fileError && <div className="rounded-md bg-destructive p-3 text-destructive-foreground">{fileError}</div>}
    {file && <><div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3 text-card-foreground"><FileSpreadsheet className="size-5" /><div className="min-w-0 flex-1"><p className="truncate font-medium">{file.name}</p><p className="text-sm text-muted-foreground">{formatSize(file.size)}</p></div><Button type="button" variant="ghost" size="sm" disabled={importing} onClick={reset}><Trash2 />Remove</Button><Button type="button" variant="outline" size="sm" onClick={downloadTemplate}><Download />Sample template</Button></div>
      <section className="space-y-3"><div><h3 className="font-semibold">Column mapping</h3><p className="text-sm text-muted-foreground">Product Name is required. Matching headers are mapped automatically.</p></div><div className="grid gap-3 md:grid-cols-3">{fields.map((field: typeof fields[number]) => <div key={field.key} className="space-y-2"><Label>{field.label}{field.required ? ' *' : ''}</Label><Select value={mapping[field.key] || 'unmapped'} onValueChange={(value: string) => setMapping((current: ColumnMapping) => ({ ...current, [field.key]: value === 'unmapped' ? '' : value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unmapped">Not mapped</SelectItem>{headers.filter((header: string) => Boolean(header)).map((header: string) => <SelectItem key={header} value={header}>{header}</SelectItem>)}</SelectContent></Select></div>)}</div></section>
      <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-md bg-muted p-3 text-muted-foreground"><p className="text-sm">Total records</p><p className="text-xl font-semibold text-foreground">{rows.length}</p></div><div className="rounded-md bg-primary p-3 text-primary-foreground"><p className="text-sm">Valid records</p><p className="text-xl font-semibold">{validRows.length}</p></div><div className={invalidRows.length ? 'rounded-md bg-destructive p-3 text-destructive-foreground' : 'rounded-md bg-secondary p-3 text-secondary-foreground'}><p className="text-sm">Invalid records</p><p className="text-xl font-semibold">{invalidRows.length}</p></div></div>
      <section className="space-y-2"><h3 className="font-semibold">Valid rows</h3><div className="max-h-56 overflow-auto rounded-md border"><Table><TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Product Name</TableHead><TableHead>License Type</TableHead><TableHead>Publisher</TableHead></TableRow></TableHeader><TableBody>{validRows.map((row: ImportRow) => <TableRow key={row.rowNumber}><TableCell>{row.rowNumber}</TableCell><TableCell>{row.product.productName}</TableCell><TableCell>{row.product.licenseType ?? '—'}</TableCell><TableCell>{row.product.publisher ?? '—'}</TableCell></TableRow>)}{validRows.length === 0 && <TableRow><TableCell colSpan={4} className="text-center">No valid rows.</TableCell></TableRow>}</TableBody></Table></div></section>
      <section className="space-y-2"><h3 className="font-semibold">Invalid rows</h3><div className="max-h-56 overflow-auto rounded-md border"><Table><TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Product Name</TableHead><TableHead>Errors</TableHead></TableRow></TableHeader><TableBody>{invalidRows.map((row: ImportRow) => <TableRow key={row.rowNumber}><TableCell>{row.rowNumber}</TableCell><TableCell>{row.product.productName || '—'}</TableCell><TableCell><Badge variant="destructive">{row.errors.join(' | ')}</Badge></TableCell></TableRow>)}{invalidRows.length === 0 && <TableRow><TableCell colSpan={3} className="text-center">No invalid rows.</TableCell></TableRow>}</TableBody></Table></div></section>
    </>}
    {result && <section className="space-y-3 rounded-md border bg-card p-4 text-card-foreground"><h3 className="font-semibold">Import results</h3><div className="grid gap-3 sm:grid-cols-3"><p>Total: <strong>{result.total}</strong></p><p>Successfully imported: <strong>{result.succeeded}</strong></p><p>Failed: <strong>{result.failures.length}</strong></p></div>{result.failures.length > 0 && <><div className="max-h-40 overflow-auto"><Table><TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader><TableBody>{result.failures.map((failure: ImportFailure) => <TableRow key={failure.rowNumber}><TableCell>{failure.rowNumber}</TableCell><TableCell>{failure.reason}</TableCell></TableRow>)}</TableBody></Table></div><Button type="button" variant="outline" onClick={downloadFailures}><Download />Download failed records CSV</Button></>}</section>}
    <DialogFooter><Button type="button" variant="outline" disabled={importing} onClick={() => close(false)}>Close</Button>{file && !result && <Button type="button" disabled={importing || validRows.length === 0} onClick={() => void importProducts()}>{importing ? 'Importing…' : `Import ${validRows.length} Valid Products`}</Button>}</DialogFooter>
  </DialogContent></Dialog>;
}
