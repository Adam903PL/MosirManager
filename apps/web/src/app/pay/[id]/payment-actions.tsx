'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function PaymentActions({ id }: { id: string }) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [finished, setFinished] = useState(false);
  async function pay() {
    setPending(true);
    setMessage('');
    try {
      const response = await fetch(`/api/payments/${id}/confirm`, { method: 'POST' });
      const data: { status?: string; error?: string } = await response.json();
      if (!response.ok) throw new Error(data.error || 'Nie udało się potwierdzić płatności.');
      if (data.status !== 'PAID' && data.status !== 'REFUNDED')
        throw new Error('Nieznany wynik płatności.');
      setFinished(true);
      setMessage(
        data.status === 'PAID'
          ? 'Opłacone – wróć do aplikacji po kod'
          : 'Rezerwacja wygasła, płatność zwrócona',
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Błąd połączenia. Spróbuj ponownie.');
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      {message && (
        <Alert>
          <AlertDescription aria-live="polite">{message}</AlertDescription>
        </Alert>
      )}
      {!finished && (
        <div className="flex gap-3">
          <Button className="h-12 flex-1 text-base" disabled={pending} onClick={pay}>
            {pending ? 'Potwierdzanie…' : 'Zapłać'}
          </Button>
          <Button
            variant="outline"
            className="h-12"
            disabled={pending}
            onClick={() => {
              setFinished(true);
              setMessage('Płatność przerwana – rezerwacja wygaśnie po 15 min');
            }}
          >
            Anuluj
          </Button>
        </div>
      )}
    </div>
  );
}
