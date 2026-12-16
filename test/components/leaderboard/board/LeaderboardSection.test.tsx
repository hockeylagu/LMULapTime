import { playerEntry } from '../../../../shared/domain/leaderboard.js';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { LeaderboardSection, LeaderboardSectionProps } from '../../../../src/components/leaderboard/board/LeaderboardSection.js';
import { rankForTime } from '../../../../src/components/leaderboard/board/StandingHeader.js';
import { BENCHMARK, board } from './leaderboardFixtures.js';
import { boardLapId } from '../../../../src/components/leaderboard/board/leaderboardLaps.js';

const renderSection = (props: Partial<LeaderboardSectionProps> = {}) => {
  const handlers = { onScopeChange: vi.fn(), onCompare: vi.fn(), onTelemetry: vi.fn() };
  render(
    <LeaderboardSection
      board={board(40, 30, BENCHMARK)}
      loading={false}
      error={null}
      carClass="GT3"
      scope="class"
      playerCarType="Ferrari 296 LMGT3"
      {...handlers}
      {...props}
    />
  );
  return handlers;
};

describe('LeaderboardSection', () => {
  it('shows where the player stands: rank, gap to P1, pace band and sector ranks', () => {
    renderSection();
    expect(screen.getByText('Your rank').parentElement).toHaveTextContent('P30/40top 75%');
    expect(screen.getByText('Gap to P1').parentElement).toHaveTextContent('+2.900');
    expect(screen.getByText('Vs alien target').parentElement).toHaveTextContent('102.8%Good');
    expect(screen.getByText('S1 P30')).toBeInTheDocument();
  });

  it('lists the top and the drivers around the player', () => {
    renderSection();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Driver 1')).toBeInTheDocument();
    expect(within(table).queryByText('Driver 20')).not.toBeInTheDocument();
    expect(within(table).getByText('Me')).toBeInTheDocument();
    expect(within(table).getByText('100% Alien')).toBeInTheDocument();
    expect(within(table).getByLabelText(/Alien pace, 100%/)).toHaveRole('row');
  });

  it('links each best lap car to its page, in the board class', () => {
    renderSection();
    const links = within(screen.getByRole('table')).getAllByRole('link', { name: 'Ferrari 296 LMGT3' });
    expect(links[0]).toHaveAttribute('href', '/car/gt3-ferrari-296-lmgt3');
    expect(links[0]).toHaveAttribute('title', 'Open the Ferrari 296 LMGT3 page');
  });

  it('leaves the car as text when the board class does not list it', () => {
    renderSection({ carClass: 'Hyper' });
    expect(within(screen.getByRole('table')).queryByRole('link', { name: 'Ferrari 296 LMGT3' })).toBeNull();
  });

  it('shows everyone on demand when expanded', () => {
    renderSection({ board: board(28, 25, BENCHMARK) });
    const table = screen.getByRole('table');
    expect(within(table).queryByText('Driver 15')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\d+ more drivers/ }));
    expect(within(table).getByText('Driver 15')).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Benchmark Pace' })).toBeInTheDocument();
  });

  it('compares with a driver and opens the telemetry of both laps', () => {
    const { onCompare, onTelemetry } = renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'Compare with Driver 29' }));
    expect(onCompare).toHaveBeenCalledWith(expect.objectContaining({ driverName: 'Driver 29' }));
    fireEvent.click(screen.getByRole('link', { name: 'Telemetry against Driver 29' }));
    expect(onTelemetry).toHaveBeenCalledWith(expect.objectContaining({ driverName: 'Driver 29' }));
    expect(screen.queryByRole('button', { name: 'Compare with Me' })).not.toBeInTheDocument();
  });

  it("opens the session and the telemetry of the player's own best lap", () => {
    const onOpenSession = vi.fn();
    const { onTelemetry } = renderSection({ onOpenSession });
    fireEvent.click(screen.getByRole('link', { name: 'Open the session of your best lap' }));
    expect(onOpenSession).toHaveBeenCalledWith('s-Me');
    fireEvent.click(screen.getByRole('link', { name: 'Telemetry of your best lap' }));
    expect(onTelemetry).toHaveBeenCalledWith(expect.objectContaining({ driverName: 'Me', isPlayer: true }));
    expect(screen.getAllByRole('link', { name: /Open the session/ })).toHaveLength(1);
  });

  it('marks the rival, and offers to make any driver ahead the rival', () => {
    const onPin = vi.fn();
    renderSection({ rivalName: 'Driver 29', onPin });
    const table = screen.getByRole('table');
    expect(within(table).getByText('Driver 29').parentElement).toHaveTextContent('Rival');
    expect(screen.queryByRole('button', { name: 'Make Driver 29 your rival' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make Driver 31 your rival' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Make Driver 28 your rival' }));
    expect(onPin).toHaveBeenCalledWith('Driver 28');
  });

  it('greys out the telemetry of a lap without a replay', () => {
    const b = board(5, 5);
    b.entries[1] = { ...b.entries[1], bestLap: { ...b.entries[1].bestLap, telemetryAvailable: false } };
    renderSection({ board: b });
    expect(screen.getByRole('button', { name: 'Telemetry against Driver 2' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Telemetry against Driver 1' })).toBeInTheDocument();
  });

  it('switches between the whole class and the player car, and between orders', () => {
    const { onScopeChange } = renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'My car' }));
    expect(onScopeChange).toHaveBeenCalledWith('car');
    expect(screen.getByRole('columnheader', { name: /Best Lap/ })).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(screen.getByRole('button', { name: 'Best S2' }));
    expect(screen.getByRole('columnheader', { name: /Best S2/ })).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByRole('columnheader', { name: /Best Lap/ })).toHaveAttribute('aria-sort', 'none');
    expect(within(screen.getByRole('table')).queryByLabelText(/Alien pace/)).not.toBeInTheDocument();
  });

  it('rates every best lap against the benchmark, and marks the best sectors in their sector colours', () => {
    renderSection();
    const table = screen.getByRole('table');
    const leader = within(table).getByText('Driver 1').closest('tr') as HTMLTableRowElement;
    expect(leader).toHaveTextContent('Alien100.0%');
    const [s1, s3] = within(leader).getAllByText('0:30.000');
    expect(s1).toHaveClass('text-lmu-sector-1');
    expect(within(leader).getByText('0:40.000')).toHaveClass('text-lmu-sector-2');
    expect(s3).toHaveClass('text-lmu-sector-3');
    const me = within(table).getByText('Me').closest('tr') as HTMLTableRowElement;
    expect(me).toHaveTextContent('Good102.8%');
    expect(within(me).getAllByText('0:30.870')[0]).not.toHaveClass('text-lmu-sector-1');
  });

  it('invites the player to drive when they are not on the board, and says why a board failed', () => {
    renderSection({ board: board(3, null) });
    expect(screen.getByText(/no clean dry lap here/)).toBeInTheDocument();
  });

  it('shows the error of a board that could not be loaded', () => {
    renderSection({ board: null, error: 'Database is locked' });
    expect(screen.getByRole('alert')).toHaveTextContent('Database is locked');
  });
});

