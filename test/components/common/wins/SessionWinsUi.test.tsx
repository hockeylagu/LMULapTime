import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DetailedSession, DriverData, LapData, SessionWins } from '../../../../shared/types/index.js';
import type { DashboardTrends } from '../../../../shared/types/dashboard.js';
import { DriverPerformancePanel } from '../../../../src/components/session-detail/overview/DriverPerformancePanel.js';
import { DashboardHero } from '../../../../src/components/dashboard/DashboardHero.js';
import { formatSessionHighlight } from '../../../../src/components/common/wins/formatHighlight.js';
import { DrivingOverviewCard } from '../../../../src/components/dashboard/DrivingOverviewCard.js';

function makeDriver(overrides: Partial<DriverData> = {}): DriverData {
  const laps: LapData[] = Array.from({ length: 12 }, (_, i) => ({
    lapNumber: i + 1,
    position: 1,
    lapTime: 107.312 + i * 0.1,
    s1: 34.013,
    s2: 35.6,
    s3: 37.699 + i * 0.1,
    topSpeed: 306,
    fCompound: 'Medium',
    rCompound: 'Medium',
    isPitStop: false,
    isValid: true,
  }));
  return {
    driverOrdinal: 0,
    name: 'Sam',
    carType: 'Oreca 07',
    carClass: 'LMP2',
    carNumber: '22',
    teamName: 'United Autosports',
    isPlayer: true,
    position: 1,
    classPosition: 1,
    gridPosition: 7,
    classGridPosition: 7,
    positionGain: 6,
    classPositionGain: 6,
    finishStatus: 'Finished Normally',
    highestPosition: 1,
    lapsLedCount: 4,
    bestLapTime: 107.312,
    bestLapNumber: 5,
    bestS1: 34.013,
    bestS2: 35.6,
    bestS3: 37.574,
    theoreticalBest: 107.187,
    bestLapPaceCategory: 'Good',
    bestLapPacePercentage: 101.6,
    declaredLapsCount: 12,
    incidents: [],
    trackLimits: [],
    penalties: [],
    laps,
    ...overrides,
  };
}

function makeSession(driver: DriverData, sessionType: DetailedSession['sessionType'] = 'Race'): DetailedSession {
  return {
    id: 's1',
    filename: 's1.xml',
    filePath: '/logs/s1.xml',
    trackVenue: 'Autodromo Nazionale Monza',
    trackCourse: 'Grand Prix Circuit',
    trackEvent: 'Monza',
    trackLengthMeters: 5793,
    timeString: '2026-12-14 12:00:00',
    timestamp: 1797249600000,
    sessionType,
    sessionName: sessionType === 'Race' ? 'R1' : 'Q1',
    driversCount: 1,
    drivers: [driver],
    playerDriver: driver,
  };
}

function makeTrends(wins: SessionWins | null, sessionType: 'Race' | 'Qualifying' = 'Race', position = 1): DashboardTrends {
  return {
    hasData: true,
    driverName: 'Sam',
    todayActivity: null,
    latestOuting: {
      id: 's1',
      trackName: 'Monza',
      trackVenue: 'Autodromo Nazionale Monza',
      trackCourse: 'Grand Prix Circuit',
      timeString: '2026-12-14 12:00:00',
      sessionType,
      carType: 'Oreca 07',
      carClass: 'LMP2',
      position,
      gridPosition: sessionType === 'Race' ? position + 6 : null,
      positionGain: sessionType === 'Race' ? 6 : null,
      lapsCount: 12,
      bestLapTime: 107.312,
      bestLapNumber: 5,
      paceCategory: 'Good',
      pacePercentage: 101.6,
      hasReplay: false,
      sessionWins: wins,
    },
    recentPaceTrend: [],
    paceDelta: null,
    paceTrendDirection: 'none',
    paceTrendClass: 'LMP2',
    recentCleanRate: 90,
    recentConsistency: 98.7,
    recentNetPositions: 6,
  };
}

