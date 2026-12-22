import React from 'react';
import { Trash2 } from 'lucide-react';
import { AppStatus } from '../../../shared/types/index.js';
import { SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { InlineConfirm } from './controls/InlineConfirm.js';
import { useInlineConfirm } from './controls/useInlineConfirm.js';
import { ReplayCacheState } from './replays/useReplayCache.js';
import { FeedbackMessage, SettingsFeedback, SettingsPanel } from './SettingsPanel.js';
import type { DataPluginStatus } from '../../../shared/types/dataPlugin.js';
import { getMissingPaths } from './settingsSections.js';
import { formatBytes, formatNumber, pluralize } from '../../utils/format/countFormat.js';
import { formatDateTime } from '../../utils/format/dateFormat.js';
import { READOUT_LABEL } from '../common/labelStyles.js';

interface ReadoutProps {
  label: string;
  value: string;
  hint?: string;
  /** Signal colour for the value; white when everything is fine. */
  tone?: 'warn';
  /** Set the value in sans: words ("All found") rather than figures. */
  text?: boolean;
}

const Readout: React.FC<ReadoutProps> = ({ label, value, hint, tone, text }) => (
  <div className="min-w-0">
    <span className={`${READOUT_LABEL} block`}>{label}</span>
    <span className={`text-sm font-bold ${text ? '' : 'font-mono'} mt-0.5 block break-words ${tone === 'warn' ? 'text-lmu-warn' : 'text-lmu-text'}`}>{value}</span>
    {hint && <span className="text-[11px] text-lmu-muted mt-0.5 block break-words">{hint}</span>}
  </div>
);

const PACKAGE_TEXT: Record<DataPluginStatus['state'], string> = { ready: 'Installed', absent: 'Not installed', invalid: 'Could not be loaded' };

export interface OverviewCardProps {
  status: AppStatus | null;
  replay: ReplayCacheState;
  isClearingSessions: boolean;
  /** A file scan is running on the server; clearing waits for it. */
  isScanRunning?: boolean;
  onClearSessions: () => void;
  sessionsMessage: SettingsFeedback | null;
}

/**
 * The page's one status card: what the app has found and stored, and the way to clear the session cache.
 * Benchmark figures live in their own card, so each number appears once on the page.
 */
export const OverviewCard: React.FC<OverviewCardProps> = ({ status, replay, isClearingSessions, isScanRunning = false, onClearSessions, sessionsMessage }) => {
  const { isOpen: isConfirmOpen, triggerRef, open: openConfirm, cancel: cancelConfirm, confirm } = useInlineConfirm('overview-heading');
  const missing = getMissingPaths(status);
  const cache = status?.sqliteCache;
  const sessionsKnown = cache?.sessionsCount ?? status?.sessionsCount;
  const sessionsCount = sessionsKnown ?? 0;
  const sessionsLabel = pluralize(sessionsCount, 'parsed session');
  const counts = replay.counts;
  const packageState = status?.dataPlugin?.state;
  const telemetryFiles = cache?.telemetryFilesCount;
  const liveTelemetryFiles = cache?.liveTelemetryFilesCount;

  return (
    <SettingsPanel sectionId="overview">
      <div role="group" aria-label="Settings status" className="grid grid-cols-4 gap-x-6 gap-y-4">
        <Readout
          text
          label="Folders"
          value={!status ? '—' : missing.length === 0 ? (status.telemetryExist === false ? 'Required found' : 'All found') : `${missing.length} missing`}
          tone={missing.length > 0 ? 'warn' : undefined}
          hint={status?.telemetryExist === false ? 'No telemetry folder (optional)' : undefined}
        />
        <Readout
          label="Sessions"
          value={status ? formatNumber(sessionsKnown) : '—'}
          hint={status && sessionsCount === 0 ? 'No sessions parsed yet' : undefined}
        />
        <Readout
          label="Replays"
          value={counts ? formatNumber(counts.total) : '—'}
          hint={counts ? (counts.total === 0 ? 'No replays cached yet' : `${formatNumber(counts.archived)} archived`) : undefined}
        />
        <Readout
          label="Telemetry files"
          value={formatNumber(telemetryFiles)}
          hint={telemetryFiles === 0 ? 'No telemetry cached yet' : undefined}
        />
        <Readout label="Total app database" value={cache ? formatBytes(cache.dbSizeBytes) : '—'} hint="Sessions, replays and telemetry" />
        <Readout
          label="Last synced"
          value={!status ? '—' : formatDateTime(cache?.lastSyncedAt, 'Never')}
        />
        <Readout
          label="Live telemetry files"
          value={formatNumber(liveTelemetryFiles)}
          hint={liveTelemetryFiles === 0 ? 'No live recordings yet' : 'Supplemental DuckDB recordings'}
        />
        <Readout
          text
          label="Track data package"
          value={packageState ? PACKAGE_TEXT[packageState] : '—'}
          tone={packageState === 'invalid' ? 'warn' : undefined}
          hint={packageState === 'ready' ? undefined : 'Optional and not offered for download. It adds the 3D view, road edges and corner times'}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-lmu-border pt-4">
        <p className="text-xs text-lmu-muted leading-relaxed max-w-xl">
          {sessionsCount === 0 && status
            ? 'No sessions are parsed yet, so there is nothing to clear. Set the folders in Folder Paths & Driver and save.'
            : 'Parsed sessions are cached in SQLite; a sync reads only new or changed logs. Clearing re-reads them from your XML logs and keeps replays and telemetry.'}
        </p>

        {isConfirmOpen ? (
          <InlineConfirm
            label="Confirm clearing the session cache"
            message={`Clear ${sessionsLabel}?`}
            confirmIcon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
            onConfirm={() => confirm(onClearSessions)}
            onCancel={cancelConfirm}
          />
        ) : (
          <button
            ref={triggerRef}
            type="button"
            onClick={openConfirm}
            disabled={isClearingSessions || isScanRunning || sessionsCount === 0}
            title={isScanRunning ? 'Wait for the running scan to finish' : undefined}
            className={`${SECONDARY_BUTTON} shrink-0`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            {isClearingSessions ? 'Clearing…' : 'Clear parsed sessions'}
          </button>
        )}
      </div>

      <FeedbackMessage feedback={sessionsMessage} />
    </SettingsPanel>
  );
};
