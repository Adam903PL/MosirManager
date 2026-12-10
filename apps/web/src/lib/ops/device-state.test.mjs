import assert from 'node:assert/strict';
import test from 'node:test';
import { isLessonInProgress, lightIsOn } from './device-state.ts';

test('lesson emergency handling requires the exact structured hint', () => {
  assert.equal(isLessonInProgress({ hint: 'LESSON_IN_PROGRESS', code: 'P0001' }), true);
  for (const error of [
    null,
    undefined,
    'LESSON_IN_PROGRESS',
    { message: 'LESSON_IN_PROGRESS' },
    { hint: 'OTHER' },
    new Error('Trwają zajęcia szkolne'),
  ]) {
    assert.equal(isLessonInProgress(error), false);
  }
});

test('light uses latest event for this device at or before demo time, independent of list order', () => {
  const events = [
    { id: 4, device_id: 'a', type: 'LIGHT_OFF', at: '2026-12-10T18:05Z' },
    { id: 2, device_id: 'a', type: 'LIGHT_ON', at: '2026-12-10T17:00Z' },
    { id: 3, device_id: 'b', type: 'LIGHT_OFF', at: '2026-12-10T17:30Z' },
    { id: 5, device_id: 'a', type: 'OPEN_OK', at: '2026-12-10T17:59Z' },
  ];
  assert.equal(lightIsOn(events, 'a', '2026-12-10T18:00Z'), true);
  assert.equal(lightIsOn(events, 'a', '2026-12-10T18:05Z'), false);
  assert.equal(lightIsOn(events, 'a', '2026-12-10T16:59Z'), false);
  assert.equal(lightIsOn(events, 'b', '2026-12-10T18:00Z'), false);
  assert.equal(lightIsOn([], 'a', '2026-12-10T18:00Z'), false);
  assert.equal(
    lightIsOn(
      [...events, { id: 6, device_id: 'a', type: 'LIGHT_OFF', at: '2026-12-10T17:00Z' }],
      'a',
      '2026-12-10T18:00Z',
    ),
    false,
  );
});
