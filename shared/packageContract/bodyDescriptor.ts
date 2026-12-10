// Copied from LMUTrackPipeline/shared/contract/bodyDescriptor.ts, do not edit: change it there and run npm run package -- sync-contract.
/**
 * The body descriptor `vehicles/bodies/<folder>.json` (docs/PACKAGE_FORMAT.md, Vehicles): option nodes, lamps, glow materials, appearances, materials,
 * cameras and the wheel/dash readouts. The structural rules that need no GLB; whether the nodes it names exist in the GLB, the wheel rig and the lamp state rules are file-content checks
 * (`pipeline/package/validateAssets.ts`).
 *
 * Left loosely typed (neither the pipeline nor the app validates their insides structurally): an appearance's `paint.maps`/`paint.parameters`, a material's
 * `surface` beyond `kind` and `maps`, and the camera fields other than the ones listed in `CarCamera`.
 */
import type {Vec3} from './strict.js';
import {array, count, exactKeys, finite, knownKeys, orderedKeys, record, sortedUnique, text, vec3} from './strict.js';
import {descriptorTexturePath, descriptorVolumePath, DESCRIPTOR_TEXTURE_PATH, DESCRIPTOR_VOLUME_PATH} from './paths.js';

export type CarCorner = 'fl' | 'fr' | 'rl' | 'rr';

/** One map of a native material recipe (only the fields the viewer reads). */
export interface CarMapRef {
  /** `textures/<sha256>.ktx2.zst`, relative to the vehicles folder; absent for a constant map. */
  texture?: string;
  uv: 'uv0' | 'uv1' | 'uv2' | 'uv3';
  scale: [number, number];
  srgb?: boolean;
  constant?: number[];
  /**
   * The game fills this texture at run time (its material stage is a render target: dashboards, external monitors); `texture` is only the
   * file's starting content. Absent otherwise. Data only: what to draw instead is the viewer's choice.
   */
  renderTarget?: true;
  [key: string]: unknown;
}

/** A material's `surface`, or an appearance's `paint`. Only `kind` and `maps` are checked; the rest is the viewer's contract with the exporter. */
export interface CarSurface {
  version: number;
  kind: string;
  name?: string;
  flags?: Record<string, string | undefined>;
  maps: Record<string, CarMapRef>;
  parameters?: Record<string, unknown>;
  normalYSign?: number;
  normalShadowInfluence?: number;
  /** The game's draw order among blended materials: a higher one draws later (the outside windscreen, 5, over the lamp glows). */
  sortOffset?: number;
  renderState?: {alphaBlend?: boolean; alphaMask?: boolean};
  finish?: {roughness: number; metalness: number};
  /**
   * The game draws its live rear view into this surface (a stage bound to the MIRROR.BMP render target: cockpit mirror faces, rear camera
   * displays). That stage has no map; absent otherwise. Data only: what to draw instead is the viewer's choice.
   */
  rearView?: true;
  [key: string]: unknown;
}

/**
 * Cockpit reflection occlusion of a material (docs/VEHICLE_PIPELINE.md, Cockpit reflection occlusion): the volume it marches and where the volume sits in the
 * object space of the mesh node that draws the material (the GLB POSITION values as stored, before the node's own transform).
 */
export interface CarReflectionOcclusion {
  /** `volumes/<sha256>.bin`, relative to the vehicles folder: one of the body's `volumes`. */
  volume: string;
  /** Edge lengths in metres of the box the volume fills, along object x, y and z (texture u, v, w). */
  size: Vec3;
  /** The box centre in object space, metres. */
  offset: Vec3;
}

export interface CarMaterialRecipe {
  /** Equals the GLB material's `extras.nativeMaterialId`. */
  id: string;
  name: string;
  /** True when the appearance's VEH paint override replaces this material's shader. */
  paint: boolean;
  /** Absent for paint materials: the appearance supplies the shader. */
  surface?: CarSurface;
  /** Present only on materials whose reflections the cockpit volume occludes. */
  reflectionOcclusion?: CarReflectionOcclusion;
  [key: string]: unknown;
}

export interface CarAppearance {
  /** One of the body's vehicle ids. */
  alias: string;
  number: unknown;
  /** Albedo of the paint material, `textures/<sha256>.ktx2.zst` relative to the vehicles folder. */
  albedo: string;
  paint: CarSurface;
  /** Livery files replacing the albedo of the same-named material. */
  materialTextures?: Record<string, string>;
  /** The body's option part nodes this entry shows; the others stay hidden. */
  optionNodes: string[];
  /** Index into the body's `readouts` of this entry's wheel/dash readout; null when its cockpit draws none. */
  readout: number | null;
  /**
   * The 8 corners of the car's reflection cube box in the native car frame (docs/PACKAGE_FORMAT.md#car-reflection-box). The game binds the
   * axis-aligned box of these corners under the car's world matrix as its shaders' `cubeBBMin`/`cubeBBMax`, and its centre as `cubeBBPos`.
   */
  reflectionBox: Vec3[];
}

/** A camera of the car, named by role, in the native car frame of the GLB (+x left, +y up, -z forward). */
export interface CarCamera {
  name: 'cockpit' | 'hood' | 'roof';
  position: Vec3;
  /** Pitch, yaw, roll offsets in radians. */
  orientation: Vec3;
  /** Horizontal and vertical field of view in degrees (the vertical one is used). */
  fov: [number, number];
  clipPlanes: [number, number];
  /** Which cockpit mesh variant this camera shows. */
  cockpitView: 'in' | 'out';
  /** The game scales every LOD distance by this in this view. */
  lodMultiplier: number;
  /**
   * The shadow keys the camera sets over the rendering profile's set (`shading.shadows.cameras`): each non-null value replaces that set's, a null
   * keeps it; null where the camera sets none. `depthBias` (per cascade, the first values are the cascades') and `slopeBias` are both set or both null.
   */
  shadow: {nearM: number | null; farM: number | null; splitRatio: number | null; depthBias: number[] | null; slopeBias: number | null} | null;
  [key: string]: unknown;
}

