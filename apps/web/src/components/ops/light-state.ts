import type { createClient } from '@/lib/supabase/client';
import { lightIsOn } from '@/lib/ops/device-state';

/** One indexed latest-event read per light, without downloading the event history. */
export async function fetchLightStates(
  db: ReturnType<typeof createClient>,
  ids: string[],
  now: string,
) {
  const states = await Promise.all(
    ids.map(async (id) => {
      const { data, error } = await db
        .from('events')
        .select('id, device_id, at, type')
        .eq('device_id', id)
        .in('type', ['LIGHT_ON', 'LIGHT_OFF'])
        .lte('at', now)
        .order('at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1);
      if (error) throw new Error(error.message);
      return [id, lightIsOn(data, id, now)] as const;
    }),
  );
  return Object.fromEntries(states);
}
