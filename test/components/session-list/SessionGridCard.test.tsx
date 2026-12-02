import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SessionGridCard } from '../../../src/components/session-list/SessionGridCard.js';
import { makeSessionCard } from '../../helpers/sessionCardFixture.js';
import { modifierClick } from '../../helpers/modifierClick.js';

const session = makeSessionCard({
  id: 'session-race-1',
  sessionType: 'Race',
  sessionName: 'Race 1',
  timeString: '2026-07-20 15:30',
  trackVenue: 'Autodromo Nazionale Monza',
  trackCourse: 'Grand Prix',
  matchingReplayFile: { name: 'Monza.Vcr', path: 'C:/LMU/Replays/Monza.Vcr' },
  playerDriver: {
    name: 'Player Driver', carType: 'Porsche 963', carClass: 'Hyper', lapsCount: 15, bestLapTime: 95.123,
 position: 1, gridPosition: 3, positionGain: 2, bestLapNumber: 4, driverOrdinal: 0, bestLapOrdinal: 3,
  },
});

function setup() {
  const onSelectSession = vi.fn();
  const onOpenReplay = vi.fn();
  render(<SessionGridCard session={session} onSelectSession={onSelectSession} onOpenReplay={onOpenReplay} />);
  return { onSelectSession, onOpenReplay, overlay: screen.getByRole('link', { name: /Open session:/ }) };
}

describe('SessionGridCard links', () => {
  it('selects the session once on a plain click of the overlay link', () => {
    const { onSelectSession, overlay } = setup();
    expect(overlay).toHaveAttribute('href', '/session/session-race-1');
    expect(fireEvent.click(overlay)).toBe(false);
    expect(onSelectSession).toHaveBeenCalledTimes(1);
    expect(onSelectSession).toHaveBeenCalledWith('session-race-1');
  });

  it('leaves ctrl and meta clicks of the overlay link to the browser', () => {
    const { onSelectSession, overlay } = setup();
    modifierClick(overlay, { ctrlKey: true });
    modifierClick(overlay, { metaKey: true });
    expect(onSelectSession).not.toHaveBeenCalled();
  });

  it('links the replay indicator to the best lap and opens it once without selecting the card', () => {
    const { onSelectSession, onOpenReplay } = setup();
    const replayLink = screen.getByRole('link', { name: /Open replay telemetry/ });
    expect(replayLink).toHaveAttribute('href', expect.stringContaining('sessionId=session-race-1'));
    expect(replayLink).toHaveAttribute('href', expect.stringContaining('driverOrdinal=0'));
    expect(replayLink).toHaveAttribute('href', expect.stringContaining('lapOrdinal=3'));
    expect(replayLink).not.toHaveAttribute('href', expect.stringContaining('replayName='));
    fireEvent.click(replayLink);
    expect(onOpenReplay).toHaveBeenCalledTimes(1);
    expect(onOpenReplay).toHaveBeenCalledWith('session-race-1');
    expect(onSelectSession).not.toHaveBeenCalled();
  });
});

describe('SessionGridCard car link', () => {
  it('links a listed car to its page above the overlay without selecting the card', () => {
    const onSelectSession = vi.fn();
    const bmw = makeSessionCard({ ...session, playerDriver: { ...session.playerDriver!, carType: 'BMW M4 LMGT3', carClass: 'GT3' } });
    render(<SessionGridCard session={bmw} onSelectSession={onSelectSession} onOpenReplay={vi.fn()} />);
    const link = screen.getByRole('link', { name: 'BMW M4 LMGT3' });
    expect(link).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3');
    expect(link).toHaveClass('relative', 'z-10');
    fireEvent.click(link);
    expect(onSelectSession).not.toHaveBeenCalled();
  });

  it('leaves a car off the list as plain text', () => {
    const mod = makeSessionCard({ ...session, playerDriver: { ...session.playerDriver!, carType: 'Some Mod GT3', carClass: 'GT3' } });
    render(<SessionGridCard session={mod} onSelectSession={vi.fn()} onOpenReplay={vi.fn()} />);
    expect(screen.getByText('Some Mod GT3').closest('a')).toBeNull();
  });
});

describe('SessionGridCard finish', () => {
  it('shows the finish and places gained within the class, not overall', () => {
    const multiClass = makeSessionCard({
      ...session,
      playerDriver: { ...session.playerDriver, position: 19, gridPosition: 37, positionGain: 18, classPosition: 4, classGridPosition: 9, classPositionGain: 5 },
    });
    render(<SessionGridCard session={multiClass} onSelectSession={vi.fn()} onOpenReplay={vi.fn()} />);
    expect(screen.getByTitle('Started P9, finished P4')).toHaveTextContent('FinishP4+5');
  });
});
