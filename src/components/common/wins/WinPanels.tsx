import React from 'react';
import { Flag, ShieldCheck, Star, Trophy, Waves } from 'lucide-react';
import type { SessionWinResult } from '../../../../shared/types/sessionWins.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';

const LABEL_CLASS = 'flex items-center gap-1.5 font-sans text-[11px] font-bold uppercase tracking-wider text-lmu-personal-best';
const PANEL_CLASS = 'wins-panel min-w-0 rounded-xl border border-lmu-personal-best/40 bg-lmu-personal-best/10 px-3 py-2';

export const WinMark: React.FC<{ kind: 'clean' | 'best' | 'pb'; children: React.ReactNode; title?: string }> = ({
  kind,
  children,
  title,
}) => {
  const Icon = kind === 'clean' ? ShieldCheck : kind === 'best' ? Waves : Star;
  const gold = kind === 'pb';
  return (
    <span
      title={title}
      className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold ${gold ? 'text-lmu-personal-best' : 'text-lmu-gain'}`}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {children}
    </span>
  );
};

export const PositionPlate: React.FC<{ position: number; compact?: boolean }> = ({ position, compact = false }) => {
  const winner = position === 1;
  const size = winner && !compact ? 'h-14 w-20 text-[36px]' : 'h-12 w-16 text-[26px]';
  return (
    <div className={`finish-plate relative grid shrink-0 place-items-center bg-current ${size}`}>
      {winner && <span aria-hidden="true" className="plate-checks absolute inset-0" />}
      <strong className="relative font-sans font-extrabold italic leading-none tracking-tight text-lmu-deep">P{position}</strong>
    </div>
  );
};

const PodiumIcon: React.FC = () => (
  <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="currentColor">
    <path d="M1 10h5v7H1zM7.5 4h5v13h-5zM14 12h5v5h-5z" />
  </svg>
);

export interface WinPanelProps {
  result: SessionWinResult;
  joined?: boolean;
  narrow?: boolean;
}

export const WinPanel: React.FC<WinPanelProps> = ({ result, joined = false, narrow = false }) => {
  const pole = result.kind === 'pole';
  const Icon = pole ? Flag : Trophy;
  const title = pole
    ? (narrow ? (result.isFirst ? '1st pole' : 'Pole') : (result.isFirst ? 'First pole position' : 'Pole position'))
    : result.kind === 'first_race_win'
      ? 'First race win'
      : result.byClass
        ? 'Class win'
        : 'Race win';

  const body = (
    <div className="min-w-0">
      <p className={LABEL_CLASS}>
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{title}</span>
      </p>
      <div className={narrow ? 'font-mono' : 'flex items-center gap-3 font-mono'}>
        <span className={`font-mono whitespace-nowrap text-xs text-lmu-text-soft ${narrow ? 'flex flex-col' : 'flex items-baseline gap-1.5'}`}>
          {pole && result.poleMarginSec !== null && (
            <>
              <strong className="text-sm text-lmu-gain">{result.poleMarginSec.toFixed(3)} s</strong> ahead of P2
            </>
          )}
          {!pole && result.gridPosition !== null && result.gridPosition > 1 && (
            <>
              <strong className="text-sm text-lmu-gain">+{result.gridPosition - 1}</strong> from P{result.gridPosition}
            </>
          )}
          {!pole && result.gridPosition === 1 && 'From pole'}
        </span>
      </div>
      {result.byClass && result.overallPosition && (
        <p className="text-xs text-lmu-muted">Overall P{result.overallPosition}</p>
      )}
    </div>
  );

  return (
    <div className={joined ? '' : PANEL_CLASS}>
      <div className={`flex items-center text-lmu-personal-best ${narrow ? 'gap-2' : 'gap-3'}`}>
        <PositionPlate position={1} compact={narrow} />
        {body}
      </div>
    </div>
  );
};

export interface PbCelebrationProps {
  lapTime: React.ReactNode;
  gainSec: number;
  wasLapTime: string;
  lap?: number | null;
  badge?: React.ReactNode;
  timeClass: string;
  winResult?: SessionWinResult | null;
  dashboard?: boolean;
}

export const PbCelebration: React.FC<PbCelebrationProps> = ({
  lapTime,
  gainSec,
  wasLapTime,
  lap,
  badge,
  timeClass,
  winResult,
  dashboard = false,
}) => {
  const isVictory = Boolean(winResult && (winResult.kind === 'race_win' || winResult.kind === 'first_race_win' || winResult.kind === 'pole'));
  const isPole = winResult?.kind === 'pole';
  const resultNode = isVictory && winResult ? <WinPanel result={winResult} joined narrow={!dashboard && isPole} /> : null;

  const recordNode = (
    <div className="min-w-[210px]">
      <p className={LABEL_CLASS}>
        <Star aria-hidden="true" className="size-4 shrink-0" />
        New personal best{lap ? ` · L${lap}` : ''}
      </p>
      <div className={`flex items-center justify-between gap-1 font-mono tabular-nums ${dashboard && resultNode ? 'h-10' : ''}`}>
        <div className={`flex items-center font-extrabold text-lmu-personal-best ${timeClass}`}>{lapTime}</div>
        <div className={dashboard ? 'ml-2 text-right' : ''} title={`Previous personal best: ${wasLapTime}`}>
          <strong className="block whitespace-nowrap text-xs text-lmu-gain">−{gainSec.toFixed(3)} s</strong>
        </div>
      </div>
      {!dashboard && (
        <div className="flex items-center justify-between gap-1">
          {badge}
          <span className="whitespace-nowrap text-[11px] text-lmu-muted">
            was <span className="font-mono text-lmu-text-soft">{wasLapTime}</span>
          </span>
        </div>
      )}
    </div>
  );

  const horizontal = dashboard || isPole;
  const layout = dashboard
    ? 'flex items-start gap-5'
    : isPole
      ? 'flex items-center justify-between gap-3'
      : 'row-span-2 grid grid-rows-subgrid self-stretch';

  return (
    <div className={`${PANEL_CLASS} ${resultNode ? layout : ''}`}>
      {resultNode ?? recordNode}
      {resultNode && (
        <div className={`border-lmu-personal-best/25 ${horizontal ? 'border-l pl-3' : 'border-t pt-2'}`}>
          {recordNode}
        </div>
      )}
    </div>
  );
};

export interface NotableFinishProps {
  result: SessionWinResult;
  showGridChange?: boolean;
  showPreviousBest?: boolean;
}

export const NotableFinish: React.FC<NotableFinishProps> = ({
  result,
  showGridChange = false,
  showPreviousBest = true,
}) => {
  const { position, gridPosition, byClass, overallPosition, previousBestFinish } = result;
  const podium = position <= 3;
  const tone = position === 2 ? 'text-lmu-podium-2' : position === 3 ? 'text-lmu-podium-3' : 'text-lmu-finish';
  const change = gridPosition ? gridPosition - position : 0;

  return (
    <div className={`flex items-center gap-3 self-start whitespace-nowrap ${tone}`}>
      <PositionPlate position={position} />
      <div>
        <p className="flex items-center gap-1.5 whitespace-nowrap font-sans text-[11px] font-bold uppercase tracking-wider">
          {podium ? <PodiumIcon /> : <Flag aria-hidden="true" className="size-4" />}
          {podium && result.isFirst ? 'First ' : ''}{byClass ? 'Class ' : ''}{podium ? 'Podium' : 'Top 5'}
        </p>
        <div className="flex flex-col">
          {showGridChange && gridPosition && change !== 0 && (
            <span className="font-mono text-xs text-lmu-text-soft">
              <strong className={change > 0 ? 'text-lmu-gain' : 'text-lmu-loss'}>
                {formatSigned(change, 0)}
              </strong>{' '}
              from P{gridPosition}
            </span>
          )}
          {byClass && overallPosition && (
            <span className="text-[11px] text-lmu-muted">Overall P{overallPosition}</span>
          )}
          {showPreviousBest && previousBestFinish !== null && (
            <span className="text-[11px] text-lmu-text-soft">Previous best P{previousBestFinish}</span>
          )}
        </div>
      </div>
    </div>
  );
};
