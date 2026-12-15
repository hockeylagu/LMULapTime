import fs from 'fs';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';
import {
  DetailedSession,
  DriverData,
  LapData,
  SessionMetadata,
  SessionSettings,
  SessionWeather,
  TireWear,
} from '../../shared/types/index.js';
import { parseReplayMetadata, detectPlayerName } from '../replay/decode/replayParser.js';
import { parseTimeStringToSeconds } from '../../shared/domain/timing/timeFormat.js';
import { computeTheoreticalBest, fasterLapTime } from '../../shared/domain/timing/lapTimes.js';
import { parseDateStringToTimestamp, getSessionTypeWeight } from '../../shared/domain/sessions/sessionOrder.js';
import { normalizeCarClass, resolveVehicle } from '../../shared/domain/vehicleMapping.js';
import {
  RawLapXmlNode,
  RawDriverXmlNode,
  RawSessionXmlNode,
  RawRaceResultsXmlNode,
  ReplayFileEntry,
} from './sessionXmlTypes.js';
import { parseStreamEvents } from './sessionXmlStream.js';
import { applyLapTiming } from './sessionLapTiming.js';
import { isRacingLap } from '../../shared/domain/lapComparison.js';
import { annotateLapTraffic, isNonRaceSession } from '../../shared/domain/raceTraffic.js';
import { classifySessionLaps, hasColdTyreWarmup } from './sessionLapClassification.js';
import { findMatchingReplay, type ReplayMatchTarget } from './replayMatching.js';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: true,
  parseAttributeValue: true,
  trimValues: true,
});

const updateMinTime = fasterLapTime;

const parseNum = (val: unknown): number | undefined => {
  if (val === undefined || val === null || val === '') return undefined;
  const n = typeof val === 'number' ? val : typeof val === 'string' ? parseFloat(val) : NaN;
  return isNaN(n) ? undefined : n;
};

const parseBool = (val: unknown): boolean | undefined => {
  if (val === undefined || val === null || val === '') return undefined;
  return val === '1' || val === 1 || val === true || val === 'true';
};

const cleanCompound = (val?: unknown): string | undefined => {
  if (!val) return undefined;
  // Attribute values are parsed, so a compound written as a bare number arrives as one.
  const str = (typeof val === 'string' || typeof val === 'number' ? String(val) : '').split(',').pop()?.trim();
  return str || undefined;
};

/** The installed track version: the folder that holds the `<TrackData>` file (`...\Locations\PortimaoWEC_2023\1.27\layoutPortimao.mas`). */
const trackVersionOf = (trackData: unknown): string | undefined => {
  const folder = typeof trackData === 'string' ? trackData.split(/[\\/]/).at(-2) : undefined;
  return folder && /^\d+(\.\d+)*$/.test(folder) ? folder : undefined;
};

const parsePercentVal = (val: unknown): number | null => {
  if (val === undefined || val === null || val === '') return null;
  const parsed = typeof val === 'number' ? val : typeof val === 'string' ? parseFloat(val) : NaN;
  if (isNaN(parsed)) return null;
  // If LMU outputs fraction e.g. 0.957 -> convert to 95.7%
  const pct = parsed <= 1.0 && parsed >= 0 ? parsed * 100 : parsed;
  return parseFloat(pct.toFixed(1));
};

export class LmuParser {
  private replayLookup: ((target: ReplayMatchTarget) => ReplayFileEntry[]) | null = null;
  private replaysMap: ReplayFileEntry[] = [];
  // Bumped whenever a replay is added or its timing metadata changes, so callers can tell
  // when previously computed session -> replay matches deserve a second look.
  private replayIndexRevision = 0;
  public configuredPlayerName: string = '';

  constructor(replaysDir?: string, resultsDir?: string, private readonly options: {
    indexReplays?: boolean; readReplayMetadata?: boolean; detectPlayer?: boolean;
  } = {}) {
    if (options.detectPlayer !== false) this.detectPlayerName(resultsDir || replaysDir);
    if (options.indexReplays !== false && replaysDir && fs.existsSync(replaysDir)) {
      this.indexReplays(replaysDir);
    }
  }

  public getReplaysList(): ReplayFileEntry[] {
    return [...this.replaysMap];
  }

  /** Server ingestion queries SQLite candidates; standalone parsers may use their local file index. */
  public setReplayLookup(lookup: (target: ReplayMatchTarget) => ReplayFileEntry[]): void {
    this.replaysMap = [];
    this.replayLookup = lookup;
  }

