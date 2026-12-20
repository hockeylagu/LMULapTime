import React, { useMemo, useState } from 'react';
import { CheckCircle2, Flag } from 'lucide-react';
import { ReferenceBenchmarkDiff } from '../../../../shared/types/index.js';
import { ToggleChip } from '../../common/controls/ToggleChip.js';
import { VehicleClassPills } from '../../common/VehicleClassPills.js';
import { SortHeaderCell, nextTableSort, type TableSort } from '../../common/table/SortHeaderCell.js';
import { TABLE, TABLE_BODY, TABLE_HEAD } from '../../common/table/tableStyles.js';
import { TEXT_LINK } from '../../common/buttonStyles.js';
import { useStoredSetting } from '../../../utils/storedSetting.js';
import { formatNumber, plural } from '../../../utils/format/countFormat.js';
import { ReferenceChangeRow } from './ReferenceChangeRow.js';
import {
  CHANGE_SORT_FIRST, DEFAULT_CHANGE_SORT, benchmarkChangeRows, benchmarkChangesClass, benchmarkChangesMineOnly, drivenSessions,
  sortChangeRows, type BenchmarkChangeRow, type ChangeSortKey,
} from './benchmarkChangeFilter.js';

export interface ChangeCountsProps {
  addedCount: number;
  updatedCount: number;
  removedCount: number;
}

/** "+3 new, 2 updated, 1 removed": gain, warn and loss, only the parts that are not zero. */
export const ChangeCounts: React.FC<ChangeCountsProps> = ({ addedCount, updatedCount, removedCount }) => {
  const parts: React.ReactNode[] = [];
  if (addedCount > 0) parts.push(<span key="new" className="font-semibold text-lmu-gain">+{addedCount} new</span>);
  if (updatedCount > 0) parts.push(<span key="updated" className="font-semibold text-lmu-warn">{updatedCount} updated</span>);
  if (removedCount > 0) parts.push(<span key="removed" className="font-semibold text-lmu-loss">{removedCount} removed</span>);
  return (
    <>
      {parts.map((part, i) => (
        <React.Fragment key={i}>{i > 0 && ', '}{part}</React.Fragment>
      ))}
    </>
  );
};

/** Whether an update added, changed or removed any target. */
export function diffHasChanges(diff: Pick<ReferenceBenchmarkDiff, 'added' | 'updated' | 'removed'>): boolean {
  return diff.added.length + diff.updated.length + diff.removed.length > 0;
}

export interface ReferenceChangesListProps {
  updateDiff: ReferenceBenchmarkDiff;
}

const showAll = (): void => benchmarkChangesMineOnly.set(false);

const countType = (rows: readonly BenchmarkChangeRow[], type: BenchmarkChangeRow['item']['type']) => rows.filter(r => r.item.type === type).length;

/** What one update changed: each target that is new, faster or slower, or gone, and what that did to your laps. */
export const ReferenceChangesList: React.FC<ReferenceChangesListProps> = ({ updateDiff }) => {
  const mineOnly = useStoredSetting(benchmarkChangesMineOnly);
  const carClass = useStoredSetting(benchmarkChangesClass);
  const [sort, setSort] = useState<TableSort<ChangeSortKey>>(DEFAULT_CHANGE_SORT);
  const allRows = useMemo(() => benchmarkChangeRows(updateDiff), [updateDiff]);
  const hasChanges = allRows.length > 0;

  const inClass = carClass === 'All' ? allRows : allRows.filter(r => r.item.carClass === carClass);
  const driven = inClass.filter(r => drivenSessions(r.item) > 0);
  const shown = sortChangeRows(mineOnly ? driven : inClass, sort);
  const hiddenCount = inClass.length - shown.length;
  const sessions = shown.reduce((sum, r) => sum + drivenSessions(r.item), 0);
  const shifted = shown.reduce((sum, r) => sum + (r.item.impact?.categoryShiftsCount ?? 0), 0);
  const onSort = (key: ChangeSortKey) => setSort(current => nextTableSort(current, key, CHANGE_SORT_FIRST));

  return (
    <div className="space-y-3" data-testid="benchmark-diff-section">
      {hasChanges ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <ToggleChip pressed={mineOnly} onToggle={benchmarkChangesMineOnly.set} icon={<Flag className="w-3.5 h-3.5" aria-hidden="true" />}
                label="Tracks I race" count={driven.length}
                title={mineOnly ? 'Show every changed target' : 'Show only the layouts and classes you have driven'} />
              <VehicleClassPills selectedClass={carClass} onSelectClass={benchmarkChangesClass.set} />
            </div>
            {shown.length > 0 && (
              <p className="text-[11px] text-lmu-muted">
                <ChangeCounts addedCount={countType(shown, 'added')} updatedCount={countType(shown, 'updated')} removedCount={countType(shown, 'removed')} />
                {sessions > 0 && <> · <span className="font-mono">{formatNumber(sessions)}</span> of your {plural(sessions, 'session')}</>}
                {shifted > 0 && <> · <span className="font-mono">{formatNumber(shifted)}</span> {plural(shifted, 'lap')} re-rated</>}
              </p>
            )}
          </div>

          {shown.length > 0 ? (
            <table className={TABLE}>
              <thead className={TABLE_HEAD}>
                <tr>
                  <SortHeaderCell label="Layout" sortKey="layout" sort={sort} onSort={onSort} />
                  <SortHeaderCell label="Class" sortKey="class" sort={sort} onSort={onSort} hint="Fastest class first" />
                  <SortHeaderCell label="Alien target" align="right" sortKey="change" sort={sort} onSort={onSort} hint="The new target and how far it moved" />
                  <SortHeaderCell label="Sessions" align="right" sortKey="sessions" sort={sort} onSort={onSort} hint="Your sessions on this layout and class" />
                  <SortHeaderCell label="Your laps" align="right" hint="Laps that moved to another pace category" />
                </tr>
              </thead>
              <tbody className={TABLE_BODY}>
                {shown.map(row => <ReferenceChangeRow key={`${row.item.type}-${row.item.key}`} row={row} />)}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-lmu-muted">
              {mineOnly && inClass.length > 0
                ? <>None of the {formatNumber(inClass.length)} changed {plural(inClass.length, 'target')} {inClass.length === 1 ? 'is' : 'are'} on a layout you have driven. </>
                : <>No target changed for this class. </>}
              {mineOnly && inClass.length > 0 && <button type="button" onClick={showAll} className={`${TEXT_LINK} font-semibold`}>Show all</button>}
            </p>
          )}

          {mineOnly && hiddenCount > 0 && shown.length > 0 && (
            <p className="text-xs text-lmu-muted">
              {formatNumber(hiddenCount)} more on layouts you haven&apos;t driven.{' '}
              <button type="button" onClick={showAll} className={`${TEXT_LINK} font-semibold`}>Show all</button>
            </p>
          )}
        </>
      ) : (
        <div className="py-1 text-xs text-lmu-muted flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-lmu-gain shrink-0" aria-hidden="true" />
          <span>
            {updateDiff.totalEntries === 1 ? '' : 'All '}<span className="font-mono">{formatNumber(updateDiff.totalEntries)}</span> {plural(updateDiff.totalEntries, 'target')} matched the sheet.
          </span>
        </div>
      )}
    </div>
  );
};
