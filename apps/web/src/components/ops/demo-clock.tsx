'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  formatDateTime,
  parsePgIntervalSeconds,
  toWarsawLocalInput,
  warsawLocalToDate,
} from '@/lib/ops/time';
import { usePolling } from './use-polling';

type ClockState = {
  /** `app_now()` z bazy w chwili odczytu. */
  appNowMs: number;
  /** Offset zegara demo w sekundach (z `settings.demo_time_offset`). */
  offsetSeconds: number;
  /** `performance.now()` w chwili odczytu – do płynnego tykania między odpytaniami. */
  fetchedAt: number;
};

/**
 * Zegar demo MOSiR: pokazuje `app_now()` i przesuwa czas aplikacji (`set_demo_time`).
 * „+15 min” = obecny offset + 15 min; „skok” = cel − realne „teraz” bazy (app_now − offset); „reset” = 0.
 */
export function DemoClock({ onChanged }: { onChanged?: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [clock, setClock] = useState<ClockState | null>(null);
  const [tick, setTick] = useState(() => performance.now());
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [now, setting] = await Promise.all([
      supabase.rpc('app_now'),
      supabase.from('settings').select('value').eq('key', 'demo_time_offset').single(),
    ]);
    if (now.error) throw new Error(now.error.message);
    if (setting.error) throw new Error(setting.error.message);
    if (typeof setting.data.value !== 'string') throw new Error('Nieprawidłowy offset zegara demo w settings.');
    setClock({
      appNowMs: new Date(now.data).getTime(),
      offsetSeconds: parsePgIntervalSeconds(setting.data.value),
      fetchedAt: performance.now(),
    });
  }, [supabase]);

  const pollError = usePolling(load, 3000);

  useEffect(() => {
    const id = setInterval(() => setTick(performance.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const displayMs = clock ? clock.appNowMs + (tick - clock.fetchedAt) : null;

  async function apply(offsetSeconds: number) {
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('set_demo_time', {
      p_offset: `${Math.round(offsetSeconds)} seconds`,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    await load().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    onChanged?.();
  }

  function jump() {
    if (!clock) return;
    try {
      const targetMs = warsawLocalToDate(target).getTime();
      // Realne „teraz” według zegara bazy, a nie przeglądarki – brak błędu z rozjechanych zegarów.
      const realNowMs = clock.appNowMs - clock.offsetSeconds * 1000 + (performance.now() - clock.fetchedAt);
      void apply((targetMs - realNowMs) / 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const shown = error ?? pollError;
  const offsetLabel = clock ? formatOffset(clock.offsetSeconds) : '…';

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-zinc-900">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-amber-800">Zegar demo</h2>
        <span className="text-xs text-amber-800">przesunięcie: {offsetLabel}</span>
      </div>
      <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
        {displayMs === null ? 'Ładowanie…' : formatDateTime(new Date(displayMs).toISOString())}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!clock || busy}
          onClick={() => clock && void apply(clock.offsetSeconds + 15 * 60)}
          className="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
        >
          +15 min
        </button>
        <input
          type="datetime-local"
          aria-label="Skocz do daty i godziny"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          onFocus={() => {
            if (!target && displayMs !== null) setTarget(toWarsawLocalInput(new Date(displayMs).toISOString()));
          }}
          className="rounded-md border border-amber-300 bg-white px-2 py-1 text-sm"
        />
        <button
          type="button"
          disabled={!clock || busy || !target}
          onClick={jump}
          className="rounded-md border border-amber-600 px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
        >
          Skocz
        </button>
        <button
          type="button"
          disabled={!clock || busy}
          onClick={() => void apply(0)}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-amber-800 underline hover:bg-amber-100 disabled:opacity-50"
        >
          Reset
        </button>
      </div>
      {shown && <p className="mt-2 text-sm text-red-700">{shown}</p>}
    </section>
  );
}

function formatOffset(seconds: number): string {
  if (seconds === 0) return 'brak (czas rzeczywisty)';
  const sign = seconds < 0 ? '−' : '+';
  let rest = Math.abs(Math.round(seconds));
  const days = Math.floor(rest / 86400);
  rest %= 86400;
  const hours = Math.floor(rest / 3600);
  const minutes = Math.floor((rest % 3600) / 60);
  return `${sign}${days ? `${days} d ` : ''}${hours} h ${minutes} min`;
}
