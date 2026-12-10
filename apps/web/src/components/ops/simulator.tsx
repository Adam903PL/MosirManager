'use client';

import { useCallback, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { DemoClock } from './demo-clock';
import { DEVICE_KIND_LABEL, fetchFacilities, type OpsDevice, type OpsFacility } from './facilities';
import { fetchLightStates } from './light-state';
import { usePolling } from './use-polling';

type AccessResult = {
  granted: boolean;
  reason: string;
  code: string;
  deviceName: string;
  attempt: number;
};

const PIN_LENGTH = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'] as const;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      json && typeof json === 'object' && 'error' in json && typeof json.error === 'string'
        ? json.error
        : `Błąd serwera (${res.status}).`;
    throw new Error(message);
  }
  return json as T;
}

/** Symulator urządzeń: klawiatura zamka, token QR, bateria i łączność, zegar demo. */
export function Simulator() {
  const supabase = useMemo(() => createClient(), []);
  const [facilities, setFacilities] = useState<OpsFacility[]>([]);
  const [lights, setLights] = useState<Record<string, boolean>>({});
  const [facilityId, setFacilityId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const now = await supabase.rpc('app_now');
    if (now.error) throw new Error(now.error.message);
    const nextFacilities = await fetchFacilities(supabase);
    const nextLights = await fetchLightStates(
      supabase,
      nextFacilities.flatMap((f) => f.devices.filter((d) => d.kind === 'LIGHT').map((d) => d.id)),
      now.data,
    );
    setFacilities(nextFacilities);
    setLights(nextLights);
  }, [supabase]);
  const loadError = usePolling(load, 3000);

  const facility =
    facilities.find((f) => f.id === facilityId) ??
    facilities.find((f) => f.devices.some((d) => d.pathPosition !== null)) ??
    facilities[0] ??
    null;
  const device =
    facility?.devices.find((d) => d.id === deviceId) ??
    facility?.devices.find((d) => d.pathPosition !== null) ??
    facility?.devices[0] ??
    null;

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <aside className="panel space-y-6 self-start">
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Obiekt
          </h2>
          <ul className="space-y-1">
            {facilities.map((f) => (
              <li key={f.id}>
                <button
                  aria-pressed={f.id === facility?.id}
                  type="button"
                  onClick={() => {
                    setFacilityId(f.id);
                    setDeviceId(null);
                  }}
                  className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                    f.id === facility?.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-card hover:bg-accent hover:text-accent-foreground'
                  }`}
                >
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
        {facility && (
          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Urządzenie
            </h2>
            <ul className="space-y-1">
              {facility.devices.map((d) => (
                <li key={d.id}>
                  <button
                    aria-pressed={d.id === device?.id}
                    type="button"
                    onClick={() => setDeviceId(d.id)}
                    className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                      d.id === device?.id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-card hover:bg-accent hover:text-accent-foreground'
                    }`}
                  >
                    <span className="font-medium">
                      {d.pathPosition !== null && `${d.pathPosition}. `}
                      {d.name}
                    </span>
                    <span className="block text-xs opacity-100">
                      {DEVICE_KIND_LABEL[d.kind]}
                      {d.kind === 'LIGHT' &&
                        ` · Światło: ${lights[d.id] ? 'włączone' : 'wyłączone'}`}
                      {d.pathPosition === null && ' · poza ścieżką'}
                      {!d.online && ' · offline'}
                      {d.battery_pct !== null && ` · bateria ${d.battery_pct}%`}
                    </span>
                  </button>
                </li>
              ))}
              {facility.devices.length === 0 && (
                <li className="text-sm text-muted-foreground">Brak urządzeń.</li>
              )}
            </ul>
          </div>
        )}
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
      </aside>

      <div className="space-y-6">
        <DemoClock onChanged={load} />
        {device && facility ? (
          <>
            {device.kind === 'LIGHT' ? (
              <section className="panel">
                <h2 className="text-lg font-semibold">{device.name}</h2>
                <p className="mt-3 text-sm">
                  Światło: {lights[device.id] ? 'włączone' : 'wyłączone'}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  Automatycznie włączane na czas opłaconej rezerwacji i wyłączane 5 minut po jej
                  końcu.
                </p>
              </section>
            ) : (
              <LockPanel key={device.id} device={device} facilityName={facility.name} />
            )}
            <DeviceStatusPanel key={`status-${device.id}`} device={device} onReported={load} />
          </>
        ) : (
          <p className="text-muted-foreground">Wybierz obiekt i urządzenie.</p>
        )}
      </div>
    </div>
  );
}

