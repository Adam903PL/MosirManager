import { useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth';
import { onUnreadChanged } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

const POLL_MS = 15_000;

async function countUnread(userId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null);
  if (error) {
    // Plakietka nie ma miejsca na komunikat: zostawiamy ostatnią znaną liczbę i zgłaszamy błąd w logu Metro.
    console.warn(`Nie udało się policzyć nowych powiadomień: ${error.message}`);
    return null;
  }
  return count ?? 0;
}

/**
 * Liczba nieprzeczytanych powiadomień zalogowanego użytkownika (plakietka zakładki).
 * Odświeżana co 15 s (polling zamiast Realtime, jak w całej aplikacji) i od razu po zmianie na ekranie powiadomień.
 */
export function useUnreadNotifications(): number {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const refresh = () => {
      void countUnread(userId).then((unread) => {
        if (active && unread !== null) setCount(unread);
      });
    };
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    const off = onUnreadChanged(refresh);
    return () => {
      active = false;
      clearInterval(timer);
      off();
    };
  }, [userId]);

  return userId ? count : 0;
}
