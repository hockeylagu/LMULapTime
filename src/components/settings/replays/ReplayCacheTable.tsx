import React from 'react';
import { AlertCircle } from 'lucide-react';
import { ReplayCacheSummary } from '../../../../shared/types/index.js';
import { SortHeaderCell } from '../../common/table/SortHeaderCell.js';
import { STICKY_HEADER_CELL, TABLE, type ColumnAlign } from '../../common/table/tableStyles.js';
import {
  formatDuration,
  isArchived,
  isUnread,
  ReplaySort,
  ReplaySortKey,
  splitReplayName,
  versionOf,
} from './replayModel.js';
import { formatBytes, formatNumber } from '../../../utils/format/countFormat.js';
import { formatDateTime } from '../../../utils/format/dateFormat.js';

interface Column {
  key: ReplaySortKey;
  label: string;
  align: ColumnAlign;
  /** Plain-words meaning of the column, read out by screen readers and shown as the tooltip. */
  hint?: string;
}

const COLUMNS: Column[] = [
  { key: 'name', label: 'Replay', align: 'left' },
  { key: 'source', label: 'Disk', align: 'left', hint: 'Whether LMU still has the replay file, or the cache holds the only copy' },
  { key: 'version', label: 'Version', align: 'center', hint: 'The version of the replay decoder the replay was last decoded with.' },
  { key: 'drivers', label: 'Drivers', align: 'right', hint: 'Cars in the replay' },
  { key: 'duration', label: 'Duration', align: 'right' },
  { key: 'size', label: 'File size', align: 'right', hint: 'Size of the original replay file LMU wrote' },
  { key: 'compressed', label: 'Stored size', align: 'right', hint: 'Space the cache uses for this replay, compressed' },
  { key: 'date', label: 'Date', align: 'right' },
  { key: 'decoded', label: 'Telemetry', align: 'right', hint: 'Cars whose full telemetry is decoded and stored in the cache' },
];

const ReplayName: React.FC<{ filename: string }> = ({ filename }) => {
  const { head, tail } = splitReplayName(filename);
  return (
    <span className="flex min-w-0" title={filename}>
      <span className="truncate whitespace-pre">{head}</span>
      {tail && <span className="shrink-0 whitespace-pre">{tail}</span>}
    </span>
  );
};

/** Why the replay is not (fully) decoded, written out under its name: readable without hovering. */
const ReplayError: React.FC<{ replay: ReplayCacheSummary }> = ({ replay }) => (
  <span data-testid="replay-error" className="mt-0.5 flex items-start gap-1 text-[11px] font-normal text-lmu-loss">
    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
    <span className="min-w-0 break-words">
      {isUnread(replay) ? 'Could not be read' : 'Could not be decoded'}: {replay.error}
    </span>
  </span>
);

export interface ReplayCacheTableProps {
  rows: ReplayCacheSummary[];
  sort: ReplaySort;
  onSort: (key: ReplaySortKey) => void;
}

/**
 * One row per cached replay in a capped-height scroll box with a sticky header. The box has no tab stop of
 * its own: the sort buttons inside it are focusable, so the keyboard can scroll it.
 */
export const ReplayCacheTable: React.FC<ReplayCacheTableProps> = ({ rows, sort, onSort }) => (
  <div role="region" aria-label="Cached replays" className="max-h-[28rem] overflow-auto border-y border-lmu-border">
  <table className={TABLE}>
    <thead>
      <tr>
        {COLUMNS.map((col) => (
          <SortHeaderCell key={col.key} label={col.label} align={col.align} sortKey={col.key} sort={sort} onSort={onSort} hint={col.hint}
            className={`${STICKY_HEADER_CELL} px-3 py-2`} />
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((r) => {
        const version = versionOf(r);
        const archived = isArchived(r);
        return (
          <tr key={r.filename} className="border-b border-lmu-border/60 hover:bg-lmu-card-hover/60">
            <td className="w-full max-w-0 px-3 py-2 text-lmu-text font-medium">
              <ReplayName filename={r.filename} />
              {r.error && <ReplayError replay={r} />}
            </td>
            <td className="px-3 py-2 whitespace-nowrap" data-testid="replay-source">
              {archived
                ? <span className="font-semibold text-lmu-gain" title="LMU deleted this replay; the cache holds the only copy">Archived</span>
                : <span className="text-lmu-muted">On disk</span>}
            </td>
            <td className="px-3 py-2 text-center font-mono whitespace-nowrap">
              <span
                data-testid="replay-version"
                className="text-[11px] text-lmu-muted"
              >
                {version || '—'}
              </span>
            </td>
            <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text">{formatNumber(r.driversCount)}</td>
            <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text">{formatDuration(r.durationSec)}</td>
            <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text-soft">{formatBytes(r.fileSizeBytes)}</td>
            <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text-soft">{formatBytes(r.compressedSizeBytes)}</td>
            <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-muted">{formatDateTime(r.replayDateMs)}</td>
            <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-lmu-text">{formatNumber(r.trajectoriesCached)}</td>
          </tr>
        );
      })}
    </tbody>
  </table>
  </div>
);
