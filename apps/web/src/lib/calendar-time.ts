export const warsawDay = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

export function shiftDay(day: string, count: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function monday(day: string) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return shiftDay(day, -(weekday === 0 ? 6 : weekday - 1));
}

// Kalendarz operuje na datach lokalnych, więc offset wyliczamy osobno dla każdego dnia (DST).
export function warsawInstant(day: string, hour = 0, minute = 0) {
  const wall = new Date(
    `${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`,
  ).getTime();
  let result = wall;
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Warsaw',
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date(result));
    const offset = parts
      .find((part) => part.type === 'timeZoneName')
      ?.value.match(/GMT([+-])(\d+)(?::(\d+))?/);
    const minutes = offset
      ? (Number(offset[2]) * 60 + Number(offset[3] || 0)) * (offset[1] === '-' ? -1 : 1)
      : 0;
    result = wall - minutes * 60_000;
  }
  return new Date(result);
}
