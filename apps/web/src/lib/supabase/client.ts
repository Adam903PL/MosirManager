import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@mosir/shared';
import { supabaseAnonKey, supabaseUrl } from './env';

/** Klient Supabase dla komponentów klienckich ('use client'). */
export function createClient() {
  return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
}
