import type { LiveCall } from '../liveCalls.js';
import { aheadOf, STOPPED_MS, type CarMotion, type FieldTrack } from './fieldTrack.js';
import { countWord } from './spokenCar.js';

/** Within this many seconds at the player's pace an incident gets its call; further ones wait until they are this close. */
const NEAR_S = 15;
/**
 * A car still moving gets its call only this close: farther, it has usually picked up again before the player gets
 * there (Sebring race 2026-11-22: slow cars called 11-15 s ahead, cleared a second later; the driver: too far to matter).
 */
const SLOW_NEAR_S = 8;
/** Slow cars this close along the lap are one incident (one call per pile-up, driver 2026-11-21). */
const CLUSTER_M = 150;
/** Within this of the player's usual line a car is on it. */
const ON_LINE_M = 2.5;
/** A game yellow with no slow car found waits this long before its own call: the detector usually names it first. */
const SECTOR_ALONE_S = 2;
/** A flag back to green this long ends the yellow, so a flickering yellow is one (episodes flicker for 1-11 s). */
const GREEN_HOLD_S = 10;
/** A spot already called stays the same incident this long after its last slow car, so a pile-up is one call. */
const SPOT_S = 60;
/**
 * The spot of an on-track call is clear once no slow car has been on the track there this long: a car on the edge
 * flickering off and back is not clear (Daytona race 2026-12-10: "Turn 12 clear." as car 34 slid off, the same car
 * called again 0.2 s later as it came back, then two more clears).
 */
const CLEAR_HOLD_S = 1;
/** A car coming back slow (as a stopped car is) is rejoining; one running wide at speed is not (Daytona: 28 calls at 0.7). */
const REJOIN_SHARE = 0.5;
/**
 * A car-off call that must start within this long to end in time is said at once, not held for a straight: a car
 * just gone off close ahead (Le Mans race 2026-12-17, P2 off at the Michelin Chicane under braking).
 */
const OFF_NOW_S = 3;
/** A car rejoining is called within this long of coming back, and only this close: further on it has moved away. */
const REJOIN_S = 3;
const REJOIN_NEAR_S = 6;
/** Cars rejoining at one spot within this long are one call. */
const REJOIN_GROUP_S = 10;
const YELLOW = 1;
const GREEN = 11;

/** A sentence starts with a capital: "sector 1." without a yellow is "Sector 1." (Sebring practice 2026-11-22). */
const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
/** Characters the engineer says a second: "Michelin Chicane. Slow car on track, right, clear of your line." took 3.9 s (the
 * wording before 2026-11-25). */
const SPOKEN_CHARS_PER_S = 16;
/**
 * How long a call about a car `seconds` ahead may wait and still end a second before the car is reached; null when it
 * cannot (the driver passed the car before the call ended, Le Mans 2026-11-24).
 */
const inTime = (text: string, seconds: number): number | null => {
  const wait = seconds - 1 - text.length / SPOKEN_CHARS_PER_S;
  return wait > 0 ? wait : null;
};

/** A place as the incident calls say it, with the shorter name said when the full one would end too late ("Michelin"). */
export interface SpokenPlace { name: string; shortName?: string }

/** Names a lap distance: "Turn 6" from the layout's placed turns; null where none is placed. */
export type TurnNamer = (lapDist: number) => SpokenPlace | null;

/** The place's names, longest first: "Michelin Chicane", then "Michelin". */
const namesOf = (place: SpokenPlace): string[] => [place.name, ...(place.shortName ? [place.shortName] : [])];

/**
 * The first wording, longest first, that ends before the car is reached. Le Mans race 2026-12-17: "Michelin Chicane.
 * Car off right." could not end before P2's crash 2.7 s ahead; the driver: say the short name, but make the call.
 */
const firstInTime = (texts: readonly string[], seconds: number): { text: string; waitSeconds: number } | null => {
  for (const text of texts) {
    const waitSeconds = inTime(text, seconds);
    if (waitSeconds !== null) return { text, waitSeconds };
  }
  return null;
};

