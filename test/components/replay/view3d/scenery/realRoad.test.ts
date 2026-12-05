import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { REALROAD_NONE } from '../../../../../shared/packageContract/scenery.js';
import { surfaceMaterial } from '../../../../../src/components/replay/view3d/scenery/materials/surfaceProgram.js';
import { shaderParts, surfaceTextureUnits } from '../../../../../src/components/replay/view3d/scenery/materials/shaderParts.js';
import type { SurfaceConfig, SurfaceMap } from '../../../../../src/components/replay/view3d/scenery/materials/surfaceConfig.js';
import {
  ASSUMED_RUBBER, createPointGraph, createRealRoadSurface, fillVertexStates, fillVertexWater, gatherPointStates, medianWater, REALROAD_POINT_ATTRIBUTE,
  REALROAD_STATE_ATTRIBUTE, smoothPointWater, SURFACE_WATER_ATTRIBUTE,
} from '../../../../../src/components/replay/view3d/scenery/realRoad.js';
import { wetRoadPart } from '../../../../../src/components/replay/view3d/scenery/materials/wetRoad.js';
import { sceneValue } from '../../../../../src/components/replay/view3d/shaders/sceneBlock.js';
import { surface } from './surfaceFixture.js';

const map = (texture: string, uv: SurfaceMap['uv'] = 'uv0'): SurfaceMap => ({ texture, uv, scale: [1, 1], srgb: false });
const GROOVE = { albedo: [0.1, 0.11, 0.14], roughness: 0.6, specular: 0.5 };
const MARBLES = { albedo: [0.08, 0.08, 0.09], roughness: 0.9, specular: 0.175 };
const DUST = { albedo: [0.44, 0.41, 0.36], roughness: 0.95, specular: 0.5, overallScale: 0.5, marbleScale: 0.5 };

function road(flags: Record<string, string>, maps: Record<string, SurfaceMap> = {}): SurfaceConfig {
  return surface('road', { maps: { albedo: map('A'), ...maps }, flags, parameters: { groove: GROOVE, marbles: MARBLES, dust: DUST } });
}
function kerb(flags: Record<string, string>, maps: Record<string, SurfaceMap> = {}): SurfaceConfig {
  return surface('kerb', { maps: { albedo: map('A'), ...maps }, flags, parameters: { groove: GROOVE, marbles: MARBLES, dust: DUST, kerbBlend: { groove: 0.4, marbles: 0.2 } } });
}
function decal(flags: Record<string, string>, maps: Record<string, SurfaceMap> = {}): SurfaceConfig {
  return surface('roadDecal', { maps: { albedo: map('A'), ...maps }, flags });
}
const water = (geometry: BufferGeometry) => geometry.getAttribute(SURFACE_WATER_ATTRIBUTE) as BufferAttribute;
const literal = (config: SurfaceConfig) => shaderParts(config, { uniforms: false }).albedo.replace(/\s+/g, '');

