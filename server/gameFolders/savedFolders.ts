import type { GameFolders } from './gameInstall.js';

/** `clearSessions` keeps the keys under this prefix (`dbSessionStore.ts`). */
const KEYS = {
  resultsDir: 'folder_choice_results',
  replaysDir: 'folder_choice_replays',
  telemetryDir: 'folder_choice_telemetry',
  settingsDir: 'folder_choice_settings',
} as const satisfies Record<keyof GameFolders, string>;
const PLAYER_KEY = 'folder_choice_player';
const FIELDS = Object.keys(KEYS) as Array<keyof GameFolders>;

interface MetadataStore {
  getMetadata(key: string): string | null;
  setMetadata(key: string, value: string): void;
}

/** The folders to start with: each one chosen in the app, else the detected one. */
export function startupFolders(store: MetadataStore, detected: GameFolders): GameFolders {
  const folders = { ...detected };
  for (const field of FIELDS) folders[field] = store.getMetadata(KEYS[field]) || detected[field];
  return folders;
}

/** Keeps the folders that differ from the detected ones: the others keep following the game if it moves to another library. */
export function saveFolders(store: MetadataStore, folders: GameFolders, detected: GameFolders): void {
  for (const field of FIELDS) store.setMetadata(KEYS[field], folders[field] === detected[field] ? '' : folders[field]);
}

/** The driver name typed in Settings; null while the game's own is used. */
export function savedPlayerName(store: MetadataStore): string | null {
  return store.getMetadata(PLAYER_KEY) || null;
}

export function savePlayerName(store: MetadataStore, name: string, detected: string): void {
  store.setMetadata(PLAYER_KEY, name === detected ? '' : name);
}
