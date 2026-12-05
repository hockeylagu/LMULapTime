import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionDatabase } from '../../../../server/core/db.js';
import { getLiveLapEvidence, readUnlessRecording, type LiveEvidenceLocator } from '../../../../server/live/capture/evidenceService.js';
import { setLiveCaptureMatch, upsertLiveCapture } from '../../../../server/core/live/dbLiveCaptureStore.js';
import type { LiveCaptureManifest } from '../../../../shared/types/liveCapture.js';
import type { LiveLapEvidence } from '../../../../shared/types/liveEvidence.js';

const databases: SessionDatabase[] = [];
afterEach(() => { for (const db of databases.splice(0)) db.close(); });

function fixture() {
  const store = new SessionDatabase(':memory:');
  databases.push(store);
  const db = store.getDb();
  db.exec(`INSERT INTO sessions (id,filename,file_path,file_mtime_ms,file_size_bytes,timestamp,track_venue,track_course,session_type,session_name,drivers_count,updated_at,game_version)
    VALUES ('session','session.xml','session.xml',0,0,0,'Monza','GP','Race','R1',2,0,'Build-42');
    INSERT INTO drivers (driver_id,name,normalized_name) VALUES (1,'Player','player'),(2,'Opponent','opponent');
    INSERT INTO vehicles (vehicle_id,car_type,car_class) VALUES (1,'Ferrari 296 GT3','GT3');
    INSERT INTO session_drivers (session_id,driver_ordinal,driver_id,vehicle_id,is_player) VALUES ('session',0,1,1,1),('session',1,2,1,0);
    INSERT INTO session_laps (session_id,driver_ordinal,lap_ordinal,lap_number,lap_time,is_valid)
      VALUES ('session',0,0,2,90,1),('session',1,0,2,90,1),('session',0,1,3,91,1),('session',0,2,4,NULL,0);`);
  const manifest: LiveCaptureManifest = { recordingId: 'capture', filename: 'capture.live.duckdb', source: 'live-capture',
    schemaVersion: 1, normalizationVersion: 3, signConvention: 'iso8855', layoutKey: 'monza_gp', trackName: 'Monza',
    driverName: 'Player', vehicleName: 'Ferrari 296 GT3', vehicleModel: 'Ferrari 296 GT3', carClass: 'GT3',
    sessionCode: 10, sessionKind: 'race', startedAt: 0, updatedAt: 1000, firstElapsedSeconds: 0, lastElapsedSeconds: 190,
    endedAt: 1000, status: 'completed', samples: 100, droppedSamples: 0,
    anchors: [{ lapNumber: 2, startSeconds: 100, lapSeconds: 90 }, { lapNumber: 3, startSeconds: 190, lapSeconds: 91 }], sessionId: null, gameVersion: null };
  const evidence: LiveLapEvidence = { source: 'live-capture', recordingId: 'capture', schemaVersion: 1,
    normalizationVersion: 3, signConvention: 'iso8855', gameVersion: 'Build-42', lapNumber: 2, startSeconds: 100,
    durationSeconds: 90, channels: [], points: [], observations: [], sessionObservations: [], observationsTruncated: false,
    coverage: { firstLapSeconds: null, lastLapSeconds: null, gaps: [], recordingDroppedSamples: 0 } };
  const read = vi.fn(async () => evidence);
  let loaded = false;
  let recorderOpen = false;
  const get = (locator: Partial<LiveEvidenceLocator> = {}) => getLiveLapEvidence(db, 'unused', { sessionId: 'session', driverOrdinal: 0, lapOrdinal: 0, ...locator },
    () => loaded, readUnlessRecording(read, () => recorderOpen));
  const link = () => { upsertLiveCapture(db, manifest, 100); setLiveCaptureMatch(db, 'capture', 'session', 'Build-42', 'verified'); };
  return { get, db, read, evidence, link, load: () => { loaded = true; }, openRecorder: () => { recorderOpen = true; } };
}

