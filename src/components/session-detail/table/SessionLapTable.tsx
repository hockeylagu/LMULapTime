import React from 'react';
import { Link } from 'react-router';
import { ArrowLeftRight, ChevronsDownUp, ChevronsUpDown, Clock } from 'lucide-react';
import { DetailedSession, DriverData, LapData } from '../../../../shared/types/index.js';
import { computeTheoreticalGap } from '../../../../shared/domain/timing/lapTimes.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { isRacingLap, lapEvents, type LapEvents } from '../../../../shared/domain/lapComparison.js';
import { lapClassPositions } from '../../../../shared/domain/lapPlaces.js';
import { SessionLapTableRow } from './SessionLapTableRow.js';
import { lapDetailSections, type LapDetailSection } from './lapDetailSections.js';
import { lapDetailContext } from './lapPlaces.js';
import { SessionLapStewardsLine } from './SessionLapStewardsLine.js';
import { FOCUS_RING } from '../../common/buttonStyles.js';
import { SectionCard } from '../../common/layout/SectionCard.js';
import { nextTableSort, SortHeaderCell, type TableSort } from '../../common/table/SortHeaderCell.js';
import { HEADER_CELL, TABLE, TABLE_HEAD } from '../../common/table/tableStyles.js';
import { sessionLapComparePath } from '../sessionDetailHelpers.js';

/** A neutral 32px header button: the icon carries no color either. */
const HEADER_BUTTON = `h-8 px-3 rounded-lg bg-lmu-card hover:bg-lmu-raised border border-lmu-border hover:border-lmu-rule text-lmu-text-soft hover:text-lmu-text text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${FOCUS_RING}`;

type SortableLapColumn = 'lap' | 'position' | 'lapTime' | 'delta' | 'optimalDelta' | 's1' | 's2' | 's3';

/** Every column opens in lap order or quickest first. */
const LAP_FIRST_DIRECTION: Record<SortableLapColumn, 'asc'> = {
  lap: 'asc', position: 'asc', lapTime: 'asc', delta: 'asc', optimalDelta: 'asc', s1: 'asc', s2: 'asc', s3: 'asc',
};

interface LapTableEntry {
  lap: LapData;
  position: number;
  detailSections: LapDetailSection[];
  events: LapEvents;
  originalIndex: number;
}

function getLapSortValue(entry: LapTableEntry, column: SortableLapColumn, bestLap: number | null, theoBest: number | null, position: number): number | null {
  const displayLapTime = entry.lap.lapTime !== null && entry.lap.lapTime > 0 ? entry.lap.lapTime : null;
  if (column === 'lap') return entry.lap.lapNumber;
  if (column === 'position') return position > 0 ? position : null;
  if (column === 'lapTime') return displayLapTime;
  if (column === 'delta') return displayLapTime !== null && bestLap !== null ? displayLapTime - bestLap : null;
  if (column === 'optimalDelta') return isRacingLap(entry.lap) ? computeTheoreticalGap(displayLapTime, theoBest) : null;
  if (column === 's1') return entry.lap.s1;
  if (column === 's2') return entry.lap.s2;
  return entry.lap.s3;
}

export interface SessionLapTableProps {
  session: DetailedSession;
  selectedDriver?: DriverData;
  isMultiClass: boolean;
  hasTireWearData: boolean;
  hasFuelData: boolean;
  hasVirtualEnergyData: boolean;
  isCurrentSessionAllTimePB: boolean;
}

