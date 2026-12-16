import React from 'react';
import { LoaderCircle, X } from 'lucide-react';
import type { ComparableLap, WeatherCondition } from '../../../../../shared/types/index.js';
import { recordedCondition, sessionKindOf, type SessionKind } from '../../../../../shared/domain/compareLapScope.js';
import type { CompareLapControls } from './compareLapControls.js';
import { ReplayCompareLapRow, REPLAY_COMPARE_COLUMNS } from './ReplayCompareLapRow.js';
import { CompareLapPaginationControls, type CompareLapPagination } from './CompareLapPagination.js';
import { Modal, MODAL_PANEL } from '../../../common/modal/Modal.js';
import { SegmentedControl } from '../../../common/controls/SegmentedControl.js';
import { Select } from '../../../common/dropdown/Select.js';
import { LoadError } from '../../../common/LoadError.js';
import { IconButton } from '../../../common/controls/IconButton.js';
import { READOUT_LABEL } from '../../../common/labelStyles.js';

export type CompareLapFilter = 'same-session-lap' | 'player' | 'same-sessions' | 'all';

export interface ReplayCompareLapPickerProps {
  pagination?: CompareLapPagination;
  laps: ComparableLap[];
  selectedSessionId: string | null;
  selectedDriverOrdinal: number | null;
  selectedLapOrdinal: number | null;
  currentLapNumber?: number | null;
  currentDriverName?: string | null;
  currentSessionId?: string | null;
  currentCarType?: string | null;
  currentRaceType?: string | null;
  currentWeatherCondition?: WeatherCondition | null;
  filter: CompareLapFilter;
  controls: CompareLapControls;
  /** Car types of the whole scope, not just this page. */
  carTypes: string[];
  isLoading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onChangeFilter: (filter: CompareLapFilter) => void;
  onChangeControls: (controls: CompareLapControls) => void;
  onClose: () => void;
  onSelectLap: (lap: ComparableLap) => void;
}

const SESSION_KIND_OPTIONS: ReadonlyArray<{ value: SessionKind; label: string }> = [
  { value: 'practice', label: 'Practice' },
  { value: 'quali', label: 'Quali' },
  { value: 'race', label: 'Race' },
];

const FILTER_OPTIONS: Array<{ key: CompareLapFilter; label: string; title: string }> = [
  { key: 'same-session-lap', label: 'Same Session Lap', title: 'Laps from the current session for the player' },
  { key: 'player', label: 'Player', title: 'Player laps across all sessions' },
  { key: 'same-sessions', label: 'Same Sessions', title: 'All drivers from the current session' },
  { key: 'all', label: 'All Drivers', title: 'All drivers across all sessions' },
];

const normalize = (val?: string | null) => (val || '').toLowerCase().trim();
const matchesIdentity = (lap: ComparableLap, identity: string | null | undefined) => Boolean(identity &&
  lap.sessionId === identity);

