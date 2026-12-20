import React, { useEffect, useRef, useState } from 'react';
import { useRequest } from '../../../api/useRequest.js';
import { ChevronDown, ChevronUp, ExternalLink, History, RefreshCw } from 'lucide-react';
import {
  ReferenceBenchmarkDiff,
  BenchmarkDiffSummary,
  AppStatus,
} from '../../../../shared/types/index.js';
import { ChangeCounts, ReferenceChangesList, diffHasChanges } from './ReferenceChangesList.js';
import { fetchBenchmarkDiffHistory, fetchBenchmarkDiffById } from '../../../api/referenceApi.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { FOCUS_RING, SECONDARY_BUTTON, TEXT_LINK } from '../../common/buttonStyles.js';
import { FeedbackMessage, SettingsFeedback, SettingsPanel } from '../SettingsPanel.js';
import { Select } from '../../common/dropdown/Select.js';
import { LoadError } from '../../common/LoadError.js';
import { formatNumber, plural, pluralize } from '../../../utils/format/countFormat.js';
import { formatDateTime } from '../../../utils/format/dateFormat.js';

const NO_HISTORY: BenchmarkDiffSummary[] = [];

const SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTN03UvJDm99byA6vQPZHKOCYVvfxLu1zkJAzdaKyROykzEKY2-Xl1rl1q5znZEf36m88dxMKsY2eaO/pubhtml';

/** Where each pace category ends, as a share of the target time (shared/domain/paceCategory.ts). */
const PACE_LEGEND: ReadonlyArray<[string, string]> = [
  ['Alien', '≤ 100.5%'],
  ['Competitive', '≤ 101.5%'],
  ['Good', '≤ 103.5%'],
  ['Midpack', '≤ 105.5%'],
  ['Tail-ender', '≤ 107%'],
  ['Offline', 'slower'],
];

/** "1 Oct 2026, 09:00 — 3 changed, 5 pace shifts": what an update did, in words. */
export function describeBenchmarkUpdate(h: BenchmarkDiffSummary): string {
  const date = formatDateTime(h.timestamp, 'Unknown date');
  if (!h.hasChanges) return `${date} — no changes`;
  const parts: string[] = [];
  if (h.addedCount > 0) parts.push(`${h.addedCount} added`);
  if (h.updatedCount > 0) parts.push(`${h.updatedCount} changed`);
  if (h.removedCount > 0) parts.push(`${h.removedCount} removed`);
  if (h.totalCategoryShifts > 0) parts.push(pluralize(h.totalCategoryShifts, 'pace shift'));
  const yours = h.totalAffectedSessions > 0 ? ` · ${formatNumber(h.totalAffectedSessions)} of your ${plural(h.totalAffectedSessions, 'session')}` : '';
  return `${date} — ${parts.join(', ')}${yours}`;
}

export interface ReferenceLaptimesCardProps {
  status: AppStatus | null;
  isUpdatingLaptimes: boolean;
  onUpdateReferenceLaptimes: () => void;
  laptimesMessage: SettingsFeedback | null;
  updateDiff: ReferenceBenchmarkDiff | null;
}

