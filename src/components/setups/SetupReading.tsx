import React from 'react';
import type { CarSetupDefinition } from '../../../shared/types/cars/setupDefinition.js';
import type { SetupViewContent } from '../../../shared/types/cars/carSetup.js';
import { readSetupPhases, type PhaseLevel, type PhaseReading } from '../../../shared/domain/setups/setupReading.js';
import { startBuilder } from '../../../shared/domain/setups/setupBuilder.js';
import { builderStartOf } from './builder/builderSheet.js';

/** A level in words, by phase (the balance phases share theirs): against how the game runs the car across its tracks. */
const BALANCE_TEXT: Record<PhaseLevel, string> = { [-2]: 'Much safer', [-1]: 'Safer', 0: 'As the game runs it', 1: 'Pointier', 2: 'Much pointier' };
const CHARACTER_TEXT: Record<'downforce' | 'margin' | 'compliance', Record<PhaseLevel, string>> = {
  downforce: { [-2]: 'Much more top speed', [-1]: 'More top speed', 0: 'As the game runs it', 1: 'More downforce', 2: 'Much more downforce' },
  margin: { [-2]: 'Much more margin', [-1]: 'More margin', 0: 'As the game runs it', 1: 'Lower', 2: 'Much lower' },
  compliance: { [-2]: 'Much softer', [-1]: 'Softer', 0: 'As the game runs it', 1: 'Stiffer', 2: 'Much stiffer' },
};
const levelText = (reading: PhaseReading): string =>
  (reading.phase === 'downforce' || reading.phase === 'margin' || reading.phase === 'compliance' ? CHARACTER_TEXT[reading.phase] : BALANCE_TEXT)[reading.level];

/** Which way an input pulls, by phase: up (pointier, toward the second end) or down. */
const wayText = (reading: PhaseReading, up: boolean): string => {
  if (reading.group === 'balance') return up ? 'pointier' : 'safer';
  return (up ? reading.ends[1] : reading.ends[0]).toLowerCase();
};

const LEVELS: readonly PhaseLevel[] = [-2, -1, 0, 1, 2];

/** What pulls a phase, for its hover: each setting, its value, the game's band, and which way it pulls. */
function phaseHint(reading: PhaseReading): string {
  if (!reading.drivers.length) return `${reading.name}: no setting of this car moves it.`;
  const lines = reading.drivers.map(driver => {
    const way = driver.pull > 0.05 ? wayText(reading, true) : driver.pull < -0.05 ? wayText(reading, false)
      : driver.standard ? "the car's standard" : 'neutral';
    return `${driver.name} ${driver.value}${driver.gameBand ? ` (game: ${driver.gameBand})` : ''}: ${way}`;
  });
  return [`${reading.name}: ${levelText(reading).toLowerCase()}`, ...lines].join('\n');
}

/**
 * A setup shown on the setups page, read on the car's definition: its values as the builder would open them
 * (`builderStartOf`, a driven setup with its own ranges) placed on the definition's positions.
 */
export const readViewPhases = (definition: Pick<CarSetupDefinition, 'settings' | 'gameRake'>, view: SetupViewContent, driven: boolean): PhaseReading[] =>
  readSetupPhases(definition, startBuilder(definition, builderStartOf(view, driven)).positions);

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
 * How a setup drives, against the game's own setups of the car across its tracks (DESIGN.md, Setup Builder and Setup
 * Sheet): the balance, safe or pointy in each phase of a corner, then the three trade-offs of its character (downforce,
 * ride height, stiffness). Read from fixed rules (`readSetupPhases`), never a lap time.
 */
export const SetupReading: React.FC<SetupReadingProps> = ({ phases, tag, compact = false, children }) => {
  const balance = phases.filter(reading => reading.group === 'balance');
  const character = phases.filter(reading => reading.group === 'character');
  return (
    <section className="min-w-0 space-y-3 border-y border-lmu-border/60 py-3" aria-label="How the setup drives" data-testid="setup-reading">
      <div className="flex items-center gap-2 text-[10px] text-lmu-faint">{tag}Against the game's own setups of this car across its tracks</div>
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
