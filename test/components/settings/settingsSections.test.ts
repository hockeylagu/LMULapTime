import { describe, expect, it } from 'vitest';
import { getMissingPaths } from '../../../src/components/settings/settingsSections.js';
import type { AppStatus } from '../../../shared/types/index.js';

const status: AppStatus = {
  resultsDir: 'C:\\R', resultsExist: true, replaysDir: 'C:\\P', replaysExist: true, telemetryDir: 'C:\\T', telemetryExist: true,
  settingsDir: 'C:\\S', settingsExist: true, sessionsCount: 0,
};

describe('getMissingPaths', () => {
  it('lists the required folders that are missing', () => {
    expect(getMissingPaths({ ...status, replaysExist: false, telemetryExist: false })).toEqual(['replays folder']);
  });

  it('never lists the optional telemetry and setups folders, so Folder Paths does not lead for it', () => {
    expect(getMissingPaths({ ...status, telemetryExist: false, settingsExist: false })).toEqual([]);
  });
});