export const CAR_LAMP_ROLES = ['headlight', 'brake', 'tail', 'rain', 'pit', 'reverse', 'warning', 'idLight', 'ledStrip', 'interior', 'discGlow', 'position', 'backfire', 'unclassified'] as const;
export type CarLampRole = typeof CAR_LAMP_ROLES[number];

/** One lamp material: renders unlit `rgb = tex.rgb * scale * tex.a * (1 + gain * (N.V)^power)`; `states` are indexes into `frames`. */
export interface CarLamp {
  role: CarLampRole;
  /** GLB node names whose meshes draw this lamp. */
  nodes: string[];
  /** The GLB material name. */
  material: string;
  /** Texture paths relative to `vehicles/`, one per frame; null where the package has no texture (nothing to draw). */
  frames: Array<string | null>;
  animation: {method: string | null; rate: number | null; sequence: number[] | null};
  /** Null for a lamp the game draws with a lit shader rather than a lamp shader. */
  emission: {scale: number; vertexColour: boolean; viewBoost: {gain: number; power: number} | null; ambientScaled: boolean; vertexAlpha: boolean} | null;
  blend: 'alpha' | 'opaque';
  states: {off: number | null; on: number | null; brake: number | null} | null;
  defaultLit: boolean | null;
  hiddenInOwnCockpit: boolean | null;
  brakeGlowRange?: [number, number] | null;
}

/**
 * One of the car's spot lights from its GEN `Light=` block, in the native car frame of the GLB (docs/PACKAGE_FORMAT.md#car-lights). Per pixel the
 * game adds `colour · saturate(coeff / (a0 + d·(a1 + d·a2))) · (1 − d / rangeM) · smoothstep(−0.05, 0.2, N·−direction)` to the diffuse light, `coeff`
 * 1 inside the inner cone and `((ρ − cos(outer/2)) / (cos(inner/2) − cos(outer/2)))^falloff` in the penumbra.
 */
export interface CarSpotLight {
  name: 'headlightLeft' | 'headlightRight' | 'tail';
  position: Vec3;
  /** As authored (`Dir`); not normalised. */
  direction: Vec3;
  rangeM: number;
  /** `Attenuate`: constant, linear and quadratic coefficients. */
  attenuation: Vec3;
  /** `Hotspots`: the full inner and outer cone angles in degrees. */
  innerConeDeg: number;
  outerConeDeg: number;
  falloff: number;
  /** Color / 255 × Intensity: what the game draws when its per-frame light rule does not run (`states`). */
  colour: Vec3;
  /**
   * The tail light's colours under the game's per-frame rule, which replaces the GEN Intensity: `lit` (Color / 255 × 1) with the lamps on and
   * not braking, `braking` (Color / 255 × 2.5) when braking, with the lamps on or off; neither: the spot is off. Braking is the brake input above
   * `CAR_BRAKE_LIGHT_THRESHOLD`. No fade between them. Null for the headlights, which the rule only switches on and off (`colour`).
   */
  states: {lit: Vec3; braking: Vec3} | null;
}

/** The brake input (0 to 1) above which the game's car lights are in their braking state (a flag, not scaled). */
export const CAR_BRAKE_LIGHT_THRESHOLD = 0.025;

/** The GEN `CockpitLight` omni, in the native car frame: `colour` is Color / 255; the cockpit-mode materials carry it too (`cockpitLight`), as the game binds it. */
export interface CarCockpitLight {position: Vec3; rangeM: number; colour: Vec3; intensity: number}

/** The car's own lights: the two headlights and the tail light, in that order (the game's spot table order), and the cockpit light or null. */
export interface CarLights {spots: CarSpotLight[]; cockpit: CarCockpitLight | null}

export interface BodyDescriptor {
  /** GLB nodes that are alternatives between entries: `option_<mesh stem>`, mesh-only. Sorted, unique. */
  optionNodes: string[];
  lamps: CarLamp[];
  /** Material ids of the glow meshes and brake disc glow slots, sorted, unique, all in `materials`. */
  glowMaterialIds: string[];
  /** One per vehicle id of the body. */
  appearances: CarAppearance[];
  materials: CarMaterialRecipe[];
  /** `chase`: the orbiting chase camera's LOD multiplier. */
  cameras: {frame: string; cockpitViewRule: string; list: CarCamera[]; chase: {lodMultiplier: number}};
  /** The distinct readouts of the body's entries, each used by at least one appearance (`readout`); empty when no entry draws one. */
  readouts: CarReadout[];
  lights: CarLights;
}

/**
 * The readout elements the game draws into a readout canvas, in its own order (the executable's element table, docs/PACKAGE_FORMAT.md#readouts). The game's
 * `FlagDisplay` element is not one: it draws into a canvas of its own and is not published.
 */
