import React from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { SECONDARY_BUTTON } from '../common/buttonStyles.js';
import { newSetupHref } from './setupText.js';

/** Why a car has no "New setup": the builder steps through the package's definition of the car. */
export const NO_DEFINITION_REASON = 'No setup definition for this car in the data package: a new setup needs its positions and labels.';

/**
 * "New setup": the setup builder on the car's defaults (driver, 2026-12-02: "we should have a button to create a new
 * setup"). Disabled with the reason on hover for a car the data package has no setup definition for, and while that
 * is not known yet (`buildable` null).
 */
export const NewSetupButton: React.FC<{ carId: string; buildable: boolean | null }> = ({ carId, buildable }) => (buildable
  ? <Link to={newSetupHref(carId)} className={SECONDARY_BUTTON} data-testid="new-setup"><Plus className="size-3.5" aria-hidden="true" />New setup</Link>
  : (
    <button type="button" disabled className={SECONDARY_BUTTON} title={buildable === false ? NO_DEFINITION_REASON : 'Checking the car\'s setup definition'}
      data-testid="new-setup">
      <Plus className="size-3.5" aria-hidden="true" />New setup
    </button>
  ));
