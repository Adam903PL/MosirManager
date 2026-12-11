import type { Database } from '@mosir/shared';

type EntryStatus = Database['public']['Enums']['entry_status'];

export type NotificationTone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

export type NotificationPresentation = {
  /** Krótka etykieta rodzaju wiadomości (plakietka). */
  kindLabel: string;
  tone: NotificationTone;
  /** Wezwanie do działania; null, gdy wiadomość nie prowadzi do rezerwacji. */
  cta: string | null;
};

/**
 * Jak pokazać powiadomienie: zależy od bieżącego stanu rezerwacji, a nie od treści wiadomości.
 * Dzięki temu po przeniesieniu terminu ta sama wiadomość prowadzi już do biletu, a nie do wyboru terminu.
 */
export function presentNotification(entryStatus: EntryStatus | null): NotificationPresentation {
  switch (entryStatus) {
    case null:
      return { kindLabel: 'Informacja', tone: 'neutral', cta: null };
    case 'TO_RESCHEDULE':
      return {
        kindLabel: 'Odwołany termin',
        tone: 'danger',
        cta: 'Zobacz, co się stało, i wybierz nowy termin →',
      };
    case 'PAID':
    case 'ACTIVE':
      return { kindLabel: 'Termin aktualny', tone: 'success', cta: 'Zobacz bilet →' };
    case 'REFUNDED':
      return { kindLabel: 'Zwrot', tone: 'neutral', cta: 'Zobacz szczegóły →' };
    case 'CANCELLED':
    case 'EXPIRED':
      return { kindLabel: 'Odwołana rezerwacja', tone: 'danger', cta: 'Zobacz szczegóły →' };
    case 'PENDING':
      return { kindLabel: 'Czeka na płatność', tone: 'warning', cta: 'Zobacz szczegóły →' };
  }
}

const warsawParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function partsOf(date: Date): Record<'year' | 'month' | 'day' | 'hour' | 'minute', string> {
  const parts = Object.fromEntries(warsawParts.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
  };
}

/** „dziś, 09:21”, „wczoraj, 18:05” albo „08.12, 18:05” – w Europe/Warsaw. */
export function formatNotificationTime(created: Date, now: Date): string {
  const c = partsOf(created);
  const dayKey = (p: ReturnType<typeof partsOf>) => `${p.year}-${p.month}-${p.day}`;
  const time = `${c.hour}:${c.minute}`;
  if (dayKey(c) === dayKey(partsOf(now))) return `dziś, ${time}`;
  if (dayKey(c) === dayKey(partsOf(new Date(now.getTime() - 86_400_000))))
    return `wczoraj, ${time}`;
  return `${c.day}.${c.month}, ${time}`;
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** Ekran powiadomień zgłasza zmianę liczby nieprzeczytanych, a plakietka zakładki odświeża się od razu. */
export function onUnreadChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitUnreadChanged(): void {
  for (const listener of listeners) listener();
}
