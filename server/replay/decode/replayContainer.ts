import fs from 'node:fs';

export const STREAM_PREFIX_OFFSET = 57;
export const FIRST_SLICE_OFFSET = STREAM_PREFIX_OFFSET + 4;
export const HEADER_READ_BYTES = 64;

export function requireMetadataSize(size: number, filePath: string): void {
  if (size < HEADER_READ_BYTES) throw new Error(`Invalid LMU replay file: file too small (${size} bytes) in ${filePath}`);
}

/** The caller owns the descriptor. Surface streams can lack metadata, so only metadata reads require it. */
export function readReplayContainer(fd: number, filePath: string, reader: 'metadata' | 'trajectory' | 'surface') {
  const stat = fs.fstatSync(fd);
  const head = Buffer.alloc(HEADER_READ_BYTES);
  fs.readSync(fd, head, 0, head.length, 0);
  if (head.toString('ascii', 45, 49) !== 'IRSR') {
    // Metadata reports a short file before a missing tag. Other readers check the tag first.
    if (reader === 'metadata') requireMetadataSize(stat.size, filePath);
    const label = reader === 'surface' ? 'replay' : 'LMU replay';
    throw new Error(`Invalid ${label} file: missing IRSR magic tag in ${filePath}`);
  }
  const metaOffset = head.readUInt32LE(53);
  return { fd, filePath, stat, metaOffset, frameStreamEnd: Math.min(metaOffset, stat.size) };
}
