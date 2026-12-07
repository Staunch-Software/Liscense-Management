import { RenewalHistory } from '@/components/renewal-history';
import { RenewalSummary } from '@/components/renewal-summary';

export default function RenewalsPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <RenewalSummary />
      <RenewalHistory />
    </div>
  );
}
