import type { DataPluginStatus } from '../types/dataPlugin.js';

/**
 * Why the parts named by `subject` (plural: "Corner times") are missing, when the optional track data package is not
 * loaded; null when it is, or while its state is unknown.
 */
export function trackDataGap(state: DataPluginStatus['state'] | undefined, subject: string): string | null {
  switch (state) {
    case 'absent': return `${subject} need the optional track data package, which is not installed.`;
    case 'invalid': return `${subject} need the track data package, and the one set up here could not be loaded.`;
    case 'ready':
    case undefined: return null;
  }
}
