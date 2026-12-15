import { useEffect, useState } from 'react';
import { apiErrorMessage } from '../../../api/apiClient.js';
import { fetchSequenceMaps, regenerateSequenceMaps, sequenceMapsChanged } from '../../../api/cornerApi.js';
import { useRequest } from '../../../api/useRequest.js';
import type { SettingsFeedback } from '../SettingsPanel.js';

/** How often the list is read again while maps rebuild. */
const POLL_MS = 2000;

/** The sequence maps, reloaded while maps rebuild, and the action that rebuilds one or several (one after another). */
export function useSequenceMaps() {
  const maps = useRequest({}, (_request, signal) => fetchSequenceMaps(signal), { keepPrevious: true });
  const [feedback, setFeedback] = useState<SettingsFeedback | null>(null);
  const regenerating = maps.data?.regenerating ?? null;
  const { reload } = maps;
  // How many maps the rebuild under way was asked for; 0 when none runs. Once the list names none, it is done (or failed).
  const [asked, setAsked] = useState(0);
  // Rebuilds finished on this page, to tell the views their maps may have changed.
  const [finished, setFinished] = useState(0);
  if (!regenerating && asked > 0 && maps.data && !maps.loading) {
    const failed = maps.data.failed;
    setAsked(0);
    setFinished(count => count + 1);
    setFeedback(failed
      ? { tone: 'error', text: `The map could not be rebuilt: ${failed.error}` }
      : asked === 1 ? { tone: 'ok', text: 'Map rebuilt, and the corner times of every replay on its track with it' }
      : { tone: 'ok', text: `${asked} maps rebuilt, and the corner times of every replay on their tracks with them` });
  }

  // The lap view and the corner card read the new maps' corners and passes from now on.
  useEffect(() => {
    if (finished > 0) sequenceMapsChanged();
  }, [finished]);

  useEffect(() => {
    if (!regenerating) return;
    const timer = setTimeout(reload, POLL_MS);
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- each new list starts the next poll while maps rebuild
  }, [regenerating, maps.data, reload]);

  /** Rebuilds the maps ("layoutKey|carClass") one after another. */
  const regenerate = async (keys: readonly string[]) => {
    setFeedback(null);
    try {
      await regenerateSequenceMaps(keys.map(key => {
        const [layoutKey, carClass] = key.split('|');
        return { layoutKey, carClass };
      }));
      setAsked(keys.length);
    } catch (error) {
      setFeedback({ tone: 'error', text: apiErrorMessage(error, 'Could not rebuild the map') });
    }
    reload();
  };

  return { ...maps, regenerating, regenerate, feedback };
}
