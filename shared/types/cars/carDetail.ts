import type { CarClassPace, CarSummary } from './carsOverview.js';

/** One fact the package's vehicle catalog states for the car, written with its unit ("4.69 m", "0–200 kW"). */
export interface CarFact {
  label: string;
  value: string;
  /** What the value is, when the label alone does not say it. */
  hint?: string;
}

/**
 * The driver's class best on a layout: the fastest best lap there in any car of the class, any condition, ties to the
 * earlier session (the rule of `CarSummary.records` and the gold personal best).
 */
export interface CarClassBest {
  lapTime: number;
  /** The car that holds it. */
  car: string;
  sessionId: string;
  /** This car holds it: the layout is one of the car's `records`. */
  isThisCar: boolean;
}

/** One circuit layout driven in the car. */
export interface CarCircuit {
  /** `unknown` for a track the definitions do not know: venue and course tell those apart. */
  layoutKey: string;
  trackVenue: string;
  trackCourse: string;
  /** The layout's display name (the track page's path). */
  track: string;
  laps: number;
  /** Sessions with at least one lap. */
  sessions: number;
  lastDrivenTimestamp: number;
  /** The car's fastest session best lap there, any condition: the basis of the class best. */
  best: { lapTime: number; sessionId: string } | null;
  /** The car's best benchmark-rated dry lap there as a percentage of the target; null when none is rated. */
  bestPacePercentage: number | null;
  classBest: CarClassBest | null;
  /** Seconds from the class best to the car's best (0 when it holds or ties it); null without a best lap. */
  gapToClassBest: number | null;
}

/** A session with laps in the car. */
export interface CarSession {
  id: string;
  timestamp: number;
  sessionType: string;
  sessionName: string;
  trackVenue: string;
  trackCourse: string;
  layoutKey: string;
  track: string;
  /** The driver's best lap of the session; null with no timed lap. */
  bestLapTime: number | null;
}

/** `/api/cars/:id`: one car of the list, all seasons together, with the driver's numbers in it. */
export interface CarDetail {
  revision: string;
  /** `carModelId(carClass, model)`. */
  id: string;
  /** The car's figures exactly as the car list shows them. */
  car: CarSummary;
  /** What the package's vehicle catalog states for the car; empty with no package or nothing stated. */
  facts: CarFact[];
  /** Cars of the car's class the driver has laps in, this one included; the circuits table compares against the class only when it is more than one. */
  classCarsDriven: number;
  /** The car's benchmark pace through time, by the class level's rule for this car alone; null with no rated lap. */
  pace: CarClassPace | null;
  /** Rated layouts first, strongest (lowest percentage) first; then the unrated ones, most laps first. */
  circuits: CarCircuit[];
  /** The last twelve sessions with laps in the car, newest first. */
  latestSessions: CarSession[];
}
