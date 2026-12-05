import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { FileUp, Pencil, Plus, Search, Trash2 } from 'lucide-react';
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
import { ProductImportDialog } from '@/components/product-import-dialog';
import { useLicenseList } from '@/generated/hooks/use-license';
import { useCreateProduct, useDeleteProduct, useProductList, useUpdateProduct } from '@/generated/hooks/use-product';
import type { License } from '@/generated/models/license-model';
import type { Product } from '@/generated/models/product-model';

type ProductForm = { productName: string; licenseType: string; publisher: string };
const emptyForm: ProductForm = { productName: '', licenseType: '', publisher: '' };

export default function ProductsPage() {
  const { data: products = [], isLoading, isError } = useProductList();
  const { data: licenses = [] } = useLicenseList();
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();
  const deleteProduct = useDeleteProduct();
  const [query, setQuery] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const filtered = useMemo(() => products.filter((product: Product) => `${product.productName} ${product.licenseType ?? ''} ${product.publisher ?? ''}`.toLowerCase().includes(query.toLowerCase())), [products, query]);
  const busy = createProduct.isPending || updateProduct.isPending || deleteProduct.isPending;
  const selectedCount = selectedIds.size;
  const allVisibleSelected = filtered.length > 0 && filtered.every((product: Product) => selectedIds.has(product.id));
  const openCreate = () => { setEditing(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (product: Product) => { setEditing(product); setForm({ productName: product.productName, licenseType: product.licenseType ?? '', publisher: product.publisher ?? '' }); setOpen(true); };
  const setField = (field: keyof ProductForm, value: string) => setForm((current: ProductForm) => ({ ...current, [field]: value }));
  const toggleProduct = (id: string, checked: boolean) => setSelectedIds((current: Set<string>) => { const next = new Set(current); if (checked) next.add(id); else next.delete(id); return next; });
  const toggleVisible = (checked: boolean) => setSelectedIds((current: Set<string>) => { const next = new Set(current); filtered.forEach((product: Product) => { if (checked) next.add(product.id); else next.delete(product.id); }); return next; });
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!form.productName.trim()) { toast.error('Product Name is required.'); return; } try { const payload = { productName: form.productName.trim(), licenseType: form.licenseType.trim() || undefined, publisher: form.publisher.trim() || undefined }; if (editing) await updateProduct.mutateAsync({ id: editing.id, changedFields: payload }); else await createProduct.mutateAsync(payload); toast.success(editing ? 'Product updated.' : 'Product added.'); setOpen(false); } catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'Product could not be saved.'); } };
  const confirmDelete = async () => {
    const selectedProducts = products.filter((product: Product) => selectedIds.has(product.id));
    const linkedIds = new Set(licenses.filter((license: License) => license.product?.id).map((license: License) => license.product?.id as string));
    const deletable = selectedProducts.filter((product: Product) => !linkedIds.has(product.id));
    const blocked = selectedProducts.filter((product: Product) => linkedIds.has(product.id));
    let deleted = 0;
    const failures: string[] = [];
    for (const product of deletable) {
      try { await deleteProduct.mutateAsync(product.id); deleted += 1; }
      catch (error: unknown) { failures.push(`${product.productName}: ${error instanceof Error ? error.message : 'Deletion failed.'}`); }
    }
    setSelectedIds((current: Set<string>) => { const next = new Set(current); deletable.forEach((product: Product) => { if (!failures.some((failure: string) => failure.startsWith(`${product.productName}:`))) next.delete(product.id); }); return next; });
    setDeleteOpen(false);
    if (deleted > 0) toast.success(`${deleted} ${deleted === 1 ? 'Product' : 'Products'} deleted.`);
    if (blocked.length > 0) toast.error('This Product is linked to existing Licenses and cannot be deleted.', { description: blocked.map((product: Product) => product.productName).join(', ') });
    if (failures.length > 0) toast.error('Some Products could not be deleted.', { description: failures.join(' | ') });
  };

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between"><div className="min-w-0"></div><div className="flex w-full flex-wrap gap-2 sm:w-auto"><Button className="max-sm:flex-1" variant="destructive" disabled={selectedCount === 0 || busy} onClick={() => setDeleteOpen(true)}><Trash2 />{selectedCount === 1 ? 'Delete 1 Product' : `Delete ${selectedCount} Products`}</Button><Button className="max-sm:flex-1" variant="outline" onClick={() => setImportOpen(true)}><FileUp />Import Products</Button><Button className="max-sm:flex-1" onClick={openCreate}><Plus />Add Product</Button></div></div>
    <div className="relative w-full max-w-md"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search products" value={query} onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} /></div>
    {isError && <div className="rounded-md bg-destructive p-4 text-destructive-foreground">Products could not be loaded from Dataverse.</div>}
    <Card className="min-w-0 overflow-hidden"><CardContent className="p-0">
      <div className="desktop-table"><Table><TableHeader><TableRow><TableHead className="w-12"><Checkbox checked={allVisibleSelected} onCheckedChange={(checked: boolean | 'indeterminate') => toggleVisible(checked === true)} aria-label="Select all visible products" /></TableHead><TableHead>Product Name</TableHead><TableHead>License Type</TableHead><TableHead>Publisher</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((product: Product) => <TableRow key={product.id} data-state={selectedIds.has(product.id) ? 'selected' : undefined}><TableCell><Checkbox checked={selectedIds.has(product.id)} onCheckedChange={(checked: boolean | 'indeterminate') => toggleProduct(product.id, checked === true)} aria-label={`Select ${product.productName}`} /></TableCell><TableCell className="min-w-40 font-medium">{product.productName}</TableCell><TableCell className="min-w-36">{product.licenseType ?? '—'}</TableCell><TableCell className="min-w-36">{product.publisher ?? '—'}</TableCell><TableCell className="min-w-32 text-right"><div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => openEdit(product)}><Pencil />Edit</Button><Button variant="ghost" size="icon-sm" aria-label={`Delete ${product.productName}`} onClick={() => { setSelectedIds(new Set([product.id])); setDeleteOpen(true); }}><Trash2 /></Button></div></TableCell></TableRow>)}</TableBody></Table></div>
      <div className="mobile-record-list">{filtered.map((product: Product) => <article key={product.id} className="mobile-record-card"><div className="mb-3 flex items-start gap-3"><Checkbox checked={selectedIds.has(product.id)} onCheckedChange={(checked: boolean | 'indeterminate') => toggleProduct(product.id, checked === true)} aria-label={`Select ${product.productName}`} /><p className="min-w-0 flex-1 font-semibold break-words">{product.productName}</p></div><div className="mobile-record-grid"><div><span className="mobile-record-label">License Type</span><span className="mobile-record-value">{product.licenseType ?? '—'}</span></div><div><span className="mobile-record-label">Publisher</span><span className="mobile-record-value">{product.publisher ?? '—'}</span></div><div className="flex flex-wrap gap-2 pt-1"><Button variant="outline" size="sm" onClick={() => openEdit(product)}><Pencil />Edit</Button><Button variant="destructive" size="icon-sm" aria-label={`Delete ${product.productName}`} onClick={() => { setSelectedIds(new Set([product.id])); setDeleteOpen(true); }}><Trash2 /></Button></div></div></article>)}</div>
      {!isLoading && filtered.length === 0 && <div className="p-10 text-center"><p className="font-medium">No matching products</p><p className="mt-1 text-sm text-muted-foreground">Add a product or adjust your search.</p></div>}
    <ProductImportDialog open={importOpen} onOpenChange={setImportOpen} existingProducts={products} />
    </CardContent></Card>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{editing ? 'Edit Product' : 'Add Product'}</DialogTitle><DialogDescription>Save product information directly to Dataverse.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={submit}><div className="space-y-2"><Label htmlFor="product-name">Product Name</Label><Input id="product-name" value={form.productName} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('productName', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="license-type">License Type</Label><Input id="license-type" value={form.licenseType} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('licenseType', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="publisher">Publisher</Label><Input id="publisher" value={form.publisher} onChange={(event: ChangeEvent<HTMLInputElement>) => setField('publisher', event.target.value)} /></div><DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save Product'}</Button></DialogFooter></form></DialogContent></Dialog>
    <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{selectedCount === 1 ? 'Delete this record?' : `Delete ${selectedCount} selected products?`}</AlertDialogTitle><AlertDialogDescription>This action cannot be undone. Products associated with existing licenses or renewals cannot be deleted.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
