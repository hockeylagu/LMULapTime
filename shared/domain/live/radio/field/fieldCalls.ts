import type { LiveSessionKind, LiveSnapshot } from '../../../../types/live.js';
import type { LiveFieldReading, LiveLapStart, LivePrivateSessions } from '../../../../types/liveField.js';
import { START_OPENING_MAX_MINUTES, sessionCallKey, startOpening, type LiveCall } from '../liveCalls.js';
import { racePlanMode } from '../racePlanMode.js';
import { FieldTrack, type PitLaneEnds } from './fieldTrack.js';
import { GreenFlagWatch } from './greenFlagCall.js';
import { IncidentWatch, type TurnNamer } from './incidentCalls.js';
import { LeaderLastLapWatch } from './leaderLastLapCall.js';
import { rejoinText } from './rejoinCall.js';
import { TrafficWatch, type TrafficMiss } from './trafficCalls.js';

/** rF2 game phases: before the session (the grid) and the green flag. Formation, countdown and pause speeds would spoil the field's speed profile. */
const BEFORE_PHASE = 0;
const FORMATION_PHASE = 3;
const GREEN_PHASE = 5;

/** The session's name as it loads; the race's countdown says it is the race. */
const SESSION_NAMES: Partial<Record<LiveSessionKind, string>> = { practice: 'Practice.', qualifying: 'Qualifying.' };

/** Before the green a practice clock under this may still be the loading game's own: the garage came 13 and 15 s after its first reading. */
const PRACTICE_LOADED_S = 20;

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
 * private session; the session's name, "Pit lane open." and the countdown's first call (`startOpening`) in the garage too, the
 * race's green flag by class (`GreenFlagWatch`) and the last lap, the leader's and the player's (`LeaderLastLapWatch`), under yellow too.
 */
export class FieldWatch {
  private readonly track = new FieldTrack();
  private readonly incidents = new IncidentWatch();
  private readonly traffic = new TrafficWatch();
  private readonly green = new GreenFlagWatch();
  private readonly leaderLastLap = new LeaderLastLapWatch();
  private run: string | null = null;
  /** The session, its last game phase, and whether "Pit lane open." waits for the player in the pits. */
  private phaseSession: string | null = null;
  private phase: number | null = null;
  private pitOpen = false;
  /** The session's name call while the player has not left the pits: undefined before the player is seen, null for none. */
  private arrival: string | null | undefined = undefined;
  /** The session, and the countdown's first call kept from its first grid reading: null for none, undefined before. */
  private openingSession: string | null = null;
  private opening: { event: string; text: string } | null | undefined = undefined;
  /** The last reading's calls but the green flag's, and its cars: what a telemetry green proposes again. */
  private last: { calls: LiveCall[]; cars: LiveFieldReading['cars'] } | null = null;

  public observe(t: number, trackLength: number, gamePhase: number, field: LiveFieldReading, context: FieldContext): LiveCall[] {
    const calls = this.fieldCalls(t, trackLength, gamePhase, field, context);
    this.last = { calls, cars: field.cars };
    // The green flag first: within a priority the earlier call is said first.
    return [...this.green.calls(t, gamePhase, field.cars, context.snapshot), ...calls];
  }

  /**
   * The cars whose telemetry lap start was just set (the reader's start scan, formation lap to the player's first
   * line): their classes' green, up to 0.2 s before the scoring shows it. The last reading's calls come back with the
   * green flag's, else null.
   */
  public observeLapStarts(starts: readonly LiveLapStart[], gamePhase: number, snapshot: LiveSnapshot | null): LiveCall[] | null {
    if (!this.last || gamePhase < FORMATION_PHASE || gamePhase > GREEN_PHASE) return null;
    let t = 0;
    for (const { id, lapStartEt } of starts) {
      const car = this.last.cars.find(entry => entry.id === id);
      if (car && lapStartEt !== null) this.green.carGreen(car, lapStartEt);
      t = Math.max(t, lapStartEt ?? 0);
    }
    return [...this.green.calls(t, gamePhase, this.last.cars, snapshot), ...this.last.calls];
  }

