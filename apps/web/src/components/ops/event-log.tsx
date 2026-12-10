import type { Database, Json } from '@mosir/shared';
import { formatShort } from '@/lib/ops/time';
import { cn } from '@/lib/utils';

type EventType = Database['public']['Enums']['event_type'];
export type LogEvent = {
  id: number;
  at: string;
  type: EventType;
  payload: Json;
  facility: { name: string } | null;
  device: { name: string } | null;
  actor?: { display_name: string | null } | null;
  entry_id?: string | null;
};

export const EVENT_LABEL: Record<EventType, string> = {
  OPEN_OK: 'Otwarcie kodem',
  OPEN_DENIED: 'Odmowa wejścia',
  WRONG_CODE: 'Błędny kod',
  ALERT_BRUTE_FORCE: 'Alert: seria błędnych kodów',
  ALERT_BATTERY: 'Alert: niska bateria',
  ALERT_OFFLINE: 'Alert: urządzenie offline',
  REMOTE_OPEN: 'Zdalne otwarcie',
  SERVICE_CODE: 'Kod serwisowy',
  LIGHT_ON: 'Światło włączone',
  LIGHT_OFF: 'Światło wyłączone',
  INTERCOM_CALL: 'Domofon',
  BLOCK_CONFLICT: 'Kolizja z blokadą szkoły',
};

export function EventLog({ events }: { events: LogEvent[] }) {
  return (
    <ol className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
      {events.map((event) => {
        const payload =
          event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)
            ? event.payload
            : {};
        const emergency = payload.emergency === true;
        return (
          <li key={event.id} className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-2">
            <time
              dateTime={event.at}
              className="w-28 shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
            >
              {formatShort(event.at)}
            </time>
            <div className="min-w-0 flex-1">
              <span
                className={cn(
                  'font-medium',
                  (event.type.startsWith('ALERT_') || emergency) && 'text-destructive',
                  ['WRONG_CODE', 'OPEN_DENIED'].includes(event.type) &&
                    'text-[var(--status-pending-fg)]',
                )}
              >
                {EVENT_LABEL[event.type]}
              </span>
              {emergency && <span className="status-pill status-alert ml-2">awaryjnie</span>}
              {typeof payload.reason === 'string' && payload.reason && (
                <p
                  className={cn(
                    'break-words text-xs',
                    emergency ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  Powód: {payload.reason}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {event.facility?.name ?? '–'}
                {event.device && ` · ${event.device.name}`}
                {event.actor?.display_name && ` · ${event.actor.display_name}`}
                {event.entry_id && (
                  <span className="block break-all font-mono">Rezerwacja: {event.entry_id}</span>
                )}
                {typeof payload.credential_kind === 'string' && (
                  <span className="block">
                    {payload.credential_kind === 'SERVICE'
                      ? 'Kod serwisowy'
                      : 'Kod rezerwacji grupowej'}
                  </span>
                )}
              </p>
            </div>
          </li>
        );
      })}
      {events.length === 0 && <li className="px-3 py-2 text-muted-foreground">Brak zdarzeń.</li>}
    </ol>
  );
}
