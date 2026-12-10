import { warsawLocalToDate } from '@mosir/shared';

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

export function warsawInstant(day: string, hour = 0, minute = 0) {
  return warsawLocalToDate(
    `${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  );
}
