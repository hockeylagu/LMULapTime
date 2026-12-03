import React from 'react';
import type { PhaseReading } from '../../../../shared/domain/setups/setupReading.js';
import { SetupReading } from '../SetupReading.js';

export interface BuilderReadingProps {
  phases: readonly PhaseReading[];
  /** The last change in words (`describeSetupChange`); null before any. */
  lastChange: string | null;
}

/**
 * The builder's safe-or-pointy strip (`SetupReading`), moving as values change, and what the last change does
 * (DESIGN.md, Setup Builder).
 */
export const BuilderReading: React.FC<BuilderReadingProps> = ({ phases, lastChange }) => (
  <SetupReading phases={phases}>
    <p className="min-h-4 text-xs text-lmu-text-soft" aria-live="polite" data-testid="builder-last-change">
      {lastChange ?? 'Change a value to see what it does.'}
    </p>
  </SetupReading>
);