describe('surface state attribute', () => {
  it('gathers each point the rubber and loose material of its element, none for a point without one', () => {
    const state = Uint8Array.from([10, 20, 30, 40, 50, 60, 70, 80]), out = new Uint8Array(6).fill(9);
    gatherPointStates(Uint32Array.from([1, REALROAD_NONE, 0]), state, out);
    expect([...out]).toEqual([50, 60, 0, 0, 10, 20]);
  });
  it('writes each vertex its point, none for a vertex without one or past the table', () => {
    const out = new Uint8Array(8).fill(9);
    fillVertexStates(Float32Array.from([1, -1, 0, 2]), Uint8Array.from([1, 2, 3, 4]), out);
    expect([...out]).toEqual([3, 4, 0, 0, 1, 2, 0, 0]);
  });
  it('gives each mesh naming points the assumed state, its points without an element none, and the track average the assumed rubber', () => {
    const surfaceState = createRealRoadSurface(Uint32Array.from([0, REALROAD_NONE, 1]), 2);
    const geometry = new BufferGeometry();
    geometry.setAttribute(REALROAD_POINT_ATTRIBUTE, new BufferAttribute(Float32Array.from([2, 0, 1]), 1));
    const plain = new BufferGeometry(), root = new Group().add(new Mesh(geometry), new Mesh(plain));
    surfaceState.prepare(root);
    const written = geometry.getAttribute(REALROAD_STATE_ATTRIBUTE) as BufferAttribute;
    expect([written.itemSize, written.normalized, [...written.array]]).toEqual([2, true, [ASSUMED_RUBBER, 0, ASSUMED_RUBBER, 0, 0, 0]]);
    expect(plain.getAttribute(REALROAD_STATE_ATTRIBUTE)).toBeUndefined();
    expect(sceneValue('surface_realRoadMedian')).toBe(Math.fround(ASSUMED_RUBBER / 255));
  });
  it('writes each vertex its point water, none without a point or past the points', () => {
    const out = new Uint8Array(4).fill(9);
    fillVertexWater(Float32Array.from([0, 1, 2, -1]), Uint8Array.from([200, 0, 40]), out);
    expect([...out]).toEqual([200, 0, 40, 0]);
    fillVertexWater(Float32Array.from([0, 5]), Uint8Array.from([7]), out);
    expect([...out.subarray(0, 2)]).toEqual([7, 0]);
  });
  it('links each point to its triangle neighbours once, indexed or not, never to a point outside the layout', () => {
    const graph = createPointGraph(Uint32Array.from([0, 1, 2, REALROAD_NONE]));
    expect(graph.addTriangles(Float32Array.from([0, 1, 2]), null)).toBe(true);
    expect(graph.addTriangles(Float32Array.from([2, 1, 0, 3]), Uint32Array.from([0, 1, 2, 0, 1, 3]))).toBe(false);
    expect([...graph.degree]).toEqual([2, 2, 2, 0]);
  });
  it('smooths the water over the neighbours, keeps a dry neighbourhood dry, and is none for a dry road', () => {
    // A strip of five points in a row (triangles 0-1-2, 1-2-3, 2-3-4): wet at one end, dry at the other.
    const table = Uint32Array.from([0, 1, 2, 3, 4]), graph = createPointGraph(table), out = new Uint8Array(5);
    graph.addTriangles(Float32Array.from([0, 1, 2, 1, 2, 3, 2, 3, 4]), null);
    smoothPointWater(table, Uint8Array.from([170, 170, 0, 0, 0]), graph, out);
    expect([...out]).toEqual([89, 77, 62, 49, 37]);
    smoothPointWater(table, Uint8Array.from([0, 0, 0, 0, 0]), graph, out);
    expect([...out]).toEqual([0, 0, 0, 0, 0]);
    smoothPointWater(table, null, graph, out.fill(9));
    expect([...out]).toEqual([0, 0, 0, 0, 0]);
  });
  it('rewrites the water of every prepared mesh, smoothed again once new neighbours are prepared, and refuses water for another layout', () => {
    const surfaceState = createRealRoadSurface(Uint32Array.from([0, REALROAD_NONE, 1, 2]), 3);
    const prepared = (ids: number[]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute(REALROAD_POINT_ATTRIBUTE, new BufferAttribute(Float32Array.from(ids), 1));
      surfaceState.prepare(new Group().add(new Mesh(geometry)));
      return geometry;
    };
    const first = prepared([0, 1, 2]), root = new Group().add(new Mesh(first));
    expect([water(first).itemSize, water(first).normalized, [...water(first).array]]).toEqual([1, true, [0, 0, 0]]);
    const version = water(first).version;
    // Points 0 and 2 neighbour each other (point 1 has no element): two passes leave both at the mean.
    surfaceState.setWater(root, Uint8Array.from([60, 240, 0]));
    expect([...water(first).array]).toEqual([150, 0, 150]);
    expect(water(first).version).toBeGreaterThan(version);
    // A later chunk links point 2 to point 3 (dry): it reads the water smoothed so far until the refresh smooths it in.
    const second = prepared([2, 3, 3]);
    root.add(new Mesh(second));
    expect([...water(second).array]).toEqual([150, 0, 0]);
    surfaceState.refresh(root);
    expect([...water(first).array]).toEqual([125, 0, 123]);
    expect([...water(second).array]).toEqual([123, 110, 110]);
    surfaceState.setWater(root, null);
    expect([...water(first).array]).toEqual([0, 0, 0]);
    expect(() => surfaceState.setWater(root, new Uint8Array(4))).toThrow(/4 elements for a layout of 3/);
  });
  it('refuses a table naming an element past the count', () => {
    expect(() => createRealRoadSurface(Uint32Array.from([0, 3]), 3)).toThrow(/element 3 of 3/);
  });
});

const patched = (config: SurfaceConfig) => surfaceMaterial(new MeshStandardMaterial(), config, Object.fromEntries(Object.keys(config.maps).map(key => [key, new Texture()])));

