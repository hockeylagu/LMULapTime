import { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import { getPaceCategoryFromPercentage } from '../../../shared/domain/paceCategory.js';

export function getPaceCategoryForLap(lapTime: number | null, benchmark: ReferenceLaptimeEntry | null) {
  if (!lapTime || !benchmark || !benchmark.targets.alienSec) return null;
  const alienSec = benchmark.targets.alienSec;
  const percentage = (lapTime / alienSec) * 100;
  const category = getPaceCategoryFromPercentage(percentage);
  return { category, percentage };
}
