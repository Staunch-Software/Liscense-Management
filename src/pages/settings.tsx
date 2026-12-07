import { useMemo, useState } from 'react';
import { Database, FileSpreadsheet, Mail, RefreshCw, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCustomerList } from '@/generated/hooks/use-customer';
import { useLicenseRenewalList } from '@/generated/hooks/use-license-renewal';
import { useLicenseList } from '@/generated/hooks/use-license';
import { useNotificationHistoryList } from '@/generated/hooks/use-notification-history';
import { useProductList } from '@/generated/hooks/use-product';
import { defaultAppSettings, type AppSettings, type LicenseDefaultFilter, type MonthlyReportCurrency, type NotificationDefaultFilter, useAppSettings } from '@/lib/app-settings';
import { buildMonthlyRenewalReport } from '@/lib/monthly-renewal-report';

const SettingToggle = ({ label, description, checked, onCheckedChange }: { label: string; description: string; checked: boolean; onCheckedChange: (checked: boolean) => void }) => (
  <div className="flex items-center justify-between gap-6 rounded-md border bg-card p-3 text-card-foreground">
    <div><Label className="font-medium">{label}</Label><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
    <Switch checked={checked} onCheckedChange={onCheckedChange} />
  </div>
);

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { settings, setSettings } = useAppSettings();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const licenses = useLicenseList({ filter: 'statecode eq 0' });
  const renewals = useLicenseRenewalList();
  const customers = useCustomerList();
  const products = useProductList();
  const notifications = useNotificationHistoryList();
  const connected = !licenses.isError && !renewals.isError && !customers.isError && !products.isError && !notifications.isError;
  const reportPreview = useMemo(() => buildMonthlyRenewalReport(licenses.data ?? [], renewals.data ?? [], new Date(), draft.monthlyReportCurrency), [licenses.data, renewals.data, draft.monthlyReportCurrency]);
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => setDraft((current: AppSettings) => ({ ...current, [key]: value }));

  const save = () => {
    const recipient = draft.monthlyReportRecipient.trim();
    if (draft.monthlyReportsEnabled && !/^\S+@\S+\.\S+$/.test(recipient)) {
      toast.error('Enter a valid recipient email before enabling monthly reports.');
      return;
    }
    setSettings({ ...draft, monthlyReportRecipient: recipient });
    if (draft.showSuccessMessages) toast.success('Settings saved');
  };

  const refreshData = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['license-list'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-list'] }),
        queryClient.invalidateQueries({ queryKey: ['product-list'] }),
        queryClient.invalidateQueries({ queryKey: ['notificationHistory-list'] }),
        queryClient.invalidateQueries({ queryKey: ['licenseRenewal-list'] }),
      ]);
      toast.success('Dataverse data refreshed');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Data could not be refreshed');
    } finally {
      setIsRefreshing(false);
    }
  };

  const reset = () => {
    setDraft(defaultAppSettings);
    setSettings(defaultAppSettings);
    toast.success('Application settings reset');
  };

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between"><div></div><Button onClick={save}>Save Settings</Button></div>
    <div className="grid gap-5 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>Notification Settings</CardTitle><CardDescription>Choose how login expiry alerts appear.</CardDescription></CardHeader><CardContent className="space-y-4"><SettingToggle label="Automatic login expiry alerts" description="Show an alert after signing in when licenses are near expiry." checked={draft.expiryAlertsEnabled} onCheckedChange={(checked: boolean) => update('expiryAlertsEnabled', checked)} /><div className="space-y-2"><Label>Alert threshold</Label><Select value={String(draft.alertThresholdDays)} onValueChange={(value: string) => update('alertThresholdDays', Number(value) as 7 | 15 | 30)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['7','15','30'].map((value: string) => <SelectItem key={value} value={value}>{value} days</SelectItem>)}</SelectContent></Select></div></CardContent></Card>
      <Card><CardHeader><CardTitle>Refresh Settings</CardTitle><CardDescription>Notification data refresh schedule.</CardDescription></CardHeader><CardContent className="space-y-4"><div className="rounded-md bg-muted p-3 text-muted-foreground"><p className="font-medium text-foreground">Automatic refresh: Every 5 hours</p><p className="mt-1 text-sm">The interval remains fixed when automatic refresh is enabled.</p></div><SettingToggle label="Automatic refresh" description="Refresh notification monitoring every five hours." checked={draft.automaticRefreshEnabled} onCheckedChange={(checked: boolean) => update('automaticRefreshEnabled', checked)} /></CardContent></Card>
      <Card className="xl:col-span-2"><CardHeader><CardTitle className="flex items-center gap-2"><Mail className="size-5" />Monthly Renewal Report Email</CardTitle><CardDescription>Configure the report payload for a Power Automate scheduled cloud flow. Saving or previewing does not send email.</CardDescription></CardHeader><CardContent className="space-y-5"><SettingToggle label="Enable monthly reports" description="Makes this browser configuration ready for the scheduled flow after the same settings are configured in Power Automate." checked={draft.monthlyReportsEnabled} onCheckedChange={(checked: boolean) => update('monthlyReportsEnabled', checked)} /><div className="grid gap-4 md:grid-cols-3"><div className="space-y-2"><Label htmlFor="monthly-report-recipient">Recipient Email</Label><Input id="monthly-report-recipient" type="email" placeholder="purchase-team@example.com" value={draft.monthlyReportRecipient} onChange={(event: React.ChangeEvent<HTMLInputElement>) => update('monthlyReportRecipient', event.target.value)} /></div><div className="space-y-2"><Label>Report Day</Label><Select value={String(draft.monthlyReportDay)} onValueChange={(value: string) => update('monthlyReportDay', Number(value))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: 28 }, (_value: unknown, index: number) => String(index + 1)).map((value: string) => <SelectItem key={value} value={value}>Day {value}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Report Currency</Label><Select value={draft.monthlyReportCurrency} onValueChange={(value: MonthlyReportCurrency) => update('monthlyReportCurrency', value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All currencies</SelectItem><SelectItem value="INR">INR</SelectItem><SelectItem value="USD">USD</SelectItem><SelectItem value="SGD">SGD</SelectItem></SelectContent></Select></div></div><div className="rounded-md border bg-card p-4 text-card-foreground"><p className="font-medium">Power Automate flow contract</p><p className="mt-1 text-sm text-muted-foreground">Use a monthly Recurrence trigger on the configured day. Read active rows from crcce_license and report-month rows from crcce_licenserenewal. Before sending, query crcce_notificationhistory by deduplication key <span className="font-medium text-foreground">{reportPreview.deduplicationKey}</span>. Send only when no Sent row exists; after the email action confirms success, create one history row with notification_history1, deduplication_key, recipient_email, sent_at, and delivery_status = Sent. Record Failed only when the email action returns a failure.</p></div><div><h3 className="font-medium">Current month preview — {reportPreview.reportMonth}</h3><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">{[{ label: 'Active Licenses', value: reportPreview.totalActiveLicenses }, { label: 'Expiring in 30 Days', value: reportPreview.expiringNext30Days }, { label: 'Renewals', value: reportPreview.totalRenewals }, { label: 'Expired', value: reportPreview.expiredLicenses }, { label: 'Renewal Revenue', value: reportPreview.totalRenewalRevenue.toLocaleString() }, { label: 'Currency Revenue', value: `₹${reportPreview.currencyRevenue.INR.toLocaleString('en-IN')} · $${reportPreview.currencyRevenue.USD.toLocaleString('en-US')} · S$${reportPreview.currencyRevenue.SGD.toLocaleString('en-US')}` }].map((item: { label: string; value: string | number }) => <div key={item.label} className="rounded-md bg-muted p-3 text-muted-foreground"><p className="text-sm">{item.label}</p><p className="mt-1 font-semibold text-foreground">{item.value}</p></div>)}</div><h4 className="mt-5 font-medium">Renewal Summary</h4>{reportPreview.rows.length === 0 ? <p className="mt-2 text-sm font-medium">No renewals recorded during this period.</p> : <div className="mt-3 overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Customer Name</TableHead><TableHead>Product</TableHead><TableHead>Expiry Date</TableHead><TableHead>Renewal Status</TableHead><TableHead className="text-right">Renewal Revenue</TableHead></TableRow></TableHeader><TableBody>{reportPreview.rows.map((row) => <TableRow key={row.id}><TableCell>{row.customer}</TableCell><TableCell>{row.product}</TableCell><TableCell>{row.expiryDate ? format(new Date(row.expiryDate), 'MMM d, yyyy') : '—'}</TableCell><TableCell>{row.renewalStatus}</TableCell><TableCell className="text-right">{row.currency ?? '—'} {row.renewalRevenue.toLocaleString()}</TableCell></TableRow>)}</TableBody></Table></div>}<h4 className="mt-5 font-medium">Upcoming Expiries</h4>{reportPreview.upcomingExpiries.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No licenses expire in the next 30 days.</p> : <div className="mt-3 overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Customer Name</TableHead><TableHead>Product</TableHead><TableHead>Expiry Date</TableHead><TableHead>Renewal Status</TableHead></TableRow></TableHeader><TableBody>{reportPreview.upcomingExpiries.map((row) => <TableRow key={row.id}><TableCell>{row.customer}</TableCell><TableCell>{row.product}</TableCell><TableCell>{format(new Date(row.expiryDate), 'MMM d, yyyy')}</TableCell><TableCell>{row.renewalStatus}</TableCell></TableRow>)}</TableBody></Table></div>}</div></CardContent></Card>
      <Card><CardHeader><CardTitle>Display Settings</CardTitle><CardDescription>Set the initial views used on list pages.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Default license filter</Label><Select value={draft.defaultLicenseFilter} onValueChange={(value: LicenseDefaultFilter) => update('defaultLicenseFilter', value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Licenses</SelectItem><SelectItem value="active">Active Licenses</SelectItem><SelectItem value="expiring">Expiring Soon</SelectItem><SelectItem value="expired">Expired</SelectItem></SelectContent></Select></div><div className="space-y-2"><Label>Default notification filter</Label><Select value={draft.defaultNotificationFilter} onValueChange={(value: NotificationDefaultFilter) => update('defaultNotificationFilter', value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="upcoming">All Upcoming Licenses</SelectItem><SelectItem value="30">30 Days</SelectItem><SelectItem value="15">15 Days</SelectItem><SelectItem value="7">7 Days</SelectItem><SelectItem value="expired">Expired</SelectItem></SelectContent></Select></div></CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Database className="size-5" />Data Settings</CardTitle><CardDescription>Read-only Dataverse status and record totals.</CardDescription></CardHeader><CardContent className="space-y-4"><div className="flex items-center justify-between rounded-md border p-3"><span className="font-medium">Dataverse connection</span><Badge variant={connected ? 'default' : 'destructive'}>{connected ? 'Connected' : 'Not Connected'}</Badge></div><dl className="grid grid-cols-2 gap-3 text-sm">{([{ label: 'License records', value: licenses.data?.length ?? 0 }, { label: 'Customer records', value: customers.data?.length ?? 0 }, { label: 'Product records', value: products.data?.length ?? 0 }, { label: 'Notification records', value: notifications.data?.length ?? 0 }]).map((item: { label: string; value: number }) => <div key={item.label} className="rounded-md bg-muted p-3 text-muted-foreground"><dt>{item.label}</dt><dd className="mt-1 text-lg font-semibold text-foreground">{item.value}</dd></div>)}</dl><Button variant="outline" onClick={() => void refreshData()} disabled={isRefreshing}><RefreshCw className={isRefreshing ? 'animate-spin' : ''} />{isRefreshing ? 'Refreshing…' : 'Refresh Data'}</Button></CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><FileSpreadsheet className="size-5" />Import Settings</CardTitle><CardDescription>Preferences for license spreadsheet imports.</CardDescription></CardHeader><CardContent className="space-y-4"><div className="flex gap-2"><Badge variant="secondary">XLSX</Badge><Badge variant="secondary">XLS</Badge><Badge variant="secondary">CSV</Badge></div><SettingToggle label="Automatic Column Mapping" description="Match common spreadsheet headings to License Control fields." checked={draft.automaticColumnMapping} onCheckedChange={(checked: boolean) => update('automaticColumnMapping', checked)} /></CardContent></Card>
      <Card><CardHeader><CardTitle>User Preferences</CardTitle><CardDescription>Choose confirmations, messages, and data warnings.</CardDescription></CardHeader><CardContent className="space-y-3"><SettingToggle label="Confirm before deleting licenses" description="Ask for confirmation before selected records are deleted." checked={draft.confirmLicenseDeletion} onCheckedChange={(checked: boolean) => update('confirmLicenseDeletion', checked)} /><SettingToggle label="Show success messages after saving" description="Confirm successful settings and license changes." checked={draft.showSuccessMessages} onCheckedChange={(checked: boolean) => update('showSuccessMessages', checked)} /><SettingToggle label="Warn for missing license information" description="Highlight licenses and forms with required information missing." checked={draft.warnMissingLicenseInformation} onCheckedChange={(checked: boolean) => update('warnMissingLicenseInformation', checked)} /></CardContent></Card>
    </div>
    <Card className="border-destructive"><CardHeader><CardTitle>Reset</CardTitle><CardDescription>Restore application preferences only. Dataverse records are never changed.</CardDescription></CardHeader><CardContent><AlertDialog><AlertDialogTrigger asChild><Button variant="destructive"><RotateCcw />Reset Settings</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Reset settings?</AlertDialogTitle><AlertDialogDescription>Reset all application settings to default?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={reset}>Reset Settings</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></CardContent></Card>
  </div>;
}
