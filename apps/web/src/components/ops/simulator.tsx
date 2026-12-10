'use client';

import { useCallback, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { DemoClock } from './demo-clock';
import { DEVICE_KIND_LABEL, fetchFacilities, type OpsDevice, type OpsFacility } from './facilities';
import { usePolling } from './use-polling';

type AccessResult = { granted: boolean; reason: string; code: string; deviceName: string; attempt: number };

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
  const [facilityId, setFacilityId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFacilities(await fetchFacilities(supabase));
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
      <aside className="space-y-4">
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Obiekt</h2>
          <ul className="space-y-1">
            {facilities.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => {
                    setFacilityId(f.id);
                    setDeviceId(null);
                  }}
                  className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                    f.id === facility?.id ? 'bg-zinc-900 text-white' : 'bg-white hover:bg-zinc-100'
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
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Urządzenie</h2>
            <ul className="space-y-1">
              {facility.devices.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => setDeviceId(d.id)}
                    className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                      d.id === device?.id ? 'bg-zinc-900 text-white' : 'bg-white hover:bg-zinc-100'
                    }`}
                  >
                    <span className="font-medium">
                      {d.pathPosition !== null && `${d.pathPosition}. `}
                      {d.name}
                    </span>
                    <span className="block text-xs opacity-70">
                      {DEVICE_KIND_LABEL[d.kind]}
                      {d.pathPosition === null && ' · poza ścieżką'}
                      {!d.online && ' · offline'}
                      {d.battery_pct !== null && ` · bateria ${d.battery_pct}%`}
                    </span>
                  </button>
                </li>
              ))}
              {facility.devices.length === 0 && <li className="text-sm text-zinc-500">Brak urządzeń.</li>}
            </ul>
          </div>
        )}
        {loadError && <p className="text-sm text-red-700">{loadError}</p>}
      </aside>

      <div className="space-y-6">
        <DemoClock />
        {device && facility ? (
          <>
            <LockPanel key={device.id} device={device} facilityName={facility.name} />
            <DeviceStatusPanel key={`status-${device.id}`} device={device} onReported={load} />
          </>
        ) : (
          <p className="text-zinc-500">Wybierz obiekt i urządzenie.</p>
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
      setResult((prev) => ({ ...res, code, deviceName: device.name, attempt: (prev?.attempt ?? 0) + 1 }));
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
    <section className="rounded-xl border border-zinc-200 bg-white p-5">
      <h2 className="text-lg font-semibold">
        {device.name} <span className="font-normal text-zinc-500">· {facilityName}</span>
      </h2>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-zinc-600">Klawiatura PIN</p>
          <div
            className="mt-2 flex h-14 items-center justify-center gap-3 rounded-lg bg-zinc-900 font-mono text-3xl text-white"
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
                className="h-12 rounded-lg bg-zinc-100 text-xl font-semibold hover:bg-zinc-200 disabled:opacity-50"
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
          <label htmlFor="qr-token" className="text-sm font-medium text-zinc-600">
            Token QR (wklej z biletu)
          </label>
          <textarea
            id="qr-token"
            value={qr}
            onChange={(e) => setQr(e.target.value)}
            rows={3}
            className="mt-2 rounded-lg border border-zinc-300 p-2 font-mono text-sm"
            placeholder="np. 3f9a…"
          />
          <button
            type="submit"
            disabled={busy || !qr.trim()}
            className="mt-2 rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            Zbliż kod QR
          </button>
        </form>
      </div>

      {busy && <p className="mt-4 text-sm text-zinc-500">Sprawdzam kod…</p>}
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {result && !busy && (
        <div
          role="status"
          className={`mt-4 rounded-xl p-6 text-center text-white ${result.granted ? 'bg-green-600' : 'bg-red-600'}`}
        >
          <p className="text-3xl font-bold">{result.granted ? 'OTWARTE' : 'ODMOWA'}</p>
          <p className="mt-1 text-lg">{result.reason}</p>
          <p className="mt-2 text-xs opacity-80">
            {result.deviceName} · kod {result.code.length > 12 ? `${result.code.slice(0, 8)}…` : result.code} · próba{' '}
            {result.attempt}
          </p>
        </div>
      )}
    </section>
  );
}

function DeviceStatusPanel({ device, onReported }: { device: OpsDevice; onReported: () => Promise<void> }) {
  const [battery, setBattery] = useState(device.battery_pct);
  const [online, setOnline] = useState(device.online);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function report() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await postJson<{ alerts: { id: string; type: string }[] }>('/api/simulator/status', {
        deviceId: device.id,
        batteryPct: battery,
        online,
      });
      const alertLabels = res.alerts.map((a) => (a.type === 'ALERT_BATTERY' ? 'niska bateria' : 'brak połączenia'));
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
    <section className="rounded-xl border border-zinc-200 bg-white p-5">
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
              className="w-48"
            />
            <span className={`w-12 font-mono font-semibold ${battery < 20 ? 'text-red-600' : ''}`}>{battery}%</span>
          </label>
        ) : (
          <span className="text-sm text-zinc-500">Urządzenie bez baterii (zasilanie sieciowe).</span>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} className="h-4 w-4" />
          Online
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void report()}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          Wyślij status
        </button>
      </div>
      {message && <p className={`mt-3 text-sm ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>}
    </section>
  );
}
