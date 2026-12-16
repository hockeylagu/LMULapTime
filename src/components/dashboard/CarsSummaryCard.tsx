import React, { useState, useMemo } from 'react';
import { Car } from 'lucide-react';
import { SectionCard } from '../common/layout/SectionCard.js';
import { ShowAllToggle, UnitToggle, RankedList, shareOf, SUMMARY_COLLAPSED_COUNT } from './DashboardSummaryParts.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { formatNumber } from '../../utils/format/countFormat.js';

export interface CarsSummaryCardProps {
  rankedCars: { car: string; laps: number; km: number }[];
  visibleCars?: { car: string; laps: number; km: number }[];
  showMoreCars: boolean;
  setShowMoreCars: (val: boolean | ((prev: boolean) => boolean)) => void;
  onSelectCar: (car: string) => void;
}

export const CarsSummaryCard: React.FC<CarsSummaryCardProps> = ({
  rankedCars,
  visibleCars,
  showMoreCars,
  setShowMoreCars,
  onSelectCar,
}) => {
  const [unit, setUnit] = useState<'laps' | 'km'>('laps');

  const sourceCars = useMemo(
    () => (rankedCars && rankedCars.length > 0 ? rankedCars : (visibleCars || [])),
    [rankedCars, visibleCars],
  );

  const sortedCars = useMemo(() => {
    return [...sourceCars].sort((a, b) => (unit === 'km' ? b.km - a.km : b.laps - a.laps));
  }, [sourceCars, unit]);

  const total = sourceCars.reduce((sum, item) => sum + (unit === 'km' ? item.km : item.laps), 0);
  const displayCars = showMoreCars ? sortedCars : sortedCars.slice(0, SUMMARY_COLLAPSED_COUNT);

  return (
    <SectionCard compact icon={Car} title="Cars" actions={<UnitToggle unit={unit} onChange={setUnit} />} className="h-full flex flex-col">
      <RankedList
        expanded={showMoreCars}
        empty="No driving history by car yet"
        items={displayCars.map((item, i) => ({
          key: item.car,
          name: item.car,
          icon: <CarLogo carType={item.car} size={i === 0 ? 'sm' : 'xs'} />,
          value: unit === 'km' ? formatNumber(item.km) : formatNumber(item.laps),
          unit: unit === 'km' ? 'km' : 'laps',
          detail: i === 0 ? shareOf(unit === 'km' ? item.km : item.laps, total, unit === 'km' ? 'distance' : 'laps') : undefined,
          title: `Filter by ${item.car}`,
          onSelect: () => onSelectCar(item.car.split(' ')[0] || item.car),
        }))}
      />
      {sourceCars.length > SUMMARY_COLLAPSED_COUNT && (
        <ShowAllToggle expanded={showMoreCars} showAllLabel={`Show All ${sourceCars.length} Cars`} onToggle={() => setShowMoreCars(!showMoreCars)} />
      )}
    </SectionCard>
  );
};
