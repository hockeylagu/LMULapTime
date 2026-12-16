import { useEffect, useMemo, useRef, useState } from 'react';
import type { RaceReplayCar, RaceReplayOverview, RaceReplayProgress } from '../../../../shared/types/index.js';
import { type CameraMode } from '../view3d/camera/cameraModes.js';
import { cameraActions, NARROW_SCENE_BESIDE_CONTROLS, Scene3DFrame } from '../view3d/scene/Scene3DFrame.js';
import type { SceneLoadProgress } from '../view3d/scene/loadProgress.js';
import { useRaceScene } from '../view3d/race/useRaceScene.js';
import { useRaceCockpitLap } from '../view3d/race/useRaceCockpitLap.js';
import { RaceCarHover } from '../view3d/race/RaceCarHover.js';
import { RaceLapTiming } from './RaceLapTiming.js';
import { RaceMinimap } from './RaceMinimap.js';
import { ReplayShortcutHelp } from '../ReplayShortcutHelp.js';
import { useRaceMapKeys } from './useRaceReplayControls.js';
import { raceLapCount } from './raceLaps.js';
import { CornerCardButton, CORNER_CARD_UNDER_FULLSCREEN_MINIMAP } from '../cornerCard/CornerInsightCard.js';
import { RaceCornerCard } from '../cornerCard/RaceCornerCard.js';
import type { RaceClock } from './raceClock.js';
import type { RacePoseCache } from './racePoseCache.js';
import type { RaceStandingsIndex } from './raceStandings.js';

interface Props {
  sessionId: string;
  overview: RaceReplayOverview;
  /** The standings the hovered car's tooltip reads. */
  index: RaceStandingsIndex;
  clock: RaceClock;
  poses: RacePoseCache;
  followSlot: number | null;
  progress: RaceReplayProgress | null;
  onToggleView: () => void;
  className?: string;
  /** False while kept loaded behind the 2D map: the view is hidden and takes the focus again when shown. */
  active?: boolean;
  onInitialSettled?: () => void;
  onInitialProgress?: (progress: SceneLoadProgress) => void;
  expandedReviewOpen?: boolean;
  onExpandCornerReview?: () => void;
}

/** The race replay in 3D: the cameras ride on the followed car (its full model), the other cars draw by distance (grey stand-ins while they load). */
export default function Race3DView({ sessionId, overview, index, clock, poses, followSlot, progress, onToggleView, className = '', active = true,
  onInitialSettled, onInitialProgress, expandedReviewOpen = false, onExpandCornerReview }: Props) {
  const map = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<CameraMode>('chase'), [retry, setRetry] = useState(0);
  // The wheel and dash screens show only from the cockpit: their lap loads only then.
  const cockpitLap = useRaceCockpitLap(active && mode === 'cockpit', sessionId, overview, clock, followSlot);
  const { scene, state } = useRaceScene({ host, sessionId, overview, clock, poses, followSlot, progress, mode, retry, cockpitLap });
  const poseError = state?.ready ? null : poses.errorAt(clock.getState().timeSec);
  const frameState = poseError ? {key: 'first-pose', error: poseError} : state;
  const settled = Boolean(state?.ready || state?.shown || state?.error || poseError);
  const sceneProgress = state?.progress;
  useEffect(() => {
    if (!onInitialSettled) return;
    if (settled) onInitialSettled();
    else if (sceneProgress) onInitialProgress?.(sceneProgress);
  }, [settled, sceneProgress, onInitialSettled, onInitialProgress]);
  const interactive = active && !onInitialSettled;
  const cars = useMemo(() => new Map<number, RaceReplayCar>(overview.cars.map(car => [car.slot, car])), [overview.cars]);
  const totalLaps = useMemo(() => raceLapCount(overview), [overview]);
  // The race map's keys move the camera: a pan hands a camera locked on the car over to free orbit, as in the lap view.
  const cam = cameraActions(scene, mode, setMode, 'chase');
  useRaceMapKeys({
    zoomIn: cam.onZoomIn, zoomOut: cam.onZoomOut, resetPanZoom: cam.onReset,
    centerOnCar: cam.onCenter, setFollowCar: cam.onToggleFollow, overview: cam.onOverview, heldKeys: cam,
  }, onToggleView, interactive);

  return (
    <Scene3DFrame surface={map} host={host} scene={scene} state={frameState} mode={mode} onModeChange={setMode} followMode="chase"
      onRetry={poseError ? poses.retry : () => setRetry(value => value + 1)} onToggleView={onToggleView}
      showLoading={!onInitialSettled} active={interactive} ariaLabel="Race 3D view" hostLabel="3D track. In Orbit, drag to orbit and right-drag to pan. Wheel or plus/minus zooms. WASD moves level, E/Q up/down, Shift faster." className={className}
      controlsBefore={<><CornerCardButton /><ReplayShortcutHelp view="race3d" enabled={interactive} /></>}>
      {/* As the lap view's 3D page: the minimap top left with the corner card under it, the camera controls top right with the
          timing under them, 14 px apart (beside them once they stand in a column). */}
      <RaceMinimap overview={overview} clock={clock} poses={poses} followSlot={followSlot} />
      <RaceCornerCard sessionId={sessionId} clock={clock} followSlot={followSlot} active={active}
        suppressed={expandedReviewOpen} onExpand={onExpandCornerReview} className={CORNER_CARD_UNDER_FULLSCREEN_MINIMAP} />
      <RaceLapTiming clock={clock} car={followSlot === null ? undefined : cars.get(followSlot)} laps={overview.laps}
        totalLaps={totalLaps} className={`absolute right-3 top-16 z-10 ${NARROW_SCENE_BESIDE_CONTROLS}`} />
      <RaceCarHover host={host} scene={scene} clock={clock} index={index} active={interactive} />
    </Scene3DFrame>
  );
}
