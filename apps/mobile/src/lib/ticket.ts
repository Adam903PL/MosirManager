import type { Database } from '@mosir/shared';
import { formatWarsawDateHeader, parsePgTimestamp, parseTstzrange } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { sortRescheduleOptions } from '@/lib/reschedule';

type EntryStatus = Database['public']['Enums']['entry_status'];
type FacilityType = Database['public']['Enums']['facility_type'];
type AccessMode = Database['public']['Enums']['access_mode'];
type DeviceKind = Database['public']['Enums']['device_kind'];

type RescheduleOption = {
  slotStart: string;
  startDate: Date;
  endDate: Date;
  dayLabel: string;
};

export type TicketData = {
  id: string;
  status: EntryStatus;
  startDate: Date | null;
  endDate: Date | null;
  durationHours: number;
  peopleCount: number;
  facility: {
    id: string;
    name: string;
    type: FacilityType;
    accessMode: AccessMode;
    hasLockerRoom: boolean;
    schoolName: string | null;
    schoolAddress: string | null;
  } | null;
  amountPln: number | null;
  walletRefund: number | null;
  credential: {
    id: string;
    pin: string;
    qrToken: string;
    validFrom: Date;
    validTo: Date;
    revokedAt: Date | null;
  } | null;
  accessPath: {
    position: number;
    id: string;
    name: string;
    kind: DeviceKind;
    online: boolean;
  }[];
  rescheduleOptions: RescheduleOption[];
  appNowMs: number;
};

type LoadedTicketResult = {
  ticket: TicketData | null;
  error: string | null;
};