export const ReplayCompareLapPicker: React.FC<ReplayCompareLapPickerProps> = ({
  laps,
  pagination,
  selectedSessionId,
  selectedDriverOrdinal,
  selectedLapOrdinal,
  currentLapNumber,
  currentDriverName,
  currentSessionId,
  currentCarType,
  currentRaceType,
  currentWeatherCondition,
  filter,
  controls,
  carTypes,
  isLoading,
  error,
  onRetry,
  onChangeFilter,
  onChangeControls,
  onClose,
  onSelectLap,
}) => {
  const effectiveSessionId = currentSessionId || selectedSessionId || null;
  const isCurrent = (lap: ComparableLap) => matchesIdentity(lap, effectiveSessionId) &&
    (currentLapNumber == null || lap.lapNumber === currentLapNumber) &&
    (!currentDriverName || normalize(lap.driverName) === normalize(currentDriverName));
  // Badges only: the filters themselves are applied by the server.
  const exactCurrentLap = laps.find(isCurrent);
  const currentLap = exactCurrentLap ?? laps.find(lap => matchesIdentity(lap, effectiveSessionId));
  const currentCondition = currentWeatherCondition ?? (exactCurrentLap ? recordedCondition(exactCurrentLap.weatherCondition, exactCurrentLap.hasRain) : null);
  const currentCar = currentCarType || currentLap?.carType || null;
  const currentRace: SessionKind | null = currentRaceType
    ? (sessionKindOf(currentRaceType) ?? (currentRaceType as SessionKind))
    : sessionKindOf(currentLap?.sessionType);
  const carOptions = controls.carType === 'all' || carTypes.includes(controls.carType) ? carTypes : [...carTypes, controls.carType];
  const change = (patch: Partial<CompareLapControls>) => onChangeControls({ ...controls, ...patch });

  return (
    <Modal open onClose={onClose} label="Choose comparison lap" align="top"
      className={`flex h-full min-h-0 max-w-[1200px] flex-col overflow-hidden ${MODAL_PANEL}`}>
        <div className="shrink-0 px-4 py-3 border-b border-lmu-border/60 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-lmu-text">Available laps with replay telemetry</p>
              <p className="text-xs text-lmu-muted">Choose a baseline from this session, player history, or all drivers.</p>
            </div>
            <IconButton icon={X} label="Close comparison lap picker" title="Close" onClick={onClose} size="lg" />
          </div>

          <div className="flex items-center justify-between gap-3 overflow-x-auto">
            <div className="flex items-center gap-2 shrink-0">
              <SegmentedControl label="Laps from" value={filter} onChange={onChangeFilter}
                options={FILTER_OPTIONS.map(({ key, label, title }) => ({ value: key, label, title }))} />

              {/* Car Filter with Current Car Badge in Dropdown */}
              <Select
                aria-label="Filter by car"
                title="Filter by car"
                value={controls.carType}
                onChange={carType => change({ carType })}
                options={[
                  { value: 'all', label: 'All Cars' },
                  ...carOptions.map(car => ({ value: car, label: car === currentCar ? `${car} (Current)` : car })),
                ]}
                className="max-w-[220px]"
              />

              {/* Race Type Filter with Current Race Type Badge in Dropdown */}
              <Select<SessionKind | 'all'>
                aria-label="Filter by race type"
                title="Filter by race type"
                value={controls.sessionKind}
                onChange={sessionKind => change({ sessionKind })}
                options={[
                  { value: 'all', label: 'All Types' },
                  ...SESSION_KIND_OPTIONS.map(option => ({ value: option.value, label: currentRace === option.value ? `${option.label} (Current)` : option.label })),
                ]}
              />
              <Select<CompareLapControls['condition']>
                aria-label="Filter by condition"
                value={controls.condition}
                onChange={condition => change({ condition })}
                options={[
                  { value: 'same', label: `Same condition${currentCondition ? ` (${currentCondition})` : ''}` },
                  { value: 'all', label: 'All conditions' },
                  { value: 'Dry', label: 'Dry' },
                  { value: 'Wet', label: 'Wet' },
                  { value: 'Dynamic Weather', label: 'Dynamic weather' },
                ]}
              />
            </div>

            {/* Sort Order */}
            <Select<CompareLapControls['sort']>
              aria-label="Order comparison laps"
              value={controls.sort}
              onChange={sort => change({ sort })}
              options={[
                { value: 'lap', label: 'Best Lap' },
                { value: 'recent', label: 'Most recent' },
                { value: 'driver', label: 'Driver' },
              ]}
              className="shrink-0"
              align="end"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto custom-scrollbar px-4">
          {isLoading ? (
            <div role="status" className="flex items-center justify-center gap-2 py-8 text-xs text-lmu-muted">
              <LoaderCircle aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" /> Loading available laps…
            </div>
          ) : error ? (
            <LoadError message={error} onRetry={onRetry} className="m-4" />
          ) : laps.length === 0 ? (
            <p className="py-8 text-center text-xs text-lmu-muted">
              {filter === 'same-session-lap' && 'None of your other laps in this session match these filters.'}
              {filter === 'same-sessions' && 'No other laps in this session match these filters.'}
              {filter === 'player' && 'None of your laps with telemetry match these filters.'}
              {filter === 'all' && 'No laps with telemetry match these filters.'}
              <span className="block mt-1">{controls.condition === 'all' ? 'Try changing your filters.' : 'Try All conditions or change your filters.'}</span>
            </p>
          ) : (
            <div className="min-w-[1040px]">
              <div aria-hidden="true" className={`${REPLAY_COMPARE_COLUMNS} sticky top-0 z-10 border-b border-lmu-border bg-lmu-strip px-3 py-2 ${READOUT_LABEL}`}>
                <span>Session</span>
                <span>Date</span>
                <span>Driver</span>
                <span>Car</span>
                <span className="text-right">Lap</span>
                <span className="text-right">Lap time</span>
                <span>Status</span>
              </div>
              <ul aria-label="Available comparison laps" className="divide-y divide-lmu-border/50">
                {laps.map(lap => {
                  const isSelected = matchesIdentity(lap, selectedSessionId) &&
                    selectedDriverOrdinal != null && selectedLapOrdinal != null &&
                    lap.driverOrdinal === selectedDriverOrdinal && lap.lapOrdinal === selectedLapOrdinal;
                  return (
                    <li key={lap.id}>
                      <ReplayCompareLapRow
                        lap={lap}
                        isSelected={isSelected}
                        isCurrentLap={isCurrent(lap)}
                        showPlayerBadge={filter === 'same-sessions' || filter === 'all'}
                        onSelect={selected => {
                          onSelectLap(selected);
                          onClose();
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        {pagination && <CompareLapPaginationControls pagination={pagination} loading={isLoading} />}
    </Modal>
  );
};
