export function periodBounds(period: unknown): [Date, Date] | null {
  if (typeof period !== 'string') return null;
  const parts = period
    .slice(1, -1)
    .split(',')
    .map((part) => new Date(part.replaceAll('"', '')));
  return parts.length === 2 && parts.every((date) => Number.isFinite(date.getTime()))
    ? [parts[0], parts[1]]
    : null;
}

export function warsawDate(date: Date | string) {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date));
}
