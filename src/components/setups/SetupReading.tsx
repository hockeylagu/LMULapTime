import React, { useMemo } from 'react';
import type { CarSetupDefinition } from '../../../shared/types/cars/setupDefinition.js';
import type { SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { defaultsHere, readSetupPhases, type PhaseLevel, type PhaseReading } from '../../../shared/domain/setups/setupReading.js';
import { startBuilder } from '../../../shared/domain/setups/setupBuilder.js';
import { fetchSetupDefinition } from '../../api/savedSetupApi.js';
import { useRequest } from '../../api/useRequest.js';
import { builderStartOf } from './builder/builderSheet.js';

/** A level in words, by phase (the balance phases share theirs): against the car's default setups across its tracks. */
const BALANCE_TEXT: Record<PhaseLevel, string> = { [-2]: 'Much safer', [-1]: 'Safer', 0: 'As the defaults', 1: 'Pointier', 2: 'Much pointier' };
const CHARACTER_TEXT: Record<'downforce' | 'margin' | 'compliance', Record<PhaseLevel, string>> = {
  downforce: { [-2]: 'Much more top speed', [-1]: 'More top speed', 0: 'As the defaults', 1: 'More downforce', 2: 'Much more downforce' },
  margin: { [-2]: 'Much more margin', [-1]: 'More margin', 0: 'As the defaults', 1: 'Lower', 2: 'Much lower' },
  compliance: { [-2]: 'Much softer', [-1]: 'Softer', 0: 'As the defaults', 1: 'Stiffer', 2: 'Much stiffer' },
};
const levelText = (reading: PhaseReading): string =>
  (reading.phase === 'downforce' || reading.phase === 'margin' || reading.phase === 'compliance' ? CHARACTER_TEXT[reading.phase] : BALANCE_TEXT)[reading.level];

/** Which way an input pulls, by phase: up (pointier, toward the second end) or down. */
const wayText = (reading: PhaseReading, up: boolean): string => {
  if (reading.group === 'balance') return up ? 'pointier' : 'safer';
  return (up ? reading.ends[1] : reading.ends[0]).toLowerCase();
};

const LEVELS: readonly PhaseLevel[] = [-2, -1, 0, 1, 2];

/**
 * What pulls a phase, for its hover: each setting, its value, the default setup's on the setup's layout when known and
 * the band of the default setups, and which way it pulls.
 */
function phaseHint(reading: PhaseReading): string {
  if (!reading.drivers.length) return `${reading.name}: no setting of this car moves it.`;
  const lines = reading.drivers.map(driver => {
    const way = driver.pull > 0.05 ? wayText(reading, true) : driver.pull < -0.05 ? wayText(reading, false)
      : driver.standard ? "the car's standard" : 'neutral';
    const defaults = driver.here && driver.gameBand ? ` (default here ${driver.here}; defaults ${driver.gameBand})`
      : driver.gameBand ? ` (defaults: ${driver.gameBand})` : '';
    return `${driver.name} ${driver.value}${defaults}: ${way}`;
  });
  return [`${reading.name}: ${levelText(reading).toLowerCase()}`, ...lines].join('\n');
}

/**
 * A setup shown on the setups page, read on the car's definition: its values as the builder would open them
 * (`builderStartOf`, a driven setup with its own ranges) placed on the definition's positions; `here`, the default
 * setup's values on its layout for the hovers (`useDefaultsHere`).
 */
export const readViewPhases = (definition: Pick<CarSetupDefinition, 'settings' | 'gameRake'>, view: SetupViewContent, driven: boolean,
  here?: Readonly<Record<string, string>> | null): PhaseReading[] =>
  readSetupPhases(definition, startBuilder(definition, builderStartOf(view, driven)).positions, here ?? {});

const loadLayoutDefinition = ({ carId, layout }: { carId: string; layout: string }, signal: AbortSignal) => fetchSetupDefinition(carId, signal, layout);

/**
 * The default setup's values on a setup's layout (`defaultsHere`), from the car's definition built for it, for the
 * reading's hovers; null without a layout (a setup file, 'unknown'), while it loads or for a car without a definition.
 */
export function useDefaultsHere(carId: string, layout: string | null): Readonly<Record<string, string>> | null {
  const definition = useRequest(layout && layout !== 'unknown' ? { carId, layout } : null, loadLayoutDefinition).data;
  return useMemo(() => (definition ? defaultsHere(definition) : null), [definition]);
}

/** Five steps from the first end to the second, the level's step marked. */
const Steps: React.FC<{ level: PhaseLevel }> = ({ level }) => (
  <div className="flex items-center gap-1" aria-hidden="true">
    {LEVELS.map(step => (
      <span key={step} className={`h-1.5 flex-1 rounded-full ${step === level ? 'bg-lmu-info' : step === 0 ? 'bg-lmu-faint/50' : 'bg-lmu-border'}`} />
    ))}
  </div>
);

const phaseProps = (reading: PhaseReading) => ({
  title: phaseHint(reading), 'data-testid': 'setup-phase', 'data-phase': reading.phase, 'data-group': reading.group, 'data-level': reading.level,
});

const TILE_TITLE = 'truncate text-[10px] font-bold uppercase tracking-wider text-lmu-muted';
const ENDS = 'flex justify-between gap-2 text-[10px] text-lmu-faint';

/**
 * The balance: one line per phase of a corner, its name and the steps from safe to pointy (the middle one, as the game
 * runs the car, a shade lighter). The level's words only for a screen reader and on hover: the ends say it once.
 */
const Balance: React.FC<{ phases: readonly PhaseReading[] }> = ({ phases }) => (
  <div className="min-w-0 space-y-1.5" data-testid="setup-balance">
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-baseline gap-3">
      <span className={TILE_TITLE}>Balance</span>
      <span className={ENDS}><span>Safe</span><span>Pointy</span></span>
    </div>
    {phases.map(reading => (
      <div key={reading.phase} className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3" {...phaseProps(reading)}>
        <span className="truncate text-xs text-lmu-text-soft">{reading.name}<span className="sr-only">: {levelText(reading)}</span></span>
        <Steps level={reading.level} />
      </div>
    ))}
  </div>
);

/** A trade-off of the car's character: its name, the steps between its two ends and the ends (the level's words as on the balance). */
const Character: React.FC<{ reading: PhaseReading }> = ({ reading }) => (
  <div className="min-w-0 space-y-1.5" {...phaseProps(reading)}>
    <div className={TILE_TITLE}>{reading.name}<span className="sr-only">: {levelText(reading)}</span></div>
    <Steps level={reading.level} />
    <div className={ENDS}><span>{reading.ends[0]}</span><span>{reading.ends[1]}</span></div>
  </div>
);

export interface SetupReadingProps {
  phases: readonly PhaseReading[];
  /** Before the caption: a comparison side's tag. */
  tag?: React.ReactNode;
  /** Half a page wide (a comparison side): the balance over the three trade-offs instead of beside them. */
  compact?: boolean;
  /** Under the axes: the builder's last change. */
  children?: React.ReactNode;
}

/**
 * How a setup drives, against the car's default setups across its tracks (the game's own; DESIGN.md, Setup Builder and Setup
 * Sheet): the balance, safe or pointy in each phase of a corner, then the three trade-offs of its character (downforce,
 * ride height, stiffness). Read from fixed rules (`readSetupPhases`), never a lap time.
 */
export const SetupReading: React.FC<SetupReadingProps> = ({ phases, tag, compact = false, children }) => {
  const balance = phases.filter(reading => reading.group === 'balance');
  const character = phases.filter(reading => reading.group === 'character');
  return (
    <section className="-mt-2 mb-3 min-w-0 space-y-3 border-b border-lmu-border/60 pb-3" aria-label="How the setup drives" data-testid="setup-reading">
      <div className="flex items-center gap-2 text-[10px] text-lmu-faint">{tag}Against the car's default setups across its tracks</div>
      <div className={compact ? 'space-y-4' : 'grid grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] gap-6'}>
        <Balance phases={balance} />
        {compact ? (
          <div className="grid grid-cols-3 gap-4">{character.map(reading => <Character key={reading.phase} reading={reading} />)}</div>
        ) : character.map(reading => <Character key={reading.phase} reading={reading} />)}
      </div>
      {children}
    </section>
  );
};
