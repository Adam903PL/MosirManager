import assert from 'node:assert/strict';
import test from 'node:test';
import { groupSchoolBlocks } from './school-blocks.ts';

const piece = {
  id: 'first',
  created_by: 'director',
  created_at: '2026-12-10T10:00:00Z',
  reason: 'Dzień otwarty',
  startsAt: '2026-12-14T06:00:00Z',
  endsAt: '2026-12-14T06:30:00Z',
};

test('one removal covers all future pieces, including pieces outside the displayed week', () => {
  const second = {
    ...piece,
    id: 'second',
    startsAt: '2026-12-14T15:00:00Z',
    endsAt: '2026-12-21T18:00:00Z',
  };
  const groups = groupSchoolBlocks([second, piece], '2026-12-10T12:00:00Z');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, 'first');
  assert.deepEqual(groups[0].periods, [
    { start: piece.startsAt, end: piece.endsAt },
    { start: second.startsAt, end: second.endsAt },
  ]);
});

test('timetable and ended pieces are never removable; RPC grouping keys stay distinct', () => {
  const groups = groupSchoolBlocks(
    [
      { ...piece, created_by: null },
      { ...piece, id: 'ended', endsAt: '2026-12-10T12:00:00Z' },
      piece,
      { ...piece, id: 'other-author', created_by: 'mosir' },
      { ...piece, id: 'other-time', created_at: '2026-12-10T11:00:00Z' },
      { ...piece, id: 'other-reason', reason: 'Remont' },
    ],
    '2026-12-10T12:00:00Z',
  );
  assert.equal(groups.length, 4);
  assert.ok(groups.every((group) => group.id !== 'ended'));
});
