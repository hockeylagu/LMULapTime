import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseReplayMetadata, replayCloudCells, replayCloudCover, replayCloudVariants } from '../../../../server/replay/decode/replayParser.js';
import { extractReplayTrajectory } from '../../../../server/replay/decode/replayTrajectory.js';
import { createSliceVcrBuffer } from '../../../utils/mockVcr.js';

const weatherPayload = (ambientRaw: number, rain: number[]): Buffer => {
  const payload = Buffer.alloc(80);
  payload[38] = ambientRaw; payload[39] = 1; // bits 8..9 of the 10-bit temperature, as in every replay on disk
  rain.forEach((value, i) => { payload[42 + i * 4] = value; });
  return payload;
};

describe('replayWeather - Class 1 Type 10 meteorology decoding', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-vcr-weather-test-'));

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('identifies dry conditions when no rain packets are present', () => {
    const filePath = path.join(tempDir, 'dry_session.vcr');
    const buf = createSliceVcrBuffer({
      trackName: 'Sebring_Dry',
      slices: [
        { sTime: 10.0, driverSlot: 1, x: 10.0, y: 0.0, z: 10.0, throttle: 100, brake: 0 },
        { sTime: 10.1, driverSlot: 1, x: 20.0, y: 0.0, z: 20.0, throttle: 100, brake: 0 },
      ],
    });
    fs.writeFileSync(filePath, buf);

    const meta = parseReplayMetadata(filePath);
    expect(meta.hasRain).toBe(false);
    expect(meta.maxRainIntensity).toBeUndefined();
    expect(meta.weatherCondition).toBe('Dry');

    const traj = extractReplayTrajectory(filePath, { driverSlot: 1 });
    expect(traj.weatherCondition).toBe('Dry');
    expect(traj.weatherEvents).toBeUndefined();
    expect(traj.points[0].rainIntensity).toBeUndefined();
  });

  it('decodes ambient temperature and heavy rain from Class 1 Type 10 packets', () => {
    const filePath = path.join(tempDir, 'wet_session.vcr');
    const buf = createSliceVcrBuffer({
      trackName: 'Sebring_Wet',
      slices: [
        {
          sTime: 10.0,
          driverSlot: 1,
          x: 10.0,
          y: 0.0,
          z: 10.0,
          throttle: 50,
          brake: 20,
          weather: { ambientTemp: 22.0, rainIntensity: 18 },
        },
        {
          sTime: 10.1,
          driverSlot: 1,
          x: 15.0,
          y: 0.0,
          z: 15.0,
          throttle: 40,
          brake: 0,
        },
      ],
    });
    fs.writeFileSync(filePath, buf);

    const meta = parseReplayMetadata(filePath);
    expect(meta.hasRain).toBe(true);
    expect(meta.maxRainIntensity).toBe(18);
    expect(meta.weatherCondition).toBe('Wet');
    expect(meta.ambientTemp).toBeCloseTo(22.0, 0);
    // VCR byte 39 is static 0x81; track temp is not in VCR format
    expect(meta.trackTemp).toBeUndefined();

    const traj = extractReplayTrajectory(filePath, { driverSlot: 1 });
    expect(traj.weatherCondition).toBe('Wet');
    expect(traj.maxRainIntensity).toBe(18);
    expect(traj.ambientTemp).toBeCloseTo(22.0, 0);
    expect(traj.trackTemp).toBeUndefined();
    expect(traj.weatherEvents).toBeDefined();
    expect(traj.weatherEvents?.length).toBeGreaterThan(0);
    expect(traj.weatherEvents?.[0].rainIntensity).toBe(18);
    expect(traj.weatherEvents?.[0].ambientTemp).toBeCloseTo(22.0, 0);
    expect(traj.weatherEvents?.[0].trackTemp).toBeUndefined();

    // Verify trajectory points receive weather metrics once broadcast is received
    expect(traj.points[1].rainIntensity).toBe(18);
    expect(traj.points[1].ambientTemp).toBeCloseTo(22.0, 0);
    expect(traj.points[1].trackTemp).toBeUndefined();
  });

  it('classifies trace or changing precipitation as Dynamic Weather', () => {
    const filePath = path.join(tempDir, 'dynamic_session.vcr');
    const buf = createSliceVcrBuffer({
      trackName: 'Spa_Dynamic',
      slices: [
        {
          sTime: 5.0,
          driverSlot: 1,
          x: 100.0,
          y: 0.0,
          z: 100.0,
          weather: { ambientTemp: 24.5, rainIntensity: 5 },
        },
      ],
    });
    fs.writeFileSync(filePath, buf);

    const meta = parseReplayMetadata(filePath);
    expect(meta.hasRain).toBe(true);
    expect(meta.maxRainIntensity).toBe(5);
    expect(meta.weatherCondition).toBe('Dynamic Weather');

    const traj = extractReplayTrajectory(filePath, { driverSlot: 1 });
    expect(traj.weatherCondition).toBe('Dynamic Weather');
    expect(traj.maxRainIntensity).toBe(5);
  });
  it('reads practice / qualifying weather (race bit clear) and ignores look-alike headers', () => {
    const filePath = path.join(tempDir, 'practice_weather.vcr');
    fs.writeFileSync(filePath, createSliceVcrBuffer({
      slices: [
        {
          sTime: 10.0, driverSlot: 1, x: 10, y: 0, z: 10,
          rawEvents: [
            // Header-shaped data whose rain slots disagree: not a weather packet.
            { opcode: 138, slot: 255, payload: weatherPayload(40, [250, 0, 3, 0, 0, 9, 0, 0, 0]) },
            { opcode: 138, slot: 255, payload: weatherPayload(153, Array<number>(9).fill(20)) },
          ],
        },
        { sTime: 10.1, driverSlot: 1, x: 20, y: 0, z: 20 },
      ],
    }));

    const meta = parseReplayMetadata(filePath);
    expect(meta.ambientTemp).toBe(25);
    expect(meta.maxRainIntensity).toBe(20);
    expect(meta.weatherCondition).toBe('Wet');
  });

  it('reads the ambient temperature from all 10 bits: a cold day below 5.9 °C', () => {
    const filePath = path.join(tempDir, 'cold_weather.vcr');
    const payload = weatherPayload(0, Array<number>(9).fill(0));
    payload.writeUInt16LE(225, 38); // bits 8..9 = 0: 2 °C
    fs.writeFileSync(filePath, createSliceVcrBuffer({
      slices: [
        { sTime: 10.0, driverSlot: 1, x: 10, y: 0, z: 10, rawEvents: [{ opcode: 138, slot: 255, payload }] },
        { sTime: 10.1, driverSlot: 1, x: 20, y: 0, z: 20 },
      ],
    }));

    expect(parseReplayMetadata(filePath).ambientTemp).toBe(2);
    expect(extractReplayTrajectory(filePath, { driverSlot: 1 }).ambientTemp).toBe(2);
  });

  it('reads LMU 1.5 weather packets, whose route bits are 3: matched by opcode alone', () => {
    const filePath = path.join(tempDir, 'route3_weather.vcr');
    const payload = weatherPayload(97, Array<number>(9).fill(0));
    payload.writeFloatLE(12.5, 0); payload[78] = 44; // 11:00
    Buffer.from([...new Array<number>(8).fill(0x00), ...new Array<number>(8).fill(0xff)]).copy(payload, 18);
    fs.writeFileSync(filePath, createSliceVcrBuffer({
      slices: [
        { sTime: 12.5, driverSlot: 1, x: 10, y: 0, z: 10, rawEvents: [{ opcode: 138, slot: 255, payload, route: 3 }] },
        { sTime: 12.6, driverSlot: 1, x: 20, y: 0, z: 20 },
      ],
    }));

    const meta = parseReplayMetadata(filePath);
    expect(meta.ambientTemp).toBe(18);
    expect(meta.weatherCondition).toBe('Dry');
    expect(meta.cloudCover).toEqual([[12.5, 0.5]]);
    expect(meta.cloudField).toHaveLength(1);
    expect(meta.sessionStartMinute).toBe(660);
  });

  it('reads the cloud cover from the weather packets: the mean density of the 32 cloud cells, by session time', () => {
    const filePath = path.join(tempDir, 'cloudy_session.vcr');
    const half = [...new Array<number>(8).fill(0x00), ...new Array<number>(8).fill(0xff)];
    fs.writeFileSync(filePath, createSliceVcrBuffer({
      trackName: 'Spa_Clouds',
      slices: [
        { sTime: 5.0, driverSlot: 1, x: 0, y: 0, z: 0, throttle: 100, brake: 0, weather: {} },
        { sTime: 8.5, driverSlot: 1, x: 5, y: 0, z: 5, throttle: 100, brake: 0, weather: { cloudCells: half } },
      ],
    }));
    expect(parseReplayMetadata(filePath).cloudCover).toEqual([[5, 0], [8.5, 0.5]]);
    expect(replayCloudCover(Buffer.alloc(16, 0x7f))).toBe(0.27);
  });

  it('reads the cloud field from the weather packets: both layer drifts and the 32 cell codes, the low half of each byte first', () => {
    const filePath = path.join(tempDir, 'cloud_field_session.vcr');
    const cells = [0x8a, ...new Array<number>(14).fill(0xff), 0xde];
    fs.writeFileSync(filePath, createSliceVcrBuffer({
      trackName: 'Spa_Cloud_Field',
      slices: [
        { sTime: 5.0, driverSlot: 1, x: 0, y: 0, z: 0, throttle: 100, brake: 0, weather: {} },
        { sTime: 8.5, driverSlot: 1, x: 5, y: 0, z: 5, throttle: 100, brake: 0, weather: { cloudCells: cells, cloudDrift: [0.5, -0.25] } },
      ],
    }));
    expect(parseReplayMetadata(filePath).cloudField).toEqual([[5, 0, 0, 'f'.repeat(32), 0], [8.5, 0.5, -0.25, 'a8' + 'f'.repeat(28) + 'ed', 0]]);
    expect(replayCloudCells(Buffer.from([0x01, 0xf7]))).toBe('107f');
  });

  it('reads every weather packet of a long stream, with its rain', () => {
    // Weather packets past the 30 windows a sampled scan would have read: every one counts.
    const filePath = path.join(tempDir, 'long_weather.vcr');
    const slices = Array.from({length: 4000}, (_, i) => ({sTime: i, driverSlot: 1, x: i, y: 0, z: 0, throttle: 100, brake: 0,
      ...(i % 400 === 0 ? {weather: {rainIntensity: i / 40}} : {})}));
    fs.writeFileSync(filePath, createSliceVcrBuffer({trackName: 'Spa_Long', slices}));
    const field = parseReplayMetadata(filePath).cloudField ?? [];
    expect(field.map(sample => [sample[0], sample[4]])).toEqual(Array.from({length: 10}, (_, i) => [i * 400, i * 10]));
  });

  it("reads the session's start time of day from the first weather packet (byte 78, quarter hours), and none without a packet", () => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- writes into this describe's `tempDir`; the rule misses that reference
    const write = (name: string, weather?: { timeOfDayQuarter: number }) => {
      const filePath = path.join(tempDir, name);
      fs.writeFileSync(filePath, createSliceVcrBuffer({ trackName: 'Sebring_Dusk', slices: [{ sTime: 5.0, driverSlot: 1, x: 0, y: 0, z: 0, throttle: 100, brake: 0, weather }] }));
      return parseReplayMetadata(filePath).sessionStartMinute;
    };
    expect(write('dusk_session.vcr', { timeOfDayQuarter: 76 })).toBe(19 * 60);
    expect(write('no_weather_session.vcr')).toBeNull();
  });

  it('reads the cloud variant of each cell code from the sky setup packet, and none from a replay without one', () => {
    const variants = ['01', '01', '01', '01', '01', '01', '02', '01', '01', '03', '02', '03', '02', '01', '02'];
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- writes into this describe's `tempDir`; the rule misses that reference
    const write = (name: string, cloudVariants?: string[]) => {
      const filePath = path.join(tempDir, name);
      fs.writeFileSync(filePath, createSliceVcrBuffer({ trackName: 'Spa_Cloud_Variants', slices: [{ sTime: 5.0, driverSlot: 1, x: 0, y: 0, z: 0, throttle: 100, brake: 0, weather: { cloudVariants } }] }));
      return parseReplayMetadata(filePath).cloudVariants;
    };
    expect(write('cloud_variants.vcr', variants)).toEqual(variants);
    expect(write('cloud_no_variants.vcr')).toBeNull();
    expect(replayCloudVariants(Buffer.concat([Buffer.alloc(5), Buffer.from('01\0x2\0'.repeat(8), 'latin1')]))).toBeNull();
  });
});