  private fieldCalls(t: number, trackLength: number, gamePhase: number, field: LiveFieldReading, context: FieldContext): LiveCall[] {
    const snapshot = context.snapshot;
    const session = snapshot?.session;
    const run = session ? `${snapshot.audit?.runId ?? ''}|${session.sessionCode}` : null;
    if (run !== this.run) {
      this.run = run;
      this.track.observe(t, 0, []);
      this.incidents.reset();
      this.traffic.reset();
    }
    const clock = [...this.pitLaneOpen(t, gamePhase, field, context), ...this.startOpen(t, gamePhase, snapshot),
      ...this.leaderLastLap.calls(t, field.cars, field.maxLaps, snapshot)];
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
   * phase begins with the player in the garage or the pits, proposed while the player stays there (P1), the garage's
   * monitor included (driver, 2026-12-15). Kept and keyed per session, not per run: the recording, and with it the
   * run, starts only in the car, so getting in does not say it again. In the race the pit lane opens at the green,
   * which the green flag call covers.
   *
   * Before it "Qualifying." from the session's first reading there, about 30 s before the lane opens (driver,
   * 2026-12-30: the garage window starts then). Practice waits for the clock to pass `PRACTICE_LOADED_S`: its first
   * readings come while the game still loads (Road Atlanta 2026-12-30: "Practice." at 0.2 s, 13 and 15 s before the clock
   * jumped to the server's with the garage; driver: "before the game was completely loaded in the garage"). With the lane
   * already open, both at once (driver, 2026-12-30: "if the pit lane is open then yes do both").
   */
  private pitLaneOpen(t: number, gamePhase: number, field: LiveFieldReading, context: FieldContext): LiveCall[] {
    const snapshot = context.snapshot;
    const session = snapshot?.session;
    const sessionKey = session ? sessionCallKey(snapshot, '') : null;
    if (sessionKey !== this.phaseSession) {
      this.phaseSession = sessionKey;
      this.phase = null;
      this.pitOpen = false;
      this.arrival = undefined;
    }
    const greenBegins = this.phase !== null && this.phase < GREEN_PHASE && gamePhase === GREEN_PHASE;
    this.phase = gamePhase;
    const player = field.cars.find(car => car.isPlayer);
    const inPits = snapshot?.lifecycle === 'garage' || player?.inPits === true || player?.inGarage === true;
    if (greenBegins && (session?.kind === 'practice' || session?.kind === 'qualifying') && inPits) this.pitOpen = true;
    if (!inPits || gamePhase !== GREEN_PHASE) this.pitOpen = false;
    if (!snapshot || !session) return [];
    if (inPits && this.arrival === undefined && (gamePhase === GREEN_PHASE || (gamePhase < GREEN_PHASE && (session.kind !== 'practice' || t >= PRACTICE_LOADED_S)))) {
      const name = SESSION_NAMES[session.kind] ?? null;
      this.arrival = name && gamePhase === GREEN_PHASE ? `${name} Pit lane open.` : name;
      if (name && gamePhase === GREEN_PHASE) this.pitOpen = false;
    }
    // Out on track, or first seen there: a later return to the pits names nothing.
    if (player && !inPits) this.arrival = null;
    const calls: LiveCall[] = [];
    if (this.arrival) calls.push({ key: sessionCallKey(snapshot, 'session-name'), text: this.arrival, priority: 1, family: 'clock' });
    if (this.pitOpen) calls.push({ key: sessionCallKey(snapshot, 'pit-lane-open'), text: 'Pit lane open.', priority: 1, family: 'clock' });
    return calls;
  }

  /**
   * The countdown's first call (`startOpening`), from the seconds left at the session's first grid reading, in the
   * garage or the car (driver, 2026-12-15), kept while the grid lasts and proposed through it (P1, the scheduler says
   * it once). Kept, not judged again: on a later reading the next mark's key would come early ("in 30 seconds" with
   * 39 s left after "in 40 seconds"), and getting in would say a second opening. Keyed as the mark when it says one,
   * so the mark call (`liveCalls`) is not said again.
   */
  private startOpen(t: number, gamePhase: number, snapshot: LiveSnapshot | null): LiveCall[] {
    const session = snapshot?.session;
    const sessionKey = session && gamePhase === BEFORE_PHASE ? sessionCallKey(snapshot, '') : null;
    if (sessionKey !== this.openingSession) {
      this.openingSession = sessionKey;
      this.opening = undefined;
    }
    if (!snapshot || !session || session.kind !== 'race' || gamePhase !== BEFORE_PHASE
      || (snapshot.lifecycle !== 'starting' && snapshot.lifecycle !== 'garage') || session.endSeconds === null) return [];
    const left = session.endSeconds - t;
    // Past the longest opening the countdown is not yet called: the first reading inside it is.
    if (this.opening === undefined && left < (START_OPENING_MAX_MINUTES + 1) * 60) this.opening = startOpening(left);
    if (!this.opening) return [];
    return [{ key: sessionCallKey(snapshot, this.opening.event), text: this.opening.text, priority: 1, family: 'clock' }];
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
