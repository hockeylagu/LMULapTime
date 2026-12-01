import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MessageCard } from '../../../../src/components/common/layout/MessageCard.js';

describe('MessageCard', () => {
  it('centers muted text at 48px vertical padding in the panel shell, with its message and action', () => {
    render(
      <MessageCard role="alert" data-testid="failed">
        <p>Could not load</p>
        <button type="button">Try again</button>
      </MessageCard>,
    );

    const card = screen.getByRole('alert');
    expect(card).toBe(screen.getByTestId('failed'));
    expect(card).toHaveClass('bg-lmu-card', 'border', 'border-lmu-border', 'rounded-2xl', 'py-12', 'text-center', 'text-lmu-muted');
    expect(card).toHaveTextContent('Could not load');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('takes a status role and extra classes', () => {
    render(<MessageCard role="status" className="mt-2">No laps yet</MessageCard>);
    expect(screen.getByRole('status')).toHaveClass('py-12', 'mt-2');
    expect(screen.getByRole('status')).toHaveTextContent('No laps yet');
  });
});
