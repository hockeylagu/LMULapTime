import type { SessionWinHighlight } from '../../types/sessionWins.js';
import type { LapConditionGroup } from '../lapConditions.js';
import { nonFinishStatus } from '../raceReplay/nonFinishStatus.js';
import { compareSessions } from '../sessions/sessionOrder.js';
import { msImprove, type HistoricalSessionFact, type SessionConditionFacts, type SessionWinsSessionFact } from './winTypes.js';

export interface HighlightCandidate {
  priority: number;
  highlight: SessionWinHighlight;
}

const WIN_MILESTONES = [10, 25, 50, 100] as const;
const RACE_MILESTONES = [25, 50, 100, 250, 500, 1000] as const;
const LAP_MILESTONES = [1000, 2500, 5000, 10000, 25000, 50000] as const;
const ENDURANCE_TIERS_HOURS = [6, 2, 1] as const;
const MIN_RECOVERY_PLACES = 3;
const MIN_CLEAN_STREAK = 3;
const MIN_ENDURANCE_DURATION_SEC = 1800;

function isFinishedRace(sessionType: string, finishStatus: string | null | undefined): boolean {
  if (sessionType !== 'Race') return false;
  if (!finishStatus || nonFinishStatus(finishStatus)) return false;
  return /^finished/i.test(finishStatus.trim());
}

function isWetSession(bestLapWet: boolean, conditions: readonly SessionConditionFacts[]): boolean {
  return bestLapWet || conditions.some(c => c.conditionGroup === 'wet' && c.cleanCount > 0);
}

function theoreticalFromCondition(cond: SessionConditionFacts | undefined): number | null {
  if (!cond) return null;
  if (!cond.bestS1 || !cond.bestS2 || !cond.bestS3) return null;
  if (cond.bestS1 <= 0 || cond.bestS2 <= 0 || cond.bestS3 <= 0) return null;
  return Number((cond.bestS1 + cond.bestS2 + cond.bestS3).toFixed(3));
}

/**
 * Evaluates Group 1 (racecraft), Group 2 (theoretical/top speed), and Group 3 (endurance/wet/career milestones).
 */
