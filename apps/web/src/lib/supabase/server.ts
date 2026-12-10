import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { io } from 'next/cache';
import type { Database } from '@mosir/shared';
import { supabaseAnonKey, supabaseUrl } from './env';

/** Klient Supabase dla Server Components, Server Actions i route handlerów – działa w imieniu zalogowanego użytkownika. */
export async function createClient() {
  // Supabase Auth odczytuje zegar podczas inicjalizacji; wyłączamy runtime prerender.
  await io();
  const cookieStore = await cookies();
  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component nie może ustawiać cookies; sesję odświeża proxy (middleware).
        }
      },
    },
  });
}
