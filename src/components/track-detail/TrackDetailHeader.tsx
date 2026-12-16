import type { TrackBoundaryGeometry } from '../../../shared/types/trackGeometry.js';
import React, { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowLeftRight, Car, Info } from 'lucide-react';
import { getCircuitSpecification } from '../../../shared/domain/circuitSpecs.js';
import { TrackCircuitLayout } from './TrackCircuitLayout.js';
import { VehicleClassPills } from '../common/VehicleClassPills.js';
import { BenchmarkLadder } from '../common/BenchmarkLadder.js';
import { CircuitInfoModal } from './CircuitInfoModal.js';
import { CarLogo } from '../vehicle/CarLogo.js';
import { ReferenceLaptimeEntry } from '../../../shared/types/index.js';
import { linkClickHandler } from '../../utils/linkClick.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { CHIP_IDLE, FILTER_CHIP, SEGMENT_NARROWED, SEGMENT_RESTING } from '../common/controls/segmentStyles.js';

export interface TrackDetailHeaderProps {
  trackName: string;
  trackCourse?: string;
  onBack: () => void;
  selectedClass: string;
  setSelectedClass: (cls: string) => void;
  selectedCarModel: string;
  setSelectedCarModel: (model: string) => void;
  availableCarTypes: string[];
  currentBenchmark?: ReferenceLaptimeEntry | null;
  bestLapCar?: string | null;
  xmlTrackLengthMeters?: number | null;
  trackGeometry?: TrackBoundaryGeometry | null;
}

export const TrackDetailHeader: React.FC<TrackDetailHeaderProps> = ({
  trackName,
  trackCourse,
  onBack,
  selectedClass,
  setSelectedClass,
  selectedCarModel,
  setSelectedCarModel,
  availableCarTypes,
  currentBenchmark,
  bestLapCar: _bestLapCar,
  xmlTrackLengthMeters,
  trackGeometry,
}) => {
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const spec = getCircuitSpecification(trackName, trackCourse);
  const backUrl = selectedClass !== 'All' ? `/tracks?carClass=${encodeURIComponent(selectedClass)}` : '/tracks';
  const compareUrl = `/leaderboard?${new URLSearchParams({
    track: trackName,
    carClass: selectedClass !== 'All' ? selectedClass : 'GT3',
  })}`;

  return (
    <>
      {/* Navigation & Header */}
      <div className="flex items-center justify-between">
        <Link
          to={backUrl}
          onClick={linkClickHandler(() => onBack())}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lmu-card border border-lmu-border text-xs font-semibold text-lmu-muted hover:text-lmu-text hover:border-lmu-accent transition-colors ${FOCUS_RING}`}
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Tracks
        </Link>

        <Link
          to={compareUrl}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lmu-card border border-lmu-border text-xs font-medium text-lmu-text-soft hover:text-lmu-text hover:bg-lmu-cardHover transition-colors ${FOCUS_RING}`}
          title="Compare laps on this track"
        >
          <ArrowLeftRight className="w-4 h-4 text-lmu-muted" />
          Compare Laps
        </Link>
      </div>

      {/* Track Title Card */}
      <div className="bg-lmu-card border border-lmu-border p-6 rounded-2xl grid grid-cols-[160px_minmax(0,1fr)] items-stretch gap-6">
              <TrackCircuitLayout
                trackName={trackName}
                trackCourse={trackCourse}
                trackGeometry={trackGeometry}
                size="header"
              />
          <div className="min-w-0 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <h2 dir="auto" className="text-3xl font-extrabold text-lmu-text [overflow-wrap:anywhere]" title={trackName}>
                  {trackName}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsInfoModalOpen(true)}
                  className={`p-1 rounded-md bg-lmu-raised/80 border border-lmu-rule/60 text-lmu-muted hover:text-lmu-accent-text hover:border-lmu-accent/40 hover:bg-lmu-raised transition-all shrink-0 ${FOCUS_RING}`}
                  title={`View circuit info for ${spec.shortName}`}
                  aria-label={`View circuit info for ${spec.shortName}`}
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
          {/* Vehicle class selection at the top right of the header */}
          <VehicleClassPills
            selectedClass={selectedClass}
            onSelectClass={setSelectedClass}
            className="shrink-0"
          />
            </div>

        {/* Specific Car Model Sub-Filter Row */}
        {selectedClass !== 'All' && availableCarTypes.length > 0 && (
          <div className="pt-3 border-t border-lmu-border/50 flex items-center gap-3 flex-wrap text-xs">
            <span className="text-xs font-semibold text-lmu-muted uppercase tracking-wider flex items-center gap-1.5 shrink-0">
              <Car className="w-3.5 h-3.5 text-lmu-muted" />
              Car Model:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                aria-pressed={selectedCarModel === 'All'}
                onClick={() => setSelectedCarModel('All')}
                className={`${FILTER_CHIP} ${selectedCarModel === 'All' ? SEGMENT_RESTING : CHIP_IDLE}`}
              >
                All {selectedClass} Cars ({availableCarTypes.length})
              </button>
              {availableCarTypes.map((car) => (
                <button
                  key={car}
                  type="button"
                  aria-pressed={selectedCarModel === car}
                  dir="auto"
                  onClick={() => setSelectedCarModel(car)}
                  className={`${FILTER_CHIP} max-w-full ${selectedCarModel === car ? SEGMENT_NARROWED : CHIP_IDLE}`}
                >
                  <CarLogo carType={car} size="xs" decorative />
                  <span>{car}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Merged Reference Lap Times: only times, no title or subtitle */}
        {currentBenchmark ? (
          <div className="pt-3 border-t border-lmu-border/50">
            <BenchmarkLadder benchmark={currentBenchmark} />
          </div>
        ) : (
          <div role="status" className="pt-3 border-t border-lmu-border/50 py-3 text-center text-xs text-lmu-muted">
            No benchmark to show for this layout and class. Review benchmarks in Settings.
          </div>
        )}

          </div>
      </div>

      <CircuitInfoModal
        isOpen={isInfoModalOpen}
        onClose={() => setIsInfoModalOpen(false)}
        trackName={trackName}
        trackCourse={trackCourse}
        xmlTrackLengthMeters={xmlTrackLengthMeters}
      />
    </>
  );
};