  public detectPlayerName(baseDir?: string) {
    const detected = detectPlayerName(baseDir);
    if (detected) {
      this.configuredPlayerName = detected;
      console.log(`[LmuParser] Dynamically detected LMU player profile name: "${this.configuredPlayerName}"`);
    }
  }

  public getReplayIndexRevision(): number {
    return this.replayIndexRevision;
  }

  public addReplayEntry(entry: ReplayFileEntry) {
    const existingIndex = this.replaysMap.findIndex(r => r.name === entry.name);
    if (existingIndex >= 0) {
      const existing = this.replaysMap[existingIndex];
      if (
        existing.mtimeMs !== entry.mtimeMs ||
        existing.fileSizeBytes !== entry.fileSizeBytes ||
        existing.durationSec !== entry.durationSec ||
        existing.sceneDesc !== entry.sceneDesc
      ) {
        this.replayIndexRevision++;
      }
      this.replaysMap[existingIndex] = entry;
    } else {
      this.replaysMap.push(entry);
      this.replayIndexRevision++;
    }
  }

  public addReplayEntries(entries: ReplayFileEntry[]) {
    for (const e of entries) {
      this.addReplayEntry(e);
    }
  }

  public indexReplays(replaysDir: string) {
    try {
      if (!fs.existsSync(replaysDir)) return;
      const files = fs.readdirSync(replaysDir);
      for (const f of files.filter(file => file.toLowerCase().endsWith('.vcr'))) {
        const filePath = path.join(replaysDir, f);
        try {
          const stat = fs.statSync(filePath);
          const match = f.match(/^(.+?)\s+([PQR]\d+)\b/i);
          const trackName = match ? match[1].trim() : f.replace(/\.vcr$/i, '');
          const sessionCode = match ? match[2].toUpperCase() : '';

          this.addReplayEntry({
            name: f,
            path: filePath,
            fileSizeBytes: stat.size,
            trackName,
            sessionCode,
            mtimeMs: stat.mtime.getTime(),
          });
        } catch { /* Ignore unreadable file. */ }
      }
    } catch (err) {
      console.warn('Error indexing replays directory:', err);
    }
  }

