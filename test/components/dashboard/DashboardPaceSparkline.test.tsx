import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  DashboardPaceSparkline,
  paceDomain,
  RecentFormTooltip,
} from '../../../src/components/dashboard/DashboardPaceSparkline.js';
import type { DashboardRecentPacePoint } from '../../../shared/types/dashboard.js';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AreaChart: ({
    children,
    data,
    onClick,
  }: {
    children: React.ReactNode;
    data: DashboardRecentPacePoint[];
    onClick?: (state: { activeTooltipIndex: string }) => void;
  }) => (
    <div data-testid="recharts-area-chart">
      {data.map((point, index) => (
        <button
          key={point.id || index}
          type="button"
          data-testid={`sparkline-point-${index}`}
          onClick={() => onClick?.({ activeTooltipIndex: String(index) })}
        />
      ))}
      {children}
    </div>
  ),
  XAxis: () => null,
  YAxis: ({ domain, reversed }: { domain?: [number, number]; reversed?: boolean }) => (
    <div data-testid="sparkline-yaxis" data-domain={domain?.join(',')} data-reversed={String(Boolean(reversed))} />
  ),
  Tooltip: () => null,
  Area: () => null,
}));

const samplePoints: DashboardRecentPacePoint[] = [
  {
    id: 'sess-1',
    trackVenue: 'Circuit de Spa-Francorchamps',
    trackCourse: '',
    carType: 'BMW M4',
    timeString: '2026/09/20 14:00',
    bestLapTime: 138.5,
    pacePercentage: 103.5,
    paceCategory: 'Good',
  },
  {
    id: 'sess-2',
    trackVenue: 'Autodromo Nazionale Monza',
    trackCourse: '',
    carType: 'BMW M4',
    timeString: '2026/09/22 14:00',
    bestLapTime: 108.2,
    pacePercentage: 102.8,
    paceCategory: 'Good',
  },
  {
    id: 'sess-3',
    trackVenue: 'Circuit de la Sarthe',
    trackCourse: '',
    carType: 'Corvette Z06',
    timeString: '2026/09/23 22:30',
    bestLapTime: 240.47,
    pacePercentage: 102.4,
    paceCategory: 'Good',
  },
];

describe('DashboardPaceSparkline component', () => {
  it('renders fallback message when fewer than 2 pace points exist', () => {
    const { container } = render(
      <DashboardPaceSparkline points={[]} paceDelta={null} paceTrendDirection="none" />
    );
    expect(container).toHaveTextContent(/Complete more timed sessions to track pace progression/i);

    const { container: containerSingle } = render(
      <DashboardPaceSparkline points={[samplePoints[0]]} paceDelta={null} paceTrendDirection="none" />
    );
    expect(containerSingle).toHaveTextContent(/Complete more timed sessions to track pace progression/i);
  });

  it('renders headline pace, improving trend badge, and opens the clicked session', () => {
    const onSelectSession = vi.fn();
    render(
      <DashboardPaceSparkline
        points={samplePoints}
        paceDelta={1.1}
        paceTrendDirection="improving"
        onSelectSession={onSelectSession}
      />
    );

    expect(screen.queryByText('Pace Trajectory')).not.toBeInTheDocument();
    expect(screen.getByText('1.10% faster ↗')).toBeInTheDocument();
    expect(screen.getByText('102.4%')).toBeInTheDocument();
    expect(screen.getByTestId('sparkline-yaxis')).toHaveAttribute('data-reversed', 'true');

    fireEvent.click(screen.getByTestId('sparkline-point-2'));
    expect(onSelectSession).toHaveBeenCalledWith('sess-3');
  });

  it('renders declining and steady badges correctly based on trend direction', () => {
    const points: DashboardRecentPacePoint[] = [
      { id: '1', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW', timeString: '2026/09/20', bestLapTime: 120, pacePercentage: 102.0 },
      { id: '2', trackVenue: 'Circuit de Spa-Francorchamps', trackCourse: '', carType: 'BMW', timeString: '2026/09/21', bestLapTime: 122, pacePercentage: 103.5 },
    ];

    const { rerender } = render(
      <DashboardPaceSparkline points={points} paceDelta={-1.5} paceTrendDirection="declining" />
    );
    expect(screen.getByText('1.50% slower ↘')).toHaveClass('text-lmu-text-soft');

    rerender(
      <DashboardPaceSparkline points={points} paceDelta={0.05} paceTrendDirection="steady" />
    );
    expect(screen.getByText('Steady Pace →')).toBeInTheDocument();
  });

  it('keeps small changes small using the 1.5% minimum domain span', () => {
    const narrow = paceDomain([110.0, 110.2]);
    expect(narrow.hi - narrow.lo).toBeCloseTo(1.5, 5);
    expect((narrow.lo + narrow.hi) / 2).toBeCloseTo(110.1, 5);

    const wide = paceDomain([101.0, 104.5]);
    expect(wide).toEqual({ lo: 101.0, hi: 104.5 });
  });

  it('renders RecentFormTooltip with circuit, car, time, best lap, and click affordance', () => {
    render(
      <RecentFormTooltip
        active={true}
        clickable={true}
        payload={[{ payload: { ...samplePoints[2], index: 2 } }]}
      />
    );

    expect(screen.getByText('Le Mans')).toBeInTheDocument();
    expect(screen.getByText('Corvette Z06')).toBeInTheDocument();
    expect(screen.getByText('2026/09/23 22:30')).toBeInTheDocument();
    expect(screen.getByText('4:00.470')).toBeInTheDocument();
    expect(screen.getByText('Click to open session.')).toBeInTheDocument();
  });
});
