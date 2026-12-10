import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { requireEnv, type Database } from '@mosir/shared';
import { supabaseUrl } from './env';

/**
 * Klient z kluczem service role – omija RLS. Używać WYŁĄCZNIE w route handlerach,
 * które same sprawdzają uprawnienia (mock płatności, zaproszenia adminów, symulator).
 */
export function createAdminClient() {
  const serviceRoleKey = requireEnv(
    'SUPABASE_SERVICE_ROLE_KEY',
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
