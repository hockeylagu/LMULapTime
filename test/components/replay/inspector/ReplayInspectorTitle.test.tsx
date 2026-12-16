import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReplayInspectorTitle } from '../../../../src/components/replay/inspector/ReplayInspectorTitle.js';
import type { ReplayMetadata, ReplayTrajectoryData, ReplayDriverEntry } from '../../../../shared/types/index.js';

vi.mock('../../../../src/components/vehicle/useVehicleLogos.js', () => ({
  useVehicleLogos: () => ({
    logos: { Porsche: '<svg data-testid="porsche-svg"></svg>' },
    getLogoSvg: (car?: string | null) => car?.toLowerCase().includes('porsche') ? { brand: 'Porsche', svg: '<svg></svg>' } : null,
  }),
}));

describe('ReplayInspectorTitle', () => {
  const baseMetadata: ReplayMetadata = {
    filename: 'RoadAtlanta_R1.Vcr',
    filePath: 'C:/UserData/Replays/RoadAtlanta_R1.Vcr',
    fileSizeBytes: 2048000,
    mtimeMs: 1700000000,
    timeSliceCount: 100,
    totalEvents: 10,
    durationSec: 125,
    displayTrack: 'Michelin Raceway Road Atlanta',
    weatherCondition: 'Dry',
    ambientTemp: 18.0,
    drivers: [],
  };

  it('renders track title and track conditions', () => {
    render(
      <ReplayInspectorTitle
        onClose={vi.fn()}
        metadata={baseMetadata}
        trajectory={null}
      />
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Michelin Raceway Road Atlanta');
    expect(screen.getByText(/Dry · 18\.0°C air/)).toBeInTheDocument();
  });

  it('shows the layout short name with the full name as title for a known layout', () => {
    const metadata = { ...baseMetadata, displayTrack: 'Circuit de la Sarthe', trackVenue: 'Circuit de la Sarthe', trackCourse: 'Circuit de la Sarthe' };
    render(<ReplayInspectorTitle onClose={vi.fn()} metadata={metadata} trajectory={null} />);

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Le Mans');
    expect(heading).toHaveAttribute('title', 'Circuit de la Sarthe');
  });

  it('prefers the trajectory layout key over the venue text', () => {
    const metadata = { ...baseMetadata, displayTrack: 'Bahrain International Circuit', trackVenue: 'Bahrain International Circuit' };
    const trajectory = { layoutKey: 'bahrain_outer' } as unknown as ReplayTrajectoryData;
    render(<ReplayInspectorTitle onClose={vi.fn()} metadata={metadata} trajectory={trajectory} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bahrain Outer');
  });

  it('shows the text it showed before when there is no venue to resolve from', () => {
    render(<ReplayInspectorTitle onClose={vi.fn()} metadata={baseMetadata} trajectory={null} />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Michelin Raceway Road Atlanta');
    expect(heading).toHaveAttribute('title', 'Michelin Raceway Road Atlanta');

    render(<ReplayInspectorTitle onClose={vi.fn()} metadata={null} trajectory={null} />);
    expect(screen.getAllByRole('heading', { level: 1 })[1]).toHaveTextContent('Telemetry');
  });

  it('renders car logo, car name, and car class badge under title and before dry conditions', () => {
    const selectedDriver: ReplayDriverEntry = {
      slot: 0,
      name: 'Player Driver',
      carType: 'Porsche 911 GT3 R LMGT3',
      carClass: 'GT3',
      isPlayer: true,
    };

    render(
      <ReplayInspectorTitle
        onClose={vi.fn()}
        metadata={baseMetadata}
        trajectory={null}
        selectedDriver={selectedDriver}
      />
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Michelin Raceway Road Atlanta');

    // Car name should be rendered with bright white text styling
    const carNameEl = screen.getByText('Porsche 911 GT3 R LMGT3');
    expect(carNameEl).toBeInTheDocument();
    expect(carNameEl).toHaveClass('text-lmu-text');

    // Car logo and car class badge should be rendered
    expect(screen.getByTestId('car-logo')).toBeInTheDocument();
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('GT3');

    // Weather condition is also present
    expect(screen.getByText(/Dry · 18\.0°C air/)).toBeInTheDocument();
  });

  it('resolves car information from trajectory vehicleIdentity or metadata fallbacks', () => {
    const trajectory = {
      vehicleIdentity: {
        carType: 'Ferrari 499P',
        carClass: 'HY',
      },
    } as unknown as ReplayTrajectoryData;

    render(
      <ReplayInspectorTitle
        onClose={vi.fn()}
        metadata={{ ...baseMetadata, displayTrack: 'Circuit de la Sarthe' }}
        trajectory={trajectory}
      />
    );

    expect(screen.getByText('Ferrari 499P')).toBeInTheDocument();
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('HY');
  });

  it('takes the class from the same car as the name in a multiclass replay', () => {
    const selectedDriver: ReplayDriverEntry = { slot: 3, name: 'GT3 Driver', vehicleId: 'PORSCHE_911_GT3_R', carType: 'Porsche 911 GT3 R LMGT3' };
    const metadata: ReplayMetadata = {
      ...baseMetadata,
      drivers: [{ slot: 0, name: 'Leader', carType: 'Ferrari 499P', carClass: 'Hyper' }, selectedDriver],
    };

    render(<ReplayInspectorTitle onClose={vi.fn()} metadata={metadata} trajectory={null} selectedDriver={selectedDriver} />);

    expect(screen.getByText('Porsche 911 GT3 R LMGT3')).toBeInTheDocument();
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('GT3');
  });

  it('renders info button on the same subline and opens replay disclosure', () => {
    render(
      <ReplayInspectorTitle
        onClose={vi.fn()}
        metadata={baseMetadata}
        trajectory={null}
      />
    );

    const infoSummary = screen.getByText('Info');
    expect(infoSummary).toBeInTheDocument();
    expect(screen.getByText(/Replay information/)).toBeInTheDocument();
  });

  it('triggers onClose when back button is clicked', () => {
    const onClose = vi.fn();
    render(
      <ReplayInspectorTitle
        onClose={onClose}
        metadata={baseMetadata}
        trajectory={null}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
