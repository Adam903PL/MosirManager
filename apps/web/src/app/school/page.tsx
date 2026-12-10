import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getViewer } from '@/lib/viewer';
import { homeByRole } from '@/lib/auth-profile';
import { periodBounds } from '@/lib/booking-format';
import { monday, shiftDay, warsawDay, warsawInstant } from '@/lib/calendar-time';
import { cn } from '@/lib/utils';
import { BlockForm } from './block-form';
import { BlockList } from './block-list';
import { groupSchoolBlocks } from './school-blocks';
import { SchoolOverview } from './school-overview';

type SchoolPageProps = {
  searchParams: Promise<{ facility?: string; week?: string }>;
};

export default function SchoolPage(props: SchoolPageProps) {
  return (
    <Suspense fallback={<p role="status">Ładowanie kalendarza…</p>}>
      <SchoolCalendar {...props} />
    </Suspense>
  );
}

async function SchoolCalendar({ searchParams }: SchoolPageProps) {
  const viewer = await getViewer();
  if (!viewer || !['school_admin', 'super_admin'].includes(viewer.role)) {
    redirect(viewer ? homeByRole[viewer.role] : '/login');
  }
  const query = await searchParams;
  const db = await createClient();
  let facilitiesQuery = db.from('facilities').select('id, name, school_id').order('name');
  if (viewer.role === 'school_admin') {
    const { data: assignments, error } = await db
      .from('school_admins')
      .select('school_id')
      .eq('user_id', viewer.id);
    if (error) throw new Error('Nie udało się pobrać przypisanych szkół.');
    facilitiesQuery = facilitiesQuery.in(
      'school_id',
      (assignments || []).map((row) => row.school_id),
    );
  }
  const { data: facilities, error } = await facilitiesQuery;
  if (error) throw new Error('Nie udało się pobrać obiektów.');
  const facility = facilities?.find((row) => row.id === query.facility) || facilities?.[0];
  if (!facility) return <p>Nie masz jeszcze przypisanych obiektów. Skontaktuj się z MOSiR.</p>;
  const { data: now, error: clockError } = await db.rpc('app_now');
  if (clockError) throw new Error('Nie udało się odczytać zegara.');
  const requested =
    query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) && Number.isFinite(Date.parse(query.week))
      ? query.week
      : warsawDay(new Date(now));
  const week = monday(requested);
  const days = Array.from({ length: 7 }, (_, index) => shiftDay(week, index));
  const expiry = await db.rpc('expire_pending');
  if (expiry.error) throw new Error('Nie udało się odświeżyć statusów rezerwacji.');
  const [
    { data: entries, error: calendarError },
    { data: hours, error: hoursError },
    { data: blocks, error: blocksError },
  ] = await Promise.all([
    db
      .from('calendar_entries')
      .select('id, kind, status, period, reason')
      .eq('facility_id', facility.id)
      .in('status', ['ACTIVE', 'PENDING', 'PAID'])
      .overlaps(
        'period',
        `[${warsawInstant(week).toISOString()},${warsawInstant(shiftDay(week, 7)).toISOString()})`,
      ),
    db
      .from('operator_hours')
      .select('weekday, open_time, close_time')
      .eq('facility_id', facility.id),
    db
      .from('calendar_entries')
      .select('id, period, reason, created_by, created_at')
      .eq('facility_id', facility.id)
      .eq('kind', 'SCHOOL_BLOCK')
      .eq('status', 'ACTIVE')
      .not('created_by', 'is', null),
  ]);
  if (calendarError || hoursError || blocksError)
    throw new Error('Nie udało się pobrać kalendarza.');
  const removableBlocks = groupSchoolBlocks(
    (blocks || []).flatMap((block) => {
      const bounds = periodBounds(block.period);
      return bounds
        ? [{ ...block, startsAt: bounds[0].toISOString(), endsAt: bounds[1].toISOString() }]
        : [];
    }),
    now,
  );
  const href = (day: string) => `/school?facility=${facility.id}&week=${day}`;
  return (
    <section className="flex flex-col gap-6">
      <div>
        <p className="eyebrow mb-2">Panel szkoły / Europe/Warsaw</p>
        <h1 className="text-3xl font-bold sm:text-4xl">Kalendarz tygodnia</h1>
      </div>
      <form className="flex flex-wrap items-end gap-3" action="/school">
        <label className="flex flex-col gap-2 text-sm">
          Obiekt
          <select name="facility" defaultValue={facility.id} className="ops-field">
            {facilities?.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <input type="hidden" name="week" value={week} />
        <button className="ops-button" type="submit">
          Pokaż
        </button>
      </form>

      <nav
        aria-label="Wybór tygodnia"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <Link className="ops-button" href={href(shiftDay(week, -7))}>
          ← Poprzedni tydzień
        </Link>
        <strong>
          {days[0]} – {days[6]}
        </strong>
        <Link className="ops-button" href={href(shiftDay(week, 7))}>
          Następny tydzień →
        </Link>
      </nav>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-3">
          <div aria-label="Legenda kalendarza" className="flex flex-wrap gap-2">
            <span className="status-pill status-school">Czas szkoły</span>
            <span className="status-pill status-paid">Opłacona</span>
            <span className="status-pill status-pending">Czeka na płatność</span>
            <span className="status-pill status-alert">Blokada MOSiR</span>
            <span className="status-pill status-free">Wolne</span>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <caption className="sr-only">
                {facility.name}, tydzień od {week}
              </caption>
              <thead>
                <tr className="bg-muted">
                  <th scope="col" className="p-3">
                    Godzina
                  </th>
                  {days.map((day) => (
                    <th scope="col" key={day} className="p-3">
                      {new Intl.DateTimeFormat('pl-PL', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'numeric',
                        timeZone: 'UTC',
                      }).format(new Date(`${day}T12:00Z`))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 15 }, (_, index) => index + 7).map((hour) => (
                  <tr key={hour}>
                    <th
                      scope="row"
                      className="whitespace-nowrap border-t p-2 text-xs font-normal tabular-nums"
                    >
                      {hour}:00–{hour + 1}:00
                    </th>
                    {days.map((day, index) => {
                      const start = warsawInstant(day, hour).getTime();
                      const end = warsawInstant(day, hour + 1).getTime();
                      const matches =
                        entries?.filter((entry) => {
                          const bounds = periodBounds(entry.period);
                          return bounds && bounds[0].getTime() < end && bounds[1].getTime() > start;
                        }) || [];
                      const operator = hours?.find((row) => row.weekday === index + 1);
                      const available =
                        operator &&
                        operator.open_time <= `${String(hour).padStart(2, '0')}:00:00` &&
                        operator.close_time >= `${String(hour + 1).padStart(2, '0')}:00:00`;
                      return (
                        <td key={day} className="h-12 border-l border-t p-1 align-top">
                          {matches.length ? (
                            matches.map((entry) => (
                              <div
                                key={entry.id}
                                title={entry.reason || undefined}
                                className={cn(
                                  'rounded p-2 text-xs',
                                  entry.kind === 'SCHOOL_BLOCK'
                                    ? 'status-school'
                                    : entry.kind === 'OPERATOR_BLOCK'
                                      ? 'status-alert'
                                      : entry.status === 'PAID'
                                        ? 'status-paid'
                                        : 'status-pending',
                                )}
                              >
                                {entry.kind === 'SCHOOL_BLOCK'
                                  ? 'Czas szkoły'
                                  : entry.kind === 'OPERATOR_BLOCK'
                                    ? 'Blokada MOSiR'
                                    : entry.status === 'PAID'
                                      ? 'Opłacona'
                                      : 'Oczekuje na płatność'}
                                {entry.reason && <span className="sr-only">{entry.reason}</span>}
                              </div>
                            ))
                          ) : (
                            <span
                              className={cn(
                                'block rounded p-2 text-xs',
                                available ? 'status-free' : 'text-muted-foreground',
                              )}
                            >
                              {available ? 'Wolne' : 'Poza godzinami operatora'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <BlockForm key={facility.id} facilityId={facility.id} />
      </div>
      <BlockList key={facility.id} blocks={removableBlocks} facilityName={facility.name} />
      <SchoolOverview facilityIds={(facilities ?? []).map((row) => row.id)} />
    </section>
  );
}
