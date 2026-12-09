import type { LiveSessionKind, LiveSnapshot } from '../../../../types/live.js';
import type { LiveFieldReading, LivePrivateSessions } from '../../../../types/liveField.js';
import type { LiveCall } from '../liveCalls.js';
import { racePlanMode } from '../racePlanMode.js';
import { FieldTrack, type PitLaneEnds } from './fieldTrack.js';
import { GreenFlagWatch } from './greenFlagCall.js';
import { IncidentWatch, type TurnNamer } from './incidentCalls.js';
import { rejoinText } from './rejoinCall.js';
import { TrafficWatch, type TrafficMiss } from './trafficCalls.js';

/** rF2 game phase: green flag. Formation, countdown and pause speeds would spoil the field's speed profile. */
const GREEN_PHASE = 5;

/** What the field calls read besides the cars: the snapshot (session, run, strategy), the turns and the pit lane loss. */
export interface FieldContext {
  snapshot: LiveSnapshot | null;
  turnAt: TurnNamer;
  /** The stored pit lane loss for the layout and class; null when none is measured. */
  pitLaneSeconds: number | null;
  /** The event's private qualifying and practice (`GET /rest/sessions`); null until read. */
  privateSessions?: LivePrivateSessions | null;
  /** The layout's pit lane ends from the track package; null without one. */
  pitLane?: PitLaneEnds | null;
  /** The player's flag (LMU `mFlag`: 0 green, 6 blue); null when unknown. */
  playerFlag?: number | null;
}

/**
 * A private session: every car in the scoring data, none on the player's track (Sebring 2026-11-22: six false
 * incident calls in private qualifying). Qualifying not yet known to be public counts as private.
 */
function alone(kind: LiveSessionKind, sessions: LivePrivateSessions | null): boolean {
  if (kind === 'qualifying') return sessions?.qualifying ?? true;
  return kind === 'practice' && sessions?.practice === true;
}

/**
 * The calls from the whole field, read at the scoring rate (plan steps 3 and 4): incidents ahead and the game's
 * sector yellows, multiclass traffic, and where the player rejoins after the stop. Incident calls speak on the race's
 * first lap too; traffic and the blue flag trigger do not. Only on a green track while driving in realtime, and never in a
 * private session; "Pit lane open." in the garage too, and the race's green flag by class (`GreenFlagWatch`).
 */
export class FieldWatch {
  private readonly track = new FieldTrack();
  private readonly incidents = new IncidentWatch();
  private readonly traffic = new TrafficWatch();
  private readonly green = new GreenFlagWatch();
  private run: string | null = null;
  /** The session, its last game phase, and whether "Pit lane open." waits for the player in the pits. */
  private phaseSession: string | null = null;
  private phase: number | null = null;
  private pitOpen = false;

  public observe(t: number, trackLength: number, gamePhase: number, field: LiveFieldReading, context: FieldContext): LiveCall[] {
    const snapshot = context.snapshot;
    const session = snapshot?.session;
    const run = session ? `${snapshot.audit?.runId ?? ''}|${session.sessionCode}` : null;
    if (run !== this.run) {
      this.run = run;
      this.track.observe(t, 0, []);
      this.incidents.reset();
      this.traffic.reset();
    }
    const clock = [...this.pitLaneOpen(gamePhase, field, context), ...this.green.calls(t, gamePhase, field.cars, snapshot)];
    if (!snapshot || !session || gamePhase !== GREEN_PHASE || !session.inRealtime || trackLength <= 0) return clock;
    this.track.pitLane = context.pitLane ?? null;
    this.track.observe(t, trackLength, field.cars);
    if (snapshot.lifecycle !== 'driving' || alone(session.kind, context.privateSessions ?? null)) return clock;
    const key = (event: string) => [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, event].join('|');
    const calls = [...clock, ...this.incidents.calls(this.track, field.sectorFlags, context.turnAt, key)];
    if (!(session.kind === 'race' && session.playerLapsCompleted === 0)) {
      calls.push(...this.traffic.calls(this.track, key));
      const blue = this.traffic.blue(this.track, context.playerFlag ?? null, key);
      if (blue) calls.push(blue);
    }
    const rejoin = this.rejoin(snapshot, context.pitLaneSeconds);
    if (rejoin) calls.push({ key: key(rejoin.event), text: rejoin.text, priority: 2, family: 'strategy', waitSeconds: 60 });
    return calls;
  }

  /**
   * "Pit lane open." in practice and qualifying, as LMU 1.5's race director says it (2026-12-08): once, when the green
   * phase begins with the player in the garage or the pits, proposed while the player sits in the car in the pits (P1),
   * so a green seen from the monitor is said on getting in. Kept per session, not per run: the recording, and with it
   * the run, starts only in the car. In the race the pit lane opens at the green, which the green flag call covers.
   */
  private pitLaneOpen(gamePhase: number, field: LiveFieldReading, context: FieldContext): LiveCall[] {
    const snapshot = context.snapshot;
    const session = snapshot?.session;
    const sessionKey = session ? `${snapshot.identity?.layoutKey ?? ''}|${session.sessionCode}` : null;
    if (sessionKey !== this.phaseSession) {
      this.phaseSession = sessionKey;
      this.phase = null;
      this.pitOpen = false;
    }
    const greenBegins = this.phase !== null && this.phase < GREEN_PHASE && gamePhase === GREEN_PHASE;
    this.phase = gamePhase;
    const player = field.cars.find(car => car.isPlayer);
    const inPits = snapshot?.lifecycle === 'garage' || player?.inPits === true || player?.inGarage === true;
    if (greenBegins && (session?.kind === 'practice' || session?.kind === 'qualifying') && inPits) this.pitOpen = true;
    if (!inPits || gamePhase !== GREEN_PHASE) this.pitOpen = false;
    if (!this.pitOpen || !snapshot || !session?.inRealtime) return [];
    return [{ key: [snapshot.identity?.layoutKey, session.sessionCode, snapshot.audit?.runId, 'pit-lane-open'].join('|'),
      text: 'Pit lane open.', priority: 1, family: 'clock' }];
  }

  /** The faster cars that went by with no call behind since the last take (`TrafficMiss`). */
  public takeTrafficMisses(): TrafficMiss[] {
    return this.traffic.takeMisses();
  }

  /** On the box lap of a race: where the player comes out, once per stop; needs the lane loss and the service time. */
  private rejoin(snapshot: LiveSnapshot, pitLaneSeconds: number | null): { event: string; text: string } | null {
    const strategy = snapshot.strategy;
    const race = strategy?.resource?.race;
    const service = strategy?.pit?.plannedServiceSeconds ?? strategy?.pit?.serviceSeconds ?? null;
    if (snapshot.session?.kind !== 'race' || !strategy || race?.pitInLaps !== 0 || racePlanMode(strategy) !== 'pit'
      || pitLaneSeconds === null || service === null) return null;
    const text = rejoinText(this.track, pitLaneSeconds + service);
    return text ? { event: `rejoin-${race.stopsAfterNext ?? 0}`, text } : null;
  }
}
