import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import LiveDemoPage from '../../../src/components/live/demo/LiveDemoPage.js';
import { DEMO_SCENARIOS } from '../../../src/components/live/demo/demoScenarios.js';
import { FakeEventSource } from '../../helpers/fakeEventSource.js';

describe('offline live dashboard demo — scenario renders', () => {
  beforeEach(() => {
    FakeEventSource.install();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.mocked(global.fetch).mockClear();
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  // One test per scenario keeps each render under the 1 s test budget.
  it.each(DEMO_SCENARIOS.map(s => s.id))('renders the %s scenario through the shared dashboard', id => {
    window.history.replaceState(null, '', `/live?demo=1&scenario=${id}`);
    render(<LiveDemoPage />);
    expect(screen.getByRole('combobox', { name: /Scenario/ })).toHaveAttribute('data-value', id);
    expect(screen.getByTestId('live-frame')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(vi.mocked(global.fetch).mock.calls.every(([url]) => url === '/api/live/settings')).toBe(true);
  });
});
