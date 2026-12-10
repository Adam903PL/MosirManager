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

export async function readViewer(supabase: SupabaseClient<Database>) {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const { data: profile } = await readProfile(supabase, claims.sub);
  if (!profile || profile.blocked_at) return null;

  return { id: claims.sub, email: claims.email, ...profile };
}
