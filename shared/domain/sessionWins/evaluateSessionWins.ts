import type { PaceCategory } from '../../types/reference.js';
import type {
  SessionCleanRaceWin,
  SessionConsistencyBestWin,
  SessionLapPbWin,
  SessionTruePacePbWin,
  SessionWinHighlight,
  SessionWinResult,
  SessionWins,
} from '../../types/sessionWins.js';
import type { LapConditionGroup } from '../lapConditions.js';
import { PACE_CATEGORY_BANDS } from '../paceCategory.js';
import { nonFinishStatus } from '../raceReplay/nonFinishStatus.js';
import { compareSessions } from '../sessions/sessionOrder.js';
import { resolveVehicle } from '../vehicleMapping.js';
import { collectExtraHighlights } from './extraHighlights.js';
import {
  msImprove,
  type EvaluateSessionWinsInput,
  type SessionConditionFacts,
  type SessionWinsSessionFact,
} from './winTypes.js';

export { msImprove };
export type {
  EvaluateSessionWinsInput,
  HistoricalSessionFact,
  SessionConditionFacts,
  SessionOpponentFact,
  SessionRivalFact,
  SessionWinsSessionFact,
} from './winTypes.js';

export const MIN_CONSISTENCY_CLEAN_LAPS = 5;
export const MIN_CLEAN_RACE_LAPS = 5;
export const MIN_CLEAN_RUN_LAPS = 5;
export const MAX_SESSION_WIN_HIGHLIGHTS = 3;

function isFinishedRace(sessionType: string, finishStatus: string | null | undefined): boolean {
  if (sessionType !== 'Race') return false;
  if (!finishStatus || nonFinishStatus(finishStatus)) return false;
  return /^finished/i.test(finishStatus.trim());
}

function isClassifiedQualifying(
  sessionType: string,
  position: number | null,
  bestLapTime: number | null,
  finishStatus: string | null | undefined
): boolean {
  if (sessionType !== 'Qualifying') return false;
  if (!position || position <= 0 || !bestLapTime || bestLapTime <= 0) return false;
  return !nonFinishStatus(finishStatus);
}

function canonicalCarKey(carType: string): string {
  const trimmed = carType.trim();
  if (!trimmed) return '';
  return (resolveVehicle(trimmed)?.model ?? trimmed).trim().toLowerCase();
}

function paceBandRank(category: PaceCategory | null | undefined): number | null {
  if (!category) return null;
  const idx = PACE_CATEGORY_BANDS.findIndex(b => b.category === category);
  return idx >= 0 ? idx : null;
}

function singleCondition(conditions: readonly SessionConditionFacts[]): SessionConditionFacts | null {
  const active = conditions.filter(c => c.cleanCount > 0);
  return active.length === 1 ? active[0] : null;
}

function conditionBucket(conditions: readonly SessionConditionFacts[], group: LapConditionGroup): SessionConditionFacts | null {
  return conditions.find(c => c.conditionGroup === group) ?? null;
}

function poleMargin(current: SessionWinsSessionFact): number | null {
  if (!current.bestLapTime || current.bestLapTime <= 0 || !current.opponents?.length) return null;
  const p2Candidates = current.opponents.filter(opp => {
    if (current.isMultiClass && current.carClass && opp.carClass !== current.carClass) return false;
    if (opp.position !== 2 || !opp.bestLapTime || opp.bestLapTime <= 0) return false;
    return !nonFinishStatus(opp.finishStatus);
  });
  if (p2Candidates.length !== 1) return null;
  const p2Time = p2Candidates[0].bestLapTime!;
  const diffMs = Math.round(p2Time * 1000) - Math.round(current.bestLapTime * 1000);
  if (diffMs <= 0) return null;
  return Number((diffMs / 1000).toFixed(3));
}

function emptyWins(historyReady: boolean): SessionWins {
  return {
    historyReady,
    result: null,
    qualifyingPosition: null,
    lapPb: null,
    truePacePb: null,
    consistencyBest: null,
    cleanRace: null,
    highlights: [],
  };
}

/**
 * Deterministic evaluation of everything the player achieved in a session.
 * Strictly compares only against earlier eligible sessions in driving order.
 */
