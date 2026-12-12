import fs from 'node:fs';

export interface TelemetrySource {
  filePath: string;
  mtimeMs: number;
  fileSizeBytes: number;
}

export function sameRecordingFile(a: TelemetrySource, b: TelemetrySource): boolean {
  return a.filePath === b.filePath && a.mtimeMs === b.mtimeMs && a.fileSizeBytes === b.fileSizeBytes;
}

/** Use the same millisecond precision as the directory scan. Never open a replacement under an old link. */
export function recordingState(file: TelemetrySource): 'current' | 'missing' | 'changed' {
  if (!file.filePath) return 'missing';
  try {
    const stat = fs.statSync(file.filePath);
    return sameRecordingFile(file, { filePath: file.filePath, mtimeMs: Math.floor(stat.mtimeMs), fileSizeBytes: stat.size }) ? 'current' : 'changed';
  } catch {
    return 'missing';
  }
}
