import { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConsistencyPanel } from '../../../../src/components/replay/analysis/ConsistencyPanel.js';
import { LapConsistencyStats } from '../../../../src/utils/lapConsistency.js';
import { CornerConsistencyStat } from '../../../../src/utils/cornerConsistency.js';

vi.mock('recharts', () => ({
  BarChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Bar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Cell: (props: Record<string, unknown> & { children?: ReactNode }) => (
    <button type="button" {...props}>
      {props.children}
    </button>
  ),
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const formatLapTime = (sec?: number | null) => (sec ? `${sec.toFixed(3)}s` : '--');

describe('ConsistencyPanel', () => {

  const baseStats: LapConsistencyStats = {
    lapCount: 3,
    leastConsistent: {
      key: 's2Sec',
      label: 'Sector 2',
      count: 3,
      minSec: 34.0,
      maxSec: 35.1,
      avgSec: 34.5,
      stdDevSec: 0.45,
      consistencyPct: 0.65,
    },
    stats: [
      {
        key: 's1Sec',
        label: 'Sector 1',
        count: 3,
        minSec: 28.1,
        avgSec: 28.3,
        maxSec: 28.6,
        stdDevSec: 0.15,
        consistencyPct: 0.25,
      },
      {
        key: 's2Sec',
        label: 'Sector 2',
        count: 3,
        minSec: 34.0,
        avgSec: 34.5,
        maxSec: 35.1,
        stdDevSec: 0.45,
        consistencyPct: 0.65,
      },
    ],
  };

  const mockCornerStats: CornerConsistencyStat[] = [
    {
      turnId: 1,
      label: 'T1',
      title: 'Turn 1',
      apexM: 400,
      lapDistM: 120,
      cornerNumber: 1,
      lapsSampled: 3,
      time: {
        count: 3,
        min: 6.2,
        avg: 6.4,
        max: 6.7,
        stdDev: 0.18,
        consistencyPct: 0.45,
        samples: [
          { lapNumber: 1, value: 6.2 },
          { lapNumber: 2, value: 6.4 },
          { lapNumber: 3, value: 6.7 },
        ],
      },
      brakingDistM: {
        count: 1,
        min: 150,
        avg: 155,
        max: 160,
        stdDev: 4.1,
        consistencyPct: 0.35,
        samples: [{ lapNumber: 1, value: 150 }],
      },
      turnInDistM: {
        count: 1,
        min: 130,
        avg: 132,
        max: 135,
        stdDev: 2.0,
        consistencyPct: 0.2,
        samples: [{ lapNumber: 1, value: 130 }],
      },
      throttleOnDistM: {
        count: 1,
        min: 90,
        avg: 92,
        max: 95,
        stdDev: 2.1,
        consistencyPct: 0.25,
        samples: [{ lapNumber: 1, value: 90 }],
      },
      entrySpeedKmh: {
        count: 1,
        min: 240,
        avg: 245,
        max: 250,
        stdDev: 4.0,
        consistencyPct: 0.2,
        samples: [{ lapNumber: 1, value: 240 }],
      },
      apexSpeedKmh: {
        count: 1,
        min: 110,
        avg: 112,
        max: 115,
        stdDev: 2.0,
        consistencyPct: 0.2,
        samples: [{ lapNumber: 1, value: 110 }],
      },
      exitSpeedKmh: {
        count: 1,
        min: 160,
        avg: 165,
        max: 170,
        stdDev: 4.0,
        consistencyPct: 0.2,
        samples: [{ lapNumber: 1, value: 160 }],
      },
    },
  ];

  it('renders minimum lap message when lapCount < 2', () => {
    render(
      <ConsistencyPanel
        stats={{ lapCount: 1, stats: [], leastConsistent: null }}
        formatLapTime={formatLapTime}
      />
    );

    expect(screen.getByText(/Need at least 2 valid laps in this replay to analyze consistency/)).toBeInTheDocument();
  });

  it('renders time spread header, collapsed sector consistency, and loading state for corners', () => {
    render(
      <ConsistencyPanel
        stats={baseStats}
        isLoadingCornerStats={true}
        formatLapTime={formatLapTime}
      />
    );

    expect(screen.getByText('Time spread')).toBeInTheDocument();
    expect(screen.getByText('Sector consistency')).toBeInTheDocument();
    expect(screen.getByText('Sector 1')).toBeInTheDocument();
    expect(screen.getByText('±0.150 s')).toBeInTheDocument();
    expect(screen.getByText('Loading corner passes…')).toBeInTheDocument();
  });

  it('renders empty corner stats message when cornerStats is empty', () => {
    render(
      <ConsistencyPanel
        stats={baseStats}
        cornerStats={[]}
        isLoadingCornerStats={false}
        formatLapTime={formatLapTime}
      />
    );

    expect(
      screen.getByText('Need at least 2 eligible passes per corner to measure spread.')
    ).toBeInTheDocument();
  });

  it('says why there are no turn stats when the passes are unavailable', () => {
    render(
      <ConsistencyPanel
        stats={baseStats}
        cornerStats={[]}
        cornerStatsUnavailableReason="Corner times are not built for this replay yet."
        formatLapTime={formatLapTime}
      />
    );

    expect(screen.getByText('Corner times are not built for this replay yet.')).toBeInTheDocument();
  });

  it('switches its corners between the class sequences (the default) and the official turns, remembered', () => {
    render(<ConsistencyPanel stats={baseStats} cornerStats={[]} formatLapTime={formatLapTime} />);
    const sequences = screen.getByRole('button', { name: 'Sequences' }), turns = screen.getByRole('button', { name: 'Turns' });
    expect(sequences).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(turns);
    expect(turns).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('lmu-consistency-segments-v1')).toBe('turns');
    fireEvent.click(sequences);
    expect(sequences).toHaveAttribute('aria-pressed', 'true');
  });

  it('retains the exact turn when two turns share a parent and the second has less spread', () => {
    const first = mockCornerStats[0];
    const second = { ...first, turnId: 2, label: 'T2', time: { ...first.time, stdDev: 0.001 } };
    const props = { stats: baseStats, cornerStats: [first, second], formatLapTime, onSelectCorner: vi.fn(), onSelectTurn: vi.fn() };
    const { rerender } = render(<ConsistencyPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turns' }));
    fireEvent.click(screen.getByRole('button', { name: /T2/ }));
    expect(props.onSelectTurn).toHaveBeenCalledWith(2, 1);
    rerender(<ConsistencyPanel {...props} selectedCornerNumber={1} selectedTurnId={2} />);
    expect(screen.getByText('T2')).toBeVisible();
    expect(screen.queryByText('T1')).toBeNull();
    rerender(<ConsistencyPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sequences' }));
  });

  it('lets the driver restore excluded laps with just one included pass remaining', () => {
    const toggle = vi.fn();
    render(<ConsistencyPanel stats={{ ...baseStats, lapCount: 1 }} formatLapTime={formatLapTime}
      availableLaps={[2, 3].map(lapNumber => ({ lapNumber, lapTimeSec: 90, isValid: true }))}
      excludedLaps={new Set([3])} onToggleLapExclusion={toggle} />);
    fireEvent.click(screen.getByRole('button', { name: /1\/2 laps included/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Lap 3/ }));
    expect(toggle).toHaveBeenCalledWith(3);
  });

  it('renders ranked sequence spread on overview and Best/Median/Slowest + input variation when selected', () => {
    const onSelectCorner = vi.fn();
    const onToggleLapExclusion = vi.fn();

    const { rerender } = render(
      <ConsistencyPanel
        stats={baseStats}
        cornerStats={mockCornerStats}
        isLoadingCornerStats={false}
        onSelectCorner={onSelectCorner}
        formatLapTime={formatLapTime}
        availableLaps={[
          { lapNumber: 1, lapTimeSec: 90.5, isValid: true },
          { lapNumber: 2, lapTimeSec: 91.2, isValid: true },
        ]}
        excludedLaps={new Set()}
        onToggleLapExclusion={onToggleLapExclusion}
        currentLapNumber={1}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /T1/i }));
    expect(onSelectCorner).toHaveBeenCalledWith(1);

    rerender(
      <ConsistencyPanel
        stats={baseStats}
        cornerStats={mockCornerStats}
        isLoadingCornerStats={false}
        selectedCornerNumber={1}
        onSelectCorner={onSelectCorner}
        formatLapTime={formatLapTime}
        currentLapNumber={1}
      />
    );

    expect(screen.getByText('Best · L1')).toBeInTheDocument();
    expect(screen.getByText('Median')).toBeInTheDocument();
    expect(screen.getByText('Slowest · L3')).toBeInTheDocument();
    expect(screen.getByText('Variation by input')).toBeInTheDocument();
    expect(screen.getByText('Brake point')).toBeInTheDocument();
    expect(screen.getByText('Minimum speed')).toBeInTheDocument();
    expect(screen.getByText('Throttle point')).toBeInTheDocument();
  });

  it('labels the laps the session parser left out, which start unticked', () => {
    render(
      <ConsistencyPanel
        stats={baseStats}
        formatLapTime={formatLapTime}
        availableLaps={[
          { lapNumber: 8, lapTimeSec: 97.131, isValid: true },
          { lapNumber: 9, lapTimeSec: 100.358, isValid: true, nonRepresentativeReason: 'contact' },
          { lapNumber: 10, lapTimeSec: 99.9, isValid: true, nonRepresentativeReason: 'offPace' },
        ]}
        excludedLaps={new Set([9, 10])}
        onToggleLapExclusion={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('1/3 laps included'));

    expect(screen.getByText('Contact')).toBeInTheDocument();
    expect(screen.getByText('Off pace')).toBeInTheDocument();
    const lap9 = screen.getByText('Lap 9').closest('label')!;
    expect(lap9.querySelector('input')).not.toBeChecked();
  });
});
