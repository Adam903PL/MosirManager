import type { Database } from '@mosir/shared';

const TIME_ZONE = 'Europe/Warsaw';
type EntryStatus = Database['public']['Enums']['entry_status'];

type TicketValidityInput = {
  status: EntryStatus;
  appNowMs: number;
  credential: {
    validFrom: Date;
    validTo: Date;
    revokedAt: Date | null;
  } | null;
};

export function serverClockOffset(serverNowMs: number, deviceNowMs: number): number {
  return serverNowMs - deviceNowMs;
}

export function reservationRemainingMs(
  expiresAtMs: number | null,
  clockOffsetMs: number,
  deviceNowMs: number,
): number {
  return expiresAtMs === null ? 0 : Math.max(0, expiresAtMs - (deviceNowMs + clockOffsetMs));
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
  // Advance the civil date, so a DST day with 23/25 hours still means tomorrow.
  const tomorrow = new Date(todayKey + 'T12:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowKey = toWarsawDateKey(tomorrow);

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

export function getValidityState(ticket: TicketValidityInput): {
  label: string;
  detail: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
} {
  if (ticket.status !== 'PAID') {
    return {
      label: entryStatusLabel(ticket.status),
      detail:
        ticket.status === 'TO_RESCHEDULE'
          ? 'Szkoła zajęła ten termin. Wybierz nowy termin poniżej albo zwrot pieniędzy.'
          : 'Rezerwacja nie jest aktywna – kod dostępu nie obowiązuje.',
      tone:
        ticket.status === 'PENDING'
          ? 'warning'
          : ticket.status === 'REFUNDED'
            ? 'neutral'
            : 'danger',
    };
  }
  const cred = ticket.credential;
  if (!cred || cred.revokedAt !== null) {
    return {
      label: 'Kod unieważniony',
      detail: 'Brak aktywnego kodu dostępu dla tej rezerwacji.',
      tone: 'danger',
    };
  }

  const nowMs = ticket.appNowMs;
  const fromMs = cred.validFrom.getTime();
  const toMs = cred.validTo.getTime();

  if (nowMs < fromMs) {
    return {
      label: `aktywny za ${formatDurationUntil(fromMs - nowMs)}`,
      detail: `Kod działa od ${formatWarsawTime(cred.validFrom)} (10 min przed startem) do ${formatWarsawTime(cred.validTo)}.`,
      tone: 'primary',
    };
  }
  if (nowMs < toMs) {
    return {
      label: 'aktywny',
      detail: `Kod działa teraz – ważny jeszcze ${formatDurationUntil(toMs - nowMs)} (do ${formatWarsawTime(cred.validTo)}).`,
      tone: 'success',
    };
  }
  return {
    label: 'wygasł',
    detail: `Ważność kodu zakończyła się o ${formatWarsawTime(cred.validTo)}.`,
    tone: 'neutral',
  };
}
