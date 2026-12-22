import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useTrackDataGap } from '../../../api/trackDataPackage.js';
import type { RaceReplayOverview, ReplayMetadata, SessionReplay } from '../../../../shared/types/index.js';
import { fetchRacePoseWindow, fetchRaceDistances, fetchSessionReplay, lastSessionReplay, raceOverview } from '../../../api/replayApi.js';
import { loadedRace3DView, loadRace3DView } from './raceModeContext.js';
import { racePitSlots } from '../../../../shared/domain/raceReplay/poseWindow.js';
import { isNonRaceSession } from '../../../../shared/domain/raceTraffic.js';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { useRequest } from '../../../api/useRequest.js';
import { ReplayViewportLoading } from '../ReplayViewportLoading.js';
import { createRaceClock } from './raceClock.js';
import { createRacePoseCache, findRaceStartSec } from './racePoseCache.js';
import { indexRaceStandings } from './raceStandings.js';
import { RaceMapScene } from './RaceMapScene.js';
import { RaceStandingsTower } from './RaceStandingsTower.js';
import { RaceCornerReviewPanel } from '../corners/RaceCornerReviewPanel.js';
import { RacePlaybackBar } from './RacePlaybackBar.js';
import { RaceCarHud } from './RaceCarHud.js';
import { useRaceReplayKeys, useRaceUrlSync } from './useRaceReplayControls.js';
import { RaceReplayHeader } from './RaceReplayHeader.js';
import { RaceRadioCaption } from './radio/RaceRadioCaption.js';
import { initialRaceTime } from './raceLaps.js';
import { Replay3DProgress } from '../view3d/scene/Replay3DLoading.js';
import { describeLoad, NO_LOAD_PROGRESS, type SceneLoadProgress } from '../view3d/scene/loadProgress.js';
import { LoadError } from '../../common/LoadError.js';

const Race3DView = lazy(loadRace3DView);

export interface RaceReplayViewProps {
  sessionId: string;
  /** Replay clock to open at; else the start of `initialLapNumber` of `initialSlot`, else the session start. */
  initialTimeSec?: number | null;
  initialSlot?: number | null;
  initialLapNumber?: number | null;
  /** Seconds into `initialLapNumber` to open at (the lap view's cursor). */
  initialLapSec?: number | null;
  onClose: () => void;
  /** Opens a session driver's lap in the lap view, `lapSec` seconds into it. */
  onOpenLap: (driverOrdinal: number, lapOrdinal: number, lapSec: number) => void;
  /** The 2D map or the 3D view, shared with the lap view. */
  view: '2d' | '3d';
  onViewChange: (view: '2d' | '3d') => void;
  /** The clock and followed car to keep in the URL (written while paused). */
  onStateChange: (timeSec: number, slot: number | null) => void;
}

