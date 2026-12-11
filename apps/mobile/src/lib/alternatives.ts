import type { Database } from '@mosir/shared';

type FacilityType = Database['public']['Enums']['facility_type'];

export type AlternativeFacility = {
  id: string;
  name: string;
  type: FacilityType;
  capacity: number;
  pricePerHour: number;
  schoolName: string | null;
};

export type Alternative = {
  facilityId: string;
  facilityName: string;
  facilityType: FacilityType;
  schoolName: string | null;
  /** Start w formacie zwróconym przez get_availability – przekazywany bez zmian do create_reservation. */
  slotStart: string;
  startDate: Date;
  endDate: Date;
  amountPln: number;
  sameType: boolean;
};

const HOUR_MS = 3600 * 1000;

/**
 * Terminy w innych obiektach, gdy w odwołanym obiekcie nic nie pasuje: ta sama długość, obiekt mieści grupę,
 * najpierw obiekty tego samego typu (Orlik → Orlik), potem najbliżej pierwotnej godziny. Najwyżej `perFacility`
 * terminów na obiekt i `max` łącznie, żeby lista była krótka.
 */
export function pickAlternatives(
  facilities: readonly AlternativeFacility[],
  slotsByFacility: ReadonlyMap<string, readonly { slotStart: string; startDate: Date }[]>,
  wanted: {
    originalStart: Date;
    durationHours: number;
    peopleCount: number;
    facilityType: FacilityType | null;
  },
  limits: { perFacility: number; max: number } = { perFacility: 2, max: 6 },
): Alternative[] {
  const originalMs = wanted.originalStart.getTime();
  const distance = (d: Date) => Math.abs(d.getTime() - originalMs);
  const all: Alternative[] = [];

  for (const facility of facilities) {
    if (facility.capacity < wanted.peopleCount) continue;
    const slots = slotsByFacility.get(facility.id) ?? [];
    const starts = new Set(slots.map((s) => s.startDate.getTime()));
    const fitting = slots.filter((s) => {
      for (let h = 1; h < wanted.durationHours; h++) {
        if (!starts.has(s.startDate.getTime() + h * HOUR_MS)) return false;
      }
      return true;
    });
    fitting
      .sort(
        (a, b) =>
          distance(a.startDate) - distance(b.startDate) ||
          a.startDate.getTime() - b.startDate.getTime(),
      )
      .slice(0, limits.perFacility)
      .forEach((s) =>
        all.push({
          facilityId: facility.id,
          facilityName: facility.name,
          facilityType: facility.type,
          schoolName: facility.schoolName,
          slotStart: s.slotStart,
          startDate: s.startDate,
          endDate: new Date(s.startDate.getTime() + wanted.durationHours * HOUR_MS),
          amountPln: facility.pricePerHour * wanted.durationHours,
          sameType: facility.type === wanted.facilityType,
        }),
      );
  }

  return all
    .sort(
      (a, b) =>
        Number(b.sameType) - Number(a.sameType) ||
        distance(a.startDate) - distance(b.startDate) ||
        a.startDate.getTime() - b.startDate.getTime(),
    )
    .slice(0, limits.max);
}
