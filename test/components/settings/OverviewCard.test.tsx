import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { OverviewCard } from '../../../src/components/settings/OverviewCard.js';
import type { AppStatus } from '../../../shared/types/index.js';
import type { ReplayCacheState } from '../../../src/components/settings/replays/useReplayCache.js';

const status = (sessions: number): AppStatus => ({
  resultsDir: 'C:\\LMU\\Results',
  resultsExist: true,
  replaysDir: 'C:\\LMU\\Replays',
  replaysExist: true,
  sessionsCount: sessions,
  sqliteCache: { sessionsCount: sessions, lastSyncedAt: null, dbSizeBytes: 1024, telemetryFilesCount: 3 },
});

const replay = { counts: { total: 4, archived: 1 } } as unknown as ReplayCacheState;

const renderCard = (sessions: number, onClearSessions = vi.fn()) =>
  render(<OverviewCard status={status(sessions)} replay={replay} isClearingSessions={false} onClearSessions={onClearSessions} sessionsMessage={null} />);

  const packageLine = (state: 'absent' | 'invalid' | 'ready') => {
    const { unmount } = render(<OverviewCard status={{ ...status(3), dataPlugin: { revision: 'none', state } }} replay={replay}
      isClearingSessions={false} onClearSessions={vi.fn()} sessionsMessage={null} />);
    const text = screen.getByText('Track data package').parentElement!.textContent;
    unmount();
    return text;
  };

describe('OverviewCard', () => {
  it('shows supplemental live recording files separately from native telemetry', () => {
    const appStatus = status(3);
    appStatus.sqliteCache!.liveTelemetryFilesCount = 12;
    const { rerender } = render(<OverviewCard status={appStatus} replay={replay}
      isClearingSessions={false} onClearSessions={vi.fn()} sessionsMessage={null} />);
    expect(within(screen.getByText('Live telemetry files').parentElement!).getByText('12')).toBeInTheDocument();
    expect(within(screen.getByText('Telemetry files').parentElement!).getByText('3')).toBeInTheDocument();
    appStatus.sqliteCache!.liveTelemetryFilesCount = 0;
    rerender(<OverviewCard status={appStatus} replay={replay}
      isClearingSessions={false} onClearSessions={vi.fn()} sessionsMessage={null} />);
    expect(screen.getByText('No live recordings yet')).toBeInTheDocument();
    delete appStatus.sqliteCache!.liveTelemetryFilesCount;
    rerender(<OverviewCard status={appStatus} replay={replay}
      isClearingSessions={false} onClearSessions={vi.fn()} sessionsMessage={null} />);
    expect(screen.getByText('Live telemetry files').nextElementSibling).toHaveTextContent('—');
  });

  it('says whether the optional track data package is loaded', () => {
    expect(packageLine('absent')).toContain('Not installed');
    expect(packageLine('invalid')).toContain('Could not be loaded');
    expect(packageLine('ready')).toBe('Track data packageInstalled');
  });

  it('scopes the clear action to parsed sessions and does nothing until confirmed', () => {
    const onClear = vi.fn();
    renderCard(1, onClear);
    fireEvent.click(screen.getByRole('button', { name: /clear parsed sessions/i }));
    expect(screen.getByText('Clear 1 parsed session?')).toBeInTheDocument();
    expect(onClear).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('cancels the confirm without clearing', () => {
    const onClear = vi.fn();
    renderCard(5, onClear);
    fireEvent.click(screen.getByRole('button', { name: /clear parsed sessions/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClear).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /clear parsed sessions/i })).toBeInTheDocument();
  });

  it('disables clearing when there are no parsed sessions and shows "Never" for last sync', () => {
    renderCard(0);
    expect(screen.getByRole('button', { name: /clear parsed sessions/i })).toBeDisabled();
    expect(screen.getByText('Never')).toBeInTheDocument();
  });
});
