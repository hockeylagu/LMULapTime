import type { LiveCall } from '../../../shared/domain/live/radio/liveCalls.js';
import { isLiveOnTrack } from '../../../shared/domain/live/liveLifecycle.js';
import type { LivePedalSample, LiveRadioCallEvent, LiveRadioOutcome, LiveRadioPageOutcome, LiveSnapshot } from '../../../shared/types/live.js';

/**
 * A P2/P3 key is said once per run: a warning that flickers with the estimate stays quiet once heard (COTA 2026-10-20
 * said "fuel runs out before energy" 18 times on a 60 s guard). A P1 may come back after this many game seconds: a
 * stop not taken is called again the next lap (Le Mans 2026-10-23).
 */
const P1_REPEAT_SECONDS = 60;
/** A P2/P3 call not said within this long no longer helps. */
const WAIT_SECONDS = 120;
/** A straight: this long flat out on the pedals. */
const STRAIGHT_SECONDS = 1;
/**
 * Nothing but an incident is said this long after the line: the game gives the lap's time there (driver, 2026-11-24, 2 s too short:
 * a call right after the line talked over it). A P1 follows once it ends, a P2/P3 on a straight after it.
 */
const LINE_QUIET_SECONDS = 4;
/** At most this many P3 calls per lap; the rest are dropped. */
const P3_PER_LAP = 2;
/** A call the page has not started this long after it was sent is dropped there (`late`), unless the call says. */
const LIFE_SECONDS = { 1: 30, 2: 15, 3: 15 } as const;
/**
 * A waiting call whose key is not proposed on a reading stays this long (scheduler clock) before it expires: a car
 * dithering around a threshold proposed "Turn 6. Car off right." one reading in three and it never reached a slot
 * (Daytona 2026-12-09). It is not delivered while missing.
 */
const MISSING_GRACE_S = 1;
/** A page that never says what became of a call (closed while speaking) holds the slotted calls no longer than this. */
const TALKING_SECONDS = 20;

/** One call as logged: where it was proposed and what became of it. */
export interface RadioLogEntry {
  runId: string | null;
  recordingId: string | null;
  gameTime: number;
  lap: number | null;
  key: string;
  priority: LiveCall['priority'];
  family: LiveCall['family'];
  text: string;
  outcome: LiveRadioOutcome;
  /** What the rule read, for a `missed` call: its last readings in words. */
  detail?: string;
}

export interface RadioSink {
  /** Stores a new call and returns its id. */
  log(entry: RadioLogEntry): number;
  /** Records what became of a logged call. */
  settle(id: number, outcome: LiveRadioOutcome, sentGameTime?: number): void;
  /** Sends a call to the dashboard pages; false when no page is connected. */
  send(event: LiveRadioCallEvent): boolean;
  /** The recording the calls belong to, when one runs. */
  recordingId(): string | null;
}

/** `seen` is when the call was last proposed; `missing` is set when the latest reading did not propose it. */
interface Waiting { id: number; call: LiveCall; since: number; seen: number; missing: boolean }

/**
 * Decides when each proposed call is said (`docs/plans/proposed/LIVE_VOICE_CALLS.md`, Timing): P1 at once; P2 and P3
 * in a slot (a straight, one call per slot); only incidents in the first 4 s after the line, P3 within a budget per lap, dropped when stale.
 * Runs on the game clock of the pedal samples, so a pause or a slow page changes nothing. Every call is logged, said
 * or not.
 */
export class RadioScheduler {
  private enabled: boolean;
  private run: string | null = null;
  private clock: number | null = null;
  private snapshot: LiveSnapshot | null = null;
  private strategyCalls: LiveCall[] = [];
  private fieldCalls: LiveCall[] = [];
  /** The keys proposed by the snapshot before the current one: a P1 may repeat only after it went away. */
  private previous = new Set<string>();
  private waiting: Waiting | null = null;
  private readonly said = new Map<string, number>();
  /** Calls sent to a page, by id, until it says what became of them: the radio is talking. */
  private readonly awaiting = new Map<number, { key: string; since: number }>();
  /** Keys of calls no page could say (none connected, or its audio still locked). */
  private readonly unheard = new Set<string>();
  /** Keys that had their second try this run. */
  private readonly retried = new Set<string>();
  private flatSince: number | null = null;
  private lineAt: number | null = null;
  private laps: number | null = null;
  private p3ThisLap = 0;
  private usedSlot: string | null = null;

  public constructor(private readonly sink: RadioSink, enabled: boolean, private readonly propose: (snapshot: LiveSnapshot) => LiveCall[]) {
    this.enabled = enabled;
  }

