import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FolderPathsCard, FolderPathsCardProps } from '../../../src/components/settings/FolderPathsCard.js';

describe('FolderPathsCard component', () => {
  const mockStatus = {
    resultsDir: 'C:\\LMU\\UserData\\LOG\\Results',
    resultsExist: true,
    replaysDir: 'C:\\LMU\\UserData\\Replays',
    replaysExist: true,
    telemetryDir: 'C:\\LMU\\UserData\\Telemetry',
    telemetryExist: true,
    settingsDir: 'C:\\LMU\\UserData\\player\\Settings',
    settingsExist: true,
    playerName: 'Jordan Taylor',
    sessionsCount: 10,
    referenceLaptimes: undefined,
  };

  const defaultProps: FolderPathsCardProps = {
    status: mockStatus,
    resultsDirInput: 'C:\\LMU\\UserData\\LOG\\Results',
    setResultsDirInput: vi.fn(),
    replaysDirInput: 'C:\\LMU\\UserData\\Replays',
    setReplaysDirInput: vi.fn(),
    telemetryDirInput: 'C:\\LMU\\UserData\\Telemetry',
    setTelemetryDirInput: vi.fn(),
    settingsDirInput: 'C:\\LMU\\UserData\\player\\Settings',
    setSettingsDirInput: vi.fn(),
    playerNameInput: 'Jordan Taylor',
    setPlayerNameInput: vi.fn(),
    isSavingFolders: false,
    onSaveFolders: vi.fn(),
    pathMessage: null,
  };

  it('renders all detected indicators when paths exist', () => {
    render(<FolderPathsCard {...defaultProps} />);
    const detectedBadges = screen.getAllByText(/^Detected$/i);
    expect(detectedBadges).toHaveLength(4);
    // Each path appears once, as the input value.
    expect(screen.getAllByDisplayValue('C:\\LMU\\UserData\\LOG\\Results')).toHaveLength(1);
    expect(screen.queryByText('C:\\LMU\\UserData\\LOG\\Results')).not.toBeInTheDocument();
  });

  it('renders Not Found badges and fallback telemetry label when directories do not exist', () => {
    const missingStatus = {
      ...mockStatus,
      resultsExist: false,
      replaysExist: false,
      telemetryExist: false,
      telemetryDir: '',
      settingsExist: false,
    };

    render(<FolderPathsCard {...defaultProps} status={missingStatus} />);
    const notFoundBadges = screen.getAllByText(/Not Found/i);
    expect(notFoundBadges).toHaveLength(4);
    // The app works without telemetry and setups: no warning for them.
    expect(screen.getAllByText('Not found (optional)')).toHaveLength(2);
  });

  it('calls input change handlers when typing in fields', () => {
    const setResultsDirInput = vi.fn();
    const setReplaysDirInput = vi.fn();
    const setTelemetryDirInput = vi.fn();
    const setSettingsDirInput = vi.fn();
    const setPlayerNameInput = vi.fn();

    render(
      <FolderPathsCard
        {...defaultProps}
        setResultsDirInput={setResultsDirInput}
        setReplaysDirInput={setReplaysDirInput}
        setTelemetryDirInput={setTelemetryDirInput}
        setSettingsDirInput={setSettingsDirInput}
        setPlayerNameInput={setPlayerNameInput}
      />
    );

    fireEvent.change(screen.getByDisplayValue('Jordan Taylor'), { target: { value: 'New Driver' } });
    expect(setPlayerNameInput).toHaveBeenCalledWith('New Driver');

    fireEvent.change(screen.getByDisplayValue('C:\\LMU\\UserData\\LOG\\Results'), {
      target: { value: 'D:\\Results' },
    });
    expect(setResultsDirInput).toHaveBeenCalledWith('D:\\Results');

    fireEvent.change(screen.getByDisplayValue('C:\\LMU\\UserData\\Replays'), {
      target: { value: 'D:\\Replays' },
    });
    expect(setReplaysDirInput).toHaveBeenCalledWith('D:\\Replays');

    fireEvent.change(screen.getByDisplayValue('C:\\LMU\\UserData\\Telemetry'), {
      target: { value: 'D:\\Telemetry' },
    });
    expect(setTelemetryDirInput).toHaveBeenCalledWith('D:\\Telemetry');

    fireEvent.change(screen.getByDisplayValue('C:\\LMU\\UserData\\player\\Settings'), {
      target: { value: 'D:\\Settings' },
    });
    expect(setSettingsDirInput).toHaveBeenCalledWith('D:\\Settings');
  });

  it('shows no save or discard button while nothing is edited', () => {
    render(<FolderPathsCard {...defaultProps} />);
    expect(screen.queryByRole('button', { name: /save changes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /discard/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rescan/i })).not.toBeInTheDocument();
  });

  it('saves an edited path through the form submit', () => {
    const onSaveFolders = vi.fn((e: React.SubmitEvent) => e.preventDefault());
    render(<FolderPathsCard {...defaultProps} replaysDirInput="D:\\Replays" onSaveFolders={onSaveFolders} />);
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    expect(onSaveFolders).toHaveBeenCalled();
  });

  it('offers Save and Discard for an edited driver name, and Discard resets every field', () => {
    const setters = { setResultsDirInput: vi.fn(), setReplaysDirInput: vi.fn(), setTelemetryDirInput: vi.fn(), setSettingsDirInput: vi.fn(), setPlayerNameInput: vi.fn() };
    render(<FolderPathsCard {...defaultProps} {...setters} playerNameInput="Someone Else" />);
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /discard/i }));
    expect(setters.setPlayerNameInput).toHaveBeenCalledWith('Jordan Taylor');
    expect(setters.setResultsDirInput).toHaveBeenCalledWith('C:\\LMU\\UserData\\LOG\\Results');
    expect(setters.setReplaysDirInput).toHaveBeenCalledWith('C:\\LMU\\UserData\\Replays');
    expect(setters.setTelemetryDirInput).toHaveBeenCalledWith('C:\\LMU\\UserData\\Telemetry');
    expect(setters.setSettingsDirInput).toHaveBeenCalledWith('C:\\LMU\\UserData\\player\\Settings');
  });

  it('waits while a scan is already running elsewhere', () => {
    render(<FolderPathsCard {...defaultProps} playerNameInput="Someone Else" isScanRunning={true} />);
    expect(screen.getByRole('button', { name: /scan in progress/i })).toBeDisabled();
  });

  it('displays scanning state and path messages when active', () => {
    render(<FolderPathsCard {...defaultProps} playerNameInput="Someone Else" isSavingFolders={true} pathMessage={{ tone: 'ok', text: 'Paths saved successfully.' }} />);

    const scanBtn = screen.getByRole('button', { name: /Saving/i });
    expect(scanBtn).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Paths saved successfully.');
    expect(screen.getByRole('status')).toHaveClass('text-lmu-gain');
  });

  it('renders a failed scan as an error, not a success', () => {
    render(<FolderPathsCard {...defaultProps} pathMessage={{ tone: 'error', text: 'Scan failed: the results folder could not be found.' }} />);
    const status = screen.getByRole('alert');
    expect(status).toHaveTextContent('Scan failed');
    expect(status).toHaveClass('text-lmu-loss');
    expect(status).not.toHaveClass('text-lmu-gain');
  });

  it('gives every input an accessible name', () => {
    render(<FolderPathsCard {...defaultProps} />);
    expect(screen.getByLabelText('Driver name')).toHaveValue('Jordan Taylor');
    expect(screen.getByLabelText('Results logs')).toHaveValue('C:\\LMU\\UserData\\LOG\\Results');
    expect(screen.getByLabelText('Replays')).toHaveValue('C:\\LMU\\UserData\\Replays');
    expect(screen.getByLabelText('Telemetry')).toHaveValue('C:\\LMU\\UserData\\Telemetry');
    expect(screen.getByLabelText('Setups')).toHaveValue('C:\\LMU\\UserData\\player\\Settings');
    expect(screen.getByLabelText('Driver name')).toHaveAttribute('placeholder', 'Your LMU driver name');
  });

  it('offers a reset to the saved path once a path is edited', () => {
    const setResultsDirInput = vi.fn();
    render(<FolderPathsCard {...defaultProps} resultsDirInput="D:\\Elsewhere" setResultsDirInput={setResultsDirInput} />);
    expect(screen.getAllByText(/^Detected$/i)).toHaveLength(3);
    expect(screen.getByText(/changed, save to check/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(setResultsDirInput).toHaveBeenCalledWith('C:\\LMU\\UserData\\LOG\\Results');
  });

  it('saves an edited setups folder and marks it Not found without calling it an error when it is missing', () => {
    const onSaveFolders = vi.fn((e: React.SubmitEvent) => e.preventDefault());
    const { rerender } = render(<FolderPathsCard {...defaultProps} settingsDirInput="D:\\Settings" onSaveFolders={onSaveFolders} />);
    expect(screen.getByText(/changed, save to check/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    expect(onSaveFolders).toHaveBeenCalled();

    rerender(<FolderPathsCard {...defaultProps} status={{ ...mockStatus, settingsExist: false }} />);
    expect(screen.getAllByText(/^Detected$/i)).toHaveLength(3);
    expect(screen.getByText('Not found (optional)')).toHaveClass('text-lmu-muted');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