interface Incident { cars: CarMotion[]; anchor: CarMotion; lapDist: number; ahead: number }
/** A spot said once: a car off, then back on track or rejoining there, is the same call (Le Mans 2026-11-24 said it 3 times). */
interface Announced { key: string; lapDist: number; where: SpokenPlace; at: number; cleared: boolean; onTrack: boolean; freeSince: number | null }
/**
 * `explained`: a slow car there was its cause, so the yellow is never said alone, even once that car is gone.
 * `spots`: where each car went slow or off in the sector under it; its green is said only while one is ahead.
 */
interface SectorYellow { since: number; greenSince: number | null; called: boolean; explained: boolean; spots: Map<number, number> }

/** Metres between two lap distances, either way round. */
const apart = (a: number, b: number, length: number) => Math.min(aheadOf(a, b, length), aheadOf(b, a, length));

const sideOf = (cars: readonly CarMotion[]): string => {
  const right = cars.filter(motion => motion.car.pathLateral > 0).length;
  return right === cars.length ? 'right' : right === 0 ? 'left' : 'both sides';
};

/**
 * Incidents ahead from every car's motion, said as the plan's Incident ahead calls: where (the turn), what (stopped,
 * slow, off), which side and whether on the player's line; only within 15 s of the player. A car rejoining, the turn
 * clearing after an on-track call, and the game's sector yellow when no car explains it. Keys carry the car and when
 * it stopped, so a pile-up is one call and a car stopped for good is said once.
 */
export class IncidentWatch {
  private announced: Announced[] = [];
  /** Recent rejoin calls: cars coming back together at one spot are one call. */
  private rejoins: Array<{ event: string; lapDist: number; at: number }> = [];
  private readonly yellows: Array<SectorYellow | null> = [null, null, null];

  public reset(): void {
    this.announced = [];
    this.rejoins = [];
    this.yellows.fill(null);
  }