  public parseSessionXml(filePath: string): DetailedSession | null {
    try {
      const xmlContent = fs.readFileSync(filePath, 'utf-8');
      const parsed = xmlParser.parse(xmlContent) as { rFactorXML?: { RaceResults?: RawRaceResultsXmlNode } };
      if (!parsed?.rFactorXML?.RaceResults) {
        return null;
      }

      const raceResults = parsed.rFactorXML.RaceResults;
      const trackVenue = raceResults.TrackVenue || raceResults.TrackCourse || 'Unknown Track';
      const trackCourse = raceResults.TrackCourse || trackVenue;
      const trackEvent = raceResults.TrackEvent || '';
      const trackLengthMeters = parseFloat(String(raceResults.TrackLength)) || null;
      const timeString = raceResults.TimeString || '';
      const filename = path.basename(filePath);

      // Determine session type (Qualify, Race, Practice)
      let sessionType: 'Practice' | 'Qualifying' | 'Race' | 'Unknown' = 'Unknown';
      let sessionName = 'Session';
      let sessionDataNode: RawSessionXmlNode | null = null;

      if (raceResults.Qualify) {
        sessionType = 'Qualifying';
        sessionName = 'Q1';
        sessionDataNode = raceResults.Qualify;
      } else if (raceResults.Race) {
        sessionType = 'Race';
        sessionName = 'R1';
        sessionDataNode = raceResults.Race;
      } else if (raceResults.Practice1 || raceResults.Practice) {
        sessionType = 'Practice';
        sessionName = 'P1';
        sessionDataNode = raceResults.Practice1 || raceResults.Practice || null;
      } else {
        const fnMatch = filename.match(/([PQR]\d+)\.xml$/i);
        if (fnMatch) {
          sessionName = fnMatch[1].toUpperCase();
          if (sessionName.startsWith('P')) sessionType = 'Practice';
          else if (sessionName.startsWith('Q')) sessionType = 'Qualifying';
          else if (sessionName.startsWith('R')) sessionType = 'Race';
        }
      }

      let baseTimestamp = raceResults.DateTime ? parseInt(String(raceResults.DateTime), 10) * 1000 : 0;
      if (!baseTimestamp && timeString) {
        baseTimestamp = parseDateStringToTimestamp(timeString);
      }
      if (!baseTimestamp) {
        try {
          const stats = fs.statSync(filePath);
          baseTimestamp = Math.floor(stats.mtimeMs);
        } catch {
          baseTimestamp = Date.now();
        }
      }
      // Add session type weight (Practice < Quali < Race) so same-date sessions order chronologically
      const timestamp = baseTimestamp + getSessionTypeWeight(sessionType, sessionName);

      // Parse Drivers
      const rawDrivers = sessionDataNode?.Driver || raceResults.Driver || [];
      const driversList = Array.isArray(rawDrivers) ? rawDrivers : [rawDrivers];
      const drivers: DriverData[] = driversList.map((d: RawDriverXmlNode) => this.parseDriver(d)).filter(Boolean);

      // Compute Gap to Leader across drivers per lap
      const leaderLapEtMap = new Map<number, number>();
      drivers.forEach(d => {
        d.laps.forEach(l => {
          if (l.elapsedSeconds !== null && l.elapsedSeconds !== undefined && l.elapsedSeconds > 0) {
            const currentMin = leaderLapEtMap.get(l.lapNumber);
            if (currentMin === undefined || l.elapsedSeconds < currentMin) {
              leaderLapEtMap.set(l.lapNumber, l.elapsedSeconds);
            }
          }
        });
      });

      drivers.forEach(d => {
        d.laps.forEach(l => {
          if (l.elapsedSeconds !== null && l.elapsedSeconds !== undefined && l.elapsedSeconds > 0) {
            const leaderEt = leaderLapEtMap.get(l.lapNumber);
            if (leaderEt !== undefined) {
              const gap = parseFloat((l.elapsedSeconds - leaderEt).toFixed(3));
              l.gapToLeader = gap;
            }
          }
        });
      });

      // Parse Incidents, Track Limits, Penalties, and Damage from Stream container
      const streamNode = sessionDataNode?.Stream ?? raceResults.Stream;
      if (streamNode) {
        parseStreamEvents(streamNode, drivers);
      }

      // Traffic is a race's: qualifying is private in LMU (each driver runs alone) and practice is
      // no fight, so neither has any (positions still do).
      if (!isNonRaceSession(sessionType)) annotateLapTraffic(drivers);

      // Multiplayer XML marks remote humans too. The unique configured identity selects the
      // local driver; a single source flag can identify a player when no exact name is available.
      const flaggedPlayers = drivers.filter(driver => driver.isPlayer);
      const configuredName = this.configuredPlayerName.trim().toLowerCase();
      const configuredMatches = configuredName
        ? drivers.filter(driver => driver.name.trim().toLowerCase() === configuredName)
        : [];
      const mainPlayerDriver = configuredMatches.length === 1
        ? configuredMatches[0]
        : configuredMatches.length === 0 && flaggedPlayers.length === 1 ? flaggedPlayers[0] : undefined;
      drivers.forEach(driver => { driver.isPlayer = driver === mainPlayerDriver; });

      const playerDriver = mainPlayerDriver;

      // Find overall best lap of session
      let bestSessionLap: SessionMetadata['bestSessionLap'] = undefined;
      let minLapSec = Infinity;
      drivers.forEach(d => {
        if (d.bestLapTime && d.bestLapTime < minLapSec) {
          minLapSec = d.bestLapTime;
          bestSessionLap = {
            driverName: d.name,
            carType: d.carType,
            lapTime: d.bestLapTime,
          };
        }
      });

      // Check for explicit weather data in XML (if present)
      const rawWeather = sessionDataNode?.Weather ?? raceResults.Weather;
      const weather = this.parseWeather(timeString, rawWeather ? String(rawWeather) : undefined);

      // Match replay file
      let xmlFileMtime = timestamp;
      if (fs.existsSync(filePath)) {
        try { xmlFileMtime = fs.statSync(filePath).mtime.getTime(); } catch { /* ignore */ }
      }
      const matchingReplay = this.findMatchingReplay(trackVenue, trackCourse, sessionName, timestamp, xmlFileMtime);

      // Parse Session Settings & Server Rules
      const rawSetting = sessionDataNode?.Setting ?? raceResults.Setting;
      const rawServerName = sessionDataNode?.ServerName ?? raceResults.ServerName;
      const rawDamage = sessionDataNode?.DamageMult ?? raceResults.DamageMult;
      const rawFuel = sessionDataNode?.FuelMult ?? raceResults.FuelMult;
      const rawTire = sessionDataNode?.TireMult ?? raceResults.TireMult;
      const rawWarmers = sessionDataNode?.TireWarmers ?? raceResults.TireWarmers;
      const rawSetups = sessionDataNode?.FixedSetups ?? raceResults.FixedSetups;
      const rawFreeSettings = sessionDataNode?.FreeSettings ?? raceResults.FreeSettings;
      const rawUpgrades = sessionDataNode?.FixedUpgrades ?? raceResults.FixedUpgrades;
      const rawParcFerme = sessionDataNode?.ParcFerme ?? raceResults.ParcFerme;
      const rawMechFail = sessionDataNode?.MechFailRate ?? raceResults.MechFailRate;
      const rawDuration = sessionDataNode?.Minutes ?? raceResults.Minutes ?? sessionDataNode?.RaceTime ?? raceResults.RaceTime;
      const rawRaceLaps = sessionDataNode?.RaceLaps ?? raceResults.RaceLaps;
      const rawRaceTime = sessionDataNode?.RaceTime ?? raceResults.RaceTime;
      const rawVehiclesAllowed = sessionDataNode?.VehiclesAllowed ?? raceResults.VehiclesAllowed;

      const parsedFreeSettings = parseNum(rawFreeSettings);
      const isMultiplayer = rawSetting !== undefined && String(rawSetting).trim().toLowerCase() === 'multiplayer';

      // Fixed Setups determination:
      // In rFactor 2 / LMU engine lineage, <FixedSetups> is written as 0 in Results XML even when fixed
      // because setup restrictions are governed by the bitmask <FreeSettings>.
      // FreeSettings = 2147483647 (0x7FFFFFFF, INT_MAX) or -1 indicates completely Open Setup.
      // FreeSettings = 63 (Daily Race Beginner), 0 (Strict fixed), etc. indicates Fixed Setup.
      let isFixedSetups: boolean | undefined = undefined;
      if (rawSetups !== undefined && rawSetups !== null && rawSetups !== '') {
        isFixedSetups = parseBool(rawSetups);
      }
      if (parsedFreeSettings !== undefined) {
        if (parsedFreeSettings === 2147483647 || parsedFreeSettings === -1) {
          isFixedSetups = false;
        } else if (isMultiplayer) {
          isFixedSetups = true;
        } else if (rawSetups !== undefined && rawSetups !== null && rawSetups !== '') {
          isFixedSetups = parseBool(rawSetups);
        }
      }

      // Tire Warmers / Blankets determination:
      // In LMU Results XML, <TireWarmers> defaults to 1 from the player profile even when banned by server rules.
      // 1) Multiplayer Open Setup (Intermediate/Advanced Daily Races & Special Events):
      //    Follows official WEC regulations where tire blankets/warmers are strictly prohibited (cold tires).
      // 2) Multiplayer Fixed Setup (Beginner Daily Races):
      //    Tire blankets are provided so tires start pre-warmed.
      // 3) Single Player / Race Weekend:
      //    Governed by player setting <TireWarmers> (defaults to warm).
      // 4) If <TireWarmers> is explicitly 0 or false, tire warmers are always false.
      let isTireWarmers: boolean | undefined = undefined;
      if (rawWarmers !== undefined && rawWarmers !== null && rawWarmers !== '') {
        isTireWarmers = parseBool(rawWarmers);
      }
      if (isMultiplayer) {
        if (isTireWarmers === false) {
          isTireWarmers = false;
        } else if (isFixedSetups === false) {
          isTireWarmers = false;
        } else if (isFixedSetups === true) {
          isTireWarmers = true;
        }
      }

      const hasAnySetting = [
        rawSetting, rawServerName, rawDamage, rawFuel, rawTire, rawWarmers,
        rawSetups, rawFreeSettings, rawUpgrades, rawParcFerme, rawMechFail, rawDuration, rawRaceLaps, rawRaceTime, rawVehiclesAllowed
      ].some(v => v !== undefined && v !== null && v !== '');

      const settings: SessionSettings | undefined = hasAnySetting ? {
        modeSetting: rawSetting ? String(rawSetting) : undefined,
        serverName: rawServerName ? String(rawServerName) : undefined,
        damageMultiplier: parseNum(rawDamage),
        fuelMultiplier: parseNum(rawFuel),
        tireMultiplier: parseNum(rawTire),
        tireWarmers: isTireWarmers,
        fixedSetups: isFixedSetups,
        freeSettings: parsedFreeSettings,
        fixedUpgrades: parseBool(rawUpgrades),
        parcFerme: parseNum(rawParcFerme),
        mechFailRate: parseNum(rawMechFail),
        durationMinutes: parseNum(rawDuration),
        raceLaps: parseNum(rawRaceLaps),
        raceTimeMinutes: parseNum(rawRaceTime),
        vehiclesAllowed: rawVehiclesAllowed ? String(rawVehiclesAllowed) : undefined,
      } : undefined;

      // With contacts, traffic and session settings (e.g. tire warmers) attached, tag wet laps and
      // mark non-representative laps. Rain comes later, with the linked replay's conditions
      // (server/core/dbSessionConditions.ts).
      classifySessionLaps(drivers, undefined, { coldTyreWarmup: hasColdTyreWarmup(sessionType, settings?.tireWarmers) });

      const id = filename.replace(/\.xml$/i, '');

      return {
        id,
        filename,
        filePath,
        trackVenue,
        trackCourse,
        trackEvent,
        trackLengthMeters,
        timeString,
        timestamp,
        sessionType,
        sessionName,
        weather,
        settings,
        gameVersion: raceResults.GameVersion || '',
        trackVersion: trackVersionOf(raceResults.TrackData),
        driversCount: drivers.length,
        drivers,
        playerDriver,
        bestSessionLap,
        matchingReplayFile: matchingReplay ? (() => {
          let hasRain = matchingReplay.hasRain;
          let maxRainIntensity = matchingReplay.maxRainIntensity;
          let weatherCondition = matchingReplay.weatherCondition;
          let ambientTemp = matchingReplay.ambientTemp;
          let trackTemp = matchingReplay.trackTemp;
          if (this.options.readReplayMetadata !== false && !matchingReplay.eventTitle && !matchingReplay.durationSec) {
            try {
              if (fs.existsSync(matchingReplay.path)) {
                const rMeta = parseReplayMetadata(matchingReplay.path);
                if (rMeta?.eventInfo) {
                  matchingReplay.eventTitle = rMeta.eventInfo.eventTitle;
                  matchingReplay.splitNo = rMeta.eventInfo.splitNo;
                  matchingReplay.eventType = rMeta.eventInfo.eventType;
                }
                matchingReplay.durationSec = rMeta.durationSec;
                hasRain = rMeta.hasRain;
                maxRainIntensity = rMeta.maxRainIntensity;
                weatherCondition = rMeta.weatherCondition;
                ambientTemp = rMeta.ambientTemp;
                trackTemp = rMeta.trackTemp;
              }
            } catch {
              // ignore
            }
          }
          return {
            name: matchingReplay.name,
            path: matchingReplay.path,
            fileSizeBytes: matchingReplay.fileSizeBytes,
            eventTitle: matchingReplay.eventTitle,
            splitNo: matchingReplay.splitNo,
            eventType: matchingReplay.eventType,
            durationSec: matchingReplay.durationSec,
            hasRain,
            maxRainIntensity,
            weatherCondition,
            ambientTemp,
            trackTemp,
          };
        })() : undefined,
      };
    } catch (err) {
      console.error(`Failed to parse XML file ${filePath}:`, err);
      return null;
    }
  }