export const CAR_READOUT_ELEMENTS = [
  'FuelBar', 'FuelUsageBar', 'BatteryBar', 'BatteryUsageBar', 'BatteryRegenBar', 'VirtualEnergyBar', 'VirtualEnergyUsageBar', 'RPMBar',
  'RPMAltBar', 'LCCountdownLeft', 'LCCountdownRight', 'TCLeftBar', 'TCRightBar', 'TCActiveBar', 'ABSLeftBar', 'ABSRightBar',
  'ABSLockedLeftIcon', 'ABSLockedRightIcon', 'ABSLockedRearLeftIcon', 'ABSLockedRearRightIcon', 'HeadlightsIcon',
  'TyreTempFLIcon', 'TyreTempFRIcon', 'TyreTempRLIcon', 'TyreTempRRIcon', 'TyrePressFLIcon', 'TyrePressFRIcon', 'TyrePressRLIcon',
  'TyrePressRRIcon', 'BrakeTempFLIcon', 'BrakeTempFRIcon', 'BrakeTempRLIcon', 'BrakeTempRRIcon', 'DeltaPositiveBar', 'DeltaNegativeBar',
  'PitPendingIcon', 'PitAcceptedIcon', 'BlueFlagIcon', 'YellowFlagIcon', 'BlackFlagIcon', 'FuelLowIcon', 'OverheatingIcon',
  'PitLimiterIcon', 'PitLimiterAltIcon', 'SettingChangeIcon',
] as const;
export type CarReadoutElementName = typeof CAR_READOUT_ELEMENTS[number];

/** A cockpitinfo colour as the file writes it: `[a, r, g, b]`, integers 0..255 (argb, not rgba). */
export type CarReadoutArgb = [number, number, number, number];

/**
 * One element of a readout: a quad the game draws into the canvas every frame, in `elements` order. Values are the cockpitinfo's own; a null is a key the
 * file leaves out, where the game uses its default (MaxValue 1, Threshold 0, AltValue 0, AltUvOffset 0); colours are always given. The draw
 * rules (orientation, rounding, flashing, the alternate colour) are in docs/PACKAGE_FORMAT.md#readouts.
 */
export interface CarReadoutElement {
  name: CarReadoutElementName;
  /** `textures/<sha256>.ktx2.zst` relative to the vehicles folder, the element's atlas; null for the game's plain white texture (`READOUT`). */
  texture: string | null;
  /** The quad in canvas units (0..1, v down from the top) and its texture rectangle; UVs may run past 1 (the texture repeats). */
  scale: [number, number];
  offset: [number, number];
  uvMin: [number, number];
  uvMax: [number, number];
  /** The colour at or above `altValue`, `altAlphaColor` below it; the game's white (255, 255, 255, 255) where the file leaves either out. */
  alphaColor: CarReadoutArgb;
  offAlphaColor: CarReadoutArgb;
  altAlphaColor: CarReadoutArgb;
  /** 0 fills left to right, 1 bottom up, 2 shows one cell; 3..5 are on above `threshold`, 6..8 below it; 4/7 flash at 5 Hz, 5/8 at 1 Hz. */
  orientation: number;
  /** Segments (cells) of the element, at least 1. */
  elements: number;
  renderOrder: number;
  maxValue: number | null;
  threshold: number | null;
  altValue: number | null;
  altUvOffset: [number, number] | null;
  /** The element's input while the game has none for it. */
  defaultValue: number;
}

/**
 * A wheel/dash readout: the elements the game draws each frame into the canvas that replaces the texture of every material named `material` (the cockpitinfo
 * `ReadoutBackground`). The canvas starts transparent each frame and is drawn with that material's own blend.
 */
export interface CarReadout {
  /** The `name` of the body materials that show the canvas (one or more of `materials`). */
  material: string;
  /** RPMDisplayMin/MaxValue (RPMBar) and RPMAltDisplayMin/MaxValue (RPMAltBar) as written; -1 where the file leaves one out. */
  rpm: {min: number; max: number; altMin: number; altMax: number};
  /** The engine's rev limit at its default setting (engine `RevLimitRange` at `RevLimitSetting`): the top of the rpm range when that `max` is negative or above it. */
  revLimitRpm: number;
  /** The canvas in pixels: the size of the texture the game draws into (the material definition's render target); null where the install lacks it. */
  canvasSize: [number, number] | null;
  elements: CarReadoutElement[];
  /** The text fields, in the file's order (drawn after the elements). */
  texts: CarReadoutText[];
  /** The fonts the texts use (`CarReadoutText.font`), each used by one or more. */
  fonts: CarReadoutFont[];
}

/**
 * The text (font digit) fields the game reads, in its own order (the executable's field table, docs/PACKAGE_FORMAT.md#readouts): what each
 * shows and how the game formats it is listed there.
 */
export const CAR_READOUT_TEXTS = [
  'Gears', 'Speed', 'RPM', 'OilTempDigit', 'WaterTempDigit', 'BoostMotorTempDigit', 'FuelLevelDigit', 'FuelLastLap', 'FuelUsedThisLap',
  'FuelFinishAverage', 'FuelUse', 'BatteryLevelDigit', 'BatteryLastLap', 'BatteryUsedThisLap', 'BatteryFinishAverage', 'BatteryUse',
  'VirtualEnergyLevelDigit', 'VirtualEnergyLastLap', 'VirtualEnergyUsedThisLap', 'VirtualEnergyFinishAverage', 'VirtualEnergyUse', 'Place',
  'Laps', 'CurrentLap', 'BestLap', 'LastLap', 'DeltaPositive', 'DeltaNegative', 'DeltaNeutral', 'TTempLF', 'TTempRF', 'TTempLR', 'TTempRR',
  'TPressLF', 'TPressRF', 'TPressLR', 'TPressRR', 'BTempLF', 'BTempRF', 'BTempLR', 'BTempRR', 'EngineMixture', 'BoostDigit', 'BoostMap',
  'BatteryRegenLevel', 'MotorMap', 'MotorMapText', 'BrakeMap', 'BrakeBias', 'BrakeBiasExact', 'BrakeBiasDelta', 'BrakeBiasMigration',
  'TCMap', 'TCSlip', 'TCCut', 'ABSMap', 'AntiRollBarFront', 'AntiRollBarRear', 'LapTimeSector1', 'LapTimeSector2', 'LapTimeSector3',
  'LapTimePredicted', 'TrackState', 'LapsCompleted', 'LapsInStint', 'SettingChangeTitle', 'SettingChangeValue',
] as const;
export type CarReadoutTextName = typeof CAR_READOUT_TEXTS[number];

