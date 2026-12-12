import fs from 'fs';
import path from 'path';
import {
  ReplayCloudFieldSample,
  ReplayMetadata,
  ReplayDriverEntry,
  ReplayEventInfo,
  ReplayTrajectoryData,
  WeatherCondition,
} from '../../../shared/types/index.js';
import { resolveVehicle, SAFETY_CAR_CLASS } from '../../../shared/domain/vehicleMapping.js';
import { nearestSelectedIndex, selectFeatureSamples } from './trajectoryDownsampler.js';
import { replayWeatherCondition } from '../../../shared/domain/lapConditions.js';

/**
 * Dynamically detects the LMU player profile name from UserData/player/settings.json,
 * avoiding any hardcoded player names.
 */
export function detectPlayerName(baseDirOrFile?: string): string | undefined {
  try {
    const candidateUserDataDirs: string[] = [];

    if (baseDirOrFile) {
      const uIdx = baseDirOrFile.indexOf('UserData');
      if (uIdx !== -1) {
        candidateUserDataDirs.push(baseDirOrFile.substring(0, uIdx + 8));
      }
    }

    candidateUserDataDirs.push(
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Le Mans Ultimate\\UserData',
      path.join(process.cwd(), 'UserData')
    );

    for (const udDir of candidateUserDataDirs) {
      if (!fs.existsSync(udDir)) continue;

      const settingsPaths = [
        path.join(udDir, 'player', 'settings.json'),
        path.join(udDir, 'player', 'Settings.JSON'),
      ];

      for (const sp of settingsPaths) {
        if (fs.existsSync(sp)) {
          const raw = fs.readFileSync(sp, 'utf8');
          const parsed: unknown = JSON.parse(raw);
          const driver: unknown = parsed && typeof parsed === 'object' && 'DRIVER' in parsed ? parsed.DRIVER : null;
          const pName = driver && typeof driver === 'object'
            ? ('Player Name' in driver && driver['Player Name']) || ('PlayerName' in driver && driver.PlayerName)
            : undefined;
          if (pName && typeof pName === 'string' && pName.trim()) {
            return pName.trim();
          }
        }
      }
    }
  } catch {
    // Ignore fallback
  }
  return undefined;
}

export interface ParseReplayMetadataOptions {
  playerName?: string;
  verbose?: boolean;
  scanWeather?: boolean;
}

/** The configured player name, or the one the LMU profile next to this replay names; undefined when neither exists. */
export function effectiveReplayPlayerName(filePath: string, playerName?: string): string | undefined {
  return playerName?.trim() || detectPlayerName(filePath);
}

/** Use a unique configured name, or one marked player when no name was supplied. */
export function resolveReplayPrimarySlot(metadata: Pick<ReplayMetadata, 'drivers'>, playerName?: string): number | undefined {
  const target = playerName?.trim().toLowerCase();
  const matches = target
    ? metadata.drivers.filter(driver => driver.name.trim().toLowerCase() === target)
    : metadata.drivers.filter(driver => driver.isPlayer);
  return matches.length === 1 && matches[0].carClass !== SAFETY_CAR_CLASS && typeof matches[0].slot === 'number' && matches[0].slot >= 0 ? matches[0].slot : undefined;
}

/**
 * The replay's weather from every weather packet of its frame stream (and its first sky setup packet), slice by slice: about a
 * second for a long race. Sampling windows of the stream instead missed cloud and rain changes for minutes between them.
 */
