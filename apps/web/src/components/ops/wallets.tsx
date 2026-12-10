'use client';

import { useCallback, useState } from 'react';
import type { Database } from '@mosir/shared';
import { createClient } from '@/lib/supabase/client';
import { formatDateTime } from '@/lib/ops/time';
import { usePolling } from './use-polling';

type Wallet = Database['public']['Functions']['list_wallets']['Returns'][number];
const currency = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });

export function Wallets() {
  const [wallets, setWallets] = useState<Wallet[] | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('list_wallets');
    if (error) throw new Error(error.message);
    setWallets(data);
  }, []);
  const loadError = usePolling(load, 3000);

  return (
    <section className="panel mt-6" aria-labelledby="wallets-heading">
      <h2 id="wallets-heading" className="mb-3 text-lg font-semibold">
        Salda mieszkańców
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Konta z operacjami salda. Odświeżanie co 3 sekundy.
      </p>
      {loadError && (
        <p role="alert" className="mb-3 rounded-lg status-alert p-3 text-sm">
          Nie udało się odświeżyć sald: {loadError}
        </p>
      )}
      {wallets === null && !loadError && <p role="status">Ładowanie sald…</p>}
      {wallets?.length === 0 && <p>Brak kont z operacjami salda.</p>}
      {!!wallets?.length && (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">
              Salda mieszkańców. Ostatnia operacja w strefie Europe/Warsaw.
            </caption>
            <thead className="bg-muted">
              <tr>
                {['E-mail', 'Nazwa', 'Saldo', 'Ostatnia operacja (Warszawa)'].map((heading) => (
                  <th key={heading} scope="col" className="px-4 py-3 font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {wallets.map((wallet) => (
                <tr key={wallet.user_id} className="border-t">
                  <td className="px-4 py-3">{wallet.email || '—'}</td>
                  <td className="px-4 py-3">{wallet.display_name || '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">
                    {currency.format(wallet.balance_pln)}
                  </td>
                  <td className="px-4 py-3">
                    {wallet.last_tx_at ? formatDateTime(wallet.last_tx_at) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
