import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GUEST_MARK_TITLE, PaceBadge } from '../../../src/components/common/PaceBadge.js';

describe('PaceBadge guest mark', () => {
  it('follows a rated badge and a wet one, with its own hover text', () => {
    const { rerender } = render(<PaceBadge category="Good" percentage={102.1} showPercentage guest />);
    expect(screen.getByText('Good')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Guest session' })).toHaveAttribute('title', GUEST_MARK_TITLE);
    rerender(<PaceBadge wet guest />);
    expect(screen.getByText('Wet')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Guest session' })).toBeInTheDocument();
  });

  it('shows alone without a rating, and not at all for the driver\'s own session', () => {
    const { rerender, container } = render(<PaceBadge guest />);
    expect(screen.getByRole('img', { name: 'Guest session' })).toBeInTheDocument();
    rerender(<PaceBadge category="Good" />);
    expect(screen.queryByRole('img', { name: 'Guest session' })).not.toBeInTheDocument();
    rerender(<PaceBadge />);
    expect(container).toBeEmptyDOMElement();
  });
});
