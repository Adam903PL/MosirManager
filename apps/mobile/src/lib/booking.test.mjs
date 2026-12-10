import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCountdownMmSs,
  formatWarsawDateHeader,
  formatWarsawDateRange,
  formatWarsawTime,
  getValidityState,
  reservationRemainingMs,
  serverClockOffset,
  toWarsawDateKey,
} from './booking.ts';
import { sortRescheduleOptions } from './reschedule.ts';

const at = (iso) => new Date(iso);
const from = at('2026-12-15T17:50:00Z');
const to = at('2026-12-15T19:00:00Z');
const paid = {
  status: 'PAID',
  credential: { validFrom: from, validTo: to, revokedAt: null },
};

test('ticket changes from upcoming to active at valid_from and expires at valid_to', () => {
  assert.equal(
    getValidityState({ ...paid, appNowMs: +from - 7200_000 }).label,
    'aktywny za 2 godz.',
  );
  assert.equal(getValidityState({ ...paid, appNowMs: +from - 1 }).tone, 'primary');
  assert.equal(getValidityState({ ...paid, appNowMs: +from }).label, 'aktywny');
  assert.equal(getValidityState({ ...paid, appNowMs: +to - 1 }).tone, 'success');
  assert.equal(getValidityState({ ...paid, appNowMs: +to }).label, 'wygasł');
});

test('paid reservation with missing or revoked credential never has an active ticket', () => {
  for (const credential of [null, { ...paid.credential, revokedAt: from }]) {
    assert.equal(
      getValidityState({ ...paid, credential, appNowMs: +from }).label,
      'Kod unieważniony',
    );
  }
});

test('unpaid, displaced and refunded reservations do not become active within the code window', () => {
  for (const status of ['PENDING', 'TO_RESCHEDULE', 'CANCELLED', 'EXPIRED', 'REFUNDED']) {
    const validity = getValidityState({ ...paid, status, appNowMs: +from });
    assert.notEqual(validity.label, 'aktywny');
    assert.notEqual(validity.tone, 'success');
  }
});

test('15 minute payment timer uses server time even when the phone clock is hours off', () => {
  const server = +at('2026-12-10T18:00:00Z');
  for (const skew of [-5 * 3600_000, 6 * 3600_000]) {
    const phone = server + skew;
    const offset = serverClockOffset(server, phone);
    assert.equal(reservationRemainingMs(server + 900_000, offset, phone), 900_000);
    assert.equal(reservationRemainingMs(server + 900_000, offset, phone + 60_000), 840_000);
    assert.equal(reservationRemainingMs(server + 900_000, offset, phone + 901_000), 0);
  }
});

test('resynchronizing after demo +15 minutes expires the timer without waiting on the phone', () => {
  const phone = +at('2026-12-10T18:00:00Z');
  const deadline = phone + 900_000;
  assert.equal(
    reservationRemainingMs(deadline, serverClockOffset(phone + 900_000, phone), phone),
    0,
  );
  assert.equal(reservationRemainingMs(null, 0, phone), 0);
  assert.equal(formatCountdownMmSs(-100), '00:00');
  assert.equal(formatCountdownMmSs(1), '00:01');
  assert.equal(formatCountdownMmSs(900_000), '15:00');
});

test('Warsaw formatting respects winter/summer offsets and local midnight', () => {
  assert.equal(formatWarsawTime(at('2026-12-10T18:00:00Z')), '19:00');
  assert.equal(formatWarsawTime(at('2026-07-10T18:00:00Z')), '20:00');
  assert.equal(toWarsawDateKey(at('2026-12-10T23:30:00Z')), '2026-12-11');
  assert.match(formatWarsawDateRange(from, to), /18:50–20:00$/);
});

test('Warsaw formatting follows the spring and autumn DST changes', () => {
  assert.equal(formatWarsawTime(at('2027-03-28T00:30:00Z')), '01:30');
  assert.equal(formatWarsawTime(at('2027-03-28T01:30:00Z')), '03:30');
  assert.equal(formatWarsawTime(at('2026-10-25T00:30:00Z')), '02:30');
  assert.equal(formatWarsawTime(at('2026-10-25T01:30:00Z')), '02:30');
});

test('tomorrow is the next Warsaw date across both DST transitions, including late evening', () => {
  for (const [now, tomorrow] of [
    ['2027-03-27T22:30:00Z', '2027-03-28T12:00:00Z'],
    ['2026-10-24T21:30:00Z', '2026-10-25T12:00:00Z'],
  ]) {
    assert.match(formatWarsawDateHeader(at(tomorrow), at(now)), /^Jutro/);
    assert.match(formatWarsawDateHeader(at(now), at(now)), /^Dzisiaj/);
  }
});

test('reschedule suggestions are closest to the original booking before limiting results', () => {
  const original = at('2026-12-30T18:00:00Z');
  const options = Array.from({ length: 40 }, (_, i) => ({
    startDate: new Date(+original - (39 - i) * 3600_000),
  }));
  const firstBefore = options[0];
  const sorted = sortRescheduleOptions(options, original).slice(0, 16);
  assert.equal(+sorted[0].startDate, +original);
  assert.equal(+sorted[15].startDate, +original - 15 * 3600_000);
  assert.equal(options[0], firstBefore);
});

test('equally close suggestions use the earlier start; empty options remain empty', () => {
  const original = at('2026-12-15T18:00:00Z');
  const earlier = { startDate: new Date(+original - 3600_000) };
  const later = { startDate: new Date(+original + 3600_000) };
  assert.deepEqual(sortRescheduleOptions([later, earlier], original), [earlier, later]);
  assert.deepEqual(sortRescheduleOptions([], original), []);
});
