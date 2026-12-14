import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SavedNotice, type SavedNoticeState, type SavedUndo } from '../../../src/components/setups/SavedNotice.js';

// The setup's router keeps no history state: this test gives the notice its own.
const { render } = await vi.importActual<typeof import('@testing-library/react')>('@testing-library/react');

const CAR = 'gt3-bmw-m4-lmgt3';
const reply = (body: unknown, status = 200) => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) });

function renderNotice(notice: SavedNoticeState['savedNotice'] | null, onUndone = vi.fn()) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  global.fetch = vi.fn((path: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    return init?.method === 'DELETE' ? Promise.resolve({ ok: true, status: 204, json: () => Promise.resolve(null) }) : reply({ id: 4 });
  }) as unknown as typeof fetch;
  render(
    <MemoryRouter initialEntries={[{ pathname: `/car/${CAR}/setups`, search: '?a=saved%3A4', state: notice && { savedNotice: notice } }]}>
      <SavedNotice carId={CAR} onUndone={onUndone} />
    </MemoryRouter>,
  );
  return { calls, onUndone };
}

describe('SavedNotice', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows nothing without a save to confirm', () => {
    renderNotice(null);
    expect(screen.queryByTestId('saved-notice')).toBeNull();
  });

  it('confirms a new setup and undoes it by deleting it', async () => {
    const undo: SavedUndo = { kind: 'delete', savedId: 12 };
    const { calls, onUndone } = renderNotice({ name: 'Spa race', overwrote: false, undo });
    expect(screen.getByTestId('saved-notice')).toHaveTextContent('Saved as Spa race');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.queryByTestId('saved-notice')).toBeNull());
    expect(onUndone).toHaveBeenCalledWith(undo);
    expect(calls).toEqual([{ method: 'DELETE', path: `/api/cars/${CAR}/saved-setups/12`, body: undefined }]);
  });

  it('confirms an overwrite and undoes it by writing the setup back as it was', async () => {
    const body = { name: 'Spa race', note: '', circuit: { layoutKey: 'spa_gp', trackVenue: 'Spa', trackCourse: '' }, session: 'race' as const, conditions: 'dry' as const, settings: { VM_REAR_WING: 3 } };
    const { calls, onUndone } = renderNotice({ name: 'Spa race', overwrote: true, undo: { kind: 'restore', savedId: 4, body } });
    expect(screen.getByTestId('saved-notice')).toHaveTextContent('Changes saved to Spa race');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.queryByTestId('saved-notice')).toBeNull());
    expect(onUndone).toHaveBeenCalled();
    expect(calls).toEqual([{ method: 'PUT', path: `/api/cars/${CAR}/saved-setups/4`, body }]);
  });

  it('goes away when dismissed, nothing undone', () => {
    const { calls } = renderNotice({ name: 'Spa race', overwrote: false, undo: { kind: 'delete', savedId: 12 } });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('saved-notice')).toBeNull();
    expect(calls).toEqual([]);
  });
});
