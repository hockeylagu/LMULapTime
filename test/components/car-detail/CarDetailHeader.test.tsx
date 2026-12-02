import { describe, expect, it } from 'vitest';
import { render as renderComponent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import type { CarSummary } from '../../../shared/types/cars/carsOverview.js';
import { setCachedVehicleLogos } from '../../../src/api/vehicles/vehicleLogosApi.js';
import { readCarOutline, setCachedVehicleOutlines } from '../../../src/api/vehicles/vehicleOutlinesApi.js';
import { CarDetailHeader } from '../../../src/components/car-detail/CarDetailHeader.js';

const render = (ui: ReactNode) => renderComponent(ui, { wrapper: MemoryRouter });
const OUTLINE = '<svg viewBox="-2600 -1400 5200 1420" fill="none" stroke="currentColor"><path d="M-2400 0L2400 0"/></svg>';
const car: CarSummary = { model: 'BMW M4 LMGT3', carClass: 'GT3', sessions: 12, laps: 120, km: 700, layouts: 3,
  lastDrivenTimestamp: Date.UTC(2026, 10, 28, 12), paceLevel: null, records: 0, bestPace: null };
const facts = [{ label: 'Length', value: '4.89 m' }];

describe('CarDetailHeader', () => {
  it('draws the outline in the picture slot and the brand logo beside the model', () => {
    setCachedVehicleLogos({ BMW: '<svg viewBox="0 0 10 10"/>' });
    setCachedVehicleOutlines({ 'gt3-bmw-m4-lmgt3': readCarOutline(OUTLINE)! });
    render(<CarDetailHeader car={car} facts={facts} circuits={3} />);
    const picture = screen.getByTestId('car-picture');
    const outline = within(picture).getByTestId('car-outline');
    expect(outline.getAttribute('class')).toContain('w-80');
    expect(outline.getAttribute('class')).toContain('text-lmu-muted');
    expect(within(picture).queryByTestId('car-logo')).toBeNull();
    const title = screen.getByRole('heading', { level: 2, name: 'BMW M4 LMGT3' });
    expect(within(title.parentElement!).getByTestId('car-logo')).toBeTruthy();
    expect(screen.getByTestId('car-facts').textContent).toContain('4.89 m');
  });

  it('draws a car not driven yet fainter', () => {
    setCachedVehicleOutlines({ 'gt3-bmw-m4-lmgt3': readCarOutline(OUTLINE)! });
    render(<CarDetailHeader car={{ ...car, laps: 0, sessions: 0, km: 0, layouts: 0, lastDrivenTimestamp: null }} facts={[]} circuits={0} />);
    expect(screen.getByTestId('car-outline').getAttribute('class')).toContain('text-lmu-faint');
  });

  it('keeps the brand logo in the picture slot without an outline', () => {
    setCachedVehicleLogos({ BMW: '<svg viewBox="0 0 10 10"/>' });
    render(<CarDetailHeader car={car} facts={facts} circuits={3} />);
    expect(screen.queryByTestId('car-outline')).toBeNull();
    expect(within(screen.getByTestId('car-picture')).getByTestId('car-logo')).toBeTruthy();
    expect(screen.getAllByTestId('car-logo')).toHaveLength(1);
  });
});