  /** The voice switch from Settings: off, nothing is proposed, waiting calls expire. */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) { this.drop('expired'); this.strategyCalls = []; this.fieldCalls = []; }
  }

  /**
   * Every candidate, most important first; within a priority the field's (incidents, traffic) before strategy. A key
   * both propose is one call, the field's: the countdown's first call can be a formation lap mark's.
   */
  private candidates(): LiveCall[] {
    const calls = new Map<string, LiveCall>();
    for (const call of [...this.fieldCalls, ...this.strategyCalls]) if (!calls.has(call.key)) calls.set(call.key, call);
    return [...calls.values()].map((call, index) => ({ call, index }))
      .sort((a, b) => a.call.priority - b.call.priority || a.index - b.index).map(({ call }) => call);
  }

  private remember(): void {
    this.previous = new Set([...this.fieldCalls, ...this.strategyCalls].map(call => call.key));
  }

  /**
   * The field's calls (incidents, traffic, the rejoin), proposed with every scoring reading. The snapshot's calls are
   * proposed again with them: the session clock moves in the held snapshot without publishing one, and the clock calls
   * (formation lap marks, minutes to go) have windows of seconds. Off track no pedal samples come: the reading's
   * session clock `t` runs the radio there (the formation countdown and "Pit lane open." in the garage).
   */
  public observeField(t: number, calls: LiveCall[]): void {
    if (this.snapshot && !isLiveOnTrack(this.snapshot.lifecycle)) this.clock = t;
    this.remember();
    this.fieldCalls = this.enabled ? calls : [];
    this.strategyCalls = this.enabled && this.snapshot ? this.propose(this.snapshot) : [];
    this.select();
  }

  public observeSnapshot(snapshot: LiveSnapshot): void {
    this.snapshot = snapshot;
    const session = snapshot.session;
    const run = session ? `${snapshot.audit?.runId ?? ''}|${session.sessionCode}` : null;
    // The session's recording, and with it the run, opens on getting in: the garage before belongs to that run, so a
    // call said there is not said again in the car.
    if (run !== this.run && session && snapshot.audit?.runId && this.run === `|${session.sessionCode}`) this.run = run;
    if (run !== this.run) this.reset(run);
    const laps = session?.playerLapsCompleted ?? null;
    if (laps !== this.laps) {
      if (laps !== null && this.laps !== null) this.lineAt = this.clock;
      this.laps = laps;
      this.p3ThisLap = 0;
    }
    this.remember();
    this.strategyCalls = this.enabled ? this.propose(snapshot) : [];
    this.select();
  }

  /**
   * What a page did with a call it was sent. One it could not say (the voice failed, or a P1 cut it) is proposed once
   * more while it still applies: "Last lap." cut after a second was never heard (Sebring 2026-11-22).
   */
  public observeOutcome(id: number, outcome: LiveRadioPageOutcome): void {
    const key = this.awaiting.get(id)?.key;
    this.awaiting.delete(id);
    if (key === undefined) return;
    if (outcome === 'locked') { this.unheard.add(key); return; }
    if ((outcome !== 'failed' && outcome !== 'interrupted') || this.retried.has(key)) return;
    this.retried.add(key);
    this.said.delete(key);
    this.select();
  }

  /**
   * A page connected or unlocked its audio: the calls no page could say are proposed again while they still apply (the
   * first ten calls of a practice were sent before the page was clicked and never came back, Sebring 2026-11-22).
   */
  public observeListener(): void {
    if (this.unheard.size === 0) return;
    for (const key of this.unheard) this.said.delete(key);
    this.unheard.clear();
    this.select();
  }

  /** A page is still saying a call: a slotted call sent now would queue behind it and be said wherever the car is by then. */
  private talking(now: number): boolean {
    for (const [id, sent] of this.awaiting) if (now - sent.since > TALKING_SECONDS || now < sent.since - 1) this.awaiting.delete(id);
    return this.awaiting.size > 0;
  }

  /** A call not said yet this run; a P1 again once it went away and came back after a minute. */
  private fresh(call: LiveCall, now: number): boolean {
    const before = this.said.get(call.key);
    // An incident is said once: a car parked for good would come back every lap.
    return before === undefined || (call.priority === 1 && call.family !== 'incident' && now - before >= P1_REPEAT_SECONDS
      && !this.previous.has(call.key));
  }

  /**
   * P1 and immediate calls are said at once (an immediate P3 within the lap's budget); of the rest, the first fresh one
   * waits for its slot, and the next one follows when it is heard.
   */
  private select(): void {
    const now = this.clock;
    if (now === null) return;
    const candidates = this.candidates().filter(candidate => this.fresh(candidate, now));
    const quiet = this.lineQuiet(now);
    for (const call of candidates) {
      if (call.priority !== 1 && !call.immediate) continue;
      // Held, not dropped: proposed again on the first pedal sample after the quiet ends.
      if (quiet && call.family !== 'incident') continue;
      const id = this.log(call, now);
      if (call.priority === 3 && this.p3ThisLap >= P3_PER_LAP) {
        this.said.set(call.key, now);
        this.sink.settle(id, 'dropped-budget');
        continue;
      }
      if (call.priority === 3) this.p3ThisLap += 1;
      this.deliver(id, call, now);
    }
    const call = candidates.find(candidate => candidate.priority !== 1 && !candidate.immediate) ?? null;
    const waiting = this.waiting;
    if (!call) {
      if (waiting && now - waiting.seen <= MISSING_GRACE_S) { waiting.missing = true; return; }
      this.drop('expired');
      return;
    }
    if (waiting && call.key === waiting.call.key) { waiting.seen = now; waiting.missing = false; return; }
    this.drop('replaced');
    this.waiting = { id: this.log(call, now), call, since: now, seen: now, missing: false };
    this.tryDeliver(now);
  }

  public observePedal(sample: LivePedalSample): void {
    if (this.clock !== null && sample.t < this.clock - 1) this.flatSince = null;
    const first = this.clock === null;
    const quietEnds = this.clock !== null && this.lineQuiet(this.clock) && !this.lineQuiet(sample.t);
    this.clock = sample.t;
    if (quietEnds) this.select();
    // A snapshot that came before the first clock is proposed now; it may not change again for a while.
    if (first && this.snapshot) this.observeSnapshot(this.snapshot);
    const flat = sample.throttle >= 0.98 && sample.brake <= 0.05;
    if (!flat) this.flatSince = null;
    else this.flatSince ??= sample.t;
    this.tryDeliver(sample.t);
  }

  private lineQuiet(now: number): boolean {
    return this.lineAt !== null && now >= this.lineAt && now - this.lineAt < LINE_QUIET_SECONDS;
  }

  private slot(now: number): string | null {
    if (this.lineQuiet(now)) return null;
    return this.flatSince !== null && now - this.flatSince >= STRAIGHT_SECONDS ? `straight@${this.flatSince}` : null;
  }

  private tryDeliver(now: number): void {
    const waiting = this.waiting;
    if (!waiting) return;
    // A call that waited too long or hit the budget is spent for the run, like one said: the next one may follow.
    if (now - waiting.since > (waiting.call.waitSeconds ?? WAIT_SECONDS) || now < waiting.since - 1) {
      this.spend(waiting, 'expired', now);
      return;
    }
    if (waiting.missing) return;
    const slot = this.slot(now);
    if (slot === null || slot === this.usedSlot || this.talking(now)) return;
    if (waiting.call.priority === 3 && this.p3ThisLap >= P3_PER_LAP) { this.spend(waiting, 'dropped-budget', now); return; }
    this.waiting = null;
    this.usedSlot = slot;
    if (waiting.call.priority === 3) this.p3ThisLap += 1;
    this.deliver(waiting.id, waiting.call, now);
    this.select();
  }

  private spend(waiting: Waiting, outcome: LiveRadioOutcome, now: number): void {
    this.waiting = null;
    this.said.set(waiting.call.key, now);
    this.sink.settle(waiting.id, outcome);
    this.select();
  }

  private deliver(id: number, call: LiveCall, now: number): void {
    this.said.set(call.key, now);
    this.sink.settle(id, 'sent', now);
    // A call said at once may still wait behind one being said: `waitSeconds` is how long it stays worth saying.
    const life = (call.priority === 1 || call.immediate ? call.waitSeconds : undefined) ?? LIFE_SECONDS[call.priority];
    const sent = this.sink.send({ id, priority: call.priority, text: call.text, expiresAt: Date.now() + life * 1000 });
    if (sent) { this.awaiting.set(id, { key: call.key, since: now }); return; }
    this.sink.settle(id, 'no-client');
    this.unheard.add(call.key);
  }

  private log(call: LiveCall, now: number): number {
    const session = this.snapshot?.session;
    return this.sink.log({
      runId: this.snapshot?.audit?.runId ?? null, recordingId: this.sink.recordingId(), gameTime: now,
      lap: session?.playerLapsCompleted != null ? session.playerLapsCompleted + 1 : null,
      key: call.key, priority: call.priority, family: call.family, text: call.text, outcome: 'queued',
    });
  }

  /** A call the field should have had and did not (`TrafficMiss`): logged as `missed` with what the rule read, never said. */
  public observeMissed(miss: { t: number; text: string; detail: string }): void {
    if (!this.enabled) return;
    const session = this.snapshot?.session;
    this.sink.log({
      runId: this.snapshot?.audit?.runId ?? null, recordingId: this.sink.recordingId(), gameTime: miss.t,
      lap: session?.playerLapsCompleted != null ? session.playerLapsCompleted + 1 : null,
      key: `traffic-missed-${miss.t.toFixed(1)}`, priority: 2, family: 'traffic', text: miss.text, outcome: 'missed', detail: miss.detail,
    });
  }

  private drop(outcome: LiveRadioOutcome): void {
    if (this.waiting) this.sink.settle(this.waiting.id, outcome);
    this.waiting = null;
  }

  /**
   * A new run or session: old keys never leak into it, nor the last run's clock (until the run's first pedal sample
   * nothing is said, as at the first run): kept, the grid's first call was logged at qualifying's 587 s and a call
   * waiting from before that sample expired at once (Daytona 2026-12-10).
   */
  private reset(run: string | null): void {
    this.drop('expired');
    this.run = run;
    this.clock = null;
    this.flatSince = null;
    this.strategyCalls = [];
    this.fieldCalls = [];
    this.previous = new Set();
    this.said.clear();
    this.awaiting.clear();
    this.retried.clear();
    this.unheard.clear();
    this.lineAt = null;
    this.laps = null;
    this.p3ThisLap = 0;
    this.usedSlot = null;
  }
}
