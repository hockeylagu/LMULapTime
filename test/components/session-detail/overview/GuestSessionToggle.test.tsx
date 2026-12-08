import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GuestSessionToggle } from '../../../../src/components/session-detail/overview/GuestSessionToggle.js';

const respond = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, statusText: '', json: () => Promise.resolve(body),
  headers: new Headers({ 'content-type': 'application/json' }) } as unknown as Response);

describe('GuestSessionToggle', () => {
  afterEach(() => vi.restoreAllMocks());

  it('marks the session as a guest\'s and clears it again', async () => {
    const fetchMock = vi.spyOn(global, 'fetch')
      .mockImplementationOnce(() => respond(200, { guest: true }))
      .mockImplementationOnce(() => respond(200, { guest: false }));
    render(<GuestSessionToggle sessionId="a b" guest={false} />);
    const button = screen.getByRole('button', { name: 'Guest' });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Guest', pressed: true })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/sessions/a%20b/guest', expect.objectContaining({ method: 'PUT', body: '{"guest":true}' }));

    fireEvent.click(screen.getByRole('button', { name: 'Guest' }));
    expect(await screen.findByRole('button', { name: 'Guest', pressed: false })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/sessions/a%20b/guest', expect.objectContaining({ body: '{"guest":false}' }));
  });

  it('keeps the mark and shows the server\'s refusal', async () => {
    vi.spyOn(global, 'fetch').mockImplementationOnce(() => respond(404, { error: 'Session not found' }));
    render(<GuestSessionToggle sessionId="gone" guest />);
    fireEvent.click(screen.getByRole('button', { name: 'Guest' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Session not found');
    expect(screen.getByRole('button', { name: 'Guest' })).toHaveAttribute('aria-pressed', 'true');
  });
});
