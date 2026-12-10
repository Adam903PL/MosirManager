import 'server-only';
import { io } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Zwraca klienta Supabase zalogowanego super admina (MOSiR) albo `null`, gdy użytkownik
 * nie jest zalogowany lub nie ma roli super_admin. Rolę sprawdza baza (`is_super_admin`), nie aplikacja.
 */
export async function getSuperAdminClient(): Promise<ServerClient | null> {
  // Sesja Supabase sprawdza ważność tokenu względem bieżącego czasu – to odczyt na żądanie, nie w prerenderze.
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: isSuperAdmin, error } = await supabase.rpc('is_super_admin');
  if (error) {
    throw new Error(`Nie udało się sprawdzić uprawnień: ${error.message}`);
  }
  return isSuperAdmin ? supabase : null;
}
