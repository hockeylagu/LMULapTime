import React from 'react';
import { Plus, Minus, RotateCcw, Crosshair, LocateFixed } from 'lucide-react';
import { FOCUS_RING } from '../../common/buttonStyles.js';

/** A map control: a 28px square over the map, muted until hovered or open; `on` fills it with the accent (a mode that is on). */
export const mapControlClass = (on = false): string => `w-7 h-7 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
  on ? 'bg-lmu-accent text-lmu-text'
    : 'bg-lmu-raised/40 hover:bg-lmu-raised aria-expanded:bg-lmu-raised text-lmu-muted hover:text-lmu-text aria-expanded:text-lmu-text'} ${FOCUS_RING}`;

export interface MapControlsOverlayProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  zoomDisplay?: string;
  followCar?: boolean;
  onToggleFollowCar?: () => void;
  onCenterCar?: () => void;
  orientation?: 'vertical' | 'horizontal';
  className?: string;
  children?: React.ReactNode;
}

export const MapControlsOverlay: React.FC<MapControlsOverlayProps> = ({
  onZoomIn,
  onZoomOut,
  onReset,
  zoomDisplay,
  followCar,
  onToggleFollowCar,
  onCenterCar,
  orientation = 'horizontal',
  className = '',
  children,
}) => {
  const isVert = orientation === 'vertical';

  return (
    <div data-map-control="navigation"
      data-testid="map-controls-overlay"
      // Keep navigation popovers above the timing/mode overlays (z-30), regardless of DOM order.
      className={`absolute bottom-3 right-3 z-40 flex ${
        isVert ? 'flex-col items-center gap-1 p-1' : 'items-center gap-1.5 p-1.5'
      } bg-lmu-strip/90 backdrop-blur-md rounded-xl border border-lmu-border shadow-xl ${className}`}
      onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
    >
      {/* No play here: the replay header plays, over fullscreen too (driver, 2026-11-18). */}
      <button
        type="button"
        onClick={onZoomIn}
        aria-label="Zoom in"
        className={mapControlClass()}
        title="Zoom In (+)"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onZoomOut}
        aria-label="Zoom out"
        className={mapControlClass()}
        title="Zoom Out (-)"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      {zoomDisplay && (
        <span
          className={`${
            isVert ? 'w-7 h-4.5 text-[10px]' : 'w-11 h-7 text-[10px]'
          } flex items-center justify-center font-mono text-lmu-muted font-bold select-none tabular-nums shrink-0`}
        >
          {zoomDisplay}
        </span>
      )}

      {onCenterCar && (
        <button
          type="button"
          onClick={onCenterCar}
          aria-label="Center car"
          title="Center car (C)"
          className={mapControlClass()}
        >
          <LocateFixed className="w-3.5 h-3.5" />
        </button>
      )}
      {onToggleFollowCar && (
        <button
          type="button"
          onClick={onToggleFollowCar}
          aria-label="Follow car"
          aria-pressed={Boolean(followCar)}
          className={mapControlClass(Boolean(followCar))}
          title={followCar ? 'Follow car (F) (active)' : 'Follow car (F)'}
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
      )}

      <button
        type="button"
        onClick={onReset}
        aria-label="Reset zoom and pan"
        className={mapControlClass()}
        title="Reset View (0)"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>

      {children}
    </div>
  );
};

