import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ReferenceLaptimesCard } from '../../../../src/components/settings/benchmarks/ReferenceLaptimesCard.js';
import type { AppStatus, ReferenceBenchmarkDiff, BenchmarkDiffSummary } from '../../../../shared/types/index.js';
import { chooseValue } from '../../../helpers/selectControl.js';
import { benchmarkChangesClass, benchmarkChangesMineOnly, sortChangeRows, type BenchmarkChangeRow } from '../../../../src/components/settings/benchmarks/benchmarkChangeFilter.js';
import { getCircuitSpecification } from '../../../../shared/domain/circuitSpecs.js';

/** The Layout cell of each body row, in order. */
const layouts = (): Array<string | null> =>
  screen.getAllByRole<HTMLTableRowElement>('row').slice(1).map(row => row.cells[0]?.textContent ?? null);

/** A changed target for the sort checks. */
const row = (trackName: string, carClass: string): BenchmarkChangeRow => ({
  item: { key: `${trackName}_${carClass}`, trackName, carClass, patch: '', type: 'updated', oldAlienSec: 100, newAlienSec: 99 },
  spec: getCircuitSpecification(trackName),
});

const openHistory = async () => {
  const toggle = await screen.findByRole('button', { name: /update history/i });
  fireEvent.click(toggle);
  return screen.findByRole('combobox', { name: /show update/i });
};