/** The race mode of the replay inspector: every car of the session on one clock. */
export const RaceReplayView: React.FC<RaceReplayViewProps> = (props) => {
  const { sessionId, onClose, view } = props;
  // Reuse the session overview when coming from the lap view.
  // Asked even when the overview is reused: a replay that arrives later shows from here, as one the session changed to
  // (the request is shared, so a fetched one costs nothing more).
  const { data: fetched, error: loadError, reload } = useRequest(sessionId, (id, signal) => fetchSessionReplay(id, signal));
  const replay = fetched ?? lastSessionReplay(sessionId) ?? undefined;
  const shown: { replay?: SessionReplay; error?: string } | null = loadError
    ? { error: apiErrorMessage(loadError, 'The race replay could not load') } : replay ? { replay } : null;
  const [opened, setOpened] = useState<{ sessionId: string; views: RaceReplayViewProps['view'][] } | null>(null);
  const [loading3d, setLoading3d] = useState<{ sessionId: string; progress: SceneLoadProgress } | null>(null);
  const markOpened = useCallback(() => setOpened(current => {
    if (current?.sessionId !== sessionId) return { sessionId, views: [view] };
    return current.views.includes(view) ? current : { sessionId, views: [...current.views, view] };
  }), [sessionId, view]);
  const reportProgress = useCallback((progress: SceneLoadProgress) => setLoading3d({ sessionId, progress }), [sessionId]);
  const openedHere = opened?.sessionId === sessionId;
  // Open 2D first, then load the 3D code during idle time so the switch does not have to wait for the module.
  useEffect(() => {
    if (loadedRace3DView) return;
    const load = () => { loadRace3DView().catch(() => {}); /* The lazy view reports a failure when opened. */ };
    if (view === '3d') { load(); return; }
    if (!openedHere) return;
    if (typeof window.requestIdleCallback === 'function') {
      const task = window.requestIdleCallback(load, { timeout: 1500 });
      return () => window.cancelIdleCallback(task);
    }
    const timer = window.setTimeout(load, 1000);
    return () => window.clearTimeout(timer);
  }, [openedHere, view]);
  const starting = !shown?.replay || !openedHere;
  const opening = starting || !opened?.views.includes(view);
  const sceneProgress = loading3d?.sessionId === sessionId ? loading3d.progress : NO_LOAD_PROGRESS;
  const subtitle = !shown?.replay ? 'Preparing the session overview…'
    : view === '3d' ? describeLoad(sceneProgress).label : 'Preparing the circuit and car positions…';
  return (
    <div className="relative flex h-screen min-w-[1480px] flex-col bg-lmu-bg text-lmu-text">
      {shown?.replay && (
        <div className={`flex min-h-0 flex-1 flex-col ${starting ? 'invisible' : ''}`} inert={starting} aria-hidden={starting || undefined}>
          <RaceReplayBody key={shown.replay.filename} {...props} overview={raceOverview(shown.replay)} metadata={shown.replay}
            starting={starting} onInitialViewSettled={opening ? markOpened : undefined}
            onInitial3DProgress={opening && view === '3d' ? reportProgress : undefined} />
        </div>
      )}
      {opening && (
        <div className={`pointer-events-none absolute inset-0 z-30 ${starting ? 'bg-lmu-bg' : ''}`}>
          {starting && <div className="pointer-events-auto"><RaceReplayHeader onClose={onClose} metadata={null} /></div>}
          {shown?.error ? (
            <div className="absolute inset-0 grid place-items-center">
              <LoadError message={shown.error} onRetry={reload} className="pointer-events-auto max-w-md" />
            </div>
          ) : (
            <ReplayViewportLoading title={view === '3d' ? 'Loading 3D replay' : 'Loading Session Replay'}
              subtitle={subtitle} dataTestId="race-replay-loading">
              {view === '3d' && <Replay3DProgress progress={sceneProgress} trackClassName="bg-lmu-card" />}
            </ReplayViewportLoading>
          )}
        </div>
      )}
    </div>
  );
};

interface RaceReplayBodyProps extends RaceReplayViewProps {
  overview: RaceReplayOverview;
  metadata: ReplayMetadata;
  starting: boolean;
  onInitialViewSettled?: () => void;
  onInitial3DProgress?: (progress: SceneLoadProgress) => void;
}

