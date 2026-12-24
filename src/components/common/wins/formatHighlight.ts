import type { SessionHighlightKind, SessionTruePacePbWin, SessionWinHighlight } from '../../../../shared/types/sessionWins.js';
import { formatTime } from '../../../../shared/domain/timing/timeFormat.js';
import { formatNumber, ordinal, pluralize } from '../../../utils/format/countFormat.js';
import { formatSigned } from '../../../utils/format/signedFormat.js';

export interface FormattedHighlight {
  key: string;
  kind: SessionHighlightKind | 'true_pace_pb';
  label: string;
  value: string;
  detail: string;
  numeric: boolean;
}

export function formatSessionHighlight(highlight: SessionWinHighlight): FormattedHighlight {
  switch (highlight.kind) {
    case 'first_race_finished': {
      const laps = highlight.lapsCount ?? 0;
      const cls = highlight.carClass ? ` in ${highlight.carClass}` : '';
      return {
        key: `first_race_finished:${highlight.layoutKey ?? ''}`,
        kind: highlight.kind,
        label: 'First race finished',
        value: highlight.layoutName ?? highlight.layoutKey ?? 'Circuit',
        detail: `${pluralize(laps, 'lap')}${cls}`,
        numeric: false,
      };
    }
    case 'first_drive': {
      const laps = highlight.lapsCount ?? 0;
      const where = highlight.layoutName ? ` at ${highlight.layoutName}` : '';
      return {
        key: `first_drive:${highlight.carType ?? ''}`,
        kind: highlight.kind,
        label: 'First drive',
        value: highlight.carType ?? 'New car',
        detail: `${pluralize(laps, 'lap')}${where}`,
        numeric: false,
      };
    }
    case 'first_pace_band': {
      const band = highlight.paceCategory ?? 'Faster';
      const pct = highlight.pacePercentage != null ? `${highlight.pacePercentage.toFixed(1)}%` : '';
      const from = highlight.previousPaceCategory ? `Up from ${highlight.previousPaceCategory}` : 'New pace level';
      return {
        key: `first_pace_band:${band}`,
        kind: highlight.kind,
        label: `First ${band} lap`,
        value: pct,
        detail: from,
        numeric: true,
      };
    }
    case 'rival_beaten': {
      const name = highlight.rivalKind === 'ghost' ? 'Ghost target' : (highlight.rivalName || 'Rival');
      const gain = highlight.rivalGainSec != null ? `${highlight.rivalGainSec.toFixed(3)} s faster on best lap` : 'Target beaten';
      return {
        key: `rival_beaten:${name}`,
        kind: highlight.kind,
        label: highlight.rivalKind === 'ghost' ? 'Target beaten' : 'Rival beaten',
        value: name,
        detail: gain,
        numeric: false,
      };
    }
    case 'best_stint': {
      const avg = highlight.stintAverage != null ? formatTime(highlight.stintAverage) : '--:--.---';
      const gain = highlight.stintGainPerLapSec != null ? `${highlight.stintGainPerLapSec.toFixed(3)} s faster per lap` : 'New 10-lap best';
      return {
        key: 'best_stint',
        kind: highlight.kind,
        label: 'Best 10-lap average',
        value: avg,
        detail: gain,
        numeric: true,
      };
    }
    case 'longest_clean_run': {
      const run = highlight.cleanRunLaps ?? 0;
      const prev = highlight.previousCleanRunLaps ?? 0;
      return {
        key: 'longest_clean_run',
        kind: highlight.kind,
        label: 'Longest clean run',
        value: `${run} laps`,
        detail: prev > 0 ? `Previous ${prev} laps` : 'Clean stint',
        numeric: true,
      };
    }
    case 'sector_pb': {
      const sector = highlight.sector ?? 1;
      const time = highlight.sectorTime != null ? formatTime(highlight.sectorTime) : '--';
      const gain = highlight.sectorGainSec != null ? `${highlight.sectorGainSec.toFixed(3)} s faster` : 'Sector PB';
      return {
        key: `sector_pb:${sector}`,
        kind: highlight.kind,
        label: `Sector ${sector} PB`,
        value: time,
        detail: gain,
        numeric: true,
      };
    }
    case 'fastest_race_lap': {
      const time = highlight.fastestLapTime != null ? formatTime(highlight.fastestLapTime) : '--';
      const margin = highlight.fastestLapMarginSec != null ? `${highlight.fastestLapMarginSec.toFixed(3)} s clear in class` : 'Quickest in class';
      return {
        key: 'fastest_race_lap',
        kind: highlight.kind,
        label: 'Fastest race lap',
        value: time,
        detail: margin,
        numeric: true,
      };
    }
    case 'biggest_recovery': {
      const gained = highlight.placesGained ?? 0;
      const fromTo = highlight.gridPosition && highlight.finishPosition
        ? `P${highlight.gridPosition} to P${highlight.finishPosition}`
        : 'New personal best';
      const prev = highlight.previousBestGain ? ` · prev +${highlight.previousBestGain}` : '';
      return {
        key: 'biggest_recovery',
        kind: highlight.kind,
        label: 'Biggest recovery',
        value: `+${gained} places`,
        detail: `${fromTo}${prev}`,
        numeric: true,
      };
    }
    case 'most_laps_led': {
      const led = highlight.lapsLed ?? 0;
      const isFirst = highlight.previousBestLapsLed == null;
      return {
        key: 'most_laps_led',
        kind: highlight.kind,
        label: isFirst ? 'First laps led' : 'Most laps led',
        value: pluralize(led, 'lap'),
        detail: isFirst ? 'First time leading a race' : `Previous best ${highlight.previousBestLapsLed} laps`,
        numeric: true,
      };
    }
    case 'clean_race_streak': {
      const count = highlight.cleanStreakCount ?? 0;
      return {
        key: 'clean_race_streak',
        kind: highlight.kind,
        label: 'Clean race streak',
        value: `${count} in a row`,
        detail: 'Finished races with 0 contacts, warnings, or penalties',
        numeric: true,
      };
    }
    case 'pb_progress': {
      const wet = highlight.conditionGroup === 'wet' ? 'wet ' : '';
      return {
        key: 'pb_progress',
        kind: highlight.kind,
        label: `${ordinal(highlight.pbCount ?? 0)} ${wet}PB here`,
        value: formatSigned(-(highlight.gainSinceFirstSec ?? 0), 3, ' s'),
        detail: `Since your first ${wet}session`,
        numeric: true,
      };
    }
    case 'theoretical_pb': {
      const time = highlight.theoreticalTime != null ? formatTime(highlight.theoreticalTime) : '--';
      const gain = highlight.theoreticalGainSec != null ? `${highlight.theoreticalGainSec.toFixed(3)} s faster` : 'Best combined sectors';
      return {
        key: 'theoretical_pb',
        kind: highlight.kind,
        label: 'Theoretical PB',
        value: time,
        detail: gain,
        numeric: true,
      };
    }
    case 'top_speed_pb': {
      const spd = highlight.topSpeedKmh != null ? `${highlight.topSpeedKmh.toFixed(1)} km/h` : '--';
      const prev = highlight.previousTopSpeedKmh != null ? `Previous ${highlight.previousTopSpeedKmh.toFixed(1)} km/h` : 'New speed record';
      return {
        key: 'top_speed_pb',
        kind: highlight.kind,
        label: 'Top speed PB',
        value: spd,
        detail: prev,
        numeric: true,
      };
    }
    case 'first_wet_race': {
      const laps = highlight.lapsCount ?? 0;
      return {
        key: 'first_wet_race',
        kind: highlight.kind,
        label: 'First wet race finished',
        value: highlight.layoutName ?? 'Wet race',
        detail: `${pluralize(laps, 'lap')} to the flag`,
        numeric: false,
      };
    }
    case 'endurance_milestone': {
      const secs = highlight.enduranceDurationSec ?? 0;
      const mins = Math.round(secs / 60);
      const hrs = Math.floor(mins / 60);
      const rem = mins % 60;
      const dur = hrs > 0 ? `${hrs}h ${String(rem).padStart(2, '0')}m` : `${mins}m`;
      const tier = highlight.enduranceTierHours;
      const km = highlight.enduranceDistanceKm ? ` · ${Math.round(highlight.enduranceDistanceKm)} km` : '';
      return {
        key: `endurance:${tier ?? 'longest'}`,
        kind: highlight.kind,
        label: tier ? `First ${tier}h race finished` : 'Longest race finished',
        value: dur,
        detail: `${highlight.layoutName ?? 'Race'}${km}`,
        numeric: true,
      };
    }
    case 'career_milestone': {
      const count = highlight.milestoneCount ?? 0;
      const metric = highlight.milestoneMetric ?? 'races';
      const labelByMetric = {
        wins: 'Career race wins',
        podiums: 'Career podiums',
        races: 'Finished races',
        laps: 'Career laps driven',
      }[metric];
      return {
        key: `career:${metric}:${count}`,
        kind: highlight.kind,
        label: labelByMetric,
        value: formatNumber(count),
        detail: 'Career milestone reached',
        numeric: true,
      };
    }
  }
}

export function formatTruePaceHighlight(truePacePb: SessionTruePacePbWin): FormattedHighlight {
  return {
    key: 'true_pace_pb',
    kind: 'true_pace_pb',
    label: 'True pace PB',
    value: `−${truePacePb.gainSec.toFixed(3)} s`,
    detail: `Average of the 3 fastest clean laps (was ${formatTime(truePacePb.previousBest)})`,
    numeric: true,
  };
}
