'use client';

import { useCallback, useState } from 'react';
import type { Database } from '@mosir/shared';
import { createClient } from '@/lib/supabase/client';
import { periodBounds, warsawDate } from '@/lib/booking-format';
import { usePolling } from '@/components/ops/use-polling';
import { Button } from '@/components/ui/button';

type Status = Database['public']['Enums']['entry_status'];
type Reservation = {
  id: string;
  period: unknown;
  status: Status;
  people_count: number | null;
  facility: { name: string } | null;
  organizer: { display_name: string | null } | null;
  payments: {
    amount_pln: number;
    status: Database['public']['Enums']['payment_status'];
    provider_tx_id: string | null;
  }[];
};
const labels: Record<Status, string> = {
  ACTIVE: 'Aktywna',
  PENDING: 'Oczekuje na płatność',
  PAID: 'Opłacona',
  EXPIRED: 'Wygasła',
  CANCELLED: 'Anulowana',
  TO_RESCHEDULE: 'Do zmiany terminu',
  REFUNDED: 'Zwrócona',
};
const statuses: Status[] = ['PENDING', 'PAID', 'EXPIRED', 'CANCELLED', 'TO_RESCHEDULE', 'REFUNDED'];
const cancellable = new Set<Status>(['PENDING', 'PAID', 'TO_RESCHEDULE']);
const pageSize = 50;

export function Reservations() {
  const [filter, setFilter] = useState<Status | ''>('');
  const [page, setPage] = useState(0);
  const [snapshot, setSnapshot] = useState<{ rows: Reservation[]; count: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const supabase = createClient();
    const expired = await supabase.rpc('expire_pending');
    if (expired.error) throw new Error(expired.error.message);
    let query = supabase
      .from('calendar_entries')
      .select(
        'id, period, status, people_count, facility:facilities(name), organizer:profiles!calendar_entries_organizer_id_fkey(display_name), payments(amount_pln, status, provider_tx_id)',
        { count: 'exact' },
      )
      .eq('kind', 'RESERVATION')
      .order('created_at', { ascending: false })
      .order('id')
      .range(page * pageSize, (page + 1) * pageSize - 1);
    if (filter) query = query.eq('status', filter);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    setSnapshot({ rows: data, count: count || 0 });
  }, [filter, page]);
  const loadError = usePolling(load, 3000);

  async function cancel(reservation: Reservation) {
    const paid = reservation.payments.some((payment) => payment.status === 'PAID');
    if (
      !window.confirm(
        paid
          ? 'Anulować rezerwację, unieważnić kod i zwrócić opłatę?'
          : 'Anulować rezerwację i unieważnić kod?',
      )
    )
      return;
    setBusy(reservation.id);
    setNotice(null);
    try {
      const { error } = await createClient().rpc('cancel_reservation', {
        p_entry_id: reservation.id,
      });
      if (error) throw new Error(error.message);
      setNotice({
        error: false,
        text: paid
          ? 'Rezerwacja anulowana. Płatność zwrócona, kod unieważniony.'
          : 'Rezerwacja anulowana.',
      });
      await load();
    } catch (error) {
      setNotice({
        error: true,
        text: error instanceof Error ? error.message : 'Nie udało się anulować rezerwacji.',
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="panel flex flex-wrap items-center gap-3">
        <label htmlFor="reservation-status" className="text-sm font-medium">
          Status rezerwacji
        </label>
        <select
          id="reservation-status"
          className="ops-field"
          value={filter}
          onChange={(event) => {
            setSnapshot(null);
            setFilter(event.target.value as Status | '');
            setPage(0);
          }}
        >
          <option value="">Wszystkie statusy</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {labels[status]}
            </option>
          ))}
        </select>
        {snapshot && (
          <span className="text-sm text-muted-foreground">Łącznie: {snapshot.count}</span>
        )}
      </div>
      {(loadError || notice) && (
        <p
          role={loadError || notice?.error ? 'alert' : 'status'}
          className="rounded-lg border p-3 text-sm"
        >
          {loadError || notice?.text}
        </p>
      )}
      {!snapshot && !loadError && <p role="status">Ładowanie rezerwacji…</p>}
      {snapshot?.rows.length === 0 && <p>Brak rezerwacji dla wybranego statusu.</p>}
      {!!snapshot?.rows.length && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[800px] text-left text-sm">
            <caption className="sr-only">
              Rezerwacje obiektów. Terminy w strefie Europe/Warsaw.
            </caption>
            <thead className="bg-muted">
              <tr>
                {[
                  'Obiekt / organizator',
                  'Termin (Warszawa)',
                  'Osoby',
                  'Status',
                  'Płatność',
                  'Akcje',
                ].map((heading) => (
                  <th key={heading} scope="col" className="px-4 py-3 font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {snapshot.rows.map((reservation) => {
                const bounds = periodBounds(reservation.period);
                return (
                  <tr key={reservation.id} className="border-t align-top hover:bg-muted/70">
                    <td className="px-4 py-4">
                      <p className="font-medium">{reservation.facility?.name || 'Obiekt'}</p>
                      <p className="text-muted-foreground">
                        {reservation.organizer?.display_name || 'Organizator'}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        {reservation.id.slice(0, 8)}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      {bounds ? (
                        <>
                          {warsawDate(bounds[0])}
                          <br />
                          do {warsawDate(bounds[1])}
                        </>
                      ) : (
                        'Brak terminu'
                      )}
                    </td>
                    <td className="px-4 py-4">{reservation.people_count ?? '—'}</td>
                    <td className="px-4 py-4">
                      <span
                        className={`status-pill ${reservation.status === 'PAID' ? 'status-paid' : reservation.status === 'PENDING' ? 'status-pending' : reservation.status === 'TO_RESCHEDULE' ? 'status-alert' : 'status-neutral'}`}
                      >
                        {labels[reservation.status]}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      {reservation.payments.map((payment, index) => (
                        <p key={index}>
                          {payment.amount_pln.toLocaleString('pl-PL', {
                            style: 'currency',
                            currency: 'PLN',
                          })}{' '}
                          ·{' '}
                          {payment.status === 'REFUNDED'
                            ? 'Zwrócona'
                            : payment.status === 'PAID'
                              ? 'Opłacona'
                              : payment.status === 'EXPIRED'
                                ? 'Wygasła'
                                : 'Oczekuje'}
                          {payment.provider_tx_id?.startsWith('wallet-')
                            ? ' · Saldo'
                            : payment.provider_tx_id?.startsWith('card-')
                              ? ' · Karta demo'
                              : ''}
                        </p>
                      ))}
                    </td>
                    <td className="px-4 py-4">
                      {cancellable.has(reservation.status) && (
                        <Button
                          variant="destructive"
                          disabled={busy !== null}
                          onClick={() => void cancel(reservation)}
                        >
                          {busy === reservation.id ? 'Anuluję…' : 'Anuluj'}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <nav aria-label="Strony rezerwacji" className="flex items-center gap-3">
        <Button
          variant="outline"
          disabled={page === 0}
          onClick={() => {
            setSnapshot(null);
            setPage((value) => value - 1);
          }}
        >
          Poprzednia
        </Button>
        <span className="text-sm">Strona {page + 1}</span>
        <Button
          variant="outline"
          disabled={!snapshot || (page + 1) * pageSize >= snapshot.count}
          onClick={() => {
            setSnapshot(null);
            setPage((value) => value + 1);
          }}
        >
          Następna
        </Button>
      </nav>
    </div>
  );
}