  public calls(track: FieldTrack, sectorFlags: readonly number[], turnAt: TurnNamer, key: (event: string) => string): LiveCall[] {
    const player = track.player;
    if (!player || track.length <= 0) return [];
    const now = track.now;
    this.followFlags(sectorFlags, now);
    if (player.car.inPits || player.car.inGarage) {
      // The yellows said before the stop are over for the player: a sector still yellow at the exit is a new call, and no
      // green comes for one said before it (Daytona race 2026-12-09: "Green, sector 1." on leaving the pits, 129 s after
      // its yellow).
      this.yellows.fill(null);
      return [];
    }
    const where = (lapDist: number): SpokenPlace | null => {
      const sector = track.sectorOf(lapDist);
      return turnAt(lapDist) ?? (sector ? { name: `sector ${sector}` } : null);
    };
    /** The game's yellow over the spot, its sector's index; an incident said with it counts as that yellow's call. */
    const yellowAt = (lapDist: number): number | null => {
      const sector = track.sectorOf(lapDist);
      return sector !== null && sectorFlags[sector - 1] === YELLOW ? sector - 1 : null;
    };
    const calls: LiveCall[] = [];
    for (const incident of this.incidents(track)) {
      const seconds = track.secondsAhead(incident.ahead);
      if (seconds > (incident.cars.every(motion => motion.speed < STOPPED_MS) ? NEAR_S : SLOW_NEAR_S)) continue;
      const place = where(incident.lapDist);
      if (!place) continue;
      const onTrack = incident.cars.filter(motion => motion.offSince === null);
      // Cars just back on are the rejoin call's: said as stopped they would hide it.
      if (onTrack.length > 0 && onTrack.every(motion => motion.rejoinedAt !== null && now - motion.rejoinedAt <= REJOIN_S)) continue;
      // Keyed by the car and where it stands: a car parked for good is said once a run (Daytona 2026-11-05 lap after lap).
      const spotKey = `${incident.anchor.car.id}-${Math.round(incident.anchor.car.lapDist / 50)}`;
      const near = (entry: Announced) => now - entry.at <= SPOT_S && apart(entry.lapDist, incident.lapDist, track.length) <= CLUSTER_M;
      const spot = this.announced.find(entry => !entry.cleared && near(entry));
      if (spot) spot.at = now;
      const event = spot?.key ?? `${onTrack.length > 0 ? 'incident' : 'off'}-${spotKey}`;
      // The game's yellow over the spot leads the call, a car off included (Le Mans race 2026-12-17, driver: "it's
      // still a yellow").
      const yellow = yellowAt(incident.lapDist);
      const head = (name: string) => sentence(`${yellow !== null ? 'Yellow, ' : ''}${name}.`);
      let what: string;
      if (onTrack.length > 0) {
        const stopped = onTrack.every(motion => motion.speed < STOPPED_MS);
        const cars = onTrack.length === 1 ? (stopped ? 'Car stopped' : 'Slow car')
          : `${countWord(onTrack.length)} cars ${stopped ? 'stopped' : 'slow'}`;
        // Short, so it ends well before the car (Sebring race 2026-11-25, driver: "Car stopped on track, left, in your
        // path." and "Slow car on track, right, clear of your line." ran 3.6-3.8 s): "on track" is what the call is (a
        // car off says "off"), and only a car in the path adds a sentence.
        what = `${sentence(cars)}, ${sideOf(onTrack)}.` + (this.inPath(track, onTrack) ? ' In your path.' : '');
        if (spot) spot.onTrack = true;
      } else {
        const count = incident.cars.length;
        what = `${count === 1 ? 'Car' : `${sentence(countWord(count))} cars`} off ${sideOf(incident.cars)}.`;
      }
      // Said so that it ends before the car is reached, shorter when the full call would not, or not at all; a spot
      // already said keeps its key, so the scheduler says it once however the car moves. Short of time, a car on the
      // track keeps its side (it is in the way) and a car off under a yellow keeps the yellow and the place.
      const placed = namesOf(place).map(name => `${head(name)} ${what}`);
      const flagOnly = onTrack.length === 0 && yellow !== null ? namesOf(place).map(head) : [];
      const fit = firstInTime([...placed, ...flagOnly, what], seconds);
      if (!fit) continue;
      const { text, waitSeconds } = fit;
      // Only a yellow said gets its green (Spa race 2026-11-26: an incident call too late to make had marked it, and
      // "Green, sector 3." came for a yellow never heard).
      // Only the spot's first proposal counts: its key's first text is the one said (Le Mans race 2026-12-17, a spot
      // said before its yellow, proposed again under it, gave "Green, sector 1." for a yellow never said).
      const covered = spot || yellow === null || !text.startsWith('Yellow') ? null : this.yellows[yellow];
      if (covered) covered.called = true;
      calls.push({ key: key(event), text, priority: onTrack.length > 0 ? 1 : 2, family: 'incident', waitSeconds,
        ...(onTrack.length === 0 && waitSeconds < OFF_NOW_S ? { immediate: true } : {}) });
      if (!spot) this.announced.push({ key: event, lapDist: incident.lapDist, where: place, at: now, cleared: false, onTrack: onTrack.length > 0, freeSince: null });
    }
    calls.push(...this.rejoining(track, where, key), ...this.cleared(track, key), ...this.sectors(track, sectorFlags, key));
    return calls;
  }

  /** Confirmed slow cars ahead, grouped by lap distance, nearest first. */
  private incidents(track: FieldTrack): Incident[] {
    const player = track.player!;
    const slow = [...track.cars.values()]
      .filter(motion => !motion.car.isPlayer && track.confirmedSlow(motion))
      .map(motion => ({ motion, ahead: aheadOf(player.car.lapDist, motion.car.lapDist, track.length) }))
      .filter(entry => entry.ahead < track.length - 50)
      .sort((a, b) => a.ahead - b.ahead);
    const incidents: Incident[] = [];
    for (const entry of slow) {
      const last = incidents.at(-1);
      if (last && entry.ahead - aheadOf(player.car.lapDist, last.cars.at(-1)!.car.lapDist, track.length) <= CLUSTER_M) {
        last.cars.push(entry.motion);
        if ((entry.motion.slowSince ?? Infinity) < (last.anchor.slowSince ?? Infinity)) last.anchor = entry.motion;
      } else incidents.push({ cars: [entry.motion], anchor: entry.motion, lapDist: entry.motion.car.lapDist, ahead: entry.ahead });
    }
    return incidents;
  }

  /** Whether a car sits within 2.5 m of the player's usual line there; false before the player drove it. */
  private inPath(track: FieldTrack, cars: readonly CarMotion[]): boolean {
    return cars.some(motion => {
      const line = track.playerLineAt(motion.car.lapDist);
      return line !== null && Math.abs(line - motion.car.pathLateral) <= ON_LINE_M;
    });
  }

