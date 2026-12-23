import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isBuildStale, lastCodeChange } from '../../../tools/release/launchRelease.mjs';

describe('release launcher build check', () => {
  let root: string;
  const write = (file: string, seconds: number) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, '');
    fs.utimesSync(target, seconds, seconds);
  };
  const touchFolder = (folder: string, seconds: number) => { fs.utimesSync(path.join(root, folder), seconds, seconds); };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-release-'));
    write('src/pages/page.ts', 100);
    touchFolder('src/pages', 100);
    touchFolder('src', 100);
  });
  afterEach(() => { fs.rmSync(root, { recursive: true }); });

  it('builds when there is no build', () => {
    expect(isBuildStale(root)).toBe(true);
  });

  it('keeps a build newer than its source', () => {
    write('dist/index.html', 200);
    expect(isBuildStale(root)).toBe(false);
  });

  it('dates the code by its UI and server files, not by the database and recordings', () => {
    write('server/routes/page.ts', 150);
    touchFolder('server/routes', 150);
    write('server/lmu_cache.db-wal', 900);
    write('server/live-captures/race.duckdb', 900);
    expect(lastCodeChange(root)).toBe(150_000);
    write('src/pages/page.ts', 400);
    expect(lastCodeChange(root)).toBe(400_000);
  });

  it('builds again after an edit, a deleted file or an updated dependency', () => {
    write('dist/index.html', 200);
    write('src/pages/page.ts', 300);
    expect(isBuildStale(root)).toBe(true);
    write('src/pages/page.ts', 100);
    touchFolder('src/pages', 300);
    expect(isBuildStale(root)).toBe(true);
    touchFolder('src/pages', 100);
    write('package-lock.json', 300);
    expect(isBuildStale(root)).toBe(true);
  });
});
