import { trackDataGap } from '../../shared/domain/trackDataPackage.js';
import { useSessionDataContext } from './sessionDataContext.js';

/** Why the parts named by `subject` (plural) are missing without the track data package; null when it is loaded or not known yet. */
export function useTrackDataGap(subject: string): string | null {
  return trackDataGap(useSessionDataContext().packageState, subject);
}