export function collectExtraHighlights(params: {
  current: SessionWinsSessionFact;
  prior: readonly HistoricalSessionFact[];
  scopePrior: readonly HistoricalSessionFact[];
  finishedRace: boolean;
  isCleanRace: boolean;
  hasLapPb: boolean;
  knownLayout: boolean;
  knownClass: boolean;
  historyReady: boolean;
}): HighlightCandidate[] {
  const { current, prior, scopePrior, finishedRace, isCleanRace, hasLapPb, knownLayout, knownClass, historyReady } = params;
  const out: HighlightCandidate[] = [];

  // 1a. Fastest lap of the race in class (does not require history)
  if (finishedRace && current.bestLapTime && current.bestLapTime > 0 && current.opponents?.length) {
    const comparable = current.opponents.filter(opp => {
      if (current.isMultiClass && current.carClass && opp.carClass !== current.carClass) return false;
      return Boolean(opp.bestLapTime && opp.bestLapTime > 0);
    });
    if (comparable.length > 0) {
      const nextFastest = comparable.reduce((min, opp) => Math.min(min, opp.bestLapTime!), Infinity);
      const margin = msImprove(current.bestLapTime, nextFastest);
      if (margin !== null) {
        out.push({
          priority: 25,
          highlight: {
            kind: 'fastest_race_lap',
            fastestLapTime: current.bestLapTime,
            fastestLapMarginSec: margin,
            carClass: current.carClass,
          },
        });
      }
    }
  }

  if (!historyReady) return out;

  const priorFinishedRaces = prior.filter(item => isFinishedRace(item.sessionType, item.finishStatus));

  // 3a. First wet race finished (career-wide)
  if (finishedRace && current.lapsCount > 0 && isWetSession(current.bestLapWet, current.conditions)) {
    const hadPriorWetRace = priorFinishedRaces.some(
      item => item.lapsCount > 0 && (item.bestLapWet || item.hasWetLaps)
    );
    if (!hadPriorWetRace) {
      out.push({
        priority: 14,
        highlight: {
          kind: 'first_wet_race',
          layoutName: current.layoutName,
          lapsCount: current.lapsCount,
        },
      });
    }
  }

  // 3b. Career round-number milestones (wins, podiums, finished races, total laps)
  if (finishedRace && current.position === 1) {
    const priorWins = priorFinishedRaces.filter(item => item.position === 1).length;
    const totalWins = priorWins + 1;
    if ((WIN_MILESTONES as readonly number[]).includes(totalWins)) {
      out.push({ priority: 16, highlight: { kind: 'career_milestone', milestoneMetric: 'wins', milestoneCount: totalWins } });
    }
  } else if (finishedRace && current.position !== null && current.position >= 1 && current.position <= 3) {
    const priorPodiums = priorFinishedRaces.filter(item => item.position !== null && item.position >= 1 && item.position <= 3).length;
    const totalPodiums = priorPodiums + 1;
    if ((WIN_MILESTONES as readonly number[]).includes(totalPodiums)) {
      out.push({ priority: 17, highlight: { kind: 'career_milestone', milestoneMetric: 'podiums', milestoneCount: totalPodiums } });
    }
  }
  if (finishedRace) {
    const totalRaces = priorFinishedRaces.length + 1;
    if ((RACE_MILESTONES as readonly number[]).includes(totalRaces)) {
      // Race and lap counts are fun milestones, shown only when no performance highlight fills the slots.
      out.push({ priority: 70, highlight: { kind: 'career_milestone', milestoneMetric: 'races', milestoneCount: totalRaces } });
    }
  }
  if (current.lapsCount > 0) {
    const priorLaps = prior.reduce((sum, item) => sum + (item.lapsCount > 0 ? item.lapsCount : 0), 0);
    const totalLaps = priorLaps + current.lapsCount;
    const crossed = LAP_MILESTONES.toReversed().find(tier => priorLaps < tier && totalLaps >= tier);
    if (crossed) {
      out.push({ priority: 71, highlight: { kind: 'career_milestone', milestoneMetric: 'laps', milestoneCount: crossed } });
    }
  }

  // 3c. Endurance milestone (first 1h / 2h / 6h finished race, or longest finished race >= 30 min)
  if (finishedRace && (current.drivingTimeSeconds ?? 0) >= MIN_ENDURANCE_DURATION_SEC) {
    const curSec = current.drivingTimeSeconds!;
    const maxPriorSec = priorFinishedRaces.reduce((max, item) => Math.max(max, item.drivingTimeSeconds ?? 0), 0);
    const crossedTier = ENDURANCE_TIERS_HOURS.find(hrs => curSec >= hrs * 3600 && maxPriorSec < hrs * 3600) ?? null;
    if (crossedTier !== null) {
      out.push({
        priority: 28,
        highlight: {
          kind: 'endurance_milestone',
          enduranceDurationSec: curSec,
          enduranceDistanceKm: current.distanceKm ?? undefined,
          enduranceTierHours: crossedTier,
          layoutName: current.layoutName,
        },
      });
    } else if (maxPriorSec >= MIN_ENDURANCE_DURATION_SEC && curSec >= maxPriorSec + 60) {
      out.push({
        priority: 29,
        highlight: {
          kind: 'endurance_milestone',
          enduranceDurationSec: curSec,
          enduranceDistanceKm: current.distanceKm ?? undefined,
          enduranceTierHours: null,
          layoutName: current.layoutName,
        },
      });
    }
  }

  // 1b. Biggest recovery (places gained in a finished race)
  if (finishedRace && current.positionGain !== null && current.positionGain >= MIN_RECOVERY_PLACES && priorFinishedRaces.length > 0) {
    const maxPriorGain = priorFinishedRaces.reduce((max, item) => Math.max(max, item.positionGain ?? 0), 0);
    if (current.positionGain > maxPriorGain) {
      out.push({
        priority: 32,
        highlight: {
          kind: 'biggest_recovery',
          placesGained: current.positionGain,
          gridPosition: current.gridPosition,
          finishPosition: current.position,
          previousBestGain: maxPriorGain > 0 ? maxPriorGain : null,
        },
      });
    }
  }

  // 1c. Most laps led / first laps led
  if (finishedRace && current.lapsLedCount !== null && current.lapsLedCount !== undefined && current.lapsLedCount > 0) {
    const maxPriorLed = priorFinishedRaces.reduce((max, item) => Math.max(max, item.lapsLedCount ?? 0), 0);
    if (maxPriorLed === 0) {
      out.push({
        priority: 34,
        highlight: { kind: 'most_laps_led', lapsLed: current.lapsLedCount, previousBestLapsLed: null },
      });
    } else if (current.lapsLedCount >= 2 && current.lapsLedCount > maxPriorLed) {
      out.push({
        priority: 35,
        highlight: { kind: 'most_laps_led', lapsLed: current.lapsLedCount, previousBestLapsLed: maxPriorLed },
      });
    }
  }

  // 1d. Clean race streak (>= 3 consecutive finished clean races)
  if (isCleanRace && priorFinishedRaces.length >= MIN_CLEAN_STREAK - 1) {
    const recentFirst = [...priorFinishedRaces].sort((a, b) =>
      compareSessions(
        { id: a.sessionId, timestamp: a.timestamp, timeString: a.timeString, sessionType: a.sessionType, sessionName: a.sessionName },
        { id: b.sessionId, timestamp: b.timestamp, timeString: b.timeString, sessionType: b.sessionType, sessionName: b.sessionName },
        'desc'
      )
    );
    let streak = 1;
    for (const race of recentFirst) {
      if (race.isCleanRace) streak++;
      else break;
    }
    if (streak >= MIN_CLEAN_STREAK) {
      out.push({
        priority: 36,
        highlight: { kind: 'clean_race_streak', cleanStreakCount: streak },
      });
    }
  }

  // 2a. Theoretical best PB (layout + class + matching condition)
  if (knownLayout && knownClass) {
    const primaryGroup: LapConditionGroup = current.bestLapWet ? 'wet' : 'dry';
    const curCond = current.conditions.find(c => c.conditionGroup === primaryGroup);
    const curTheo = theoreticalFromCondition(curCond);
    if (curTheo !== null) {
      const sameAsPbLap = hasLapPb && current.bestLapTime !== null && Math.abs(curTheo - current.bestLapTime) < 0.002;
      if (!sameAsPbLap) {
        let prevTheo: number | null = null;
        let prevTheoId: string | null = null;
        for (const item of scopePrior) {
          const t = theoreticalFromCondition(item.conditions.find(c => c.conditionGroup === primaryGroup));
          if (t !== null && (prevTheo === null || t < prevTheo)) {
            prevTheo = t;
            prevTheoId = item.sessionId;
          }
        }
        const gain = msImprove(curTheo, prevTheo);
        if (gain !== null && prevTheo !== null) {
          out.push({
            // After a lap PB it mostly repeats that gain: shown only when other highlights leave room.
            priority: hasLapPb ? 85 : 45,
            highlight: {
              kind: 'theoretical_pb',
              theoreticalTime: curTheo,
              previousTheoreticalTime: prevTheo,
              theoreticalGainSec: gain,
              previousSessionId: prevTheoId,
            },
          });
        }
      }
    }
  }

  // 2b. Top speed PB (layout + class)
  if (knownLayout && knownClass && current.maxTopSpeed && current.maxTopSpeed > 0) {
    let prevMaxSpeed = 0;
    let prevSpeedId: string | null = null;
    for (const item of scopePrior) {
      if (item.maxTopSpeed && item.maxTopSpeed > prevMaxSpeed) {
        prevMaxSpeed = item.maxTopSpeed;
        prevSpeedId = item.sessionId;
      }
    }
    if (prevMaxSpeed > 0 && Math.round(current.maxTopSpeed * 10) > Math.round(prevMaxSpeed * 10)) {
      out.push({
        // Slipstream and setup more than driving: the last highlight shown.
        priority: 99,
        highlight: {
          kind: 'top_speed_pb',
          topSpeedKmh: Number(current.maxTopSpeed.toFixed(1)),
          previousTopSpeedKmh: Number(prevMaxSpeed.toFixed(1)),
          previousSessionId: prevSpeedId,
        },
      });
    }
  }

  return out;
}
