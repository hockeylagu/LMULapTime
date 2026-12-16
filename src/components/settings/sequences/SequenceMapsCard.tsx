import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';
import { VEHICLE_CLASS_OPTIONS } from '../../../../shared/domain/vehicleMapping.js';
import type { SequenceMapSummary } from '../../../../shared/types/corners/sequenceMaps.js';
import { SECONDARY_BUTTON } from '../../common/buttonStyles.js';
import { STICKY_HEADER_CELL, TABLE } from '../../common/table/tableStyles.js';
import { FeedbackMessage, SettingsPanel } from '../SettingsPanel.js';
import { useSequenceMaps } from './useSequenceMaps.js';
import { pluralize } from '../../../utils/format/countFormat.js';
import { formatDateTime } from '../../../utils/format/dateFormat.js';

const MAP_LAPS = 10;
const HEAD = `${STICKY_HEADER_CELL} px-3 py-2`;

const classLabel = (carClass: string) => VEHICLE_CLASS_OPTIONS.find((option) => option.id === carClass)?.label ?? carClass;

/** The driver's own fastest laps against the map: how many sequences they group the same, and starts more than 10 m away. */
const OwnCheck: React.FC<{ map: SequenceMapSummary }> = ({ map }) => {
  const { checked, same, startOff } = map.ownCheck;
  if (checked === 0) {
    return <span className="text-lmu-faint" title="Fewer than 3 of your laps, or the map is built from your own laps">—</span>;
  }
  return (
    <span
      className="font-mono text-lmu-text-soft"
      title={`Your 5 fastest laps group ${same} of the map's ${checked} sequences the same way. Where you start slowing sits more than 10 m from the map's start in ${startOff}. For information only: the map is not built from your laps.`}
    >
      {same} of {checked} same{startOff > 0 && <span className="text-lmu-muted"> · {pluralize(startOff, 'start')} &gt;10 m off</span>}
    </span>
  );
};

const LastCheck: React.FC<{ map: SequenceMapSummary }> = ({ map }) => {
  if (!map.check) {
    return <span className="text-lmu-muted" title="Checked once 3 new laps make the class's 10 fastest">Not yet</span>;
  }
  const date = <span className="text-lmu-muted font-mono"> · {formatDateTime(map.check.checkedAt)}</span>;
  if (map.check.agrees) return <span><span className="font-semibold text-lmu-gain">Same map</span>{date}</span>;
  return (
    <span className="block" title="A map built from the class's fastest laps now would differ. Rebuild to use it.">
      <span className="inline-flex items-center gap-1 font-semibold text-lmu-warn">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Would change
      </span>
      {date}
      <span className="mt-0.5 block text-[11px] text-lmu-text-soft break-words">{map.check.detail}</span>
    </span>
  );
};

interface RowProps {
  map: SequenceMapSummary;
  regenerating: string | null;
  onRegenerate: (layoutKey: string, carClass: string) => void;
}

