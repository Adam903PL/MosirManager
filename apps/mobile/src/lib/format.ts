import type { Database } from '@mosir/shared';

type FacilityType = Database['public']['Enums']['facility_type'];
type AccessMode = Database['public']['Enums']['access_mode'];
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

export { parsePgTimestamp, parseTstzrange } from '@mosir/shared';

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

export {
  entryStatusLabel,
  toWarsawDateKey,
  formatWarsawTime,
  formatWarsawDateHeader,
  formatWarsawDateRange,
  formatCountdownMmSs,
  formatDurationUntil,
} from './booking';
