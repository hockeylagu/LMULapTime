import { useState } from 'react';
import { folderPathProblem, normalizeFolderPath } from '../../../shared/domain/folderPath.js';
import { apiErrorMessage, postJson } from '../../api/apiClient.js';

/** Saves the game's folder; the server sets the results, replays, telemetry and setups folders from it and scans them. */
export function useGameFolder(onSaved: () => void) {
  const [folder, setFolderState] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (): Promise<void> => {
    if (saving) return;
    const normalized = normalizeFolderPath(folder);
    const problem = normalized ? folderPathProblem(normalized) : 'Enter the folder Le Mans Ultimate is installed in.';
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      await postJson('/api/settings/game-folder', { folder: normalized });
      onSaved();
    } catch (failure: unknown) {
      setError(apiErrorMessage(failure, 'The folder could not be saved.'));
    } finally {
      setSaving(false);
    }
  };
  return { folder, setFolder: (value: string) => { setFolderState(value); setError(null); }, error, saving, save };
}