describe('ReferenceLaptimesCard component', () => {
  const mockStatus: AppStatus = {
    resultsDir: 'C:\\LMU\\Results',
    resultsExist: true,
    replaysDir: 'C:\\LMU\\Replays',
    replaysExist: true,
    sessionsCount: 5,
    referenceLaptimes: {
      lastUpdated: '2026-10-01T10:00:00Z',
      entriesCount: 187,
    },
  };

  const mockDiffWithImpact: ReferenceBenchmarkDiff = {
    id: 10,
    timestamp: '2026-10-01T10:00:00Z',
    totalEntries: 187,
    totalAffectedSessions: 3,
    totalCategoryShifts: 1,
    added: [
      {
        key: 'cota_gt3',
        trackName: 'Circuit of the Americas',
        carClass: 'GT3',
        patch: '1.4+',
        type: 'added',
        newAlienSec: 125.0,
        impact: {
          affectedSessionsCount: 0,
          categoryShiftsCount: 0,
          categoryShifts: [],
        },
      },
    ],
    updated: [
      {
        key: 'bahrain_gt3',
        trackName: 'Bahrain',
        carClass: 'GT3',
        patch: '1.4+',
        oldPatch: '1.3',
        newPatch: '1.4+',
        type: 'updated',
        oldAlienSec: 120.0,
        newAlienSec: 118.5,
        impact: {
          affectedSessionsCount: 3,
          categoryShiftsCount: 1,
          categoryShifts: [
            {
              driverName: 'ProDriver',
              lapNumber: 4,
              lapTimeSec: 119.2,
              sessionId: 'session-bahrain-1',
              sessionName: 'FP1 Bahrain',
              oldCategory: 'Alien',
              newCategory: 'Competitive',
            },
          ],
        },
      },
    ],
    removed: [],
  };

  const mockOlderDiff: ReferenceBenchmarkDiff = {
    id: 9,
    timestamp: '2026-09-15T08:00:00Z',
    totalEntries: 186,
    totalAffectedSessions: 1,
    totalCategoryShifts: 0,
    added: [],
    updated: [
      {
        key: 'spa_hyper',
        trackName: 'Spa-Francorchamps',
        carClass: 'Hyper',
        patch: '1.3',
        type: 'updated',
        oldAlienSec: 118.0,
        newAlienSec: 117.0,
        impact: {
          affectedSessionsCount: 1,
          categoryShiftsCount: 0,
          categoryShifts: [],
        },
      },
    ],
    removed: [],
  };

  const mockHistory: BenchmarkDiffSummary[] = [
    {
      id: 10,
      timestamp: '2026-10-01T10:00:00Z',
      hasChanges: true,
      addedCount: 1,
      updatedCount: 1,
      removedCount: 0,
      totalEntries: 187,
      totalAffectedSessions: 3,
      totalCategoryShifts: 1,
    },
    {
      id: 9,
      timestamp: '2026-09-15T08:00:00Z',
      hasChanges: true,
      addedCount: 0,
      updatedCount: 1,
      removedCount: 0,
      totalEntries: 186,
      totalAffectedSessions: 1,
      totalCategoryShifts: 0,
    },
  ];

  beforeEach(() => {
    benchmarkChangesMineOnly.set(true);
    benchmarkChangesClass.set('All');
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/reference-laptimes/diffs/9')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockOlderDiff) });
      }
      if (url.includes('/api/reference-laptimes/diffs')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockHistory) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
  });

  const renderCard = (updateDiff: ReferenceBenchmarkDiff | null = mockDiffWithImpact) =>
    render(
      <ReferenceLaptimesCard
        status={mockStatus}
        isUpdatingLaptimes={false}
        onUpdateReferenceLaptimes={vi.fn()}
        laptimesMessage={null}
        updateDiff={updateDiff}
      />
    );

  it('explains the purpose, the pace categories and the status in one line', async () => {
    await act(async () => { renderCard(); });

    expect(screen.getByRole('heading', { name: 'Reference Benchmarks' })).toBeInTheDocument();
    expect(screen.getByText(/community target lap times/i)).toBeInTheDocument();
    for (const name of ['Alien', 'Competitive', 'Good', 'Midpack', 'Tail-ender', 'Offline']) {
      expect(screen.getAllByText(name).length).toBeGreaterThanOrEqual(1);
    }
    expect(screen.getByText('187')).toBeInTheDocument();
    expect(screen.getByText('+1 new')).toBeInTheDocument();
    expect(screen.getByText('1 updated')).toBeInTheDocument();
    expect(screen.queryByText(/no changes/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /update from the sheet/i })).toBeInTheDocument();
    expect(screen.getByText(/downloads the sheet/i)).toBeInTheDocument();
  });

  it('says "no changes" once when the latest update changed nothing', async () => {
    renderCard({ ...mockDiffWithImpact, added: [], updated: [], totalAffectedSessions: 0, totalCategoryShifts: 0 });
    expect(screen.getAllByText(/no changes/i)).toHaveLength(1);
    fireEvent.click(await screen.findByRole('button', { name: /update history/i }));
    expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === 'All 187 targets matched the sheet.')).toBeInTheDocument();
  });

  it('keeps history collapsed until asked, then shows sessions and the laps that changed pace category', async () => {
    renderCard();
    const toggle = await screen.findByRole('button', { name: /update history/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('benchmark-diff-section')).not.toBeInTheDocument();

    await openHistory();
    expect(screen.getByTestId('benchmark-diff-section')).toBeInTheDocument();
    const bahrain = screen.getByRole('row', { name: /Bahrain/ });
    expect(within(bahrain).getByText('3')).toBeInTheDocument();
    expect(within(bahrain).getByText('1:58.500')).toBeInTheDocument();
    expect(within(bahrain).getByText('−1.500')).toHaveClass('text-lmu-gain');

    fireEvent.click(screen.getByRole('button', { name: /1 lap re-rated/i }));
    expect(screen.getByText('ProDriver')).toBeInTheDocument();
    expect(screen.getByText('Lap 4')).toBeInTheDocument();
    expect(screen.getByText('1:59.200')).toBeInTheDocument();
    expect(screen.getByText('FP1 Bahrain')).toBeInTheDocument();
  });

  it('shows only the tracks you race until asked for all, and remembers the choice', async () => {
    renderCard();
    await openHistory();
    expect(screen.queryByText('COTA')).not.toBeInTheDocument();
    expect(screen.getByText(/1 more on layouts you haven.t driven/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('COTA')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tracks I race/ })).toHaveAttribute('aria-pressed', 'false');
    expect(localStorage.getItem('lmu-benchmark-changes-mine-v1')).toBe('false');
  });

  it('narrows the list to one class and says when the class has no change', async () => {
    renderCard();
    await openHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Hypercar' }));
    expect(screen.queryByText('Bahrain')).not.toBeInTheDocument();
    expect(screen.getByText(/No target changed for this class/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'GT3' }));
    expect(screen.getByText('Bahrain')).toBeInTheDocument();
  });

  it('sorts by your sessions first, then by the column asked', async () => {
    benchmarkChangesMineOnly.set(false);
    renderCard();
    await openHistory();
    expect(layouts()).toEqual(['Bahrain1.3 → 1.4+', 'COTANew']);
    fireEvent.click(screen.getByRole('button', { name: 'Layout' }));
    expect(layouts()).toEqual(['Bahrain1.3 → 1.4+', 'COTANew']);
    fireEvent.click(screen.getByRole('button', { name: 'Layout' }));
    expect(layouts()).toEqual(['COTANew', 'Bahrain1.3 → 1.4+']);
  });

  it('orders classes fastest first, then by layout', () => {
    const rows = [row('Spa', 'GT3'), row('Bahrain', 'Hyper'), row('Monza', 'LMP2'), row('Imola', 'Hyper')];
    const order = (dir: 'asc' | 'desc') => sortChangeRows(rows, { key: 'class', dir }).map(r => `${r.spec.shortName} ${r.item.carClass}`);
    expect(order('desc')).toEqual(['Bahrain Hyper', 'Imola Hyper', 'Monza LMP2', 'Spa GT3']);
    expect(order('asc')).toEqual(['Spa GT3', 'Monza LMP2', 'Bahrain Hyper', 'Imola Hyper']);
  });

  it('allows switching to an older update and returning to the latest', async () => {
    renderCard();
    const select = await openHistory();

    chooseValue(select, '9');

    await waitFor(() => {
      expect(screen.getByText('Spa')).toBeInTheDocument();
      expect(screen.getByText('1:57.000')).toBeInTheDocument();
      expect(screen.queryByText('Bahrain')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /back to latest update/i }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /back to latest update/i })).not.toBeInTheDocument();
      expect(screen.getByText('Bahrain')).toBeInTheDocument();
      expect(screen.queryByText('Spa')).not.toBeInTheDocument();
    });
  });
});