async function fetchRescheduleOptions(
  facilityId: string,
  durationHours: number,
  appNowDate: Date,
  originalStart: Date,
): Promise<{ options: RescheduleOption[]; error: string | null }> {
  const fromIso = appNowDate.toISOString();
  const toIso = new Date(appNowDate.getTime() + 21 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabase.rpc('get_availability', {
    p_facility_id: facilityId,
    p_from: fromIso,
    p_to: toIso,
  });

  if (error || !data)
    return { options: [], error: error?.message ?? 'Nie udało się pobrać wolnych terminów.' };

  const parsedSlots = data.map((s) => ({
    slotStart: s.slot_start,
    startDate: parsePgTimestamp(s.slot_start),
  }));
  const startSet = new Set(parsedSlots.map((s) => s.startDate.getTime()));

  const options: RescheduleOption[] = [];
  for (const slot of parsedSlots) {
    const t0 = slot.startDate.getTime();
    let fits = true;
    for (let h = 1; h < durationHours; h++) {
      if (!startSet.has(t0 + h * 3600 * 1000)) {
        fits = false;
        break;
      }
    }
    if (!fits) continue;
    options.push({
      slotStart: slot.slotStart,
      startDate: slot.startDate,
      endDate: new Date(t0 + durationHours * 3600 * 1000),
      dayLabel: formatWarsawDateHeader(slot.startDate, appNowDate),
    });
  }
  return { options: sortRescheduleOptions(options, originalStart).slice(0, 16), error: null };
}

export async function fetchTicketData(entryId: string): Promise<LoadedTicketResult> {
  const expired = await supabase.rpc('expire_pending');
  if (expired.error) return { ticket: null, error: expired.error.message };

  const [entryRes, nowRes] = await Promise.all([
    supabase
      .from('calendar_entries')
      .select(
        'id, status, period, people_count, facilities(id, name, type, access_mode, has_locker_room, schools(name, address)), payments(amount_pln, wallet_transactions(kind, amount_pln)), access_credentials(id, pin, qr_token, valid_from, valid_to, revoked_at)',
      )
      .eq('id', entryId)
      .maybeSingle(),
    supabase.rpc('app_now'),
  ]);

  if (entryRes.error) {
    return { ticket: null, error: entryRes.error.message };
  }
  if (!entryRes.data) {
    return { ticket: null, error: 'Nie znaleziono rezerwacji.' };
  }

  const row = entryRes.data as {
    id: string;
    status: EntryStatus;
    period: unknown;
    people_count: number | null;
    facilities: {
      id: string;
      name: string;
      type: FacilityType;
      access_mode: AccessMode;
      has_locker_room: boolean;
      schools: { name: string; address: string | null } | null;
    } | null;
    payments:
      { amount_pln: number; wallet_transactions: { kind: string; amount_pln: number }[] }[] | null;
    access_credentials:
      | {
          id: string;
          pin: string;
          qr_token: string;
          valid_from: string;
          valid_to: string;
          revoked_at: string | null;
        }[]
      | null;
  };

  const parsedPeriod = parseTstzrange(row.period);
  const durationHours = parsedPeriod
    ? Math.max(
        1,
        Math.round((parsedPeriod.end.getTime() - parsedPeriod.start.getTime()) / 3600_000),
      )
    : 1;

  if (nowRes.error || !nowRes.data || !Number.isFinite(parsePgTimestamp(nowRes.data).getTime())) {
    return {
      ticket: null,
      error: nowRes.error?.message ?? 'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  const appNowDate = parsePgTimestamp(nowRes.data);
  const appNowMs = appNowDate.getTime();

  let accessPath: TicketData['accessPath'] = [];
  let rescheduleOptions: RescheduleOption[] = [];

  if (row.facilities) {
    const [pathRes, options] = await Promise.all([
      supabase
        .from('access_paths')
        .select('position, devices(id, name, kind, online)')
        .eq('facility_id', row.facilities.id)
        .order('position', { ascending: true }),
      row.status === 'TO_RESCHEDULE'
        ? fetchRescheduleOptions(
            row.facilities.id,
            durationHours,
            appNowDate,
            parsedPeriod?.start ?? appNowDate,
          )
        : Promise.resolve({ options: [], error: null }),
    ]);

    if (pathRes.error || options.error)
      return { ticket: null, error: pathRes.error?.message ?? options.error };

    const rawPaths = (pathRes.data ?? []) as {
      position: number;
      devices: { id: string; name: string; kind: DeviceKind; online: boolean } | null;
    }[];
    accessPath = rawPaths
      .filter(
        (p): p is { position: number; devices: NonNullable<typeof p.devices> } =>
          p.devices !== null,
      )
      .map((p) => ({
        position: p.position,
        id: p.devices.id,
        name: p.devices.name,
        kind: p.devices.kind,
        online: p.devices.online,
      }));
    rescheduleOptions = options.options;
  }

  const rawCred =
    row.access_credentials?.find((c) => c.revoked_at === null) ??
    row.access_credentials?.[0] ??
    null;

  return {
    ticket: {
      id: row.id,
      status: row.status,
      startDate: parsedPeriod?.start ?? null,
      endDate: parsedPeriod?.end ?? null,
      durationHours,
      peopleCount: row.people_count ?? 1,
      facility: row.facilities
        ? {
            id: row.facilities.id,
            name: row.facilities.name,
            type: row.facilities.type,
            accessMode: row.facilities.access_mode,
            hasLockerRoom: row.facilities.has_locker_room,
            schoolName: row.facilities.schools?.name ?? null,
            schoolAddress: row.facilities.schools?.address ?? null,
          }
        : null,
      walletRefund:
        row.payments?.[0]?.wallet_transactions.find((tx) => tx.kind === 'REFUND')?.amount_pln ??
        null,
      amountPln: row.payments?.[0]?.amount_pln ?? null,
      credential: rawCred
        ? {
            id: rawCred.id,
            pin: rawCred.pin,
            qrToken: rawCred.qr_token,
            validFrom: parsePgTimestamp(rawCred.valid_from),
            validTo: parsePgTimestamp(rawCred.valid_to),
            revokedAt: rawCred.revoked_at ? parsePgTimestamp(rawCred.revoked_at) : null,
          }
        : null,
      accessPath,
      rescheduleOptions,
      appNowMs,
    },
    error: null,
  };
}