  public parseWeather(timeString?: string, rawWeather?: string): SessionWeather | undefined {
    if (!rawWeather) {
      return undefined;
    }

    const condition = rawWeather;
    let hourNum = 14;
    if (timeString) {
      const match = timeString.match(/\s(\d{1,2}):/);
      if (match) hourNum = parseInt(match[1], 10);
    }

    let timeOfDay: 'Morning' | 'Daytime' | 'Evening' | 'Night' = 'Daytime';
    if (hourNum >= 5 && hourNum < 9) timeOfDay = 'Morning';
    else if (hourNum >= 9 && hourNum < 18) timeOfDay = 'Daytime';
    else if (hourNum >= 18 && hourNum < 21) timeOfDay = 'Evening';
    else timeOfDay = 'Night';

    const isWet = /wet|rain|inter/i.test(condition);
    const conditionIcon = isWet ? '🌧️' : timeOfDay === 'Night' ? '🌙' : timeOfDay === 'Evening' ? '🌇' : timeOfDay === 'Morning' ? '🌅' : '☀️';
    const weatherString = `${conditionIcon} ${condition} • ${timeOfDay}`;

    return {
      condition,
      timeOfDay,
      weatherString,
    };
  }

  private parseDriver(d: RawDriverXmlNode): DriverData {
    const name = String(d.Name || 'Unknown Driver');
    // One public name per car (seasons and liveries apart); the log's own class stays the class.
    const car = resolveVehicle(String(d.VehFile ?? '')) ?? resolveVehicle(String(d.VehName ?? '')) ?? resolveVehicle(String(d.CarType ?? ''));
    const carType = car?.model ?? String(d.CarType || d.VehName || 'Unknown Car');
    const carClass = normalizeCarClass(String(d.CarClass || car?.carClass || 'General'));
    const carNumber = String(d.CarNumber || '');
    const teamName = String(d.TeamName || '');
    const isPlayer = String(d.isPlayer) === '1' || d.isPlayer === true;
    const position = parseInt(String(d.Position || ''), 10) || 0;
    const classPosition = parseInt(String(d.ClassPosition || ''), 10) || 0;

    const rawLaps = d.Lap || [];
    const lapsList = Array.isArray(rawLaps) ? rawLaps : [rawLaps];
    const laps: LapData[] = lapsList.map((l: RawLapXmlNode, idx: number) => this.parseLap(l, idx + 1));
    // A timeless lap 1 flagged as a pit is a pit lane start, unless the declared stops count it: then a real stop on
    // lap 1 (Le Mans 2026-11-05: wall hit, repair stop, Pitstops 1 and no later pit lap; 27 of 112 such drivers).
    const declaredStops = parseInt(String(d.Pitstops ?? d.PitStops ?? d.NumPitstops ?? ''), 10);
    const firstFlag = lapsList[0] ? String(lapsList[0]['@_pit']) === '1' || lapsList[0]['@_pit'] === 1 : false;
    if (laps[0]?.lapNumber === 1 && !laps[0].isPitStop && firstFlag && declaredStops > laps.filter(l => l.isPitStop).length) laps[0].isPitStop = true;

    // Best Laps & Sectors - Strictly calculated from valid completed laps (before any inference)
    const validLaps = laps.filter(l => l.isValid && l.lapTime !== null && l.lapTime > 0);
    const bestLap = validLaps.length > 0
      ? validLaps.reduce((best, cur) => ((cur.lapTime as number) < (best.lapTime as number) ? cur : best))
      : null;
    const bestLapTime: number | null = bestLap ? (bestLap.lapTime) : null;
    const bestLapNumber: number | null = bestLap ? bestLap.lapNumber : null;

    let bestS1: number | null = null;
    let bestS2: number | null = null;
    let bestS3: number | null = null;

    validLaps.forEach(lap => {
      bestS1 = updateMinTime(bestS1, lap.s1);
      bestS2 = updateMinTime(bestS2, lap.s2);
      bestS3 = updateMinTime(bestS3, lap.s3);
    });

    const theoreticalBest = computeTheoreticalBest(bestS1, bestS2, bestS3);
    const top3LapsCount = laps.filter(l => l.isValid && l.position > 0 && l.position <= 3).length;

    applyLapTiming(laps, bestLapTime);

    // Compute Fuel & VE Averages across valid flying laps (exclude pit laps, out laps, and negative/anomalous fuel values)
    const validFuelLaps = laps.filter(l => isRacingLap(l) && l.fuelUsed !== null && l.fuelUsed !== undefined && l.fuelUsed > 0 && l.fuelUsed < 25);
    const avgFuelPerLap = validFuelLaps.length > 0
      ? parseFloat((validFuelLaps.reduce((acc, l) => acc + (l.fuelUsed || 0), 0) / validFuelLaps.length).toFixed(2))
      : null;
    const estFuelStintLaps = avgFuelPerLap && avgFuelPerLap > 0
      ? Math.floor(100 / avgFuelPerLap)
      : null;

    // Virtual Energy (VE / NRG) applies to both Hypercar and LMGT3 under FIA WEC BoP stint rules
    const validVeLaps = laps.filter(l => isRacingLap(l) && l.virtualEnergyUsed !== null && l.virtualEnergyUsed !== undefined && l.virtualEnergyUsed > 0 && l.virtualEnergyUsed < 25);
    const avgVePerLap = validVeLaps.length > 0
      ? parseFloat((validVeLaps.reduce((acc, l) => acc + (l.virtualEnergyUsed || 0), 0) / validVeLaps.length).toFixed(2))
      : null;
    const estVeStintLaps = avgVePerLap && avgVePerLap > 0
      ? Math.floor(100 / avgVePerLap)
      : null;

    // Starting Grid, Finish Position & Position Deltas
    const parsedGrid = parseInt(String(d.GridPos ?? d.GridPosition ?? d.QualPosition ?? d.Grid ?? ''), 10);
    const gridPosition: number | null = !isNaN(parsedGrid) && parsedGrid > 0
      ? parsedGrid
      : (laps.length > 0 && laps[0].position > 0 ? laps[0].position : null);

    const parsedClassGrid = parseInt(String(d.ClassGridPos ?? d.ClassGridPosition ?? d.ClassGrid ?? ''), 10);
    const classGridPosition: number | null = !isNaN(parsedClassGrid) && parsedClassGrid > 0
      ? parsedClassGrid
      : null;

    const positionGain: number | null = gridPosition !== null && position > 0
      ? gridPosition - position
      : null;

    const classPositionGain: number | null = classGridPosition !== null && classPosition > 0
      ? classGridPosition - classPosition
      : null;

    // Finish Status, DNF Reason, and Pit Stops
    const rawFinishStatus = d.FinishStatus ? String(d.FinishStatus).trim() : '';
    const dnfReason = d.Reason ? String(d.Reason).trim() : undefined;
    const finishStatus = rawFinishStatus || (dnfReason ? `DNF (${dnfReason})` : (position > 0 ? 'Finished' : undefined));
    // The game's own race time to the flag; absent for drivers who retired and in practice and qualifying.
    const rawFinishTime = parseFloat(String(d.FinishTime ?? ''));
    const finishTime = Number.isFinite(rawFinishTime) && rawFinishTime > 0 ? rawFinishTime : null;

    const declaredPitStopsCount = !isNaN(declaredStops) && declaredStops >= 0
      ? declaredStops
      : laps.filter(l => l.isPitStop).length;

    // Laps Led (Laps in P1) and Peak/Lowest positions reached
    const lapsLedCount = laps.filter(l => l.position === 1).length;
    const validPositions = [
      ...(gridPosition ? [gridPosition] : []),
      ...(position > 0 ? [position] : []),
      ...laps.map(l => l.position).filter(p => p > 0)
    ];
    const highestPosition = validPositions.length > 0 ? Math.min(...validPositions) : null;
    const lowestPosition = validPositions.length > 0 ? Math.max(...validPositions) : null;

    return {
      name,
      carType,
      carClass,
      carNumber,
      teamName,
      isPlayer,
      position,
      classPosition,
      gridPosition,
      classGridPosition,
      positionGain,
      classPositionGain,
      finishStatus,
      finishTime,
      dnfReason,
      declaredPitStopsCount,
      lapsLedCount,
      highestPosition,
      lowestPosition,
      bestLapTime,
      bestLapNumber,
      bestS1,
      bestS2,
      bestS3,
      theoreticalBest,
      bestLapPaceCategory: undefined,
      bestLapPacePercentage: undefined,
      // Set by classifySessionLaps once the laps are inferred, marked and tagged.
      avgLapTime: null,
      avgFuelPerLap,
      estFuelStintLaps,
      avgVePerLap,
      estVeStintLaps,
      top3LapsCount,
      declaredLapsCount: laps.length,
      incidents: [],
      trackLimits: [],
      penalties: [],
      laps,
    };
  }