export const ReferenceLaptimesCard: React.FC<ReferenceLaptimesCardProps> = ({
  status,
  isUpdatingLaptimes,
  onUpdateReferenceLaptimes,
  laptimesMessage,
  updateDiff,
}) => {
  const [selectedDiffId, setSelectedDiffId] = useState<number | 'latest'>('latest');
  // A new update adds a line to the history: read it again.
  const historyRequest = useRequest('history', async (_, signal) => {
    const items = await fetchBenchmarkDiffHistory({ signal });
    return Array.isArray(items) ? items : [];
  }, { refresh: `${updateDiff?.id ?? ''}|${updateDiff?.timestamp ?? ''}` });
  const history = historyRequest.data ?? NO_HISTORY;
  const picked = useRequest(selectedDiffId === 'latest' ? null : selectedDiffId,
    (id, signal) => fetchBenchmarkDiffById(id, { signal }));
  // "Latest update" follows the newest diff; an older update shows the one picked.
  const displayedDiff = selectedDiffId === 'latest' ? updateDiff : picked.data;
  const [isOpen, setIsOpen] = useState(false);

  const entriesCount = status?.referenceLaptimes?.entriesCount;
  const lastUpdated = status?.referenceLaptimes?.lastUpdated;
  const latest: { addedCount: number; updatedCount: number; removedCount: number; hasChanges: boolean } | null = updateDiff
    ? { addedCount: updateDiff.added.length, updatedCount: updateDiff.updated.length, removedCount: updateDiff.removed.length, hasChanges: diffHasChanges(updateDiff) }
    : history[0] ?? null;

  // An update the reader just asked for shows what it changed.
  const wasUpdating = useRef(isUpdatingLaptimes);
  useEffect(() => {
    if (wasUpdating.current && !isUpdatingLaptimes && updateDiff && diffHasChanges(updateDiff)) setIsOpen(true);
    wasUpdating.current = isUpdatingLaptimes;
  }, [isUpdatingLaptimes, updateDiff]);

  const handleSelectDiffVersion = (val: string) => {
    const id = val === 'latest' ? 'latest' : parseInt(val, 10);
    if (id !== 'latest' && isNaN(id)) return;
    setSelectedDiffId(id);
  };

  const hasHistory = history.length > 0 || !!displayedDiff;

  return (
    <SettingsPanel sectionId="reference-benchmarks">
      <div className="space-y-2 text-xs text-lmu-muted leading-relaxed">
        <p>
          Benchmarks are community target lap times for each layout and car class. Each of your laps is put in a pace category by how close it is to the target.
        </p>
        <p>
          {PACE_LEGEND.map(([name, limit], i) => (
            <React.Fragment key={name}>
              {i > 0 && ' · '}
              <strong className="text-lmu-text-soft">{name}</strong> <span className="font-mono">{limit}</span>
            </React.Fragment>
          ))}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-lmu-border py-4">
        <div className="space-y-1.5 min-w-0">
          {lastUpdated ? (
            <p className="text-xs text-lmu-text">
              <span className="font-mono font-semibold">{formatNumber(entriesCount ?? 0)}</span> {plural(entriesCount ?? 0, 'target')} · updated{' '}
              <span className="font-mono font-semibold">{formatDateTime(lastUpdated)}</span>
              {latest && (
                <>
                  {' · '}
                  {latest.hasChanges
                    ? <ChangeCounts addedCount={latest.addedCount} updatedCount={latest.updatedCount} removedCount={latest.removedCount} />
                    : <span className="text-lmu-muted">no changes</span>}
                </>
              )}
            </p>
          ) : (
            <p className="text-xs text-lmu-muted">{status ? 'No targets saved yet. Update to fetch them.' : 'Loading…'}</p>
          )}
          <p className="text-xs text-lmu-muted">
            From the public Google Sheet.{' '}
            <a href={SHEET_URL} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 text-lmu-text-soft hover:underline ${FOCUS_RING}`}>
              View sheet <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </p>
        </div>

        <div className="space-y-1 sm:text-right">
          <button type="button" onClick={onUpdateReferenceLaptimes} disabled={isUpdatingLaptimes} className={`${SECONDARY_BUTTON} shrink-0`}>
            <RefreshCw className={`w-4 h-4 ${isUpdatingLaptimes ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            {isUpdatingLaptimes ? 'Fetching the sheet…' : 'Update from the sheet'}
          </button>
          <p className="text-[11px] text-lmu-muted">Downloads the sheet and shows what changed.</p>
        </div>
      </div>

      <FeedbackMessage feedback={laptimesMessage} />

      {historyRequest.error !== null && (
        <LoadError message={apiErrorMessage(historyRequest.error, 'Unable to load the update history.')} onRetry={historyRequest.reload} />
      )}

      {hasHistory && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setIsOpen((open) => !open)}
            aria-expanded={isOpen}
            className={`inline-flex items-center gap-2 text-xs font-semibold text-lmu-text-soft hover:text-lmu-text cursor-pointer ${FOCUS_RING}`}
          >
            <History className="w-4 h-4 text-lmu-muted" aria-hidden="true" />
            Update history
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
          </button>

          {isOpen && (
            <div className="space-y-4 border-l border-lmu-border pl-4">
              {history.length > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="benchmark-history-select" className="text-xs text-lmu-muted">Show update</label>
                  <Select
                    id="benchmark-history-select"
                    value={String(selectedDiffId)}
                    onChange={handleSelectDiffVersion}
                    options={[
                      { value: 'latest', label: 'Latest update' },
                      ...history.map((h) => ({ value: String(h.id), label: describeBenchmarkUpdate(h) })),
                    ]}
                    className="max-w-[420px]"
                  />
                  {selectedDiffId !== 'latest' && (
                    <button
                      type="button"
                      onClick={() => handleSelectDiffVersion('latest')}
                      className={`${TEXT_LINK} text-xs font-semibold`}
                    >
                      Back to latest update
                    </button>
                  )}
                </div>
              )}

              {picked.error !== null ? (
                <p role="alert" className="text-xs font-semibold text-lmu-loss">{apiErrorMessage(picked.error, 'Unable to load that update.')}</p>
              ) : picked.loading ? (
                <p role="status" className="text-xs text-lmu-muted">Loading that update…</p>
              ) : (
                displayedDiff && <ReferenceChangesList updateDiff={displayedDiff} />
              )}
            </div>
          )}
        </div>
      )}
    </SettingsPanel>
  );
};
