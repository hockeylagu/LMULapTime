import { formatTime } from '../../../shared/domain/timing/timeFormat.js';
import type { LiveLapRecord } from '../../../shared/types/live.js';

export const UNKNOWN = '—';

/** A lap time, or the unknown mark. */
export function formatLapTime(seconds: number | null | undefined): string {
  return seconds == null || !(seconds > 0) ? UNKNOWN : formatTime(seconds);
}

/** The running lap clock in tenths, cut (not rounded) so it never reads ahead: `1:05.3`; the unknown mark for null. */
export function formatRunningTime(seconds: number | null | undefined): string {
  if (seconds == null || !(seconds >= 0)) return UNKNOWN;
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${minutes}:${rest}`;
}

/** A sector time: `37.204` under a minute, a full lap time format above it, the unknown mark for null. */
export function formatSectorTime(seconds: number | null | undefined): string {
  if (seconds == null || !(seconds > 0)) return UNKNOWN;
  return seconds < 60 ? seconds.toFixed(3) : formatTime(seconds);
}


/** The most recent completed lap (the list is oldest first), or null before the first. */
export function lastLap(laps: readonly LiveLapRecord[]): LiveLapRecord | null {
  return laps[laps.length - 1] ?? null;
}
