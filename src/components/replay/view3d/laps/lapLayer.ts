import { Group, type Mesh, type OrthographicCamera, type PerspectiveCamera, type Vector3 } from 'three';
import type { ReplayTrajectoryData } from '../../../../../shared/types/replay.js';
import type { LoadedBody } from '../../../../api/vehicles/bodyApi.js';
import { getDistancesInReferenceFrame, getTrajectoryDistances } from '../../../../utils/lapAlignment.js';
import type { MapColorMode } from '../../map/replayMapUtils.js';
import { createGhostClock } from '../../map/ghostSync.js';
import type { CarSets } from '../cars/drawnCar.js';
import type { KeptCar } from '../cars/keptCar.js';
import { BASELINE_LINE, colorRacingLine, makeRacingLine, racingLineColors, refreshRacingLine, syncRacingLine } from './racingLine.js';
import { makeDrivingMarks, type DrivingMark } from './drivingMarks.js';
import type { SurfaceHeight } from '../scenery/sceneryGround.js';
import type { DisplayTransform } from '../autoExposure.js';
import { disposeObjects } from '../scene/disposeObjects.js';
import type { CameraMode } from '../camera/cameraModes.js';
import { createCurtainLayer, type CurtainHover, type CursorAt, type LapCurtains } from './curtainLayer.js';
import { curtainFillIndexCount, curtainLift, type CurtainLift } from './traceCurtain.js';

export interface LapCars {
  primary: LoadedBody;
  baseline: LoadedBody | null;
}

/**
 * The lap view's content: the lap's car (a car of `sets` with its cabin, as the race's followed car) and its ghost, the racing
 * lines and the ghost clock. Lap objects own their geometry; replacing them cannot release the track's GPU
 * buffers.
 */
