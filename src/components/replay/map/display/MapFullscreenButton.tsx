import React, { useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { useMapFullscreenFocus } from '../useMapFullscreenFocus.js';
import { mapControlClass } from '../MapControlsOverlay.js';

export interface MapFullscreenButtonProps {
  isExpanded?: boolean;
  onToggleExpanded?: (expanded: boolean) => void;
}

/**
 * Expands the map (its `data-replay-surface="map"` container) over the whole window; Escape or the button
 * restores it. A window overlay rather than the Fullscreen API, which embedded browsers can refuse.
 */
export const MapFullscreenButton: React.FC<MapFullscreenButtonProps> = ({
  isExpanded: controlledExpanded,
  onToggleExpanded,
}) => {
  const [uncontrolledActive, setUncontrolledActive] = useState(false);
  const isControlled = controlledExpanded !== undefined;
  const active = isControlled ? controlledExpanded : uncontrolledActive;
  const buttonRef = useRef<HTMLButtonElement>(null);

  useMapFullscreenFocus(active, buttonRef, () => {
    if (isControlled) onToggleExpanded?.(false);
    else setUncontrolledActive(false);
  });

  const toggle = () => {
    if (isControlled) {
      onToggleExpanded?.(!active);
    } else {
      setUncontrolledActive(value => !value);
    }
  };

  const label = active ? 'Exit full screen (Esc)' : 'Full screen map';
  return <button ref={buttonRef} type="button" onClick={toggle} aria-label={label}
    aria-pressed={active} aria-keyshortcuts="M" title={active ? 'Exit full screen (M / Esc)' : 'Full screen map (M)'}
    className={mapControlClass()}>
    {active ? <X className="w-4 h-4" /> : <Maximize2 className="w-3.5 h-3.5" />}
  </button>;
};
