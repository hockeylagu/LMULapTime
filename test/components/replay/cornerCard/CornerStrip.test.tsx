import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CornerStrip } from '../../../../src/components/replay/cornerCard/CornerStrip.js';

const cells = [-2, -0.02, -0.01, 0, 0.01, 0.02, 3].map((deltaSec, i) => ({
  deltaSec, entrySec: i * 100, lapNumber: i + 2, timeSec: 10 + deltaSec, current: i === 2,
  counts: i !== 6, pitAfter: false,
  marks: { start: false, pitLane: false, traffic: false, incident: false, wet: false, invalid: false },
}));

describe('CornerStrip range', () => {
  it('marks both extremes and keeps the actual value and jump target when zoomed', () => {
    const onPick = vi.fn();
    render(<CornerStrip cells={cells} usualSec={10} onPick={onPick} />);
    const chart = screen.getByRole('img');
    const toggle = screen.getByRole('button', { name: 'Full pass history range' });
    expect(chart.querySelectorAll('path')).toHaveLength(2);
    const last = screen.getByRole('button', { name: /^Lap 8:/ });
    expect(last.title).toContain('+3.000 s');
    fireEvent.click(last);
    expect(onPick).toHaveBeenCalledWith(cells.at(-1));
    fireEvent.click(toggle);
    expect(chart.querySelectorAll('path')).toHaveLength(0);
    expect(chart.querySelectorAll('circle')).toHaveLength(cells.length);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a flat series on the reference line without an unnecessary range switch', () => {
    render(<CornerStrip cells={cells.map(c => ({ ...c, deltaSec: 0, timeSec: 10 }))} usualSec={10} compact />);
    const chart = screen.getByRole('img');
    expect(screen.queryByRole('button', { name: 'Full pass history range' })).toBeNull();
    const middle = chart.querySelector('line')?.getAttribute('y1');
    for (const dot of chart.querySelectorAll('circle')) expect(dot.getAttribute('cy')).toBe(middle);
  });
});