describe('rankForTime', () => {
  it('ranks a time among the other drivers', () => {
    const b = board(10, 8);
    expect(rankForTime(b, 100.25, playerEntry(b)!)).toBe(4);
    expect(rankForTime(b, 99, playerEntry(b)!)).toBe(1);
  });
});

describe('LeaderboardSection compare bar', () => {
  it('points to the comparison once another driver is in it', () => {
    const fixture = board(40, 30, BENCHMARK);
    const other = fixture.entries.find((e) => !e.isPlayer)!;
    const player = fixture.entries.find((e) => e.isPlayer)!;
    const onGoToCompare = vi.fn();
    const { rerender } = render(
      <LeaderboardSection board={fixture} loading={false} error={null} carClass="GT3" scope="class" playerCarType="Ferrari 296 LMGT3"
        onScopeChange={vi.fn()} onCompare={vi.fn()} onGoToCompare={onGoToCompare} comparedLapIds={[boardLapId(player)]} />
    );
    expect(screen.queryByRole('button', { name: /Go to compare/ })).not.toBeInTheDocument();
    rerender(
      <LeaderboardSection board={fixture} loading={false} error={null} carClass="GT3" scope="class" playerCarType="Ferrari 296 LMGT3"
        onScopeChange={vi.fn()} onCompare={vi.fn()} onGoToCompare={onGoToCompare} comparedLapIds={[boardLapId(player), boardLapId(other)]} />
    );
    expect(screen.getByRole('status')).toHaveTextContent('1 lap from the board in the comparison');
    fireEvent.click(screen.getByRole('button', { name: /Go to compare/ }));
    expect(onGoToCompare).toHaveBeenCalled();
  });
});

describe('LeaderboardSection hardening', () => {
  it('offers to load the board again after an error', () => {
    const retry = vi.fn();
    renderSection({ board: null, error: 'Database is locked', retry });
    expect(screen.getByRole('alert')).toHaveTextContent('Database is locked');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });

  it('counts a small field instead of a top percentage', () => {
    renderSection({ board: board(4, 3, BENCHMARK) });
    expect(screen.getByText('Your rank').parentElement).toHaveTextContent('P3/4of 4 drivers');
  });
});
