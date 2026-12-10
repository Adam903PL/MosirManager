import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Wallets } from '@/components/ops/wallets';
import { OpsShell } from '@/components/ops/ops-shell';
import { SuperAdminGate } from '@/components/ops/super-admin-gate';

export const metadata: Metadata = { title: 'Salda mieszkańców – MosirManager' };

export default function Page() {
  return (
    <OpsShell title="Salda mieszkańców" subtitle="Księga operacji salda mieszkańców">
      <Suspense fallback={<p>Sprawdzam uprawnienia…</p>}>
        <SuperAdminGate>
          <Wallets />
        </SuperAdminGate>
      </Suspense>
    </OpsShell>
  );
}