export function scanReplayWeather(fd: number, frameStreamEnd: number): {
  hasRain: boolean;
  maxRainIntensity: number;
  weatherCondition: WeatherCondition;
  ambientTemp?: number;
  trackTemp?: number;
  /** [session time s, cloud cover 0..1] per weather packet, in time order (replayCloudCover). */
  cloudCover: Array<[number, number]>;
  /** [session time s, upper layer drift, lower layer drift, the 32 cell codes, rain 0..255] per weather packet, in time order (replayCloudCells). */
  cloudField: ReplayCloudFieldSample[];
  /** The variant id of each cloud cell code 0..14 from the first sky setup packet found (replayCloudVariants); null without one. */
  cloudVariants: string[] | null;
  /** The in-game time of day at session time 0, minutes past local midnight, from the first weather packet found; null without one. */
  sessionStartMinute: number | null;
} {
  const CHUNK_SIZE = 16 * 1024 * 1024;
  const streamBytes = Math.max(0, frameStreamEnd - 61);
  if (streamBytes <= 0) {
    return { hasRain: false, maxRainIntensity: 0, weatherCondition: 'Dry', cloudCover: [], cloudField: [], cloudVariants: null, sessionStartMinute: null };
  }

  let maxRain = 0;
  let firstAmbientTemp: number | undefined = undefined;
  const cloudCover = new Map<number, number>();
  const cloudField = new Map<number, ReplayCloudFieldSample>();
  let cloudVariants: string[] | null = null;
  let sessionStartMinute: number | null = null;
  // A sky setup packet (opcode 68, slot 255) or a weather packet (opcode 138, size 80, slot 255) at p.
  const inspectPacket = (buf: Buffer, p: number) => {
    const h = buf.readUInt32LE(p), sz = (h >>> 8) & 0x1ff;
    if ((h & 0xff) !== 255) return;
    if (((h >>> 17) & 0x1ff) === 68 && !cloudVariants && p + 5 + sz <= buf.length) cloudVariants = replayCloudVariants(buf.subarray(p + 5, p + 5 + sz));
    // Bit 29 only flags a race replay, so the weather packet is matched on its low opcode bits and route.
    if (sz === 80 && ((h >>> 17) & 0x3f) === 10 && (h >>> 30) === 0) inspectWeatherPacket(buf, p);
  };

  // A real weather packet carries the same rain value in all 9 rain slots (bytes 42..74; 58-60 and the centre 60 too).
  const inspectWeatherPacket = (buf: Buffer, p: number) => {
    for (let ch = 46; ch < 78; ch += 4) {
      if (buf[p + 5 + ch] !== buf[p + 5 + 42]) return;
    }
    if (firstAmbientTemp === undefined) {
      const rawTemp = buf[p + 5 + 38];
      firstAmbientTemp = Number((rawTemp / 8 + 5.9).toFixed(1));
    }
    for (let ch = 42; ch < 78; ch += 4) {
      const r = buf[p + 5 + ch];
      if (r > maxRain) maxRain = r;
    }
    const timeSec = buf.readFloatLE(p + 5);
    if (!Number.isFinite(timeSec)) return;
    const at = Math.round(timeSec * 10) / 10, cells = buf.subarray(p + 5 + 18, p + 5 + 34);
    // Byte 78: the time of day at session time 0 in quarter hours (docs/VCR_FORMAT.md §4.10), the same in every packet.
    sessionStartMinute ??= (buf[p + 5 + 78] & 0x7f) * 15;
    cloudCover.set(at, replayCloudCover(cells));
    cloudField.set(at, [at, buf.readFloatLE(p + 5 + 6), buf.readFloatLE(p + 5 + 10), replayCloudCells(cells), buf[p + 5 + 60]]);
  };

  // The frame stream as slices (docs/VCR_FORMAT.md §3): session time f32, event count u16, then each event's 4-byte header, time
  // offset byte and payload. A slice is read only once it is whole in the buffer; the rest carries over to the next read.
  const buf = Buffer.alloc(Math.min(CHUNK_SIZE, streamBytes));
  let filePos = 61, carry = 0, done = false;
  try {
    while (!done && filePos < frameStreamEnd) {
      const read = Math.min(buf.length - carry, frameStreamEnd - filePos);
      if (read <= 0) break;
      fs.readSync(fd, buf, carry, read, filePos);
      filePos += read;
      const length = carry + read;
      let sp = 0;
      for (;;) {
        if (sp + 6 > length) break;
        const time = buf.readFloatLE(sp), events = buf.readUInt16LE(sp + 4);
        if (events > 250 || !(time >= 0 && time <= 100000)) { done = true; break; }
        let end = sp + 6;
        for (let e = 0; e < events && end <= length; e++) end = end + 4 > length ? length + 1 : end + 5 + ((buf.readUInt32LE(end) >>> 8) & 0x1ff);
        if (end > length) break;
        for (let p = sp + 6; p < end; p += 5 + ((buf.readUInt32LE(p) >>> 8) & 0x1ff)) inspectPacket(buf, p);
        sp = end;
      }
      carry = length - sp;
      buf.copy(buf, 0, sp, length);
    }
  } catch {
    // A read error keeps the weather read so far.
  }

  const hasRain = maxRain > 0;
  const weatherCondition = replayWeatherCondition(maxRain);

  return {
    hasRain,
    maxRainIntensity: maxRain,
    weatherCondition,
    ambientTemp: firstAmbientTemp,
    cloudCover: [...cloudCover].sort((a, b) => a[0] - b[0]),
    cloudField: [...cloudField.values()].sort((a, b) => a[0] - b[0]),
    cloudVariants,
    sessionStartMinute,
  };
}

