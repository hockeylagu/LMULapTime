/** One raw `CarSetup` entry as a native telemetry file writes it. */
export interface RawSetupEntry {
  key?: string; value: number; minValue?: number; maxValue: number; stringValue: string;
  available?: boolean; caption?: string; isFreeSetting?: boolean;
}

const entry = (key: string, raw: RawSetupEntry): Record<string, unknown> => ({
  key, minValue: 0, available: true, isFreeSetting: true, lastSavedStringValue: raw.stringValue, numChangesValue: 0,
  diffComparisonValue: 0, ...raw,
});

/** The fixture's rear wing as a fixed-setup session writes it: not free. */
export const FIXED_WING: RawSetupEntry = { value: 23, maxValue: 30, stringValue: ' 8.8 deg ', isFreeSetting: false };

/** A small raw setup: a wing, a captioned splitter, fuel, camber and compound per wheel, two settings the car lacks. */
export const RAW_SETUP: Readonly<Record<string, RawSetupEntry>> = {
  VM_REAR_WING: { value: 23, maxValue: 30, stringValue: ' 8.8 deg ' },
  VM_FRONT_WING: { value: 0, maxValue: 1, stringValue: 'Standard', caption: 'SPLITTER' },
  VM_HANDFRONTBRAKE_PRESSURE: { value: 0, maxValue: 1, stringValue: '0%', caption: '  ' },
  VM_FUEL_LEVEL: { value: 50, maxValue: 120, stringValue: '50.0L (20.1 laps)' },
  VM_GEAR_8: { value: 0, maxValue: 1, stringValue: 'N/A', available: false },
  VM_PITSTOP_2: { value: 60, maxValue: 121, stringValue: 'N/A' },
  VM_VIRTUAL_ENERGY: { value: 0, maxValue: 1, stringValue: '0%', available: false },
  ...Object.fromEntries(['FL', 'FR', 'RL', 'RR'].flatMap(wheel => [
    [`WM_CAMBER-W_${wheel}`, { value: 12, maxValue: 16, stringValue: wheel.startsWith('F') ? '-2.20 deg' : '-1.90 deg' }],
    [`WM_COMPOUND-W_${wheel}`, { value: 0, maxValue: 4, stringValue: 'Medium' }],
  ])),
};

/** The `CarSetup` metadata string of `RAW_SETUP` (every setting free: an open setup) with some entries replaced (undefined removes one). */
export function carSetupJson(changes: Record<string, RawSetupEntry | undefined> = {}): string {
  const entries = Object.entries({ ...RAW_SETUP, ...changes }).filter((pair): pair is [string, RawSetupEntry] => pair[1] !== undefined);
  return JSON.stringify({
    ...Object.fromEntries(entries.map(([key, raw]) => [key, entry(key, raw)])),
    gearGraph: { kiloRPM: [0, 0, 7, 5.5, 7, 0, 0, 0], numForwardGears: 2, topSpeed: [0, 111.07023620605469, 141.7, 0, 0], unit: 'kph' },
    symmetric: true,
  });
}
