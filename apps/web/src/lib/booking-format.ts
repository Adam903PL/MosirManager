import { parseTstzrange } from '@mosir/shared';

export function periodBounds(period: unknown): [Date, Date] | null {
  const range = parseTstzrange(period);
  return range ? [range.start, range.end] : null;
}

export function warsawDate(date: Date | string) {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date));
}
