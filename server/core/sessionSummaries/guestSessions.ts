import type { Database } from 'better-sqlite3';

/*
 * A session the driver marked as driven by a guest stays in the session lists and opens on its own pages, but counts in
 * nothing of the driver's: its projection has no player (`persistSessionProjection`), and reads of the player's rows
 * that bypass the projection leave it out with these conditions.
 */

/** SQL condition: the session `<sessionId>` (an aliased column) is not a guest's. */
export const notGuest = (sessionId: string): string =>
  `NOT EXISTS (SELECT 1 FROM guest_sessions g WHERE g.session_id=${sessionId})`;

/** SQL condition: the `session_drivers` row `<driver>` is not the player's row of a guest's session (the guest drove it). */
export const notGuestPlayer = (driver: string): string =>
  `NOT (${driver}.is_player=1 AND EXISTS (SELECT 1 FROM guest_sessions g WHERE g.session_id=${driver}.session_id))`;

export function isGuestSession(db: Database, sessionId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM guest_sessions WHERE session_id = ?').get(sessionId));
}

/** Marks or clears a session as driven by a guest; marking it again keeps the first time. */
export function setGuestSession(db: Database, sessionId: string, guest: boolean, setAt: number): void {
  if (guest) db.prepare('INSERT OR IGNORE INTO guest_sessions (session_id, set_at) VALUES (?, ?)').run(sessionId, setAt);
  else db.prepare('DELETE FROM guest_sessions WHERE session_id = ?').run(sessionId);
}
