import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { SectionCard } from '../../../../src/components/common/layout/SectionCard.js';

describe('SectionCard', () => {
  it('renders a region named by its Panel Heading, with a muted icon, count, subtitle, actions and body', () => {
    render(
      <SectionCard
        icon={Clock}
        title="Laps"
        count={0}
        subtitle="Click a lap to show its events."
        actions={<button type="button">Compare</button>}
        data-testid="laps-card"
      >
        <p>Body</p>
      </SectionCard>,
    );

    const heading = screen.getByRole('heading', { level: 3, name: 'Laps 0' });
    expect(heading).toHaveClass('text-sm', 'font-bold', 'uppercase', 'tracking-wider', 'text-lmu-text');
    const icon = heading.querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveClass('text-lmu-muted');
    expect(heading).not.toHaveAttribute('tabindex');

    const region = screen.getByRole('region', { name: 'Laps 0' });
    expect(region).toBe(screen.getByTestId('laps-card'));
    expect(region).toHaveClass('p-6', 'rounded-2xl');
    expect(heading.parentElement?.parentElement).toHaveClass('border-b', 'border-lmu-border/60', 'pb-3');
    expect(screen.getByText('Click a lap to show its events.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compare' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('takes a heading id, level and tab index, an aria-label, and the compact padding', () => {
    render(
      <SectionCard icon={Clock} title="Overview" headingId="overview-heading" headingLevel="h2" headingTabIndex={-1} aria-label="Summary" compact className="relative" />,
    );

    const heading = screen.getByRole('heading', { level: 2, name: 'Overview' });
    expect(heading).toHaveAttribute('id', 'overview-heading');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveClass('focus-visible:outline-2');

    const region = screen.getByRole('region', { name: 'Summary' });
    expect(region).not.toHaveAttribute('aria-labelledby');
    expect(region).toHaveClass('p-4', 'relative');
    // Nothing under the heading: no hairline.
    expect(heading.parentElement?.parentElement).not.toHaveClass('border-b');
  });

  it('gives a compact card a tighter heading: 6px over the hairline and 8px over the body', () => {
    render(<SectionCard icon={Clock} title="Circuits" compact><p>Body</p></SectionCard>);
    const region = screen.getByRole('region', { name: 'Circuits' });
    expect(region).toHaveClass('p-4', 'space-y-2');
    expect(region).not.toHaveClass('space-y-4');
    expect(screen.getByRole('heading', { level: 3, name: 'Circuits' }).parentElement?.parentElement).toHaveClass('border-b', 'pb-1.5');
  });
});
