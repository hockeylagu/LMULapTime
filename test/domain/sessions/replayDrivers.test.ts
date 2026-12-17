import { describe, expect, it } from 'vitest';
import { matchReplayDrivers } from '../../../shared/domain/sessions/replayDrivers.js';

const slotsOf = (session: Array<{ name: string }>, replay: Array<{ name: string; slot: number }>) =>
  [...matchReplayDrivers(session, replay)].map(([replayDriver, sessionDriver]) => [replayDriver.slot, sessionDriver.name]);

describe('matchReplayDrivers', () => {
  it('pairs exact names, trimmed and case-insensitive, and never a part of a name', () => {
    const replay = [{ name: 'Ann Smithson', slot: 1 }, { name: 'Ann Smith', slot: 2 }];
    expect(slotsOf([{ name: ' ann SMITH ' }], replay)).toEqual([[2, ' ann SMITH ']]);
    expect(slotsOf([{ name: 'Ann' }, { name: 'Driver' }], replay)).toEqual([]);
  });

  it('pairs nothing for a name another driver shares, on either side', () => {
    expect(slotsOf([{ name: 'Ann' }], [{ name: 'Ann', slot: 1 }, { name: 'ann ', slot: 2 }])).toEqual([]);
    expect(slotsOf([{ name: 'Ann' }, { name: 'ANN' }], [{ name: 'Ann', slot: 1 }])).toEqual([]);
  });

  it('leaves out blank names and drivers on one side only', () => {
    expect(slotsOf([{ name: '   ' }, { name: 'Cache Driver' }], [{ name: '', slot: 1 }, { name: 'Cache Driver', slot: 2 }, { name: 'AI', slot: 3 }]))
      .toEqual([[2, 'Cache Driver']]);
  });
});
