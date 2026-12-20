import React from 'react';
import { classResult } from '../../../../shared/domain/classResult.js';
import { Trophy } from 'lucide-react';
import { DetailedSession, DriverData } from '../../../../shared/types/index.js';
import { SessionRaceStandingsRow } from './SessionRaceStandingsRow.js';
import { raceFinishSeconds } from './raceFinish.js';
import { SectionCard } from '../../common/layout/SectionCard.js';
import { nextTableSort, SortHeaderCell, type TableSort } from '../../common/table/SortHeaderCell.js';
import { HEADER_CELL, TABLE, TABLE_BODY, TABLE_HEAD, type ColumnAlign } from '../../common/table/tableStyles.js';

export interface SessionRaceStandingsProps {
  session: DetailedSession;
  selectedDriverOrdinal: number | null;
  setSelectedDriverOrdinal: (ordinal: number | null) => void;
  isMultiClass: boolean;
}

type SortableColumn = 'position' | 'gain' | 'number' | 'bestLap' | 's1' | 's2' | 's3';

/** The order a column opens in: the most places gained first; the others from the top, the lowest number, the quickest. */
const FIRST_DIRECTION: Record<SortableColumn, TableSort<SortableColumn>['dir']> = {
  position: 'asc', gain: 'desc', number: 'asc', bestLap: 'asc', s1: 'asc', s2: 'asc', s3: 'asc',
};

function getBestLap(driver: DriverData) {
  return driver.laps.find((lap) => lap.lapNumber === driver.bestLapNumber) || driver.laps.find((lap) => lap.lapTime === driver.bestLapTime);
}

function getSortValue(driver: DriverData, column: SortableColumn, isMultiClass: boolean): number | null {
  // Overall order, even in multiclass: sorting by class rank would interleave the classes.
  if (column === 'position') return driver.position > 0 ? driver.position : null;
  if (column === 'gain') {
    if (isMultiClass && !(driver.classPosition > 0)) return null;
    return (isMultiClass ? classResult(driver) : driver).positionGain ?? null;
  }
  if (column === 'number') {
    const carNumber = Number.parseInt(driver.carNumber, 10);
    return Number.isNaN(carNumber) ? null : carNumber;
  }
  if (column === 'bestLap') return driver.bestLapTime;

  const bestLap = getBestLap(driver);
  return column === 's1' ? bestLap?.s1 ?? null : column === 's2' ? bestLap?.s2 ?? null : bestLap?.s3 ?? null;
}

