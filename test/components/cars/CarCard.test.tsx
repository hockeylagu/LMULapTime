import { describe, expect, it } from 'vitest';
import { render as renderComponent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import type { CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { setCachedVehicleLogos } from '../../../src/api/vehicles/vehicleLogosApi.js';
import { readCarOutline, setCachedVehicleOutlines } from '../../../src/api/vehicles/vehicleOutlinesApi.js';
import { CarCard } from '../../../src/components/cars/CarCard.js';

const render = (ui: ReactNode) => renderComponent(ui, { wrapper: MemoryRouter });
const OUTLINE = '<svg viewBox="-2600 -1400 5200 1420" fill="none" stroke="currentColor"><path d="M-2400 0L2400 0" vector-effect="non-scaling-stroke"/></svg>';
const car: CarSummary = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 12, laps: 120, km: 700, layouts: 3,
  lastDrivenTimestamp: Date.UTC(2026, 10, 28, 12), paceLevel: null, records: 0, bestPace: null };

describe('CarCard', () => {
  it('draws the car\'s outline, muted, split from the brand logo in the picture slot', () => {
    setCachedVehicleLogos({ BMW: '<svg viewBox="0 0 10 10"/>' });
    setCachedVehicleOutlines({ 'gt3-bmw-m4-lmgt3': readCarOutline(OUTLINE)! });
    render(<CarCard car={car} />);
    const outline = screen.getByTestId('car-outline');
    expect(outline.getAttribute('class')).toContain('text-lmu-muted');
    expect(outline.getAttribute('class')).toContain('w-56');
    expect(outline.getAttribute('aria-hidden')).toBe('true');
    expect(outline.querySelector('path')?.getAttribute('vector-effect')).toBe('non-scaling-stroke');
    const heading = screen.getByRole('heading', { level: 4, name: 'BMW M4 LMGT3' });
    expect(within(heading).queryByTestId('car-logo')).toBeNull();
    expect(screen.getAllByTestId('car-logo')).toHaveLength(1);
    expect(within(screen.getByTestId('car-logo-cell')).getByTestId('car-logo').getAttribute('class')).toContain('w-12');
    expect(within(screen.getByTestId('car-outline-cell')).getByTestId('car-outline')).toBe(outline);
  });

  it('draws a car not driven yet fainter', () => {
    setCachedVehicleOutlines({ 'gt3-bmw-m4-lmgt3': readCarOutline(OUTLINE)! });
    render(<CarCard car={{ ...car, laps: 0, sessions: 0, km: 0, layouts: 0, lastDrivenTimestamp: null }} />);
    expect(screen.getByTestId('car-outline').getAttribute('class')).toContain('text-lmu-faint');
  });

  it('keeps the brand logo in the picture slot for a car without an outline', () => {
    setCachedVehicleLogos({ BMW: '<svg viewBox="0 0 10 10"/>' });
    setCachedVehicleOutlines({ 'gt3-other-car': readCarOutline(OUTLINE)! });
    render(<CarCard car={car} />);
    expect(screen.queryByTestId('car-outline')).toBeNull();
    const logo = screen.getByTestId('car-logo');
    expect(logo.getAttribute('class')).toContain('w-12');
    expect(within(screen.getByRole('heading', { level: 4 })).queryByTestId('car-logo')).toBeNull();
  });
});
