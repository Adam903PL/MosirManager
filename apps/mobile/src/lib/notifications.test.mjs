import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emitUnreadChanged,
  formatNotificationTime,
  onUnreadChanged,
  presentNotification,
} from './notifications.ts';

test('a cancelled slot leads to choosing a new date', () => {
  const p = presentNotification('TO_RESCHEDULE');
  assert.equal(p.kindLabel, 'Odwołany termin');
  assert.equal(p.tone, 'danger');
  assert.match(p.cta ?? '', /wybierz nowy termin/);
});

test('after rescheduling the same message leads to the ticket', () => {
  assert.equal(presentNotification('PAID').cta, 'Zobacz bilet →');
});

test('refunds and notifications without a reservation', () => {
  assert.equal(presentNotification('REFUNDED').kindLabel, 'Zwrot');
  assert.equal(presentNotification(null).cta, null);
});

test('time is shown relative to the Warsaw day', () => {
  const now = new Date('2026-12-11T08:30:00Z'); // 09:30 w Warszawie
  assert.equal(formatNotificationTime(new Date('2026-12-11T08:21:00Z'), now), 'dziś, 09:21');
  assert.equal(formatNotificationTime(new Date('2026-12-10T17:05:00Z'), now), 'wczoraj, 18:05');
  assert.equal(formatNotificationTime(new Date('2026-12-08T17:05:00Z'), now), '08.12, 18:05');
  // 23:30 UTC 10.12 to już 11.12 w Warszawie
  assert.equal(formatNotificationTime(new Date('2026-12-10T23:30:00Z'), now), 'dziś, 00:30');
});

test('unread listeners are notified and can unsubscribe', () => {
  let calls = 0;
  const off = onUnreadChanged(() => calls++);
  emitUnreadChanged();
  off();
  emitUnreadChanged();
  assert.equal(calls, 1);
});
