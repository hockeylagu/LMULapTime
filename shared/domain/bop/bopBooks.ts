import book141 from './books/1.4.1.json' with { type: 'json' };
import book142 from './books/1.4.2.json' with { type: 'json' };
import book143 from './books/1.4.3.json' with { type: 'json' };
import book15 from './books/1.5.json' with { type: 'json' };
import book1502 from './books/1.5.0.2.json' with { type: 'json' };

/** One car of one class on one track in an LMU Balance of Performance book; `car` is the app's car id (`carModelId`). */
export type BopCarRow = BopHyperRow | BopGt3Row | BopGteRow | BopLmp2Row | BopLmp3Row;

export interface BopHyperRow {
  class: 'Hyper';
  car: string;
  /** The Peugeot 9x8's two generations share one app car: '9x8' or '9x8 Evo'. */
  variant?: string;
  minWeightKg: number;
  powerStage1Kw: number;
  stage1EndKph: number;
  stage2StartKph: number;
  powerStage2Kw: number;
  /** Null: no hybrid. */
  deployMinKph: number | null;
  /** What 100 % virtual energy is worth. */
  stintEnergyMJ: number;
  dockingSeconds: number;
}

export interface BopGt3Row {
  class: 'GT3';
  car: string;
  minWeightKg: number;
  powerStage1Pct: number;
  stage1EndKph: number;
  stage2StartKph: number;
  powerStage2Pct: number;
  stintEnergyMJ: number;
  rearWingMinDeg: number;
  rearWingMaxDeg: number;
  minRideHeightMm: number;
}

export interface BopGteRow {
  class: 'GTE';
  car: string;
  minWeightKg: number;
  powerPct: number;
  fuelTankL: number;
  refuelLitresPerSecond: number;
}

export interface BopLmp2Row {
  class: 'LMP2';
  car: string;
  minWeightKg: number;
  power: 'Base' | 'Reduced';
  maxRpm: number;
  fuelTankL: number;
}

export interface BopLmp3Row {
  class: 'LMP3';
  car: string;
  minWeightKg: number;
}

export interface BopTrack {
  name: string;
  /** The app's layouts the book's track covers (`circuitDefinitions.ts`). */
  layoutKeys: string[];
  dryHypercarCompounds: string[] | null;
  ambientCorrection: number | null;
  cars: BopCarRow[];
}

export interface BopBook {
  version: string;
  /** The day it applies from, YYYY-MM-DD. */
  date: string;
  tracks: BopTrack[];
}

/**
 * LMU's public BoP books (the help centre's "Balance of Performance Books"), oldest first. Each is the JSON
 * `tools/release/readBopBook.mjs` reads from the PDF; a new book is one more file and one more import here.
 */
export const BOP_BOOKS: readonly BopBook[] = ([book141, book142, book143, book15, book1502] as BopBook[])
  .sort((a, b) => a.date.localeCompare(b.date));

/**
 * The newest book dated on or before the UTC calendar day of `epochMs` (not the driver's local day: a race late in
 * the evening west of UTC can fall on the next book's day), or null before the first book.
 */
export function bopBookAt(epochMs: number): BopBook | null {
  const day = new Date(epochMs).toISOString().slice(0, 10);
  let found: BopBook | null = null;
  for (const book of BOP_BOOKS) if (book.date <= day) found = book;
  return found;
}

/** The book's track that covers a layout, or null. */
export function bopTrack(book: BopBook, layoutKey: string): BopTrack | null {
  return book.tracks.find(track => track.layoutKeys.includes(layoutKey)) ?? null;
}

/** A car's rows on a layout: none when the book does not list it there, two for the Peugeot 9x8 (`variant`). */
export function bopCarRows(book: BopBook, layoutKey: string, carId: string): BopCarRow[] {
  return bopTrack(book, layoutKey)?.cars.filter(row => row.car === carId) ?? [];
}

/**
 * The MJ that 100 % virtual energy is worth for a car on a layout, or null: a layout or car the book does not list,
 * a fuel class (no stint energy) or more than one row (the Peugeot 9x8: which generation is unknown).
 */
export function bopStintEnergyMJ(book: BopBook, layoutKey: string, carId: string): number | null {
  const rows = bopCarRows(book, layoutKey, carId);
  if (rows.length !== 1) return null;
  const row = rows[0];
  return row.class === 'Hyper' || row.class === 'GT3' ? row.stintEnergyMJ : null;
}
