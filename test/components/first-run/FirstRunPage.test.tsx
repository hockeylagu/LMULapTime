import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AppStatus, ScanStatus } from '../../../shared/types/index.js';
import { FirstRunPage } from '../../../src/components/first-run/FirstRunPage.js';

const status = (values: Partial<AppStatus> = {}): AppStatus => ({
  resultsDir: 'C:\\LMU\\UserData\\LOG\\Results', resultsExist: true, replaysDir: 'C:\\LMU\\UserData\\Replays', replaysExist: true,
  telemetryExist: true, gameFolder: 'C:\\LMU\\UserData', playerName: 'Test Driver', sessionsCount: 0, dataPlugin: { revision: 'none', state: 'absent' }, ...values,
});
const scan = (values: object): ScanStatus => values as ScanStatus;
const notFound = status({ gameFolder: null, resultsExist: false, playerName: '' });

describe('FirstRunPage', () => {
  beforeEach(() => { global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) })) as unknown as typeof fetch; });

  it('shows the found folder, the driver and the scan progress', () => {
    render(<FirstRunPage status={status()} scan={scan({ sessionScan: { running: true, processed: 3, total: 24 } })} onRefresh={vi.fn()} />);
    expect(screen.getByText('C:\\LMU\\UserData')).toBeInTheDocument();
    expect(screen.getByText('Driver: Test Driver')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Reading result 3 of 24.');
    expect(screen.queryByRole('button', { name: 'Scan again' })).toBeNull();
    expect(screen.queryByLabelText('Game folder')).toBeNull();
  });

  it('says what to do when the scan found nothing, failed or waits for the game', () => {
    const onRefresh = vi.fn();
    const { rerender } = render(<FirstRunPage status={status({ playerName: '' })} scan={null} onRefresh={onRefresh} />);
    expect(screen.getByRole('status')).toHaveTextContent('No results yet');
    expect(screen.getByRole('link', { name: 'Enter your in-game name' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Scan again' }));
    expect(onRefresh).toHaveBeenCalledWith(true);
    rerender(<FirstRunPage status={status()} scan={scan({ sessionScan: { running: false, error: 'disk is gone' } })} onRefresh={onRefresh} />);
    expect(screen.getByRole('alert')).toHaveTextContent('disk is gone');
    rerender(<FirstRunPage status={status()} scan={scan({ heldForLiveSession: true })} onRefresh={onRefresh} />);
    expect(screen.getByRole('status')).toHaveTextContent('read when the session ends');
  });

  it('asks for the game folder when it is not found, and only for that', async () => {
    const onRefresh = vi.fn();
    render(<FirstRunPage status={notFound} scan={null} onRefresh={onRefresh} />);
    expect(screen.queryByText('Your sessions')).toBeNull();
    const use = screen.getByRole('button', { name: 'Use this folder' });
    fireEvent.click(use);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the folder');
    expect(global.fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Game folder'), { target: { value: '"D:/Games/Le Mans Ultimate/"' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(use);
    await waitFor(() => expect(onRefresh).toHaveBeenCalledWith(false));
    expect(global.fetch).toHaveBeenCalledWith('/api/settings/game-folder',
      expect.objectContaining({ body: JSON.stringify({ folder: 'D:\\Games\\Le Mans Ultimate' }) }));
  });

  it("shows the server's reason for refusing a folder", async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({ error: 'No Le Mans Ultimate data in this folder.' }) })) as unknown as typeof fetch;
    const onRefresh = vi.fn();
    render(<FirstRunPage status={notFound} scan={null} onRefresh={onRefresh} />);
    fireEvent.change(screen.getByLabelText('Game folder'), { target: { value: 'D:\\Games' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No Le Mans Ultimate data in this folder.');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('names what the optional package adds only while it is missing', () => {
    const { rerender } = render(<FirstRunPage status={status()} scan={null} onRefresh={vi.fn()} />);
    expect(screen.getByText(/not offered for download/)).toBeInTheDocument();
    rerender(<FirstRunPage status={status({ dataPlugin: { revision: 'r1', state: 'ready' } })} scan={null} onRefresh={vi.fn()} />);
    expect(screen.queryByText(/not offered for download/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Try the live dashboard demo' })).toHaveAttribute('href', '/live?demo=1');
  });

  it('says how the game comes to write a recording folder that is missing', () => {
    const { rerender } = render(<FirstRunPage status={status()} scan={null} onRefresh={vi.fn()} />);
    expect(screen.queryByText(/No folder yet/)).toBeNull();
    rerender(<FirstRunPage status={status({ replaysExist: false, telemetryExist: false })} scan={null} onRefresh={vi.fn()} />);
    expect(screen.getByText(/turn on "Record Replays"/)).toBeInTheDocument();
    expect(screen.getByText(/turn on "Automatically Record Telemetry"/)).toBeInTheDocument();
  });
});