/**
 * Cloud cover (0 clear .. 1 overcast) from a weather packet's 16-byte cloud field: 32 four-bit cells, 15 a clear cell and 0 a
 * full one; the cover is the mean cell density, to two decimals (docs/VCR_FORMAT.md, Type 10).
 */
/**
 * The 15 cloud variant ids of a sky setup payload (docs/VCR_FORMAT.md, opcode 68): after the mode byte and the transition time,
 * one NUL-terminated two-digit id per cloud cell code 0..14. Null when the payload is not that (the scan matches headers in raw bytes).
 */
export function replayCloudVariants(payload: Buffer): string[] | null {
  const ids = payload.subarray(5).toString('latin1').split('\0').slice(0, 15);
  return ids.length === 15 && ids.every(id => /^\d\d$/.test(id)) ? ids : null;
}

/**
 * The 32 cloud cell codes of a weather packet's 16-byte cloud field as 32 hex digits, in cell order: each byte holds two
 * cells, the low four bits first (docs/VCR_FORMAT.md, Type 10).
 */
export function replayCloudCells(cells: Buffer): string {
  let codes = '';
  for (const byte of cells) codes += (byte & 15).toString(16) + (byte >> 4).toString(16);
  return codes;
}

export function replayCloudCover(cells: Buffer): number {
  let density = 0;
  for (const byte of cells) density += 30 - (byte >> 4) - (byte & 15);
  return Math.round(density / (15 * cells.length * 2) * 100) / 100;
}

function readPStr(buf: Buffer, offset: number): { str: string; nextOffset: number } {
  if (offset >= buf.length) return { str: '', nextOffset: offset };
  const len = buf[offset];
  if (offset + 1 + len > buf.length) return { str: '', nextOffset: offset + 1 };
  const str = buf.toString('utf8', offset + 1, offset + 1 + len).trim();
  return { str, nextOffset: offset + 1 + len };
}

/**
 * Parses replay header and extracts metadata block, driver roster, and session info.
 * Seeks directly to metadataOffset for sub-5ms performance.
 */
