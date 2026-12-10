import { TIME_ZONE, type Database } from '@mosir/shared';

type FacilityType = Database['public']['Enums']['facility_type'];
type AccessMode = Database['public']['Enums']['access_mode'];
type EntryStatus = Database['public']['Enums']['entry_status'];
type DeviceKind = Database['public']['Enums']['device_kind'];
type AppRole = Database['public']['Enums']['app_role'];

export function facilityTypeLabel(type: FacilityType): string {
  switch (type) {
    case 'orlik':
      return 'Orlik';
    case 'hall':
      return 'Sala';
    case 'pool':
      return 'Basen';
  }
}

export function accessModeLabel(mode: AccessMode): string {
  switch (mode) {
    case 'SELF_SERVICE':
      return 'Wejście na kod';
    case 'SELF_SERVICE_PATH':
      return 'Wejście na kod przez boczne drzwi';
    case 'STAFFED':
      return 'Wejście z obsługą';
  }
}

export function deviceKindLabel(kind: DeviceKind): string {
  switch (kind) {
    case 'PADLOCK':
      return 'Kłódka';
    case 'DOOR_READER':
      return 'Czytnik drzwi';
    case 'TURNSTILE':
      return 'Kołowrót';
    case 'ALARM_ZONE':
      return 'Strefa alarmu';
    case 'LIGHT':
      return 'Oświetlenie';
    case 'INTERCOM':
      return 'Domofon';
  }
}

export function entryStatusLabel(status: EntryStatus): string {
  switch (status) {
    case 'PAID':
      return 'Opłacona';
    case 'PENDING':
      return 'Oczekuje na płatność';
    case 'EXPIRED':
      return 'Wygasła';
    case 'CANCELLED':
      return 'Anulowana';
    case 'TO_RESCHEDULE':
      return 'Wymaga przeniesienia';
    case 'REFUNDED':
      return 'Zwrócona';
    case 'ACTIVE':
      return 'Aktywna';
  }
}

export function roleLabel(role: AppRole): string {
  switch (role) {
    case 'user':
      return 'Mieszkaniec / Organizator';
    case 'school_admin':
      return 'Administrator szkoły';
    case 'super_admin':
      return 'Operator MOSiR';
  }
}

/**
 * Normalizuje timestamp z Postgresa (np. "2026-12-10 18:00:00+00") do pełnego ISO 8601,
 * żeby silnik Hermes poprawnie parsował daty na iOS i Androidzie.
 */
export function parsePgTimestamp(raw: string): Date {
  const cleaned = raw
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .replace(' ', 'T')
    .replace(/([+-]\d{2})$/, '$1:00')
    .replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  return new Date(cleaned);
}

/** Parsuje kolumnę `tstzrange` zwróconą przez PostgREST jako tekst `[start,end)`. */
export function parseTstzrange(range: unknown): { start: Date; end: Date } | null {
  if (typeof range !== 'string') return null;
  const trimmed = range.trim();
  if (trimmed.length < 5) return null;
  const inner = trimmed.slice(1, -1);
  const commaIdx = inner.indexOf(',');
  if (commaIdx === -1) return null;
  const startRaw = inner.slice(0, commaIdx);
  const endRaw = inner.slice(commaIdx + 1);
  const start = parsePgTimestamp(startRaw);
  const end = parsePgTimestamp(endRaw);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { start, end };
}

function getWarsawParts(date: Date): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
} {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') === '24' ? '00' : get('hour'),
    minute: get('minute'),
  };
}

export function toWarsawDateKey(date: Date): string {
  const { year, month, day } = getWarsawParts(date);
  return `${year}-${month}-${day}`;
}

export function formatWarsawTime(date: Date): string {
  const { hour, minute } = getWarsawParts(date);
  return `${hour}:${minute}`;
}

export function formatWarsawDateHeader(date: Date, referenceNow: Date): string {
  const key = toWarsawDateKey(date);
  const todayKey = toWarsawDateKey(referenceNow);
  const tomorrowKey = toWarsawDateKey(new Date(referenceNow.getTime() + 24 * 3600 * 1000));

  const formatted = new Intl.DateTimeFormat('pl-PL', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);

  if (key === todayKey) return `Dzisiaj · ${formatted}`;
  if (key === tomorrowKey) return `Jutro · ${formatted}`;
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatWarsawDateRange(start: Date, end: Date): string {
  const datePart = new Intl.DateTimeFormat('pl-PL', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(start);
  return `${datePart}, ${formatWarsawTime(start)}–${formatWarsawTime(end)}`;
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationUntil(diffMs: number): string {
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days} d ${remHours} godz.` : `${days} d`;
  }
  return mins > 0 ? `${hours} godz. ${mins} min` : `${hours} godz.`;
}

export function formatPinDisplay(pin: string): string {
  const clean = pin.trim();
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
}

export function formatPln(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded} zł` : `${rounded.toFixed(2)} zł`;
}
