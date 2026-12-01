import React from 'react';
import { TrendingUp } from 'lucide-react';
import { VehicleClassPills } from '../../common/VehicleClassPills.js';
import { Select } from '../../common/dropdown/Select.js';
import { SectionCard } from '../../common/layout/SectionCard.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';

export interface ImprovementHeaderProps {
  embedded?: boolean;
  activeTrack: string;
  tracks: string[];
  setSelectedTrack: (track: string) => void;
  selectedCarClass: string;
  setSelectedCarClass: (carClass: string) => void;
}

export const ImprovementHeader: React.FC<ImprovementHeaderProps> = ({
  embedded = false,
  activeTrack,
  tracks,
  setSelectedTrack,
  selectedCarClass,
  setSelectedCarClass,
}) => {
  if (embedded) return null;

  return (
    <SectionCard
      icon={TrendingUp}
      title="Lap & Sector Improvement Over Time"
      headingLevel="h2"
      subtitle="Track how your lap times, sector splits, and theoretical limits evolved session by session"
      actions={<>
        {/* Select Track */}
        <Select
          aria-label="Track"
          value={activeTrack}
          onChange={setSelectedTrack}
          // A track page name, resolved as the server resolves it: the short name shows, ordered by it.
          options={tracks.map((t) => ({ value: t, label: getCircuitSpecification(t).shortName, title: t }))
            .toSorted((a, b) => a.label.localeCompare(b.label))}
          className="max-w-[320px]"
        />

        {/* Vehicle Class Filter Buttons */}
        <VehicleClassPills
          selectedClass={selectedCarClass}
          onSelectClass={setSelectedCarClass}
        />
      </>}
    />
  );
};
