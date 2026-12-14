import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DashboardHero } from '../../../src/components/dashboard/DashboardHero.js';
import type { TrackBoundaryGeometry } from '../../../shared/types/trackGeometry.js';
import { makeDashboardTrends, makeLatestOuting } from '../../helpers/dashboardDataFixture.js';

describe('DashboardHero', () => {
  const mockGeometry: TrackBoundaryGeometry = {
    layoutKey: 'le_mans_24h',
    circuitId: 'le_mans',
    layoutId: '24h',
    trackVenue: 'Circuit de la Sarthe',
    trackCourse: '24 Heures du Mans',
    lengthM: 13626,
    bounds: { minX: 0, maxX: 1000, minZ: 0, maxZ: 1000, spanX: 1000, spanZ: 1000 },
    leftBoundary: [[100, 100], [500, 800], [500, 100]],
    rightBoundary: [[120, 100], [520, 800], [520, 100]],
    centerline: [[110, 100], [510, 800], [510, 100]],
    startFinish: [110, 100],
  };
  const latestOuting = makeLatestOuting({
    id: 'session-new', trackName: 'Circuit de la Sarthe', trackVenue: 'Circuit de la Sarthe', sessionType: 'Race',
    timeString: '2026/09/23 22:30:00', carType: 'Chevrolet Corvette Z06 LMGT3.R', carClass: 'GT3', bestLapTime: 240.47,
    bestLapNumber: 2, pacePercentage: 102.4, paceCategory: 'Good', position: 8, gridPosition: 15, positionGain: 7, lapsCount: 6,
    hasReplay: true, driverOrdinal: 0, bestLapOrdinal: 1,
  });
  const trends = makeDashboardTrends({
    hasData: true, driverName: 'Jordan Taylor', latestOuting, recentCleanRate: 100, recentConsistency: 98, recentNetPositions: 7,
    recentPaceTrend: [
      { id: 'session-old', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW M4 LMGT3', timeString: '2026/09/20 14:00:00', bestLapTime: 138.5, pacePercentage: 103.5, paceCategory: 'Good' },
      { id: 'session-new', trackVenue: 'Circuit de la Sarthe', trackCourse: '', carType: 'Chevrolet Corvette Z06 LMGT3.R', timeString: '2026/09/23 22:30:00', bestLapTime: 240.47, pacePercentage: 102.4, paceCategory: 'Good' },
    ],
    paceDelta: -1.1, paceTrendDirection: 'improving', paceTrendClass: 'GT3',
  });
  const raceTrends = (outing: Partial<typeof latestOuting>) => makeDashboardTrends({ hasData: true, latestOuting: makeLatestOuting({ sessionType: 'Race', ...outing }) });

  it('renders welcome back greeting with driver name', () => {
    const onSelectSession = vi.fn();
    render(<DashboardHero trends={trends} onSelectSession={onSelectSession} trackGeometry={mockGeometry} />);

    expect(screen.getByText(/Welcome back,/i)).toBeInTheDocument();
    expect(screen.getByText('Jordan Taylor')).toBeInTheDocument();
  });

  it('displays the latest outing spotlight details correctly with circuit layout outline', () => {
    const onSelectSession = vi.fn();
    render(<DashboardHero trends={trends} onSelectSession={onSelectSession} trackGeometry={mockGeometry} />);

    // The short name, the full one on hover.
    expect(screen.getByText('Le Mans')).toHaveAttribute('title', 'View Circuit de la Sarthe session');
    expect(screen.getByText(/Chevrolet Corvette Z06 LMGT3.R/)).toBeInTheDocument();
    expect(screen.getByText('4:00.470')).toBeInTheDocument();
    expect(screen.getByText('P8')).toBeInTheDocument();
    expect(screen.getByTestId('hero-finish-gain')).toHaveTextContent('+7');
    expect(screen.getByTestId('hero-finish')).toHaveTextContent('from P15');
    expect(screen.getByTitle('Benchmark Pace: Good (102.4%)')).toBeInTheDocument();

    // Verify track circuit layout outline element is rendered instead of a map pin
    const circuitLayout = screen.getByTestId('track-circuit-layout');
    expect(circuitLayout).toBeInTheDocument();
    fireEvent.click(circuitLayout);
    expect(onSelectSession).toHaveBeenCalledWith('session-new');
  });

  it('fires callbacks when clicking Replay and Session Details buttons with the plain replay glyph', () => {
    const onSelectSession = vi.fn();
    const onOpenReplay = vi.fn();

    render(
      <DashboardHero
        trends={trends}
        onSelectSession={onSelectSession}
        onOpenReplay={onOpenReplay}
        trackGeometry={mockGeometry}
      />
    );

    const replayBtn = screen.getByTestId('hero-launch-replay-btn');
    expect(replayBtn).toBeInTheDocument();
    expect(replayBtn).toHaveTextContent(/^Replay$/);
    expect(replayBtn.querySelector('svg')).toHaveAttribute('data-replay-glyph', 'replay');

    fireEvent.click(replayBtn);
    expect(onOpenReplay).toHaveBeenCalledWith('session-new', 2);
    expect(replayBtn).toHaveAttribute('title', 'Open telemetry for Best Lap (Lap 2)');

    const detailsBtn = screen.getByTestId('hero-inspect-session-btn');
    fireEvent.click(detailsBtn);
    expect(onSelectSession).toHaveBeenCalledWith('session-new');
  });

  it('renders the Race badge in race red', () => {
    render(<DashboardHero trends={trends} onSelectSession={vi.fn()} trackGeometry={mockGeometry} />);
    const badge = screen.getByTestId('hero-session-type-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Race');
    expect(badge.className).toContain('text-lmu-accent-soft');
  });

  it('renders the Lap telemetry button when the session has DuckDB telemetry', () => {
    const duckTrends = { ...trends, latestOuting: { ...latestOuting, hasDuckDbTelemetry: true } };

    render(
      <DashboardHero
        trends={duckTrends}
        onSelectSession={vi.fn()}
        onOpenReplay={vi.fn()}
        trackGeometry={mockGeometry}
      />
    );

    const replayBtn = screen.getByTestId('hero-launch-replay-btn');
    expect(replayBtn).toBeInTheDocument();
    expect(replayBtn).toHaveTextContent('Lap telemetry');
    expect(replayBtn.querySelector('svg')).toHaveAttribute('data-replay-glyph', 'telemetry');

    const sessionReplayBtn = screen.getByTestId('hero-session-replay-btn');
    const detailsBtn = screen.getByTestId('hero-inspect-session-btn');
    expect(sessionReplayBtn).toHaveTextContent('Session replay');
    expect(sessionReplayBtn).toHaveAttribute('href', expect.stringContaining('mode=race'));
    expect(replayBtn.compareDocumentPosition(sessionReplayBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sessionReplayBtn.compareDocumentPosition(detailsBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders pace sparkline and recent momentum metrics', () => {
    render(<DashboardHero trends={trends} onSelectSession={vi.fn()} trackGeometry={mockGeometry} />);

    expect(screen.getByTestId('dashboard-pace-sparkline')).toBeInTheDocument();
    expect(screen.getByText(/^Recent form$/i)).toBeInTheDocument();
    expect(screen.getByText('Clean Lap Rate')).toBeInTheDocument();
    expect(screen.getByText('Lap Consistency')).toBeInTheDocument();
    expect(screen.getByText('Race Net Positions')).toBeInTheDocument();
    expect(screen.getAllByText('+7')).toHaveLength(2); // finish gain and net positions
  });

  it.each([
    { position: 8, gridPosition: 15, positionGain: 7, text: '+7' },
    { position: 8, gridPosition: 7, positionGain: -1, text: '-1' },
  ])('preserves the position change for a P$gridPosition start and P$position finish', ({ position, gridPosition, positionGain, text }) => {
    render(<DashboardHero trends={raceTrends({ position, gridPosition, positionGain })} onSelectSession={vi.fn()} trackGeometry={mockGeometry} />);

    expect(screen.getByTestId('hero-finish-gain')).toHaveTextContent(text);
    expect(screen.getByTestId('hero-finish')).toHaveTextContent(`from P${gridPosition}`);
  });

  it('hides the zero change when the finishing position matches the start', () => {
    render(<DashboardHero trends={raceTrends({ position: 1, gridPosition: 1, positionGain: 0 })} onSelectSession={vi.fn()} trackGeometry={mockGeometry} />);

    expect(screen.getByTestId('hero-finish')).toHaveTextContent(/^FinishP1$/);
    expect(screen.queryByTestId('hero-finish-gain')).not.toBeInTheDocument();
  });

  it('omits the starting position and change when they are unknown', () => {
    render(<DashboardHero trends={raceTrends({ position: 1 })} onSelectSession={vi.fn()} trackGeometry={mockGeometry} />);

    expect(screen.getByTestId('hero-finish')).toHaveTextContent('P1');
    expect(screen.queryByTestId('hero-finish-gain')).not.toBeInTheDocument();
    expect(screen.queryByText(/from P/)).not.toBeInTheDocument();
  });

  it.each([
    ['no trends', undefined],
    ['no data', makeDashboardTrends()],
  ])('renders nothing with %s', (_label, empty) => {
    const { container } = render(<DashboardHero trends={empty} onSelectSession={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });
});
