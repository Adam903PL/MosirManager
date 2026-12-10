'use client';

import { useCallback, useState } from 'react';
import type { Database } from '@mosir/shared';
import { createClient } from '@/lib/supabase/client';
import { EventLog, type LogEvent } from '@/components/ops/event-log';
import { PilotReport } from '@/components/ops/pilot-report';
import { usePolling } from '@/components/ops/use-polling';

type TimetableRow = Database['public']['Tables']['school_timetable']['Row'] & {
  facility: { name: string } | null;
};
const weekdays = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'];

export function SchoolOverview({ facilityIds }: { facilityIds: string[] }) {
  const [events, setEvents] = useState<LogEvent[] | null>(null);
  const [timetable, setTimetable] = useState<TimetableRow[] | null>(null);
  const loadEvents = useCallback(async () => {
    const db = createClient();
    const now = await db.rpc('app_now');
    if (now.error) throw new Error(now.error.message);
    const { data, error } = await db
      .from('events')
      .select(
        'id, at, type, payload, entry_id, facility:facilities(name), device:devices(name), actor:profiles!events_actor_id_fkey(display_name)',
      )
      .in('facility_id', facilityIds)
      .lte('at', now.data)
      .order('at', { ascending: false })
      .order('id', { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    setEvents(data);
  }, [facilityIds]);
  const eventsError = usePolling(loadEvents, 10000);
  const loadTimetable = useCallback(async () => {
    const { data, error } = await createClient()
      .from('school_timetable')
      .select('id, facility_id, weekday, start_time, end_time, reason, facility:facilities(name)')
      .in('facility_id', facilityIds)
      .order('facility_id')
      .order('weekday')
      .order('start_time');
    if (error) throw new Error(error.message);
    setTimetable(data);
  }, [facilityIds]);
  const timetableError = usePolling(loadTimetable, 60000);

  return (
    <div className="space-y-6">
      <section className="panel space-y-3" aria-label="Ostatnie zdarzenia szkoły">
        <h2 className="text-xl font-semibold">Ostatnie zdarzenia</h2>
        <p className="text-sm text-muted-foreground">
          20 ostatnich zdarzeń wszystkich obiektów Twoich szkół. Czas w Europe/Warsaw, odświeżanie
          co 10 s.
        </p>
        {eventsError && (
          <p role="alert" className="text-sm text-destructive">
            Nie udało się odświeżyć zdarzeń: {eventsError}
          </p>
        )}
        {events ? (
          <EventLog events={events} />
        ) : (
          !eventsError && <p role="status">Ładowanie zdarzeń…</p>
        )}
      </section>
      <PilotReport school />
      <section className="panel space-y-3" aria-label="Stały plan lekcji">
        <h2 className="text-xl font-semibold">Stały plan lekcji</h2>
        <p className="text-sm text-muted-foreground">
          Tygodniowy harmonogram szkoły, godziny w Europe/Warsaw. Zmiany planu zgłoś do MOSiR.
        </p>
        {timetableError && (
          <p role="alert" className="text-sm text-destructive">
            Nie udało się pobrać planu: {timetableError}
          </p>
        )}
        {!timetable && !timetableError && <p role="status">Ładowanie planu lekcji…</p>}
        {timetable?.length === 0 && (
          <p className="text-sm">Brak stałego planu lekcji. Uzgodnij harmonogram z MOSiR.</p>
        )}
        {!!timetable?.length && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Stały tygodniowy plan lekcji, tylko do odczytu</caption>
              <thead className="bg-muted">
                <tr>
                  {['Obiekt', 'Dzień tygodnia', 'Godziny', 'Powód'].map((label) => (
                    <th scope="col" key={label} className="p-3 font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {timetable.map((row) => (
                  <tr key={row.id} className="border-t">
                    <th scope="row" className="p-3 font-medium">
                      {row.facility?.name ?? '–'}
                    </th>
                    <td className="p-3">{weekdays[row.weekday - 1]}</td>
                    <td className="whitespace-nowrap p-3 tabular-nums">
                      {row.start_time.slice(0, 5)}–{row.end_time.slice(0, 5)}
                    </td>
                    <td className="p-3">{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
