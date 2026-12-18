import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { buildPersonalBestSeries, calculateLapPrDelta } from '../../../src/components/track-detail/improvement-chart/improvementChartUtils.js';
import { ImprovementChart } from '../../../src/components/track-detail/improvement-chart/ImprovementChart.js';

describe('ImprovementChart component', () => {
  it('builds a personal-best series that never increases over time', () => {
    expect(buildPersonalBestSeries([122, 124, 121, null, 123, 119])).toEqual([122, 122, 121, 121, 121, 119]);
  });

  it('calculates PR improvement against the previous personal best', () => {
    expect(calculateLapPrDelta(121.5, 121.575)).toBe(-0.075);
    expect(calculateLapPrDelta(121.8, 121.575)).toBe(0.225);
  });

  const mockProgressionData = [
    {
      sessionId: 'sess1',
      timestamp: Date.now() - 100000,
      timeString: '2026/05/28 14:00',
      sessionType: 'Practice',
      sessionName: 'P1',
      trackVenue: 'Spa',
      displayTrack: 'Spa',
      carType: 'Ferrari 499P',
      carClass: 'Hyper',
      driverName: 'Player',
      bestLapTime: 122.0,
      bestS1: 34.0,
      bestS2: 42.0,
      bestS3: 46.0,
      theoreticalBest: 122.0,
      cleanLapsCount: 5,
      declaredLapsCount: 5,
      avgLapTime: 123.0,
    },
    {
      sessionId: 'sess2',
      timestamp: Date.now(),
      timeString: '2026/05/29 16:00',
      sessionType: 'Practice',
      sessionName: 'P2',
      trackVenue: 'Spa',
      displayTrack: 'Spa',
      carType: 'Ferrari 499P',
      carClass: 'Hyper',
      driverName: 'Player',
      bestLapTime: 121.0,
      bestS1: 33.5,
      bestS2: 42.0,
      bestS3: 45.5,
      theoreticalBest: 121.0,
      cleanLapsCount: 8,
      declaredLapsCount: 8,
      avgLapTime: 122.5,
    },
  ];

  it('keeps the stats row with dashes when the class has no session here', () => {
    render(
      <ImprovementChart progression={[]} tracks={['Spa']} selectedTrack="Spa" setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper" setSelectedCarClass={vi.fn()} />
    );
    expect(screen.getByText('Total Sessions').nextSibling).toHaveTextContent('0');
    expect(screen.getByText('Quali Avg Pos').nextSibling).toHaveTextContent('—');
    expect(screen.getByText('Finish Avg Pos').nextSibling).toHaveTextContent('—');
    expect(screen.getByText('Overall Pace Improvement').nextSibling).toHaveTextContent('—');
    expect(screen.getByText('Top 3 Lap True Pace').nextSibling).toHaveTextContent('—');
  });

  it('renders improvement stats banner and metric switcher', () => {
    const setSelectedTrack = vi.fn();
    const setSelectedCarClass = vi.fn();

    render(
      <ImprovementChart
        progression={mockProgressionData}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={setSelectedTrack}
        selectedCarClass="Hyper"
        setSelectedCarClass={setSelectedCarClass}
      />
    );

    expect(screen.getByText('Lap & Sector Improvement Over Time')).toBeInTheDocument();
    expect(screen.getByText('Total Sessions')).toBeInTheDocument();
    expect(screen.getByText(/Your Best/i)).toBeInTheDocument();
    expect(screen.getByText('Top 3 Lap True Pace')).toBeInTheDocument();

    // Switch metrics
    const personalBestBtn = screen.getByRole('button', { name: /personal best over time/i });
    fireEvent.click(personalBestBtn);

    const sectorsBtn = screen.getByRole('button', { name: /^sectors$/i });
    fireEvent.click(sectorsBtn);

    const consistencyBtn = screen.getByRole('button', { name: /consistency rating/i });
    fireEvent.click(consistencyBtn);

    const lapPaceBtn = screen.getByRole('button', { name: /lap pace/i });
    fireEvent.click(lapPaceBtn);
  });

  it('offers its tracks by short name in short-name order, each full name on hover', () => {
    render(
      <ImprovementChart progression={[]} tracks={['Circuit de la Sarthe', 'Autodromo Nazionale Monza', 'Algarve International Circuit']}
        selectedTrack="Circuit de la Sarthe" setSelectedTrack={vi.fn()} selectedCarClass="Hyper" setSelectedCarClass={vi.fn()} />
    );
    const select = screen.getByRole('combobox', { name: 'Track' });
    expect(select).toHaveTextContent('Le Mans');
    expect(select).toHaveAttribute('title', 'Circuit de la Sarthe');
    fireEvent.click(select);
    const options = screen.getAllByRole('option');
    expect(options.map(option => option.textContent)).toEqual(['Le Mans', 'Monza', 'Portimão']);
    expect(options[2]).toHaveAttribute('title', 'Algarve International Circuit');
  });

  it('filters by time range when selected', () => {
    render(
      <ImprovementChart
        progression={mockProgressionData}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper"
        setSelectedCarClass={vi.fn()}
      />
    );

    const comboboxes = screen.getAllByRole('combobox');
    const historySelect = comboboxes[comboboxes.length - 1];
    fireEvent.change(historySelect, { target: { value: 'last-5' } });
    fireEvent.change(historySelect, { target: { value: 'week' } });
    fireEvent.change(historySelect, { target: { value: 'month' } });
    fireEvent.change(historySelect, { target: { value: 'year' } });
  });

  it('renders correctly in embedded mode with empty data fallback', () => {
    render(
      <ImprovementChart
        progression={[]}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={vi.fn()}
        selectedCarClass="All"
        setSelectedCarClass={vi.fn()}
        embedded={true}
      />
    );

    expect(screen.getByText(/No lap times to show/i)).toBeInTheDocument();
  });

  it('orders out-of-sequence progression points chronologically', () => {
    const reversedData = mockProgressionData.toReversed();
    render(
      <ImprovementChart
        progression={reversedData}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper"
        setSelectedCarClass={vi.fn()}
      />
    );

    // Verify first session is P1 and delta/improvement is computed from older to newer (122.0 - 121.0 = -1.000s)
    expect(screen.getByText('-1.000s')).toBeInTheDocument();
  });

  it('handles multiple sessions on the same date with identical session names properly', () => {
    const sameDateSessions = [
      {
        ...mockProgressionData[0],
        sessionId: 'sess-r1-a',
        sessionName: 'R1',
        sessionType: 'Race',
        timeString: '2026/09/02 12:00:00',
        bestLapTime: 106.446,
      },
      {
        ...mockProgressionData[1],
        sessionId: 'sess-r1-b',
        sessionName: 'R1',
        sessionType: 'Race',
        timeString: '2026/09/02 13:33:01',
        bestLapTime: 105.123,
      },
    ];

    render(
      <ImprovementChart
        progression={sameDateSessions}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper"
        setSelectedCarClass={vi.fn()}
      />
    );

    expect(screen.getByText(/Progression Timeline/i)).toBeInTheDocument();
    expect(screen.getByText('1:45.123')).toBeInTheDocument();
  });

  it("leaves a guest's session out", () => {
    render(
      <ImprovementChart progression={[mockProgressionData[0], { ...mockProgressionData[1], guest: true }]} tracks={['Spa']}
        selectedTrack="Spa" setSelectedTrack={vi.fn()} selectedCarClass="Hyper" setSelectedCarClass={vi.fn()} />
    );
    expect(screen.getByText('Total Sessions').nextSibling).toHaveTextContent('1');
  });

  it('filters by specific car model when selectedCarModel prop is provided', () => {
    const multiCarProgression = [
      mockProgressionData[0],
      {
        ...mockProgressionData[1],
        sessionId: 'sess3',
        carType: 'Porsche 963',
        bestLapTime: 123.5,
      },
    ];

    render(
      <ImprovementChart
        progression={multiCarProgression}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper"
        setSelectedCarClass={vi.fn()}
        selectedCarModel="Ferrari 499P"
      />
    );

    expect(screen.getByText('Ferrari 499P')).toBeInTheDocument();
  });

  it('switches to consistency rating view and renders consistency metrics', () => {
    const dataWithConsistency = [
      {
        ...mockProgressionData[0],
        consistencyScore: 98.5,
        top3Average: 121.5,
        theoreticalGap: 0.2,
      },
      {
        ...mockProgressionData[1],
        consistencyScore: 99.2,
        top3Average: 120.8,
        theoreticalGap: 0.1,
      },
    ];

    render(
      <ImprovementChart
        progression={dataWithConsistency}
        tracks={['Spa']}
        selectedTrack="Spa"
        setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper"
        setSelectedCarClass={vi.fn()}
      />
    );

    const consistencyBtn = screen.getByRole('button', { name: /consistency rating/i });
    fireEvent.click(consistencyBtn);
    expect(consistencyBtn).toHaveClass('bg-lmu-raised');
  });

  it('drops the thousandths digit on minute-plus best sectors in the banner tile', () => {
    render(
      <ImprovementChart
        progression={[]}
        tracks={['Circuit de la Sarthe']}
        selectedTrack="Circuit de la Sarthe"
        setSelectedTrack={vi.fn()}
        selectedCarClass="Hyper"
        setSelectedCarClass={vi.fn()}
        bestSectors={{ s1: 37.32, s2: 93.145, s3: 106.932, theoretical: 237.397 }}
      />
    );

    expect(screen.getByText('37.320')).toBeInTheDocument();
    const s2 = screen.getByText('1:33.15');
    expect(s2.parentElement).toHaveAttribute('title', '1:33.145');
    const s3 = screen.getByText('1:46.93');
    expect(s3.parentElement).toHaveAttribute('title', '1:46.932');
    expect(screen.getByText('3:57.397')).toBeInTheDocument();
  });
});
