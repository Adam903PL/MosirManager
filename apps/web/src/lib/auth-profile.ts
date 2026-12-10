import type { Database } from '@mosir/shared';
import type { SupabaseClient } from '@supabase/supabase-js';

type AppRole = Database['public']['Enums']['app_role'];

export const homeByRole = {
  super_admin: '/admin',
  school_admin: '/school',
  user: '/rezerwacje',
} as const satisfies Record<AppRole, string>;

export function readProfile(supabase: SupabaseClient<Database>, userId: string) {
  return supabase
    .from('profiles')
    .select('role, display_name, blocked_at')
    .eq('id', userId)
    .maybeSingle();
}

/**
 * Zalogowany użytkownik z profilem albo `null`. Sesję potwierdza serwer Auth (`getUser`), a nie sam podpis
 * tokenu: unieważniona sesja (wylogowanie, ban, przeładowanie bazy) przestaje działać od razu. Ta sama
 * metoda co w bramce panelu MOSiR, więc proxy, strona logowania i panel nie odsyłają się nawzajem w pętli.
 */
export async function readViewer(supabase: SupabaseClient<Database>) {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;

  const { data: profile } = await readProfile(supabase, user.id);
  if (!profile || profile.blocked_at) return null;

  return { id: user.id, email: user.email, ...profile };
}
