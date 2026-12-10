'use client';

import { useCallback, useMemo, useState } from 'react';
import { parseTstzrange, type Database } from '@mosir/shared';
import { createClient } from '@/lib/supabase/client';
import { formatDateTime, formatShort, formatTime } from '@/lib/ops/time';
import { IsoModel } from '@/components/iso-model';
import { PilotKpis } from './pilot-report';
import { DemoClock } from './demo-clock';
import {
  ACCESS_MODE_LABEL,
  DEVICE_KIND_LABEL,
  fetchFacilities,
  LOCK_KINDS,
  type OpsFacility,
} from './facilities';
import { usePolling } from './use-polling';
import { EventLog, EVENT_LABEL, type LogEvent } from './event-log';
import { EmergencyAccess, type EmergencyAction } from './emergency-access';
import { isLessonInProgress } from '@/lib/ops/device-state';
import { fetchLightStates } from './light-state';

type EventType = Database['public']['Enums']['event_type'];
type Named = { name: string } | null;

type CurrentReservation = {
  id: string;
  facility_id: string;
  /** tstzrange – PostgREST zwraca tekst zakresu; typy generowane mają `unknown`. */
  period: unknown;
  people_count: number | null;
  organizer: { display_name: string | null } | null;
};
type Alert = {
  id: string;
  facility_id: string;
  type: EventType;
  status: Database['public']['Enums']['alert_status'];
  created_at: string;
  facility: Named;
  device: Named;
};
type ServiceTask = {
  id: string;
  description: string;
  created_at: string;
  facility: Named;
  device: Named;
};
type ServiceCode = { pin: string; qr_token: string; valid_to: string };

type Snapshot = {
  facilities: OpsFacility[];
  reservations: CurrentReservation[];
  alerts: Alert[];
  events: LogEvent[];
  lights: Record<string, boolean>;
  tasks: ServiceTask[];
};

function errorText(e: unknown): string {
  return e && typeof e === 'object' && 'message' in e && typeof e.message === 'string'
    ? e.message
    : String(e);
}

