import type { Database } from '@mosir/shared';
import type { createClient } from '@/lib/supabase/client';

type Enums = Database['public']['Enums'];

export type OpsDevice = {
  id: string;
  name: string;
  kind: Enums['device_kind'];
  online: boolean;
  battery_pct: number | null;
  /** Pozycja na ścieżce wejścia (1 = pierwsze drzwi) albo `null`, gdy urządzenie nie jest na ścieżce. */
  pathPosition: number | null;
};

export type OpsFacility = {
  id: string;
  name: string;
  type: Enums['facility_type'];
  access_mode: Enums['access_mode'];
  devices: OpsDevice[];
};

export const DEVICE_KIND_LABEL: Record<Enums['device_kind'], string> = {
  PADLOCK: 'kłódka',
  DOOR_READER: 'czytnik drzwi',
  TURNSTILE: 'kołowrót',
  ALARM_ZONE: 'strefa alarmowa',
  LIGHT: 'oświetlenie',
  INTERCOM: 'domofon',
};

export const ACCESS_MODE_LABEL: Record<Enums['access_mode'], string> = {
  SELF_SERVICE: 'samoobsługa',
  SELF_SERVICE_PATH: 'samoobsługa – ścieżka',
  STAFFED: 'wejście z obsługą',
};

/** Urządzenia, które otwierają wejście (zdalne otwarcie, kod). */
export const LOCK_KINDS: ReadonlySet<Enums['device_kind']> = new Set([
  'PADLOCK',
  'DOOR_READER',
  'TURNSTILE',
]);

/** Obiekty z urządzeniami; urządzenia ze ścieżki wejścia najpierw, w kolejności przejścia. */
export async function fetchFacilities(
  supabase: ReturnType<typeof createClient>,
): Promise<OpsFacility[]> {
  const { data, error } = await supabase
    .from('facilities')
    .select(
      'id, name, type, access_mode, devices(id, name, kind, online, battery_pct), access_paths(device_id, position)',
    )
    .order('name');
  if (error) throw new Error(error.message);

  return data.map((f) => {
    const positions = new Map(f.access_paths.map((p) => [p.device_id, p.position]));
    const devices = f.devices
      .map((d) => ({ ...d, pathPosition: positions.get(d.id) ?? null }))
      .sort(
        (a, b) =>
          (a.pathPosition ?? 99) - (b.pathPosition ?? 99) || a.name.localeCompare(b.name, 'pl'),
      );
    return { id: f.id, name: f.name, type: f.type, access_mode: f.access_mode, devices };
  });
}
