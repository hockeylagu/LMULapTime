import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Flag } from 'lucide-react';
import { PageHeader } from '../../../../src/components/common/layout/PageHeader.js';

describe('PageHeader', () => {
  it('renders the heading, decorative icon, subtitle, and optional actions', () => {
    const { rerender } = render(
      <PageHeader
        icon={Flag}
        title="Tracks"
        subtitle="Personal bests and benchmark pace"
      />,
    );

    const heading = screen.getByRole('heading', { level: 2, name: 'Tracks' });
    expect(heading).toBeInTheDocument();
    expect(heading.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Personal bests and benchmark pace')).toBeInTheDocument();

    rerender(
      <PageHeader
        icon={Flag}
        title="Tracks"
        subtitle="Personal bests and benchmark pace"
        actions={<button type="button">Filter</button>}
      />,
    );
    expect(screen.getByRole('button', { name: 'Filter' })).toBeInTheDocument();
  });
});
