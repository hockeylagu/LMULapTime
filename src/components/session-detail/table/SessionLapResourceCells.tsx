import React from 'react';
import { Fuel, Zap } from 'lucide-react';
import { LapData } from '../../../../shared/types/index.js';
import { CompoundDot, isKnownCompound } from '../../common/tyres/CompoundDot.js';

export const CompoundCell: React.FC<{ lap: LapData }> = ({ lap: l }) => {
  const compound = l.fCompound || l.rCompound;
  return (
    <td className="px-3 py-2.5 text-center font-sans text-xs">
      {compound && isKnownCompound(compound) ? <CompoundDot compound={compound} /> : '-'}
    </td>
  );
};

export const TireWearCell: React.FC<{ lap: LapData }> = ({ lap: l }) => (
  <td className="px-3 py-2.5 text-center font-sans text-xs whitespace-nowrap">
    {l.tireWear ? (
      <span
        className="font-mono text-xs text-lmu-text-soft cursor-help"
        title={`4-Tire Average: ${l.tireWear.avg}%\nFL: ${l.tireWear.fl}% | FR: ${l.tireWear.fr}%\nRL: ${l.tireWear.rl}% | RR: ${l.tireWear.rr}%`}
      >
        {l.tireWear.avg}%
      </span>
    ) : (
      <span className="text-lmu-muted text-xs">-</span>
    )}
  </td>
);

export const FuelCell: React.FC<{ lap: LapData }> = ({ lap: l }) => (
  <td className="px-3 py-2.5 text-center font-sans text-xs whitespace-nowrap">
    {(l.fuel !== null && l.fuel !== undefined) || (l.virtualEnergy !== null && l.virtualEnergy !== undefined) ? (
      <div
        className="inline-flex items-center gap-2.5 font-mono text-xs cursor-help"
        title={`Remaining Fuel: ${l.fuel ?? 'N/A'}% ${l.fuelUsed ? `(Consumed: ${l.fuelUsed}%)` : ''}${
          l.virtualEnergy !== null && l.virtualEnergy !== undefined
            ? `\nRemaining Virtual Energy: ${l.virtualEnergy}% ${
                l.virtualEnergyUsed ? `(Consumed: ${l.virtualEnergyUsed}%)` : ''
              }`
            : ''
        }`}
      >
        {l.fuel !== null && l.fuel !== undefined && (
          <span className="inline-flex items-center gap-1 text-lmu-warn-soft font-semibold"><Fuel className="w-3 h-3" aria-label="Fuel" />{l.fuel}%</span>
        )}
        {l.virtualEnergy !== null && l.virtualEnergy !== undefined && (
          <span className="inline-flex items-center gap-1 text-lmu-energy font-semibold"><Zap className="w-3 h-3" aria-label="Virtual energy" />{l.virtualEnergy}%</span>
        )}
      </div>
    ) : (
      <span className="text-lmu-muted text-xs">-</span>
    )}
  </td>
);
