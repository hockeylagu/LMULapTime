import { describe, expect, it } from 'vitest';
import { readsSameAs } from '../../../server/setups/setupMatch.js';
import { decodeCarSetup } from '../../../server/telemetry/carSetup.js';
import { carSetupJson, type RawSetupEntry } from '../../helpers/carSetupFixture.js';
import { setupFile, svmText } from './svmFixture.js';

const driven = (changes: Record<string, RawSetupEntry | undefined> = {}) => decodeCarSetup(carSetupJson(changes))!.setup;

describe('a driven setup reads the same as a setup file', () => {
  it('when every setting not per run has the same label, whatever the fuel, compounds and indexes', () => {
    // The file's fuel and compounds differ from the driven setup's: per run, never the setup.
    expect(readsSameAs(driven(), setupFile(svmText()))).toBe(true);
    expect(readsSameAs(driven({ VM_REAR_WING: { value: 3, maxValue: 30, stringValue: '8.8 deg' } }), setupFile(svmText()))).toBe(true);
  });

  it('not when a setting of the setup differs or the file lacks it', () => {
    expect(readsSameAs(driven({ VM_REAR_WING: { value: 24, maxValue: 30, stringValue: '9.3 deg' } }), setupFile(svmText()))).toBe(false);
    expect(readsSameAs(driven(), setupFile(svmText({ changes: { REARWING: { RWSetting: undefined } } })))).toBe(false);
    expect(readsSameAs(driven(), setupFile(svmText({ changes: { FRONTLEFT: { CamberSetting: '13//-2.10 deg' } } })))).toBe(false);
  });

  it('on the settings the recording carries: a line for a setting it does not record at all never breaks the match', () => {
    // The Oreca 07's front third spring: a real setting of the file that the telemetry leaves out.
    expect(readsSameAs(driven(), setupFile(svmText({ changes: { SUSPENSION: { Front3rdSpringSetting: '1//1000 lbf/in' } } })))).toBe(true);
    expect(readsSameAs(driven(), setupFile(svmText({ changes: { SUSPENSION: { Front3rdSpringSetting: '0//N/A' } } })))).toBe(true);
    // A per-run line the setup lacks is no difference either.
    expect(readsSameAs(driven({ VM_FUEL_LEVEL: undefined }), setupFile(svmText()))).toBe(true);
    // A recorded setting the file lacks still breaks it, the extra line or not.
    expect(readsSameAs(driven(), setupFile(svmText({ changes: { REARWING: { RWSetting: undefined }, SUSPENSION: { Front3rdSpringSetting: '1//1000 lbf/in' } } })))).toBe(false);
  });
});
