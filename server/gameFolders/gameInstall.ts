import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_STEAM = 'C:\\Program Files (x86)\\Steam';
const GAME_IN_LIBRARY = ['steamapps', 'common', 'Le Mans Ultimate'] as const;
const USER_DATA = 'UserData';
/** The game makes these in `UserData` on its first start; one is enough to know the folder is the game's. */
const GAME_MADE = ['player', 'Log', 'Replays'];

/** The app's four folders: where the game writes results, replays, telemetry and car setups. */
export interface GameFolders {
  resultsDir: string;
  replaysDir: string;
  telemetryDir: string;
  settingsDir: string;
}

export function foldersOf(userData: string): GameFolders {
  return {
    resultsDir: path.join(userData, 'LOG', 'Results'),
    replaysDir: path.join(userData, 'Replays'),
    telemetryDir: path.join(userData, 'Telemetry'),
    settingsDir: path.join(userData, 'player', 'Settings'),
  };
}

const isUserData = (folder: string): boolean =>
  path.basename(folder).toLowerCase() === USER_DATA.toLowerCase() && GAME_MADE.some(name => fs.existsSync(path.join(folder, name)));

/** The game's `UserData` a chosen folder means: itself, one it is inside, the game's folder, or a Steam library's; null when it is none of them. */
export function userDataFrom(folder: string): string | null {
  for (let at = folder; ; at = path.dirname(at)) {
    if (isUserData(at)) return at;
    if (path.dirname(at) === at) break;
  }
  return [path.join(folder, USER_DATA), path.join(folder, ...GAME_IN_LIBRARY, USER_DATA)].find(isUserData) ?? null;
}

/** The library folders Steam lists in `libraryfolders.vdf` (its own folder is one of them). */
export function parseLibraryFolders(vdf: string): string[] {
  return [...vdf.matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)].map(([, value]) => value.replace(/\\(.)/g, '$1'));
}

function steamFromRegistry(): string | null {
  if (process.platform !== 'win32') return null;
  try {
    const output = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
      { encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
    const found = /SteamPath\s+REG_SZ\s+(.+)/.exec(output)?.[1].trim();
    return found ? path.normalize(found) : null;
  } catch { return null; /* Steam was never installed for this user. */ }
}

function libraryUserData(steam: string): string | null {
  let libraries: string[] = [];
  try { libraries = parseLibraryFolders(fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8')); }
  catch { /* No list: Steam's own folder is still a library. */ }
  return [steam, ...libraries].map(library => path.join(library, ...GAME_IN_LIBRARY, USER_DATA)).find(isUserData) ?? null;
}

/** The game's folders in whichever Steam library holds it; Steam's default location when the game is not found. */
export function detectGameFolders(defaultSteam = DEFAULT_STEAM, registrySteam: () => string | null = steamFromRegistry): GameFolders {
  let userData = libraryUserData(defaultSteam);
  if (!userData) {
    const steam = registrySteam();
    userData = steam && libraryUserData(steam);
  }
  return foldersOf(userData ?? path.join(defaultSteam, ...GAME_IN_LIBRARY, USER_DATA));
}