const RaceReplayBody: React.FC<RaceReplayBodyProps> = ({
  sessionId, overview, metadata, initialTimeSec, initialSlot, initialLapNumber, initialLapSec, onClose, onOpenLap, onStateChange, view, onViewChange,
  starting, onInitialViewSettled, onInitial3DProgress,
}) => {
  const [followSlot, setFollowSlot] = useState<number | null>(
    initialSlot ?? overview.cars.find(car => car.isPlayer)?.slot ?? null);
  const [expandedReviewOpen, setExpandedReviewOpen] = useState(false);
  // Made once (the body is keyed by replay): the URL's time only seeds the clock.
  const [hoverSlot, setHoverSlot] = useState<number | null>(null);
  const [clock] = useState(() => createRaceClock(overview.startSec, overview.endSec,
    initialRaceTime(overview, initialTimeSec, initialSlot, initialLapNumber, initialLapSec)));
  useEffect(() => () => clock.dispose(), [clock]);
  const [, setPoseVersion] = useState(0);
  const [poses] = useState(() => createRacePoseCache(overview.windowSec,
    (index, signal) => fetchRacePoseWindow(sessionId, index, { signal }), () => setPoseVersion(n => n + 1)));
  useEffect(() => () => poses.dispose(), [poses]);
  // Live gaps between line crossings; without it (no centreline, still building) the gaps stay those of the last crossing.
  const progress = useRequest(isNonRaceSession(overview.sessionType) ? null : sessionId,
    (id, signal) => fetchRaceDistances(id, { signal })).data;
  // A race's cars wait on the grid before the formation lap: the playback bar skips to where the followed car starts.
  const [raceStart, setRaceStart] = useState<{ slot: number | null; sec: number | null } | null>(null);
  useEffect(() => {
    if (isNonRaceSession(overview.sessionType)) return;
    const controller = new AbortController();
    findRaceStartSec(overview.windowSec, overview.startSec, followSlot, poses.read, controller.signal).then(sec => setRaceStart({ slot: followSlot, sec }), () => {});
    return () => controller.abort();
  }, [poses, overview, followSlot]);
  const raceStartSec = raceStart?.slot === followSlot ? raceStart.sec : null;
  const index = useMemo(() => indexRaceStandings(overview, progress), [overview, progress]);
  const carsBySlot = useMemo(() => new Map(overview.cars.map(car => [car.slot, car])), [overview]);
  useRaceReplayKeys(clock, !starting);
  // Each double click in the standings puts the map on the followed car.
  const [trackRequest, setTrackRequest] = useState(0);
  useRaceUrlSync(clock, followSlot, onStateChange);
  // Pick the component on first use, when a background import may already be ready. Keep its mounted scene on later switches.
  const no3d = useTrackDataGap('The 3D views') !== null;
  const is3d = view === '3d';
  const [Race3D, setRace3D] = useState<React.ComponentType<React.ComponentProps<typeof Race3DView>> | null>(null);
  if (is3d && !Race3D) setRace3D(() => loadedRace3DView?.default ?? Race3DView);
  const view3d = Race3D && (
    <div className="contents" hidden={!is3d}>
      <Suspense fallback={null}>
        <Race3D className="min-w-0 flex-1" sessionId={sessionId} overview={overview} index={index} clock={clock} poses={poses} followSlot={followSlot} progress={progress}
          active={is3d} onToggleView={() => onViewChange('2d')} onInitialSettled={is3d ? onInitialViewSettled : undefined}
          onInitialProgress={is3d ? onInitial3DProgress : undefined}
          expandedReviewOpen={expandedReviewOpen} onExpandCornerReview={() => setExpandedReviewOpen(true)} />
      </Suspense>
    </div>
  );

  return (
    <>
      <RaceReplayHeader onClose={onClose} metadata={metadata} overview={overview} clock={clock} followSlot={followSlot}
        onFollow={setFollowSlot} onOpenLap={onOpenLap} active={!starting} />
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1">
          {view3d}
          {view === '2d' && (
            <RaceMapScene className="min-w-0 flex-1" sessionId={sessionId} overview={overview} index={index} clock={clock} poses={poses}
              followSlot={followSlot} hoverSlot={hoverSlot} trackRequest={trackRequest} onFollow={setFollowSlot} onHover={setHoverSlot}
              onToggleView={no3d ? undefined : () => onViewChange('3d')} onInitialSettled={onInitialViewSettled}
              expandedReviewOpen={expandedReviewOpen} onExpandCornerReview={() => setExpandedReviewOpen(true)} />
          )}
          <RaceRadioCaption sessionId={sessionId} clock={clock} />
        </div>
        {expandedReviewOpen ? (
          <RaceCornerReviewPanel
            className="w-[320px] xl:w-[490px] shrink-0"
            sessionId={sessionId}
            overview={overview}
            clock={clock}
            followSlot={followSlot}
            onCollapse={() => setExpandedReviewOpen(false)}
          />
        ) : (
          <RaceStandingsTower className="w-[320px] shrink-0" index={index} clock={clock} followSlot={followSlot}
            onFollow={setFollowSlot} pittedAt={timeSec => racePitSlots(poses.windowAt(timeSec), timeSec)} onTrack={slot => { setFollowSlot(slot); setTrackRequest(n => n + 1); }} onHover={setHoverSlot} />
        )}
      </div>
      <RaceCarHud clock={clock} poses={poses} followSlot={followSlot} car={followSlot === null ? undefined : carsBySlot.get(followSlot)} />
      <RacePlaybackBar clock={clock} events={overview.events} cars={carsBySlot} followSlot={followSlot} laps={overview.laps} raceStartSec={raceStartSec} />
    </>
  );
};
