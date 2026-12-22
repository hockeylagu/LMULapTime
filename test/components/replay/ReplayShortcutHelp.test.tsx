import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SessionDataContext } from '../../../src/api/sessionDataContext.js';
import { ReplayShortcutHelp } from '../../../src/components/replay/ReplayShortcutHelp.js';

  const list = (packageState: 'absent' | 'ready') => {
    const { unmount } = render(<SessionDataContext.Provider value={{ revision: 0, scan: null, packageState }}><ReplayShortcutHelp view="race" /></SessionDataContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    const text = screen.getByRole('dialog').textContent;
    unmount();
    return text;
  };

describe('replay shortcut help', () => {
  it('opens with ?, focuses close, closes with Escape and restores chart focus', () => {
    render(<div tabIndex={0} data-replay-surface="chart" data-testid="chart"><ReplayShortcutHelp /></div>);
    const chart = screen.getByTestId('chart'); chart.focus();
    fireEvent.keyDown(chart, { key: '?' });
    expect(screen.getByRole('dialog')).toHaveTextContent('Shift + wheel');
    expect(screen.getByRole('dialog')).toHaveTextContent('Alt + click');
    expect(screen.getByRole('button', { name: 'Close shortcuts' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(chart).toHaveFocus();
  });

  it('lists the 3D key only where there is a 3D view', () => {
    expect(list('ready')).toContain('Switch to the 3D view');
    expect(list('absent')).not.toContain('Switch to the 3D view');
  });

  it('opens the race 3D list with ? from anywhere while shown, and leaves ? alone while hidden', () => {
    const {rerender} = render(<ReplayShortcutHelp view="race3d" enabled={false} />);
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<ReplayShortcutHelp view="race3d" />);
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByRole('dialog', { name: 'Race 3D shortcuts' })).toHaveTextContent('Camera modes and the whole circuit');
    expect(screen.getByRole('dialog')).toHaveTextContent('Back to the 2D map');
  });
});
