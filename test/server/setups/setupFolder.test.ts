import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { carSetupFiles, listSetupFiles } from '../../../server/setups/setupFolder.js';
import { svmText } from './svmFixture.js';

describe('setup files folder', () => {
  let root: string;
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-settings-')); });
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(root, { recursive: true, force: true }); });

  const write = (folder: string, name: string, text: string, savedMs?: number): string => {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    const file = path.join(root, folder, name);
    fs.writeFileSync(file, text);
    if (savedMs !== undefined) fs.utimesSync(file, savedMs / 1000, savedMs / 1000);
    return file;
  };

  it('lists the .svm files one folder down with their car, notes and write time; a missing folder lists nothing', async () => {
    expect(await listSetupFiles(path.join(root, 'missing'))).toEqual([]);
    write('Bahrain', 'Quali.svm', svmText({ changes: { GENERAL: { Notes: '"Low fuel"' } } }), Date.UTC(2026, 10, 1));
    write('Bahrain', 'Bahrain.rrbin', 'binary');
    write('Lemans', 'Night.SVM', svmText({ veh: null, vehicleClass: 'ELMS2025 LMP2_ELMS Oreca_07' }));
    write('Lemans', 'Mod.svm', svmText({ veh: null, vehicleClass: 'Mod_Car' }));
    fs.writeFileSync(path.join(root, 'Top.svm'), svmText());
    const files = await listSetupFiles(root);
    expect(files.map(file => [file.folder, file.name, file.car?.model ?? null]).sort((a, b) => String(a[1]).localeCompare(String(b[1])))).toEqual([
      ['Lemans', 'Mod', null], ['Lemans', 'Night', 'Oreca 07'], ['Bahrain', 'Quali', 'BMW M4 LMGT3'],
    ]);
    const quali = files.find(file => file.name === 'Quali')!;
    expect(quali).toMatchObject({ notes: 'Low fuel', savedTimestamp: Date.UTC(2026, 10, 1) });
    expect(quali.settings.get('VM_REAR_WING')?.label).toBe('8.8 deg');
    expect(carSetupFiles(files, { carClass: 'LMP2_ELMS', model: 'Oreca 07' }).map(file => file.name)).toEqual(['Night']);
    expect(carSetupFiles(files, { carClass: 'LMP2', model: 'Oreca 07' })).toEqual([]);
  });

  it('reads a file again only when it changed, and forgets a deleted file', async () => {
    const file = write('Spa', 'Race.svm', svmText(), Date.UTC(2026, 10, 1));
    const read = vi.spyOn(fs.promises, 'readFile');
    expect((await listSetupFiles(root))[0].settings.get('VM_REAR_WING')?.label).toBe('8.8 deg');
    await listSetupFiles(root);
    expect(read).toHaveBeenCalledTimes(1);
    write('Spa', 'Race.svm', svmText({ changes: { REARWING: { RWSetting: '24//9.3 deg' } } }), Date.UTC(2026, 10, 2));
    const [changed] = await listSetupFiles(root);
    expect(read).toHaveBeenCalledTimes(2);
    expect(changed).toMatchObject({ savedTimestamp: Date.UTC(2026, 10, 2) });
    expect(changed.settings.get('VM_REAR_WING')?.label).toBe('9.3 deg');
    fs.rmSync(file);
    expect(await listSetupFiles(root)).toEqual([]);
    // Written again with the old time and size, it is read again: the deleted entry is gone.
    write('Spa', 'Race.svm', svmText({ changes: { REARWING: { RWSetting: '24//9.3 deg' } } }), Date.UTC(2026, 10, 2));
    expect(await listSetupFiles(root)).toHaveLength(1);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('leaves out a file it cannot read and logs it once until it changes', async () => {
    write('Spa', 'Locked.svm', svmText(), Date.UTC(2026, 10, 1));
    write('Spa', 'Good.svm', svmText(), Date.UTC(2026, 10, 1));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const readFile = fs.promises.readFile.bind(fs.promises);
    vi.spyOn(fs.promises, 'readFile').mockImplementation(((file: fs.PathLike, options: unknown) => (String(file).endsWith('Locked.svm')
      ? Promise.reject(new Error('EBUSY')) : readFile(file, options as BufferEncoding))) as typeof fs.promises.readFile);
    expect((await listSetupFiles(root)).map(file => file.name)).toEqual(['Good']);
    expect((await listSetupFiles(root)).map(file => file.name)).toEqual(['Good']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Locked.svm');
  });
});
