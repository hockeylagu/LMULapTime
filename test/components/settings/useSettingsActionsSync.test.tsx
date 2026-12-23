import { afterEach, describe, it, expect, vi } from 'vitest';
import type React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSettingsActions } from '../../../src/components/settings/useSettingsActions.js';
import type { AppStatus } from '../../../shared/types/index.js';

const status: AppStatus = {
  resultsDir: 'C:\\LMU\\Results',
  resultsExist: true,
  replaysDir: 'C:\\LMU\\Replays',
  replaysExist: true,
  telemetryDir: 'C:\\LMU\\Telemetry',
  telemetryExist: true,
  settingsDir: 'C:\\LMU\\Settings',
  settingsExist: true,
  playerName: 'Player1',
  sessionsCount: 1,
};

function setup(initial: AppStatus | null) {
  return renderHook(({ s }) => useSettingsActions({ status: s, onUpdatePaths: vi.fn() }), { initialProps: { s: initial } });
}

describe('useSettingsActions input sync', () => {
  it('fills the inputs when the first status arrives after mount', () => {
    const { result, rerender } = setup(null);
    expect(result.current.resultsDirInput).toBe('');
    rerender({ s: status });
    expect(result.current.resultsDirInput).toBe('C:\\LMU\\Results');
    expect(result.current.settingsDirInput).toBe('C:\\LMU\\Settings');
    expect(result.current.playerNameInput).toBe('Player1');
  });

  it('keeps a cleared field empty when status refreshes with the same saved values', () => {
    const { result, rerender } = setup(status);
    act(() => {
      result.current.setResultsDirInput('');
      result.current.setPlayerNameInput('');
    });
    rerender({ s: { ...status, sessionsCount: 2 } });
    expect(result.current.resultsDirInput).toBe('');
    expect(result.current.playerNameInput).toBe('');
  });

  it('updates an unedited field when its saved value changes, but not an edited one', () => {
    const { result, rerender } = setup(status);
    act(() => result.current.setReplaysDirInput('D:\\Typing'));
    rerender({ s: { ...status, resultsDir: 'E:\\New', replaysDir: 'E:\\NewReplays' } });
    expect(result.current.resultsDirInput).toBe('E:\\New');
    expect(result.current.replaysDirInput).toBe('D:\\Typing');
  });
});

describe('useSettingsActions setups folder', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves the setups folder with the other folders, normalized, and follows its saved value', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(new Response('{"success":true}', { status: 200 })));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = setup(status);
    act(() => result.current.setSettingsDirInput(' "D:\\Setups\\" '));
    await act(async () => { result.current.handleSaveFolders({ preventDefault: () => {} } as React.SubmitEvent); });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toMatchObject({ settingsDir: 'D:\\Setups' });
    await waitFor(() => expect(result.current.settingsDirInput).toBe('D:\\Setups'));
  });

  it('follows a changed saved setups folder while it is unedited', () => {
    const { result, rerender } = setup(status);
    rerender({ s: { ...status, settingsDir: 'E:\\Saved' } });
    expect(result.current.settingsDirInput).toBe('E:\\Saved');
  });

  it('shows a server refusal under the setups field', async () => {
    const body = JSON.stringify({ error: 'Not a folder path.', field: 'settingsDir' });
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status: 400, headers: { 'Content-Type': 'application/json' } })));
    const { result } = setup(status);
    await act(async () => { result.current.handleSaveFolders({ preventDefault: () => {} } as React.SubmitEvent); });
    expect(result.current.pathErrors.settingsDir).toBe('Not a folder path.');
  });
});

describe('useSettingsActions scan in demo mode', () => {
  afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

  it('scans without saving demo aliases or masked folder paths', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"success":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState(null, '', '/?demo=1#/settings');
    const { result } = setup(status);
    await act(async () => { result.current.handleSaveFolders({ preventDefault: () => {} } as React.SubmitEvent); });
    expect(fetchMock).toHaveBeenCalledWith('/api/scan', expect.objectContaining({ method: 'POST', body: undefined }));
    expect(fetchMock).not.toHaveBeenCalledWith('/api/settings/folders', expect.anything());
  });
});