/**
 * A text field: the game formats a value into a string each frame and draws it glyph by glyph in `font`, anchored at `offset` x the canvas
 * size and aligned by `alignW`/`alignH` (docs/PACKAGE_FORMAT.md#readouts). Values are the cockpitinfo's own.
 */
export interface CarReadoutText {
  name: CarReadoutTextName;
  /** Index into the readout's `fonts`. */
  font: number;
  scale: [number, number];
  offset: [number, number];
  /** 0 left, 1 centre, 2 right of the anchor. */
  alignW: number;
  /** 0 top, 1 middle, 2 bottom. */
  alignH: number;
  /** The glyphs' colour; the game's white (255, 255, 255, 255) where the file leaves it out. */
  alphaColor: CarReadoutArgb;
  /** 0 the player's unit setting, 1 metric, 2 imperial. */
  units: number;
  /** The text the game starts from each frame and keeps where it writes no value. */
  defaultValue: string;
}

/**
 * A readout font as the game loads it: the font sheet with its grid, background and cell-tick colours cleared, glyphs in cells of `cell` pixels
 * from character 32, `columns` per row.
 */
export interface CarReadoutFont {
  /** `textures/<sha256>.ktx2.zst`, stored as decoded RGBA8 like the element atlases. */
  texture: string;
  /** The sheet in pixels. */
  size: [number, number];
  cell: [number, number];
  columns: number;
  /** The advance in pixels of each glyph from character 32, in order (at most 255). */
  advances: number[];
}

export const BODY_DESCRIPTOR_KEYS = ['optionNodes', 'lamps', 'glowMaterialIds', 'appearances', 'materials', 'cameras', 'readouts', 'lights'] as const;
export const CAR_SPOT_LIGHTS = ['headlightLeft', 'headlightRight', 'tail'] as const;
const SPOT_KEYS = ['name', 'position', 'direction', 'rangeM', 'attenuation', 'innerConeDeg', 'outerConeDeg', 'falloff', 'colour', 'states'] as const;
const APPEARANCE_KEYS = ['alias', 'number', 'albedo', 'paint', 'optionNodes', 'readout', 'reflectionBox'];
const READOUT_KEYS = ['material', 'rpm', 'revLimitRpm', 'canvasSize', 'elements', 'texts', 'fonts'] as const;
const READOUT_TEXT_KEYS = ['name', 'font', 'scale', 'offset', 'alignW', 'alignH', 'alphaColor', 'units', 'defaultValue'] as const;
const READOUT_FONT_KEYS = ['texture', 'size', 'cell', 'columns', 'advances'] as const;
const READOUT_ELEMENT_KEYS = ['name', 'texture', 'scale', 'offset', 'uvMin', 'uvMax', 'alphaColor', 'offAlphaColor', 'altAlphaColor', 'orientation', 'elements',
  'renderOrder', 'maxValue', 'threshold', 'altValue', 'altUvOffset', 'defaultValue'] as const;
/** Option part nodes: unique GLB node names that three.js keeps as they are (no characters it would sanitise). */
const OPTION_NODE = /^option_[A-Za-z0-9_]+$/;
/** Every texture path the descriptor text mentions. */
const ANY_TEXTURE_PATH = /textures\/[0-9A-Za-z_.-]+\.ktx2\.zst/g;
/** Every volume path the descriptor text mentions. */
const ANY_VOLUME_PATH = /volumes\/[0-9A-Za-z_.-]+\.bin/g;

/** What a descriptor is checked against: the catalog row of its body. */
export interface DescriptorBody {folder: string; vehicleIds: readonly string[]; textures: ReadonlyArray<{sha256: string}>; volumes: ReadonlyArray<{sha256: string}>}

/** A material's `reflectionOcclusion`: exact keys, a declared volume, a positive box size and a finite offset. @returns the volume path */
function parseReflectionOcclusion(value: unknown, what: string, volumes: ReadonlySet<string>): string {
  const occlusion = record(value, what);
  orderedKeys(occlusion, ['volume', 'size', 'offset'], what);
  const volume = text(occlusion.volume, `${what}.volume`, 128);
  if (!DESCRIPTOR_VOLUME_PATH.test(volume)) throw Error(`${what}.volume: expected volumes/<sha256>.bin`);
  if (!volumes.has(volume)) throw Error(`${what}.volume: ${volume} is not a volume of the body`);
  if (vec3(occlusion.size, `${what}.size`, 20).some(metres => !(metres > 0))) throw Error(`${what}.size: expected positive edge lengths`);
  vec3(occlusion.offset, `${what}.offset`, 20);
  return volume;
}

