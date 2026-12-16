import React from 'react';
import { DetailedSession, DriverData, SessionWins } from '../../../../shared/types/index.js';
import { lapClassPositions } from '../../../../shared/domain/lapPlaces.js';
import { NotableFinish, WinMark, WinPanel } from '../../common/wins/WinPanels.js';
import { SummaryStat } from '../overview/SummaryStat.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';
import { pluralize } from '../../../utils/format/countFormat.js';

export interface DriverRaceStandingsRowProps {
  session: DetailedSession;
  selectedDriver: DriverData;
  isMultiClass: boolean;
  sessionWins?: SessionWins | null;
}

const Overall: React.FC<{ position?: number | null; title: string }> = ({ position, title }) =>
  position ? <span className="text-[11px] leading-4 font-normal text-lmu-muted" title={title}>Overall P{position}</span> : null;

/**
 * The race result of the selected driver, set on the summary's columns: the finish under the best lap,
 * six figures under the pace figures. Color only where it means something: gold for P1 and laps led,
 * gain and loss for places, loss for incidents and penalties, warn for track limits.
 */
export const DriverRaceStandingsRow: React.FC<DriverRaceStandingsRowProps> = ({ session, selectedDriver: d, isMultiClass, sessionWins }) => {
  const byClass = isMultiClass && Boolean(d.classPosition && d.classPosition > 0);
  const finish = byClass ? d.classPosition : d.position;
  const grid = isMultiClass && d.classGridPosition ? d.classGridPosition : d.gridPosition;
  const delta =
    isMultiClass && d.classGridPosition && d.classPosition ? d.classGridPosition - d.classPosition : d.positionGain;
  const incidents = d.incidents?.length ?? 0;
  const penalties = d.penalties?.length ?? 0;
  const trackLimits = d.trackLimits?.length ?? 0;
  // Most track limit events end in "No Further Action"; only a warning adds points.
  const warnings = d.trackLimits?.filter(limit => limit.action === 'Warning').length ?? 0;
  // Peak and laps led follow the finish: in a multiclass race they count the cars of the class only.
  const classRun = React.useMemo(() => {
    if (!byClass) return null;
    const lapPlaces = [...lapClassPositions(session, d, true).values()].filter(place => place > 0);
    const places = [...lapPlaces, d.classPosition, ...(d.classGridPosition ? [d.classGridPosition] : [])];
    return { peak: Math.min(...places), lapsLed: lapPlaces.filter(place => place === 1).length };
  }, [byClass, session, d]);
  const peak = classRun ? classRun.peak : d.highestPosition;
  const lapsLed = classRun ? classRun.lapsLed : d.lapsLedCount ?? 0;

  const winResult = sessionWins?.result ?? null;
  const isRaceWin = winResult?.kind === 'race_win' || winResult?.kind === 'first_race_win';
  const isNotableFinish = winResult?.kind === 'podium' || winResult?.kind === 'top5';
  const combinedVictoryPb = Boolean(isRaceWin && sessionWins?.lapPb);
  const cleanRace = Boolean(sessionWins?.cleanRace);

  return (
    <div
      className={`wins-result ${combinedVictoryPb ? 'col-start-2 row-start-2' : 'col-span-2 grid grid-cols-[240px_minmax(0,1fr)] gap-x-6'} border-t border-lmu-border/50 ${isRaceWin && !combinedVictoryPb ? 'pt-4' : 'pt-3'}`}
    >
      {combinedVictoryPb ? null : isRaceWin && winResult ? (
        <WinPanel result={winResult} />
      ) : isNotableFinish && winResult ? (
        <NotableFinish result={winResult} />
      ) : (
        <SummaryStat
          label={byClass ? 'Class finish' : 'Finish'}
          value={finish ? <span className="inline-flex items-baseline gap-2.5"><span className="text-2xl leading-tight font-extrabold">P{finish}</span>{byClass && <Overall position={d.position} title="Overall finish position" />}</span> : '-'}
          valueClass={finish === 1 ? 'text-lmu-first' : 'text-lmu-text'}
          title={grid ? `Started P${grid}${isMultiClass ? ' in class' : ''}` : undefined}
        />
      )}
      <div className="grid grid-cols-6 gap-4">
        <SummaryStat
          label={isMultiClass ? 'Class places' : 'Places'}
          value={delta !== null && delta !== undefined ? formatSigned(delta, 0) : '-'}
          valueClass={(delta ?? 0) > 0 ? 'text-lmu-gain' : (delta ?? 0) < 0 ? 'text-lmu-loss' : 'text-lmu-text'}
          hint="grid to finish"
        />
        <SummaryStat label="Peak" value={peak ? `P${peak}` : '-'} hint={byClass ? 'best in class' : 'best position'} />
        <SummaryStat label="Laps led" value={lapsLed} valueClass={lapsLed > 0 ? 'text-lmu-first' : 'text-lmu-text'} />
        <SummaryStat label="Pit stops" value={d.declaredPitStopsCount ?? 0} />
        <SummaryStat
          label="Incidents"
          value={incidents}
          valueClass={incidents > 0 ? 'text-lmu-loss' : 'text-lmu-text'}
          hint={penalties > 0 ? <span className="text-lmu-loss">{pluralize(penalties, 'penalty', 'penalties')}</span> : cleanRace ? undefined : 'no penalty'}
          title={`Contacts reported by the race log: ${incidents}\nPenalties: ${penalties}`}
          mark={cleanRace && <WinMark kind="clean" title="No contact, no track limit warning, no penalty">Clean race</WinMark>}
        />
        <SummaryStat
          label="Track limits"
          value={trackLimits}
          valueClass={trackLimits > 0 ? 'text-lmu-warn' : 'text-lmu-text'}
          hint={pluralize(warnings, 'warning')}
          title={`Track limit events from the race log: ${trackLimits}\nWarnings: ${warnings}`}
        />
      </div>
    </div>
  );
};
