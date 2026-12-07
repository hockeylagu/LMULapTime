import {
  AlwaysDepth, BackSide, BatchedMesh, DoubleSide, FrontSide, GLSL3, InstancedMesh, Line, Mesh, MeshDepthMaterial, Object3D, OrthographicCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, Sprite, type Material, type PerspectiveCamera, type Side, type Texture, type Vector4,
  type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { trackShadowEye } from '../scenery/materials/billboardCard.js';
import { composedCutOut, composedMaterial, composedVariant } from '../shaders/composer.js';
import { depthCutOutPart, depthTemplate } from '../shaders/depthTemplate.js';

/** One rectangle (texels) of a depth target and the sun camera that fills it. */
/** A tile to draw: its viewport, its sun camera and the depth offset its casters draw with (polygon offset factor and units). */
export interface ShadowLayer { viewport: Vector4; light: OrthographicCamera; depthBias: {slope: number; units: number} }

/** Draws the shadow casters of a scene into rectangles of a depth target, from sun cameras. */
export interface ShadowCasterPass {
  /**
   * Draws every caster at least `minCasterM` across into each layer's viewport of `target`, cleared first, seen from its light;
   * blended see-through surfaces cast none. The scene is walked and its materials swapped once for all layers; each layer's render
   * still culls by its own camera. `view` is the camera the frame is seen from (camera-facing cards turn toward it). `dynamic`
   * objects are left out.
   */
  draw(target: WebGLRenderTarget, layers: readonly ShadowLayer[], view: PerspectiveCamera | OrthographicCamera,
    dynamic: readonly Object3D[], minCasterM: number): void;
  /**
   * Draws only the casters under `roots` into each layer's viewport of `target`, over what is there (no clear), by the same rules as
   * `draw`. Walks and swaps just those roots, once for all layers. With `base` (a target of `target`'s size and depth type), each tile
   * first takes the depth of `base` at the same texels, so the roots are drawn over it.
   */
  drawRoots(target: WebGLRenderTarget, layers: readonly ShadowLayer[], view: PerspectiveCamera | OrthographicCamera, roots: readonly Object3D[],
    base?: WebGLRenderTarget): void;
  /**
   * Links, off the main thread where the context can, the depth programs the casters under `roots` draw with into `target`: a
   * caster's first shadow draw would otherwise link its program in the frame (a cut-out's 30-45 ms shadow pass at Spa).
   */
  compile(target: WebGLRenderTarget, roots: readonly Object3D[]): Promise<unknown>;
  /** Frees the pass's depth materials and depth-copy quad, and lets go of the textures they cut by. */
  dispose(): void;
}

const OPPOSITE: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };

/**
 * The faces a single-sided caster draws, as the reference's shadow pass culls: an opaque one its visible side, an alpha-cut one the
 * other (a fence card casts from the back of its pair). A two-sided caster draws both; a material's own `shadowSide` wins (foliage).
 */
function casterSide(material: Material, alphaCut: boolean): Side {
  return alphaCut ? OPPOSITE[material.side] : material.side;
}

/**
 * Blended see-through surfaces (glass, windscreens) cast no sun shadow: the sun lights a cockpit through its windscreen. Cut-outs
 * (an alpha test or alpha to coverage) still cast their opaque part.
 */
const castsShadow = (material: Material) => !material.transparent || material.alphaTest > 0 || material.alphaToCoverage;
/** What a blended surface draws with in the pass: nothing. */
const NO_SHADOW = new MeshDepthMaterial({ visible: false });

/**
 * How a caster draws: three builds a batched, an instanced and a plain mesh's program apart, so a depth material drawn by two kinds
 * looks its program up again at every switch between them.
 */
type CasterKind = 'batch' | 'instanced' | 'mesh';
const kindOf = (mesh: Mesh): CasterKind => mesh instanceof BatchedMesh ? 'batch' : mesh instanceof InstancedMesh ? 'instanced' : 'mesh';

/**
 * A quad over the viewport that writes, at each texel, the depth `baseDepth` holds at the same texel (no colour). A depth texture's
 * region is copied by drawing, not by a framebuffer blit: Direct3D 11 copies a depth resource only whole, and a blit of part of one
 * there (WebGL on Windows) silently copies nothing.
 */
function depthCopyQuad(): {scene: Scene; camera: OrthographicCamera; material: ShaderMaterial; geometry: PlaneGeometry} {
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: {baseDepth: {value: null}},
    vertexShader: 'void main() { gl_Position = vec4( position.xy * 2.0, 0.0, 1.0 ); }',
    fragmentShader: `precision highp sampler2D;
      uniform sampler2D baseDepth;
      void main() { gl_FragDepth = texelFetch( baseDepth, ivec2( gl_FragCoord.xy ), 0 ).r; }`,
    depthTest: true, depthFunc: AlwaysDepth, depthWrite: true, colorWrite: false,
  });
  const geometry = new PlaneGeometry(1, 1), quad = new Mesh(geometry, material), scene = new Scene();
  quad.frustumCulled = false;
  scene.add(quad);
  return {scene, camera: new OrthographicCamera(), material, geometry};
}