describe('a lap\'s live evidence', () => {
  it('refuses an unknown lap without a file read', async () => {
    const t = fixture();
    expect(await t.get({ lapOrdinal: 99 })).toBeNull();
    expect(t.read).not.toHaveBeenCalled();
  });

  it('keeps opponent, missing, incomplete and loaded-session evidence unavailable', async () => {
    const t = fixture();
    expect(await t.get()).toHaveProperty('reason', 'unlinked');
    t.link();
    expect(await t.get({ driverOrdinal: 1 })).toHaveProperty('reason', 'not-player');
    expect(await t.get({ lapOrdinal: 2 })).toHaveProperty('reason', 'incomplete-lap');
    t.db.prepare('UPDATE live_capture_index SET available=0').run();
    expect(await t.get()).toHaveProperty('reason', 'missing');
    t.load();
    expect(await t.get()).toHaveProperty('reason', 'session-loaded');
    expect(t.read).not.toHaveBeenCalled();
  });

  it('asks for a retry without opening the file while the recorder still has captures open', async () => {
    const t = fixture();
    t.link();
    t.openRecorder();
    expect(await t.get()).toMatchObject({ state: 'unavailable', reason: 'busy' });
    expect(t.read).not.toHaveBeenCalled();
  });

  it('passes only verified lap bounds to the reader and returns provenance', async () => {
    const t = fixture(); t.link();
    expect(await t.get()).toMatchObject({ state: 'available', sessionId: 'session', driverOrdinal: 0, lapOrdinal: 0,
      evidence: { gameVersion: 'Build-42', startSeconds: 100, durationSeconds: 90 } });
    expect(t.read).toHaveBeenCalledWith(expect.objectContaining({ lapNumber: 2, startSeconds: 100, durationSeconds: 90,
      manifest: expect.objectContaining({ sessionId: 'session', gameVersion: 'Build-42' }) as unknown }));
  });

  it('withdraws a response when ownership changes while the reader is working', async () => {
    const t = fixture(); t.link();
    t.read.mockImplementation(async () => {
      setLiveCaptureMatch(t.db, 'capture', null, null, 'pending');
      return t.evidence;
    });
    expect(await t.get()).toHaveProperty('reason', 'changed');
  });

  it('does not trust a stale link after XML lap timing or player identity changes', async () => {
    const t = fixture(); t.link();
    t.db.prepare('UPDATE drivers SET name=? WHERE driver_id=1').run('Another Player');
    expect(await t.get()).toHaveProperty('reason', 'changed');
    expect(t.read).not.toHaveBeenCalled();
  });

  it('rejects XML changes made during an otherwise successful worker read', async () => {
    const t = fixture(); t.link();
    t.read.mockImplementation(async () => {
      t.db.prepare('UPDATE session_laps SET lap_time=100 WHERE driver_ordinal=0 AND lap_ordinal=0').run();
      return t.evidence;
    });
    expect(await t.get()).toHaveProperty('reason', 'changed');
  });

  it('rejects a lap ordinal reassigned during the read even when all original timing anchors still match', async () => {
    const t = fixture(); t.link();
    t.read.mockImplementation(async () => {
      t.db.exec(`UPDATE session_laps SET lap_ordinal=lap_ordinal+10 WHERE driver_ordinal=0;
        UPDATE session_laps SET lap_ordinal=lap_ordinal-9 WHERE driver_ordinal=0;
        INSERT INTO session_laps(session_id,driver_ordinal,lap_ordinal,lap_number,lap_time,is_valid)
          VALUES('session',0,0,1,100,1);`);
      return t.evidence;
    });
    expect(await t.get()).toHaveProperty('reason', 'changed');
  });

  it('rejects a removed lap ordinal while preserving other matching anchors', async () => {
    const t = fixture(); t.link();
    t.read.mockImplementation(async () => {
      t.db.prepare('UPDATE session_laps SET lap_ordinal=9 WHERE driver_ordinal=0 AND lap_ordinal=0').run();
      return t.evidence;
    });
    expect(await t.get()).toHaveProperty('reason', 'changed');
  });

  it('rejects player driver ordinals exchanged by a reparse while the read is pending', async () => {
    const t = fixture(); t.link();
    t.read.mockImplementation(async () => {
      for (const table of ['session_drivers', 'session_laps']) t.db.exec(`
        UPDATE ${table} SET driver_ordinal=10 WHERE driver_ordinal=0;
        UPDATE ${table} SET driver_ordinal=0 WHERE driver_ordinal=1;
        UPDATE ${table} SET driver_ordinal=1 WHERE driver_ordinal=10;`);
      return t.evidence;
    });
    expect(await t.get()).toHaveProperty('reason', 'changed');
  });
});
