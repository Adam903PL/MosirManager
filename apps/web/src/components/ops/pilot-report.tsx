'use client';

import { useCallback, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { shiftDay, warsawDay } from '@/lib/calendar-time';
import { reportCsv, reportRangeError, reportTotals, type PilotRow } from '@/lib/ops/pilot-report';
import { usePolling } from './use-polling';

const number = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
type Report = { rows: PilotRow[]; baseline: number; from: string; to: string };

async function fetchReport(from: string, to: string): Promise<Report> {
  const db = createClient();
  const [report, setting] = await Promise.all([
    db.rpc('pilot_report', { p_from: from, p_to: to }),
    db.from('settings').select('value').eq('key', 'pilot_baseline_pct').single(),
  ]);
  if (report.error) throw new Error(report.error.message);
  if (setting.error) throw new Error(setting.error.message);
  const baseline = Number(setting.data.value);
  if (!Number.isFinite(baseline) || setting.data.value === null)
    throw new Error('Nie udało się odczytać bazowego wykorzystania pilotażu.');
  return { rows: report.data, baseline, from, to };
}

async function reportDay() {
  const { data, error } = await createClient().rpc('app_now');
  if (error) throw new Error(error.message);
  return warsawDay(new Date(data));
}

export function PilotKpis() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const load = useCallback(async () => {
    const today = await reportDay();
    setReports(
      await Promise.all([fetchReport(today, today), fetchReport(shiftDay(today, -6), today)]),
    );
  }, []);
  const error = usePolling(load, 30000);
  return (
    <section className="panel space-y-3" aria-label="Wskaźniki pilotażu">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Pilotaż · wykorzystanie obiektów</h2>
        <a href="/admin/raport" className="text-sm font-semibold text-primary underline">
          Raport dla gminy →
        </a>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Nie udało się odświeżyć KPI: {error}
        </p>
      )}
      {!reports && !error && <p role="status">Ładowanie wskaźników…</p>}
      {reports?.map((report, index) => {
        const total = reportTotals(report.rows);
        return (
          <div key={index} className="space-y-2 border-t pt-3">
            <h3 className="text-sm font-semibold">
              {index === 0 ? 'Dziś' : 'Ostatnie 7 dni'} · {report.from} – {report.to}
            </h3>
            <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums lg:grid-cols-5">
              {[
                [
                  'Wykorzystanie / cel',
                  `${number.format(total.utilization_pct)}% / ${number.format(report.baseline * 1.5)}%`,
                ],
                [
                  'Godziny zajęte / udostępnione',
                  `${number.format(total.booked_hours)} / ${number.format(total.offered_hours)} h`,
                ],
                ['Przychód', money.format(total.revenue_pln)],
                ['Wejścia', number.format(total.entries)],
                ['Incydenty', number.format(total.incidents)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">
        Cel: +50% wobec bazowego wykorzystania. Odświeżanie co 30 s.
      </p>
    </section>
  );
}

export function PilotReport({ school = false }: { school?: boolean }) {
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [draftFrom, setDraftFrom] = useState<string | null>(null);
  const [draftTo, setDraftTo] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const load = useCallback(async () => {
    const to = range?.to ?? (await reportDay());
    const from = range?.from ?? shiftDay(to, -29);
    setReport(await fetchReport(from, to));
  }, [range]);
  const error = usePolling(load, 30000);

  function download() {
    if (!report) return;
    const url = URL.createObjectURL(
      new Blob([reportCsv(report.rows, report.from, report.to, report.baseline)], {
        type: 'text/csv;charset=utf-8;',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `raport-pilotazu-${report.from}-${report.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section
      className="panel pilot-report space-y-4"
      aria-label={school ? 'Raport szkoły' : 'Raport pilotażu'}
    >
      <h2 className="text-xl font-semibold">
        {school ? 'Raport szkoły' : 'Raport pilotażu dla gminy'}
      </h2>
      {!school && (
        <form
          className="report-controls flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const from = draftFrom ?? report?.from ?? range?.from ?? '';
            const to = draftTo ?? report?.to ?? range?.to ?? '';
            const message = reportRangeError(from, to);
            setValidation(message);
            if (!message) {
              setReport(null);
              setRange({ from, to });
            }
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            Od
            <input
              className="ops-field"
              type="date"
              required
              value={draftFrom ?? report?.from ?? range?.from ?? ''}
              onChange={(event) => setDraftFrom(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Do
            <input
              className="ops-field"
              type="date"
              required
              value={draftTo ?? report?.to ?? range?.to ?? ''}
              onChange={(event) => setDraftTo(event.target.value)}
            />
          </label>
          <button className="ops-primary" type="submit">
            Pokaż raport
          </button>
          <button className="ops-button" type="button" disabled={!report} onClick={download}>
            Eksport CSV
          </button>
          <button
            className="ops-button"
            type="button"
            disabled={!report}
            onClick={() => window.print()}
          >
            Drukuj
          </button>
          <p className="text-xs text-muted-foreground">Maksymalnie 92 dni, daty w Europe/Warsaw.</p>
        </form>
      )}
      {validation && (
        <p role="alert" className="text-sm text-destructive">
          {validation}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Nie udało się odświeżyć raportu: {error}
        </p>
      )}
      {!report && !error && <p role="status">Ładowanie raportu…</p>}
      {report && <ReportTable report={report} />}
    </section>
  );
}

function ReportTable({ report }: { report: Report }) {
  const total = reportTotals(report.rows);
  const cells = (row: ReturnType<typeof reportTotals>) => [
    number.format(row.offered_hours),
    number.format(row.booked_hours),
    `${number.format(row.utilization_pct)}%`,
    money.format(row.revenue_pln),
    row.paid_reservations,
    row.cancelled_reservations,
    row.expired_reservations,
    row.entries,
    row.incidents,
  ];
  return (
    <>
      <p className="text-lg font-semibold tabular-nums">
        Wykorzystanie {number.format(total.utilization_pct)}% – cel{' '}
        {number.format(report.baseline * 1.5)}%.
      </p>
      <p className="text-sm text-muted-foreground">
        {report.from} – {report.to} · Europe/Warsaw · Baza {number.format(report.baseline)}%, cel
        +50%.
      </p>
      <div className="report-table overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm tabular-nums">
          <caption className="sr-only">
            Wyniki pilotażu od {report.from} do {report.to}, według obiektu
          </caption>
          <thead className="bg-muted">
            <tr>
              {[
                'Obiekt / szkoła',
                'Udostępnione h',
                'Zarezerwowane h',
                'Wykorzystanie',
                'Przychód',
                'Opłacone',
                'Anulowane',
                'Wygasłe',
                'Wejścia',
                'Incydenty',
              ].map((label) => (
                <th scope="col" key={label} className="p-3 font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.facility_id} className="border-t">
                <th scope="row" className="p-3 font-medium">
                  {row.facility_name}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {row.school_name}
                  </span>
                </th>
                {cells(row).map((value, index) => (
                  <td key={index} className="whitespace-nowrap p-3">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t bg-muted font-semibold">
            <tr>
              <th scope="row" className="p-3">
                Suma
              </th>
              {cells(total).map((value, index) => (
                <td key={index} className="whitespace-nowrap p-3">
                  {value}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {report.rows.length === 0 && (
        <p className="text-sm">
          Brak obiektów dostępnych w tym raporcie. Sprawdź przypisanie szkół w MOSiR.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Łączne wykorzystanie = suma godzin zarezerwowanych / suma godzin udostępnionych. Wejścia
        oznaczają zdarzenia urządzeń, nie liczbę osób.
      </p>
    </>
  );
}