export function evaluateSessionWins({ current, earlier, historyReady }: EvaluateSessionWinsInput): SessionWins {
  if (!current.isPlayer || current.isGuest) {
    return emptyWins(historyReady);
  }

  const currentComparable = {
    id: current.sessionId,
    timestamp: current.timestamp,
    timeString: current.timeString,
    sessionType: current.sessionType,
    sessionName: current.sessionName,
  };

  // Enforce strict chronological ordering regardless of caller order.
  const prior = historyReady
    ? earlier.filter(item =>
        item.sessionId !== current.sessionId &&
        compareSessions(
          { id: item.sessionId, timestamp: item.timestamp, timeString: item.timeString, sessionType: item.sessionType, sessionName: item.sessionName },
          currentComparable,
          'asc'
        ) < 0
      )
    : [];

  const knownLayout = Boolean(current.layoutKey && current.layoutKey !== 'unknown');
  const knownClass = Boolean(current.carClass);
  const scopePrior = knownLayout && knownClass
    ? prior.filter(item => item.layoutKey === current.layoutKey && item.carClass === current.carClass)
    : [];

  // 1. Classified race result or qualifying pole / position
  let result: SessionWinResult | null = null;
  let qualifyingPosition: number | null = null;

  const finishedRace = isFinishedRace(current.sessionType, current.finishStatus);
  if (finishedRace && current.position && current.position >= 1 && current.position <= 5) {
    if (current.position === 1) {
      const hadEarlierRaceWin = historyReady && prior.some(
        item => isFinishedRace(item.sessionType, item.finishStatus) && item.position === 1
      );
      result = {
        kind: historyReady && !hadEarlierRaceWin ? 'first_race_win' : 'race_win',
        position: 1,
        byClass: current.byClass,
        overallPosition: current.overallPosition,
        gridPosition: current.gridPosition,
        positionGain: current.positionGain,
        poleMarginSec: null,
        previousBestFinish: null,
        previousBestFinishSessionId: null,
      };
    } else {
      let prevBestFinish: number | null = null;
      let prevBestFinishSessionId: string | null = null;
      if (historyReady && knownLayout && knownClass) {
        for (const item of scopePrior) {
          if (!isFinishedRace(item.sessionType, item.finishStatus) || !item.position || item.position <= 0) continue;
          if (prevBestFinish === null || item.position < prevBestFinish) {
            prevBestFinish = item.position;
            prevBestFinishSessionId = item.sessionId;
          }
        }
      }
      const improvedFinish = prevBestFinish !== null && current.position < prevBestFinish;
      const isPodium = current.position <= 3;
      const hadEarlierPodium = isPodium && historyReady && prior.some(
        item => isFinishedRace(item.sessionType, item.finishStatus) && item.position !== null && item.position >= 1 && item.position <= 3
      );
      result = {
        kind: isPodium ? 'podium' : 'top5',
        ...(isPodium && historyReady && !hadEarlierPodium ? { isFirst: true } : {}),
        position: current.position,
        byClass: current.byClass,
        overallPosition: current.overallPosition,
        gridPosition: current.gridPosition,
        positionGain: current.positionGain,
        poleMarginSec: null,
        previousBestFinish: improvedFinish ? prevBestFinish : null,
        previousBestFinishSessionId: improvedFinish ? prevBestFinishSessionId : null,
      };
    }
  } else if (isClassifiedQualifying(current.sessionType, current.position, current.bestLapTime, current.finishStatus)) {
    if (current.position === 1) {
      const hadEarlierPole = historyReady && prior.some(
        item => isClassifiedQualifying(item.sessionType, item.position, item.bestLapTime, item.finishStatus) && item.position === 1
      );
      result = {
        kind: 'pole',
        ...(historyReady && !hadEarlierPole ? { isFirst: true } : {}),
        position: 1,
        byClass: current.byClass,
        overallPosition: current.overallPosition,
        gridPosition: null,
        positionGain: null,
        poleMarginSec: poleMargin(current),
        previousBestFinish: null,
        previousBestFinishSessionId: null,
      };
    } else {
      qualifyingPosition = current.position;
    }
  }

  // 2. Clean race (>= 5 laps, finished, 0 contacts, 0 warnings, 0 penalties)
  let cleanRace: SessionCleanRaceWin | null = null;
  if (
    finishedRace &&
    current.lapsCount >= MIN_CLEAN_RACE_LAPS &&
    current.incidentsCount === 0 &&
    current.trackLimitWarningsCount === 0 &&
    current.penaltiesCount === 0
  ) {
    cleanRace = { lapsCount: current.lapsCount };
  }

  // Historical comparisons require ready summary history and a resolved layout + class
  let lapPb: SessionLapPbWin | null = null;
  let truePacePb: SessionTruePacePbWin | null = null;
  let consistencyBest: SessionConsistencyBestWin | null = null;
  const candidates: Array<{ priority: number; highlight: SessionWinHighlight }> = [];

  if (historyReady) {
    // 3. Lap PB (layout + class + matching condition)
    const lapGroup: LapConditionGroup = current.bestLapWet ? 'wet' : 'dry';
    if (knownLayout && knownClass && current.bestLapTime && current.bestLapTime > 0) {
      let prevBestLap: number | null = null;
      let prevBestLapSessionId: string | null = null;
      for (const item of scopePrior) {
        const condBest = conditionBucket(item.conditions, lapGroup)?.bestLapTime ?? null;
        const fallbackBest = (item.bestLapWet ? 'wet' : 'dry') === lapGroup ? item.bestLapTime : null;
        const candidate = condBest && condBest > 0 ? condBest : fallbackBest;
        if (!candidate || candidate <= 0) continue;
        if (prevBestLap === null || candidate < prevBestLap) {
          prevBestLap = candidate;
          prevBestLapSessionId = item.sessionId;
        }
      }
      const gainSec = msImprove(current.bestLapTime, prevBestLap);
      if (gainSec !== null && prevBestLap !== null) {
        lapPb = {
          lapTime: current.bestLapTime,
          previousBest: prevBestLap,
          gainSec,
          lapNumber: current.bestLapNumber,
          conditionGroup: lapGroup,
          previousSessionId: prevBestLapSessionId,
        };
      }
    }

    // 4. Single-condition True Pace PB & Consistency Best (skip mixed dry/wet)
    const solo = singleCondition(current.conditions);
    if (knownLayout && knownClass && solo) {
      if (solo.top3Average && solo.top3Average > 0 && solo.cleanCount >= 3) {
        let prevTop3: number | null = null;
        let prevTop3SessionId: string | null = null;
        for (const item of scopePrior) {
          const itemSolo = singleCondition(item.conditions);
          if (!itemSolo || itemSolo.conditionGroup !== solo.conditionGroup) continue;
          if (!itemSolo.top3Average || itemSolo.top3Average <= 0 || itemSolo.cleanCount < 3) continue;
          if (prevTop3 === null || itemSolo.top3Average < prevTop3) {
            prevTop3 = itemSolo.top3Average;
            prevTop3SessionId = item.sessionId;
          }
        }
        const gainSec = msImprove(solo.top3Average, prevTop3);
        if (gainSec !== null && prevTop3 !== null) {
          truePacePb = {
            top3Average: solo.top3Average,
            previousBest: prevTop3,
            gainSec,
            conditionGroup: solo.conditionGroup,
            previousSessionId: prevTop3SessionId,
          };
        }
      }

      if (solo.consistencyScore !== null && solo.cleanCount >= MIN_CONSISTENCY_CLEAN_LAPS) {
        let prevConsistency: number | null = null;
        let prevConsistencySessionId: string | null = null;
        for (const item of scopePrior) {
          const itemSolo = singleCondition(item.conditions);
          if (!itemSolo || itemSolo.conditionGroup !== solo.conditionGroup) continue;
          if (itemSolo.consistencyScore === null || itemSolo.cleanCount < MIN_CONSISTENCY_CLEAN_LAPS) continue;
          if (prevConsistency === null || itemSolo.consistencyScore > prevConsistency) {
            prevConsistency = itemSolo.consistencyScore;
            prevConsistencySessionId = item.sessionId;
          }
        }
        if (
          prevConsistency !== null &&
          Math.round(solo.consistencyScore * 10) > Math.round(prevConsistency * 10)
        ) {
          consistencyBest = {
            score: solo.consistencyScore,
            previousBest: prevConsistency,
            conditionGroup: solo.conditionGroup,
            previousSessionId: prevConsistencySessionId,
          };
        }
      }
    }

    // 5. Milestones & Highlights
    // 5a. First race finished on this layout (any class)
    if (finishedRace && knownLayout && current.lapsCount > 0) {
      const hadEarlierLayoutRace = prior.some(
        item => item.layoutKey === current.layoutKey && isFinishedRace(item.sessionType, item.finishStatus) && item.lapsCount > 0
      );
      if (!hadEarlierLayoutRace) {
        candidates.push({
          priority: 10,
          highlight: {
            kind: 'first_race_finished',
            layoutKey: current.layoutKey,
            layoutName: current.layoutName,
            carClass: current.carClass,
            lapsCount: current.lapsCount,
          },
        });
      }
    }

    // 5b. First drive in canonical car across all layouts
    const carKey = canonicalCarKey(current.carType);
    if (carKey && current.lapsCount > 0) {
      const hadEarlierCar = prior.some(item => item.lapsCount > 0 && canonicalCarKey(item.carType) === carKey);
      if (!hadEarlierCar) {
        candidates.push({
          priority: 12,
          highlight: {
            kind: 'first_drive',
            carType: resolveVehicle(current.carType)?.model ?? current.carType.trim(),
            layoutName: current.layoutName,
            lapsCount: current.lapsCount,
            cleanLapsCount: current.cleanLapsCount,
          },
        });
      }
    }

    // 5c. First pace band reached on layout + class (dry only)
    const curBandRank = !current.bestLapWet ? paceBandRank(current.paceCategory) : null;
    if (knownLayout && knownClass && curBandRank !== null && current.paceCategory && current.pacePercentage != null) {
      let bestPriorRank: number | null = null;
      let bestPriorCategory: PaceCategory | null = null;
      for (const item of scopePrior) {
        if (item.bestLapWet) continue;
        const rank = paceBandRank(item.paceCategory);
        if (rank === null) continue;
        if (bestPriorRank === null || rank < bestPriorRank) {
          bestPriorRank = rank;
          bestPriorCategory = item.paceCategory ?? null;
        }
      }
      if (bestPriorRank !== null && curBandRank < bestPriorRank) {
        candidates.push({
          priority: 20,
          highlight: {
            kind: 'first_pace_band',
            paceCategory: current.paceCategory,
            pacePercentage: current.pacePercentage,
            previousPaceCategory: bestPriorCategory,
          },
        });
      }
    }

    // 5d. Rival beaten (pre-existing target beaten in this session)
    if (current.rival && !current.bestLapWet && current.bestLapTime && current.bestLapTime > 0) {
      const beatenDirectly = current.rival.beatenSessionId === current.sessionId;
      const beatenTime = beatenDirectly ? (current.rival.beatenTime ?? current.bestLapTime) : current.bestLapTime;
      const gainSec = msImprove(beatenTime, current.rival.targetTime);
      const inEffectBefore = beatenDirectly || current.rival.setAt <= current.timestamp;
      if (inEffectBefore && gainSec !== null) {
        const alreadyBeatenEarlier = !beatenDirectly && scopePrior.some(item =>
          !item.bestLapWet && msImprove(item.bestLapTime, current.rival!.targetTime) !== null
        );
        if (!alreadyBeatenEarlier) {
          candidates.push({
            priority: 30,
            highlight: {
              kind: 'rival_beaten',
              rivalKind: current.rival.kind,
              rivalName: current.rival.driverName,
              rivalTargetTime: current.rival.targetTime,
              rivalBeatenTime: beatenTime,
              rivalGainSec: gainSec,
            },
          });
        }
      }
    }

    // 5e. Best 10-lap stint average (layout + class + matching condition)
    if (knownLayout && knownClass) {
      let bestStintHighlight: SessionWinHighlight | null = null;
      let bestStintGain = 0;
      for (const cond of current.conditions) {
        if (!cond.bestTenLapAvg || cond.bestTenLapAvg <= 0) continue;
        let prevStint: number | null = null;
        let prevStintSessionId: string | null = null;
        for (const item of scopePrior) {
          const priorCond = conditionBucket(item.conditions, cond.conditionGroup);
          if (!priorCond?.bestTenLapAvg || priorCond.bestTenLapAvg <= 0) continue;
          if (prevStint === null || priorCond.bestTenLapAvg < prevStint) {
            prevStint = priorCond.bestTenLapAvg;
            prevStintSessionId = item.sessionId;
          }
        }
        const gainPerLap = msImprove(cond.bestTenLapAvg, prevStint);
        if (gainPerLap !== null && prevStint !== null && gainPerLap > bestStintGain) {
          bestStintGain = gainPerLap;
          bestStintHighlight = {
            kind: 'best_stint',
            stintAverage: cond.bestTenLapAvg,
            stintPreviousBest: prevStint,
            stintGainPerLapSec: gainPerLap,
            previousSessionId: prevStintSessionId,
          };
        }
      }
      if (bestStintHighlight) {
        candidates.push({ priority: 40, highlight: bestStintHighlight });
      }
    }

    // 5f. Longest clean run (layout + class + matching condition)
    if (knownLayout && knownClass) {
      let bestRunHighlight: SessionWinHighlight | null = null;
      let bestRunDelta = 0;
      for (const cond of current.conditions) {
        if (cond.longestCleanRun < MIN_CLEAN_RUN_LAPS) continue;
        let prevRun = 0;
        let prevRunSessionId: string | null = null;
        for (const item of scopePrior) {
          const priorCond = conditionBucket(item.conditions, cond.conditionGroup);
          if (!priorCond || priorCond.longestCleanRun <= 0) continue;
          if (priorCond.longestCleanRun > prevRun) {
            prevRun = priorCond.longestCleanRun;
            prevRunSessionId = item.sessionId;
          }
        }
        if (prevRun > 0 && cond.longestCleanRun > prevRun) {
          const delta = cond.longestCleanRun - prevRun;
          if (delta > bestRunDelta) {
            bestRunDelta = delta;
            bestRunHighlight = {
              kind: 'longest_clean_run',
              cleanRunLaps: cond.longestCleanRun,
              previousCleanRunLaps: prevRun,
              previousSessionId: prevRunSessionId,
            };
          }
        }
      }
      if (bestRunHighlight) {
        candidates.push({ priority: 50, highlight: bestRunHighlight });
      }
    }

    // 5g. Sector PB (layout + class + matching condition; pick the biggest gain first)
    if (knownLayout && knownClass) {
      const sectorWins: Array<{ sector: 1 | 2 | 3; time: number; prev: number; gain: number; prevId: string | null }> = [];
      const primaryGroup: LapConditionGroup = current.bestLapWet ? 'wet' : 'dry';
      const cond = conditionBucket(current.conditions, primaryGroup);
      if (cond) {
        const specs: Array<{ sector: 1 | 2 | 3; key: 'bestS1' | 'bestS2' | 'bestS3' }> = [
          { sector: 1, key: 'bestS1' },
          { sector: 2, key: 'bestS2' },
          { sector: 3, key: 'bestS3' },
        ];
        for (const { sector, key } of specs) {
          const curVal = cond[key];
          if (!curVal || curVal <= 0) continue;
          let prevVal: number | null = null;
          let prevId: string | null = null;
          for (const item of scopePrior) {
            const priorCond = conditionBucket(item.conditions, primaryGroup);
            const val = priorCond?.[key] ?? null;
            if (!val || val <= 0) continue;
            if (prevVal === null || val < prevVal) {
              prevVal = val;
              prevId = item.sessionId;
            }
          }
          const gain = msImprove(curVal, prevVal);
          if (gain !== null && prevVal !== null) {
            sectorWins.push({ sector, time: curVal, prev: prevVal, gain, prevId });
          }
        }
      }
      sectorWins.sort((a, b) => b.gain - a.gain || a.sector - b.sector);
      // Sector bests come after every other highlight but top speed, and after a lap PB, which they
      // mostly repeat, after the best possible lap too.
      for (const [idx, sw] of sectorWins.entries()) {
        candidates.push({
          priority: (lapPb ? 90 : 80) + idx,
          highlight: {
            kind: 'sector_pb',
            sector: sw.sector,
            sectorTime: sw.time,
            previousSectorTime: sw.prev,
            sectorGainSec: sw.gain,
            previousSessionId: sw.prevId,
          },
        });
      }
    }
  }

  // Group 1, 2, and 3 additional highlights (fastest race lap, recovery, laps led, clean streak, theoretical/top speed, endurance, wet, career milestones)
  candidates.push(
    ...collectExtraHighlights({
      current,
      prior,
      scopePrior,
      finishedRace,
      isCleanRace: cleanRace !== null,
      hasLapPb: lapPb !== null,
      knownLayout,
      knownClass,
      historyReady,
    })
  );

  candidates.sort((a, b) => a.priority - b.priority);
  const highlights = candidates.slice(0, MAX_SESSION_WIN_HIGHLIGHTS).map(c => c.highlight);

  return {
    historyReady,
    result,
    qualifyingPosition,
    lapPb,
    truePacePb,
    consistencyBest,
    cleanRace,
    highlights,
  };
}