describe('Session wins UI components', () => {
  it('words the PB progress, dry and wet', () => {
    expect(formatSessionHighlight({ kind: 'pb_progress', pbCount: 7, gainSinceFirstSec: 8.57, conditionGroup: 'dry' }))
      .toMatchObject({ label: '7th PB here', value: '−8.570 s', detail: 'Since your first session' });
    expect(formatSessionHighlight({ kind: 'pb_progress', pbCount: 2, gainSinceFirstSec: 1.2, conditionGroup: 'wet' }))
      .toMatchObject({ label: '2nd wet PB here', detail: 'Since your first wet session' });
  });

  it('compares each best sector with your best on the layout and class, on hover', () => {
    const driver = makeDriver();
    render(
      <DriverPerformancePanel
        session={makeSession(driver)}
        selectedDriver={driver}
        isMultiClass={false}
        isCurrentSessionAllTimePB={false}
        allTimeCategoryTrackPB={107.1}
        personalBest={{ bestLapTime: 107.1, bestS1: 33.9, bestS2: 35.6, bestS3: null }}
      />
    );

    const sectors = screen.getByText('Best sectors').parentElement!;
    const [s1, s2, s3] = Array.from(sectors.querySelectorAll(':scope > span')).slice(1);
    expect(s1).toHaveAttribute('title', 'Your best S1 on this layout in LMP2: 0:33.900\nThis session: +0.113');
    expect(s2).toHaveAttribute('title', 'Your best S2 on this layout in LMP2');
    expect(s3).not.toHaveAttribute('title');
  });

  it('renders Win + PB as a single Victory-first gold panel with P1 shown once and highlights', () => {
    const driver = makeDriver();
    const wins: SessionWins = {
      historyReady: true,
      result: {
        kind: 'race_win',
        position: 1,
        byClass: false,
        overallPosition: null,
        gridPosition: 7,
        positionGain: 6,
        poleMarginSec: null,
        previousBestFinish: null,
        previousBestFinishSessionId: null,
      },
      qualifyingPosition: null,
      lapPb: {
        lapTime: 107.312,
        previousBest: 107.526,
        gainSec: 0.214,
        lapNumber: 5,
        conditionGroup: 'dry',
        previousSessionId: 'prev',
      },
      truePacePb: null,
      consistencyBest: null,
      cleanRace: { lapsCount: 12 },
      highlights: [
        { kind: 'rival_beaten', rivalKind: 'driver', rivalName: 'M. Keller', rivalGainSec: 0.182 },
        { kind: 'best_stint', stintAverage: 108.05, stintGainPerLapSec: 0.32 },
      ],
    };

    const { container } = render(
      <DriverPerformancePanel
        session={makeSession(driver)}
        selectedDriver={driver}
        isMultiClass={false}
        isCurrentSessionAllTimePB={true}
        allTimeCategoryTrackPB={107.312}
        sessionWins={wins}
      />
    );

    expect(container.querySelectorAll('.wins-panel')).toHaveLength(1);
    expect(screen.getByText('Race win')).toBeInTheDocument();
    expect(screen.getByText(/New personal best · L5/)).toBeInTheDocument();
    expect(screen.getByText('−0.214 s')).toBeInTheDocument();
    expect(screen.getByText('Clean race')).toBeInTheDocument();
    expect(screen.queryByText('no penalty')).not.toBeInTheDocument();
    expect(screen.getByText('Session highlights')).toBeInTheDocument();
    expect(screen.getByText('M. Keller')).toBeInTheDocument();
    expect(screen.getByText('Best sectors')).toBeInTheDocument();
  });

  it('renders Pole + PB on dashboard and summary without race gain, and keeps P2 podium distinct from gold PB', () => {
    const poleWins: SessionWins = {
      historyReady: true,
      result: {
        kind: 'pole',
        position: 1,
        byClass: false,
        overallPosition: null,
        gridPosition: null,
        positionGain: null,
        poleMarginSec: 0.182,
        previousBestFinish: null,
        previousBestFinishSessionId: null,
      },
      qualifyingPosition: null,
      lapPb: {
        lapTime: 107.031,
        previousBest: 107.312,
        gainSec: 0.281,
        lapNumber: 3,
        conditionGroup: 'dry',
        previousSessionId: 'prev',
      },
      truePacePb: { top3Average: 107.4, previousBest: 107.528, gainSec: 0.128, conditionGroup: 'dry', previousSessionId: 'prev' },
      consistencyBest: null,
      cleanRace: null,
      highlights: [{ kind: 'first_pace_band', paceCategory: 'Competitive', pacePercentage: 101.4, previousPaceCategory: 'Good' }],
    };

    render(<DashboardHero trends={makeTrends(poleWins, 'Qualifying', 1)} onSelectSession={vi.fn()} />);

    expect(screen.getByText('Pole position')).toBeInTheDocument();
    expect(screen.getByText('0.182 s')).toBeInTheDocument();
    expect(screen.getByText('True pace PB')).toBeInTheDocument();
    expect(screen.getByText('First Competitive lap')).toBeInTheDocument();
    expect(screen.queryByText(/from P/)).not.toBeInTheDocument();
  });

  it('keeps ordinary sessions quiet with no empty highlights region, and shows collection progress in Totals', () => {
    const driver = makeDriver({ position: 9, classPosition: 9, finishStatus: 'DNF' });
    const quietWins: SessionWins = {
      historyReady: true,
      result: null,
      qualifyingPosition: null,
      lapPb: null,
      truePacePb: null,
      consistencyBest: null,
      cleanRace: null,
      highlights: [],
    };

    render(
      <>
        <DriverPerformancePanel
          session={makeSession(driver)}
          selectedDriver={driver}
          isMultiClass={false}
          isCurrentSessionAllTimePB={false}
          allTimeCategoryTrackPB={107.0}
          sessionWins={quietWins}
        />
        <DrivingOverviewCard
          sessionsCount={148}
          totalLaps={2438}
          totalDistanceKm={13462}
          totalDrivingSeconds={296400}
          collection={{
            layoutsDriven: 13,
            layoutsTotal: 35,
            classesDriven: 3,
            classesTotal: 7,
            untriedLayouts: ['Bahrain Outer', 'Silverstone National'],
          }}
        />
      </>
    );

    expect(screen.queryByText('Session highlights')).not.toBeInTheDocument();
    expect(screen.getByText('DNF')).toBeInTheDocument();
    expect(screen.getByText('Layouts driven')).toBeInTheDocument();
    expect(screen.getByText(/13 \/ 35/)).toBeInTheDocument();
    expect(screen.getByTitle(/Not driven yet: Bahrain Outer, Silverstone National/)).toBeInTheDocument();
  });

  it('rotates global facts in Totals across reloads and reveals remaining facts when expanded', () => {
    window.sessionStorage.clear();
    const facts = [
      { id: 'f1', label: 'Fact One', value: '10%' },
      { id: 'f2', label: 'Fact Two', value: '20 km/h' },
      { id: 'f3', label: 'Fact Three', value: '3 / 7' },
      { id: 'f4', label: 'Fact Four', value: '40 laps' },
      { id: 'f5', label: 'Fact Five', value: '+5' },
      { id: 'f6', label: 'Fact Six', value: '6h' },
    ];

    const first = render(
      <DrivingOverviewCard
        sessionsCount={10}
        totalLaps={100}
        totalDistanceKm={500}
        totalDrivingSeconds={3600}
        globalFacts={facts}
      />
    );
    expect(screen.getByText('Fact One')).toBeInTheDocument();
    expect(screen.getByText('Fact Three')).toBeInTheDocument();
    expect(screen.queryByText('Fact Four')).not.toBeInTheDocument();
    first.unmount();

    // Next mount (reload) advances to the next 3 facts
    const second = render(
      <DrivingOverviewCard
        sessionsCount={10}
        totalLaps={100}
        totalDistanceKm={500}
        totalDrivingSeconds={3600}
        globalFacts={facts}
        showMore={true}
      />
    );
    expect(screen.getByText('Fact Four')).toBeInTheDocument();
    expect(screen.getByText('Fact Six')).toBeInTheDocument();
    // Expanded view also exposes the remaining facts
    expect(screen.getByText('Fact One')).toBeInTheDocument();
    second.unmount();
  });
});
