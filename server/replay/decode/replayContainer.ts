import fs from 'node:fs';

export const STREAM_PREFIX_OFFSET = 57;
export const FIRST_SLICE_OFFSET = STREAM_PREFIX_OFFSET + 4;
export const HEADER_READ_BYTES = 64;

/** The caller owns the descriptor. Surface streams can lack metadata, so only metadata reads require it. */
export function readReplayContainer(fd: number, filePath: string) {
  const stat = fs.fstatSync(fd);
  const head = Buffer.alloc(HEADER_READ_BYTES);
  const bytes = fs.readSync(fd, head, 0, head.length, 0);
  if (bytes < STREAM_PREFIX_OFFSET) throw new Error(`Invalid LMU replay file: file too small (${bytes} bytes) in ${filePath}`);
  if (head.toString('ascii', 45, 49) !== 'IRSR') throw new Error(`Invalid LMU replay file: missing IRSR magic tag in ${filePath}`);
  const metaOffset = head.readUInt32LE(53);
  return { fd, filePath, stat, metaOffset, frameStreamEnd: Math.min(metaOffset, stat.size) };
}
