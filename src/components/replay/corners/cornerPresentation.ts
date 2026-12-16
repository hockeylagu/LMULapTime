import type { ReplayTrajectoryData } from '../../../../shared/types/index.js';
import type { CornerInsightIndex } from '../cornerCard/cornerInsight.js';
import type { SessionCornerAnalysisState } from '../analysis/conclusion/useSessionCornerAnalysis.js';

export function baselineIdentity(lap: ReplayTrajectoryData | null | undefined, index?: CornerInsightIndex | null) {
  const car = lap?.driverSlot != null ? index?.cars.get(lap.driverSlot) : null;
  const name = car?.carNumber ? '#' + car.carNumber : lap?.driverName || car?.name;
  return [name, lap?.currentLap ? 'L' + lap.currentLap : 'Baseline'].filter(Boolean).join(' · ');
}

export function playerAnalysis(state: SessionCornerAnalysisState | null, lap: ReplayTrajectoryData | null,
  index: CornerInsightIndex | null, slot: number | null) {
  if (state?.status !== 'ready' || !lap?.sessionId || lap.driverOrdinal == null || slot == null || !index) return null;
  if (state.analysis.sessionId !== lap.sessionId || state.analysis.layoutKey !== index.data.layoutKey) return null;
  const car = index.cars.get(slot);
  if (car?.carClass && state.analysis.carClass !== car.carClass) return null;
  if (state.analysis.driverOrdinal !== lap.driverOrdinal || car?.sessionDriverOrdinal !== lap.driverOrdinal) return null;
  const record = index.data.laps.find(l => l.slot === slot && l.lapNumber === lap.currentLap);
  return record?.wet === false ? state.analysis : null;
}

/** Shorten consecutive numbered turns only. Preserve gaps, names and lettered turns. */
export function turnRange(labels: readonly string[] | undefined) {
  if (!labels?.length) return '';
  const first = Number(labels[0].slice(1));
  return labels.length >= 2 && labels.every((label, i) => label === `T${first + i}`)
    ? `${labels[0]}–${labels.at(-1)}`
    : labels.filter((label, i) => label !== labels[i - 1]).join(' – ');
}
