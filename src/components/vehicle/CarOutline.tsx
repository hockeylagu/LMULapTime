import React from 'react';
import type { CarOutlineDrawing } from '../../api/vehicles/vehicleOutlinesApi.js';

/**
 * A car's side-view line drawing, decorative (the car's name stands beside it). Every outline shares one viewBox in
 * millimetres with the ground at its foot, so drawings of one width keep the cars' real proportions. Strokes take
 * `currentColor`: the caller sets a text role and the width.
 */
export const CarOutline: React.FC<{ drawing: CarOutlineDrawing; className?: string }> = ({ drawing, className = '' }) => (
  <svg viewBox={drawing.viewBox} fill="none" stroke="currentColor" strokeWidth={drawing.strokeWidth} strokeLinecap={drawing.strokeLinecap}
    strokeLinejoin={drawing.strokeLinejoin} aria-hidden="true" focusable="false" data-testid="car-outline" className={`block h-auto ${className}`}>
    {drawing.paths.map((path, index) => (
      // The paths have no identity of their own; their order is the drawing's.
      <path key={index} d={path.d} strokeWidth={path.strokeWidth} vectorEffect={path.nonScaling ? 'non-scaling-stroke' : undefined} />
    ))}
  </svg>
);
