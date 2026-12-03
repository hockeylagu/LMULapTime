import type { SetupOverride, SetupSetting } from '../../shared/packageContract/index.js';
import { bopBookAt, bopCarRows, bopTrack } from '../../shared/domain/bop/bopBooks.js';

const COMPOUND_NAMES = ['FrontTireCompound', 'RearTireCompound'] as const;
const PIT_STOP_NAMES = ['Pitstop1', 'Pitstop2', 'Pitstop3'] as const;

/**
 * What the BoP book in force at `epochMs` (`bopBookAt`) sets on a layout, as setup lines: a Hypercar's axle compound
 * lists are the track's dry compounds then "Wet" (`dryHypercarCompounds`; none when the book names none: the base
 * lists stand); an LMP2's fuel tank sizes its fuel (from its first litre up to `fuelTankL`) and each planned stop's
 * fuel (0 to `fuelTankL`). None off the book (a layout or car it does not list, a date before the first book).
 * Applied after the package's track levels, which they agree with (personal-v40).
 */
export function bopOverrides(carId: string, settings: readonly SetupSetting[], layout: string | null, epochMs: number): SetupOverride[] {
  const book = layout === null ? null : bopBookAt(epochMs);
  if (!book || layout === null) return [];
  const rows = bopCarRows(book, layout, carId);
  const out: SetupOverride[] = [];
  const dry = bopTrack(book, layout)?.dryHypercarCompounds ?? null;
  if (dry && rows.some(row => row.class === 'Hyper')) {
    const labels = [...dry, 'Wet'].map((text, position) => ({ position, text }));
    for (const name of COMPOUND_NAMES) out.push({ section: 'GENERAL', name, range: [0, 1, labels.length], labels });
  }
  const tank = rows.find(row => row.class === 'LMP2')?.fuelTankL;
  const fuel = settings.find(setting => setting.section === 'GENERAL' && setting.name === 'Fuel');
  if (tank !== undefined && fuel?.first != null) {
    out.push({ section: 'GENERAL', name: 'Fuel', range: [fuel.first, 1, tank - fuel.first + 1] });
    for (const name of PIT_STOP_NAMES) {
      if (settings.some(setting => setting.section === 'GENERAL' && setting.name === name)) out.push({ section: 'GENERAL', name, range: [0, 1, tank + 1] });
    }
  }
  return out;
}
