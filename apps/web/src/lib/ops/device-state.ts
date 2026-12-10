export function isLessonInProgress(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'hint' in error &&
    error.hint === 'LESSON_IN_PROGRESS'
  );
}

export type LightEvent = { id: number; device_id: string | null; type: string; at: string };

export function lightIsOn(events: LightEvent[], deviceId: string, now: string): boolean {
  const instant = Date.parse(now);
  const latest = events
    .filter(
      (event) =>
        event.device_id === deviceId &&
        (event.type === 'LIGHT_ON' || event.type === 'LIGHT_OFF') &&
        Date.parse(event.at) <= instant,
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id)[0];
  return latest?.type === 'LIGHT_ON';
}