/** The body's lights: the three spots in order and the cockpit light or null, each value finite and in range. */
function parseLights(value: unknown, what: string): void {
  const lights = record(value, what);
  orderedKeys(lights, ['spots', 'cockpit'], what);
  const nonNegative = (v: unknown, at: string) => { const n = finite(v, at); if (n < 0) throw Error(`${at}: negative`); return n; };
  const names = array(lights.spots, `${what}.spots`, 3).map((item, i) => {
    const at = `${what}.spots[${i}]`, spot = record(item, at);
    orderedKeys(spot, SPOT_KEYS, at);
    vec3(spot.position, `${at}.position`, 20);
    if (vec3(spot.direction, `${at}.direction`, 10).every(n => n === 0)) throw Error(`${at}.direction: zero vector`);
    if (!(finite(spot.rangeM, `${at}.rangeM`) > 0 && (spot.rangeM as number) <= 5000)) throw Error(`${at}.rangeM: expected 0 to 5000 m`);
    vec3(spot.attenuation, `${at}.attenuation`, 1000).forEach(n => nonNegative(n, `${at}.attenuation`));
    const inner = finite(spot.innerConeDeg, `${at}.innerConeDeg`), outer = finite(spot.outerConeDeg, `${at}.outerConeDeg`);
    if (!(inner > 0 && outer >= inner && outer < 360)) throw Error(`${at}: expected 0 < innerConeDeg <= outerConeDeg < 360`);
    nonNegative(spot.falloff, `${at}.falloff`);
    vec3(spot.colour, `${at}.colour`, 1000).forEach(n => nonNegative(n, `${at}.colour`));
    // The tail light has its lit and braking colours; the headlights have none.
    if (spot.name === 'tail') {
      const states = record(spot.states, `${at}.states`);
      exactKeys(states, ['lit', 'braking'], `${at}.states`);
      for (const key of ['lit', 'braking']) vec3(states[key], `${at}.states.${key}`, 1000).forEach(n => nonNegative(n, `${at}.states.${key}`));
    } else if (spot.states !== null) throw Error(`${at}.states: only the tail light has states`);
    return text(spot.name, `${at}.name`, 32);
  });
  if (names.join() !== CAR_SPOT_LIGHTS.join()) throw Error(`${what}.spots: expected ${CAR_SPOT_LIGHTS.join(", ")}`);
  if (lights.cockpit !== null) {
    const at = `${what}.cockpit`, cockpit = record(lights.cockpit, at);
    orderedKeys(cockpit, ['position', 'rangeM', 'colour', 'intensity'], at);
    vec3(cockpit.position, `${at}.position`, 20);
    if (!(finite(cockpit.rangeM, `${at}.rangeM`) > 0)) throw Error(`${at}.rangeM: must be positive`);
    vec3(cockpit.colour, `${at}.colour`, 1).forEach(n => nonNegative(n, `${at}.colour`));
    nonNegative(cockpit.intensity, `${at}.intensity`);
  }
}

function nullableFlag(value: unknown, what: string): void {
  if (value !== null && typeof value !== 'boolean') throw Error(`${what}: expected true, false or null`);
}

function parseLamp(value: unknown, what: string, declared: ReadonlySet<string>): void {
  const lamp = record(value, what);
  orderedKeys(lamp, ['role', 'nodes', 'material', 'frames', 'animation', 'emission', 'blend', 'states', 'defaultLit', 'hiddenInOwnCockpit', ...('brakeGlowRange' in lamp ? ['brakeGlowRange'] : [])], what);
  if (!(CAR_LAMP_ROLES as readonly unknown[]).includes(text(lamp.role, `${what}.role`, 32))) throw Error(`${what}.role: unknown lamp role`);
  if (!array(lamp.nodes, `${what}.nodes`, 64).map((node, i) => text(node, `${what}.nodes[${i}]`, 200)).length) throw Error(`${what}.nodes: empty`);
  text(lamp.material, `${what}.material`, 200);
  const frames = array(lamp.frames, `${what}.frames`, 256);
  // A null frame: the package has no texture for it, so there is nothing to draw.
  if (!frames.length || frames.some(path => path !== null && (typeof path !== 'string' || !DESCRIPTOR_TEXTURE_PATH.test(path)))) throw Error(`${what}.frames: expected texture paths or null`);
  for (const path of frames) if (path !== null && !declared.has(path as string)) throw Error(`${what}.frames: ${path} is not a texture of the body`);
  const frame = (index: unknown, at: string) => { if (index !== null && count(index, at, frames.length - 1) >= frames.length) throw Error(`${at}: no such frame`); };
  const animation = record(lamp.animation, `${what}.animation`);
  exactKeys(animation, ['method', 'rate', 'sequence'], `${what}.animation`);
  if (animation.method === null) {
    if (animation.rate !== null || animation.sequence !== null) throw Error(`${what}.animation: method is null but rate or sequence is not`);
  } else {
    text(animation.method, `${what}.animation.method`, 32);
    finite(animation.rate, `${what}.animation.rate`);
    array(animation.sequence, `${what}.animation.sequence`, 1024).forEach((index, j) => frame(index, `${what}.animation.sequence[${j}]`));
  }
  // A lamp drawn with a lit shader rather than a lamp shader (a disc glow, a headlight or brake lamp made of a lit material) has no emission.
  if (lamp.emission !== null) {
    const emission = record(lamp.emission, `${what}.emission`);
    exactKeys(emission, ['scale', 'vertexColour', 'viewBoost', 'ambientScaled', 'vertexAlpha'], `${what}.emission`);
    if (finite(emission.scale, `${what}.emission.scale`) < 0) throw Error(`${what}.emission.scale: negative`);
    for (const key of ['vertexColour', 'ambientScaled', 'vertexAlpha']) if (typeof emission[key] !== 'boolean') throw Error(`${what}.emission.${key}: expected true or false`);
    if (emission.viewBoost !== null) {
      const boost = record(emission.viewBoost, `${what}.emission.viewBoost`);
      exactKeys(boost, ['gain', 'power'], `${what}.emission.viewBoost`);
      finite(boost.gain, `${what}.emission.viewBoost.gain`);
      if (finite(boost.power, `${what}.emission.viewBoost.power`) <= 0) throw Error(`${what}.emission.viewBoost.power: must be positive`);
    }
  }
  if (lamp.blend !== 'alpha' && lamp.blend !== 'opaque') throw Error(`${what}.blend: expected alpha or opaque`);
  if (lamp.states !== null) {
    const states = record(lamp.states, `${what}.states`);
    exactKeys(states, ['off', 'on', 'brake'], `${what}.states`);
    for (const key of ['off', 'on', 'brake']) frame(states[key], `${what}.states.${key}`);
  }
  nullableFlag(lamp.defaultLit, `${what}.defaultLit`);
  nullableFlag(lamp.hiddenInOwnCockpit, `${what}.hiddenInOwnCockpit`);
  if ('brakeGlowRange' in lamp && lamp.brakeGlowRange !== null) {
    if (lamp.role !== 'discGlow') throw Error(`${what}.brakeGlowRange: only a disc glow has one`);
    const range = array(lamp.brakeGlowRange, `${what}.brakeGlowRange`, 2).map((n, j) => finite(n, `${what}.brakeGlowRange[${j}]`));
    if (range.length !== 2 || range[0] > range[1]) throw Error(`${what}.brakeGlowRange: expected [low, high]`);
  }
}

