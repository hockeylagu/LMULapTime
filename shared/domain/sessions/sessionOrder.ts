export function parseDateStringToTimestamp(dateStr?: string): number {
  if (!dateStr) return 0;
  const time = new Date(dateStr.replace(/\//g, '-')).getTime();
  return isNaN(time) ? 0 : time;
}

/**
 * Returns chronological weight for session types and names.
 * Practice (100-199) < Qualifying (200-299) < Warmup (250) < Race (300-399).
 * Higher weight means later in the weekend / newer.
 */
export function getSessionTypeWeight(sessionType?: string, sessionName?: string): number {
  const ordinal = Math.min(Number(sessionName?.match(/\d+/)?.[0] ?? 1), 99);
  if (sessionType === 'Practice') return 100 + ordinal;
  if (sessionType === 'Qualifying') return 200 + ordinal;
  if (sessionType === 'Warmup') return 250;
  if (sessionType === 'Race') return 300 + ordinal;
  return 0;
}

interface SessionComparable {
  timeString?: string;
  timestamp?: number;
  sessionType?: string;
  sessionName?: string;
  id?: string;
}

/**
 * Compares two sessions chronologically.
 * When dates/timestamps are equal or in the same event, Race is after Qualifying (so newer).
 */
export function compareSessions(
  a: SessionComparable,
  b: SessionComparable,
  direction: 'desc' | 'asc' = 'desc'
): number {
  const timeA = a.timestamp || parseDateStringToTimestamp(a.timeString);
  const timeB = b.timestamp || parseDateStringToTimestamp(b.timeString);

  // If timestamps differ by more than 1 second, sort by timestamp
  if (Math.abs(timeA - timeB) >= 1000) {
    return direction === 'desc' ? timeB - timeA : timeA - timeB;
  }

  // Within the same second or identical dates, order by session type:
  // Race (300) > Quali (200) > Practice (100)
  const weightA = getSessionTypeWeight(a.sessionType, a.sessionName);
  const weightB = getSessionTypeWeight(b.sessionType, b.sessionName);

  if (weightA !== weightB) {
    return direction === 'desc' ? weightB - weightA : weightA - weightB;
  }

  if (timeA !== timeB) {
    return direction === 'desc' ? timeB - timeA : timeA - timeB;
  }

  const idA = a.id || '';
  const idB = b.id || '';
  return direction === 'desc' ? idB.localeCompare(idA) : idA.localeCompare(idB);
}
