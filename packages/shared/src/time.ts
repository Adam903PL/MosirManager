import { TIME_ZONE } from './constants';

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
  if (!/^[[(].+,.+[)\]]$/.test(trimmed)) return null;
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

/** Przesunięcie strefy Europe/Warsaw względem UTC (w ms) w danej chwili – uwzględnia zmianę czasu. */
export function warsawOffsetMs(instantMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * Zamienia czas ścienny Lublina z `<input type="datetime-local">` („2026-12-19T10:00”) na chwilę w czasie.
 * Liczone w strefie Europe/Warsaw niezależnie od strefy przeglądarki.
 */
export function warsawLocalToDate(local: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) throw new Error('Podaj datę i godzinę w formacie RRRR-MM-DD GG:MM.');
  const wallAsUtc = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
  // Dwa przybliżenia wystarczają także w okolicy zmiany czasu (DST).
  let instant = wallAsUtc - warsawOffsetMs(wallAsUtc);
  instant = wallAsUtc - warsawOffsetMs(instant);
  if (new Date(instant + warsawOffsetMs(instant)).toISOString().slice(0, 16) !== local) {
    throw new Error('Podana data lub godzina nie istnieje w strefie Europe/Warsaw.');
  }
  return new Date(instant);
}
