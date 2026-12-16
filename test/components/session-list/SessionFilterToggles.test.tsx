import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SessionFilterToggles } from '../../../src/components/session-list/SessionFilterToggles.js';

const renderToggles = (over: Partial<React.ComponentProps<typeof SessionFilterToggles>> = {}) => {
  const props = { hideEmpty: false, setHideEmpty: vi.fn(), emptyCount: 2, hasReplay: false, setHasReplay: vi.fn(), replayCount: 5, ...over };
  render(<SessionFilterToggles {...props} />);
  return props;
};

describe('SessionFilterToggles', () => {
  it('turns the replay filter on, with its count and what a click does', () => {
    const props = renderToggles();
    const button = screen.getByRole('button', { name: /Filter sessions with replay/i });
    expect(button).toHaveTextContent('Has Replay');
    expect(button).toHaveTextContent('5');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveAttribute('title', expect.stringContaining('Filter to sessions with recorded replay'));
    fireEvent.click(button);
    expect(props.setHasReplay).toHaveBeenCalledWith(true);
  });

  it('shows a pressed filter as a neutral chip that turns it off', () => {
    const props = renderToggles({ hideEmpty: true, hasReplay: true });
    const replay = screen.getByRole('button', { name: /Filter sessions with replay/i });
    expect(replay).toHaveClass('bg-lmu-raised');
    expect(replay).toHaveAttribute('title', expect.stringContaining('Showing only sessions with recorded replay'));
    const empty = screen.getByRole('button', { name: /Hide Empty Sessions/i });
    expect(empty).toHaveAttribute('aria-pressed', 'true');
    expect(empty).toHaveAttribute('title', expect.stringContaining('Hiding empty sessions'));
    fireEvent.click(empty);
    expect(props.setHideEmpty).toHaveBeenCalledWith(false);
  });

  it('leaves the replay filter out where the list has none', () => {
    renderToggles({ setHasReplay: undefined });
    expect(screen.queryByRole('button', { name: /Filter sessions with replay/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Hide Empty Sessions/i })).toBeInTheDocument();
  });
});
