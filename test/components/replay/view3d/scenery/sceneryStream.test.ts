import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { Group, type Object3D } from 'three';
import { createSceneryStream, type SceneryStreamDeps } from '../../../../../src/components/replay/view3d/scenery/sceneryStream.js';
import type { SceneryChunk } from '../../../../../shared/types/scenes/scenery.js';
import { testLayout } from './layoutFixture.js';

interface Pending { chunk: SceneryChunk; signal: AbortSignal; resolve: (root: Object3D) => void; reject: (error: Error) => void }

let pending: Pending[];
let deps: { [K in keyof SceneryStreamDeps]: Mock<SceneryStreamDeps[K]> };
const parent = () => new Group();
const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const ids = () => pending.map(entry => entry.chunk.id);
/** The chunk roots in the scene, by id. */
const joined = (group: Group) => group.children.map(child => child.name).sort();
/** Resolves every request waiting for this chunk id with a fresh root. */
async function finish(...chunkIds: string[]): Promise<void> {
  for (const id of chunkIds) {
    const entry = pending.find(candidate => candidate.chunk.id === id);
    if (!entry) throw Error(`${id} was never requested`);
    pending.splice(pending.indexOf(entry), 1);
    const root = new Group(); root.name = id; entry.resolve(root);
  }
  await settle();
}

beforeEach(() => {
  pending = [];
  deps = {
    load: vi.fn((chunk: SceneryChunk, signal: AbortSignal) => new Promise<Object3D>((resolve, reject) => {
      const entry = { chunk, signal, resolve, reject }; pending.push(entry);
      signal.addEventListener('abort', () => { pending.splice(pending.indexOf(entry), 1); reject(signal.reason as Error); });
    })),
    changed: vi.fn(), failed: vi.fn(),
  };
});

