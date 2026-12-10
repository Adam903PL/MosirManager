import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getSuperAdminClient } from '@/lib/ops/super-admin';

/**
 * Wpuszcza dalej tylko super admina (MOSiR); pozostałych odsyła na /login.
 * Czyta sesję z cookies, więc musi stać za granicą <Suspense> (Cache Components).
 */
export async function SuperAdminGate({ children }: { children: ReactNode }) {
  const supabase = await getSuperAdminClient();
  if (!supabase) redirect('/login');
  return <>{children}</>;
}
