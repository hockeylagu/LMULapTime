import type { ShaderPart } from '../../shaders/composer.js';
import type { SurfaceConfig } from './surfaceConfig.js';
import { wetSpecularOcclusion } from './sceneryReflection.js';
import { SURFACE_WATER_ATTRIBUTE } from '../realRoad.js';

/**
 * The game's wet road, kerbs and road decals (ps30_IBLRoad / ps30_IBLCurb / ps30_IBLRoadDecal's wet path with PShaderUtil.h's damp,
 * wet, puddle and reflection terms; ported from the wet research's viewer, audited line by line against the game's shaders on
 * 2026-12-03). The depth is the vertex's surface water (`vSurfaceWater`: its RealRoad element's water byte / 255 at the scene's time,
 * realRoad.ts) or, on a road decal (it has no element) and a surface set to the track average, the track's median water
 * (`surface_roadWaterMedian`), times the rain's (0.9 + 0.1·WetBodyRainIntensity, `surface_wetRain` = √(rain / 255)). It darkens and
 * smooths the surface, raises its specular level and shifts its index of refraction toward glass, flattens its normal map where it
 * reflects, scales the cube light by (1 − reflection blend) and adds the reflection. The game's screen-space reflection image is stood
 * in for by the scenery's cube (blurred off puddles, sharp in them), so cars and near scenery are not reflected. A dry surface (water
 * 0) keeps the dry look exactly. Left out: the raindrop splash normal, the reflection's clamps and tuning, and spray.
 */

/** advancedEffects.json `WetRoad` as the captures bind it (wetRoadFresnel x, y; wetRoadPuddle2 y) and PShaderMacros_DX11.h's road values. */
const WET_ROAD_R0 = 0.175, WET_ROAD_SPECULAR = 0.75, PUDDLE_REFLECTION_TUNING = 1, WET_ROUGHNESS = 0.175, PUDDLE_ROUGHNESS = 0.05;
const ROUGHNESS_DAMP = 0.66, ALBEDO_DAMP = 0.5;
/** The stand-in reflection's roughness: the blurred image off puddles, the sharp one in them. */
const BLURRED_REFLECTION_ROUGHNESS = 0.2;

const glsl = (n: number) => Number.isInteger(n) ? n.toFixed(1) : String(n);

/**
 * The wet part of a road, kerb or road decal program, or none: a surface without wet effects stays dry. Only surfaces with the
 * scenery reflection and its wet occlusion take it.
 */
