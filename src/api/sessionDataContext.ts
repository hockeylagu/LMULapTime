import { createContext, useContext } from 'react';
import type { DataPluginStatus } from '../../shared/types/dataPlugin.js';
import type { ScanStatus } from '../../shared/types/index.js';

export interface SessionData {
  revision: number;
  scan: ScanStatus | null;
  /** Whether the optional track data package is loaded (`useTrackDataGap`); absent until the server says. */
  packageState?: DataPluginStatus['state'];
}

/** Shared freshness and processing state for pages with their own data requests. */
export const SessionDataContext = createContext<SessionData>({ revision: 0, scan: null });
export const useSessionDataContext = () => useContext(SessionDataContext);
