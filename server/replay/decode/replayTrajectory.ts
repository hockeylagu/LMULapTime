import type { ExtractReplayTrajectoryOptions } from './replayTrajectoryTypes.js';
import fs from 'fs';
import path from 'path';
import { ReplayDriverSamples } from './replayDriverSamples.js';
import { decodeReplayPose, type ReplayPoseState } from './replayPose.js';
import { pitCodeAction } from './replayPitCodes.js';
import { finalizeReplayDriver, type ReplayLapColumnsHandler } from './replayTrajectoryFinalizer.js';
import {
  ReplayTrajectoryData,
  ReplayPenaltyEvent,
  ReplayContactEvent,
  ReplayPitEvent,
  ReplayStandingsSnapshot,
  ReplayWeatherEvent,
} from '../../../shared/types/index.js';
import { detectPlayerName, parseReplayMetadata, resolveReplayPrimarySlot } from './replayParser.js';
import {
  RawTrajectoryPoint,
  VcrTimingEvent,
} from './replayLapBuilder.js';
import {
  ReplayProgressTracker,
} from '../replayProgress.js';

// Opcodes of the events the app reads (docs/VCR_FORMAT.md §3.3).
const OP_VIRTUAL_ENERGY = 51;
const OP_PENALTY_GIVEN = 133;
const OP_PENALTY_SERVED = 135;
const OP_WEATHER = 138;
const OP_CAR_VISUAL_STATE = 143;
const OP_TYRE_COMPOUNDS = 144;
const OP_CONTACT = 145;
const OP_TIMING = 198;
const OP_STANDINGS = 240;
const OP_CAR_STATUS = 241;
const OP_PIT_STATE = 322;
/** Car status reason 3: entered the pit lane (§4.19), kept as pit event code 49. */
const CAR_STATUS_ENTERED_PIT = 3;
const CAR_STATUS_PIT_CODE = 49;

const isPose = (opcode: number, size: number) => size === 65 && opcode >= 7 && opcode <= 17;

const celsius = (n: number) => Math.round(n * 1500 / 1023 - 273.15);

/** Opcode 143 (§4.11): per-wheel load (N) and tyre sliding speed (m/s), and the four brake temperatures (°C). */
function carVisualState(payload: Buffer, offset: number): Pick<RawTrajectoryPoint, 'brakeTemps' | 'wheelLoads' | 'tireSlideSpeeds'> {
  const wheelLoads: [number, number, number, number] = [0, 0, 0, 0];
  const tireSlideSpeeds: [number, number, number, number] = [0, 0, 0, 0];
  for (let wheel = 0; wheel < 4; wheel++) {
    const state = payload.readUInt32LE(offset + wheel * 4);
    wheelLoads[wheel] = ((state >>> 16) & 15) * 1000;
    const slide = (state >>> 20) & 63;
    tireSlideSpeeds[wheel] = Number((slide * slide * 0.0252).toFixed(4));
  }
  const low = payload.readUInt32LE(offset + 16), high = payload.readUInt32LE(offset + 20);
  const brakeTemps: [number, number, number, number] = [
    celsius((high >>> 22) & 0x3ff),
    celsius((high >>> 12) & 0x3ff),
    celsius((high >>> 2) & 0x3ff),
    celsius((low >>> 24) | ((high & 3) << 8)),
  ];
  return { brakeTemps, wheelLoads, tireSlideSpeeds };
}

// Opcode 145 contact, byte +32: values below 105 are the other car's slot, these are objects.
const CONTACT_OBJECT_NAMES: Record<number, string> = {
  105: 'Cone',
  106: 'Post',
  107: 'Sign',
  108: 'Wheel',
  109: 'Wing',
  112: 'Immovable',
};

// Opcodes 133 / 135 penalty issued / served, byte +0.
const PENALTY_TYPE_NAMES: Record<number, string> = {
  0: 'Stop/Go',
  1: 'Drive Thru',
  3: 'Time',
};

/**
 * Extracts downsampled 2D/3D car trajectory and live inputs from replay frames.
 */
export function extractReplayTrajectory(
  filePath: string,
  options: ExtractReplayTrajectoryOptions = {}
): ReplayTrajectoryData {
  const extraction = extractReplayDriverTrajectories(filePath, options);
  try {
    const first = extraction.next();
    if (first.done) throw new Error('Replay decoder produced no driver result');
    return first.value;
  } finally {
    extraction.return();
  }
}

export interface ExtractReplayDriversOptions extends ExtractReplayTrajectoryOptions {
  driverSlots?: readonly number[];
  includePrimary?: boolean;
  onDriverError?: (driverSlot: number | undefined, error: unknown) => void;
  onLapResult?: ReplayLapColumnsHandler;
}

