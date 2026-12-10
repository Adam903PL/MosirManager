import { requireEnv } from '@mosir/shared';

// Next podmienia process.env.NEXT_PUBLIC_* tylko przy dosłownym odwołaniu, dlatego bez dynamicznych kluczy.
export const supabaseUrl = requireEnv(
  'NEXT_PUBLIC_SUPABASE_URL',
  process.env.NEXT_PUBLIC_SUPABASE_URL,
);
export const supabaseAnonKey = requireEnv(
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
