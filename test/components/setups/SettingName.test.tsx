import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { EXPLANATION_DELAY_MS, SettingName } from '../../../src/components/setups/SettingName.js';

const panel = () => screen.queryByRole('tooltip');

describe('SettingName', () => {
  afterEach(() => vi.useRealTimers());

  it('opens the explanation after a short hover: what, both directions, works with, the row note last', () => {
    vi.useFakeTimers();
    render(<SettingName id="VM_FRONT_ANTISWAY" name="Front anti-roll bar" note="Front anti-roll bar: locked by the fixed setup session" />);
    const name = screen.getByText('Front anti-roll bar');
    expect(name).toHaveClass('cursor-help');
    // No native hover: the note is inside the panel.
    expect(name).not.toHaveAttribute('title');
    fireEvent.mouseEnter(name);
    expect(panel()).toBeNull();
    act(() => { vi.advanceTimersByTime(EXPLANATION_DELAY_MS); });
    const tip = panel() as HTMLElement;
    expect(name).toHaveAttribute('aria-describedby', tip.id);
    expect(tip).toHaveTextContent('A bar between the two front wheels');
    expect(tip).toHaveTextContent('Stiffer: Tends to add understeer mid-corner');
    expect(tip).toHaveTextContent('Softer: Tends to give the front more grip mid-corner');
    expect(tip).toHaveTextContent('Works with: Rear anti-roll bar, Spring');
    expect(tip.lastElementChild).toHaveTextContent('Front anti-roll bar: locked by the fixed setup session');
    fireEvent.mouseLeave(name);
    act(() => { vi.advanceTimersByTime(EXPLANATION_DELAY_MS); });
    expect(panel()).toBeNull();
  });

  it('opens on keyboard focus and closes on Escape', () => {
    render(<SettingName id="VM_BRAKE_BALANCE" name="Brake balance" />);
    const name = screen.getByText('Brake balance');
    fireEvent.focus(name);
    expect(panel()).toHaveTextContent('More to the rear: Tends to rotate more on entry, with a nervous rear when trail braking');
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(panel()).toBeNull();
    expect(name).not.toHaveAttribute('aria-describedby');
  });

  it('keeps a clicked panel open until a second click', () => {
    render(<SettingName id="VM_ENGINE_MIXTURE" name="Engine mixture" />);
    const name = screen.getByText('Engine mixture');
    fireEvent.focus(name);
    fireEvent.click(name);
    fireEvent.blur(name);
    // A setting with nothing established beyond what it is: no directions, no related settings.
    expect(panel()).toHaveTextContent(/^Engine mixtureAn engine mode for the safety car or the race, not a fuel map\.$/);
    fireEvent.click(name);
    expect(panel()).toBeNull();
  });

  it('renders the plain name, its note as the hover, for a setting without an explanation', () => {
    render(<SettingName id="VM_WEIGHT_WEDGE" name="Wedge" note="Wedge: not adjustable on this car" />);
    const name = screen.getByText('Wedge');
    expect(name).toHaveAttribute('title', 'Wedge: not adjustable on this car');
    expect(name).not.toHaveClass('cursor-help');
    fireEvent.focus(name);
    fireEvent.mouseEnter(name);
    expect(panel()).toBeNull();
  });
});
