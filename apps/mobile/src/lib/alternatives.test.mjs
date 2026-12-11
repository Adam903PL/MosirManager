import assert from 'node:assert/strict';
import test from 'node:test';
import { pickAlternatives } from './alternatives.ts';

const at = (iso) => ({ slotStart: iso, startDate: new Date(iso) });
const facilities = [
  {
    id: 'orlik2',
    name: 'Orlik nr 2',
    type: 'orlik',
    capacity: 30,
    pricePerHour: 80,
    schoolName: 'SP B',
  },
  {
    id: 'salaA',
    name: 'Sala SP A',
    type: 'hall',
    capacity: 40,
    pricePerHour: 120,
    schoolName: 'SP A',
  },
  { id: 'basen', name: 'Basen', type: 'pool', capacity: 6, pricePerHour: 60, schoolName: null },
];
const original = new Date('2026-12-19T09:00:00Z'); // sobota 10:00 w Warszawie

test('same facility type comes first, then the slot closest to the original time', () => {
  const slots = new Map([
    ['orlik2', [at('2026-12-19T15:00:00Z'), at('2026-12-19T16:00:00Z')]],
    ['salaA', [at('2026-12-19T09:00:00Z'), at('2026-12-19T10:00:00Z')]],
  ]);
  const result = pickAlternatives(facilities, slots, {
    originalStart: original,
    durationHours: 1,
    peopleCount: 10,
    facilityType: 'orlik',
  });
  assert.deepEqual(
    result.map((a) => [a.facilityId, a.slotStart]),
    [
      ['orlik2', '2026-12-19T15:00:00Z'],
      ['orlik2', '2026-12-19T16:00:00Z'],
      ['salaA', '2026-12-19T09:00:00Z'],
      ['salaA', '2026-12-19T10:00:00Z'],
    ],
  );
  assert.equal(result[2].amountPln, 120);
});

test('multi-hour bookings need consecutive free hours and the price follows the new facility', () => {
  const slots = new Map([
    ['salaA', [at('2026-12-19T09:00:00Z'), at('2026-12-19T11:00:00Z'), at('2026-12-19T12:00:00Z')]],
  ]);
  const result = pickAlternatives(facilities, slots, {
    originalStart: original,
    durationHours: 2,
    peopleCount: 10,
    facilityType: 'orlik',
  });
  assert.deepEqual(
    result.map((a) => a.slotStart),
    ['2026-12-19T11:00:00Z'],
  );
  assert.equal(result[0].amountPln, 240);
  assert.equal(result[0].endDate.toISOString(), '2026-12-19T13:00:00.000Z');
});

test('facilities too small for the group are skipped and the list is capped', () => {
  const many = Array.from({ length: 10 }, (_, i) =>
    at(`2026-12-${String(12 + i).padStart(2, '0')}T09:00:00Z`),
  );
  const slots = new Map([
    ['basen', many],
    ['orlik2', many],
    ['salaA', many],
  ]);
  const result = pickAlternatives(facilities, slots, {
    originalStart: original,
    durationHours: 1,
    peopleCount: 10,
    facilityType: 'hall',
  });
  assert.ok(result.every((a) => a.facilityId !== 'basen'));
  assert.equal(result.length, 4); // 2 na obiekt × 2 obiekty
  assert.equal(result[0].facilityId, 'salaA');
});
