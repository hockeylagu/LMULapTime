import { useSyncExternalStore } from 'react';
import { storedSetting } from '../../../../utils/storedSetting.js';
import { AVAILABLE_TELEMETRY_CHANNELS, type TelemetryChannelId } from '../../telemetry/presets/telemetryPresets.js';

/** The fullscreen dock's trace: a chart channel, or throttle and brake together. */
export type DockChannel = TelemetryChannelId | 'pedals';

/**
 * The dock's channel, remembered and shared: the 2D and 3D docks show the same trace, and the 3D view's curtain stands the one
 * picked here (`Replay3DView.tsx`).
 */
export const dockChannelSetting = storedSetting<DockChannel>('lmu-map-trace-channel-v1', saved =>
  saved === 'pedals' || AVAILABLE_TELEMETRY_CHANNELS.some(channel => channel.id === saved) ? saved as DockChannel : 'speed');

/** The channel the dock shows: delta needs a comparison lap, so speed shows without one (the pick stays for the next compare). */
export const shownDockChannel = (channel: DockChannel, hasBaseline: boolean): DockChannel => (channel === 'delta' && !hasBaseline ? 'speed' : channel);

/**
 * Whether the 3D view stands the channel as curtains in place of the racing line: the dock's 3D trace button, the Line menu and a
 * chart's title set it, remembered. Chart titles offer it only while a 3D view is open (`openTraceView`).
 */
export const traceShownSetting = storedSetting('lmu-3d-trace-shown-v1', saved => saved === 'true');

const viewListeners = new Set<() => void>();
let openViews = 0;
const notifyViews = () => viewListeners.forEach(listener => listener());

/** A 3D view is open while the returned close has not run. */
export function openTraceView(): () => void {
  openViews++;
  notifyViews();
  return () => { openViews--; notifyViews(); };
}

const subscribeViews = (listener: () => void) => {
  viewListeners.add(listener);
  return () => { viewListeners.delete(listener); };
};

export function useTraceViewOpen(): boolean {
  return useSyncExternalStore(subscribeViews, () => openViews > 0);
}

/** Stands a channel as the 3D trace, or turns the trace off when it is the one shown. */
export function toggleTraceChannel(channel: DockChannel): void {
  if (traceShownSetting.get() && dockChannelSetting.get() === channel) { traceShownSetting.set(false); return; }
  dockChannelSetting.set(channel);
  traceShownSetting.set(true);
}
