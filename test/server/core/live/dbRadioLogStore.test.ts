import { describe, expect, it } from 'vitest';
import { SessionDatabase } from '../../../../server/core/db.js';
import { logRadioCall, readSessionRadioCalls, settleRadioCall } from '../../../../server/core/live/dbRadioLogStore.js';

describe('radio call log', () => {
  it("keeps every call of a session's recordings in game-time order, settled once after it was sent", () => {
    const db = new SessionDatabase(':memory:').getDb();
    const entry = { runId: 'run', recordingId: 'rec', lap: 4, priority: 2 as const, family: 'strategy' as const, outcome: 'queued' as const };
    const late = logRadioCall(db, { ...entry, gameTime: 120, key: 'b', text: 'Second.' });
    const early = logRadioCall(db, { ...entry, gameTime: 60, key: 'a', text: 'First.' });
    logRadioCall(db, { ...entry, recordingId: 'other', gameTime: 10, key: 'c', text: 'Elsewhere.' });
    expect(settleRadioCall(db, early, 'sent')).toBe(true);
    expect(settleRadioCall(db, early, 'spoken')).toBe(true);
    // A second page, or a late report, never rewrites a settled call.
    expect(settleRadioCall(db, early, 'interrupted')).toBe(false);
    expect(settleRadioCall(db, late, 'expired')).toBe(true);
    expect(settleRadioCall(db, 999, 'spoken')).toBe(false);
    // Only recordings matched to the session count.
    const capture = db.prepare(`INSERT INTO live_capture_index(recording_id, filename, manifest_json, started_at, updated_at, session_id)
      VALUES(?, 'f', '{}', 0, 0, ?)`);
    capture.run('rec', 'S1');
    capture.run('other', 'S2');
    expect(readSessionRadioCalls(db, 'S1').map(row => [row.text, row.lap, row.outcome])).toEqual([
      ['First.', 4, 'spoken'], ['Second.', 4, 'expired'],
    ]);
  });

  it('places calls on the linked replay using dispatch time or a usable proposal time', () => {
    const db = new SessionDatabase(':memory:').getDb();
    db.exec(`INSERT INTO live_capture_index(recording_id, filename, manifest_json, started_at, updated_at, session_id)
      VALUES('rec', 'f', '{}', 0, 0, 'S1');
      INSERT INTO session_recordings(session_id, recording_name) VALUES('S1', 'R1.Vcr');
      INSERT INTO replay_laps(filename, driver_slot, lap_number, start_sec, end_sec, source_version)
      VALUES('R1.Vcr', 1, 1, 10, 200, 'test');`);
    const log = (gameTime: number, text: string) => logRadioCall(db, {
      runId: 'run', recordingId: 'rec', lap: 1, priority: 2, family: 'clock', outcome: 'queued', gameTime, key: text, text,
    });
    log(180, 'Old grid call');
    const sent = log(30, 'Waited for a straight');
    expect(settleRadioCall(db, sent, 'sent', 1000, 35)).toBe(true);
    expect(settleRadioCall(db, sent, 'spoken')).toBe(true);
    log(40, 'Old valid timestamp');
    const expired = log(60, 'Missed the straight');
    expect(settleRadioCall(db, expired, 'expired')).toBe(true);
    log(210, 'After the replay');
    expect(readSessionRadioCalls(db, 'S1').map(call => [call.text, call.replayTimeSec])).toEqual([
      ['Waited for a straight', 35], ['Old valid timestamp', 40], ['Missed the straight', 60],
      ['Old grid call', null], ['After the replay', null],
    ]);
  });
});