export function parseReplayMetadata(
  filePath: string,
  options?: ParseReplayMetadataOptions
): ReplayMetadata {
  const detectedName = detectPlayerName(filePath);
  const effectivePlayerName = options?.playerName || detectedName;
  const stat = fs.statSync(filePath);

  if (stat.size < 64) {
    throw new Error(`Invalid LMU replay file: file too small (${stat.size} bytes) in ${filePath}`);
  }

  const fd = fs.openSync(filePath, 'r');

  try {
    const head = Buffer.alloc(64);
    fs.readSync(fd, head, 0, 64, 0);

    const irsr = head.subarray(45, 49).toString('ascii');
    if (irsr !== 'IRSR') {
      throw new Error(`Invalid LMU replay file: missing IRSR magic tag in ${filePath}`);
    }

    const metaOffset = head.readUInt32LE(53);
    if (metaOffset <= 56 || metaOffset >= stat.size) {
      throw new Error(`Invalid metadata offset ${metaOffset} in replay ${filePath}`);
    }

    const metaLen = stat.size - metaOffset;
    const meta = Buffer.alloc(metaLen);
    fs.readSync(fd, meta, 0, metaLen, metaOffset);

    let off = 0;
    function readStr4(): string {
      if (off + 4 > meta.length) return '';
      const l = meta.readUInt32LE(off);
      off += 4;
      if (l === 0 || l > 65536 || off + l > meta.length) return '';
      const s = meta.subarray(off, off + l).toString('utf8');
      off += l;
      return s;
    }

    // Read header strings
    const eventJsonStr = readStr4();
    let eventInfo: ReplayEventInfo | null = null;
    let eventScene: string | undefined;
    if (eventJsonStr) {
      try {
        eventInfo = JSON.parse(eventJsonStr) as ReplayEventInfo | null;
        // The scene and session live once, as `sceneDesc` and `sessionType` on the metadata.
        if (eventInfo) {
          if (typeof eventInfo.sceneDesc === 'string') eventScene = eventInfo.sceneDesc;
          delete eventInfo.sceneDesc;
          delete eventInfo.session;
        }
      } catch {
        eventInfo = { eventTitle: eventJsonStr };
      }
    }

    const scn = readStr4();
    const aiw = readStr4();
    const trackName = readStr4();
    const trackVersion = readStr4();
    const modUid = readStr4();
    const trackPath = readStr4();

    // Decode session info configuration byte (if available right after trackPath)
    let sessionType: string | undefined = undefined;
    let privateSession: boolean | undefined = undefined;
    if (off + 2 <= meta.length) {
      const sessionByte = meta[off + 1];
      const sessionCode = sessionByte & 0x0f;
      privateSession = Boolean((sessionByte >> 7) & 1);
      const SESSION_TYPE_MAP: Record<number, string> = {
        0: 'Test Day',
        1: 'Practice',
        2: 'Practice',
        3: 'Practice',
        4: 'Practice',
        5: 'Qualifying',
        6: 'Qualifying',
        7: 'Qualifying',
        8: 'Qualifying',
        9: 'Warmup',
        10: 'Race',
        11: 'Race',
        12: 'Race',
        13: 'Race',
      };
      if (SESSION_TYPE_MAP[sessionCode]) {
        sessionType = SESSION_TYPE_MAP[sessionCode];
      }
    }

    // Read trailer metrics from last 28 bytes
    let timeSliceCount = 0;
    let totalEvents = 0;
    let startTimeSec = 0;
    let endTimeSec = 0;
    let durationSec = 0;

    if (meta.length >= 28) {
      const trailer = meta.subarray(meta.length - 28);
      timeSliceCount = trailer.readUInt32LE(4);
      totalEvents = trailer.readUInt32LE(8);
      const rawStart = trailer.readFloatLE(12);
      const rawEnd = trailer.readFloatLE(16);
      startTimeSec = isFinite(rawStart) ? rawStart : 0;
      endTimeSec = isFinite(rawEnd) ? rawEnd : 0;
      if (endTimeSec > startTimeSec) {
        durationSec = endTimeSec - startTimeSec;
      }
    }

    // Driver extraction
    const drivers: ReplayDriverEntry[] = [];

    // Method 1: Deterministic Structured Driver Table
    // In LMU/rF2 metadata, after the 69-byte session configuration/conditions block,
    // there is a 4-byte Int32LE total driver count, followed by sequential driver records.
    if (off + 69 + 4 < meta.length) {
      const numDriversOffset = off + 69;
      const numDrivers = meta.readInt32LE(numDriversOffset);
      if (numDrivers >= 1 && numDrivers <= 128) {
        let dOff = numDriversOffset + 4;
        let curSlot = meta[dOff];
        dOff += 1;
        let validStructuredDrivers = true;
        const structDrivers: ReplayDriverEntry[] = [];

        for (let d = 0; d < numDrivers; d++) {
          if (dOff >= meta.length) { validStructuredDrivers = false; break; }
          const sName = readPStr(meta, dOff); dOff = sName.nextOffset;
          const sVeh = readPStr(meta, dOff); dOff = sVeh.nextOffset;
          const sLiv = readPStr(meta, dOff); dOff = sLiv.nextOffset;
          const sTeam = readPStr(meta, dOff); dOff = sTeam.nextOffset;
          const sCarNum = readPStr(meta, dOff); dOff = sCarNum.nextOffset;

          if (!sName.str || dOff + 24 > meta.length) {
            validStructuredDrivers = false;
            break;
          }

          const fixed = meta.subarray(dOff, dOff + 24);
          dOff += 24;
          const rawEntry = fixed.readFloatLE(16);
          const rawExit = fixed.readFloatLE(20);
          const entryTime = isFinite(rawEntry) && rawEntry >= 0 && rawEntry < 1e8 ? Number(rawEntry.toFixed(2)) : undefined;
          const exitTime = isFinite(rawExit) && rawExit >= 0 && rawExit < 1e8 ? Number(rawExit.toFixed(2)) : undefined;

          const isPlayer = false;

          const car = resolveVehicle(sVeh.str);
          const carType = car?.model ?? (sVeh.str || 'Unknown Vehicle');
          const carClass = car?.carClass;

          structDrivers.push({
            slot: curSlot,
            name: sName.str,
            vehicleId: sVeh.str || undefined,
            carType,
            carClass: carClass || undefined,
            livery: sLiv.str || undefined,
            team: sTeam.str || undefined,
            carNumber: sCarNum.str || undefined,
            entryTime,
            exitTime,
            isPlayer,
          });

          if (d < numDrivers - 1) {
            if (dOff + 4 > meta.length) { validStructuredDrivers = false; break; }
            dOff += 2; // skip index
            curSlot = meta.readUInt16BE(dOff);
            dOff += 2; // read next slot
          }
        }

        if (validStructuredDrivers && structDrivers.length === numDrivers) {
          drivers.push(...structDrivers);
        }
      }
    }

    // Method 2: Binary scan for LMU driver records (fallback if structured table missing or damaged)
    if (drivers.length === 0) {
      const driverRegion = meta.subarray(off, meta.length >= 28 ? meta.length - 28 : meta.length);
      const seenSlots = new Set<number>();
      const seenNames = new Set<string>();

      for (let p = 2; p < driverRegion.length - 40; p++) {
        const len = driverRegion[p - 1];
        if (len >= 3 && len <= 35 && p + len <= driverRegion.length) {
          const slotHigh = p >= 3 ? driverRegion[p - 3] : 0xff;
          const slotLow = p >= 2 ? driverRegion[p - 2] : 0xff;

          if (slotHigh === 0 && slotLow <= 110) {
            const slot = slotLow;
            const str = driverRegion.toString('utf8', p, p + len).trim();

            if (
              /^[A-Z][a-zA-Z\s'-]{2,28}$/.test(str) &&
              !str.includes('.SCN') &&
              !str.includes('.AIW') &&
              !str.includes('Team') &&
              !str.includes('Racing') &&
              !str.includes('WEC') &&
              !str.includes('Corsa') &&
              !str.includes('Hybrid') &&
              !str.includes('Ambulante')
            ) {
              if (!seenNames.has(str) && !seenSlots.has(slot)) {
                seenNames.add(str);
                seenSlots.add(slot);

                let np = p + len;
                const sVehicle = readPStr(driverRegion, np); np = sVehicle.nextOffset;
                const sLivery = readPStr(driverRegion, np); np = sLivery.nextOffset;
                const sTeam = readPStr(driverRegion, np); np = sTeam.nextOffset;
                const sCarNum = readPStr(driverRegion, np); np = sCarNum.nextOffset;

                const isPlayer = false;

                const car = resolveVehicle(sVehicle.str);
                const carType = car?.model ?? (sVehicle.str || 'Unknown Vehicle');
                const carClass = car?.carClass;

                drivers.push({
                  slot,
                  name: str,
                  vehicleId: sVehicle.str || undefined,
                  carType,
                  carClass: carClass || undefined,
                  livery: sLivery.str || undefined,
                  team: sTeam.str || undefined,
                  carNumber: sCarNum.str || undefined,
                  isPlayer,
                });
              }
            }
          }
        }
      }
    }

    const targetLower = effectivePlayerName?.trim().toLowerCase() ?? '';
    const playerMatches = targetLower ? drivers.filter(d => d.name.trim().toLowerCase() === targetLower) : [];
    const playerDriver = playerMatches.length === 1 ? playerMatches[0] : undefined;
    drivers.forEach(driver => { driver.isPlayer = driver === playerDriver; });
    const replayCarClass = playerDriver?.carClass;
    const replayCarType = playerDriver?.carType;

    const baseName = path.basename(filePath);
    const filenameMatch = baseName.match(/^(.+?)\s+([PQR]\d+)\b/i);
    const filenameTrack = filenameMatch ? filenameMatch[1].trim() : '';

    const weather = options?.scanWeather !== false ? scanReplayWeather(fd, metaOffset) : undefined;

    const metadataResult: ReplayMetadata = {
      filename: baseName,
      filePath,
      fileSizeBytes: stat.size,
      mtimeMs: stat.mtime.getTime(),
      eventInfo,
      sessionType,
      privateSession,
      sessionStartMinute: weather ? weather.sessionStartMinute : null,
      scn: scn || undefined,
      sceneDesc: scn ? scn.replace(/\.scn$/i, '').trim() : eventScene,
      aiw: aiw || undefined,
      trackName: trackName || undefined,
      trackCourse: filenameTrack || undefined,
      displayTrack: filenameTrack || trackName || undefined,
      trackVersion: trackVersion || undefined,
      modUid: modUid || undefined,
      trackPath: trackPath || undefined,
      timeSliceCount,
      totalEvents,
      durationSec,
      startTimeSec,
      endTimeSec,
      drivers,
      carClass: replayCarClass,
      carType: replayCarType,
      hasRain: weather?.hasRain,
      maxRainIntensity: weather?.hasRain ? weather.maxRainIntensity : undefined,
      weatherCondition: weather?.weatherCondition,
      ambientTemp: weather?.ambientTemp,
      cloudCover: weather ? weather.cloudCover : null,
      cloudField: weather ? weather.cloudField : null,
      cloudVariants: weather ? weather.cloudVariants : null,
    };

    if (options?.verbose) {
      const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
      const streamMb = (metaOffset / (1024 * 1024)).toFixed(1);
      const displayTrack = metadataResult.displayTrack || metadataResult.trackName || 'Unknown Track';
      console.log(
        `[VCR Parser] [1/6] Container: ${baseName} (size: ${sizeMb} MB, format: 0x80000008, stream: ${streamMb} MB, metaOffset: 0x${metaOffset.toString(16)})`
      );
      console.log(
        `[VCR Parser] [2/6] Metadata: Track "${displayTrack}" (${metadataResult.sceneDesc || 'N/A'}), Session: ${sessionType || 'Session'}, Duration: ${durationSec.toFixed(1)}s, Slices: ${timeSliceCount.toLocaleString()}, Drivers: ${drivers.length} | Target: "${playerDriver?.name || 'Player'}" (slot ${playerDriver?.slot ?? 'auto'})`
      );
    }

    return metadataResult;
  } finally {
    fs.closeSync(fd);
  }
}


/**
 * Downsamples an already-extracted full-resolution trajectory to at most `maxPoints`
 * points (keeping pedal and speed features, see selectFeatureSamples), without touching the source .Vcr file. Used to serve cached (DB-backed)
 * full-resolution trajectories at whatever resolution the caller requested.
 */
export function downsampleReplayTrajectory(full: ReplayTrajectoryData, maxPoints: number | undefined): ReplayTrajectoryData {
  if (!maxPoints || maxPoints <= 0 || full.points.length <= maxPoints) {
    return full;
  }

  const selected = selectFeatureSamples(full.points, maxPoints);
  const sampled = selected.map(i => full.points[i]);
  const sampledFrame = (frame: number) => nearestSelectedIndex(selected, frame);

  return {
    ...full,
    points: sampled,
    pointsCount: sampled.length,
    vcrRawPointsCount: full.vcrRawPointsCount || full.points.length,
    maxPoints,
    isFullResolution: false,
    sectors: full.sectors
      ? { s1Frame: sampledFrame(full.sectors.s1Frame), s2Frame: sampledFrame(full.sectors.s2Frame) }
      : undefined,
  };
}