export const SessionLapTable: React.FC<SessionLapTableProps> = ({
  session,
  selectedDriver,
  isMultiClass,
  hasTireWearData,
  hasFuelData,
  hasVirtualEnergyData,
  isCurrentSessionAllTimePB,
}) => {
  const [sort, setSort] = React.useState<TableSort<SortableLapColumn>>({ key: 'lap', dir: 'asc' });
  const sortColumn = sort.key;
  const sortDescending = sort.dir === 'desc';
  const bestLap = selectedDriver?.bestLapTime ?? null;
  const bestS1 = selectedDriver?.bestS1 ?? null;
  const bestS2 = selectedDriver?.bestS2 ?? null;
  const bestS3 = selectedDriver?.bestS3 ?? null;
  const theoBest = selectedDriver?.theoreticalBest ?? null;
  const lapEntries = React.useMemo(() => {
    const positions = lapClassPositions(session, selectedDriver, isMultiClass);
    return (selectedDriver?.laps || []).map((lap, index, laps): LapTableEntry => {
      const context = lapDetailContext(session, selectedDriver, lap, index > 0 ? laps[index - 1] : null, isMultiClass, positions);
      return {
        lap,
        position: positions.get(lap) ?? lap.position,
        detailSections: lapDetailSections(lap, context),
        events: context.events ?? lapEvents({}, lap.lapNumber),
        originalIndex: index,
      };
    });
  }, [session, selectedDriver, isMultiClass]);
  const displayLapEntries = React.useMemo(() => [...lapEntries].sort((firstEntry, secondEntry) => {
    const firstValue = getLapSortValue(firstEntry, sortColumn, bestLap, theoBest, firstEntry.position);
    const secondValue = getLapSortValue(secondEntry, sortColumn, bestLap, theoBest, secondEntry.position);
    if (firstValue === null && secondValue === null) return firstEntry.originalIndex - secondEntry.originalIndex;
    if (firstValue === null) return 1;
    if (secondValue === null) return -1;
    const result = firstValue - secondValue;
    return result === 0
      ? firstEntry.originalIndex - secondEntry.originalIndex
      : sortDescending
      ? -result
      : result;
  }), [lapEntries, sortColumn, sortDescending, bestLap, theoBest]);
  const [expandedLaps, setExpandedLaps] = React.useState<ReadonlySet<number>>(() => new Set());
  const lapsWithDetails = React.useMemo(() => lapEntries.filter(({ detailSections }) => detailSections.length > 0).map(({ lap }) => lap.lapNumber), [lapEntries]);
  const allExpanded = lapsWithDetails.length > 0 && lapsWithDetails.every((lapNumber) => expandedLaps.has(lapNumber));
  const toggleLap = (lapNumber: number) => setExpandedLaps((current) => {
    const next = new Set(current);
    if (next.has(lapNumber)) next.delete(lapNumber);
    else next.add(lapNumber);
    return next;
  });
  const columnCount = 12 + (hasTireWearData ? 1 : 0) + (hasFuelData ? 1 : 0);
  const onSort = (column: SortableLapColumn) => setSort(current => nextTableSort(current, column, LAP_FIRST_DIRECTION));
  const sortHeader = (column: SortableLapColumn, label: string, width: string, align: 'left' | 'right' = 'right', hint?: string) => (
    <SortHeaderCell label={label} align={align} sortKey={column} sort={sort} onSort={onSort} hint={hint} className={`${HEADER_CELL} ${width}`} />
  );

  return (
    <SectionCard
      icon={Clock}
      title="Laps"
      count={selectedDriver?.laps?.length || 0}
      className="relative"
      subtitle={
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p>Click a lap to show its events. Use the actions to open telemetry or compare.</p>
          {selectedDriver && <SessionLapStewardsLine driver={selectedDriver} />}
        </div>
      }
      actions={
        <>
          {/* Open the lap comparison view */}
          {lapsWithDetails.length > 0 && (
            <button
              type="button"
              onClick={() => setExpandedLaps(allExpanded ? new Set() : new Set(lapsWithDetails))}
              className={HEADER_BUTTON}
              aria-expanded={allExpanded}
              title="Show or hide traffic, incidents, track limits and penalties under every lap"
            >
              {allExpanded
                ? <ChevronsDownUp className="w-3.5 h-3.5 text-lmu-muted" aria-hidden="true" />
                : <ChevronsUpDown className="w-3.5 h-3.5 text-lmu-muted" aria-hidden="true" />}
              <span>{allExpanded ? 'Hide lap details' : 'Show lap details'}</span>
            </button>
          )}
          <Link
            to={sessionLapComparePath(session, selectedDriver, selectedDriver?.bestLapNumber)}
            className={HEADER_BUTTON}
            title="Compare your best lap from this session"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-lmu-muted" aria-hidden="true" />
            <span>Compare Laps</span>
          </Link>
        </>
      }
    >
      <div className="overflow-x-auto custom-scrollbar">
        {/* Timing columns keep fixed widths; status takes the remaining room. Resource columns
            extend the scrollable table rather than squeezing the timing readouts. */}
        <table className={`${TABLE} table-fixed`} style={{ minWidth: 1376 + (hasTireWearData ? 96 : 0) + (hasFuelData ? 144 : 0) }}>
          <thead className={TABLE_HEAD}>
            <tr>
              {sortHeader('lap', 'Lap', 'w-16', 'left')}
              {sortHeader('position', 'Pos', 'w-16', 'right', isMultiClass ? `Class position (in ${selectedDriver?.carClass || 'class'})` : 'Position')}
              {sortHeader('lapTime', 'Lap Time', 'w-28')}
              {sortHeader('delta', 'Δ vs best', 'w-32', 'right', `Gap to the selected driver's session best (${formatTime(bestLap)})`)}
              {sortHeader('optimalDelta', 'Δ vs optimal', 'w-32', 'right', `Gap to the best three sectors combined (${formatTime(theoBest)})`)}
              <th scope="col" className={`${HEADER_CELL} w-44`}>Benchmark Pace</th>
              {sortHeader('s1', 'Sector 1', 'w-32')}
              {sortHeader('s2', 'Sector 2', 'w-32')}
              {sortHeader('s3', 'Sector 3', 'w-32')}
              <th scope="col" className={`${HEADER_CELL} w-16 text-center`}>Tire</th>
              {hasTireWearData && <th scope="col" className={`${HEADER_CELL} w-24 text-center`}>Tire Wear</th>}
              {hasFuelData && (
                <th scope="col" className={`${HEADER_CELL} w-36 text-center`}>{hasVirtualEnergyData ? 'Fuel & VE' : 'Fuel'}</th>
              )}
              <th scope="col" className={HEADER_CELL}>Status</th>
              <th scope="col" className="w-20 px-2 py-3 text-center" title="Telemetry & Compare">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-lmu-border/60 font-mono">
            {displayLapEntries.map(({ lap: l, position, detailSections, events }) => (
              <SessionLapTableRow
                key={l.lapNumber}
                session={session}
                selectedDriver={selectedDriver}
                lap={l}
                lapClassPos={position}
                detailSections={detailSections}
                events={events}
                bestLap={bestLap}
                bestS1={bestS1}
                bestS2={bestS2}
                bestS3={bestS3}
                theoBest={theoBest}
                isCurrentSessionAllTimePB={isCurrentSessionAllTimePB}
                isMultiClass={isMultiClass}
                hasTireWearData={hasTireWearData}
                hasFuelData={hasFuelData}
                isExpanded={expandedLaps.has(l.lapNumber)}
                onToggleExpanded={toggleLap}
                columnCount={columnCount}
              />
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
};
