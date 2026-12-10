import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { requireEnv, type Database } from '@mosir/shared';

// Expo wstrzykuje EXPO_PUBLIC_* tylko przy dosłownym odwołaniu, dlatego bez dynamicznych kluczy.
const supabaseUrl = requireEnv('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = requireEnv(
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
);

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Odświeżanie tokenu tylko gdy aplikacja jest na pierwszym planie.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

/** Adres aplikacji web (mock płatności `/pay/[id]`). Na telefonie: IP komputera w sieci LAN. */
export const webUrl = requireEnv('EXPO_PUBLIC_WEB_URL', process.env.EXPO_PUBLIC_WEB_URL);
