import { VEHICLE_CLASS_OPTIONS } from '../../../shared/domain/vehicleMapping.js';
import { CarClassBadge } from './CarClassBadge.js';
import { CHIP_IDLE, FILTER_CHIP, SEGMENT_RESTING, segmentWellClass } from './controls/segmentStyles.js';

export interface VehicleClassPillsProps {
  selectedClass: string;
  onSelectClass: (classId: string) => void;
  className?: string;
}

/** The car class filter: "All" rests neutral, a class shows in its own badge colours. */
export const VehicleClassPills: React.FC<VehicleClassPillsProps> = ({
  selectedClass,
  onSelectClass,
  className = '',
}) => {
  const isAllSelected = !selectedClass || selectedClass === 'All';
  return (
    <div role="group" aria-label="Filter by vehicle class" className={`${segmentWellClass('row')} ${className}`}>
      <button
        type="button"
        onClick={() => onSelectClass('All')}
        aria-label="All"
        aria-pressed={isAllSelected}
        title="All"
        className={`${FILTER_CHIP} ${isAllSelected ? SEGMENT_RESTING : CHIP_IDLE}`}
      >
        ALL
      </button>

      {VEHICLE_CLASS_OPTIONS.filter((cls) => cls.id !== 'All').map((cls) => (
        <CarClassBadge
          key={cls.id}
          carClass={cls.id}
          isElms={cls.id === 'LMP2_ELMS'}
          hasOrangeCorner={cls.id === 'LMP2_ELMS'}
          size="sm"
          title={cls.label}
          aria-label={cls.label}
          selected={selectedClass === cls.id}
          onClick={() => onSelectClass(cls.id)}
        />
      ))}
    </div>
  );
};