export const SessionRaceStandings: React.FC<SessionRaceStandingsProps> = ({
  session,
  selectedDriverOrdinal,
  setSelectedDriverOrdinal,
  isMultiClass,
}) => {
  const [sort, setSort] = React.useState<TableSort<SortableColumn>>({ key: 'position', dir: 'asc' });

  if (!session.drivers || session.drivers.length <= 1) {
    return null;
  }

  // Overall finish breaks ties between class ranks and still determines the race winner.
  const sortedDrivers = [...session.drivers].sort((firstDriver, secondDriver) => {
    const firstPosition = firstDriver.position > 0 ? firstDriver.position : Number.MAX_SAFE_INTEGER;
    const secondPosition = secondDriver.position > 0 ? secondDriver.position : Number.MAX_SAFE_INTEGER;
    if (firstPosition !== secondPosition) {
      return firstPosition - secondPosition;
    }
    const firstFinishTime = firstDriver.laps.toReversed().find((lap) => typeof lap.elapsedSeconds === 'number')?.elapsedSeconds ?? undefined;
    const secondFinishTime = secondDriver.laps.toReversed().find((lap) => typeof lap.elapsedSeconds === 'number')?.elapsedSeconds ?? undefined;
    const firstStatus = (firstDriver.finishStatus || '').toLowerCase();
    const secondStatus = (secondDriver.finishStatus || '').toLowerCase();
    const firstIsNonFinisher = /dnf|dns|dq|retired|disqual/.test(firstStatus);
    const secondIsNonFinisher = /dnf|dns|dq|retired|disqual/.test(secondStatus);

    if (firstIsNonFinisher !== secondIsNonFinisher) {
      return firstIsNonFinisher ? 1 : -1;
    }
    if (firstFinishTime !== undefined && secondFinishTime !== undefined && firstFinishTime !== secondFinishTime) {
      return firstFinishTime - secondFinishTime;
    }
    if (firstFinishTime !== undefined || secondFinishTime !== undefined) {
      return firstFinishTime === undefined ? 1 : -1;
    }
    return (firstDriver.position || Number.MAX_SAFE_INTEGER) - (secondDriver.position || Number.MAX_SAFE_INTEGER);
  });
  const displayDrivers = [...sortedDrivers].sort((firstDriver, secondDriver) => {
    const firstValue = getSortValue(firstDriver, sort.key, isMultiClass);
    const secondValue = getSortValue(secondDriver, sort.key, isMultiClass);
    if (firstValue === null && secondValue === null) return 0;
    if (firstValue === null) return 1;
    if (secondValue === null) return -1;
    const result = firstValue - secondValue;
    return sort.dir === 'desc' ? -result : result;
  });
  const onSort = (column: SortableColumn) => setSort(current => nextTableSort(current, column, FIRST_DIRECTION));
  const sortHeader = (column: SortableColumn, label: string, align: ColumnAlign = 'left') => (
    <SortHeaderCell label={label} align={align} sortKey={column} sort={sort} onSort={onSort} />
  );
  // A race is classified by the finish; practice and qualifying by the best lap, so no grid gain or race time.
  const isRace = session.sessionType === 'Race';
  const fastestByClass = new Map<string, number>();
  for (const driver of session.drivers) {
    const key = isMultiClass ? driver.carClass : '';
    if (driver.bestLapTime !== null && driver.bestLapTime > 0) {
      fastestByClass.set(key, Math.min(fastestByClass.get(key) ?? Infinity, driver.bestLapTime));
    }
  }
  const overallWinner = session.drivers.find((driver) => driver.position === 1) ?? sortedDrivers[0];
  const finishFromXml = typeof overallWinner?.finishTime === 'number';
  const leaderFinishTime = overallWinner ? raceFinishSeconds(overallWinner, finishFromXml) : null;
  const leaderLaps = overallWinner?.declaredLapsCount ?? 0;
  const sessionBestSectors = session.drivers.reduce(
    (best, driver) => {
      const bestLap = getBestLap(driver);
      if (typeof bestLap?.s1 === 'number') best.s1 = Math.min(best.s1, bestLap.s1);
      if (typeof bestLap?.s2 === 'number') best.s2 = Math.min(best.s2, bestLap.s2);
      if (typeof bestLap?.s3 === 'number') best.s3 = Math.min(best.s3, bestLap.s3);
      return best;
    },
    { s1: Number.POSITIVE_INFINITY, s2: Number.POSITIVE_INFINITY, s3: Number.POSITIVE_INFINITY },
  );

  return (
    <SectionCard
      icon={Trophy}
      title="Classification"
      count={session.drivers.length}
      subtitle="Select a driver to view their laps."
      className="relative"
    >

      <div className="overflow-x-auto custom-scrollbar">
        <table className={TABLE}>
          <thead className={TABLE_HEAD}>
            <tr>
              {sortHeader('position', 'Pos', 'center')}
              {isRace && sortHeader('gain', '+/-', 'center')}
              {sortHeader('number', '#', 'center')}
              <th scope="col" className={HEADER_CELL}>Driver</th>
              <th scope="col" className={HEADER_CELL}>Car & Class</th>
              <th scope="col" className={`${HEADER_CELL} text-center`}>Laps</th>
              {sortHeader('bestLap', 'Best Lap')}
              {sortHeader('s1', 'S1', 'right')}
              {sortHeader('s2', 'S2', 'right')}
              {sortHeader('s3', 'S3', 'right')}
              <th scope="col" className={`${HEADER_CELL} text-right`}>{isRace ? 'Time' : 'Gap'}</th>
              <th scope="col" className={HEADER_CELL}>Safety</th>
            </tr>
          </thead>
          <tbody className={TABLE_BODY}>
            {displayDrivers.map((d) => (
              <SessionRaceStandingsRow
                key={d.driverOrdinal ?? d.name}
                driver={d}
                session={session}
                selectedDriverOrdinal={selectedDriverOrdinal}
                setSelectedDriverOrdinal={setSelectedDriverOrdinal}
                isMultiClass={isMultiClass}
                sessionBestSectors={sessionBestSectors}
                leaderFinishTime={leaderFinishTime}
                finishFromXml={finishFromXml}
                leaderLaps={leaderLaps}
                isRace={isRace}
                fastestInClass={fastestByClass.get(isMultiClass ? d.carClass : '') ?? null}
              />
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
};
