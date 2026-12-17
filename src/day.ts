import type { Visit } from './types';

const isSameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString();

/**
 * Today's visits, plus any from earlier days that still haven't synced.
 * Without the second group, an unsynced visit would vanish from view at midnight.
 */
export function splitByDay(visits: readonly Visit[], now: number) {
  return {
    today: visits.filter((v) => isSameDay(v.visitedAt, now)),
    earlierWaiting: visits.filter((v) => !v.synced && !isSameDay(v.visitedAt, now)),
  };
}