  private rejoining(track: FieldTrack, where: (lapDist: number) => SpokenPlace | null, key: (event: string) => string): LiveCall[] {
    const calls: LiveCall[] = [];
    for (const motion of track.cars.values()) {
      if (motion.car.isPlayer || motion.rejoinedAt === null || track.now - motion.rejoinedAt > REJOIN_S || motion.offSince !== null) continue;
      const usual = track.fieldSpeedAt(motion.car.lapDist);
      if (usual !== null && motion.speed >= usual * REJOIN_SHARE) continue;
      const ahead = aheadOf(track.player!.car.lapDist, motion.car.lapDist, track.length);
      const place = where(motion.car.lapDist);
      if (!place || ahead > track.length - 50 || track.secondsAhead(ahead) > REJOIN_NEAR_S) continue;
      // A car already said at this spot (off, slow, stopped) is not said again as it rejoins.
      if (this.announced.some(entry => track.now - entry.at <= SPOT_S && apart(entry.lapDist, motion.car.lapDist, track.length) <= CLUSTER_M)) continue;
      this.rejoins = this.rejoins.filter(entry => track.now - entry.at <= REJOIN_GROUP_S);
      let group = this.rejoins.find(entry => apart(entry.lapDist, motion.car.lapDist, track.length) <= CLUSTER_M);
      if (!group) {
        group = { event: `rejoin-${motion.car.id}-${Math.round(motion.rejoinedAt)}`, lapDist: motion.car.lapDist, at: track.now };
        this.rejoins.push(group);
      }
      const fit = firstInTime([...namesOf(place).map(name => `${sentence(name)}. Car rejoining, careful.`), 'Car rejoining, careful.'],
        track.secondsAhead(ahead));
      if (fit && !calls.some(call => call.key === key(group.event))) {
        calls.push({ key: key(group.event), text: fit.text, priority: 1, family: 'incident', waitSeconds: fit.waitSeconds });
      }
    }
    return calls;
  }

  /** "Turn 6 clear." once the cars of an on-track call moved away, while the spot is still ahead within 15 s. */
  private cleared(track: FieldTrack, key: (event: string) => string): LiveCall[] {
    const player = track.player!;
    const calls: LiveCall[] = [];
    // A spot the player passed is done: "clear" belongs to the approach the call was made on.
    this.announced = this.announced.filter(entry => track.now - entry.at < 180
      && aheadOf(player.car.lapDist, entry.lapDist, track.length) < track.length / 2);
    for (const entry of this.announced) {
      // Only a car said on track gets its "clear": a car off was never in the way.
      if (!entry.onTrack) continue;
      const ahead = aheadOf(player.car.lapDist, entry.lapDist, track.length);
      if (track.secondsAhead(ahead) > NEAR_S) continue;
      // A car slow there still holds the spot once it slides off: Indianapolis race 2026-12-20, "Turn 4. Slow car,
      // right. In your path.", "Turn 4 clear." and "Turn 4. Car off right." in 1.4 s for one car going off slowly.
      const blocked = [...track.cars.values()].some(motion => !motion.car.isPlayer && motion.slowSince !== null
        && apart(entry.lapDist, motion.car.lapDist, track.length) <= CLUSTER_M);
      if (blocked) { entry.freeSince = null; continue; }
      entry.freeSince ??= track.now;
      if (track.now - entry.freeSince < CLEAR_HOLD_S) continue;
      // Driver 2026-12-01: "the clear is important if forward to me, in the back we can drop it": said only if it ends
      // before the player reaches the spot; otherwise unset, and the spot is dropped once the player passes it.
      const fit = firstInTime(namesOf(entry.where).map(name => `${sentence(name)} clear.`), track.secondsAhead(ahead));
      if (!fit) continue;
      entry.cleared = true;
      calls.push({ key: key(`clear-${entry.key}`), text: fit.text, priority: 2, family: 'incident', immediate: true, waitSeconds: fit.waitSeconds });
    }
    return calls;
  }

