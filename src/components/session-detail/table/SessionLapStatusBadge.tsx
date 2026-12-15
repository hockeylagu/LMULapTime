import React from 'react';
import {
  AlertTriangle, Ban, CarFront, CircleAlert, Clock, CloudRain, Droplets, Flag, LogOut, ShieldAlert, ShieldCheck, Snail, Thermometer, Users, Wrench,
  type LucideIcon,
} from 'lucide-react';
import { LapData, NonRepresentativeReason } from '../../../../shared/types/index.js';
import type { LapEvents } from '../../../../shared/domain/lapComparison.js';
import { formatPitStopDuration } from '../../../../shared/domain/timing/timeFormat.js';
import { resolveLapStatus } from '../../common/lapStatus.js';
import { getWorstTrackLimitSeverity, getTrackLimitBadgeClasses } from '../../../utils/trackLimits.js';
import { NON_REPRESENTATIVE_LABELS, describeNonRepresentative } from '../../../utils/lapTrafficText.js';
import { CONDITIONS_NOTE, describeRain } from './lapDetailSections.js';

export interface SessionLapStatusBadgeProps {
  lap: LapData;
  events: LapEvents;
  isPitStop: boolean;
  isOutLap: boolean;
  isRaceSession: boolean;
  isInferredLap: boolean;
  incompleteTooltip: string;
}

interface StatusIconProps {
  icon: LucideIcon;
  /** Read by screen readers and tests; the icon alone is shown. */
  label: string;
  title: string;
  className: string;
  count?: number;
}

function StatusIcon({ icon: Icon, label, title, className, count }: StatusIconProps) {
  return (
    <span className={`inline-flex items-center gap-0.5 cursor-help ${className}`} title={title}>
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      {count !== undefined && <span className="text-[10px] font-bold">{count}</span>}
      <span className="sr-only">{label}</span>
    </span>
  );
}

const REASON_ICONS: Record<NonRepresentativeReason, LucideIcon> = {
  traffic: Users,
  contact: CarFront,
  warmup: Thermometer,
  offPace: Snail,
};

const badge = 'px-1 py-0.5 rounded border';

/**
 * The lap's status as a row of icons, each explained by its tooltip: valid, start, pit, out-lap or
 * incomplete; rain and wet tyres (none on a dry lap); why it is left out of the average; incidents,
 * track limits and penalties. The details
 * are in the lap's expanded row.
 */
export const SessionLapStatusBadge: React.FC<SessionLapStatusBadgeProps> = ({
  lap: l,
  events,
  isPitStop,
  isOutLap,
  isRaceSession,
  isInferredLap,
  incompleteTooltip,
}) => {
  const status = isPitStop && l.lapTime !== null && l.lapTime > 0
    ? 'pit'
    : isOutLap
    ? 'outlap'
    : l.lapNumber === 1
    ? 'start'
    : resolveLapStatus({ isValid: l.isValid, isInferred: isInferredLap });
  const reason = l.nonRepresentativeReason;

  return (
    <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
      {status === 'pit' && (
        <StatusIcon icon={Wrench} label="Pit Stop" className="text-lmu-text-soft"
          title={l.pitStopDuration ? `Estimated pit loss: ${formatPitStopDuration(l.pitStopDuration)}` : 'Pit stop'} />
      )}
      {status === 'outlap' && (
        <StatusIcon icon={LogOut} label="Out Lap" className="text-lmu-text-soft"
          title="Out lap (rejoining the track from the pit lane, left out of flying pace)" />
      )}
      {status === 'start' && (
        <StatusIcon icon={Flag} label="Start Lap" className="text-lmu-text-soft"
          title={isRaceSession
            ? 'Race start lap (standing or rolling start on cold tyres, left out of flying pace)'
            : 'Session start lap (out of the garage, left out of flying pace)'} />
      )}
      {status === 'valid' && <StatusIcon icon={ShieldCheck} label="Valid" className="text-lmu-gain" title="Valid lap" />}
      {status === 'inferred' && <StatusIcon icon={Clock} label="Incomplete" className="text-lmu-warn" title={incompleteTooltip} />}
      {status === 'invalid' && <StatusIcon icon={CircleAlert} label="Incomplete" className="text-lmu-warn" title={incompleteTooltip} />}

      {l.conditions?.rain !== undefined && (
        <StatusIcon icon={CloudRain} label="Rain" className="text-lmu-info" title={`${describeRain(l.conditions.rain)}: ${CONDITIONS_NOTE}`} />
      )}
      {l.conditions?.wetTyres && (
        <StatusIcon icon={Droplets} label="Wet tyres" className="text-lmu-info-soft" title={`On wet tyres: ${CONDITIONS_NOTE}`} />
      )}
      {reason && (
        <StatusIcon icon={REASON_ICONS[reason]} label={NON_REPRESENTATIVE_LABELS[reason].label}
          className={`${badge} bg-lmu-warn-strong/15 text-lmu-warn-soft border-lmu-warn-strong/40`}
          title={`${describeNonRepresentative(reason, l.traffic)}: left out of the average and consistency`} />
      )}
      {events.incidents.length > 0 && (
        <StatusIcon icon={ShieldAlert} label="Incidents" count={events.incidents.length}
          className={`${badge} bg-lmu-loss-strong/20 text-lmu-loss-soft border-lmu-loss-strong/40`}
          title={events.incidents.map((i) => i.description).join('\n')} />
      )}
      {events.trackLimits.length > 0 && (
        <StatusIcon icon={AlertTriangle} label="Track limits" count={events.trackLimits.length}
          className={`${badge} ${getTrackLimitBadgeClasses(getWorstTrackLimitSeverity(events.trackLimits))}`}
          title={events.trackLimits.map((tl) => tl.description).join('\n')} />
      )}
      {events.penalties.length > 0 && (
        <StatusIcon icon={Ban} label={events.penalties[0].penalty || 'Penalty'}
          className={`${badge} bg-lmu-loss-strong/20 text-lmu-loss-soft border-lmu-loss-strong/40`}
          title={events.penalties.map((p) => p.description).join('\n')} />
      )}
    </div>
  );
};