function LockPanel({ device, facilityName }: { device: OpsDevice; facilityName: string }) {
  const [pin, setPin] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AccessResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(code: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await postJson<{ granted: boolean; reason: string }>('/api/simulator/validate', {
        deviceId: device.id,
        code,
      });
      setResult((prev) => ({
        ...res,
        code,
        deviceName: device.name,
        attempt: (prev?.attempt ?? 0) + 1,
      }));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setPin('');
    }
  }

  function press(key: (typeof KEYS)[number]) {
    if (busy) return;
    if (key === 'C') return setPin('');
    if (key === '⌫') return setPin((p) => p.slice(0, -1));
    const next = (pin + key).slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) void submit(next);
  }

  return (
    <section className="panel">
      <h2 className="text-lg font-semibold">
        {device.name} <span className="font-normal text-muted-foreground">· {facilityName}</span>
      </h2>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl bg-[var(--mm-nightPanel)] p-5 text-primary-foreground shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest">
              Czytnik / PIN
            </p>
            <span role="status" className="flex items-center gap-2 text-xs">
              <span
                aria-hidden="true"
                className={`h-3 w-3 rounded-full ring-4 ring-current/15 ${busy || !result ? 'bg-border text-border' : result.granted ? 'bg-[var(--status-free-bg)] text-[var(--status-free-bg)]' : 'bg-[var(--status-alert-bg)] text-[var(--status-alert-bg)]'}`}
              />
              {busy ? 'Sprawdzanie' : result ? (result.granted ? 'Otwarte' : 'Odmowa') : 'Gotowy'}
            </span>
          </div>
          <div
            className="mt-4 flex h-20 items-center justify-center gap-3 rounded-xl border border-current/20 bg-[var(--mm-night)] font-mono text-3xl text-[var(--mm-accent)]"
            aria-label="Wpisany PIN"
          >
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <span key={i}>{pin[i] ?? '·'}</span>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {KEYS.map((key) => (
              <button
                key={key}
                type="button"
                disabled={busy}
                onClick={() => press(key)}
                aria-label={key === 'C' ? 'Wyczyść PIN' : key === '⌫' ? 'Usuń ostatnią cyfrę' : key}
                className="h-14 rounded-lg border-b-4 border-border bg-card text-xl font-semibold text-foreground transition-colors hover:bg-accent active:translate-y-px disabled:opacity-50"
              >
                {key}
              </button>
            ))}
          </div>
        </div>
        <form
          className="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            if (qr.trim()) void submit(qr.trim());
          }}
        >
          <label htmlFor="qr-token" className="text-sm font-medium text-muted-foreground">
            Token QR (wklej z biletu)
          </label>
          <textarea
            id="qr-token"
            value={qr}
            onChange={(e) => setQr(e.target.value)}
            rows={3}
            className="mt-2 rounded-lg border border-border p-2 font-mono text-sm"
            placeholder="np. 3f9a…"
          />
          <button type="submit" disabled={busy || !qr.trim()} className="ops-primary mt-3">
            Zbliż kod QR
          </button>
        </form>
      </div>

      {busy && <p className="mt-4 text-sm text-muted-foreground">Sprawdzam kod…</p>}
      {error && <p className="mt-4 rounded-lg status-alert p-3 text-sm">{error}</p>}
      {result && !busy && (
        <div
          role="status"
          className={`mt-4 rounded-xl p-6 text-center ${result.granted ? 'status-free' : 'status-alert'}`}
        >
          <p className="text-3xl font-bold">{result.granted ? 'OTWARTE' : 'ODMOWA'}</p>
          <p className="mt-1 text-lg">{result.reason}</p>
          <p className="mt-2 text-xs opacity-100">
            {result.deviceName} · kod{' '}
            {result.code.length > 12 ? `${result.code.slice(0, 8)}…` : result.code} · próba{' '}
            {result.attempt}
          </p>
        </div>
      )}
    </section>
  );
}

function DeviceStatusPanel({
  device,
  onReported,
}: {
  device: OpsDevice;
  onReported: () => Promise<void>;
}) {
  const [battery, setBattery] = useState(device.battery_pct);
  const [online, setOnline] = useState(device.online);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function report() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await postJson<{ alerts: { id: string; type: string }[] }>(
        '/api/simulator/status',
        {
          deviceId: device.id,
          batteryPct: battery,
          online,
        },
      );
      const alertLabels = res.alerts.map((a) =>
        a.type === 'ALERT_BATTERY' ? 'niska bateria' : 'brak połączenia',
      );
      setMessage({
        ok: true,
        text: alertLabels.length
          ? `Status wysłany. Nowy alert u dyspozytora: ${alertLabels.join(', ')}.`
          : 'Status wysłany. Brak nowych alertów.',
      });
      await onReported();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2 className="text-lg font-semibold">Stan urządzenia</h2>
      <div className="mt-3 flex flex-wrap items-center gap-6">
        {battery !== null ? (
          <label className="flex items-center gap-3 text-sm">
            Bateria
            <input
              type="range"
              min={0}
              max={100}
              value={battery}
              onChange={(e) => setBattery(Number(e.target.value))}
              className="w-40 accent-primary"
            />
            <span
              className={`w-12 font-mono font-semibold ${battery < 20 ? 'text-destructive' : ''}`}
            >
              {battery}%
            </span>
          </label>
        ) : (
          <span className="text-sm text-muted-foreground">
            Urządzenie bez baterii (zasilanie sieciowe).
          </span>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={online}
            onChange={(e) => setOnline(e.target.checked)}
            role="switch"
            className="h-5 w-5 accent-primary"
          />
          Online
        </label>
        <button type="button" disabled={busy} onClick={() => void report()} className="ops-primary">
          Wyślij status
        </button>
      </div>
      {message && (
        <p className={`mt-3 text-sm ${message.ok ? 'text-primary' : 'text-destructive'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
