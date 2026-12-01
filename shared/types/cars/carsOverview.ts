/** One car of the game with the player's totals in it; a car never driven has zero laps and no last drive. */
export interface CarSummary {
  /** The public model name, the same as a session's `carType`. */
  model: string;
  carClass: string;
  /** Sessions with at least one lap. */
  sessions: number;
  laps: number;
  km: number;
  /** Circuit layouts driven. */
  layouts: number;
  lastDrivenTimestamp: number | null;
  /** The car's best benchmark-rated dry lap on any circuit; null with no rated lap. */
  bestPace: CarPaceLap | null;
  /**
   * The car's benchmark pace level: the dashboard's average benchmark pace (`averageQualifiedBenchmarkPace`) over its
   * rated dry sessions, for this car alone. A layout counts with `MIN_BENCHMARK_PACE_SESSIONS` or more rated sessions
   * in the car; null when none does.
   */
  paceLevel: number | null;
  /**
   * Circuit layouts on which this car holds the driver's personal record in its class: the fastest best lap of the
   * layout in any car of the class, any condition (the site's gold personal best). Ties go to the earlier session.
   */
  records: number;
}

/** A class with its cars: driven ones first by laps, then the others by name. */
export interface CarClassGroup {
  carClass: string;
  carsDriven: number;
  sessions: number;
  laps: number;
  km: number;
  cars: CarSummary[];
}

/** A benchmark-rated dry lap: the best of a session, of a driving day in one class, of a circuit or of a car. */
export interface CarPaceLap {
  sessionId: string;
  /** Lap time as a percentage of the layout's benchmark target (100 = the target). */
  percentage: number;
  lapTime: number;
  /** The layout's display name. */
  track: string;
  /** The rated layout (always a known one: a rating needs its benchmark), for its short name. */
  layoutKey: string;
  car: string;
}

export interface CarPaceDay {
  /** `YYYY/MM/DD`. */
  day: string;
  /** Rated sessions that day. */
  sessions: number;
  best: CarPaceLap;
  /**
   * The class's pace level after this day: the average, over the circuits with enough rated sessions so far, of the
   * best percentage on each. Null until one circuit has enough.
   */
  level: number | null;
}

/** One rated session of a class. */
export interface CarPaceSession {
  /** The session's start, in ms. */
  timestamp: number;
  /** The session's best rated lap. */
  best: CarPaceLap;
  /** The class's pace level after this session, by the day's rule; after a day's last session it is that day's level. */
  level: number | null;
}

/** A circuit layout counted in a class's level, with the class's best rated lap there. */
export interface CarClassCircuit {
  /** Rated sessions of the class on the layout. */
  sessions: number;
  /** The class's best rated lap on the layout: `track` is its display name, `percentage` its figure. */
  best: CarPaceLap;
  trackVenue: string;
  trackCourse: string;
}

/** A class's benchmark pace over time: one entry per day with a rated session, and one per rated session. */
export interface CarClassPace {
  carClass: string;
  /** The level after the last day; the dashboard's average benchmark pace, for this class alone. */
  level: number | null;
  /**
   * The layouts counted in `level` (`MIN_BENCHMARK_PACE_SESSIONS` or more rated sessions), strongest first: lowest
   * percentage, ties by track name.
   */
  circuits: CarClassCircuit[];
  days: CarPaceDay[];
  /** The rated sessions in time order (ties by session id). */
  sessions: CarPaceSession[];
}

/** A class of the game with the player's totals in it, whatever class the page shows. */
export interface CarClassShare {
  carClass: string;
  /** Cars of the class. */
  cars: number;
  carsDriven: number;
  sessions: number;
  laps: number;
  km: number;
}

export interface CarsTotals {
  cars: number;
  carsDriven: number;
  sessions: number;
  laps: number;
  km: number;
}

/** `/api/cars`: the car list with its usage dashboard, for one class or all. */
export interface CarsOverview {
  revision: string;
  totals: CarsTotals;
  /** Most driven class first. */
  classes: CarClassGroup[];
  /** Every class of the game (the safety car aside), for any class filter: most laps first, then the selector's order. */
  classSplit: CarClassShare[];
  pace: CarClassPace[];
}
