import { parentPort } from 'node:worker_threads';
import { LmuParser } from '../../sessions/parser.js';
import { parseReplayMetadata } from '../../replay/decode/replayParser.js';
import type { ReplayFileEntry } from '../../sessions/sessionXmlTypes.js';
import { buildRoadWater } from '../../replay/decode/replaySurface.js';
import { encodeRoadWater } from '../replay/dbRoadWaterStore.js';

const port = parentPort;
if (!port) throw new Error('File ingest worker requires a parent port');
port.on('message', (input: { kind: 'xml' | 'replay' | 'roadWater'; filePath: string; playerName?: string; replays?: ReplayFileEntry[]; elements?: number }) => {
  try {
    if (input.kind === 'roadWater') {
      port.postMessage({ type: 'result', result: encodeRoadWater(buildRoadWater(input.filePath, input.elements ?? 0)) });
    } else if (input.kind === 'replay') {
      port.postMessage({ type: 'result', result: parseReplayMetadata(input.filePath, { playerName: input.playerName }) });
    } else {
      const parser = new LmuParser(undefined, undefined, { detectPlayer: false, readReplayMetadata: false });
      parser.configuredPlayerName = input.playerName || '';
      parser.addReplayEntries(input.replays || []);
      port.postMessage({ type: 'result', result: parser.parseSessionXml(input.filePath) });
    }
  } catch (error: unknown) {
    port.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
