import { Suspense } from 'react';
import { OpsShell } from '@/components/ops/ops-shell';
import { SuperAdminGate } from '@/components/ops/super-admin-gate';
import { SchoolAdmins } from './school-admins';

export default function AdminsPage() {
  return (
    <OpsShell
      title="Administratorzy szkół"
      subtitle="Zaproszenia, przypisanie szkół i zarządzanie dostępem"
    >
      <Suspense fallback={<p>Sprawdzam uprawnienia…</p>}>
        <SuperAdminGate>
          <SchoolAdmins />
        </SuperAdminGate>
      </Suspense>
    </OpsShell>
  );
}