function pair(value: unknown, what: string): [number, number] {
  const values = array(value, what, 2).map(n => finite(n, what));
  if (values.length !== 2) throw Error(`${what}: expected two numbers`);
  return values as [number, number];
}

function argb(value: unknown, what: string): void {
  const channels = array(value, what, 4);
  if (channels.length !== 4) throw Error(`${what}: expected [a, r, g, b]`);
  channels.forEach(channel => count(channel, what, 255));
}

function integer(value: unknown, what: string): number {
  if (!Number.isSafeInteger(finite(value, what))) throw Error(`${what}: expected an integer`);
  return value as number;
}

/** One readout: exact keys in order, its material named by the body, the rpm range, a positive rev limit and unique, known elements. */
function parseReadout(value: unknown, what: string, declared: ReadonlySet<string>, materialNames: ReadonlySet<string>): void {
  const readout = record(value, what);
  orderedKeys(readout, READOUT_KEYS, what);
  if (!materialNames.has(text(readout.material, `${what}.material`, 200))) throw Error(`${what}.material: no body material is named ${readout.material}`);
  const rpm = record(readout.rpm, `${what}.rpm`);
  orderedKeys(rpm, ['min', 'max', 'altMin', 'altMax'], `${what}.rpm`);
  for (const key of ['min', 'max', 'altMin', 'altMax']) finite(rpm[key], `${what}.rpm.${key}`);
  if (!(finite(readout.revLimitRpm, `${what}.revLimitRpm`) > 0)) throw Error(`${what}.revLimitRpm: must be positive`);
  const names = array(readout.elements, `${what}.elements`, CAR_READOUT_ELEMENTS.length).map((item, i) => {
    const at = `${what}.elements[${i}]`, element = record(item, at);
    orderedKeys(element, READOUT_ELEMENT_KEYS, at);
    const name = text(element.name, `${at}.name`, 64);
    if (!(CAR_READOUT_ELEMENTS as readonly string[]).includes(name)) throw Error(`${at}.name: ${name} is not a readout element`);
    if (element.texture !== null) {
      if (typeof element.texture !== 'string' || !DESCRIPTOR_TEXTURE_PATH.test(element.texture)) throw Error(`${at}.texture: expected a texture path or null`);
      if (!declared.has(element.texture)) throw Error(`${at}.texture: ${element.texture} is not a texture of the body`);
    }
    for (const key of ['scale', 'offset', 'uvMin', 'uvMax']) pair(element[key], `${at}.${key}`);
    for (const key of ['alphaColor', 'offAlphaColor', 'altAlphaColor']) argb(element[key], `${at}.${key}`);
    const orientation = integer(element.orientation, `${at}.orientation`);
    if (orientation < 0 || orientation > 8) throw Error(`${at}.orientation: expected 0 to 8`);
    if (integer(element.elements, `${at}.elements`) < 1) throw Error(`${at}.elements: must be at least 1`);
    integer(element.renderOrder, `${at}.renderOrder`);
    for (const key of ['maxValue', 'threshold', 'altValue']) if (element[key] !== null) finite(element[key], `${at}.${key}`);
    if (element.altUvOffset !== null) pair(element.altUvOffset, `${at}.altUvOffset`);
    finite(element.defaultValue, `${at}.defaultValue`);
    return name;
  });
  if (!names.length) throw Error(`${what}.elements: empty`);
  if (new Set(names).size !== names.length) throw Error(`${what}.elements: an element is listed twice`);
  if (readout.canvasSize !== null && pair(readout.canvasSize, `${what}.canvasSize`).some(side => !Number.isSafeInteger(side) || side < 1)) {
    throw Error(`${what}.canvasSize: expected positive whole pixels or null`);
  }
  const fonts = array(readout.fonts, `${what}.fonts`, 64).map((item, i) => {
    const at = `${what}.fonts[${i}]`, font = record(item, at);
    orderedKeys(font, READOUT_FONT_KEYS, at);
    if (typeof font.texture !== 'string' || !DESCRIPTOR_TEXTURE_PATH.test(font.texture)) throw Error(`${at}.texture: expected a texture path`);
    if (!declared.has(font.texture)) throw Error(`${at}.texture: ${font.texture} is not a texture of the body`);
    const size = pair(font.size, `${at}.size`), cell = pair(font.cell, `${at}.cell`);
    if ([...size, ...cell].some(side => !Number.isSafeInteger(side) || side < 1) || cell[0] > size[0] || cell[1] > size[1]) throw Error(`${at}: expected whole pixel sizes, cells within the sheet`);
    if (integer(font.columns, `${at}.columns`) !== Math.floor(size[0] / cell[0])) throw Error(`${at}.columns: expected the sheet width over the cell width`);
    const advances = array(font.advances, `${at}.advances`, 255);
    if (!advances.length || advances.length !== Math.min(255, (font.columns as number) * Math.floor(size[1] / cell[1]))) throw Error(`${at}.advances: expected one per cell, at most 255`);
    advances.forEach((advance, j) => count(advance, `${at}.advances[${j}]`, cell[0] - 1));
    return font.texture;
  });
  if (new Set(fonts).size !== fonts.length) throw Error(`${what}.fonts: a font is listed twice`);
  const used = new Set<number>();
  const texts = array(readout.texts, `${what}.texts`, CAR_READOUT_TEXTS.length).map((item, i) => {
    const at = `${what}.texts[${i}]`, field = record(item, at);
    orderedKeys(field, READOUT_TEXT_KEYS, at);
    const name = text(field.name, `${at}.name`, 64);
    if (!(CAR_READOUT_TEXTS as readonly string[]).includes(name)) throw Error(`${at}.name: ${name} is not a readout text`);
    const font = count(field.font, `${at}.font`, 63);
    if (font >= fonts.length) throw Error(`${at}.font: no font ${font}`);
    used.add(font);
    pair(field.scale, `${at}.scale`); pair(field.offset, `${at}.offset`);
    for (const key of ['alignW', 'alignH', 'units']) if (![0, 1, 2].includes(integer(field[key], `${at}.${key}`))) throw Error(`${at}.${key}: expected 0, 1 or 2`);
    argb(field.alphaColor, `${at}.alphaColor`);
    if (typeof field.defaultValue !== 'string' || field.defaultValue.length > 64) throw Error(`${at}.defaultValue: expected text of at most 64 characters`);
    return name;
  });
  if (new Set(texts).size !== texts.length) throw Error(`${what}.texts: a text is listed twice`);
  if (used.size !== fonts.length) throw Error(`${what}.fonts: a font no text uses`);
}

