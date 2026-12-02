import type { CarSetupSetting, SetupViewContent } from '../../shared/types/cars/carSetup.js';
import { buildSetupView, type SetupViewSetting } from '../../shared/domain/setups/setupView.js';
import type { SetupLines } from './svmReader.js';

/** The label of a setting the car does not have, in a setup file as in telemetry. */
const NOT_AVAILABLE = 'N/A';

/**
 * A setup file (or a saved setup, which reads like one) as a setup, grouped and named as a stored one: every line whose
 * label is not "N/A", at the line's index. Neither states a range or a caption, so each setting takes them from
 * `driven` (the car's driven settings by key, each from the latest driven setup that has it); a setting no driven setup
 * has keeps an unknown range (both ends null) and no caption. No gears: neither has a gear graph.
 */
export function buildSetupFileView(lines: SetupLines, driven: ReadonlyMap<string, CarSetupSetting>): SetupViewContent {
  const settings: SetupViewSetting[] = [];
  for (const [key, line] of lines.settings) {
    if (line.label === NOT_AVAILABLE) continue;
    const known = driven.get(key);
    settings.push({ key, position: line.index, label: line.label, caption: known?.caption ?? null,
      firstPosition: known?.firstPosition ?? null, lastPosition: known?.lastPosition ?? null });
  }
  return buildSetupView({ symmetric: lines.symmetric, settings, gears: [] });
}
