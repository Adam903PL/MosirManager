'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';

export function AcceptInvitation() {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function initialize() {
      const supabase = createClient();
      // Klient SSR używa PKCE, a generateLink('invite') może zwrócić tokeny w hash.
      // setSession czeka na inicjalizację SDK i zapisuje je w cookies także w tym wariancie.
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const accessToken = hash.get('access_token');
      const refreshToken = hash.get('refresh_token');
      const { error: sessionError } =
        accessToken && refreshToken
          ? await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            })
          : await supabase.auth.initialize();
      if (sessionError)
        throw new Error(
          'Link zaproszenia jest nieprawidłowy lub wygasł. Poproś MOSiR o nowy link.',
        );
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user)
        throw new Error('Brak sesji zaproszenia. Otwórz aktualny link przekazany przez MOSiR.');
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, blocked_at')
        .eq('id', user.id)
        .single();
      if (profileError || profile?.blocked_at || profile?.role !== 'school_admin')
        throw new Error('To konto nie ma aktywnego zaproszenia administratora szkoły.');
      if (active) {
        window.history.replaceState(null, '', '/invite/accept');
        setReady(true);
      }
    }
    void initialize().catch((cause: unknown) => {
      if (active)
        setError(cause instanceof Error ? cause.message : 'Nie udało się odczytać zaproszenia.');
    });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== form.get('confirmation')) {
      setError('Hasła muszą być jednakowe.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: updateError } = await createClient().auth.updateUser({ password });
      if (updateError) throw new Error(updateError.message);
      // Pełna nawigacja odświeża sesję i menu serwerowe po zapisaniu cookies przez SDK.
      window.location.replace('/school');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się zapisać hasła.');
      setBusy(false);
    }
  }

  return (
    <section className="panel mx-auto my-8 flex max-w-md flex-col gap-6 border-t-4 border-t-primary p-8 shadow-sm">
      <div>
        <p className="eyebrow mb-3">MosirManager / Twoja szkoła</p>
        <h1 className="text-3xl font-bold">Przyjmij zaproszenie</h1>
        <p className="mt-2 text-sm text-muted-foreground">Ustaw hasło do panelu swojej szkoły.</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!ready && !error && <p role="status">Sprawdzam zaproszenie…</p>}
      {ready && (
        <form onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="password">Nowe hasło (minimum 8 znaków)</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                disabled={busy}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="confirmation">Powtórz hasło</FieldLabel>
              <Input
                id="confirmation"
                name="confirmation"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                disabled={busy}
              />
            </Field>
            <Button className="h-12 whitespace-normal" type="submit" disabled={busy}>
              {busy ? 'Zapisuję…' : 'Ustaw hasło i przejdź do panelu'}
            </Button>
          </FieldGroup>
        </form>
      )}
      {!ready && error && (
        <Link href="/login" className="text-sm underline">
          Przejdź do logowania
        </Link>
      )}
    </section>
  );
}