/** Traverses the source stream once, then finalizes one driver at a time from bounded disk staging. */
export function* extractReplayDriverTrajectories(
  filePath: string,
  options: ExtractReplayDriversOptions = {}
): Generator<ReplayTrajectoryData, void, void> {
  const filename = path.basename(filePath);
  const stat = fs.statSync(filePath);
  const totalFileSize = stat.size;

  const fd = fs.openSync(filePath, 'r');
  let samples: ReplayDriverSamples | undefined;

  try {
    const head = Buffer.alloc(64);
    fs.readSync(fd, head, 0, 64, 0);

    const irsr = head.subarray(45, 49).toString('ascii');
    if (irsr !== 'IRSR') {
      throw new Error(`Invalid LMU replay file: missing IRSR magic tag in ${filePath}`);
    }

    const metaOffset = head.readUInt32LE(53);
    const frameStreamEnd = Math.min(metaOffset, stat.size);
    const frameStreamBytes = Math.max(0, frameStreamEnd - 57);

    // Stage 1: Container & Header Verification
    const tracker = new ReplayProgressTracker(frameStreamBytes || totalFileSize, options.onProgress, options);
    tracker.report('header', 5, { bytesProcessed: 64 });

    if (!options.silent) {
      const sizeMb = (totalFileSize / (1024 * 1024)).toFixed(1);
      const streamMb = (frameStreamBytes / (1024 * 1024)).toFixed(1);
      console.log(
        `[VCR Parser] [1/6] Container: ${filename} (size: ${sizeMb} MB, format: 0x80000008, stream: ${streamMb} MB, metaOffset: 0x${metaOffset.toString(16)})`
      );
    }

    if (frameStreamBytes <= 0 && !options.driverSlots) {
      yield {
        replayName: filename,
        pointsCount: 0,
        currentLap: 1,
        laps: [],
        sectors: { s1Frame: 0, s2Frame: 0 },
        bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, spanX: 0, spanZ: 0 },
        points: [],
      };
      return;
    }

    // Stage 2: Metadata Block & Driver Roster
    const effectivePlayerName = options.playerName || detectPlayerName(filePath);
    const meta = parseReplayMetadata(filePath, { playerName: effectivePlayerName });

    // Target slot determination
    let targetSlot = options.driverSlot;
    if (targetSlot === undefined && options.driverName) {
      const target = options.driverName.trim().toLowerCase();
      const matches = meta.drivers.filter(d => d.name.trim().toLowerCase() === target);
      if (matches.length === 1 && typeof matches[0].slot === 'number') targetSlot = matches[0].slot;
    }

    // Resolve a default from unique player identity; explicit requests retain their own slot/name.
    if (targetSlot === undefined && options.driverSlot === undefined && !options.driverName) {
      targetSlot = resolveReplayPrimarySlot(meta, effectivePlayerName);
    }
    if (options.driverName && targetSlot === undefined) throw new Error(`Replay driver "${options.driverName}" is unavailable`);
    if (targetSlot === undefined && (!options.driverSlots || options.includePrimary)) {
      throw new Error('Replay primary driver is unavailable; select an explicit driver');
    }
    if (!options.driverSlots && options.driverSlot !== undefined && !meta.drivers.some(driver => driver.slot === options.driverSlot)) {
      throw new Error(`Replay driver slot ${options.driverSlot} is unavailable`);
    }

    const targets = options.driverSlots
      ? [...new Set([...(options.includePrimary ? [targetSlot] : []), ...options.driverSlots])]
      : [targetSlot];
    const requestedSlots = options.driverSlots ? new Set(options.driverSlots) : undefined;
    if (requestedSlots && options.includePrimary && targetSlot !== undefined) requestedSlots.add(targetSlot);
    if (requestedSlots) samples = new ReplayDriverSamples();

    const matchedDriver = meta.drivers.find(d => d.slot === targetSlot);
    tracker.report('metadata', 10, { driverSlot: targetSlot });
    const driverName = matchedDriver?.name || (targetSlot !== undefined ? `Driver ${targetSlot}` : undefined);
    const carDesc = matchedDriver?.carType || matchedDriver?.vehicleId || 'Unknown Car';

    if (!options.silent) {
      const displayTrack = meta.displayTrack || meta.trackName || 'Unknown Track';
      const scene = meta.sceneDesc || 'N/A';
      const session = meta.sessionType || 'Session';
      const duration = meta.durationSec > 0 ? `${meta.durationSec.toFixed(1)}s` : 'N/A';
      const slices = meta.timeSliceCount > 0 ? meta.timeSliceCount.toLocaleString() : 'N/A';
      console.log(
        `[VCR Parser] [2/6] Metadata: Track "${displayTrack}" (${scene}), Session: ${session}, Duration: ${duration}, Slices: ${slices}, Drivers: ${meta.drivers.length} | Target: "${driverName || 'Player'}" (slot ${targetSlot ?? 'auto'}, ${carDesc})`
      );
    }

    // Stage 3: Frame Stream Preparation
    tracker.report('stream_init', 15);
    if (!options.silent) {
      const streamMb = (frameStreamBytes / (1024 * 1024)).toFixed(1);
      console.log(
        `[VCR Parser] [3/6] Stream Init: Target slot ${targetSlot ?? 'auto'} ("${driverName || 'Player'}"), scanning ${streamMb} MB frame stream...`
      );
    }

    const driverPoints = new Map<number, RawTrajectoryPoint[]>();
    const rawPts: RawTrajectoryPoint[] = [];
    const vcrTimingEvents: VcrTimingEvent[] = [];
    const replayPenalties: ReplayPenaltyEvent[] = [];
    const replayContacts: ReplayContactEvent[] = [];
    const replayPitEvents: ReplayPitEvent[] = [];
    const standingsHistory: ReplayStandingsSnapshot[] = [];
    const replayWeatherEvents: ReplayWeatherEvent[] = [];
    let currentAmbientTemp: number | undefined = undefined;
    let currentRainIntensity: number | undefined = undefined;
    let maxSessionRain = 0;
    const driverWheelTelemetry = new Map<number, ReturnType<typeof carVisualState>>();
    const driverVirtualEnergy = new Map<number, number>();
    const driverTireCompounds = new Map<number, [number, number, number, number]>();
    const driverPoseStates = new Map<number, ReplayPoseState>();

    // Sequential streaming slice parser across the full frame stream (16MB chunk buffer)
    const CHUNK_SIZE = 16 * 1024 * 1024;
    const buf = Buffer.alloc(Math.min(CHUNK_SIZE, frameStreamBytes + 16));
    let filePos = 57;
    let carryoverLen = 0;
    let isFirstChunk = true;
    let slicesFound = 0;
    let lastSTime = 0;

    const driverNameMap = new Map<number, string>();
    for (const d of meta.drivers) {
      if (typeof d.slot === 'number') {
        driverNameMap.set(d.slot, d.name);
      }
    }

    // Stage 4: Streaming Binary Decode
    while (filePos < frameStreamEnd) {
      const bytesToRead = Math.min(CHUNK_SIZE - carryoverLen, frameStreamEnd - filePos);
      if (bytesToRead <= 0) break;

      fs.readSync(fd, buf, carryoverLen, bytesToRead, filePos);
      const activeLen = carryoverLen + bytesToRead;
      filePos += bytesToRead;

      let sp: number = isFirstChunk ? 4 : 0;
      isFirstChunk = false;

      while (true) {
        if (sp + 6 > activeLen) break;
        const sTime = buf.readFloatLE(sp);
        const nEvents = buf.readUInt16LE(sp + 4);

        if (nEvents > 250 || sTime < 0 || sTime > 100000) {
          filePos = frameStreamEnd;
          break;
        }

        // A 9-bit payload length cannot exceed 511 bytes (+4 header, +1 padding).
        // Most slices therefore fit without a preliminary header walk. Near the buffer
        // boundary, verify the whole slice before committing any events so carryover
        // never duplicates points, timing events or state updates.
        if (sp + 6 + nEvents * 516 > activeLen) {
          let tempSp = sp + 6;
          let canParseSlice = true;
          for (let e = 0; e < nEvents; e++) {
            if (tempSp + 4 > activeLen) { canParseSlice = false; break; }
            const h = buf.readUInt32LE(tempSp);
            const sz = (h >>> 8) & 0x1ff;
            tempSp += 4 + 1 + sz;
            if (tempSp > activeLen) { canParseSlice = false; break; }
          }
          if (!canParseSlice) break;
        }

        slicesFound++;
        lastSTime = sTime;
        let eventSp: number = sp + 6;
        for (let e = 0; e < nEvents; e++) {
          const h = buf.readUInt32LE(eventSp);
          const sz = (h >>> 8) & 0x1ff;
          const drv = h & 0xff;
          const op = (h >>> 17) & 0x1ff;
          const p = eventSp + 5;
          // The byte after the header is the event's time offset in its slice, n / 4000 s (§3.2).
          const at = sTime + buf[eventSp + 4] / 4000;

          // Only the chosen driver's pose and channel state feed its trajectories.
          // Scoring, weather, contacts and other replay-wide events remain unfiltered.
          if ((requestedSlots ? !requestedSlots.has(drv) : targetSlot !== undefined && drv !== targetSlot) && (
            isPose(op, sz)
            || op === OP_CAR_VISUAL_STATE
            || op === OP_VIRTUAL_ENERGY
            || op === OP_TYRE_COMPOUNDS
          )) {
            eventSp += 4 + 1 + sz;
            continue;
          }

          if (isPose(op, sz)) {
            let state = driverPoseStates.get(drv);
            if (!state) {
              state = {
                ...driverWheelTelemetry.get(drv),
                virtualEnergy: driverVirtualEnergy.get(drv),
                rainIntensity: currentRainIntensity,
                ambientTemp: currentAmbientTemp,
                tireCompoundIndices: driverTireCompounds.get(drv),
              };
              driverPoseStates.set(drv, state);
            }
            if (samples) {
              samples.append(drv, sTime, op, buf, p, state);
            } else {
              const point = decodeReplayPose(buf, p, sTime, op, state);
              if (point && targetSlot !== undefined) rawPts.push(point);
              else if (point) {
                let points = driverPoints.get(drv);
                if (!points) { points = []; driverPoints.set(drv, points); }
                points.push(point);
              }
            }
          } else if (op === OP_TIMING && (sz === 18 || sz === 21)) {
            const splitSec = buf.readFloatLE(p);
            const sec = buf[p + 8] & 3;
            const lapIdx = buf[p + 8] >> 2;
            vcrTimingEvents.push({ sTime: at, drv, splitSec, sector: sec, lapIdx });
          } else if ((op === OP_PENALTY_GIVEN && sz >= 2) || (op === OP_PENALTY_SERVED && sz === 1)) {
            // Issued: +0 penalty type, +1 seconds / 2, reason text from +2. Served: +0 type.
            // Penalties handed out in a burst at the start and disqualifications are not in the replay.
            const timeSec = Number(at.toFixed(4));
            const pType = PENALTY_TYPE_NAMES[buf[p]] ?? `Type ${buf[p]}`;
            if (op === OP_PENALTY_GIVEN) {
              const pSeconds = buf[p + 1] * 2;
              const pText = buf.subarray(p + 2, p + sz).toString('utf8').replace(/\0.*$/, '').trim();
              replayPenalties.push({
                driverSlot: drv,
                driverName: driverNameMap.get(drv),
                timeSec,
                penaltyText: pText || 'Penalty',
                penaltyType: pType,
                penaltySeconds: pSeconds > 0 ? pSeconds : undefined,
                action: 'given',
              });
            } else {
              replayPenalties.push({
                driverSlot: drv,
                driverName: driverNameMap.get(drv),
                timeSec,
                penaltyText: `Served ${pType}`,
                penaltyType: pType,
                action: 'served',
              });
            }
          } else if (op === OP_STANDINGS && sz >= 22) {
            const count = buf[p];
            if (count > 0 && 21 + count <= sz) {
              const order: number[] = [];
              for (let i = 0; i < count; i++) {
                order.push(buf[p + 21 + i]);
              }
              standingsHistory.push({ timeSec: Number(at.toFixed(4)), order });
            }
          } else if (op === OP_WEATHER && sz === 80) {
            const rawTemp = buf[p + 38];
            const ambientTempC = Number((rawTemp / 8 + 5.9).toFixed(1));
            let maxRainChannel = 0;
            for (let ch = 42; ch < 78; ch += 4) {
              const r = buf[p + ch];
              if (r > maxRainChannel) maxRainChannel = r;
            }
            if (currentAmbientTemp !== ambientTempC || currentRainIntensity !== maxRainChannel) {
              currentAmbientTemp = ambientTempC;
              currentRainIntensity = maxRainChannel;
              driverPoseStates.clear();
            }
            if (maxRainChannel > maxSessionRain) {
              maxSessionRain = maxRainChannel;
            }
            replayWeatherEvents.push({
              timeSec: Number(at.toFixed(4)),
              ambientTemp: ambientTempC,
              rainIntensity: maxRainChannel,
              rainPercent: Math.round((maxRainChannel / 255) * 100),
            });
          } else if (op === OP_TYRE_COMPOUNDS && sz === 4) {
            driverTireCompounds.set(drv, [buf[p], buf[p + 1], buf[p + 2], buf[p + 3]]);
            driverPoseStates.delete(drv);
          } else if (op === OP_CONTACT && sz === 33) {
            const impactMagnitude = buf.readFloatLE(p + 8);
            const otherParty = buf[p + 32];
            const otherPartyName = CONTACT_OBJECT_NAMES[otherParty] ?? driverNameMap.get(otherParty);
            replayContacts.push({
              driverSlot: drv,
              driverName: driverNameMap.get(drv),
              timeSec: Number(at.toFixed(4)),
              impactMagnitude: Number(impactMagnitude.toFixed(2)),
              otherParty,
              otherPartyName,
            });
          } else if (op === OP_PIT_STATE && (sz === 1 || sz === 6)) {
            const code = buf[p];
            const named = pitCodeAction(code);
            replayPitEvents.push({
              driverSlot: drv,
              driverName: driverNameMap.get(drv),
              timeSec: Number(at.toFixed(4)),
              code,
              action: named?.action ?? `pit action ${code}`,
              isGarage: named?.isGarage,
            });
          } else if (op === OP_CAR_STATUS && sz === 1 && buf[p] === CAR_STATUS_ENTERED_PIT) {
            replayPitEvents.push({
              driverSlot: drv,
              driverName: driverNameMap.get(drv),
              timeSec: Number(at.toFixed(4)),
              code: CAR_STATUS_PIT_CODE,
              action: 'entered pit / garage',
              isGarage: true,
            });
          } else if (op === OP_CAR_VISUAL_STATE && (sz === 24 || sz === 37)) {
            driverWheelTelemetry.set(drv, carVisualState(buf, p));
            driverPoseStates.delete(drv);
          } else if (op === OP_VIRTUAL_ENERGY && sz === 3) {
            const b0 = buf[p];
            const b1 = buf[p + 1];
            // Cars without a Virtual Energy system (e.g. GTE) send this packet as all zeros for the
            // whole session: a car only has VE once it has reported a non-zero value (VE starts full).
            if (b0 > 0 || (b1 === 0 && driverVirtualEnergy.has(drv))) {
              const vePct = Number((b0 / 2.55).toFixed(1));
              if (driverVirtualEnergy.get(drv) !== vePct) {
                driverVirtualEnergy.set(drv, vePct);
                driverPoseStates.delete(drv);
              }
            }
          }
          eventSp += 4 + 1 + sz;
        }
        sp = eventSp;
      }

      carryoverLen = activeLen - sp;
      if (carryoverLen > 0) {
        buf.copy(buf, 0, sp, activeLen);
      }

      // Progression update (mapped to 15% - 85% range)
      const bytesDone = filePos - 57;
      const streamFraction = frameStreamBytes > 0 ? Math.min(1, bytesDone / frameStreamBytes) : 1;
      const streamPercent = 15 + Math.round(streamFraction * 70);
      const lapsCount = vcrTimingEvents.filter(e => (targetSlot === undefined || e.drv === targetSlot) && e.sector === 0).length;

      tracker.report('stream_decoding', streamPercent, {
        bytesProcessed: bytesDone,
        slicesParsed: slicesFound,
        currentTimeSec: lastSTime,
        lapsDetected: lapsCount,
      });
    }

    samples?.flush();
    if (samples) tracker.report('lap_analysis', 85, { temporaryBytes: samples.allocatedBytes });
    for (const driverSlot of targets) {
      try {
        if (driverSlot !== undefined && !meta.drivers.some(driver => driver.slot === driverSlot)) {
          throw new Error(`Replay driver slot ${driverSlot} is unavailable`);
        }
        const slotDriverName = meta.drivers.find(driver => driver.slot === driverSlot)?.name
          || (driverSlot !== undefined ? `Driver ${driverSlot}` : undefined);
        const context = {
          filename, driverSlot, driverName: slotDriverName, timings: vcrTimingEvents,
          events: { penalties: replayPenalties, contacts: replayContacts, pitEvents: replayPitEvents,
            standingsHistory, weatherEvents: replayWeatherEvents },
          maxSessionRain, currentAmbientTemp, tireCompounds: driverSlot !== undefined ? driverTireCompounds.get(driverSlot) : undefined,
        };
        const result = finalizeReplayDriver(samples ? samples.read(driverSlot) : rawPts, context, options, options.onLapResult);
        if (!result) throw new Error('Replay decoder produced no driver result');
        yield result;
      } catch (error) {
        if (!options.onDriverError) throw error;
        options.onDriverError(driverSlot, error);
      }
    }
  } finally {
    samples?.close();
    fs.closeSync(fd);
  }
}
