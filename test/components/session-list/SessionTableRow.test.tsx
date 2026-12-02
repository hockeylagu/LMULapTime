import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SessionTableRow } from '../../../src/components/session-list/SessionTableRow.js';
import { makeSessionCard } from '../../helpers/sessionCardFixture.js';

const modifierClick = (el: HTMLElement, init: { ctrlKey?: boolean; metaKey?: boolean }) => {
  // The test DOM cannot open a new tab; swallow the browser default after React has seen the click.
  el.addEventListener('click', (e) => e.preventDefault(), { once: true });
  fireEvent.click(el, init);
};

describe('SessionTableRow', () => {
  const baseSession = makeSessionCard({
    id: 'session-race-1',
    sessionType: 'Race',
    sessionName: 'Race 1',
    timeString: '2026-07-20 15:30',
    trackVenue: 'Autodromo Nazionale Monza',
    trackCourse: 'Grand Prix',
    matchingReplayFile: { name: 'Monza.Vcr', path: 'C:/LMU/Replays/Monza.Vcr' },
    playerDriver: {
      name: 'Player Driver',
      carType: 'Porsche 963',
      carClass: 'Hyper',
      lapsCount: 15,
      bestLapTime: 95.123,
      position: 1,
      gridPosition: 3,
      positionGain: 2,
      driverOrdinal: 0,
      bestLapOrdinal: 3,
    },
  });

  it('renders race session row with position gain, pace badge, and handles row and button clicks', () => {
    const onSelectSession = vi.fn();
    const onOpenReplay = vi.fn();

    render(
      <table>
        <tbody>
          <SessionTableRow
            session={baseSession}
            onSelectSession={onSelectSession}
            onOpenReplay={onOpenReplay}
            showTrackColumn={true}
            paceBadge={{ category: 'Alien', percentage: 99.8 }}
          />
        </tbody>
      </table>
    );

    // The short name, the full one on hover.
    expect(screen.getByText('Monza')).toHaveAttribute('title', 'Autodromo Nazionale Monza');
    expect(screen.getByText('Race 1')).toBeInTheDocument();
    expect(screen.getByText(/P1/)).toBeInTheDocument();
    expect(screen.getByText('+2')).toHaveClass('text-lmu-gain');
    expect(screen.getByText('Porsche 963')).toBeInTheDocument();
    expect(screen.getByTestId('car-class-badge')).toBeInTheDocument();
    expect(screen.getByText('HY')).toBeInTheDocument();
    expect(screen.getByText('1:35.123')).toBeInTheDocument();
    expect(screen.getByText('Alien')).toBeInTheDocument();

    // Click analyze button (with stop propagation)
    const analyzeBtn = screen.getByRole('link', { name: /^Analyze Monza$/ });
    fireEvent.click(analyzeBtn);
    expect(onSelectSession).toHaveBeenCalledWith('session-race-1');

    // Click the entire row
    const row = screen.getByRole('row');
    fireEvent.click(row);
    expect(onSelectSession).toHaveBeenCalledTimes(2);
  });

  it('renders qualifying session with replay indicator and no track column', () => {
    const onSelectSession = vi.fn();
    const onOpenReplay = vi.fn();

    const qualiSession = makeSessionCard({
      ...baseSession,
      id: 'session-quali-1',
      sessionType: 'Qualifying',
      sessionName: 'Qualifying',
      playerDriver: {
        name: 'Player Driver',
        carType: 'BMW M Hybrid V8',
        carClass: 'Hyper',
        lapsCount: 6,
        bestLapTime: 94.8,
        position: 2,
        driverOrdinal: 0,
        bestLapOrdinal: 0,
      },
      matchingReplayFile: {
        name: 'Monza_Quali_2026.Vcr',
        path: 'C:/LMU/Replays/Monza_Quali_2026.Vcr',
      },
    });

    render(
      <table>
        <tbody>
          <SessionTableRow
            session={qualiSession}
            onSelectSession={onSelectSession}
            onOpenReplay={onOpenReplay}
            showTrackColumn={false}
          />
        </tbody>
      </table>
    );

    // Track column hidden
    expect(screen.queryByText('Monza')).not.toBeInTheDocument();
    expect(screen.getByText('Qualifying')).toBeInTheDocument();
    expect(screen.getByText('P2')).toBeInTheDocument();
    expect(screen.getByText('BMW M Hybrid V8')).toBeInTheDocument();

    // Replay indicator clickable
    const replayBtn = screen.getByRole('link', { name: /Open replay telemetry/i });
    fireEvent.click(replayBtn);
    expect(onOpenReplay).toHaveBeenCalledWith('session-quali-1');
  });

  it('renders empty session badge and negative position gain', () => {
    const emptySession = makeSessionCard({
      id: 'empty-sess',
      sessionType: 'Race',
      sessionName: 'Race 2',
      timeString: '2026-07-20 17:00',
      trackVenue: 'Spa Francorchamps',
      playerDriver: {
        name: 'Player',
        carType: 'Oreca 07',
        carClass: 'LMP2',
        lapsCount: 0,
        bestLapTime: null,
        position: 10,
        positionGain: -4,
      },
    });

    render(
      <table>
        <tbody>
          <SessionTableRow
            session={emptySession}
            onSelectSession={vi.fn()}
          />
        </tbody>
      </table>
    );

    expect(screen.getByText('Empty')).toBeInTheDocument();
    expect(screen.getByText('-4')).toHaveClass('text-lmu-loss');
    expect(screen.getByText('--:--.---')).toBeInTheDocument();
    expect(screen.getByText('-')).toBeInTheDocument();
  });

  it('opens the session from the keyboard without double-firing from the inner button', async () => {
    const user = userEvent.setup();
    const onSelectSession = vi.fn();
    render(
      <table><tbody><SessionTableRow session={baseSession} onSelectSession={onSelectSession} /></tbody></table>
    );
    const row = screen.getByRole('row', { name: 'Open session: Race, Monza, 2026-07-20 15:30' });
    row.focus();
    await user.keyboard('{Enter}');
    expect(onSelectSession).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(onSelectSession).toHaveBeenCalledTimes(2);

    screen.getByRole('link', { name: /Analyze/ }).focus();
    await user.keyboard('{Enter}');
    expect(onSelectSession).toHaveBeenCalledTimes(3);
  });

  describe('link clicks', () => {
    const withReplay = makeSessionCard({
      ...baseSession,
      matchingReplayFile: { name: 'Monza.Vcr', path: 'C:/LMU/Replays/Monza.Vcr' },
      playerDriver: { ...baseSession.playerDriver!, bestLapNumber: 4 },
    });
    const setup = () => {
      const onSelectSession = vi.fn();
      const onOpenReplay = vi.fn();
      render(<table><tbody><SessionTableRow session={withReplay} onSelectSession={onSelectSession} onOpenReplay={onOpenReplay} /></tbody></table>);
      return { onSelectSession, onOpenReplay };
    };

    it('opens the session once on a plain click of the track link or chevron', () => {
      const { onSelectSession } = setup();
      fireEvent.click(screen.getByText('Monza'));
      expect(onSelectSession).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('link', { name: /Analyze/ }));
      expect(onSelectSession).toHaveBeenCalledTimes(2);
    });

    it('leaves ctrl-clicks to the browser: no in-app handler, no row handler', () => {
      const { onSelectSession, onOpenReplay } = setup();
      modifierClick(screen.getByText('Monza'), { ctrlKey: true });
      modifierClick(screen.getByRole('link', { name: /Analyze/ }), { metaKey: true });
      modifierClick(screen.getByRole('link', { name: /Open replay telemetry/ }), { ctrlKey: true });
      expect(onSelectSession).not.toHaveBeenCalled();
      expect(onOpenReplay).not.toHaveBeenCalled();
    });

    it('opens the replay once on a plain click, and the link carries the best lap', () => {
      const { onSelectSession, onOpenReplay } = setup();
      const link = screen.getByRole('link', { name: /Open replay telemetry/ });
      expect(link).toHaveAttribute('href', expect.stringContaining('sessionId=session-race-1'));
      expect(link).toHaveAttribute('href', expect.stringContaining('driverOrdinal=0'));
      expect(link).toHaveAttribute('href', expect.stringContaining('lapOrdinal=3'));
      expect(link).not.toHaveAttribute('href', expect.stringContaining('replayName='));
      fireEvent.click(link);
      expect(onOpenReplay).toHaveBeenCalledTimes(1);
      expect(onSelectSession).not.toHaveBeenCalled();
    });
  });

  it('links a listed car to its page without selecting the row', () => {
    const onSelectSession = vi.fn();
    const session = makeSessionCard({ ...baseSession, playerDriver: { ...baseSession.playerDriver!, carType: 'BMW M4 LMGT3', carClass: 'GT3' } });
    render(<table><tbody><SessionTableRow session={session} onSelectSession={onSelectSession} onOpenReplay={vi.fn()} showTrackColumn={true} /></tbody></table>);
    const link = screen.getByRole('link', { name: 'BMW M4 LMGT3' });
    expect(link).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3');
    fireEvent.click(link);
    expect(onSelectSession).not.toHaveBeenCalled();
  });
});
