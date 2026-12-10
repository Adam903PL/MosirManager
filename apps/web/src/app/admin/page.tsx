import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Dispatcher } from '@/components/ops/dispatcher';
import { OpsShell } from '@/components/ops/ops-shell';
import { SuperAdminGate } from '@/components/ops/super-admin-gate';

export const metadata: Metadata = { title: 'Sterownia obiektów – MosirManager' };

export default function AdminDashboardPage() {
  return (
    <OpsShell
      title="Sterownia obiektów MOSiR"
      subtitle="Obiekty, zamki, alerty i zdarzenia – odświeżanie co 3 s"
    >
      <Suspense fallback={<p className="text-muted-foreground">Sprawdzam uprawnienia…</p>}>
        <SuperAdminGate>
          <Dispatcher />
        </SuperAdminGate>
      </Suspense>
    </OpsShell>
  );
}
