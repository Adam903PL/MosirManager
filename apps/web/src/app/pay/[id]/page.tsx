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
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle>Płatność za rezerwację</CardTitle>
        <CardDescription>Demonstracyjna bramka MOSiR – bez pobierania pieniędzy.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <h1 className="text-xl font-semibold">{entry?.facilities?.name || 'Rezerwacja obiektu'}</h1>
        {period && (
          <p>
            {warsawDate(period[0])} – {warsawDate(period[1])}
          </p>
        )}
        <p className="text-3xl font-semibold">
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
          <p role="status">{labels[payment.status]}</p>
        )}
      </CardContent>
    </Card>
  );
}
