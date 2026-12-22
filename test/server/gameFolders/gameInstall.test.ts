import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectGameFolders, foldersOf, parseLibraryFolders, userDataFrom } from '../../../server/gameFolders/gameInstall.js';

const install = (library: string): string => {
  const userData = path.join(library, 'steamapps', 'common', 'Le Mans Ultimate', 'UserData');
  fs.mkdirSync(path.join(userData, 'player'), { recursive: true });
  return userData;
};
const steamListing = (steam: string, libraries: string[]) => {
  fs.mkdirSync(path.join(steam, 'steamapps'), { recursive: true });
  const rows = libraries.map((library, i) => `\t"${i}"\n\t{\n\t\t"path"\t\t"${library.replaceAll('\\', '\\\\')}"\n\t\t"label"\t\t""\n\t}`);
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n${rows.join('\n')}\n}\n`);
};

describe('finding the game', () => {
  let root: string;
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-install-')); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("reads the library paths of Steam's list", () => {
    expect(parseLibraryFolders('"libraryfolders" { "0" { "path" "C:\\\\Program Files (x86)\\\\Steam" "label" "" } "1" { "path"\t\t"F:\\\\Games" } }'))
      .toEqual(['C:\\Program Files (x86)\\Steam', 'F:\\Games']);
    expect(parseLibraryFolders('')).toEqual([]);
  });

  it('finds the game in another library of the default Steam folder', () => {
    const steam = path.join(root, 'Steam');
    const library = path.join(root, 'Games');
    const userData = install(library);
    steamListing(steam, [steam, library]);
    expect(detectGameFolders(steam, () => { throw new Error('the registry is not needed'); })).toEqual(foldersOf(userData));
  });

  it("follows the registry to a Steam installed elsewhere, and falls back to Steam's default location", () => {
    const missing = path.join(root, 'none');
    const steam = path.join(root, 'OtherSteam');
    const userData = install(steam);
    expect(detectGameFolders(missing, () => steam)).toEqual(foldersOf(userData));
    expect(detectGameFolders(missing, () => null).resultsDir)
      .toBe(path.join(missing, 'steamapps', 'common', 'Le Mans Ultimate', 'UserData', 'LOG', 'Results'));
  });

  it('takes the folder in, at or around the game a person may paste', () => {
    const library = path.join(root, 'Games');
    const userData = install(library);
    for (const pasted of [userData, path.join(userData, 'LOG', 'Results'), path.dirname(userData), library]) {
      expect(userDataFrom(pasted)).toBe(userData);
    }
    expect(userDataFrom(root)).toBeNull();
    // Another program's `UserData` is not the game's.
    const other = path.join(root, 'Browser', 'UserData');
    fs.mkdirSync(other, { recursive: true });
    expect(userDataFrom(other)).toBeNull();
  });
});
