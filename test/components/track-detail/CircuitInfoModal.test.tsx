import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CircuitInfoModal } from '../../../src/components/track-detail/CircuitInfoModal.js';

describe('CircuitInfoModal', () => {
  const mockGeometry = {
    layoutKey: 'spa_gp',
    circuitId: 'spa',
    layoutId: 'gp',
    trackVenue: 'Circuit de Spa-Francorchamps',
    trackCourse: 'Circuit de Spa-Francorchamps',
    lengthM: 7004,
    bounds: { minX: 0, maxX: 1000, minZ: 0, maxZ: 1000, spanX: 1000, spanZ: 1000 },
    leftBoundary: [[0, 0] as [number, number]],
    rightBoundary: [[10, 0] as [number, number]],
    centerline: [[5, 0] as [number, number]],
    timingGates: {
      startFinish: { name: 'S/F', center: [0, 0] as [number, number], left: [0, 5] as [number, number], right: [0, -5] as [number, number], stationM: 0 },
      sector1: { name: 'S1', center: [2300, 0] as [number, number], left: [2300, 5] as [number, number], right: [2300, -5] as [number, number], stationM: 2300 },
      sector2: { name: 'S2', center: [4800, 0] as [number, number], left: [4800, 5] as [number, number], right: [4800, -5] as [number, number], stationM: 4800 },
    },
  };

  it('renders circuit information including length, turn count, and boundary source without sessions, target, or start/finish 0 gate', () => {
    const onClose = vi.fn();
    render(
      <CircuitInfoModal
        isOpen={true}
        onClose={onClose}
        trackName="Circuit de Spa-Francorchamps"
        trackCourse="Circuit de Spa-Francorchamps"
        trackGeometry={mockGeometry}
        xmlTrackLengthMeters={7004}
      />
    );

    // Official Circuit & Country
    expect(screen.getByText('Circuit de Spa-Francorchamps')).toBeInTheDocument();
    expect(screen.getByText(/Belgium/i)).toBeInTheDocument();

    // Turn count & Direction
    expect(screen.getByText('20 Turns')).toBeInTheDocument();
    expect(screen.getByText('Clockwise')).toBeInTheDocument();

    // Length
    expect(screen.getByText('7.004 km')).toBeInTheDocument();
    expect(screen.getByText(/7,004 m/i)).toBeInTheDocument();

    // Elevation Delta (Spa: 102m / 335 ft Delta)
    expect(screen.getByText('Elevation')).toBeInTheDocument();
    expect(screen.getByText('102 m')).toBeInTheDocument();
    expect(screen.getByText(/335 ft Delta/i)).toBeInTheDocument();

    // Sessions and Target should NOT be in the modal
    expect(screen.queryByText('Sessions')).not.toBeInTheDocument();
    expect(screen.queryByText('Alien Target')).not.toBeInTheDocument();

    // Famous corners
    expect(screen.getByText(/Eau Rouge & Raidillon/i)).toBeInTheDocument();
    expect(screen.getByText(/Pouhon/i)).toBeInTheDocument();
    expect(screen.getByText(/Blanchimont/i)).toBeInTheDocument();

    // Timing loops (Sector 1 and Sector 2 present, Start/Finish 0m removed)
    expect(screen.getByText('Sector 1 Gate')).toBeInTheDocument();
    expect(screen.getByText('Sector 2 Gate')).toBeInTheDocument();
    expect(screen.getByText('2300 m')).toBeInTheDocument();
    expect(screen.getByText('4800 m')).toBeInTheDocument();
    expect(screen.queryByText('Start / Finish Line')).not.toBeInTheDocument();
    expect(screen.queryByText(/0\.0 m \(Loop Finish\)/i)).not.toBeInTheDocument();
  });

  it('lists the short name among the circuit facts of a defined layout only', () => {
    const { rerender } = render(
      <CircuitInfoModal isOpen onClose={vi.fn()} trackName="Circuit de la Sarthe" trackGeometry={null} />
    );
    expect(screen.getByText('Short name')).toBeInTheDocument();
    expect(screen.getByText('Le Mans')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Circuit des 24 Heures du Mans');

    // A mod's fallback specification has no short name of its own, even when its name differs from the page's.
    rerender(<CircuitInfoModal isOpen onClose={vi.fn()} trackName="Mod Ring" trackCourse="Club Loop" trackGeometry={null} />);
    expect(screen.queryByText('Short name')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Mod Ring');
  });

  it('closes when clicking the close button or pressing Escape', () => {
    const onClose = vi.fn();
    render(
      <CircuitInfoModal
        isOpen={true}
        onClose={onClose}
        trackName="Autodromo Nazionale Monza"
        trackCourse="Autodromo Nazionale Monza"
        trackGeometry={null}
      />
    );

    const closeBtn = screen.getByTitle('Close');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders Monza circuit identity and notable corners', () => {
    render(
      <CircuitInfoModal
        isOpen={true}
        onClose={vi.fn()}
        trackName="Autodromo Nazionale Monza"
        trackGeometry={null}
      />
    );

    expect(screen.getByText('11 Turns')).toBeInTheDocument();
    expect(screen.getByText(/Italy/i)).toBeInTheDocument();
    expect(screen.getByText(/Variante del Rettifilo/i)).toBeInTheDocument();
    expect(screen.getByText(/Curva Parabolica/i)).toBeInTheDocument();
  });

  it('shows loaded geometry quality and native elevation, grade and bank profiles when available', () => {
    const profileGeometry = {
      ...mockGeometry,
      quality: {
        surfaces: 'native' as const,
        boundaries: 'native' as const,
        elevation: 'partial' as const,
        banking: 'partial' as const,
        legalLimits: 'unavailable' as const,
      },
      surfaceProfile: {
        stationM: [0, 1000],
        leftWidthM: [6, 6],
        rightWidthM: [6, 6],
        elevationM: [12, 18],
        gradePct: [0.2, -0.3],
        bankDeg: [1, -1],
        leftElevationM: [12, 18],
        rightElevationM: [12, 18],
        leftKerbWidthM: [null, null],
        rightKerbWidthM: [null, null],
        leftKerbHeightM: [null, null],
        rightKerbHeightM: [null, null],
      },
    };
    render(<CircuitInfoModal isOpen onClose={vi.fn()} trackName="Monza" trackGeometry={profileGeometry} />);

    expect(screen.getByRole('region', { name: 'Native road elevation and slope profiles' })).toBeInTheDocument();
    expect(screen.getByText(/Loaded quality: surfaces native, boundaries native, elevation partial, banking partial, legal limits unavailable\./)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Elevation · local Y profile, m' })).toBeInTheDocument();
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(
      <CircuitInfoModal
        isOpen={false}
        onClose={vi.fn()}
        trackName="Autodromo Nazionale Monza"
        trackGeometry={null}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it('isolates the page, cycles focus and restores the trigger and scroll state on close', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const originalOverflow = document.body.style.overflow;
    const { rerender, container } = render(
      <CircuitInfoModal isOpen onClose={vi.fn()} trackName="Spa" trackGeometry={null} />
    );
    const first = screen.getByRole('button', { name: 'Close circuit information' });
    const last = screen.getByRole('region', { name: 'Circuit specifications and sources' });
    expect(first).toHaveFocus();
    expect(container.inert).toBe(true);
    expect(trigger.inert).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(first).toHaveFocus();
    trigger.focus();
    expect(first).toHaveFocus();
    rerender(<CircuitInfoModal isOpen={false} onClose={vi.fn()} trackName="Spa" trackGeometry={null} />);
    expect(trigger).toHaveFocus();
    expect(container.inert).not.toBe(true);
    expect(document.body.style.overflow).toBe(originalOverflow);
    trigger.remove();
  });

  it('falls back to the measured circuit length when XML length is invalid', () => {
    render(<CircuitInfoModal isOpen onClose={vi.fn()} trackName="Spa" trackGeometry={mockGeometry} xmlTrackLengthMeters={-10} />);
    expect(screen.getByText('7.004 km')).toBeInTheDocument();
  });
});
