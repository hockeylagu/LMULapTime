import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SessionRaceStandings } from '../../../src/components/session-detail/standings/SessionRaceStandings.js';
import { DetailedSession, DriverData, LapData } from '../../../shared/types/index.js';

const makeLap = (overrides: Partial<LapData> = {}): LapData => ({
  lapNumber: 1,
  position: 1,
  lapTime: 100,
  s1: 30,
  s2: 35,
  s3: 35,
  topSpeed: 250,
  fCompound: 'Soft',
  rCompound: 'Soft',
  elapsedSeconds: 100,
  isPitStop: false,
  isValid: true,
  ...overrides,
});

const makeDriver = (overrides: Partial<DriverData> = {}): DriverData => ({
  name: 'Driver',
  carType: 'Prototype',
  carClass: 'Hyper',
  carNumber: '1',
  teamName: 'Team',
  isPlayer: false,
  position: 1,
  classPosition: 1,
  bestLapTime: 100,
  bestLapNumber: 1,
  bestS1: 30,
  bestS2: 35,
  bestS3: 35,
  theoreticalBest: 100,
  declaredLapsCount: 1,
  laps: [makeLap()],
  ...overrides,
});

const makeSession = (drivers: DriverData[]): DetailedSession => ({
  id: 'standings-test',
  filename: 'standings.xml',
  filePath: 'C:\\LMU\\standings.xml',
  trackVenue: 'Spa',
  trackCourse: 'GP',
  trackEvent: 'Test Event',
  trackLengthMeters: 7004,
  timeString: '2026/09/15 14:00',
  timestamp: 0,
  sessionType: 'Race',
  sessionName: 'R1',
  driversCount: drivers.length,
  drivers: drivers.map((driver, driverOrdinal) => ({ ...driver, driverOrdinal })),
});

const getDriverRows = () => screen.getAllByRole('row', { name: /show their laps/ });

const raceDriverOrder = () => getDriverRows().map(row => within(row).getAllByRole('cell')[3].textContent);