describe('sceneryStream', () => {
  it('requests the horizon at creation and keeps it resident for any view', async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    expect(ids()).toEqual(['horizon']);
    await finish('horizon');
    expect(group.getObjectByName('horizon')).toBeDefined();
    stream.update({ kind: 'lap', lapDistanceM: 2500 }); stream.update({ kind: 'free', x: 99999, z: 99999 });
    expect(joined(group)).toEqual(['horizon']);
  });

  it('loads under the camera first, then the window, then the rest of the circuit ahead, at most three at once', async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 });
    expect(ids()).toEqual(['s1', 's2', 's0']); // Window [700, 2500].
    const ready = vi.fn(); void stream.whenUnderView().then(ready);
    await settle(); expect(ready).not.toHaveBeenCalled();
    await finish('s1'); expect(ready).toHaveBeenCalledOnce();
    expect(ids()).toEqual(['s2', 's0', 's3']); // The rest of the lap ahead follows the window.
    await finish('s2', 's0');
    expect(ids()).toEqual(['s3', 'p0']);
    await finish('s3', 'p0');
    expect(joined(group)).toEqual(['horizon', 'p0', 's0', 's1', 's2', 's3']);
    stream.update({ kind: 'lap', lapDistanceM: 100 });
    expect(ids()).toEqual([]); // Everything is loaded: nothing is fetched again.
  });

  it('loads only the first view (all at once), which is ready without the horizon, then the rest of the window', async () => {
    const stream = createSceneryStream(testLayout(), parent(), deps);
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 }); // Before the horizon arrives, as on the first load.
    expect(ids()).toEqual(['horizon', 's1']);
    const ready = vi.fn(); void stream.whenUnderView().then(ready);
    await finish('s1');
    expect(ready).toHaveBeenCalledOnce(); // The horizon is still loading.
    expect(ids()).toEqual(['horizon', 's2', 's0']);
  });

  it('counts the chunks under the view that are resident, for the loading bar', async () => {
    const stream = createSceneryStream(testLayout(), parent(), deps);
    expect(stream.underView()).toEqual({resident: 0, total: 0});
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 });
    expect(stream.underView()).toEqual({resident: 0, total: 1});
    await finish('s1');
    expect(stream.underView()).toEqual({resident: 1, total: 1});
  });

  it('counts the whole circuit done, a failed chunk included, for the streaming note', async () => {
    const stream = createSceneryStream(testLayout(), parent(), deps);
    const total = stream.circuit().total;
    expect(stream.circuit()).toEqual({resident: 0, total});
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 });
    pending.find(entry => entry.chunk.id === 's1')!.reject(Error('broken'));
    await settle();
    expect(stream.circuit()).toEqual({resident: 2, total});
  });

  it("shows the resident chunks a venue probe's capture picks besides the view's, then the view's alone, reporting nothing", async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 }); await finish('s1', 's2', 's0'); await finish('s3', 'p0');
    stream.update({ kind: 'lap', lapDistanceM: 1600 }); await settle(); // s0 left the window and its margin at 1550.
    const visible = () => group.children.filter(child => child.visible).map(child => child.name).sort();
    const view = visible(), changes = deps.changed.mock.calls.length;
    expect(view).not.toContain('s0');
    stream.reveal(chunk => chunk.id === 's0');
    expect(visible()).toEqual([...view, 's0'].sort());
    stream.reveal(null);
    expect(visible()).toEqual(view); expect(deps.changed.mock.calls.length).toBe(changes);
  });

  it('adds a loaded root to the scene and reports each change', async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    await finish('horizon');
    expect(group.getObjectByName('horizon')?.parent).toBe(group);
    expect(deps.changed).toHaveBeenCalledOnce();
    stream.update({ kind: 'lap', lapDistanceM: 0 });
  });

  it('hides a chunk only after it leaves the window plus the hysteresis margin, and shows it again on return', async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 }); await finish('s1', 's2', 's0');
    const s0 = group.getObjectByName('s0')!;
    // s0 ends at 1000: it leaves the 300 m window at lap 1300, and the 250 m margin at lap 1550.
    stream.update({ kind: 'lap', lapDistanceM: 1400 }); await settle();
    expect(s0.visible).toBe(true);
    deps.changed.mockClear();
    stream.update({ kind: 'lap', lapDistanceM: 1600 });
    expect(s0.visible).toBe(false); expect(s0.parent).toBe(group); expect(deps.changed).toHaveBeenCalledOnce();
    expect(joined(group)).toContain('s0');
    deps.changed.mockClear();
    stream.update({ kind: 'lap', lapDistanceM: 1600 });
    expect(deps.changed).not.toHaveBeenCalled(); // Nothing toggled.
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 });
    expect(s0.visible).toBe(true); expect(deps.load.mock.calls.filter(call => call[0].id === 's0')).toHaveLength(1);
    expect(group.getObjectByName('horizon')!.visible).toBe(true);
  });

  it('adds a chunk that left the window while loading as hidden, and discards one that finishes after dispose', async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 });
    stream.update({ kind: 'free', x: 99999, z: 99999 });
    await finish('s2');
    expect(group.getObjectByName('s2')!.visible).toBe(false);
    // A loader that ignores the abort and resolves anyway must not put the root into the scene.
    const other = parent(), second = createSceneryStream(testLayout(), other, { ...deps, load: (chunk) => new Promise<Object3D>(resolve => { setTimeout(() => resolve(Object.assign(new Group(), { name: chunk.id })), 5); }) });
    second.update({ kind: 'lap', lapDistanceM: 1000.5 }); second.dispose();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(other.getObjectByName('s1')).toBeUndefined();
  });

  it('reports a failed chunk once, never retries it, and rejects whenUnderView', async () => {
    const stream = createSceneryStream(testLayout(), parent(), deps);
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 });
    const waiting = stream.whenUnderView(); const caught = waiting.then(() => Error("resolved"), (error: Error) => error);
    pending.find(entry => entry.chunk.id === 's1')!.reject(Error('boom'));
    expect((await caught).message).toBe('boom');
    expect(deps.failed).toHaveBeenCalledOnce();
    stream.update({ kind: 'lap', lapDistanceM: 1010 });
    expect(deps.load.mock.calls.filter(call => call[0].id === 's1')).toHaveLength(1);
    await expect(stream.whenUnderView()).rejects.toThrow('boom');
  });

  it('takes everything out of the scene on dispose, ignores later updates and settles late loads', async () => {
    const group = parent(), stream = createSceneryStream(testLayout(), group, deps);
    await finish('horizon');
    stream.update({ kind: 'lap', lapDistanceM: 1000.5 }); await finish('s1');
    const late = pending.find(entry => entry.chunk.id === 's2')!;
    stream.dispose();
    expect(group.children).toHaveLength(0);
    expect(late.signal.aborted).toBe(true);
    const calls = deps.load.mock.calls.length;
    stream.update({ kind: 'lap', lapDistanceM: 3000 }); expect(deps.load.mock.calls).toHaveLength(calls);
  });

  it('rejects current and future first-view waiters when disposed during loading', async () => {
    const stream = createSceneryStream(testLayout(), parent(), deps);
    stream.update({kind: 'lap', lapDistanceM: 1000.5});
    const waiting = stream.whenUnderView();
    stream.dispose();
    await expect(waiting).rejects.toMatchObject({name: 'AbortError'});
    await expect(stream.whenUnderView()).rejects.toMatchObject({name: 'AbortError'});
  });
});