export function createShadowCasterPass(renderer: WebGLRenderer, scene: Scene): ShadowCasterPass {
  let depthCopy: ReturnType<typeof depthCopyQuad> | null = null;
  // Casters that draw the same way share one depth material, so the pass draws them one after another without switching material
  // (every switch uploads the material's uniforms again): keyed by the caster's kind, the card turn, side, alpha cut and what the
  // cut reads (a composed surface's own cut-out, a built-in material's textures).
  const depthMaterials = new Map<string, Material>();
  // The key's result per scene material and caster kind, so the key is built once.
  let byMaterial = new WeakMap<Material, Partial<Record<CasterKind, Material>>>();
  // The dispose listeners a cut-out's depth material put on, taken off when the pass goes.
  const listening: Array<() => void> = [];
  const depthOf = (mesh: Mesh, material: Material): Material => {
    if (!castsShadow(material)) return NO_SHADOW;
    const kind = kindOf(mesh);
    let known = byMaterial.get(material);
    if (!known) { known = {}; byMaterial.set(material, known); }
    const found = known[kind];
    if (found) return found;
    const alphaTest = material.alphaToCoverage ? 0.5 : material.alphaTest;
    const custom = mesh.customDepthMaterial ?? null, side = material.shadowSide ?? casterSide(material, alphaTest > 0);
    // A composed surface cuts by its own cut-out, read where the surface reads it (its uniforms, shared: the depth material is the
    // surface's own); a built-in material by its map and alpha map, as three's depth material reads them.
    const source = material as Material & {map?: Texture | null; alphaMap?: Texture | null}, composed = alphaTest > 0 ? composedCutOut(material) : null;
    const [map, alphaMap] = alphaTest > 0 && !composed ? [source.map ?? null, source.alphaMap ?? null] : [null, null];
    const key = `${kind}|${custom?.uuid ?? ''}|${side}|${alphaTest}|${composed ? `cut${material.id}` : `${map?.id ?? ''}|${alphaMap?.id ?? ''}`}`;
    let depth = depthMaterials.get(key);
    if (depth) { known[kind] = depth; return depth; }
    const parts = composed ? [depthCutOutPart(composed)] : [];
    // Camera-facing cards keep their shadow-pass turn (the composed depth material of billboardCard.ts).
    if (custom) {
      if (map || alphaMap) throw Error(`Material ${material.name || material.type} cuts by a map of its own, which a card's shadow does not read`);
      depth = composedVariant(custom, parts, {side, alphaTest});
    } else depth = composed ? composedMaterial(depthTemplate, parts, {side, alphaTest}) : new MeshDepthMaterial({side, alphaTest, map, alphaMap});
    depthMaterials.set(key, depth); known[kind] = depth;
    // A depth material that cuts goes with what it cuts by: a composed surface, a built-in's textures.
    const drop = () => { depth.dispose(); depthMaterials.delete(key); byMaterial = new WeakMap(); };
    if (composed) { material.addEventListener('dispose', drop); listening.push(() => material.removeEventListener('dispose', drop)); }
    for (const texture of [map, alphaMap]) if (texture) { texture.addEventListener('dispose', drop); listening.push(() => texture.removeEventListener('dispose', drop)); }
    return depth;
  };
  /**
   * Gives each shadow caster under `roots` its depth material and hides everything else (`hide`, other meshes, lines, points,
   * sprites) for the pass; `restore` puts them back. `casters` are the meshes that draw.
   */
  const swapCasters = (roots: readonly Object3D[], hide: readonly Object3D[], minCasterM: number) => {
    const hidden: Object3D[] = [], swapped: [Mesh, Material | Material[]][] = [];
    /**
     * The casting batches that sort their instances (see-through materials): depth needs no order, and a sorting batch builds and
     * re-sends its draw list at each draw, for every shadow layer (part of the 17-58 lists re-sent a frame in the shadow passes,
     * Road Atlanta to Le Mans races, 2026-12-06).
     * Not sorting here, it draws the list its last sorted draw made; a change of its instances' visibility still rebuilds it.
     */
    const unsorted: BatchedMesh[] = [];
    for (const object of hide) if (object.visible) { object.visible = false; hidden.push(object); }
    for (const root of roots) root.traverseVisible(object => {
      if (object instanceof Mesh) {
        const mesh = object as Mesh, geometry = mesh.geometry;
        // A batch's own bounds cover its instances; its geometry is the whole reserved buffer, unused space included. Without a
        // floor every caster draws: no size to measure.
        const bounds = mesh instanceof BatchedMesh ? mesh : geometry, sized = minCasterM > 0;
        if (mesh.castShadow && sized && !bounds.boundingSphere) bounds.computeBoundingSphere();
        if (mesh.castShadow && (!sized || 2 * bounds.boundingSphere!.radius * mesh.matrixWorld.getMaxScaleOnAxis() >= minCasterM)) {
          swapped.push([mesh, mesh.material]);
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map(material => depthOf(mesh, material)) : depthOf(mesh, mesh.material);
          if (mesh instanceof BatchedMesh && mesh.sortObjects) { mesh.sortObjects = false; unsorted.push(mesh); }
          return;
        }
        hidden.push(mesh);
      } else if (object instanceof Line || object instanceof Points || object instanceof Sprite) hidden.push(object);
    });
    for (const object of hidden) object.visible = false;
    return {
      casters: swapped.map(([mesh]) => mesh),
      restore: () => {
        for (const [mesh, material] of swapped) mesh.material = material;
        for (const batch of unsorted) batch.sortObjects = true;
        for (const object of hidden) object.visible = true;
      },
    };
  };
  // The pass draws only shadow casters, each with its depth material; everything else is hidden for it, then restored.
  const render = (target: WebGLRenderTarget, layers: readonly ShadowLayer[], view: PerspectiveCamera | OrthographicCamera,
    roots: readonly Object3D[], hide: readonly Object3D[], minCasterM: number, clear: boolean, base?: WebGLRenderTarget) => {
    if (!layers.length || (!roots.length && !base)) return;
    const {restore} = swapCasters(roots, hide, minCasterM);
    // The frame has updated the world matrices before its shadow passes; a root rendered on its own would have three walk its tree
    // again for every layer (render() updates a root whose auto update is on), the cars' whole tree each time.
    const updating = roots.filter(root => root.matrixWorldAutoUpdate);
    for (const root of updating) root.matrixWorldAutoUpdate = false;
    trackShadowEye(view);
    const depth = renderer.state.buffers.depth, reversed = depth.getReversed();
    const previous = renderer.getRenderTarget(), autoClear = renderer.autoClear, scissorTest = renderer.getScissorTest();
    if (base) {
      depthCopy ??= depthCopyQuad();
      depthCopy.material.uniforms.baseDepth.value = base.depthTexture;
    }
    try {
      target.scissorTest = true;
      renderer.autoClear = false;
      // The shadow lookups compare plain depth (near 0, far 1), so this pass leaves the scene's reversed depth range.
      depth.setReversed(false);
      for (const {viewport, light, depthBias} of layers) {
        target.viewport.copy(viewport); target.scissor.copy(viewport);
        for (const caster of depthMaterials.values()) {
          caster.polygonOffset = true; caster.polygonOffsetFactor = depthBias.slope; caster.polygonOffsetUnits = depthBias.units;
        }
        renderer.setRenderTarget(target);
        if (clear) renderer.clear(false, true, false);
        // Each tile first takes its base depth, as stored, at the same texels.
        if (base) renderer.render(depthCopy!.scene, depthCopy!.camera);
        for (const root of roots) renderer.render(root, light);
      }
    } finally {
      depth.setReversed(reversed);
      renderer.setRenderTarget(previous); renderer.autoClear = autoClear; renderer.setScissorTest(scissorTest);
      restore();
      for (const root of updating) root.matrixWorldAutoUpdate = true;
    }
  };
  // Any camera serves a compile: a depth program reads no light; the sun cameras are the pass's caller's.
  const compileCamera = new OrthographicCamera();
  return {
    draw: (target, layers, view, dynamic, minCasterM) => render(target, layers, view, [scene], dynamic, minCasterM, true),
    drawRoots: (target, layers, view, roots, base) => render(target, layers, view, roots, [], 0, false, base),
    compile(target, roots) {
      // The programs as the pass draws them: into its target (the output colour space), on plain depth, every caster whatever its
      // size; the materials and the depth range go back once the compile has read them (the links then finish off the frame).
      // three's compile links a program for every mesh it walks, hidden or not: it walks only the casters, with their depth materials,
      // and not a batch's stand-in parts (in no camera layer: no pass draws them).
      const {casters, restore} = swapCasters(roots, [], 0), depth = renderer.state.buffers.depth, reversed = depth.getReversed(), previous = renderer.getRenderTarget();
      const view = new Object3D();
      view.traverse = callback => { for (const caster of casters) if (caster.layers.mask !== 0) callback(caster); };
      try {
        depth.setReversed(false);
        renderer.setRenderTarget(target);
        return renderer.compileAsync(view, compileCamera, scene);
      } finally {
        depth.setReversed(reversed);
        renderer.setRenderTarget(previous);
        restore();
      }
    },
    dispose() {
      for (const stopListening of listening) stopListening();
      listening.length = 0;
      for (const depth of depthMaterials.values()) depth.dispose();
      depthMaterials.clear(); byMaterial = new WeakMap();
      if (depthCopy) { depthCopy.geometry.dispose(); depthCopy.material.dispose(); depthCopy = null; }
    },
  };
}
