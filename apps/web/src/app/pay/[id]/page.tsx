import { notFound } from 'next/navigation';
import { io } from 'next/cache';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { periodBounds, warsawDate } from '@/lib/booking-format';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { PaymentActions } from './payment-actions';

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await io();
  const admin = createAdminClient();
  const { data: payment, error } = await admin
    .from('payments')
    .select('id, amount_pln, status, calendar_entries(period, expires_at, facilities(name))')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error('Nie udało się pobrać płatności. Odśwież stronę.');
  if (!payment) notFound();
  const entry = payment.calendar_entries;
  const period = periodBounds(entry?.period);
  const labels = {
    PENDING: 'Oczekuje na płatność',
    PAID: 'Opłacone – wróć do aplikacji po kod',
    EXPIRED: 'Rezerwacja wygasła',
    REFUNDED: 'Rezerwacja wygasła, płatność zwrócona',
  };
  return (
    <Card className="mx-auto my-6 max-w-lg gap-6 rounded-2xl pt-0 shadow-sm">
      <CardHeader className="deskhead gap-3 p-6">
        <span className="status-pill w-fit bg-accent text-accent-foreground">
          Bramka demonstracyjna
        </span>
        <CardTitle className="text-2xl font-bold">Płatność za rezerwację</CardTitle>
        <CardDescription className="text-primary-foreground">
          Demonstracyjna bramka MOSiR – bez pobierania pieniędzy.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 px-6 pb-3">
        <h1 className="text-xl font-semibold">{entry?.facilities?.name || 'Rezerwacja obiektu'}</h1>
        {period && (
          <p>
            {warsawDate(period[0])} – {warsawDate(period[1])}
          </p>
        )}
        <p className="border-y border-dashed py-5 text-4xl font-bold tabular-nums">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Do zapłaty
          </span>
          {new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(
            payment.amount_pln,
          )}
        </p>
        {entry?.expires_at && (
          <p className="text-sm text-muted-foreground">
            Termin płatności: {warsawDate(entry.expires_at)} (Europe/Warsaw)
          </p>
        )}
        {payment.status === 'PENDING' ? (
          <PaymentActions id={id} />
        ) : (
          <p
            role="status"
            className={`rounded-lg p-4 font-semibold ${payment.status === 'PAID' ? 'status-free' : 'status-pending'}`}
          >
            {labels[payment.status]}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
