import type { Database } from '@mosir/shared';

export type PilotRow = Database['public']['Functions']['pilot_report']['Returns'][number];

export function reportTotals(rows: PilotRow[]) {
  const total = rows.reduce(
    (sum, row) => ({
      offered_hours: sum.offered_hours + Number(row.offered_hours),
      booked_hours: sum.booked_hours + Number(row.booked_hours),
      revenue_pln: sum.revenue_pln + Number(row.revenue_pln),
      paid_reservations: sum.paid_reservations + Number(row.paid_reservations),
      cancelled_reservations: sum.cancelled_reservations + Number(row.cancelled_reservations),
      expired_reservations: sum.expired_reservations + Number(row.expired_reservations),
      entries: sum.entries + Number(row.entries),
      incidents: sum.incidents + Number(row.incidents),
    }),
    {
      offered_hours: 0,
      booked_hours: 0,
      revenue_pln: 0,
      paid_reservations: 0,
      cancelled_reservations: 0,
      expired_reservations: 0,
      entries: 0,
      incidents: 0,
    },
  );
  return {
    ...total,
    utilization_pct: total.offered_hours > 0 ? (total.booked_hours / total.offered_hours) * 100 : 0,
  };
}

export function reportRangeError(from: string, to: string): string | null {
  const validDay = (day: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day;
  if (!validDay(from) || !validDay(to)) return 'Wybierz poprawne daty.';
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days < 1) return 'Data końcowa musi przypadać po dacie początkowej lub w tym samym dniu.';
  return days > 92 ? 'Zakres raportu może obejmować najwyżej 92 dni.' : null;
}

const decimal = (n: number) => Number(n).toFixed(2).replace('.', ',');
function csvCell(value: string) {
  // Spreadsheet formulas must remain text, including in facility names from the database.
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function reportCsv(rows: PilotRow[], from: string, to: string, baseline: number) {
  const headings = [
    'Obiekt',
    'Szkoła',
    'Od',
    'Do',
    'Godziny udostępnione',
    'Godziny zarezerwowane',
    'Wykorzystanie (%)',
    'Bazowe wykorzystanie (%)',
    'Cel (+50%)',
    'Przychód (zł)',
    'Opłacone rezerwacje',
    'Anulowane rezerwacje',
    'Wygasłe rezerwacje',
    'Wejścia',
    'Incydenty',
  ];
  const values = (row: ReturnType<typeof reportTotals>) => [
    from,
    to,
    decimal(row.offered_hours),
    decimal(row.booked_hours),
    decimal(row.utilization_pct),
    decimal(baseline),
    decimal(baseline * 1.5),
    decimal(row.revenue_pln),
    String(row.paid_reservations),
    String(row.cancelled_reservations),
    String(row.expired_reservations),
    String(row.entries),
    String(row.incidents),
  ];
  return (
    '\uFEFF' +
    [
      headings,
      ...rows.map((row) => [row.facility_name, row.school_name, ...values(row)]),
      ['Suma', '', ...values(reportTotals(rows))],
    ]
      .map((row) => row.map(csvCell).join(';'))
      .join('\r\n')
  );
}
