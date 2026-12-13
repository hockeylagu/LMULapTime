import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { sceneryTexturePath } from '../../shared/packageContract/paths.js';

// Only the small first-view files belong in a batch. Larger requests use the ordinary streaming route.
const MAX_STORED = 16 * 1024 * 1024, MAX_DECODED = 32 * 1024 * 1024;

/** Package textures are single zstd frames. Read the optional content size without decoding GPU blocks on the server. */
function decodedLength(frame: Buffer): number {
  if (frame.readUInt32LE(0) !== 0xfd2fb528) throw Error('Invalid zstd frame');
  const flags = frame[4], singleSegment = (flags & 32) !== 0;
  // A window descriptor follows the flags unless single-segment. Package frames use no dictionary.
  const offset = singleSegment ? 5 : 6;
  const width = [singleSegment ? 1 : 0, 2, 4, 8][flags >> 6];
  if (!width || (flags & 0x0b) !== 0) throw Error('Unsupported zstd frame');
  if (width === 8) return Number(frame.readBigUInt64LE(offset));
  return frame.readUIntLE(offset, width) + (width === 2 ? 256 : 0);
}

export async function textureBundle(root: string, sizes: ReadonlyMap<string, number>, hashes: string[]): Promise<Buffer | null> {
  let total = 0;
  for (const hash of hashes) {
    const size = sizes.get(hash);
    if (!size) return null;
    total += size;
  }
  if (total > MAX_STORED) return null;
  try {
    const frames = await Promise.all(hashes.map(async hash => {
      const file = await realpath(path.join(root, sceneryTexturePath(hash)));
      const relative = path.relative(root, file);
      if (relative.startsWith('..') || path.isAbsolute(relative)) throw Error('Escaping texture path');
      const info = await stat(file);
      if (!info.isFile() || info.size !== sizes.get(hash)) throw Error('Invalid texture file');
      return readFile(file);
    }));
    const lengths = Buffer.alloc(frames.length * 4);
    let decoded = 0;
    for (const [index, frame] of frames.entries()) {
      const length = decodedLength(frame);
      decoded += length;
      if (!length || decoded > MAX_DECODED) return null;
      lengths.writeUInt32LE(length, index * 4);
    }
    // HTTP zstd decodes concatenated frames. Only the length table (at most 128 bytes) needs compression.
    return Buffer.concat([zstdCompressSync(lengths), ...frames]);
  } catch { return null; }
}
