import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { CarsSummaryCard } from '../../../src/components/dashboard/CarsSummaryCard.js';
import { setCachedVehicleLogos } from '../../../src/api/vehicles/vehicleLogosApi.js';

describe('CarsSummaryCard', () => {
  const rankedCars = [
    { car: 'BMW M4 LMGT3', laps: 1600, km: 7328.0 },
    { car: 'McLaren 720S LMGT3 Evo', laps: 737, km: 3140.2 },
    { car: 'Lexus RCF LMGT3', laps: 685, km: 3500.0 },
  ];

  it('defaults to showing lap counts', () => {
    render(
      <CarsSummaryCard
        rankedCars={rankedCars}
        visibleCars={rankedCars}
        showMoreCars={false}
        setShowMoreCars={vi.fn()}
        onSelectCar={vi.fn()}
      />
    );

    const countEl = screen.getByText('1,600');
    expect(countEl).toBeInTheDocument();
    expect(countEl).toHaveClass('text-lmu-text');
    expect(countEl.nextElementSibling).toHaveClass('text-lmu-muted');
    expect(countEl.nextElementSibling?.textContent).toBe('laps');
    expect(screen.queryByText('7,328')).not.toBeInTheDocument();
    // A compact section card named by its heading, the laps / km switch on the heading row; three cars need no show-all.
    const tile = screen.getByRole('region', { name: 'Cars' });
    expect(tile).toHaveClass('p-4');
    expect(within(tile).getByRole('heading', { level: 3, name: 'Cars' })).toBeInTheDocument();
    expect(within(tile).getByRole('group', { name: 'Unit' })).toBeInTheDocument();
    expect(within(tile).queryByRole('button', { name: /Show All/ })).not.toBeInTheDocument();
  });

  it('switches to distance when the Km toggle is clicked', () => {
    render(
      <CarsSummaryCard
        rankedCars={rankedCars}
        visibleCars={rankedCars}
        showMoreCars={false}
        setShowMoreCars={vi.fn()}
        onSelectCar={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));

    const kmEl = screen.getByText('7,328');
    expect(kmEl).toBeInTheDocument();
    expect(kmEl).toHaveClass('text-lmu-text');
    expect(kmEl.nextElementSibling).toHaveClass('text-lmu-muted');
    expect(kmEl.nextElementSibling?.textContent).toBe('km');
    expect(screen.queryByText('1,600')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Laps' }));
    expect(screen.getByText('1,600')).toBeInTheDocument();
  });

  it('still invokes onSelectCar when a row is clicked regardless of the active unit', () => {
    const onSelectCar = vi.fn();
    render(
      <CarsSummaryCard
        rankedCars={rankedCars}
        visibleCars={rankedCars}
        showMoreCars={false}
        setShowMoreCars={vi.fn()}
        onSelectCar={onSelectCar}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));
    fireEvent.click(screen.getByText('BMW M4 LMGT3'));

    expect(onSelectCar).toHaveBeenCalledWith('BMW');
  });

  it('renders the leader and the other ranked rows as buttons', () => {
    render(
      <CarsSummaryCard rankedCars={rankedCars} visibleCars={rankedCars} showMoreCars={false}
        setShowMoreCars={vi.fn()} onSelectCar={vi.fn()} />
    );
    expect(screen.getByTestId('summary-leader').tagName).toBe('BUTTON');
    expect(screen.getByText('Lexus RCF LMGT3').closest('button')).not.toBeNull();
  });

  it('reorders rows by distance when the Km toggle is active', () => {
    render(
      <CarsSummaryCard
        rankedCars={rankedCars}
        visibleCars={rankedCars}
        showMoreCars={false}
        setShowMoreCars={vi.fn()}
        onSelectCar={vi.fn()}
      />
    );

    // Laps order: BMW (1600) > McLaren (737) > Lexus (685)
    let rowNames = screen.getAllByTitle(/Filter by .*/).map((el) => el.textContent);
    expect(rowNames[1]).toContain('McLaren 720S LMGT3 Evo');

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));

    // Km order: BMW (7328) > Lexus (3500) > McLaren (3140.2)
    rowNames = screen.getAllByTitle(/Filter by .*/).map((el) => el.textContent);
    expect(rowNames[1]).toContain('Lexus RCF LMGT3');
  });

  it('re-ranks full car dataset by km when switching from laps to km so true top distance cars appear', () => {
    const multiCars = [
      { car: 'BMW M4 LMGT3', laps: 100, km: 500.0 },
      { car: 'Porsche 911 GT3 R', laps: 90, km: 450.0 },
      { car: 'Ferrari 296 GT3', laps: 80, km: 400.0 },
      { car: 'Lexus RCF LMGT3', laps: 75, km: 350.0 },
      { car: 'Chevrolet Corvette Z06 LMGT3.R', laps: 70, km: 950.0 },
    ];

    const onSelectCar = vi.fn();
    render(
      <CarsSummaryCard
        rankedCars={multiCars}
        visibleCars={multiCars.slice(0, 4)}
        showMoreCars={false}
        setShowMoreCars={vi.fn()}
        onSelectCar={onSelectCar}
      />
    );

    let rowNames = screen.getAllByTitle(/Filter by .*/).map((el) => el.textContent);
    expect(rowNames[0]).toContain('BMW M4 LMGT3');
    expect(screen.queryByText('Chevrolet Corvette Z06 LMGT3.R')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Km' }));

    rowNames = screen.getAllByTitle(/Filter by .*/).map((el) => el.textContent);
    expect(rowNames[0]).toContain('Chevrolet Corvette Z06 LMGT3.R');
    expect(screen.getByText('950')).toBeInTheDocument();
  });

  it('renders car logos for ranked cars when available', () => {
    const fakeSvg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>';
    setCachedVehicleLogos({
      BMW: fakeSvg,
      McLaren: fakeSvg,
    });

    render(
      <CarsSummaryCard
        rankedCars={rankedCars}
        visibleCars={rankedCars}
        showMoreCars={false}
        setShowMoreCars={vi.fn()}
        onSelectCar={vi.fn()}
      />
    );

    const logos = screen.getAllByTestId('car-logo');
    expect(logos.length).toBeGreaterThanOrEqual(2);
    expect(logos[0]).toHaveAttribute('alt', 'BMW logo');
  });
});

