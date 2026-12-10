import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OpsShell } from '@/components/ops/ops-shell';
import { Simulator } from '@/components/ops/simulator';
import { SuperAdminGate } from '@/components/ops/super-admin-gate';

export const metadata: Metadata = { title: 'Symulator urządzeń – MosirManager' };

export default function SimulatorPage() {
  return (
    <OpsShell
      title="Symulator urządzeń"
      subtitle="Zamki, kłódki i czujniki obiektów – narzędzie demo MOSiR"
    >
      <Suspense fallback={<p className="text-zinc-500">Sprawdzam uprawnienia…</p>}>
        <SuperAdminGate>
          <Simulator />
        </SuperAdminGate>
      </Suspense>
    </OpsShell>
  );
}