/** Pulpit dyspozytora MOSiR: kafelki obiektów, alerty, zadania serwisu i log zdarzeń (odświeżanie co 3 s). */
export function Dispatcher() {
  const supabase = useMemo(() => createClient(), []);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [serviceCodes, setServiceCodes] = useState<Record<string, ServiceCode>>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [emergency, setEmergency] = useState<EmergencyAction | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    const now = await supabase.rpc('app_now');
    if (now.error) throw new Error(now.error.message);
    const instant = now.data;

    const [facilities, reservations, alerts, events, tasks] = await Promise.all([
      fetchFacilities(supabase),
      supabase
        .from('calendar_entries')
        .select(
          'id, facility_id, period, people_count, organizer:profiles!calendar_entries_organizer_id_fkey(display_name)',
        )
        .eq('kind', 'RESERVATION')
        .eq('status', 'PAID')
        // zakres zawiera chwilę app_now() – rezerwacja właśnie trwa
        .filter('period', 'cs', `[${instant},${instant}]`),
      supabase
        .from('alerts')
        .select(
          'id, facility_id, type, status, created_at, facility:facilities(name), device:devices(name)',
        )
        .in('status', ['OPEN', 'ACK'])
        .order('created_at', { ascending: false }),
      supabase
        .from('events')
        .select('id, at, type, payload, entry_id, facility:facilities(name), device:devices(name)')
        .lte('at', instant)
        .order('at', { ascending: false })
        .order('id', { ascending: false })
        .limit(30),
      supabase
        .from('service_tasks')
        .select('id, description, created_at, facility:facilities(name), device:devices(name)')
        .eq('status', 'TODO')
        .order('created_at', { ascending: false }),
    ]);
    for (const result of [reservations, alerts, events, tasks]) {
      if (result.error) throw new Error(result.error.message);
    }

    setSnapshot({
      facilities,
      reservations: reservations.data ?? [],
      alerts: alerts.data ?? [],
      events: events.data ?? [],
      tasks: tasks.data ?? [],
      lights: await fetchLightStates(
        supabase,
        facilities.flatMap((f) => f.devices.filter((d) => d.kind === 'LIGHT').map((d) => d.id)),
        instant,
      ),
    });
  }, [supabase]);

  const loadError = usePolling(load, 3000);

  /** Wykonuje akcję RPC, pokazuje wynik lub `error.message` (po polsku) i odświeża pulpit. */
  async function run(key: string, action: () => Promise<string>) {
    setBusyKey(key);
    setNotice(null);
    try {
      setNotice({ ok: true, text: await action() });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: errorText(e) });
    } finally {
      setBusyKey(null);
    }
  }

  async function accessAction(
    key: string,
    label: string,
    action: (reason?: string) => Promise<string>,
  ) {
    setBusyKey(key);
    setNotice(null);
    try {
      setNotice({ ok: true, text: await action() });
      await load();
    } catch (error) {
      if (isLessonInProgress(error)) {
        setEmergency({
          label,
          execute: async (reason) => {
            setNotice({ ok: true, text: await action(reason) });
            void load().catch((error) =>
              setNotice({
                ok: false,
                text: `Wykonano akcję, ale odświeżenie nie powiodło się: ${errorText(error)}`,
              }),
            );
          },
        });
      } else setNotice({ ok: false, text: errorText(error) });
    } finally {
      setBusyKey(null);
    }
  }

  function remoteOpen(deviceId: string, deviceName: string) {
    return accessAction(`open-${deviceId}`, `Zdalne otwarcie: ${deviceName}`, async (reason) => {
      const { error } = await supabase.rpc('remote_open', {
        p_device_id: deviceId,
        p_reason: reason ?? 'Dyspozytor – pulpit MOSiR',
        p_emergency: reason !== undefined,
      });
      if (error) throw error;
      return `Otwarto zdalnie: ${deviceName}.`;
    });
  }

  function issueServiceCode(facility: OpsFacility) {
    return accessAction(
      `code-${facility.id}`,
      `Kod serwisowy (30 min): ${facility.name}`,
      async (reason) => {
        const { data, error } = await supabase.rpc('issue_service_code', {
          p_facility_id: facility.id,
          p_emergency: reason !== undefined,
          ...(reason !== undefined ? { p_reason: reason } : {}),
        });
        if (error) throw error;
        const code = data[0];
        if (!code) throw new Error('Baza nie zwróciła kodu serwisowego.');
        setServiceCodes((prev) => ({ ...prev, [facility.id]: code }));
        return `Kod serwisowy dla „${facility.name}” ważny do ${formatTime(code.valid_to)}.`;
      },
    );
  }

  function setAlertStatus(alert: Alert, status: 'ACK' | 'RESOLVED') {
    return run(`alert-${alert.id}`, async () => {
      const { error } = await supabase.rpc('set_alert_status', {
        p_alert_id: alert.id,
        p_status: status,
      });
      if (error) throw new Error(error.message);
      return status === 'ACK' ? 'Alert przyjęty.' : 'Alert rozwiązany.';
    });
  }

  function completeTask(task: ServiceTask) {
    return run(`task-${task.id}`, async () => {
      const { error } = await supabase.rpc('complete_service_task', { p_task_id: task.id });
      if (error) throw new Error(error.message);
      return 'Zadanie serwisu zamknięte.';
    });
  }

  if (!snapshot) {
    return (
      <div className="space-y-4">
        <DemoClock onChanged={load} />
        <p className="text-muted-foreground">{loadError ?? 'Ładowanie pulpitu…'}</p>
      </div>
    );
  }

  const openAlertsByFacility = new Map<string, number>();
  for (const a of snapshot.alerts) {
    if (a.status === 'OPEN')
      openAlertsByFacility.set(a.facility_id, (openAlertsByFacility.get(a.facility_id) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      {emergency && <EmergencyAccess action={emergency} onClose={() => setEmergency(null)} />}
      <div className="space-y-3">
        <DemoClock onChanged={load} />
        <div className="flex flex-col justify-center gap-2">
          {loadError && (
            <p className="rounded-lg status-alert p-3 text-sm">
              Odświeżanie nie powiodło się: {loadError}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className={`rounded-lg p-3 text-sm ${notice.ok ? 'status-free' : 'status-alert'}`}
            >
              {notice.text}
            </p>
          )}
        </div>
      </div>

      <PilotKpis />

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">
            Obiekty <span className="text-muted-foreground">/ {snapshot.facilities.length}</span>
          </h2>
          <span className="status-pill status-neutral">Odświeżanie co 3 sekundy</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {snapshot.facilities.map((f) => {
            const current = snapshot.reservations.find((r) => r.facility_id === f.id);
            const range = current ? parseTstzrange(current.period) : null;
            const openAlerts = openAlertsByFacility.get(f.id) ?? 0;
            const code = serviceCodes[f.id];
            return (
              <article
                key={f.id}
                className={`overflow-hidden rounded-xl border bg-card p-4 ${openAlerts ? 'border-destructive' : 'border-border'}`}
              >
                <IsoModel kind={f.type} className="-mx-4 -mt-4 mb-4 w-[calc(100%+2rem)]" />
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{f.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {ACCESS_MODE_LABEL[f.access_mode]}
                    </p>
                  </div>
                  {openAlerts > 0 && (
                    <span className="status-pill status-alert">
                      {openAlerts} {openAlerts === 1 ? 'alert' : 'alerty'}
                    </span>
                  )}
                </div>

                <p
                  className={`mt-3 rounded-md px-3 py-2 text-sm ${current ? 'status-paid' : 'status-neutral'}`}
                >
                  {current ? (
                    <>
                      <span className="font-semibold">Trwa rezerwacja</span>
                      {range &&
                        ` ${formatTime(range.start.toISOString())}–${formatTime(range.end.toISOString())}`}
                      {current.organizer?.display_name && ` · ${current.organizer.display_name}`}
                      {current.people_count ? ` · ${current.people_count} os.` : null}
                    </>
                  ) : (
                    'Teraz brak rezerwacji'
                  )}
                </p>

                <p className="mt-3 text-xs text-muted-foreground">
                  {f.devices.filter((device) => device.online).length}/{f.devices.length} urządzeń
                  online
                  {f.devices.some(
                    (device) => device.battery_pct !== null && device.battery_pct < 20,
                  ) && <span className="font-semibold text-destructive"> · Niska bateria</span>}
                </p>
                {f.devices
                  .filter((d) => d.kind === 'LIGHT')
                  .map((d) => (
                    <p key={d.id} className="mt-2 text-sm font-medium">
                      Światło: {snapshot.lights[d.id] ? 'włączone' : 'wyłączone'}
                    </p>
                  ))}
                <details className="mt-3 border-t pt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-primary">
                    Urządzenia i dostęp
                  </summary>
                  <ul className="mt-3 space-y-1.5">
                    {f.devices.map((d) => (
                      <li
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${d.online ? 'bg-primary' : 'bg-destructive'}`}
                            title={d.online ? 'online' : 'offline'}
                          />
                          <span>
                            {d.name}
                            <span className="text-muted-foreground">
                              {' '}
                              · {DEVICE_KIND_LABEL[d.kind]}
                            </span>
                            {!d.online && (
                              <span className="font-semibold text-destructive"> · offline</span>
                            )}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          {d.battery_pct !== null && (
                            <span
                              className={`font-mono text-xs ${d.battery_pct < 20 ? 'font-bold text-destructive' : 'text-muted-foreground'}`}
                            >
                              {d.battery_pct}%
                            </span>
                          )}
                          {LOCK_KINDS.has(d.kind) && (
                            <button
                              type="button"
                              disabled={busyKey !== null || emergency !== null}
                              onClick={() => void remoteOpen(d.id, d.name)}
                              className="ops-button"
                            >
                              Otwórz zdalnie
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                    {f.devices.length === 0 && (
                      <li className="text-sm text-muted-foreground">Brak urządzeń.</li>
                    )}
                  </ul>

                  <div className="mt-3 border-t border-border pt-3">
                    <button
                      type="button"
                      disabled={busyKey !== null || emergency !== null}
                      onClick={() => void issueServiceCode(f)}
                      className="ops-primary w-full"
                    >
                      Wydaj kod serwisowy (30 min)
                    </button>
                    {code && (
                      <div className="mt-2 rounded-md status-pending p-2 text-xs">
                        <p>
                          PIN:{' '}
                          <span className="font-mono text-base font-bold tracking-widest">
                            {code.pin}
                          </span>
                        </p>
                        <p className="break-all">
                          Token QR: <span className="font-mono">{code.qr_token}</span>
                        </p>
                        <p className="text-muted-foreground">
                          Ważny do {formatDateTime(code.valid_to)}
                        </p>
                      </div>
                    )}
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel">
          <h2 className="mb-3 text-lg font-semibold">Alerty ({snapshot.alerts.length})</h2>
          <ul className="space-y-2">
            {snapshot.alerts.map((a) => (
              <li
                key={a.id}
                className={`rounded-lg border p-3 text-sm ${a.status === 'OPEN' ? 'status-alert border-border' : 'border-border bg-card'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-3">
                      {a.type === 'ALERT_BATTERY' && (
                        <IsoModel kind="battery" className="w-16 shrink-0" />
                      )}
                      <p className="font-semibold">{EVENT_LABEL[a.type]}</p>
                    </div>
                    <p className="text-muted-foreground">
                      {a.facility?.name}
                      {a.device && ` · ${a.device.name}`} · {formatShort(a.created_at)}
                      {a.status === 'ACK' && ' · przyjęty'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {a.status === 'OPEN' && (
                      <button
                        type="button"
                        disabled={busyKey !== null || emergency !== null}
                        onClick={() => void setAlertStatus(a, 'ACK')}
                        className="ops-button"
                      >
                        Potwierdź
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyKey !== null || emergency !== null}
                      onClick={() => void setAlertStatus(a, 'RESOLVED')}
                      className="ops-primary"
                    >
                      Rozwiąż
                    </button>
                  </div>
                </div>
              </li>
            ))}
            {snapshot.alerts.length === 0 && (
              <li className="text-sm text-muted-foreground">Brak otwartych alertów.</li>
            )}
          </ul>

          <h2 className="mb-3 mt-6 text-lg font-semibold">
            Zadania serwisu ({snapshot.tasks.length})
          </h2>
          <ul className="space-y-2">
            {snapshot.tasks.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{t.description}</p>
                  <p className="text-muted-foreground">
                    {t.facility?.name}
                    {t.device && ` · ${t.device.name}`} · {formatShort(t.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyKey !== null || emergency !== null}
                  onClick={() => void completeTask(t)}
                  className="ops-primary"
                >
                  Zamknij zadanie
                </button>
              </li>
            ))}
            {snapshot.tasks.length === 0 && (
              <li className="text-sm text-muted-foreground">Brak zadań do zrobienia.</li>
            )}
          </ul>
        </section>

        <section className="panel">
          <h2 className="mb-3 text-lg font-semibold">Log zdarzeń</h2>
          <EventLog events={snapshot.events} />
        </section>
      </div>
    </div>
  );
}
