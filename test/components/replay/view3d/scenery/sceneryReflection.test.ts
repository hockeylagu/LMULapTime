import { expect, it } from 'vitest';
import { CubeTexture, LinearFilter, RGFormat } from 'three';
import { integrationTexture, reflectionPart, roadReflectionPart, roadReflectionUniforms, SCENERY_REFLECTION_INPUTS, sceneryReflectionPart, sceneryReflectionUniforms, setSceneryReflection, wetSpecularOcclusion } from '../../../../../src/components/replay/view3d/scenery/materials/sceneryReflection.js';
import type { SurfaceConfig } from '../../../../../src/components/replay/view3d/scenery/materials/surfaceConfig.js';
import { surfaceDefines } from '../../../../../src/components/replay/view3d/scenery/materials/surfaceProgram.js';
import { SCENE_BLOCK, sceneBlock, sceneValue } from '../../../../../src/components/replay/view3d/shaders/sceneBlock.js';
import { testShading } from '../../../../helpers/scenes/sceneryProfiles.js';

it("packs the split-sum table's scale and bias into a filtered two-channel texture, row 0 at roughness 0", () => {
  const texture = integrationTexture(testShading().integrationMap);
  expect([texture.image.width, texture.image.height, texture.format, texture.magFilter, texture.generateMipmaps]).toEqual([2, 2, RGFormat, LinearFilter, false]);
  expect(Array.from(texture.image.data as Uint8Array)).toEqual([10, 250, 200, 40, 20, 100, 150, 20]);
  texture.dispose();
});

it("points every scenery program at the venue's convolved cube with the package's level scale and F0, three's environment until then", () => {
  const shading = testShading(), integration = integrationTexture(shading.integrationMap), cube = new CubeTexture(), u = sceneryReflectionUniforms;
  setSceneryReflection(shading, null, integration);
  expect([u.surface_reflection.value, u.surface_reflectionReady.value, u.surface_integration.value]).toEqual([null, 0, integration]);
  setSceneryReflection(shading, cube, integration);
  expect([u.surface_reflection.value, u.surface_reflectionReady.value]).toEqual([cube, 1]);
  // The package's scalars in the scene block, which the function reads without declaring them.
  expect([sceneValue('surface_reflectionLodScale'), sceneValue('surface_dielectricF0')]).toEqual([7, Math.fround(0.08)]);
  const wetAt = SCENE_BLOCK.offsets.surface_wetSpecularOcclusion;
  expect(Array.from(sceneBlock.subarray(wetAt, wetAt + 3))).toEqual([0.5, 0.5, 10]);
  expect(sceneryReflectionPart.slots.fragmentPars?.glsl).toContain('uniform float surface_reflectionReady;');
  expect(sceneryReflectionPart.slots.fragmentPars?.glsl).not.toMatch(/uniform float[^;]*surface_dielectricF0/);
  setSceneryReflection(shading, null, integration); integration.dispose();
});

it("points the road at the venue's global probe, the rest of the scenery at the probe with the largest share", () => {
  const shading = testShading(), integration = integrationTexture(shading.integrationMap), local = new CubeTexture(), global = new CubeTexture();
  const u = sceneryReflectionUniforms, road = roadReflectionUniforms;
  setSceneryReflection(shading, local, integration, global);
  expect([u.surface_reflection.value, road.surface_reflection.value, road.surface_reflectionReady.value]).toEqual([local, global, 1]);
  expect(road.surface_integration).toBe(u.surface_integration);
  expect(roadReflectionPart.uniforms?.().surface_reflection).toBe(road.surface_reflection);
  // One cube for both when the road's is not given (the global probe is the largest share).
  setSceneryReflection(shading, global, integration);
  expect(road.surface_reflection.value).toBe(global);
  setSceneryReflection(shading, null, integration); integration.dispose();
  expect(road.surface_reflectionReady.value).toBe(0);
});

it("gives a composed program the reflection: its inputs set on the material, its own call in place of three's", () => {
  const {slots} = sceneryReflectionPart;
  expect(slots.fragmentMaterial?.glsl).toBe(SCENERY_REFLECTION_INPUTS);
  expect(slots.fragmentIndirectSpecular?.glsl.trim()).toBe('surfaceIndirectSpecular( radiance, geometryNormal, geometryViewDir, material, reflectedLight );');
  expect(slots.fragmentPars?.glsl).not.toContain('#define RE_');
  expect(sceneryReflectionPart.uniforms?.().surface_reflection).toBe(sceneryReflectionUniforms.surface_reflection);
});

const road = (flags: Record<string, string>) => ({kind: 'road', flags}) as unknown as SurfaceConfig;

it('occludes the cube light of a reflecting surface by the wet path only where its wet effects are on', () => {
  expect(wetSpecularOcclusion(road({wetEffects: 'perVertex'}))).toBe(true);
  expect(wetSpecularOcclusion(road({}))).toBe(false);
  expect(wetSpecularOcclusion({kind: 'lamp', flags: {wetEffects: 'perVertex'}} as unknown as SurfaceConfig)).toBe(false);
  expect(surfaceDefines(road({wetEffects: 'trackAverage'}))).toHaveProperty('WET_SPECULAR_OCCLUSION');
  expect(surfaceDefines(road({}))).not.toHaveProperty('WET_SPECULAR_OCCLUSION');
  const glsl = sceneryReflectionPart.slots.fragmentPars?.glsl ?? '';
  expect(glsl.indexOf('#ifdef WET_SPECULAR_OCCLUSION')).toBeLessThan(glsl.indexOf('vec3 reflectance'));
});

it('gives a car the same function on uniforms of its own, with its declarations and a correction once the cube is read', () => {
  const own = {...sceneryReflectionUniforms, surface_reflection: {value: null}}, part = reflectionPart('carReflection', own, {declarations: 'uniform float CAR;', afterRead: 'light *= CAR;'});
  expect(part.name).toBe('carReflection'); expect(part.uniforms?.()).toBe(own);
  const glsl = part.slots.fragmentPars?.glsl ?? '';
  expect(glsl).toContain('uniform float CAR;');
  expect(glsl.indexOf('uniform float CAR;')).toBeLessThan(glsl.indexOf('light *= CAR;'));
  expect(glsl.replace('uniform float CAR;', '').replace('light *= CAR;', '').replace(/\s+/g, ' ')).toBe((sceneryReflectionPart.slots.fragmentPars?.glsl ?? '').replace(/\s+/g, ' '));
  expect(part.slots.fragmentIndirectSpecular).toEqual(sceneryReflectionPart.slots.fragmentIndirectSpecular);
});