import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PilotReport } from '@/components/ops/pilot-report';
import { OpsShell } from '@/components/ops/ops-shell';
import { SuperAdminGate } from '@/components/ops/super-admin-gate';

export const metadata: Metadata = { title: 'Raport pilotażu – MosirManager' };

export default function Page() {
  return (
    <OpsShell
      title="Raport pilotażu"
      subtitle="Wykorzystanie szkolnych obiektów – wyniki dla gminy"
    >
      <Suspense fallback={<p>Sprawdzam uprawnienia…</p>}>
        <SuperAdminGate>
          <PilotReport />
        </SuperAdminGate>
      </Suspense>
    </OpsShell>
  );
}