describe('road and kerb surface state terms', () => {
  it('lays the groove by the vertex rubber over the road details, weighted by the mask below and above half', () => {
    const glsl = literal(road({ groove: 'perVertex', grooveMap: 'on', roadDetailsMap: 'on' }, { groove: map('G'), roadDetails: map('R') }));
    expect(glsl).toContain('floatrealRoadGroove=vSurfaceRealRoad.x,realRoadMarbles=0.0');
    expect(glsl).toContain('floatgroovePerc=mix(roadDetails.g,1.0,realRoadGroove);');
    expect(glsl).toContain('floatsurfaceGroove=max(2.0*max(groovePerc-0.5,0.0)*grooveMask.g,grooveMask.r*min(1.5*groovePerc,1.0));');
    expect(glsl).toContain('diffuseColor.rgb=mix(diffuseColor.rgb,grooveAlbedo*grooveAlbedo,surfaceGroove);');
    // The mix comes after the tint and the roughness adjustment, on the finished road.
    expect(glsl.indexOf('surfaceGroove=')).toBeGreaterThan(glsl.indexOf('surfaceAO=mix(1.0,aoSpec.g'));
  });
  it('reads a full mask without the mask flag, none for a flag without its map, and the track median for a track-average groove', () => {
    expect(literal(road({ groove: 'perVertex' }))).toContain('vec2grooveMask=vec2(1.0);');
    expect(literal(road({ groove: 'perVertex', grooveMap: 'on' }))).toContain('vec2grooveMask=vec2(0.0);');
    expect(literal(road({ groove: 'perVertex' }))).toContain('floatgroovePerc=realRoadGroove;');
    expect(literal(road({ groove: 'trackAverage' }))).toContain('floatrealRoadGroove=surface_realRoadMedian');
    expect(literal(road({}))).not.toContain('surfaceGroove');
  });
  it('clears dust with a quarter of the groove and gathers it with marbles, then lays the marbles by their mask', () => {
    const glsl = literal(road({ groove: 'perVertex', dust: 'on', marbles: 'on', marbleDustMap: 'on', roadDetailsMap: 'on' }, { marbleDust: map('M', 'worldPlanar'), roadDetails: map('R') }));
    expect(glsl).toContain('realRoadMarbles=vSurfaceRealRoad.y');
    expect(glsl).toContain('texture2D(surface_marbleDust,(vSurfaceXZ*');
    expect(glsl).toContain('floatdustBlend=clamp(0.5-4.0*realRoadGroove,0.0,1.0)*0.50000000*clamp((max(realRoadMarbles*0.50000000,roadDetails.r)-marbleDustMask.g)/0.5,0.0,1.0);');
    expect(glsl).toContain('floatmarblesBlend=realRoadMarbles*marbleDustMask.r;');
    expect(glsl).toContain('diffuseColor.rgb=mix(diffuseColor.rgb,marblesAlbedo*marblesAlbedo,marblesBlend);');
    // Dust and marbles go on after the groove, in that order.
    expect(glsl.indexOf('surfaceGroove=')).toBeLessThan(glsl.indexOf('dustBlend='));
    expect(glsl.indexOf('dustBlend=')).toBeLessThan(glsl.indexOf('marblesBlend='));
    expect(literal(road({ dust: 'on' }))).toContain('vec2marbleDustMask=vec2(1.0);');
  });
  it('moves the kerb alternate blend by the groove and marbles, lays its groove by the square root, and flattens it under dust and marbles', () => {
    const config = kerb({ groove: 'perVertex', marbles: 'on', blendWetMask: 'on', roadDetailsMap: 'on' }, { normal: map('N'), blendWet: map('W'), roadDetails: map('R') });
    const glsl = literal(config);
    expect(glsl).toContain('clamp(roadDetails.b*0.40000000+realRoadGroove*0.40000000+realRoadMarbles*0.20000000,0.0,1.0)');
    expect(glsl).toContain('diffuseColor.rgb=mix(diffuseColor.rgb,grooveAlbedo*grooveAlbedo,sqrt(surfaceGroove));');
    expect(shaderParts(config, { uniforms: false }).normals).toContain('blendWet.r*realRoadKeep*0.5');
  });
  it('reads the vertex state in the vertex stage, with no texture', () => {
    const perVertex = patched(road({ groove: 'perVertex' }));
    expect(perVertex.vertexShader).toContain(`attribute vec2 ${REALROAD_STATE_ATTRIBUTE};`);
    expect(perVertex.vertexShader).toContain(`vSurfaceRealRoad = ${REALROAD_STATE_ATTRIBUTE};`);
    expect(perVertex.fragmentShader).toContain('varying vec2 vSurfaceRealRoad;');
    const average = patched(road({ groove: 'trackAverage' }));
    expect(average.vertexShader).not.toContain(REALROAD_STATE_ATTRIBUTE);
    expect(average.uniforms).not.toHaveProperty('surface_realRoadMedian'); // The scene block's.
    // An attribute, not a texture: the state takes no texture unit, so a road keeps its batch.
    expect(surfaceTextureUnits(road({ marbles: 'on' }))).toBe(surfaceTextureUnits(road({})));
  });
});

