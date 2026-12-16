import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { CircuitsSummaryCard } from '../../../src/components/dashboard/CircuitsSummaryCard.js';
import { currentUrl } from '../../helpers/location.js';

describe('CircuitsSummaryCard', () => {
  const rankedTracks = [
    { track: 'Fuji Speedway', laps: 609, km: 2653.2 },
    { track: 'Circuit de Spa-Francorchamps', laps: 596, km: 4143.1 },
    { track: 'Algarve International Circuit', laps: 371, km: 1699.2 },
  ];

  beforeEach(() => {
    window.history.replaceState(null, '', '/dashboard');
  });

  it('defaults to showing lap counts', () => {
    render(
      <CircuitsSummaryCard
        rankedTracks={rankedTracks}
        visibleTracks={rankedTracks}
        showMoreTracks={false}
        setShowMoreTracks={vi.fn()}
      />
    );

    const countEl = screen.getByText('609');
    expect(countEl).toBeInTheDocument();
    expect(countEl).toHaveClass('text-lmu-text');
    expect(countEl.nextElementSibling).toHaveClass('text-lmu-muted');
    expect(countEl.nextElementSibling?.textContent).toBe('laps');
    expect(screen.queryByText('2,653')).not.toBeInTheDocument();
    const tile = screen.getByRole('region', { name: 'Circuits' });
    expect(tile).toHaveClass('p-4');
    expect(within(tile).getByRole('group', { name: 'Unit' })).toBeInTheDocument();
  });

  it('switches to distance when the Km toggle is clicked', () => {
    render(
      <CircuitsSummaryCard
        rankedTracks={rankedTracks}
        visibleTracks={rankedTracks}
        showMoreTracks={false}
        setShowMoreTracks={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));

    const kmEl = screen.getByText('4,143');
    expect(kmEl).toBeInTheDocument();
    expect(kmEl).toHaveClass('text-lmu-text');
    expect(kmEl.nextElementSibling).toHaveClass('text-lmu-muted');
    expect(kmEl.nextElementSibling?.textContent).toBe('km');
    expect(screen.queryByText('609')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Laps' }));
    expect(screen.getByText('609')).toBeInTheDocument();
  });

  it('navigates to the track detail page carrying the selected car class', () => {
    render(
      <CircuitsSummaryCard
        rankedTracks={rankedTracks}
        visibleTracks={rankedTracks}
        showMoreTracks={false}
        setShowMoreTracks={vi.fn()}
        selectedCarClass="Hyper"
      />
    );

    fireEvent.click(screen.getByText('Fuji Speedway'));

    expect(currentUrl()).toBe('/track/Fuji%20Speedway?carClass=Hyper&track=Fuji+Speedway');
  });

  it('navigates without a carClass param when no filter is selected', () => {
    render(
      <CircuitsSummaryCard
        rankedTracks={rankedTracks}
        visibleTracks={rankedTracks}
        showMoreTracks={false}
        setShowMoreTracks={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('Fuji Speedway'));

    expect(currentUrl()).toBe('/track/Fuji%20Speedway?track=Fuji+Speedway');
  });

  it('reorders rows by distance when the Km toggle is active', () => {
    render(
      <CircuitsSummaryCard
        rankedTracks={rankedTracks}
        visibleTracks={rankedTracks}
        showMoreTracks={false}
        setShowMoreTracks={vi.fn()}
      />
    );

    // Laps order: Fuji Speedway (609) > Circuit de Spa-Francorchamps (596) > Algarve (371)
    let rowNames = screen.getAllByTitle(/View .* Track Details/).map((el) => el.textContent);
    expect(rowNames[0]).toContain('Fuji Speedway');

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));

    // Km order: Circuit de Spa-Francorchamps (4143.1) > Fuji Speedway (2653.2) > Algarve (1699.2)
    rowNames = screen.getAllByTitle(/View .* Track Details/).map((el) => el.textContent);
    expect(rowNames[0]).toContain('Circuit de Spa-Francorchamps');
  });

  it('re-ranks full track dataset by km when switching from laps to km so true top distance tracks appear', () => {
    const multiTracks = [
      { track: 'Brands Hatch', laps: 100, km: 390.0 },
      { track: 'Monza', laps: 90, km: 520.0 },
      { track: 'Fuji', laps: 80, km: 360.0 },
      { track: 'Imola', laps: 75, km: 340.0 },
      { track: 'Circuit de la Sarthe', laps: 70, km: 953.8 },
    ];

    render(
      <CircuitsSummaryCard
        rankedTracks={multiTracks}
        visibleTracks={multiTracks.slice(0, 4)}
        showMoreTracks={false}
        setShowMoreTracks={vi.fn()}
      />
    );

    let rowNames = screen.getAllByTitle(/View .* Track Details/).map((el) => el.textContent);
    expect(rowNames[0]).toContain('Brands Hatch');
    expect(screen.queryByText('Circuit de la Sarthe')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));

    rowNames = screen.getAllByTitle(/View .* Track Details/).map((el) => el.textContent);
    expect(rowNames[0]).toContain('Circuit de la Sarthe');
    expect(screen.getByText('954')).toBeInTheDocument();
  });

  it('names each circuit by its short name, the full name on hover', () => {
    const bahrain = [
      { track: 'Bahrain International Circuit (Outer Circuit)', trackVenue: 'Bahrain International Circuit', trackCourse: 'Outer Circuit', laps: 50, km: 180 },
      { track: 'Bahrain International Circuit (Paddock Circuit)', trackVenue: 'Bahrain International Circuit', trackCourse: 'Paddock Circuit', laps: 40, km: 150 },
    ];
    render(<CircuitsSummaryCard rankedTracks={bahrain} visibleTracks={bahrain} showMoreTracks={false} setShowMoreTracks={vi.fn()} />);

    expect(screen.getByText('Bahrain Outer').closest('[title]')).toHaveAttribute('title', 'Bahrain International Circuit (Outer Circuit)');
    expect(screen.getByText('Bahrain Paddock').closest('[title]')).toHaveAttribute('title', 'Bahrain International Circuit (Paddock Circuit)');
    expect(screen.getByTitle('View Bahrain International Circuit (Outer Circuit) Track Details')).toBeInTheDocument();
  });
});
