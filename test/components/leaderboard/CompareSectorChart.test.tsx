import { render, screen } from '@testing-library/react';
import type { BarShapeProps } from 'recharts';
import { describe, expect, it } from 'vitest';
import {
  CompareSectorChart,
  CompareSectorChartDataItem,
  CompareSectorTooltip,
  SectorGapBar,
  SectorTooltipPayloadItem,
} from '../../../src/components/leaderboard/CompareSectorChart.js';
import { LMU_COLORS, TELEMETRY_COLORS } from '../../../src/utils/themeColors.js';
import { ComparableLap } from '../../../shared/types/index.js';

const baseline: ComparableLap = {
  id: 'baseline',
  tag: 'Baseline',
  lapNumber: 1,
  lapTime: 100,
  s1: 30,
  s2: 35,
  s3: 35,
} as ComparableLap;

const target: ComparableLap = {
  id: 'target',
  tag: 'Target',
  lapNumber: 2,
  lapTime: 101,
  s1: 31,
  s2: 34.5,
  s3: 35.5,
} as ComparableLap;

const chartData: CompareSectorChartDataItem[] = [
  { metric: 'S1', metricKey: 's1', baseline: 0, target: 1 },
  { metric: 'S2', metricKey: 's2', baseline: 0, target: -0.5 },
  { metric: 'S3', metricKey: 's3', baseline: 0, target: 0.5 },
  { metric: 'Lap', metricKey: 'lapTime', baseline: 0, target: 1 },
];

describe('SectorGapBar', () => {
  it.each([
    ['time gained', -0.5, TELEMETRY_COLORS.gain],
    ['time lost', 0.5, TELEMETRY_COLORS.loss],
    ['no gap', 0, LMU_COLORS.muted],
  ])('colours %s', (_gap, value, fill) => {
    const bar = { x: 0, y: 0, width: 10, height: 20, value, fill: 'black', isAnimationActive: false } as unknown as BarShapeProps;
    const { container } = render(<svg><SectorGapBar {...bar} /></svg>);
    expect(container.querySelector('path')).toHaveAttribute('fill', fill);
  });
});

describe('CompareSectorChart component', () => {
  it('renders nothing without a baseline or with fewer than 2 laps', () => {
    const { container: c1 } = render(
      <CompareSectorChart selectedLaps={[baseline]} comparedLaps={[]} baselineLap={null} chartData={chartData} />
    );
    expect(c1).toBeEmptyDOMElement();

    const { container: c2 } = render(
      <CompareSectorChart selectedLaps={[]} comparedLaps={[]} baselineLap={baseline} chartData={chartData} />
    );
    expect(c2).toBeEmptyDOMElement();
  });

  it('titles the chart without repeating the baseline shown on its card', () => {
    render(
      <CompareSectorChart
        selectedLaps={[baseline, target]}
        comparedLaps={[target]}
        baselineLap={baseline}
        chartData={chartData}
      />
    );

    expect(screen.getByText('Sector gaps')).toBeInTheDocument();
    expect(screen.queryByText(/Baseline Reference/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compare Telemetry/i })).not.toBeInTheDocument();
  });
});

describe('CompareSectorTooltip component', () => {
  it('returns null when inactive, empty payload, or baselineLap is missing', () => {
    const { container: c1 } = render(
      <CompareSectorTooltip active={false} payload={[]} baselineLap={baseline} />
    );
    expect(c1).toBeEmptyDOMElement();

    const { container: c2 } = render(
      <CompareSectorTooltip active={true} payload={[]} baselineLap={baseline} />
    );
    expect(c2).toBeEmptyDOMElement();

    const { container: c3 } = render(
      <CompareSectorTooltip active={true} payload={[{ dataKey: 'target', value: 1 }]} baselineLap={null} />
    );
    expect(c3).toBeEmptyDOMElement();
  });

  it('renders tooltip with baseline, faster (negative), slower (positive), and zero deltas', () => {
    const payload: SectorTooltipPayloadItem[] = [
      { dataKey: 'baseline', value: 0, name: 'Baseline' },
      { dataKey: 'target', value: 0.523, name: 'Target' },
      { dataKey: 'target_faster', value: -0.345, name: 'Faster Lap' },
      { dataKey: 'target_even', value: 0, name: 'Even Lap' },
      // Duplicate to test deduplication:
      { dataKey: 'target', value: 0.523, name: 'Target' },
    ];

    const fasterLap: ComparableLap = {
      id: 'target_faster',
      tag: 'Faster Lap',
      lapNumber: 3,
      lapTime: 99.5,
      s1: 29.5,
      s2: 35,
      s3: 35,
    } as ComparableLap;

    const evenLap: ComparableLap = {
      id: 'target_even',
      tag: 'Even Lap',
      lapNumber: 4,
      lapTime: 100,
      s1: 30,
      s2: 35,
      s3: 35,
    } as ComparableLap;

    render(
      <CompareSectorTooltip
        active={true}
        payload={payload}
        label="S1"
        chartData={chartData}
        selectedLaps={[baseline, target, fasterLap, evenLap]}
        baselineLap={baseline}
      />
    );

    expect(screen.getByText(/S1 Delta vs Baseline/i)).toBeInTheDocument();
    expect(screen.getByText('±0.000s (Baseline)')).toBeInTheDocument();
    expect(screen.getByText('+0.523s')).toBeInTheDocument();
    expect(screen.getByText('-0.345s')).toBeInTheDocument();
    expect(screen.getByText('0.000s')).toBeInTheDocument();
    expect(screen.getAllByText('(0:30.000)')).toHaveLength(2);
    expect(screen.getByText('(0:31.000)')).toBeInTheDocument();
    expect(screen.getByText('(0:29.500)')).toBeInTheDocument();
  });
});