describe('SessionRaceStandings', () => {
  it('leads with class position for both GT3 and Hypercar, keeping overall secondary', () => {
    const drivers = [
      makeDriver({ name: 'Hypercar driver', carClass: 'Hyper', position: 2, classPosition: 2 }),
      makeDriver({ name: 'GT3 driver', carClass: 'GT3', position: 12, classPosition: 1 }),
    ];
    render(<SessionRaceStandings session={makeSession(drivers)} selectedDriverOrdinal={1}
      setSelectedDriverOrdinal={vi.fn()} isMultiClass />);
    for (const driver of drivers) {
      const row = screen.getByText(driver.name).closest('tr')!;
      const position = within(row).getAllByRole('cell')[0];
      expect(within(position).getByText(`P${driver.classPosition}`, { exact: true })).toHaveClass('text-sm', 'font-bold', 'text-lmu-text');
      if (driver.position === driver.classPosition) {
        expect(position).toHaveTextContent(`P${driver.classPosition}`);
        expect(within(position).queryByText(`(P${driver.position})`)).toBeNull();
      } else {
        expect(within(position).getByText(`(P${driver.position})`)).toHaveClass('text-[11px]', 'font-normal', 'text-lmu-muted');
        expect(within(position).getByLabelText(`P${driver.position} overall`)).toBeInTheDocument();
      }
      expect(row).toHaveAccessibleName(new RegExp(`P${driver.classPosition} in ${driver.carClass}`));
    }
  });
  it('sorts class rank and gain across the entire field, keeping missing class results last', () => {
    render(<SessionRaceStandings session={makeSession([
      makeDriver({ name: 'GT second', carClass: 'GT3', position: 11, classPosition: 2, classPositionGain: 5 }),
      makeDriver({ name: 'Second', position: 2, classPosition: 2, positionGain: 8, classPositionGain: -1 }),
      makeDriver({ name: 'Leader', position: 1, classPosition: 1, positionGain: 4, classPositionGain: null }),
      makeDriver({ name: 'Other', carClass: 'GT3', position: 10, classPosition: 1, positionGain: -3, classPositionGain: 3 }),
      makeDriver({ name: 'Overall', position: 4, classPosition: 0, positionGain: 1 }),
      makeDriver({ name: 'Unknown', position: 0, classPosition: 0 }),
    ])} selectedDriverOrdinal={null} setSelectedDriverOrdinal={vi.fn()} isMultiClass />);
    expect(screen.queryByRole('rowheader')).toBeNull();
    expect(raceDriverOrder()).toEqual(['Leader', 'Other', 'Second', 'GT second', 'Overall', 'Unknown']);
    const unranked = within(screen.getByText('Overall').closest('tr')!).getAllByRole('cell');
    expect(unranked[0]).toHaveTextContent('-(P4)');
    expect(unranked[1]).toHaveTextContent('-');
    fireEvent.click(screen.getByRole('button', { name: 'Pos' }));
    expect(raceDriverOrder()).toEqual(['Second', 'GT second', 'Leader', 'Other', 'Overall', 'Unknown']);
    const gain = screen.getByRole('button', { name: '+/-' });
    fireEvent.click(gain);
    expect(raceDriverOrder()).toEqual(['GT second', 'Other', 'Second', 'Leader', 'Overall', 'Unknown']);
    fireEvent.click(gain);
    expect(raceDriverOrder()).toEqual(['Second', 'Other', 'GT second', 'Leader', 'Overall', 'Unknown']);
  });

  it('shows the places gained within the class beside a class position', () => {
    render(<SessionRaceStandings session={makeSession([
      makeDriver({ name: 'Hypercar driver', carClass: 'Hyper', position: 2, classPosition: 2, positionGain: 1, classPositionGain: 1 }),
      makeDriver({ name: 'GT3 driver', carClass: 'GT3', position: 19, classPosition: 4, positionGain: 18, classPositionGain: 9 }),
    ])} selectedDriverOrdinal={1} setSelectedDriverOrdinal={vi.fn()} isMultiClass />);
    const gain = within(screen.getByText('GT3 driver').closest('tr')!).getAllByRole('cell')[1];
    expect(gain).toHaveTextContent('+9');
  });
  it('links a listed car to its page without selecting the driver', () => {
    const setSelected = vi.fn();
    render(
      <SessionRaceStandings
        session={makeSession([makeDriver({ name: 'Linked', carType: 'BMW M4 LMGT3', carClass: 'GT3' }), makeDriver({ name: 'Mod', position: 2, classPosition: 2 })])}
        selectedDriverOrdinal={1}
        setSelectedDriverOrdinal={setSelected}
        isMultiClass={false}
      />,
    );
    const link = screen.getByRole('link', { name: 'BMW M4 LMGT3' });
    expect(link).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3');
    expect(screen.queryByRole('link', { name: 'Prototype' })).toBeNull();
    fireEvent.click(link);
    expect(setSelected).not.toHaveBeenCalled();
  });

  it('uses the site accent at 15% opacity for the selected driver row', () => {
    const selectedDriver = makeDriver({ name: 'Selected Driver', carNumber: '50' });
    const otherDriver = makeDriver({ name: 'Other Driver', position: 2, classPosition: 2, carNumber: '5' });

    render(
      <SessionRaceStandings
        session={makeSession([selectedDriver, otherDriver])}
        selectedDriverOrdinal={0}
        setSelectedDriverOrdinal={vi.fn()}
        isMultiClass={false}
      />,
    );

    expect(screen.getByText('Selected Driver').closest('tr')).toHaveClass('bg-lmu-accent/15', 'border-l-lmu-accent');
    expect(screen.getByText('Other Driver').closest('tr')).not.toHaveClass('bg-lmu-accent/15');
  });

  it('renders Safety as the final column after Time', () => {
    render(
      <SessionRaceStandings
        session={makeSession([makeDriver({ name: 'Alpha' }), makeDriver({ name: 'Bravo', position: 2 })])}
        selectedDriverOrdinal={null}
        setSelectedDriverOrdinal={vi.fn()}
        isMultiClass={false}
      />,
    );

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent?.trim());
    expect(headers.slice(-2)).toEqual(['Time', 'Safety']);
  });

  it('shows all safety signals together, including cleared limits when a penalty exists', () => {
    const driver = makeDriver({ name: 'Alpha',
      incidents: [{ type: 'contact', description: 'Contact' }, { type: 'contact', description: 'Contact' }],
      penalties: [{ penalty: 'Drive Thru', reason: 'Speeding', description: 'Drive Thru' }],
      trackLimits: Array.from({ length: 3 }, () => ({ description: 'No Further Action', warningPoints: 0 })) });
    render(
      <SessionRaceStandings session={makeSession([driver, makeDriver({ name: 'Bravo', position: 2 })])}
        selectedDriverOrdinal={0} setSelectedDriverOrdinal={vi.fn()} isMultiClass={false} />,
    );
    const row = screen.getByRole('row', { name: 'P1 Alpha: show their laps' });
    expect(within(row).getByRole('img', { name: '2 contacts / incidents' })).toHaveClass('text-lmu-warn-soft');
    expect(within(row).getByRole('img', { name: '3 track limits, cleared' })).toHaveClass('text-lmu-text-soft');
    expect(within(row).getByRole('img', { name: '1 penalty' })).toHaveClass('text-lmu-loss-soft');
    expect(row.querySelector('[title*="Contacts / Incidents"]')).toHaveAttribute('title', expect.stringContaining('No Further Action'));
  });

  it('uses the existing warning and serious track-limit severity instead of the count', () => {
    const warning = makeDriver({ name: 'Warning',
      trackLimits: Array.from({ length: 12 }, () => ({ description: 'Track limit warning', warningPoints: 0.25 })) });
    const serious = makeDriver({ name: 'Serious', position: 2,
      trackLimits: [{ description: 'Track limit violation', warningPoints: 0.75 }] });
    render(
      <SessionRaceStandings session={makeSession([warning, serious])} selectedDriverOrdinal={null}
        setSelectedDriverOrdinal={vi.fn()} isMultiClass={false} />,
    );
    expect(screen.getByRole('img', { name: '12 track limits, warning' })).toHaveClass('text-lmu-warn-soft');
    expect(screen.getByRole('img', { name: '1 track limits, serious' })).toHaveClass('text-lmu-loss-soft');
  });

  it('sorts by car number and only shows the direction icon on the active column', () => {
    const drivers = [
      makeDriver({ name: 'Alpha', position: 1, carNumber: '50', bestLapTime: 100 }),
      makeDriver({ name: 'Bravo', position: 2, classPosition: 2, carNumber: '5', bestLapTime: 101 }),
      makeDriver({ name: 'Charlie', position: 3, classPosition: 3, carNumber: '20', bestLapTime: 102 }),
    ];

    render(
      <SessionRaceStandings
        session={makeSession(drivers)}
        selectedDriverOrdinal={null}
        setSelectedDriverOrdinal={vi.fn()}
        isMultiClass={false}
      />,
    );

    const positionButton = screen.getByRole('button', { name: 'Pos' });
    const numberButton = screen.getByRole('button', { name: '#' });
    expect(positionButton.querySelector('svg')).not.toHaveClass('opacity-0');
    expect(numberButton.querySelector('svg')).toHaveClass('opacity-0');

    fireEvent.click(numberButton);

    const rowText = getDriverRows().map((row) => row.textContent);
    expect(rowText[0]).toContain('Bravo');
    expect(rowText[1]).toContain('Charlie');
    expect(rowText[2]).toContain('Alpha');
    expect(positionButton.querySelector('svg')).toHaveClass('opacity-0');
    expect(numberButton.querySelector('svg')).not.toHaveClass('opacity-0');
  });
});

