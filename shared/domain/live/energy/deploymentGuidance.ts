export interface DeploymentSample {
  /** Session clock, seconds. */
  time: number;
  /** Distance driven in the session, meters (completed laps × lap length + lap distance). */
  distance: number;
  lapLength: number;
  /** Battery charge, percent. */
  charge: number;
  current: number;
}

/** Tuning only; these are not calibrated vehicle limits. Percent of the battery, held by the lap-average charge. */
export const DEPLOYMENT_RANGE = [20, 80] as const;
/** The next setting shows only in the last few laps before its change. */
export const DEPLOYMENT_CYCLE_HORIZON = 3;
/** Advice withdraws once the lap-average charge is back inside this band, without the edge in the next laps. */
const RECOVERED = [30, 70] as const;
/**
 * Before a full lap is measured: at this charge, down this much since the setting was chosen, the holding setting is read
 * from the charge gained against the charge spent. A smaller drop is the in-lap swing (Daytona race 2026-11-05: 64 to
 * 40 % within a lap that lost 10). A battery above `FULL` refuses charge, so it is left out.
 */
const EARLY = { charge: 40, drop: 50 } as const;
const FULL = 95;
/**
 * With the holding setting known from earlier events, it is advised at this charge when a higher setting got there from a
 * full battery within a lap: nothing to measure (Le Mans qualifying 2026-12-30: 169 s instead of 197 s, and 40 kW where
 * the reading above said 20). A slower drain, or one that began lower, is the edge-to-edge cycle.
 */
const HOLDING_CHARGE = 60;

/**
 * Continuous deployment controller over the charge readings. Inside a lap the charge swings far more than it changes
 * over one (Spa practice 2026-10-27: 52% at the line, 6% before the next one), so trend and level always span exactly
 * one lap of track: the change per second is the charge now against the same track point one lap ago, the level is the
 * average over that lap. It cycles edge to edge: deplete on one setting down to the low edge, charge on the next lower
 * one up to the high edge, with long holds between changes, and never steers toward the middle of the range. The
 * advice comes as soon as the level is a lap from an edge, anywhere on the lap.
 *
 * A setting far too high empties the battery within that first lap (Le Mans race 2026-12-29: 120 kW, 100 % at the green,
 * 20 % 105 s later on a 210 s lap), so one early reading per setting goes straight to the setting that would hold.
 */
export class DeploymentGuidance {
  private readonly settings: readonly number[];
  private window: DeploymentSample[] = [];
  private target: number | null = null;
  private settling = false;
  private lap: { seconds: number; change: number; level: number } | null = null;
  /** Charge gained and spent on the current setting until its first full lap, and whether the early reading was taken. */
  private early = { gained: 0, spent: 0, read: false };
  /** The setting that held the charge at earlier events, and where the battery was last full on the current setting. */
  private holding: number | null = null;
  private fullAt: number | null = null;
  /** The last full lap on one setting not yet taken, and where it ended. */
  private measured: { time: number; current: number; change: number } | null = null;
  private measuredAt: number | null = null;

  public constructor(settings: readonly number[]) {
    this.settings = settings.length >= 2 && settings.every((value, index) => Number.isFinite(value) && value >= 0
      && (index === 0 || value > settings[index - 1])) ? [...settings] : [];
  }

  /** The setting that held the charge at earlier events on this layout in this car; null when unknown. */
  public setHolding(setting: number | null): void { this.holding = setting; }

  /** The last full lap on one setting, once; laps do not overlap, and one with a full battery says nothing. */
  public takeLap(): { time: number; current: number; change: number } | null {
    const lap = this.measured;
    this.measured = null;
    return lap;
  }

  public observe(sample: DeploymentSample): void {
    if (!Number.isFinite(sample.charge) || sample.charge < 0 || sample.charge > 100 || !this.settings.includes(sample.current)
      || !(sample.lapLength > 0) || !Number.isFinite(sample.time) || !Number.isFinite(sample.distance)) {
      this.reset(); return;
    }
    const previous = this.window.at(-1);
    if (previous && previous.current !== sample.current) {
      // The driver changed the setting: measure the new one over a full lap before advising again.
      this.reset(); this.window = [sample]; this.target = sample.current; this.settling = true; return;
    }
    // The formation lap and lap 1 both count 0 laps done: the distance falls back a lap at the line, so measure from there.
    if (previous && previous.distance - sample.distance > sample.lapLength / 2) this.reset();
    // Lap distance dips below zero just after the line (Spa: -63 m): a reading that does not move forward is skipped.
    else if (previous && (sample.distance <= previous.distance || sample.time <= previous.time)) return;
    // Half a lap between readings is not driving (a jump or a long gap): measure again from here.
    if (previous && sample.distance - previous.distance > sample.lapLength / 2) this.reset();
    this.window.push(sample);
    this.readHolding(sample);
    if (!this.lap) this.readEarly(sample);
    const start = sample.distance - sample.lapLength;
    // Keep one sample at or before the point a lap back, to interpolate it.
    while (this.window.length > 2 && this.window[1].distance <= start) this.window.shift();
    if (this.window[0].distance > start) return;
    this.lap = lapOf(this.window, start);
    if (this.measuredAt === null || sample.distance - this.measuredAt >= sample.lapLength) {
      this.measuredAt = sample.distance;
      if (this.window.every(({ charge }) => charge < FULL)) this.measured = { time: sample.time, current: sample.current, change: this.lap.change };
    }
    if (this.settling) { this.settling = false; this.target = null; }
    const seconds = this.edgeSeconds;
    if (seconds === null) return;
    if (this.target !== null) {
      const level = this.lap.level;
      if (level >= RECOVERED[0] && level <= RECOVERED[1] && seconds > this.lap.seconds * 2) this.target = null;
      return;
    }
    if (seconds <= this.lap.seconds) {
      const index = this.settings.indexOf(sample.current) + (this.lap.change > 0 ? 1 : -1);
      this.target = this.settings[Math.max(0, Math.min(this.settings.length - 1, index))];
    }
  }