  private followFlags(flags: readonly number[], now: number): void {
    for (let index = 0; index < 3; index += 1) {
      const yellow = this.yellows[index];
      if (flags[index] === YELLOW) {
        if (!yellow) this.yellows[index] = { since: now, greenSince: null, called: false, explained: false, spots: new Map() };
        else yellow.greenSince = null;
      } else if (yellow && flags[index] === GREEN) {
        yellow.greenSince ??= now;
      }
    }
  }

  /**
   * The game's sector yellow when no slow car explains it, by the sector's distance; "Green, sector 2." once a
   * yellow that was called holds green, while the trouble is still ahead: a green for a sector already driven through
   * says nothing (Spa race 2026-11-26, driver: greens behind me).
   */
  private sectors(track: FieldTrack, flags: readonly number[], key: (event: string) => string): LiveCall[] {
    const calls: LiveCall[] = [];
    const player = track.player!;
    const starts = [0, ...track.sectorStart];
    for (let index = 0; index < 3; index += 1) {
      const yellow = this.yellows[index];
      if (!yellow || !Number.isFinite(starts[index])) continue;
      const sector = index + 1;
      if (yellow.greenSince !== null && track.now - yellow.greenSince >= GREEN_HOLD_S) {
        const green = yellow.called ? this.greenInTime(track, yellow, starts[index], sector) : null;
        if (green) calls.push({ key: key(`green-${sector}-${Math.round(yellow.since)}`), text: green.text, priority: 2, family: 'incident', waitSeconds: green.waitSeconds });
        if (track.now - yellow.greenSince > 30) this.yellows[index] = null;
        continue;
      }
      if (flags[index] !== YELLOW) continue;
      // Le Mans race 2026-12-17: P2 crashed in sector 2 as the yellow came; when the game took the car away 30 s later,
      // the yellow, no longer explained, was said as "Yellow, sector 2." long after the player had passed the crash.
      // A car off explains it too, slow or not: Le Mans races 2026-12-17, "Yellow, sector 2." and "Yellow, sector 3." for
      // cars gone off at speed behind the player, nothing in sight ahead (driver: no call I would need).
      for (const motion of track.cars.values()) {
        if (motion.car.isPlayer || motion.pitRoad || (motion.slowSince === null && motion.offSince === null)) continue;
        // Where the car first went slow or off: a car coming back on slow would carry the spot up the road (Indianapolis
        // race 2026-12-20, "Green, sector 3." 175 m past the car off, as it drove on ahead of the player).
        if (!yellow.spots.has(motion.car.id) && track.sectorOf(motion.car.lapDist) === sector) yellow.spots.set(motion.car.id, motion.car.lapDist);
      }
      if (track.now - yellow.since < SECTOR_ALONE_S) continue;
      yellow.explained ||= yellow.spots.size > 0;
      if (yellow.explained) continue;
      const inSector = track.sectorOf(player.car.lapDist) === sector;
      const near = inSector || track.secondsAhead(aheadOf(player.car.lapDist, starts[index], track.length)) <= NEAR_S;
      if (!near) continue;
      yellow.called = true;
      calls.push({ key: key(`sector-${sector}-${Math.round(yellow.since)}`), text: `Yellow, sector ${sector}.`, priority: 1, family: 'incident' });
    }
    return calls;
  }

  /**
   * "Green, sector 2." only while the trouble is ahead, ending before it: the nearest spot of the yellow within 15 s,
   * else, with no spot known, the sector while the player is in it or reaches it within 15 s. Indianapolis race
   * 2026-12-20: five of eight greens came 175-850 m past the car off that the yellow had been said for (driver: green
   * flags behind me).
   */
  private greenInTime(track: FieldTrack, yellow: SectorYellow, start: number, sector: number): { text: string; waitSeconds: number } | null {
    const player = track.player!;
    const text = `Green, sector ${sector}.`;
    if (yellow.spots.size === 0) {
      const inSector = track.sectorOf(player.car.lapDist) === sector;
      return inSector || track.secondsAhead(aheadOf(player.car.lapDist, start, track.length)) <= NEAR_S ? { text, waitSeconds: 20 } : null;
    }
    const ahead = Math.min(...[...yellow.spots.values()].map(lapDist => aheadOf(player.car.lapDist, lapDist, track.length)));
    if (ahead > track.length / 2) return null;
    const seconds = track.secondsAhead(ahead);
    return seconds > NEAR_S ? null : firstInTime([text], seconds);
  }
}
