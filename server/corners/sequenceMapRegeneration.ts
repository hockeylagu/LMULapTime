import type { SequenceMapsResponse } from '../../shared/types/corners/sequenceMaps.js';
import { queueCornerWork, refreshLayoutSequencePasses, refreshSequenceMaps, type SequenceMapStore } from './sequenceMapService.js';

export interface SequenceMapRef { layoutKey: string; carClass: string }

/**
 * Settings' map regeneration: one map or several ("Rebuild all") rebuilt one after another in the background, each
 * re-reading the class's fastest laps, then rebuilding the layout's sequence passes. One run at a time; a failure stops
 * the rest and stays reported until the next run starts.
 */
export class SequenceMapRegeneration {
  private regenerating: string | null = null;
  private failed: SequenceMapsResponse['failed'] = null;

  public constructor(private readonly store: SequenceMapStore) {}

  /** The map rebuilding now (`layoutKey|carClass`), and the last run's failure. */
  public state(): Pick<SequenceMapsResponse, 'regenerating' | 'failed'> {
    return { regenerating: this.regenerating, failed: this.failed };
  }

  /** Starts rebuilding `maps` (at least one) and returns the first; null, starting nothing, while a run is going. */
  public start(maps: readonly SequenceMapRef[]): string | null {
    if (this.regenerating || maps.length === 0) return null;
    this.regenerating = `${maps[0].layoutKey}|${maps[0].carClass}`;
    this.failed = null;
    void this.run(maps);
    return this.regenerating;
  }

  private async run(maps: readonly SequenceMapRef[]): Promise<void> {
    for (const { layoutKey, carClass } of maps) {
      const map = `${layoutKey}|${carClass}`;
      this.regenerating = map;
      try {
        // Queued with ingestion's corner work, so a scan started meanwhile never builds on a map being replaced.
        // oxlint-disable-next-line eslint/no-await-in-loop -- One map at a time, as a single rebuild runs.
        await queueCornerWork(async () => {
          await refreshSequenceMaps(this.store, layoutKey, [carClass], { remap: true });
          await refreshLayoutSequencePasses(this.store, layoutKey);
        });
      } catch (error) {
        console.error(`Sequence map ${layoutKey} ${carClass} failed to regenerate:`, error);
        this.failed = { map, error: error instanceof Error ? error.message : String(error) };
        break;
      }
    }
    this.regenerating = null;
  }
}