  /** The known holding setting, once per setting, when a higher one emptied a full battery to `HOLDING_CHARGE` within a lap. */
  private readHolding(sample: DeploymentSample): void {
    if (sample.charge >= FULL) this.fullAt = sample.distance;
    if (this.holding === null || this.early.read || sample.current <= this.holding || sample.charge > HOLDING_CHARGE
      || this.fullAt === null || sample.distance - this.fullAt > sample.lapLength) return;
    this.early.read = true;
    this.target = this.holding;
    this.settling = false;
  }

  /** The setting that would hold the charge, once per setting, when it falls to `EARLY.charge` before a lap is measured. */
  private readEarly(sample: DeploymentSample): void {
    const previous = this.window.at(-2);
    if (!previous || this.early.read) return;
    const change = sample.charge - previous.charge;
    if (previous.charge < FULL) this.early[change > 0 ? 'gained' : 'spent'] += Math.abs(change);
    const { gained, spent } = this.early;
    // The window still starts where the setting did: it slides only once a lap is measured.
    if (sample.charge > EARLY.charge || this.window[0].charge - sample.charge < EARLY.drop || spent === 0) return;
    this.early.read = true;
    const holding = sample.current * gained / spent;
    const nearest = this.settings.reduce((best, value) => Math.abs(value - holding) < Math.abs(best - holding) ? value : best);
    if (nearest < sample.current) { this.target = nearest; this.settling = false; }
  }

  /** Net charge change over the last lap, percentage points; null until a full lap is measured. */
  public get changePerLap(): number | null { return this.lap?.change ?? null; }

  /** The range edge the lap-average charge is heading for; null without a trend. */
  public get edge(): number | null {
    const change = this.lap?.change ?? 0;
    return change > 0 ? DEPLOYMENT_RANGE[1] : change < 0 ? DEPLOYMENT_RANGE[0] : null;
  }

  /**
   * Seconds until the lap-average charge reaches the edge at the current rate (0 when already past it). The average
   * sits half a lap back, so it is carried forward by half the lap's change: on the lap average alone the advice came
   * half a lap late (Daytona 2026-11-05: 30 to 40 kW advised with the charge peaking at 91 % in the lap, then 96 %).
   */
  public get edgeSeconds(): number | null {
    const edge = this.edge;
    if (!this.lap || edge === null || !(this.lap.seconds > 0)) return null;
    return Math.max(0, (edge - (this.lap.level + this.lap.change / 2)) / (this.lap.change / this.lap.seconds));
  }

  /**
   * The setting the next change will move to (one step up when charging toward full, one down when depleting), in the
   * last laps before it is advised (a lap before the edge) only.
   */
  public get next(): number | null {
    const current = this.window.at(-1)?.current;
    const seconds = this.edgeSeconds;
    if (!this.lap || seconds === null || current === undefined || this.target !== null || this.settling
      || seconds > this.lap.seconds * (1 + DEPLOYMENT_CYCLE_HORIZON)) return null;
    const index = this.settings.indexOf(current) + (this.lap.change > 0 ? 1 : -1);
    return index >= 0 && index < this.settings.length ? this.settings[index] : null;
  }

  /** Seconds until the next change is advised (a lap before the edge), while `next` names it. */
  public get changeSeconds(): number | null {
    const seconds = this.edgeSeconds;
    return this.next === null || seconds === null || !this.lap ? null : Math.max(0, seconds - this.lap.seconds);
  }

  public get advice(): { current: number | null; target: number | null; settlingLaps: number } {
    const current = this.window.at(-1)?.current ?? null;
    return { current, target: this.target ?? (this.lap ? current : null), settlingLaps: this.settling ? 1 : 0 };
  }

  public reset(): void {
    this.window = []; this.target = null; this.settling = false; this.lap = null;
    this.early = { gained: 0, spent: 0, read: false };
    this.fullAt = null; this.measuredAt = null;
  }
}

/** The lap ending at the newest sample: seconds, net change and time-weighted average charge from `start` on. */
function lapOf(window: readonly DeploymentSample[], start: number): { seconds: number; change: number; level: number } {
  const [first, second] = window;
  const share = second.distance > first.distance ? (start - first.distance) / (second.distance - first.distance) : 0;
  const from = { time: first.time + (second.time - first.time) * share, charge: first.charge + (second.charge - first.charge) * share };
  const last = window[window.length - 1];
  let area = 0;
  let time = from.time;
  let charge = from.charge;
  for (const sample of window.slice(1)) {
    area += (sample.time - time) * (sample.charge + charge) / 2;
    time = sample.time; charge = sample.charge;
  }
  const seconds = last.time - from.time;
  return { seconds, change: last.charge - from.charge, level: seconds > 0 ? area / seconds : last.charge };
}
