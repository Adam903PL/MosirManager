import { TIME_ZONE, warsawOffsetMs } from '@mosir/shared';

const dateTimeFormat = new Intl.DateTimeFormat('pl-PL', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const timeFormat = new Intl.DateTimeFormat('pl-PL', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

const shortFormat = new Intl.DateTimeFormat('pl-PL', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Pełna data i godzina w strefie Europe/Warsaw, np. „czw., 10.12.2026, 19:05:12”. */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** Godzina w strefie Europe/Warsaw, np. „19:00”. */
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

/** Krótki znacznik do logu zdarzeń, np. „10.12, 19:05:12”. */
export function formatShort(iso: string): string {
  return shortFormat.format(new Date(iso));
}

export { warsawLocalToDate } from '@mosir/shared';

/** Chwila jako wartość `<input type="datetime-local">` w strefie Europe/Warsaw. */
export function toWarsawLocalInput(iso: string): string {
  const instant = new Date(iso).getTime();
  const wall = new Date(instant + warsawOffsetMs(instant));
  return wall.toISOString().slice(0, 16);
}

/**
 * Parsuje interwał Postgresa w formacie wyjściowym `postgres` (tak `set_demo_time` zapisuje offset
 * zegara demo w `settings`), np. „00:15:00”, „7 days 03:00:00”, „-00:05:00”, „0 seconds” – na sekundy.
 */
export function parsePgIntervalSeconds(text: string): number {
  let total = 0;
  let rest = text.trim();

  const units: Record<string, number> = {
    year: 365 * 86400,
    mon: 30 * 86400,
    day: 86400,
    hour: 3600,
    min: 60,
    sec: 1,
  };
  rest = rest.replace(
    /(-?\d+(?:\.\d+)?)\s*(years?|months?|mons?|days?|hours?|minutes?|mins?|seconds?|secs?)/g,
    (_, value: string, unit: string) => {
      const key = Object.keys(units).find((u) => unit.startsWith(u));
      if (!key) throw new Error(`Nieznana jednostka interwału: ${unit}`);
      total += Number(value) * units[key];
      return '';
    },
  );

  rest = rest.trim();
  if (rest) {
    const time = /^([+-])?(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(rest);
    if (!time) throw new Error(`Nie rozumiem offsetu zegara demo: „${text}”.`);
    const seconds = Number(time[2]) * 3600 + Number(time[3]) * 60 + Number(time[4]);
    total += time[1] === '-' ? -seconds : seconds;
  }
  return total;
}