describe('wet road, kerbs and road decals', () => {
  it('wets roads, kerbs and road decals with wet effects only', () => {
    expect(wetRoadPart(road({ wetEffects: 'perVertex' }))?.name).toBe('wetRoad');
    expect(wetRoadPart(kerb({ wetEffects: 'perVertex' }))?.name).toBe('wetRoad');
    expect(wetRoadPart(road({ wetEffects: 'trackAverage' }))?.name).toBe('wetRoad');
    expect(wetRoadPart(decal({ wetEffects: 'perVertex' }))?.name).toBe('wetRoad');
    expect(wetRoadPart(road({}))).toBeNull();
    expect(wetRoadPart(decal({}))).toBeNull();
    expect(wetRoadPart(surface('standard', { maps: { albedo: map('A') }, flags: { wetEffects: 'perVertex' } }))).toBeNull();
  });
  it('reads the vertex water in the vertex stage and leaves a dry vertex as it was', () => {
    const wet = patched(road({ wetEffects: 'perVertex' }));
    expect(wet.vertexShader).toContain(`attribute float ${SURFACE_WATER_ATTRIBUTE};`);
    expect(wet.fragmentShader).toContain('wetOn = vSurfaceWater > 0.0;');
    expect(wet.fragmentShader).toContain('vSurfaceWater * (0.9 + 0.1 * surface_wetRain)');
    expect(patched(road({})).vertexShader).not.toContain(SURFACE_WATER_ATTRIBUTE);
    // An attribute, not a texture: the water takes no texture unit either.
    expect(surfaceTextureUnits(road({ wetEffects: 'perVertex' }))).toBe(surfaceTextureUnits(road({})));
  });
  it('starts the wet F0 from the dry one, the groove easing asphalt toward the default dry too', () => {
    const dry = shaderParts(road({ groove: 'perVertex' }), { uniforms: false }).physical;
    expect(dry).toContain('roadIor=1.635-0.235*surfaceGroove');
    expect(dry).toContain('material.specularColor=vec3(roadF0)');
    expect(patched(road({ groove: 'perVertex', wetEffects: 'perVertex' })).fragmentShader).toContain('float wetIor = 1.635 - 0.235 * surfaceGroove;');
  });
  it('gives a road decal and a track-average road the median water, with no vertex water', () => {
    for (const config of [decal({ wetEffects: 'perVertex' }), road({ wetEffects: 'trackAverage' })]) {
      const wet = patched(config);
      expect(wet.vertexShader).not.toContain(SURFACE_WATER_ATTRIBUTE);
      expect(wet.fragmentShader).not.toContain('vSurfaceWater');
      expect(wet.fragmentShader).toContain('wetOn = surface_roadWaterMedian > 0.0;');
    }
    // The decal's own masks: the blend-wet green eased by its overlay, the road details' alpha for puddles, its occlusion for the height.
    const masked = decal({ wetEffects: 'perVertex', overlayMap: 'on', blendWetMask: 'on', roadDetailsMap: 'on' },
      { overlay: map('O'), blendWet: map('W'), roadDetails: map('R') });
    expect(literal(masked)).toMatch(/floatroadWetMask=mix\(0\.5,.*\.g,roadOverlayBlend\);floatroadPuddleMask=.*\.a;/);
    expect(literal(decal({ wetEffects: 'perVertex' }))).toContain('floatroadWetMask=0.5;floatroadPuddleMask=1.0;');
    expect(patched(masked).fragmentShader).toContain('wetHeight = 0.5 * (roadWetMask + wetAO * wetAO)');
  });
  it('takes the median of the elements water, none for a dry road', () => {
    expect(medianWater(null)).toBe(0);
    expect(medianWater(Uint8Array.from([0, 0, 17, 255]))).toBe(0);
    expect(medianWater(Uint8Array.from([0, 17, 34, 34, 255]))).toBe(34);
    expect(medianWater(Uint8Array.from([255]))).toBe(255);
  });
});