  private parseLap(l: RawLapXmlNode, fallbackNum: number): LapData {
    const lapNumber = typeof l['@_num'] === 'number' ? l['@_num'] : parseInt(l['@_num'] || '', 10) || fallbackNum;
    const position = typeof l['@_p'] === 'number' ? l['@_p'] : parseInt(l['@_p'] || '', 10) || 0;

    const bodyVal = typeof l === 'object' && l && '#text' in l && l['#text'] ? String(l['#text']) : (typeof l === 'string' || typeof l === 'number' ? String(l) : '');
    const lapTime = parseTimeStringToSeconds(bodyVal);

    const s1 = l['@_s1'] !== undefined ? parseTimeStringToSeconds(String(l['@_s1'])) : null;
    const s2 = l['@_s2'] !== undefined ? parseTimeStringToSeconds(String(l['@_s2'])) : null;
    const s3 = l['@_s3'] !== undefined ? parseTimeStringToSeconds(String(l['@_s3'])) : null;
    const topSpeed = l['@_topspeed'] !== undefined ? (typeof l['@_topspeed'] === 'number' ? l['@_topspeed'] : parseFloat(l['@_topspeed'])) || null : null;
    const fCompound = l['@_fcompound'] ? String(l['@_fcompound']).split(',').pop()?.trim() || String(l['@_fcompound']) : '';
    const rCompound = l['@_rcompound'] ? String(l['@_rcompound']).split(',').pop()?.trim() || String(l['@_rcompound']) : '';
    const isPitStop = (String(l['@_pit']) === '1' || l['@_pit'] === 1 || (String(l['@_et']) === '--.---' && lapNumber > 1)) && !(lapNumber === 1 && (lapTime === null || lapTime <= 0));

    const rawEt = l['@_et'] !== undefined ? String(l['@_et']) : undefined;
    const elapsedSeconds = rawEt !== undefined && rawEt !== null && rawEt !== '--.---' && rawEt !== '' && !isNaN(parseFloat(rawEt))
      ? parseFloat(parseFloat(rawEt).toFixed(3))
      : null;

    const flCompound = cleanCompound(l['@_FL'] || l['@_fl']);
    const frCompound = cleanCompound(l['@_FR'] || l['@_fr']);
    const rlCompound = cleanCompound(l['@_RL'] || l['@_rl']);
    const rrCompound = cleanCompound(l['@_RR'] || l['@_rr']);

    const fl = parsePercentVal(l['@_twfl']);
    const fr = parsePercentVal(l['@_twfr']);
    const rl = parsePercentVal(l['@_twrl']);
    const rr = parsePercentVal(l['@_twrr']);

    let tireWear: TireWear | undefined = undefined;
    if (fl !== null || fr !== null || rl !== null || rr !== null) {
      const validWearVals = [fl, fr, rl, rr].filter((v): v is number => v !== null);
      const avg = parseFloat((validWearVals.reduce((a, b) => a + b, 0) / validWearVals.length).toFixed(1));
      tireWear = {
        fl: fl ?? avg,
        fr: fr ?? avg,
        rl: rl ?? avg,
        rr: rr ?? avg,
        avg,
      };
    }

    const fuel = parsePercentVal(l['@_fuel']);
    const rawFuelUsedVal = l['@_fuelUsed'] !== undefined ? l['@_fuelUsed'] : l['@_fuelused'];
    const rawFuelUsed = rawFuelUsedVal !== undefined ? parseFloat(String(rawFuelUsedVal)) : null;
    const fuelUsed = rawFuelUsed !== null && !isNaN(rawFuelUsed) ? parsePercentVal(rawFuelUsed) : null;

    const virtualEnergy = parsePercentVal(l['@_ve'] ?? l['@_VE']);
    const rawVeUsed = l['@_veUsed'] ?? l['@_veused'] ?? l['@_VEUsed'];
    const virtualEnergyUsed = rawVeUsed !== undefined ? parsePercentVal(rawVeUsed) : null;

    const isValid = lapTime !== null && lapTime > 0;

    return {
      lapNumber,
      position,
      lapTime,
      s1,
      s2,
      s3,
      topSpeed,
      fCompound,
      rCompound,
      flCompound,
      frCompound,
      rlCompound,
      rrCompound,
      tireWear,
      fuel,
      fuelUsed,
      virtualEnergy,
      virtualEnergyUsed,
      elapsedSeconds,
      isPitStop,
      isValid,
    };
  }

  public findMatchingReplay(
    trackVenue: string,
    trackCourse: string,
    sessionCode: string,
    sessionTimestampMs: number,
    xmlFileMtimeMs: number
  ): ReplayFileEntry | undefined {
    const target = { trackVenue, trackCourse, sessionCode, sessionTimestampMs, xmlFileMtimeMs };
    return findMatchingReplay(this.replayLookup ? this.replayLookup(target) : this.replaysMap, target);
  }
}
