import { createClient } from '@supabase/supabase-js';
import type { Database } from '@mosir/shared';
import { readConfig } from './logic.js';

export async function connectResident(config: ReturnType<typeof readConfig>) {
  const db = createClient<Database>(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal
            ? AbortSignal.any([init.signal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
        }),
    },
  });
  const { data, error } = await db.auth.signInWithPassword({
    email: config.email,
    password: config.password,
  });
  if (error || !data.user)
    throw new Error(
      'Nie udało się zalogować mieszkańca. Sprawdź MOSIR_EMAIL, MOSIR_PASSWORD i połączenie z Supabase.',
    );
  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('role,blocked_at')
    .eq('id', data.user.id)
    .single();
  if (profileError || profile?.role !== 'user' || profile.blocked_at) {
    db.auth.stopAutoRefresh();
    throw new Error('Serwer MCP wymaga aktywnego konta mieszkańca z rolą user.');
  }
  return { db, userId: data.user.id };
}

/** Preserve the Polish business message, without dumping a response, URL or credentials. */
export function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('Serwer nie zwrócił danych. Spróbuj ponownie.');
  return result.data;
}
