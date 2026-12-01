import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DashboardPaceSparkline } from '../../../src/components/dashboard/DashboardPaceSparkline.js';
import type { DashboardRecentPacePoint } from '../../../shared/types/dashboard.js';

describe('DashboardPaceSparkline component', () => {
  it('renders fallback message when fewer than 2 pace points exist', () => {
    const { container } = render(
      <DashboardPaceSparkline points={[]} paceDelta={null} paceTrendDirection="none" />
    );
    expect(container).toHaveTextContent(/Complete more timed sessions to track pace progression/i);

    const singlePoint: DashboardRecentPacePoint[] = [
      {
        id: 'sess-1',
        trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '',
        carType: 'BMW M4',
        timeString: '2026/09/20 14:00',
        bestLapTime: 138.5,
        pacePercentage: 103.5,
      },
    ];
    const { container: containerSingle } = render(
      <DashboardPaceSparkline points={singlePoint} paceDelta={null} paceTrendDirection="none" />
    );
    expect(containerSingle).toHaveTextContent(/Complete more timed sessions to track pace progression/i);
  });

  it('renders pace trajectory and data points with aspect-square circular markers', () => {
    const points: DashboardRecentPacePoint[] = [
      {
        id: 'sess-1',
        trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '',
        carType: 'BMW M4',
        timeString: '2026/09/20 14:00',
        bestLapTime: 138.5,
        pacePercentage: 103.5,
      },
      {
        id: 'sess-2',
        trackVenue: 'Autodromo Nazionale Monza', trackCourse: '',
        carType: 'BMW M4',
        timeString: '2026/09/22 14:00',
        bestLapTime: 108.2,
        pacePercentage: 102.8,
      },
      {
        id: 'sess-3',
        trackVenue: 'Circuit de la Sarthe', trackCourse: '',
        carType: 'Corvette Z06',
        timeString: '2026/09/23 22:30',
        bestLapTime: 240.47,
        pacePercentage: 102.4,
      },
    ];

    const { container } = render(
      <DashboardPaceSparkline
        points={points}
        paceDelta={1.1}
        paceTrendDirection="improving"
      />
    );

    // Title and badge
    expect(screen.getByText('Pace Trajectory')).toBeInTheDocument();
    expect(screen.getByText('1.10% faster ↗')).toBeInTheDocument();

    // The latest pace is the headline; the axis names the first and last session dates
    expect(screen.getByText('102.4%')).toBeInTheDocument();
    expect(screen.getByText('2026/09/20')).toBeInTheDocument();
    expect(screen.getByText('2026/09/23')).toBeInTheDocument();

    // SVG path exists
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg?.querySelector('path[d]')).toBeInTheDocument();

    // Markers must use aspect-square rounded-full to ensure they are never squished ovals
    const dots = container.querySelectorAll('.aspect-square.rounded-full');
    expect(dots).toHaveLength(3);

    // The latest dot should have the highlighted size and border styling; its hover names the circuit by its short name
    const latestDot = dots[2];
    expect(latestDot).toHaveClass('w-2.5');
    expect(latestDot).toHaveClass('h-2.5');
    expect(latestDot).toHaveAttribute('title', 'Le Mans · 4:00.470 (102.4%)');
  });

  it('renders declining and steady badges correctly based on trend direction', () => {
    const points: DashboardRecentPacePoint[] = [
      { id: '1', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW', timeString: '2026/09/20', bestLapTime: 120, pacePercentage: 102.0 },
      { id: '2', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW', timeString: '2026/09/21', bestLapTime: 122, pacePercentage: 103.5 },
    ];

    const { rerender } = render(
      <DashboardPaceSparkline points={points} paceDelta={-1.5} paceTrendDirection="declining" />
    );
    // 102.0% then 103.5% of the benchmark: slower, said in words rather than a signed delta.
    expect(screen.getByText('1.50% slower ↘')).toHaveClass('text-lmu-text-soft');

    rerender(
      <DashboardPaceSparkline points={points} paceDelta={0.05} paceTrendDirection="steady" />
    );
    expect(screen.getByText('Steady Pace →')).toBeInTheDocument();
  });

  it('keeps small changes small', () => {
    const points: DashboardRecentPacePoint[] = [
      { id: '1', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW', timeString: '2026/09/20', bestLapTime: 120, pacePercentage: 110.0 },
      { id: '2', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW', timeString: '2026/09/21', bestLapTime: 120, pacePercentage: 110.2 },
    ];
    const { container } = render(<DashboardPaceSparkline points={points} paceDelta={-0.2} paceTrendDirection="steady" />);

    // A 0.2% change spans well under the chart's height (1.5% minimum range): top dot ~40%, bottom ~60%.
    const tops = [...container.querySelectorAll<HTMLElement>('.aspect-square.rounded-full')].map(d => parseFloat(d.style.top));
    expect(Math.abs(tops[1] - tops[0])).toBeLessThan(20);
  });
});
