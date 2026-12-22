import React from 'react';
import { Link } from 'react-router';
import { AlertCircle, CheckCircle2, FolderSearch, Loader2, Play, RefreshCw } from 'lucide-react';
import type { AppStatus, ScanStatus } from '../../../shared/types/index.js';
import { trackDataGap } from '../../../shared/domain/trackDataPackage.js';
import { FOCUS_RING, PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_LINK } from '../common/buttonStyles.js';
import { GAME_OPTIONS } from './gameOptions.js';
import { FIELD_LABEL } from '../common/labelStyles.js';
import { SectionCard } from '../common/layout/SectionCard.js';
import { useGameFolder } from './useGameFolder.js';

const FOLDER_SETTINGS = '/settings?section=folder-paths';

type StepState = 'done' | 'busy' | 'todo';

const STEP_ICON: Record<StepState, React.ReactNode> = {
  done: <CheckCircle2 className="h-5 w-5 text-lmu-gain" aria-label="Done" />,
  busy: <Loader2 className="h-5 w-5 text-lmu-busy-inline motion-safe:animate-spin" aria-label="In progress" />,
  todo: <AlertCircle className="h-5 w-5 text-lmu-warn" aria-label="To do" />,
};

const Step: React.FC<{ state: StepState; title: string; children: React.ReactNode }> = ({ state, title, children }) => (
  <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
    <span className="mt-0.5 shrink-0">{STEP_ICON[state]}</span>
    <div className="min-w-0 flex-1 space-y-2">
      <h3 className="text-sm font-bold text-lmu-text">{title}</h3>
      <div className="space-y-3 text-xs leading-relaxed text-lmu-muted">{children}</div>
    </div>
  </li>
);

const GameFolderForm: React.FC<{ onSaved: () => void }> = ({ onSaved }) => {
  const { folder, setFolder, error, saving, save } = useGameFolder(onSaved);
  return (
    <form className="space-y-1.5" onSubmit={event => { event.preventDefault(); void save(); }}>
      <p>It is not in any Steam library on this PC. In Steam, right-click the game, then Manage, Browse local files, and copy the folder's path.</p>
      <label htmlFor="game-folder" className={`${FIELD_LABEL} block pt-1`}>Game folder</label>
      <div className="flex gap-3">
        <input id="game-folder" type="text" value={folder} onChange={event => setFolder(event.target.value)} spellCheck={false} autoComplete="off"
          placeholder="D:\SteamLibrary\steamapps\common\Le Mans Ultimate" aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'game-folder-error' : undefined}
          className={`min-w-0 flex-1 rounded-xl border bg-lmu-bg px-4 py-2.5 font-mono text-sm text-lmu-text ${error ? 'border-lmu-loss' : 'border-lmu-border'} ${FOCUS_RING}`} />
        <button type="submit" disabled={saving} data-busy={saving} className={PRIMARY_BUTTON}>{saving ? 'Checking…' : 'Use this folder'}</button>
      </div>
      {error && <p id="game-folder-error" role="alert" className="font-semibold text-lmu-loss">{error}</p>}
    </form>
  );
};

/** What each of the game's folders gives the app, and how the game comes to write it. */
const RecordingRow: React.FC<{ name: string; exists: boolean; adds: string; missing: string }> = ({ name, exists, adds, missing }) => (
  <div className="grid grid-cols-[80px_1fr] gap-x-3 py-1.5">
    <dt className="font-semibold text-lmu-text-soft">{name}</dt>
    <dd>{adds}{!exists && <span className="block text-lmu-text-soft">{missing}</span>}</dd>
  </div>
);

function sessionsText(scan: ScanStatus | null, scanning: boolean): string {
  if (scan?.heldForLiveSession) return 'Le Mans Ultimate is in a session. Its results are read when the session ends.';
  if (!scanning) return 'No results yet. Finish a practice, qualifying or race in Le Mans Ultimate, then scan again.';
  const { processed = 0, total = 0 } = scan?.sessionScan ?? {};
  return total > 0 ? `Reading result ${processed} of ${total}.` : 'Looking for results…';
}

