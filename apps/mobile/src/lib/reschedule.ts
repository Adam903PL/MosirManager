/** Closest to the original booking; ties go to the earlier available start. */
export function sortRescheduleOptions<T extends { startDate: Date }>(
  options: readonly T[],
  originalStart: Date,
): T[] {
  const originalMs = originalStart.getTime();
  return [...options].sort((a, b) => {
    const aMs = a.startDate.getTime();
    const bMs = b.startDate.getTime();
    return Math.abs(aMs - originalMs) - Math.abs(bMs - originalMs) || aMs - bMs;
  });
}
