import assert from 'node:assert/strict';
import test from 'node:test';
import { reportTotals, reportCsv, reportRangeError } from './pilot-report.ts';

const row = {
  facility_id: 'a',
  facility_name: 'Orlik; "Husarska"',
  facility_type: 'orlik',
  school_id: 'school',
  school_name: '=SUM(A1)',
  offered_hours: 10,
  booked_hours: 8,
  utilization_pct: 80,
  revenue_pln: 640,
  paid_reservations: 8,
  cancelled_reservations: 1,
  expired_reservations: 2,
  entries: 10,
  incidents: 3,
};

test('aggregate utilization uses hours, including unequal facilities and empty reports', () => {
  const total = reportTotals([
    row,
    { ...row, offered_hours: 90, booked_hours: 9, utilization_pct: 10 },
  ]);
  assert.equal(total.utilization_pct, 17);
  assert.equal(total.revenue_pln, 1280);
  assert.equal(total.entries, 20);
  assert.equal(total.incidents, 6);
  assert.equal(total.cancelled_reservations, 2);
  assert.equal(total.expired_reservations, 4);
  assert.equal(reportTotals([]).utilization_pct, 0);
});

test('CSV uses Polish decimals, semicolons, escaping, BOM, totals and neutralizes formulas', () => {
  const csv = reportCsv([row], '2026-12-01', '2026-12-10', 30);
  assert.ok(csv.startsWith('\uFEFF"Obiekt";"Szkoła"'));
  assert.ok(csv.includes('"Orlik; ""Husarska""";"\'=SUM(A1)"'));
  assert.ok(csv.includes('"640,00"'));
  assert.ok(csv.includes('"45,00"'));
  assert.ok(csv.split('\r\n')[2].startsWith('"Suma";"";'));
});

test('date validation counts inclusive calendar days and rejects impossible dates', () => {
  assert.equal(reportRangeError('2026-10-01', '2026-12-31'), null);
  assert.match(reportRangeError('2026-09-30', '2026-12-31'), /92/);
  assert.equal(reportRangeError('2026-12-10', '2026-12-10'), null);
  assert.ok(reportRangeError('2026-12-11', '2026-12-10'));
  assert.ok(reportRangeError('2026-02-30', '2026-03-01'));
});