export function createLapLayerLoader(origin: Vector3, surfaceHeight: SurfaceHeight, sets: CarSets, kept: KeptCar, display: () => DisplayTransform) {
  const buildCars = async (assets: LapCars) => {
    // The race's followed car of this entry, or the last lap's, is the lap's car as it is.
    const [driven, ghost] = await Promise.allSettled([kept.take(assets.primary) ?? sets.driven(assets.primary), assets.baseline ? sets.ghost(assets.baseline) : null]);
    if (driven.status === 'rejected') {
      if (ghost.status === 'fulfilled' && ghost.value) disposeObjects(ghost.value.car);
      throw driven.reason;
    }
    if (ghost.status === 'rejected') { kept.keep(driven.value); throw ghost.reason; }
    return {primary: driven.value.drawn, driven: driven.value, ghost: ghost.value};
  };
  /** The cars `preload` built for the next load of the same `assets`: a load takes them, so no two layers share a car. */
  const preloaded = new WeakMap<LapCars, ReturnType<typeof buildCars>>();
  const load = async (trajectory: ReplayTrajectoryData, baseline: ReplayTrajectoryData | null, assets: LapCars, colorBy: MapColorMode) => {
    const built = preloaded.get(assets) ?? buildCars(assets);
    preloaded.delete(assets);
    const cars = await built, drawnGhost = baseline ? cars.ghost : null;
    const primary = cars.primary.car, ghost = drawnGhost?.car ?? new Group();
    const primaryMotion = cars.primary.motion, ghostMotion = drawnGhost?.motion ?? null;
    primaryMotion.setTrack(trajectory, () => trajectory);
    if (baseline) ghostMotion?.setTrack(baseline, () => baseline);
    let colors = racingLineColors(trajectory, baseline, colorBy);
    const primaryLine = makeRacingLine(trajectory, origin, colors.primary, surfaceHeight, display);
    const baselineLine = baseline ? makeRacingLine(baseline, origin, colors.baseline, surfaceHeight, display, BASELINE_LINE.widthM, BASELINE_LINE.liftM) : null;
    const root = new Group(); root.add(primary, ghost, primaryLine); if (baselineLine) root.add(baselineLine);
    const primaryDistances = getTrajectoryDistances(trajectory.points, trajectory.trackLengthM);
    const baselineDistances = baseline ? getDistancesInReferenceFrame(baseline.points, trajectory.points, trajectory.trackLengthM) : [];
    const markedLaps = {primary: {points: trajectory.points, distances: primaryDistances}, baseline: baseline ? {points: baseline.points, distances: baselineDistances} : null};
    let marks: (ReturnType<typeof makeDrivingMarks> & {list: DrivingMark[]}) | null = null;
    const showMarks = (list: DrivingMark[] | null) => {
      if (marks) { marks.mesh.removeFromParent(); disposeObjects(marks.mesh); marks = null; }
      if (!list?.length) return;
      marks = {...makeDrivingMarks(list, markedLaps, origin, surfaceHeight, display), list};
      root.add(marks.mesh);
    };
    const curtains = createCurtainLayer(root, origin, surfaceHeight, display, trajectory, baseline);
    let opacities: [number, number] = [1, 1];
    /** A trace curtain stands in for its lap's racing line: the ribbons show only without one. */
    const applyLineOpacity = () => {
      const [primaryOpacity, baselineOpacity] = opacities, ribbons = !curtains.shown;
      // Opacity 0 hides a line: nothing to draw, and nothing for its transparent pass to sort.
      primaryLine.material.opacity = primaryOpacity; primaryLine.visible = ribbons && primaryOpacity > 0;
      if (baselineLine) { baselineLine.material.opacity = baselineOpacity; baselineLine.visible = ribbons && baselineOpacity > 0; }
      curtains.fade(primaryOpacity, baseline ? baselineOpacity : 0);
    };
    return {
      root, trajectory, baseline, primary, ghost, primaryMotion, ghostMotion,
      /** The primary car's game cameras (cockpit, hood and roof views). */
      cameras: assets.primary.descriptor.cameras.list, chaseLodMultiplier: assets.primary.descriptor.cameras.chase.lodMultiplier,
      /** The primary car's own lights (its headlight beams); the ghost, drawn see-through, casts none. */
      lights: assets.primary.descriptor.lights,
      /** The primary car's body bounds in its envelope's frame, which its own beams leave dark. */
      bounds: cars.primary.pickShape.box,
      primaryDistances, baselineDistances,
      /** Both laps' elapsed time against distance, for the time-synced ghost. */
      ghostClock: baseline ? createGhostClock(trajectory.points, primaryDistances, baseline.points, baselineDistances, trajectory.trackLengthM) : null,
      colorLines(next: MapColorMode) {
        colors = racingLineColors(trajectory, baseline, next);
        colorRacingLine(primaryLine, colors.primary); if (baselineLine) colorRacingLine(baselineLine, colors.baseline);
      },
      /** The camera type changed: re-bake the line colours for its display transform. */
      syncLines() { syncRacingLine(primaryLine); if (baselineLine) syncRacingLine(baselineLine); if (marks) syncRacingLine(marks.mesh); curtains.sync(); },
      /** Draws a corner's driving marks on the road (`drivingMarks.ts`), replacing any shown; null clears them. */
      showMarks,
      fadeLines(primaryOpacity: number, baselineOpacity: number) { opacities = [primaryOpacity, baselineOpacity]; applyLineOpacity(); },
      /** Shows a channel's trace curtains in place of the racing lines (`curtainLayer.ts`); null shows the lines again. */
      showTrace(values: LapCurtains | null) { curtains.show(values); applyLineOpacity(); },
      /** Each frame: the curtains' camera-distance fade and height, and their cursor lines at the lap's and the ghost's samples. */
      syncTrace(mode: CameraMode, camera: PerspectiveCamera | OrthographicCamera, lapReach: () => number, primaryAt: CursorAt | null, baselineAt: CursorAt | null) {
        if (!curtains.shown) return;
        curtains.camera(mode, camera, lapReach); curtains.cursor(primaryAt, baselineAt);
      },
      /** The hover line on a curtain where the pointer is (null: none). */
      hoverTrace(at: CurtainHover | null) { curtains.hover(at); },
      /** What the hover pick tests (`tracePick.ts`): the shown curtains, else the shown ribbons, each with its strip's index count. */
      pickable() {
        const shown = curtains.pickable(), entries: Array<{lap: 'primary' | 'baseline'; mesh: Mesh; count: number; lift?: CurtainLift}> = [];
        const add = (lap: 'primary' | 'baseline', mesh: Mesh | null, count: number) => {
          if (mesh?.visible) entries.push({lap, mesh, count, lift: curtains.shown ? curtainLift(mesh) : undefined});
        };
        if (curtains.shown) {
          add('primary', shown.primary, shown.primary ? curtainFillIndexCount(shown.primary) : 0);
          add('baseline', shown.baseline, shown.baseline ? curtainFillIndexCount(shown.baseline) : 0);
        } else {
          add('primary', primaryLine, primaryLine.geometry.index?.count ?? 0);
          add('baseline', baselineLine, baselineLine?.geometry.index?.count ?? 0);
        }
        return entries;
      },
      /** Places both cars' parts at their pose, wheels, steering and shown levels: call before each frame is drawn. */
      syncParts() { cars.primary.parts.sync(); cars.driven.cabin.parts.sync(); drawnGhost?.parts.sync(); },
      /** Once the primary car is warmed up: its batches each draw only while one of their parts shows. */
      ready() { cars.driven.show(); },
      /** Scenery streams in after the lines were draped: re-drape them on the road that is resident now. */
      refreshHeights() {
        primaryMotion.refreshHeights(); ghostMotion?.refreshHeights();
        refreshRacingLine(primaryLine, trajectory, origin, colors.primary, surfaceHeight);
        if (baselineLine && baseline) refreshRacingLine(baselineLine, baseline, origin, colors.baseline, surfaceHeight, BASELINE_LINE.widthM, BASELINE_LINE.liftM);
        if (marks?.missing) showMarks(marks.list);
        curtains.refresh();
      },
      // The car stays with the shell for the next view or lap driving it.
      dispose() { kept.keep(cars.driven); root.removeFromParent(); disposeObjects(root); },
    };
  };
  /**
   * Builds the lap's cars before the ground is ready: they need none, so the caller can compile and upload them while the scenery
   * loads. The next load of the same `assets` takes them; a failure surfaces from that load too.
   */
  const preload = (assets: LapCars) => {
    const built = buildCars(assets);
    preloaded.set(assets, built);
    return built;
  };
  const discardPreloaded = (assets: LapCars) => {
    const built = preloaded.get(assets);
    preloaded.delete(assets);
    void built?.then(({driven, ghost}) => {
      kept.keep(driven);
      if (ghost) disposeObjects(ghost.car);
    }, () => {});
  };
  return Object.assign(load, {preload, discardPreloaded});
}

export type LapLayer = Awaited<ReturnType<ReturnType<typeof createLapLayerLoader>>>;
