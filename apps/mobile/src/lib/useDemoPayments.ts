import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { supabase } from '@/lib/supabase';

/** Missing/unreadable settings keep demo charges hidden, matching the database guard. */
export function useDemoPayments() {
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        const result = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'demo_payments')
          .maybeSingle();
        if (!active) return;
        setEnabled(!result.error && result.data?.value === true);
        setError(
          result.error
            ? `Nie udało się sprawdzić dostępności płatności demo: ${result.error.message}`
            : null,
        );
      };
      void load();
      const interval = setInterval(() => void load(), 15_000);
      return () => {
        active = false;
        clearInterval(interval);
      };
    }, []),
  );
  return { enabled, error };
}
