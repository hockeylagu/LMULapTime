import { BufferAttribute, BufferGeometry, Camera, InterleavedBufferAttribute, Mesh, MeshBasicMaterial, Scene, WebGLRenderTarget, type InterleavedBuffer, type Object3D, type WebGLRenderer } from 'three';

/**
 * Ends an upload slice once enough time or bytes went out: called after each upload with its bytes, it returns the wait for the
 * next slice, or nothing while this one has room. Slices may share a budget, so the caller asks again (with 0) after a wait, just
 * before its next upload.
 */
export type UploadSlice = (bytes: number) => Promise<void> | undefined;

/** A geometry's GPU buffers, as the renderer uploads them: an interleaved attribute's shared buffer once. */
function buffersOf(geometry: BufferGeometry): (BufferAttribute | InterleavedBuffer)[] {
  const attributes = [...Object.values(geometry.attributes), ...(geometry.index ? [geometry.index] : [])];
  return [...new Set(attributes.map(attribute => (attribute instanceof InterleavedBufferAttribute ? attribute.data : attribute)))];
}

/**
 * The bytes an upload of `buffers` sends, those whose version is not the one `sent` last uploaded: a changed buffer's ranges, or the
 * whole buffer (a first upload). A batch changes after its first upload as later chunks add their parts to it.
 */
function pendingBytes(buffers: readonly (BufferAttribute | InterleavedBuffer)[], sent: readonly number[] | undefined): number {
  return buffers.reduce((sum, buffer, i) => {
    if (sent?.[i] === buffer.version) return sum;
    const ranges = buffer.updateRanges, unit = buffer.array.BYTES_PER_ELEMENT;
    return sum + (sent && ranges.length > 0 ? ranges.reduce((bytes, range) => bytes + range.count * unit, 0) : buffer.array.byteLength);
  }, 0);
}

export function createGeometryWarmup(renderer: WebGLRenderer) {
  const target = new WebGLRenderTarget(1, 1), material = new MeshBasicMaterial({colorWrite: false, depthWrite: false});
  const empty = new BufferGeometry(), probe = new Mesh(empty, material), scene = new Scene();
  /** Each geometry's buffer versions as last uploaded (`buffersOf` order). */
  const uploaded = new WeakMap<BufferGeometry, number[]>();
  probe.frustumCulled = false;
  scene.add(probe);
  let disposed = false;
  // The probe's program links now, while nothing else compiles: linked on its first draw, it waits on the main thread behind
  // the programs of the chunks that arrived with it. A program is shared by geometry with the same kinds of attributes.
  const typical = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)).setAttribute('normal', new BufferAttribute(new Float32Array(9), 3));
  const before = renderer.getRenderTarget();
  probe.geometry = typical; renderer.setRenderTarget(target);
  renderer.compile(scene, new Camera());
  probe.geometry = empty; renderer.setRenderTarget(before); typical.dispose();
  return {
    /**
     * Uploads `root`'s geometry, one geometry after another, each followed by `slice` with its bytes: what is new, or changed
     * since its last upload here.
     */
    async upload(root: Object3D, camera: Camera, signal: AbortSignal, slice: UploadSlice): Promise<void> {
      const geometries = new Set<BufferGeometry>();
      root.traverse(object => {
        // A mesh in no camera layer is never drawn (a batch's stand-in part): nothing of it goes to the GPU.
        if (!(object instanceof Mesh) || !object.visible || object.layers.mask === 0 || !(object.geometry instanceof BufferGeometry)) return;
        geometries.add((object as Mesh).geometry);
      });
      for (const geometry of geometries) {
        signal.throwIfAborted();
        if (disposed) return;
        const buffers = buffersOf(geometry), sent = uploaded.get(geometry);
        if (sent && buffers.length === sent.length && buffers.every((buffer, i) => buffer.version === sent[i])) continue;
        // Counted before the upload: a batch lets its CPU copy go once uploaded (releaseBatchOnUpload).
        const bytes = pendingBytes(buffers, sent), previous = renderer.getRenderTarget(), sorted = renderer.sortObjects;
        try {
          probe.geometry = geometry;
          renderer.setRenderTarget(target);
          // Sorting the lone probe would compute the geometry's bounding sphere for its depth: a pass over every vertex of a
          // batch's whole buffer, whose sphere nothing else reads (0.24 s of a lap's load, 2026-11-18).
          renderer.sortObjects = false;
          renderer.render(scene, camera);
          uploaded.set(geometry, buffers.map(buffer => buffer.version));
        } finally {
          renderer.sortObjects = sorted;
          probe.geometry = empty;
          renderer.setRenderTarget(previous);
        }
        // oxlint-disable-next-line no-await-in-loop -- GPU uploads yield between slices
        for (let wait = slice(bytes); wait; wait = slice(0)) await wait;
      }
    },
    dispose() { disposed = true; target.dispose(); material.dispose(); empty.dispose(); },
  };
}
