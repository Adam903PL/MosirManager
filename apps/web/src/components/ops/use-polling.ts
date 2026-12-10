'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Woła `load` od razu i potem co `intervalMs` (bez nakładania się wywołań).
 * Zwraca komunikat ostatniego błędu albo `null`, gdy ostatnie odświeżenie się udało.
 */
export function usePolling(load: () => Promise<void>, intervalMs: number): string | null {
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (running.current) return;
      running.current = true;
      try {
        await load();
        if (!cancelled) setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        running.current = false;
      }
    }

    void run();
    const id = setInterval(() => void run(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [load, intervalMs]);

  return error;
}