export interface FirstRunPageProps {
  status: AppStatus;
  scan: ScanStatus | null;
  /** Reads the app's state again; `true` scans the folders first. */
  onRefresh: (scanFolders: boolean) => void;
}

/** The dashboard's place until the first session is stored: where the game is, whose laps are the driver's, and what the scan is doing. */
export const FirstRunPage: React.FC<FirstRunPageProps> = ({ status, scan, onRefresh }) => {
  const found = Boolean(status.gameFolder) || status.resultsExist;
  const scanError = scan?.sessionScan?.error ?? null;
  const scanning = Boolean(scan?.sessionScan?.running || scan?.refreshQueued);
  const packageGap = trackDataGap(status.dataPlugin?.state, 'The 3D view, road edges and corner times');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <SectionCard icon={FolderSearch} title="Connect to Le Mans Ultimate" headingLevel="h2"
        subtitle={<span className="text-xs text-lmu-muted">Your dashboard opens here once the first session is read.</span>}>
        <ol className="divide-y divide-lmu-border/60">
          <Step state={found ? 'done' : 'todo'} title={found ? 'Game folder found' : 'Game folder not found'}>
            {found ? (
              <>
              <p>
                <span className="break-all font-mono text-lmu-text-soft">{status.gameFolder ?? status.resultsDir}</span>
                {' '}<Link to={FOLDER_SETTINGS} className={TEXT_LINK}>Change folders</Link>
              </p>
              <dl aria-label="What the app reads" className="divide-y divide-lmu-border/40">
                <RecordingRow name="Results" exists={status.resultsExist} adds="Sessions, lap times and positions."
                  missing="No folder yet: the game makes it with your first session." />
                <RecordingRow name="Replays" exists={status.replaysExist} adds="Track maps, speed and pedal traces, and the race replay."
                  missing={`No folder yet: turn on "${GAME_OPTIONS.replays}" in the game's settings.`} />
                <RecordingRow name="Telemetry" exists={status.telemetryExist === true} adds="More detailed traces of your own laps, with your setup, fuel and tyre wear."
                  missing={`No folder yet: turn on "${GAME_OPTIONS.telemetry}" in the game's settings.`} />
              </dl>
              </>
            ) : <GameFolderForm onSaved={() => onRefresh(false)} />}
          </Step>
          {found && (
            <Step state={status.playerName ? 'done' : 'todo'} title={status.playerName ? `Driver: ${status.playerName}` : 'Driver name not found'}>
              <p>
                {status.playerName ? 'Laps under this name count as yours.' : 'Without a name, no lap is counted as yours.'}
                {' '}<Link to={FOLDER_SETTINGS} className={TEXT_LINK}>{status.playerName ? 'Change it' : 'Enter your in-game name'}</Link>
              </p>
            </Step>
          )}
          {found && (
            <Step state={scanning ? 'busy' : 'todo'} title="Your sessions">
              <p role="status">{sessionsText(scan, scanning)}</p>
              {scanError && !scanning && <p role="alert" className="text-lmu-loss">The last scan failed: {scanError}</p>}
              {!scanning && !scan?.heldForLiveSession && (
                <button type="button" onClick={() => onRefresh(true)} className={SECONDARY_BUTTON}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Scan again
                </button>
              )}
            </Step>
          )}
        </ol>
      </SectionCard>

      <div className="flex items-start justify-between gap-6 px-6 text-xs leading-relaxed text-lmu-muted">
        <p>{packageGap && `${packageGap} It is not offered for download; everything else works without it.`}</p>
        <Link to="/live?demo=1" className={`${SECONDARY_BUTTON} shrink-0`}><Play className="h-3.5 w-3.5" aria-hidden="true" />Try the live dashboard demo</Link>
      </div>
    </div>
  );
};
