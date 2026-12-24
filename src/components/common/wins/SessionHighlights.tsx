import React from 'react';
import {
  Award, Car, ChartNoAxesColumnIncreasing, Clock, CloudRain, Compass, Crown, Flag, Gauge, Repeat,
  ShieldCheck, Sparkles, Star, Timer, TrendingUp, UserCheck, Zap, type LucideIcon,
} from 'lucide-react';
import type { DriverData } from '../../../../shared/types/index.js';
import type { SessionTruePacePbWin, SessionWinHighlight } from '../../../../shared/types/sessionWins.js';
import type { PersonalBest } from '../../../../shared/types/sessionSummaries.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { formatSessionHighlight, formatTruePaceHighlight, type FormattedHighlight } from './formatHighlight.js';
import { READOUT_LABEL } from '../labelStyles.js';

const ICONS: Record<FormattedHighlight['kind'], LucideIcon> = {
  first_race_finished: Compass,
  first_drive: Car,
  first_wet_race: CloudRain,
  first_pace_band: Star,
  fastest_race_lap: Zap,
  rival_beaten: UserCheck,
  biggest_recovery: TrendingUp,
  most_laps_led: Crown,
  clean_race_streak: ShieldCheck,
  best_stint: Timer,
  longest_clean_run: Repeat,
  pb_progress: ChartNoAxesColumnIncreasing,
  theoretical_pb: Sparkles,
  top_speed_pb: Gauge,
  endurance_milestone: Clock,
  career_milestone: Award,
  sector_pb: Flag,
  true_pace_pb: Gauge,
};

export const SessionWinsPanel: React.FC<{ highlights: readonly SessionWinHighlight[]; race: boolean }> = ({
  highlights,
  race,
}) => {
  if (!highlights.length) return null;
  const rows = highlights.slice(0, 3).map(formatSessionHighlight);
  return (
    <section
      aria-label="Session highlights"
      className={`col-start-3 row-start-1 self-stretch border-l border-lmu-border pl-6 ${race ? 'row-span-2' : ''}`}
    >
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-lmu-text-soft">Session highlights</h3>
      <div className="mt-2 grid gap-2">
        {rows.map(({ key, kind, label, value, detail, numeric }) => {
          const Icon = ICONS[kind];
          return (
            <div key={key} className="flex items-start gap-3">
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-lmu-gain" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-lmu-text-soft">{label}</p>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <strong className={numeric ? 'font-mono text-lmu-text' : 'text-lmu-text'}>{value}</strong>
                  <span className="text-xs text-lmu-muted">{detail}</span>
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const DashboardHighlights: React.FC<{
  highlights: readonly SessionWinHighlight[];
  truePacePb?: SessionTruePacePbWin | null;
}> = ({ highlights, truePacePb }) => {
  const rows: FormattedHighlight[] = highlights.map(formatSessionHighlight);
  if (truePacePb) {
    rows.unshift(formatTruePaceHighlight(truePacePb));
  }
  if (!rows.length) return null;

  return (
    <ul
      aria-label="Latest session highlights"
      className="my-auto grid w-[290px] shrink-0 gap-1.5 border-l border-lmu-border pl-5 text-xs"
    >
      {rows.slice(0, 3).map(({ key, kind, label, value, detail, numeric }) => {
        const Icon = ICONS[kind];
        return (
          <li key={key} title={detail} className="flex items-center gap-2 min-w-0">
            <Icon aria-hidden="true" className="size-3.5 shrink-0 text-lmu-gain" />
            <span className="text-lmu-text-soft truncate">{label}</span>
            <strong className={`ml-auto shrink-0 text-lmu-text ${numeric ? 'font-mono' : ''}`}>{value}</strong>
            <span className="sr-only">{detail}</span>
          </li>
        );
      })}
    </ul>
  );
};

/** The hover of one sector: your best there on this layout and class, and how far this session's is from it. */
function sectorBestHint(label: string, time: number | null, best: number | null, carClass: string): string | undefined {
  if (time === null || best === null || !(time > 0) || !(best > 0)) return undefined;
  const scope = `on this layout in ${carClass || 'this class'}`;
  const gap = time - best;
  if (gap < 0.0005) return `Your best ${label} ${scope}`;
  return `Your best ${label} ${scope}: ${formatTime(best)}\nThis session: +${gap.toFixed(3)}`;
}

export const BestSectors: React.FC<{ driver: DriverData; personalBest?: PersonalBest | null }> = ({ driver, personalBest }) => (
  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
    <span className={READOUT_LABEL}>Best sectors</span>
    {(
      [
        ['S1', driver.bestS1, personalBest?.bestS1 ?? null],
        ['S2', driver.bestS2, personalBest?.bestS2 ?? null],
        ['S3', driver.bestS3, personalBest?.bestS3 ?? null],
      ] as const
    ).map(([label, time, best]) => (
      <span key={label} className="flex items-baseline gap-1.5 text-xs text-lmu-muted"
        title={sectorBestHint(label, time, best, driver.carClass)}>
        {label}
        <strong className="font-mono text-sm text-lmu-text">{formatTime(time)}</strong>
      </span>
    ))}
  </div>
);
