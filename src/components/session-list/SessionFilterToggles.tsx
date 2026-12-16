import { FilterX } from 'lucide-react';
import { ToggleChip } from '../common/controls/ToggleChip.js';
import { ReplayGlyph } from '../common/replay/ReplayGlyph.js';

export interface SessionFilterTogglesProps {
  hideEmpty: boolean;
  setHideEmpty: (hideEmpty: boolean) => void;
  emptyCount?: number;
  /** Absent where the list has no replay filter. */
  hasReplay?: boolean;
  setHasReplay?: (hasReplay: boolean) => void;
  replayCount?: number;
}

/** A session list's two on/off filters: hide the sessions with no laps, keep only those with a replay. */
export const SessionFilterToggles: React.FC<SessionFilterTogglesProps> = ({ hideEmpty, setHideEmpty, emptyCount, hasReplay, setHasReplay, replayCount }) => (
  <>
    <ToggleChip pressed={hideEmpty} onToggle={setHideEmpty} count={emptyCount}
      icon={<FilterX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />} label="Hide Empty" ariaLabel="Hide Empty Sessions"
      title={hideEmpty ? 'Hiding empty sessions (0 laps). Click to show all.' : 'Showing all sessions including empty results. Click to filter out empty results.'} />
    {setHasReplay && (
      <ToggleChip pressed={Boolean(hasReplay)} onToggle={setHasReplay} count={replayCount}
        icon={<ReplayGlyph size={14} />} label="Has Replay" ariaLabel="Filter sessions with replay"
        title={hasReplay ? 'Showing only sessions with recorded replay (.Vcr). Click to show all.' : 'Filter to sessions with recorded replay (.Vcr) telemetry.'} />
    )}
  </>
);
