import type { Database } from 'better-sqlite3';
import { radioCallWasSent } from '../../../shared/domain/live/radio/radioOutcome.js';
import type { LiveRadioOutcome, SessionRadioCall } from '../../../shared/types/live.js';
import type { RadioLogEntry } from '../../live/radio/radioScheduler.js';

/** Outcomes a call can still leave: a page reports at most once, after the server sent it. */
const OPEN_OUTCOMES: readonly LiveRadioOutcome[] = ['queued', 'sent'];

export function logRadioCall(db: Database, entry: RadioLogEntry, now = Date.now()): number {
  const result = db.prepare(`INSERT INTO live_radio_calls(run_id,recording_id,created_at,game_time,lap,call_key,priority,family,text,outcome,detail)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(entry.runId, entry.recordingId, now, entry.gameTime, entry.lap, entry.key, entry.priority,
    entry.family, entry.text, entry.outcome, entry.detail ?? null);
  return Number(result.lastInsertRowid);
}

/** Records what became of a call; false when the call is unknown or already settled. */
export function settleRadioCall(db: Database, id: number, outcome: LiveRadioOutcome, now = Date.now(), sentGameTime?: number): boolean {
  return db.prepare(`UPDATE live_radio_calls SET outcome=?, settled_at=?, sent_game_time=COALESCE(sent_game_time, ?)
    WHERE id=? AND outcome IN (${OPEN_OUTCOMES.map(() => '?').join(',')})`)
    .run(outcome, now, sentGameTime ?? null, id, ...OPEN_OUTCOMES).changes > 0;
}

type RadioLogRow = Omit<SessionRadioCall, 'replayTimeSec'> & { sentGameTime: number | null; nextGameTime: number | null };

/** Allows small differences between the pedal and scoring clocks. */
const LOG_ORDER_TOLERANCE_SEC = 2;

/** A session's calls in game-time order, from every recording matched to it. */
export function readSessionRadioCalls(db: Database, sessionId: string): SessionRadioCall[] {
  const calls = db.prepare(`SELECT c.id, c.game_time AS gameTime, c.lap, c.priority, c.family, c.text, c.outcome,
    c.sent_game_time AS sentGameTime, LEAD(c.game_time) OVER (PARTITION BY c.recording_id ORDER BY c.id) AS nextGameTime
    FROM live_radio_calls c JOIN live_capture_index i ON i.recording_id = c.recording_id
    WHERE i.session_id=? ORDER BY c.game_time, c.id`).all(sessionId) as RadioLogRow[];
  if (!calls.length) return [];

  const span = db.prepare(`SELECT MIN(l.start_sec) AS startSec, MAX(l.end_sec) AS endSec
    FROM session_recordings r JOIN replay_laps l ON l.filename=r.recording_name
    WHERE r.session_id=? AND l.start_sec IS NOT NULL AND l.end_sec IS NOT NULL`)
    .get(sessionId) as { startSec: number | null; endSec: number | null };

  return calls.map(({ sentGameTime, nextGameTime, ...call }) => {
    const dispatched = radioCallWasSent(call.outcome) ? sentGameTime : null;
    const timeSec = dispatched ?? call.gameTime;
    // Older logs can carry the last run's clock at the grid. A jump backwards in insertion order rejects that timestamp.
    const followsClock = dispatched !== null || nextGameTime === null || timeSec <= nextGameTime + LOG_ORDER_TOLERANCE_SEC;
    const inReplay = span.startSec !== null && span.endSec !== null && timeSec >= span.startSec && timeSec <= span.endSec;
    return { ...call, replayTimeSec: followsClock && inReplay ? timeSec : null };
  });
}
