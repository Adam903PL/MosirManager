import { Suspense } from 'react';
import { OpsShell } from '@/components/ops/ops-shell';
import { SuperAdminGate } from '@/components/ops/super-admin-gate';
import { Reservations } from './reservations';

export default function ReservationsPage() {
  return (
    <OpsShell title="Rezerwacje" subtitle="Rezerwacje wszystkich obiektów, anulowanie i zwroty">
      <Suspense fallback={<p>Sprawdzam uprawnienia…</p>}>
        <SuperAdminGate>
          <Reservations />
        </SuperAdminGate>
      </Suspense>
    </OpsShell>
  );
}
