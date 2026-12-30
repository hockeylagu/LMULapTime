import { describe, expect, it } from 'vitest';
import { SessionDatabase } from '../../../../server/core/db.js';
import { readHoldingMap, recordDeploymentLap } from '../../../../server/core/live/dbDeploymentStore.js';

describe('deployment lap store', () => {
  it('reads the motor map that held the battery on the newest 30 laps of the exact layout and car', () => {
    const db = new SessionDatabase(':memory:').getDb();
    const lap = (lapKey: string, motorMap: number, chargeChange: number, measuredAt: number, layoutKey = 'sarthe_full', carModel = 'Peugeot 9x8') =>
      recordDeploymentLap(db, { lapKey, layoutKey, carModel, motorMap, chargeChange, measuredAt });
    expect(readHoldingMap(db, 'sarthe_full', 'Peugeot 9x8')).toBeNull();
    lap('a|1', 3, -9, 1);
    lap('a|2', 2, 4, 2);
    expect(readHoldingMap(db, 'sarthe_full', 'Peugeot 9x8')).toBe(2);
    // Another car or layout never mixes in.
    lap('b|1', 5, 0, 3, 'sarthe_mulsanne');
    lap('c|1', 5, 0, 4, 'sarthe_full', 'Genesis GMR-001');
    expect(readHoldingMap(db, 'sarthe_full', 'Peugeot 9x8')).toBe(2);
    // The same lap stored again is replaced, not counted twice.
    lap('a|2', 2, 21, 2);
    expect(readHoldingMap(db, 'sarthe_full', 'Peugeot 9x8')).toBe(3);
    for (let index = 0; index < 30; index += 1) lap(`d|${index}`, 4, 1, 10 + index);
    expect(readHoldingMap(db, 'sarthe_full', 'Peugeot 9x8')).toBe(4);
  });
});