// Portimão 2026-10-29: Scholz lost 5.2 s on his last lap; at its start he led Leger by 5.2 s, at the flag they tied.
const lastLaps = (lap12Start: number, lap12Time: number) => [makeLap({ lapNumber: 1, elapsedSeconds: 125.58, lapTime: 118 }),
  makeLap({ lapNumber: 12, elapsedSeconds: lap12Start, lapTime: lap12Time })];

const race = (finishTimes: boolean) => makeSession([
  makeDriver({ name: 'Milanovic', declaredLapsCount: 12, laps: lastLaps(1285.46, 105.46), finishTime: finishTimes ? 1265.3374 : null }),
  makeDriver({ name: 'Leger', position: 8, classPosition: 8, declaredLapsCount: 12, laps: lastLaps(1333.58, 108.21), finishTime: finishTimes ? 1316.2176 : null }),
  makeDriver({ name: 'Scholz', position: 9, classPosition: 9, declaredLapsCount: 12, laps: lastLaps(1328.36, 113.45), finishTime: finishTimes ? 1316.2176 : null }),
]);

const renderFinish = (finishTimes: boolean) => render(<SessionRaceStandings session={race(finishTimes)} selectedDriverOrdinal={null}
  setSelectedDriverOrdinal={vi.fn()} isMultiClass={false} />);