/** A descriptor's `optionNodes` (or an appearance's): `option_` names, sorted, unique. */
function optionNodes(value: unknown, at: string): string[] {
  const names = array(value, at, 4096).map((name, i) => text(name, `${at}[${i}]`, 200));
  if (names.some((name, i) => !OPTION_NODE.test(name) || (i > 0 && names[i - 1] >= name))) throw Error(`${at}: expected sorted, unique option_ node names`);
  return names;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort(), right = [...b].sort();
  return left.every((value, i) => value === right[i]);
}

/**
 * The descriptor of the body `row` (its catalog row): exact keys in order, option nodes, appearances covering exactly the body's vehicle ids and carrying no
 * build selector, the lamps, glow materials, materials, the three cameras and the readouts (each used by an appearance), and every texture the descriptor
 * names is one the row declares.
 */
export function parseBodyDescriptor(value: unknown, row: DescriptorBody): BodyDescriptor {
  const what = `${row.folder} descriptor`, descriptor = record(value, what);
  orderedKeys(descriptor, BODY_DESCRIPTOR_KEYS, what);
  const declared = new Set<string>(row.textures.map(texture => descriptorTexturePath(texture.sha256)));
  const declaredVolumes = new Set<string>(row.volumes.map(volume => descriptorVolumePath(volume.sha256))), usedVolumes = new Set<string>();
  const options = new Set(optionNodes(descriptor.optionNodes, `${what}.optionNodes`));
  const readoutIndexes: Array<number | null> = [];
  const aliases = array(descriptor.appearances, `${what}.appearances`, 5000).map((item, i) => {
    const at = `${what}.appearances[${i}]`, appearance = record(item, at);
    knownKeys(appearance, APPEARANCE_KEYS, ['materialTextures'], at);
    const alias = text(appearance.alias, `${at}.alias`, 160);
    if (typeof appearance.albedo !== 'string' || !DESCRIPTOR_TEXTURE_PATH.test(appearance.albedo)) throw Error(`${at}.albedo: invalid albedo`);
    const paint = record(appearance.paint, `${at}.paint`);
    text(paint.kind, `${at}.paint.kind`);
    record(paint.maps, `${at}.paint.maps`);
    if (optionNodes(appearance.optionNodes, `${at}.optionNodes`).some(name => !options.has(name))) throw Error(`${at}.optionNodes: names a node the body does not list`);
    if (appearance.materialTextures !== undefined) {
      for (const path of Object.values(record(appearance.materialTextures, `${at}.materialTextures`))) {
        if (typeof path !== 'string' || !DESCRIPTOR_TEXTURE_PATH.test(path)) throw Error(`${at}.materialTextures: invalid livery texture`);
      }
    }
    readoutIndexes.push(appearance.readout === null ? null : count(appearance.readout, `${at}.readout`));
    const box = array(appearance.reflectionBox, `${at}.reflectionBox`, 8);
    if (box.length !== 8) throw Error(`${at}.reflectionBox: expected 8 corners`);
    box.forEach((corner, c) => vec3(corner, `${at}.reflectionBox[${c}]`, 100));
    return alias;
  });
  if (!sameList(aliases, row.vehicleIds)) throw Error(`${what}: the appearance aliases differ from the body's vehicleIds`);
  array(descriptor.lamps, `${what}.lamps`, 4096).forEach((lamp, i) => parseLamp(lamp, `${what}.lamps[${i}]`, declared));
  const glow = array(descriptor.glowMaterialIds, `${what}.glowMaterialIds`, 4096).map((id, i) => text(id, `${what}.glowMaterialIds[${i}]`, 200));
  sortedUnique(glow, `${what}.glowMaterialIds`);
  const materialIds = new Set<string>(), materialNames = new Set<string>();
  array(descriptor.materials, `${what}.materials`, 4096).forEach((item, i) => {
    const at = `${what}.materials[${i}]`, material = record(item, at);
    materialIds.add(text(material.id, `${at}.id`, 200));
    materialNames.add(text(material.name, `${at}.name`, 200));
    if (typeof material.paint !== 'boolean') throw Error(`${at}.paint: expected a boolean`);
    if (material.reflectionOcclusion !== undefined) {
      if (material.paint) throw Error(`${at}.reflectionOcclusion: a paint material has none`);
      usedVolumes.add(parseReflectionOcclusion(material.reflectionOcclusion, `${at}.reflectionOcclusion`, declaredVolumes));
    }
    if (!material.paint) {
      const surface = record(material.surface, `${at}.surface`);
      text(surface.kind, `${at}.surface.kind`);
      record(surface.maps, `${at}.surface.maps`);
      if (surface.rearView !== undefined && surface.rearView !== true) throw Error(`${at}.surface.rearView: expected true or absent`);
    }
  });
  if (materialIds.size !== (descriptor.materials as unknown[]).length) throw Error(`${what}.materials: duplicate material ids`);
  for (const id of glow) if (!materialIds.has(id)) throw Error(`${what}.glowMaterialIds: glow material ${id} is not in materials`);
  const cameraSet = record(descriptor.cameras, `${what}.cameras`);
  orderedKeys(cameraSet, ['frame', 'cockpitViewRule', 'list', 'chase'], `${what}.cameras`);
  const chase = record(cameraSet.chase, `${what}.cameras.chase`);
  orderedKeys(chase, ['lodMultiplier'], `${what}.cameras.chase`);
  if (!(finite(chase.lodMultiplier, `${what}.cameras.chase.lodMultiplier`) > 0)) throw Error(`${what}.cameras.chase.lodMultiplier: must be positive`);
  text(cameraSet.frame, `${what}.cameras.frame`, 400);
  text(cameraSet.cockpitViewRule, `${what}.cameras.cockpitViewRule`, 400);
  const names = array(cameraSet.list, `${what}.cameras.list`, 64).map((item, i) => {
    const at = `${what}.cameras.list[${i}]`, camera = record(item, at);
    vec3(camera.position, `${at}.position`, 10);
    vec3(camera.orientation, `${at}.orientation`, 10);
    const fov = array(camera.fov, `${at}.fov`, 2).map(degrees => finite(degrees, `${at}.fov`));
    const clip = array(camera.clipPlanes, `${at}.clipPlanes`, 2).map(metres => finite(metres, `${at}.clipPlanes`));
    if (fov.length !== 2 || fov.some(degrees => degrees <= 5 || degrees >= 175)) throw Error(`${at}.fov: expected two angles in degrees`);
    if (clip.length !== 2 || !(clip[0] > 0 && clip[1] > clip[0])) throw Error(`${at}.clipPlanes: expected near < far`);
    if (camera.cockpitView !== 'in' && camera.cockpitView !== 'out') throw Error(`${at}.cockpitView: expected in or out`);
    if (!(finite(camera.lodMultiplier, `${at}.lodMultiplier`) > 0)) throw Error(`${at}.lodMultiplier: must be positive`);
    if (camera.shadow !== null) {
      const shadow = record(camera.shadow, `${at}.shadow`);
      orderedKeys(shadow, ['nearM', 'farM', 'splitRatio', 'depthBias', 'slopeBias'], `${at}.shadow`);
      const optional = (value: unknown, what: string) => value === null ? null : finite(value, `${at}.shadow.${what}`);
      const near = optional(shadow.nearM, 'nearM'), far = optional(shadow.farM, 'farM'), ratio = optional(shadow.splitRatio, 'splitRatio');
      if ((near !== null && !(near > 0)) || (far !== null && !(far > 0)) || (near !== null && far !== null && !(far > near)))
        throw Error(`${at}.shadow: expected 0 < nearM < farM`);
      if (ratio !== null && !(ratio >= 0 && ratio <= 1)) throw Error(`${at}.shadow.splitRatio: expected 0 to 1`);
      if ((shadow.depthBias === null) !== (shadow.slopeBias === null)) throw Error(`${at}.shadow: depthBias and slopeBias are set together`);
      if (shadow.depthBias !== null) {
        const bias = array(shadow.depthBias, `${at}.shadow.depthBias`, 8).map(value => finite(value, `${at}.shadow.depthBias`));
        if (!bias.length || bias.some(value => value < 0)) throw Error(`${at}.shadow.depthBias: expected 1 to 8 non-negative values`);
        if (finite(shadow.slopeBias, `${at}.shadow.slopeBias`) < 0) throw Error(`${at}.shadow.slopeBias: negative`);
      }
      if (near === null && far === null && ratio === null && shadow.depthBias === null) throw Error(`${at}.shadow: sets no key (expected null)`);
    }
    return text(camera.name, `${at}.name`, 64);
  });
  if (!sameList(names, ['cockpit', 'hood', 'roof'])) throw Error(`${what}.cameras.list: expected exactly the cockpit, hood and roof cameras`);
  parseLights(descriptor.lights, `${what}.lights`);
  const readouts = array(descriptor.readouts, `${what}.readouts`, 64);
  readouts.forEach((readout, i) => parseReadout(readout, `${what}.readouts[${i}]`, declared, materialNames));
  if (new Set(readouts.map(readout => JSON.stringify(readout))).size !== readouts.length) throw Error(`${what}.readouts: a readout is listed twice`);
  readoutIndexes.forEach((index, i) => { if (index !== null && index >= readouts.length) throw Error(`${what}.appearances[${i}].readout: no readout ${index}`); });
  readouts.forEach((_, index) => { if (!readoutIndexes.includes(index)) throw Error(`${what}.readouts[${index}]: no appearance uses it`); });
  const raw = JSON.stringify(descriptor);
  for (const path of raw.match(ANY_TEXTURE_PATH) ?? []) if (!declared.has(path)) throw Error(`${row.folder}: descriptor uses undeclared texture vehicles/${path}`);
  for (const path of raw.match(ANY_VOLUME_PATH) ?? []) if (!declaredVolumes.has(path)) throw Error(`${row.folder}: descriptor uses undeclared volume vehicles/${path}`);
  for (const path of declaredVolumes) if (!usedVolumes.has(path)) throw Error(`${row.folder}: volume vehicles/${path} is declared but no material uses it`);
  return value as BodyDescriptor;
}
