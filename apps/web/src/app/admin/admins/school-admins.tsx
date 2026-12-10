'use client';

import { useCallback, useState, type FormEvent } from 'react';
import type { Database } from '@mosir/shared';
import { createClient } from '@/lib/supabase/client';
import { usePolling } from '@/components/ops/use-polling';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';

type Admin = Database['public']['Functions']['list_school_admins']['Returns'][number];
type School = Pick<Database['public']['Tables']['schools']['Row'], 'id' | 'name'>;
const statusLabels: Record<string, string> = {
  invited: 'Zaproszony',
  active: 'Aktywny',
  blocked: 'Zablokowany',
};
const selectClass = 'ops-field';

export function SchoolAdmins() {
  const [snapshot, setSnapshot] = useState<{ admins: Admin[]; schools: School[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [actionLink, setActionLink] = useState<string | null>(null);
  const load = useCallback(async () => {
    const supabase = createClient();
    const [admins, schools] = await Promise.all([
      supabase.rpc('list_school_admins'),
      supabase.from('schools').select('id, name').order('name'),
    ]);
    if (admins.error) throw new Error(admins.error.message);
    if (schools.error) throw new Error(schools.error.message);
    setSnapshot({ admins: admins.data, schools: schools.data });
  }, []);
  const loadError = usePolling(load, 3000);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setNotice(null);
    try {
      const message = await action();
      setNotice({ error: false, text: message });
      await load();
    } catch (error) {
      setNotice({
        error: true,
        text: error instanceof Error ? error.message : 'Operacja nie powiodła się.',
      });
      await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function callRoute(body: object) {
    const response = await fetch('/api/admin/admins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result: { error?: string; message?: string; actionLink?: string | null } =
      await response.json();
    if (!response.ok) throw new Error(result.error || 'Operacja nie powiodła się.');
    setActionLink(result.actionLink || null);
    return result.message || 'Zapisano.';
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setActionLink(null);
    void run(() =>
      callRoute({ action: 'invite', email: form.get('email'), schoolId: form.get('schoolId') }),
    );
  }

  function assign(event: FormEvent<HTMLFormElement>, admin: Admin) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      const { error } = await createClient().rpc('assign_school_admin', {
        p_user_id: admin.user_id,
        p_school_id: String(form.get('schoolId')),
        p_replace: form.get('replace') === 'on',
      });
      if (error) throw new Error(error.message);
      return 'Przypisanie szkoły zapisane.';
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {(loadError || notice) && (
        <p
          role={loadError || notice?.error ? 'alert' : 'status'}
          className="rounded-lg border p-3 text-sm"
        >
          {loadError || notice?.text}
        </p>
      )}
      <section className="panel border-t-4 border-t-primary">
        <p className="eyebrow mb-2">Dostęp do panelu szkoły</p>
        <h2 className="mb-4 text-xl font-bold">Zaproś administratora</h2>
        <form onSubmit={invite}>
          <FieldGroup className="items-end sm:flex-row">
            <Field>
              <FieldLabel htmlFor="invite-email">E-mail</FieldLabel>
              <Input id="invite-email" name="email" type="email" autoComplete="email" required />
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-school">Szkoła</FieldLabel>
              <select
                id="invite-school"
                name="schoolId"
                required
                className={selectClass}
                defaultValue=""
              >
                <option value="" disabled>
                  Wybierz szkołę
                </option>
                {snapshot?.schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit" disabled={busy || !snapshot?.schools.length}>
              Utwórz zaproszenie
            </Button>
          </FieldGroup>
        </form>
        {actionLink && (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Field className="min-w-0 flex-1">
              <FieldLabel htmlFor="invitation-link">Link zaproszenia</FieldLabel>
              <Input
                id="invitation-link"
                readOnly
                value={actionLink}
                onFocus={(event) => event.target.select()}
              />
            </Field>
            <Button
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(actionLink)
                  .then(() => setNotice({ error: false, text: 'Link skopiowany.' }))
                  .catch(() =>
                    setNotice({ error: true, text: 'Zaznacz link i skopiuj go ręcznie.' }),
                  )
              }
            >
              Kopiuj
            </Button>
          </div>
        )}
      </section>
      {!snapshot && !loadError && <p role="status">Ładowanie administratorów…</p>}
      {snapshot?.admins.length === 0 && <p>Nie ma jeszcze administratorów szkół.</p>}
      {snapshot?.admins.map((admin) => (
        <article key={admin.user_id} className="panel flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{admin.display_name || admin.email}</h2>
              <p className="text-sm text-muted-foreground">{admin.email}</p>
            </div>
            <span
              className={`status-pill ${admin.status === 'active' ? 'status-free' : admin.status === 'blocked' ? 'status-alert' : 'status-pending'}`}
            >
              {statusLabels[admin.status] || admin.status}
            </span>
          </div>
          <p className="text-sm">Szkoły: {admin.school_names.join(', ') || 'Brak przypisania'}</p>
          {admin.status !== 'blocked' && (
            <form
              onSubmit={(event) => assign(event, admin)}
              className="flex flex-wrap items-center gap-3"
            >
              <label className="sr-only" htmlFor={`school-${admin.user_id}`}>
                Szkoła dla {admin.email}
              </label>
              <select
                id={`school-${admin.user_id}`}
                name="schoolId"
                required
                defaultValue={admin.school_ids[0] || ''}
                className={selectClass}
              >
                <option value="" disabled>
                  Wybierz szkołę
                </option>
                {snapshot.schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="replace" defaultChecked /> Zastąp pozostałe przypisania
              </label>
              <Button type="submit" variant="outline" disabled={busy}>
                Zapisz szkołę
              </Button>
            </form>
          )}
          <div className="flex flex-wrap gap-3">
            {admin.status === 'invited' && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setActionLink(null);
                  void run(() => callRoute({ action: 'resend', userId: admin.user_id }));
                }}
              >
                Ponów zaproszenie
              </Button>
            )}
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    `Zablokować dostęp administratora ${admin.email} do wszystkich szkół?`,
                  )
                )
                  void run(() => callRoute({ action: 'block', userId: admin.user_id }));
              }}
            >
              {admin.status === 'blocked' ? 'Ponów blokadę logowania' : 'Zablokuj'}
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}
