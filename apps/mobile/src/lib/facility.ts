import type { Database } from '@mosir/shared';
import { formatWarsawDateHeader, parsePgTimestamp, toWarsawDateKey } from '@/lib/format';
import { supabase } from '@/lib/supabase';

export type FacilityDetail = Database['public']['Tables']['facilities']['Row'] & {
  schools: { name: string; address: string | null } | null;
};

export type AccessPathItem = {
  position: number;
  device: Pick<
    Database['public']['Tables']['devices']['Row'],
    'id' | 'name' | 'kind' | 'online' | 'battery_pct'
  >;
};

export type SlotItem = {
  slotStart: string;
  slotEnd: string;
  startDate: Date;
  endDate: Date;
};

export type DayGroup = {
  dateKey: string;
  label: string;
  slots: SlotItem[];
};

export type LoadedFacilityData = {
  facility: FacilityDetail | null;
  accessPath: AccessPathItem[];
  dayGroups: DayGroup[];
  error: string | null;
};

export async function fetchFacilityScreenData(
  facilityId: string,
  weekIndex: number,
): Promise<LoadedFacilityData> {
  const [facilityRes, pathRes, nowRes] = await Promise.all([
    supabase
      .from('facilities')
      .select('*, schools(name, address)')
      .eq('id', facilityId)
      .maybeSingle(),
    supabase
      .from('access_paths')
      .select('position, devices(id, name, kind, online, battery_pct)')
      .eq('facility_id', facilityId)
      .order('position', { ascending: true }),
    supabase.rpc('app_now'),
  ]);

  if (facilityRes.error) {
    return { facility: null, accessPath: [], dayGroups: [], error: facilityRes.error.message };
  }
  if (!facilityRes.data) {
    return { facility: null, accessPath: [], dayGroups: [], error: 'Nie znaleziono obiektu.' };
  }

  if (
    pathRes.error ||
    nowRes.error ||
    !nowRes.data ||
    !Number.isFinite(parsePgTimestamp(nowRes.data).getTime())
  ) {
    return {
      facility: null,
      accessPath: [],
      dayGroups: [],
      error:
        pathRes.error?.message ??
        nowRes.error?.message ??
        'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  const serverNow = parsePgTimestamp(nowRes.data);
  const fromIso = new Date(serverNow.getTime() + weekIndex * 7 * 24 * 3600 * 1000).toISOString();
  const toIso = new Date(
    serverNow.getTime() + (weekIndex + 1) * 7 * 24 * 3600 * 1000,
  ).toISOString();

  const availRes = await supabase.rpc('get_availability', {
    p_facility_id: facilityId,
    p_from: fromIso,
    p_to: toIso,
  });

  if (availRes.error) {
    return {
      facility: facilityRes.data as FacilityDetail,
      accessPath: [],
      dayGroups: [],
      error: availRes.error.message,
    };
  }

  const rawPaths = (pathRes.data ?? []) as {
    position: number;
    devices: AccessPathItem['device'] | null;
  }[];
  const accessPath: AccessPathItem[] = rawPaths
    .filter(
      (row): row is { position: number; devices: AccessPathItem['device'] } => row.devices !== null,
    )
    .map((row) => ({ position: row.position, device: row.devices }));

  const groupsMap = new Map<string, DayGroup>();
  for (const row of availRes.data ?? []) {
    const startDate = parsePgTimestamp(row.slot_start);
    const endDate = parsePgTimestamp(row.slot_end);
    const dateKey = toWarsawDateKey(startDate);
    let group = groupsMap.get(dateKey);
    if (!group) {
      group = {
        dateKey,
        label: formatWarsawDateHeader(startDate, serverNow),
        slots: [],
      };
      groupsMap.set(dateKey, group);
    }
    group.slots.push({
      slotStart: row.slot_start,
      slotEnd: row.slot_end,
      startDate,
      endDate,
    });
  }

  return {
    facility: facilityRes.data as FacilityDetail,
    accessPath,
    dayGroups: Array.from(groupsMap.values()),
    error: null,
  };
}