describe('SessionRaceStandings finish', () => {
  it('takes the race time and the gaps from the game\'s FinishTime', () => {
    renderFinish(true);
    expect(screen.getByText('21:05.3')).toBeInTheDocument();
    expect(screen.getAllByText('+50.880s')).toHaveLength(2);
  });

  it('without FinishTime ends each driver at the end of the last lap, not its start', () => {
    renderFinish(false);
    expect(screen.getByText('21:05.3')).toBeInTheDocument();
    expect(screen.getByText('+50.870s')).toBeInTheDocument();
    expect(screen.getByText('+50.890s')).toBeInTheDocument();
  });
});

const qualifying = (drivers: DriverData[]): DetailedSession => ({ ...makeSession(drivers), sessionType: 'Qualifying', sessionName: 'Q1' });

describe('SessionRaceStandings outside a race', () => {

  it('keeps qualifying gaps class-specific in the combined standings', () => {
    const select = vi.fn();
    render(<SessionRaceStandings session={qualifying([
      makeDriver({ name: 'GT second', carClass: 'GT3', position: 3, classPosition: 2, bestLapTime: 105.321 }),
      makeDriver({ name: 'Prototype', position: 1, classPosition: 1, bestLapTime: 93 }),
      makeDriver({ name: 'GT leader', carClass: 'GT3', position: 2, classPosition: 1, bestLapTime: 105 }),
    ])} selectedDriverOrdinal={null} setSelectedDriverOrdinal={select} isMultiClass />);
    expect(screen.queryByRole('rowheader')).toBeNull();
    expect(screen.getAllByText('Fastest')).toHaveLength(2);
    const second = screen.getByText('GT second');
    expect(second.closest('tr')).toHaveTextContent('+0.321s');
    fireEvent.click(second);
    expect(select).toHaveBeenCalledWith(0);
  });

  it('drops the grid gain and shows the gap of the best lap', () => {
    render(
      <SessionRaceStandings
        session={qualifying([
          makeDriver({ name: 'Alpha', bestLapTime: 100 }),
          makeDriver({ name: 'Bravo', position: 2, classPosition: 2, bestLapTime: 100.456 }),
        ])}
        selectedDriverOrdinal={null}
        setSelectedDriverOrdinal={vi.fn()}
        isMultiClass={false}
      />,
    );

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent?.trim());
    expect(headers).not.toContain('+/-');
    expect(screen.queryByRole('rowheader')).toBeNull();
    expect(headers.slice(-2)).toEqual(['Gap', 'Safety']);
    expect(screen.getByText('Fastest')).toBeInTheDocument();
    expect(screen.getByText('+0.456s')).toBeInTheDocument();
    expect(screen.queryByText(/Finishing order/)).not.toBeInTheDocument();
  });

  it('selects a driver from the keyboard', () => {
    const select = vi.fn();
    render(
      <SessionRaceStandings
        session={qualifying([makeDriver({ name: 'Alpha' }), makeDriver({ name: 'Bravo', position: 2 })])}
        selectedDriverOrdinal={0}
        setSelectedDriverOrdinal={select}
        isMultiClass={false}
      />,
    );

    const bravo = screen.getByText('Bravo').closest('tr') as HTMLElement;
    expect(bravo).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(bravo, { key: 'Enter' });
    expect(select).toHaveBeenCalledWith(1);
    expect(screen.getByText('Alpha').closest('tr')).toHaveAttribute('aria-current', 'true');
  });
});
