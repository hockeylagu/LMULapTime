import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { LapData } from '../../../../shared/types/index.js';
import { CompoundDot, CompoundSquare, isKnownCompound } from '../../../../src/components/common/tyres/CompoundDot.js';
import { CompoundCell } from '../../../../src/components/session-detail/table/SessionLapResourceCells.js';

const cell = (lap: Partial<LapData>) => {
  const { container } = render(<table><tbody><tr><CompoundCell lap={lap as LapData} /></tr></tbody></table>);
  return container.querySelector('td') as HTMLElement;
};

describe('CompoundDot', () => {
  it('rings the compound letter in its colour, with the compound on hover', () => {
    render(<CompoundDot compound="Medium" />);
    const dot = screen.getByText('M');
    expect(dot).toHaveClass('w-5', 'h-5', 'rounded-full', 'border', 'border-lmu-warn', 'text-lmu-warn');
    expect(dot).toHaveAttribute('title', 'Medium');
    expect(dot).not.toHaveAttribute('role');
  });

  it('names itself for screen readers when given a label', () => {
    render(<CompoundDot compound="Soft" title="Front left: 98% Soft" label="Front left: 98% Soft" />);
    expect(screen.getByRole('img', { name: 'Front left: 98% Soft' })).toHaveAttribute('title', 'Front left: 98% Soft');
  });

  it("squares the four wheels' indicators, front on top, each with its wheel and whole label", () => {
    render(<CompoundSquare wheels={{ FL: '98% Medium', FR: 'Medium', RL: 'Soft', RR: 'Wet' }} />);
    const square = screen.getByTestId('compound-square');
    expect(square).toHaveClass('grid-cols-2', 'gap-0.5');
    const rings = within(square).getAllByRole('img');
    expect(rings.map(ring => ring.getAttribute('aria-label'))).toEqual(['Front left: 98% Medium', 'Front right: Medium', 'Rear left: Soft', 'Rear right: Wet']);
    expect(rings.map(ring => ring.getAttribute('title'))).toEqual(['Front left: 98% Medium', 'Front right: Medium', 'Rear left: Soft', 'Rear right: Wet']);
    expect(rings.map(ring => ring.textContent)).toEqual(['M', 'M', 'S', 'W']);
    // The lap table's own indicator: same ring, letter and colours.
    const { container } = render(<CompoundDot compound="Medium" />);
    expect(rings[0].className).toBe((container.firstElementChild as HTMLElement).className);
  });

  it('draws an unknown compound or a missing wheel as a faint ring around "?", its text in the hover', () => {
    render(<CompoundSquare wheels={{ FL: 'Intermediate', FR: 'Medium', RL: 'Medium' }} />);
    const unknown = screen.getByRole('img', { name: 'Front left: Intermediate' });
    expect(unknown).toHaveTextContent('?');
    expect(unknown).toHaveClass('w-5', 'h-5', 'rounded-full', 'border', 'border-lmu-faint', 'text-lmu-faint');
    expect(screen.getByRole('img', { name: 'Rear right: not on this setup' })).toHaveTextContent('?');
  });

  it('knows soft, medium, hard and wet, and draws nothing for another compound', () => {
    expect(['Soft', 'medium', ' Hard', 'Wet'].every(isKnownCompound)).toBe(true);
    expect(isKnownCompound('Intermediate')).toBe(false);
    const { container } = render(<CompoundDot compound="Intermediate" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the lap table cell as it was: the dot, or a dash without a known compound', () => {
    expect(cell({ fCompound: 'Wet' }).innerHTML).toBe(
      '<span class="inline-flex items-center justify-center w-5 h-5 rounded-full border text-[10px] font-medium font-mono leading-none [text-box:trim-both_cap_alphabetic] border-lmu-info text-lmu-info" title="Wet">W</span>');
    expect(cell({ fCompound: '', rCompound: 'Hard' }).textContent).toBe('H');
    expect(cell({}).textContent).toBe('-');
    expect(cell({ fCompound: 'Intermediate' }).textContent).toBe('-');
  });
});