const SequenceMapRow: React.FC<RowProps> = ({ map, regenerating, onRegenerate }) => {
  const spec = getCircuitSpecification(null, null, null, null, map.layoutKey);
  const key = `${map.layoutKey}|${map.carClass}`;
  const busy = regenerating === key;
  return (
    <tr className="border-b border-lmu-border/60 align-top hover:bg-lmu-card-hover/60" data-testid="sequence-map-row">
      <td className="px-3 py-2 whitespace-nowrap text-lmu-text font-medium" title={`${spec.officialName} · ${spec.layoutName}`}>{spec.shortName}</td>
      <td className="px-3 py-2 whitespace-nowrap text-lmu-text">{classLabel(map.carClass)}</td>
      <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text" title="Laps the map is built from: it grows to 10, then stays">
        {map.lapCount < MAP_LAPS ? `${map.lapCount} of ${MAP_LAPS}` : map.lapCount}
      </td>
      <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text">{map.sequenceCount}</td>
      <td className="px-3 py-2 whitespace-nowrap"><OwnCheck map={map} /></td>
      <td className="px-3 py-2 w-full max-w-0"><LastCheck map={map} /></td>
      <td className="px-3 py-2 text-right whitespace-nowrap">
        <button
          type="button"
          onClick={() => onRegenerate(map.layoutKey, map.carClass)}
          disabled={regenerating !== null}
          aria-label={`Rebuild the ${classLabel(map.carClass)} map of ${spec.shortName}`}
          title="Builds the map again from the class's 10 fastest laps now, then recomputes the corner times of every replay on this track"
          className={`${SECONDARY_BUTTON} disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
          {busy ? 'Rebuilding…' : 'Rebuild'}
        </button>
      </td>
    </tr>
  );
};

/**
 * Settings: each layout and class's corner sequence map, how the driver's laps and the latest fastest laps agree with
 * it, and a button that rebuilds it from the fastest laps now. A flagged map stays as it is until regenerated.
 */
export const SequenceMapsCard: React.FC = () => {
  const { data, error, loading, regenerating, regenerate, feedback } = useSequenceMaps();
  // The server orders by layout key; the table reads by the name it shows, each layout's classes in the server's order.
  const maps = (data?.maps ?? []).toSorted((a, b) => getCircuitSpecification(null, null, null, null, a.layoutKey).shortName
    .localeCompare(getCircuitSpecification(null, null, null, null, b.layoutKey).shortName));
  const flaggedKeys = maps.filter((map) => map.check && !map.check.agrees).map((map) => `${map.layoutKey}|${map.carClass}`);
  const flagged = flaggedKeys.length;
  const aside = data && (
    <span className="flex items-center gap-3">
      <span className={`text-xs font-semibold ${flagged ? 'text-lmu-warn' : 'text-lmu-muted'}`}>
        {flagged ? `${pluralize(flagged, 'map')} would change` : pluralize(maps.length, 'map')}
      </span>
      {flagged > 0 && (
        <button
          type="button"
          onClick={() => { void regenerate(flaggedKeys); }}
          disabled={regenerating !== null}
          title="Rebuilds each map that would change, one after another, and the corner times of every replay on their tracks"
          className={`${SECONDARY_BUTTON} disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          {flagged === 1 ? 'Rebuild it' : `Rebuild all ${flagged}`}
        </button>
      )}
    </span>
  );
  return (
    <SettingsPanel sectionId="corner-sequences" aside={aside}>
      <div className="space-y-1 text-xs text-lmu-muted">
        <p>
          A map sets where each corner sequence (SQ1, SQ2…) starts and ends for one track and class: the corners braked
          for as one, from where the speed drops for them. It is built from the class&apos;s 10 fastest laps, then kept as
          it is, so corner times compare across sessions.
        </p>
        <p>
          <span className="text-lmu-text-soft">Newer laps</span>: once 3 new laps make the class&apos;s 10 fastest, a map
          is built from them and compared. <span className="text-lmu-warn">Would change</span> says what it would move;
          the map in use stays until you rebuild it. <span className="text-lmu-text-soft">Rebuild</span> builds the map from
          the 10 fastest laps now and recomputes the corner times of every replay on that track.
        </p>
      </div>
      <FeedbackMessage feedback={feedback} />
      {error !== null && !data ? (
        <FeedbackMessage feedback={{ tone: 'error', text: error instanceof Error ? error.message : 'Could not load the sequence maps' }} />
      ) : loading && !data ? (
        <p role="status" className="text-xs text-lmu-muted">Loading sequence maps…</p>
      ) : maps.length === 0 ? (
        <p className="text-xs text-lmu-muted">No maps yet: a track and class gets one once 3 of its laps are stored from replays.</p>
      ) : (
        <div role="region" aria-label="Corner sequence maps" className="max-h-[32rem] overflow-auto border-y border-lmu-border">
          <table className={TABLE}>
            <thead>
              <tr>
                <th scope="col" className={`${HEAD} text-left`}>Track</th>
                <th scope="col" className={`${HEAD} text-left`}>Class</th>
                <th scope="col" className={`${HEAD} text-right`}>Laps</th>
                <th scope="col" className={`${HEAD} text-right`}>Sequences</th>
                <th scope="col" className={`${HEAD} text-left`}>Your laps</th>
                <th scope="col" className={`${HEAD} text-left`}>Newer laps</th>
                <th scope="col" className={HEAD}><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {maps.map((map) => (
                <SequenceMapRow
                  key={`${map.layoutKey}|${map.carClass}`}
                  map={map}
                  regenerating={regenerating}
                  onRegenerate={(layoutKey, carClass) => { void regenerate([`${layoutKey}|${carClass}`]); }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsPanel>
  );
};
