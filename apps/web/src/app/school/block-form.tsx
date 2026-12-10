'use client';
import { IsoModel } from '@/components/iso-model';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Database } from '@mosir/shared';
import { createClient } from '@/lib/supabase/client';
import { warsawInstant } from '@/lib/calendar-time';
import { warsawDate } from '@/lib/booking-format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel, FieldGroup } from '@/components/ui/field';
import { Alert, AlertDescription } from '@/components/ui/alert';

type Collision = Database['public']['Functions']['preview_school_block']['Returns'][number];
function instant(value: FormDataEntryValue | null) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new Error('Podaj datę i godzinę.');
  const [day, time] = value.split('T');
  const [hour, minute] = time.split(':').map(Number);
  return warsawInstant(day, hour, minute).toISOString();
}
export function BlockForm({ facilityId }: { facilityId: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Collision[] | null>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage('');
    try {
      const args = {
        p_facility_id: facilityId,
        p_start: instant(form.get('start')),
        p_end: instant(form.get('end')),
      };
      const db = createClient();
      if (preview === null) {
        const { data, error } = await db.rpc('preview_school_block', args);
        if (error) throw error;
        setPreview(data || []);
      } else {
        const { data, error } = await db.rpc('add_school_block', {
          ...args,
          p_reason: String(form.get('reason') || ''),
          p_emergency: form.get('emergency') === 'on',
        });
        if (error) throw error;
        setMessage(
          `Dodano blokadę. Liczba kolidujących rezerwacji: ${data?.[0]?.displaced || 0}. Organizatorzy otrzymali powiadomienia.`,
        );
        setPreview(null);
        router.refresh();
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : error && typeof error === 'object' && 'message' in error
            ? String(error.message)
            : 'Nie udało się dodać blokady.',
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <details open className="panel">
      <summary className="cursor-pointer font-semibold">
        <span className="inline-flex items-center gap-3 align-middle">
          <span>Nowa blokada szkoły</span>
          <IsoModel kind="school" className="w-20 shrink-0" />
        </span>
      </summary>
      <form
        onSubmit={submit}
        onChange={() => {
          setPreview(null);
          setMessage('');
        }}
        className="mt-5"
      >
        <FieldGroup>
          <p className="text-sm text-muted-foreground">
            Daty w Europe/Warsaw. Zwykła blokada wymaga 72 godzin wyprzedzenia. Awaryjna może zacząć
            się od razu.
          </p>
          <Field>
            <FieldLabel htmlFor="block-start">Początek</FieldLabel>
            <Input
              id="block-start"
              name="start"
              type="datetime-local"
              required
              disabled={pending}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="block-end">Koniec</FieldLabel>
            <Input id="block-end" name="end" type="datetime-local" required disabled={pending} />
          </Field>
          <Field>
            <FieldLabel htmlFor="block-reason">Powód</FieldLabel>
            <Input id="block-reason" name="reason" required maxLength={500} disabled={pending} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input name="emergency" type="checkbox" disabled={pending} />
            Blokada awaryjna
          </label>
          {preview !== null && (
            <section
              aria-live="polite"
              className="status-pending rounded-lg border-l-4 border-current p-3"
            >
              <h2 className="font-semibold">Podgląd kolizji: {preview.length}</h2>
              <p className="text-sm">
                Opłacone rezerwacje będą wymagać przeniesienia lub zwrotu; ich kody zostaną
                unieważnione. Oczekujące płatności zostaną anulowane.
              </p>
              <ul className="mt-2 flex flex-col gap-2">
                {preview.map((entry) => (
                  <li key={entry.entry_id} className="rounded border border-current/25 p-2 text-sm">
                    {warsawDate(entry.starts_at)} – {warsawDate(entry.ends_at)} ·{' '}
                    {entry.status === 'PAID' ? 'Opłacona' : 'Oczekująca'} · {entry.people_count}{' '}
                    osób
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Lista może zmienić się do zatwierdzenia. Baza rozpatrzy wszystkie aktualne kolizje w
                jednej transakcji.
              </p>
            </section>
          )}
          {message && (
            <Alert>
              <AlertDescription aria-live="polite">{message}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? 'Przetwarzanie…' : preview === null ? 'Pokaż kolizje' : 'Zatwierdź blokadę'}
          </Button>
        </FieldGroup>
      </form>
    </details>
  );
}
