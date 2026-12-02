import fs from 'node:fs';
import path from 'node:path';
import { parseSvm, svmCar, type SetupLines, type SvmCar } from './svmReader.js';

/** One game setup file of the settings folder, read; `symmetric` is `[GENERAL] Symmetric`, false without the line. */
export interface SetupFile extends SetupLines {
  /** The settings subfolder, as the game names it (a track's folder). */
  folder: string;
  /** The file name without `.svm`. */
  name: string;
  /** Last write (epoch ms). */
  savedTimestamp: number;
  notes: string;
  /** Null when the file names no car of the list. */
  car: SvmCar | null;
}

interface CacheEntry { mtimeMs: number; size: number; file: SetupFile | null; }

/** Read files by path, with the write time and size they were read at; null for a file that could not be read. */
const cache = new Map<string, CacheEntry>();

/**
 * Every `.svm` file one level under the settings folder (`<folder>/<name>.svm`), read once per write time and size; a
 * file that is gone leaves the cache. A missing folder lists nothing; a file that cannot be read is left out and
 * logged once until it changes.
 */
export async function listSetupFiles(settingsDir: string): Promise<SetupFile[]> {
  const folders = (await readFolder(settingsDir)).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const found = (await Promise.all(folders.map(async folder => (await readFolder(path.join(settingsDir, folder)))
    .filter(entry => entry.isFile() && path.extname(entry.name).toLowerCase() === '.svm')
    .map(entry => ({ folder, name: path.basename(entry.name, path.extname(entry.name)), filePath: path.join(settingsDir, folder, entry.name) })))))
    .flat();
  const seen = new Set(found.map(entry => entry.filePath));
  for (const filePath of cache.keys()) if (!seen.has(filePath)) cache.delete(filePath);
  const files = await Promise.all(found.map(entry => readSetupFile(entry.filePath, entry.folder, entry.name)));
  return files.filter((file): file is SetupFile => file !== null);
}

async function readFolder(dir: string): Promise<fs.Dirent[]> {
  try { return await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return []; }
}

async function readSetupFile(filePath: string, folder: string, name: string): Promise<SetupFile | null> {
  let stat: fs.Stats;
  try { stat = await fs.promises.stat(filePath); } catch { return null; }
  const cached = cache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.file;
  let file: SetupFile | null = null;
  try {
    const parsed = parseSvm(await fs.promises.readFile(filePath, 'utf8'));
    file = { folder, name, savedTimestamp: Math.round(stat.mtimeMs), notes: parsed.notes, symmetric: parsed.symmetric ?? false,
      car: svmCar(parsed), settings: parsed.settings };
  } catch (error) {
    console.warn(`[Setups] Cannot read ${filePath}:`, error instanceof Error ? error.message : error);
  }
  cache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, file });
  return file;
}

/** The files of one car. */
export function carSetupFiles(files: readonly SetupFile[], car: SvmCar): SetupFile[] {
  return files.filter(file => file.car?.carClass === car.carClass && file.car.model === car.model);
}