export function wetRoadPart(config: SurfaceConfig): ShaderPart | null {
  const wet = config.flags.wetEffects, decal = config.kind === 'roadDecal';
  if ((config.kind !== 'road' && config.kind !== 'kerb' && !decal) || typeof wet !== 'string' || !wetSpecularOcclusion(config)) return null;
  const road = config.kind === 'road', details = !!(config.flags.roadDetailsMap && config.maps.roadDetails);
  const water = decal || wet.toLowerCase() === 'trackaverage' ? 'surface_roadWaterMedian' : 'vSurfaceWater';
  // A decal's masks are its family's (`roadWetMask`, `roadPuddleMask`, roadDecalSurface.ts) and its height reads its own occlusion.
  const puddleMask = decal ? 'roadPuddleMask' : details ? 'roadDetails.a' : '1.0';
  // The blend-wet mask's green, eased to 0.5 where the road's overlay is masked out (the overlay blend, `surfaceDetailCoverage`, 1
  // without an overlay mask) or, on a kerb, where the road details' blue is low.
  const blendWet = config.flags.blendWetMask && config.maps.blendWet ? 'blendWet.g' : '';
  const wetMask = decal ? 'roadWetMask' : !blendWet ? '0.5' : road ? `mix(0.5, ${blendWet}, surfaceDetailCoverage)` : details ? `mix(0.5, ${blendWet}, roadDetails.b)` : blendWet;
  // The height map reads the surface's own occlusion before the groove, dust and marbles lift it; a scene occlusion map is not the surface's own.
  const localAO = config.maps.aoSpec && config.flags.ambientOcclusion !== 'scene' ? 'aoSpec.g' : '1.0';
  const wetAO = decal ? 'surfaceAO' : road && localAO !== '1.0' ? `mix(1.0, ${localAO}, surfaceDetailCoverage)` : localAO;
  // Asphalt's index of refraction (1.635) eased to the default (1.4) by the groove on a road, the default on a kerb and a decal, then
  // toward glass (1.5) by the specular wetness: it sets the sun's specular F0 and the wet Fresnel's base.
  const ior = road ? `1.635${config.flags.groove ? ' - 0.235 * surfaceGroove' : ''}` : '1.4';
  const perVertex = water === 'vSurfaceWater';
  return {
    name: 'wetRoad',
    slots: {
      ...(perVertex ? {
        vertexPars: {at: 31, glsl: `attribute float ${SURFACE_WATER_ATTRIBUTE};\nvarying float vSurfaceWater;`},
        vertexPosition: {at: 21, glsl: `  vSurfaceWater = ${SURFACE_WATER_ATTRIBUTE};`},
      } : {}),
      fragmentPars: {at: 40, glsl: `${perVertex ? 'varying float vSurfaceWater;\n' : ''}bool wetOn = false;
float wetness = 0.0, wetSpecular = 0.0, wetBlend = 0.0, wetPuddle = 0.0, wetF0 = 0.0;
float wetOverlay(float a, float b) { return a < 0.5 ? 2.0 * a * b : 1.0 - 2.0 * (1.0 - a) * (1.0 - b); }`},
      // After the family's albedo (its groove and marbles included) and roughness: the game's order.
      fragmentColour: {at: 10, glsl: `  wetOn = ${water} > 0.0;
  if (wetOn) {
    float wetAO = ${wetAO}, wetHeight = 0.5 * (${wetMask} + wetAO * wetAO);
    float wetDepth = ${water} * (0.9 + 0.1 * surface_wetRain);
    wetDepth = wetOverlay(wetDepth, mix(0.5, 1.0 - wetHeight, wetDepth));
    float wetDamp = min(1.0, wetDepth / 0.1), wetPuddleMask = ${puddleMask};
    wetness = clamp(clamp((wetDepth - 0.1) / 0.9, 0.0, 1.0) * 0.8 + clamp((wetDepth - 0.2) / 0.2, 0.0, 1.0) * (1.0 - wetPuddleMask), 0.0, 1.0);
    wetSpecular = clamp(sqrt(wetness * 4.0), 0.0, 1.0) * 0.5 + 0.5 * pow(wetness, 0.33);
    wetBlend = clamp(((0.5 * wetness + 0.75 * clamp(wetness * 10.0, 0.0, 1.0)) - clamp(wetPuddleMask + 0.25, 0.0, 1.0) * wetHeight) * (0.5 + 0.5 * wetness), 0.0, 1.0);
    wetPuddle = 1.0 - clamp((wetPuddleMask - wetness + 0.2) * 16.0, 0.0, 1.0);
    surfaceRoughness *= 1.0 - wetDamp * ${glsl(ROUGHNESS_DAMP)};
    diffuseColor.rgb *= 1.0 - wetDamp * ${glsl(ALBEDO_DAMP)};
    surfaceRoughness = mix(mix(surfaceRoughness, ${glsl(WET_ROUGHNESS)}, wetSpecular), ${glsl(PUDDLE_ROUGHNESS)}, wetPuddle);
    surfaceSpecular = mix(surfaceSpecular, 1.0, wetSpecular);
    float wetIor = ${ior};
    wetIor -= (wetIor - 1.5) * wetSpecular;
    wetF0 = (wetIor - 1.0) / (wetIor + 1.0); wetF0 *= wetF0;
    roughnessFactor = clamp(surfaceRoughness, 0.045, 1.0);
  }`},
      // Before the light: the normal map flattens where the surface reflects, and the sun's specular takes the shifted F0.
      fragmentMaterial: {at: 40, glsl: `  if (wetOn) {
    normal = normalize(mix(normal, nonPerturbedNormal, max(wetBlend, wetPuddle)));
    material.specularColor = mix(vec3(wetF0 * surfaceSpecular), diffuseColor.rgb, metalnessFactor);
    material.specularColorBlended = material.specularColor;
  }`},
      fragmentOcclusion: {at: 20, glsl: '  if (wetOn) reflectedLight.indirectSpecular *= 1.0 - wetBlend;'},
      fragmentLight: {at: 20, glsl: `  if (wetOn && max(wetBlend, wetPuddle) > 0.0) {
    vec3 wetR = reflect(-geometryViewDir, geometryNormal);
    float wetCos = clamp(dot(normalize(wetR + geometryViewDir), geometryViewDir), 0.0, 1.0);
    float wetR0 = mix(wetF0, ${glsl(WET_ROAD_R0)}, wetness), wetLevel = mix(surfaceSpecular, ${glsl(WET_ROAD_SPECULAR)}, wetness);
    float wetFresnel = clamp((wetR0 + (1.0 - wetR0) * pow(1.0 - wetCos, 5.0)) * wetLevel, 0.0, 1.0);
    vec3 wetWorld = transformDirectionByInverseViewMatrix(wetR, viewMatrix);
    float wetLod = surface_reflectionLodScale * mix(${glsl(BLURRED_REFLECTION_ROUGHNESS)}, ${glsl(PUDDLE_ROUGHNESS)}, wetPuddle);
    vec3 wetImage = surface_reflectionReady > 0.5 ? textureLod(surface_reflection, wetWorld, wetLod).rgb : vec3(0.0);
    vec3 wetOcc = surface_wetSpecularOcclusion;
    float wetOcclusion = wetOcc.x + wetOcc.y * clamp(pow(max(1.0 - dot(geometryNormal, geometryViewDir), 0.0), wetOcc.z), 0.0, 1.0);
    outgoingLight += (1.0 - wetPuddle) * wetImage * wetBlend * wetFresnel * wetOcclusion;
    outgoingLight = mix(outgoingLight, mix(outgoingLight, wetImage * wetFresnel, wetFresnel * ${glsl(PUDDLE_REFLECTION_TUNING)}), wetPuddle);
  }`},
    },
  };
}
