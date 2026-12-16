import { Sun } from 'lucide-react';
import { sceneTimeOfDay } from './timeOfDay.js';
import { useStoredSetting } from '../../../../utils/storedSetting.js';
import { mapControlClass } from '../../map/MapControlsOverlay.js';

/**
 * Switches the 3D scene between the session's own time of day (a night race is dark, as driven) and a fixed midday (easy to see),
 * the same in every view (timeOfDay.ts).
 */
export function TimeOfDayButton() {
  const daylight = useStoredSetting(sceneTimeOfDay) === 'daylight';
  const title = daylight ? 'Daylight on: midday instead of the session time' : 'Daylight: show midday instead of the session time';
  return (
    <button type="button" onClick={() => sceneTimeOfDay.set(daylight ? 'session' : 'daylight')}
      aria-label="Daylight" aria-pressed={daylight} title={title}
      className={mapControlClass(daylight)}>
      <Sun className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}
