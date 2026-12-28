import { skyBodies } from '../../../../src/components/replay/view3d/night/skyBodies.js';
import { expect, it, vi } from 'vitest';
import { Color, CubeCamera, WebGLCoordinateSystem, ShaderChunk, BoxGeometry, DirectionalLight, FogExp2, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoToneMapping, OrthographicCamera, PerspectiveCamera, Scene, Texture, Vector3, type Camera, type ShaderMaterial, type WebGLRenderer } from 'three';
import { addSceneEnvironment, sceneLighting, sceneSun, sunSeenFrom, type SceneVenue } from '../../../../src/components/replay/view3d/sceneEnvironment.js';
import { hazePart } from '../../../../src/components/replay/view3d/atmosphere/haze.js';
import { composedMaterial } from '../../../../src/components/replay/view3d/shaders/composer.js';
import { unlitTemplate } from '../../../../src/components/replay/view3d/shaders/unlitTemplate.js';
import { hazeColour, hazeDensity, skyConditions } from '../../../../src/components/replay/view3d/atmosphere/skyDome.js';
import { GAME_LIGHT_UNIT, sunRadiance } from '../../../../src/components/replay/view3d/atmosphere/sunSamples.js';
import { TEST_HAZE_WEIGHTS, testLayoutNight, testShading, testSky, testSun } from '../../../helpers/scenes/sceneryProfiles.js';
import { cascadeAtlasUniform } from '../../../../src/components/replay/view3d/shadows/cascadeSampling.js';
import { passValues, SCENE_BLOCK, sceneBlock, sceneValue } from '../../../../src/components/replay/view3d/shaders/sceneBlock.js';
import { sceneEnvironmentMap } from '../../../../src/components/replay/view3d/shaders/sceneLight.js';
import { sceneryReflectionUniforms } from '../../../../src/components/replay/view3d/scenery/materials/sceneryReflection.js';

/** The sun's light in scene units, as the environment's sun carries it. */
/** A scene-block vec3 as a vector. */
const blockVector = (name: keyof typeof SCENE_BLOCK.offsets) => new Vector3().fromArray(sceneBlock, SCENE_BLOCK.offsets[name]);
const sunColour = (sun: Parameters<typeof sunRadiance>[0], elevationDeg: number, cloudCover: number) => sunRadiance(sun, elevationDeg, cloudCover).multiplyScalar(GAME_LIGHT_UNIT);

const probe = vi.hoisted(() => ({render: vi.fn<(scene: Scene) => void>(), dispose: vi.fn(), cubemaps: 0}));
vi.mock('three', async importOriginal => {
  const actual = await importOriginal<typeof import('three')>();
  // A PMREM as three's generator makes one for the probe's 128 px faces: its levels down to 8 px.
  const pmrem = () => Object.assign(new actual.Texture(), {isPMREMTexture: true, mipmaps: [128, 64, 32, 16, 8].map(width => ({width, height: width}))});
  return {...actual, PMREMGenerator: class {
    fromScene(scene: Scene) { probe.render(scene); return {texture: pmrem(), dispose: probe.dispose}; }
    fromCubemap() { probe.cubemaps++; return {texture: pmrem(), dispose: probe.dispose}; }
    dispose() {}
  }};
});
const fakeRenderer = () => ({capabilities: {maxTextureSize: 16384}, state: {buffers: {depth: {getReversed: () => false, setReversed() {}}}}, render: vi.fn(), clear: vi.fn(), autoClear: true, getRenderTarget: () => null, setRenderTarget: vi.fn(), setScissorTest: vi.fn(), getScissorTest: () => false, copyTextureToTexture: vi.fn(), initRenderTarget: vi.fn(), getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, xr: {enabled: false}, coordinateSystem: WebGLCoordinateSystem});
/** A mid-afternoon race sun at Le Mans. */
const afternoon = {date: '2023-06-10', sessions: [{id: 'race' as const, localTime: '15:00', sunElevationDeg: 50, sunBearingDeg: 200}], airPollution: 0.6, hazeBaseScale: 1, ...TEST_HAZE_WEIGHTS, latitudeDeg: 47.95, longitudeDeg: 0.22, utcOffsetHours: 2};
/** The synthetic sky with the probe at the scene origin, its one night scene at its daylight's place and date. */
const venue = (daylight: SceneVenue['daylight'] = afternoon, position: [number, number, number] = [0, 0, 0]): SceneVenue => {
  const night = testLayoutNight();
  night.scenes = [{...night.scenes[0], date: daylight.date, latitudeDeg: daylight.latitudeDeg, longitudeDeg: daylight.longitudeDeg, timezoneHours: daylight.utcOffsetHours, utcOffsetHours: daylight.utcOffsetHours}];
  return {daylight, sky: testSky(), environmentProbe: {position}, irradianceProbes: [], shading: testShading(), night};
};
/** The environment at the venue's published race sun. */
const environmentAt = (scene: Scene, renderer: WebGLRenderer, at: SceneVenue, origin = new Vector3()) => addSceneEnvironment(scene, renderer, at, origin, 'chase', null, sceneSun(at, origin.y));
const skyMaterial = (scene: Scene) => (scene.getObjectByName('sky') as Mesh<BoxGeometry, ShaderMaterial>).material;

it('uses the analytic sky, PMREM and a sun light without three shadow maps, keeping the shared lighting chunks', () => {
  const scene = new Scene(), renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer()} as unknown as WebGLRenderer;
  const lightChunk = ShaderChunk.lights_fragment_begin, lightPars = ShaderChunk.lights_pars_begin;
  const material = new MeshStandardMaterial(), receiver = new Mesh(new BoxGeometry(), material); receiver.receiveShadow = true; scene.add(receiver);
  const initial = sceneSun(venue(), 0), toSun = initial.lighting.sunDirection;
  const environment = addSceneEnvironment(scene, renderer, venue(), new Vector3(), 'chase', null, initial);
  expect(scene.getObjectByName('default-terrain')).toBeUndefined(); expect(scene.children.filter(child => child instanceof Mesh && child.name !== 'sky')).toEqual([receiver]);
  expect(scene.getObjectByName('sky')).toBeDefined();
  // The fog is exponential in the distance along the ray, as thick as the daylight's haze.
  expect(scene.fog).toBeInstanceOf(FogExp2); expect((scene.fog as FogExp2).density).toBeCloseTo(hazeDensity(testSky(), afternoon, initial.weather, initial.sunElevationDeg), 12);
  expect(ShaderChunk.fog_vertex).toContain('vFogDepth = - mvPosition.z;'); // three's own fog chunks stay as they are.
  expect(skyMaterial(scene).name).toBe('sky-dome');
  // The dome hazes toward its own haze colour (set with the fog's, not three's fog).
  expect(skyMaterial(scene).fog).toBe(false); expect((skyMaterial(scene).uniforms.hazeColour.value as Color).r).toBeGreaterThan(0);
  expect(scene.background).toBeNull();
  expect(renderer.toneMapping).toBe(NoToneMapping); // The exposure pass applies the camera profile's tone curve.
  const camera = new PerspectiveCamera(48, 1.5, 0.5, 15000); camera.position.set(500, 3, -200); camera.updateMatrixWorld();
  environment.setCamera(camera); environment.update();
  const suns = scene.children.filter((child): child is DirectionalLight => child instanceof DirectionalLight);
  // One sun light; its shadow comes from the package's cascades (shadows/), not a three shadow map.
  expect(suns.map(light => light.name)).toEqual(['sun']);
  const [sun] = suns;
  expect(sun.castShadow).toBe(false); expect(sun.intensity).toBe(1);
  expect(sun.color.toArray()).toEqual(sunColour(testSun(), initial.sunElevationDeg, 0).toArray());
  expect(sun.position.clone().sub(sun.target.position).normalize().toArray().map(v => +v.toFixed(6))).toEqual(toSun.toArray().map(v => +v.toFixed(6)));
  expect(blockVector('surface_crownSun').distanceTo(toSun)).toBeLessThan(1e-6); // Foliage cards read the same sun.
  // Materials keep their own compile hooks and the shared lighting chunks stay three.js's.
  expect(material.defines ?? {}).not.toHaveProperty('USE_CSM');
  expect(ShaderChunk.lights_fragment_begin).toBe(lightChunk); expect(ShaderChunk.lights_pars_begin).toBe(lightPars);
  environment.setCamera(new OrthographicCamera(-80, 80, 80, -80, 0.5, 15000));
  environment.update(); expect(scene.children.filter(child => child instanceof DirectionalLight)).toHaveLength(1);
  expect(scene.environment).toBeInstanceOf(Texture); expect(scene.environmentIntensity).toBe(1);
  // Each render of the scene gives the composed lit programs the sun and the environment three gives the built-in materials.
  scene.onBeforeRender(renderer, scene, camera, null as never, null as never, null as never);
  expect(blockVector('lit_sunDirection').distanceTo(toSun)).toBeLessThan(1e-6); expect(blockVector('lit_sunColour').toArray()).toEqual(sun.color.toArray().map(Math.fround));
  expect(sceneEnvironmentMap.value).toBe(scene.environment); expect(passValues().lit_environmentIntensity).toBe(1);
  const sky = scene.getObjectByName('sky') as Mesh<BoxGeometry, ShaderMaterial>;
  const reflectedSky = probe.render.mock.calls.at(-1)![0].getObjectByName('sky') as Mesh;
  expect(reflectedSky.material).toBe(sky.material);
  // The lower hemisphere is sunlit ground (albedo 0.2), not a near-black plane: shaded faces get bounce light.
  const ground = probe.render.mock.calls.at(-1)![0].children.find(child => child instanceof Mesh && child.name !== 'sky') as Mesh<BoxGeometry, MeshBasicMaterial>;
  expect(ground.material.color.r).toBeCloseTo(0.2 * sun.color.r * toSun.y / Math.PI, 6);
  expect((sky.material.uniforms.sunDirection.value as Vector3).distanceTo(toSun)).toBeLessThan(1e-12);
  environment.dispose(); expect(scene.environment).toBeNull(); expect(probe.dispose).toHaveBeenCalledOnce();
  expect(sceneEnvironmentMap.value).toBeNull(); // The next shell's warm-up binds no disposed environment.
  expect(scene.children.some(child => child instanceof DirectionalLight)).toBe(false);
});

const raceSessions = (race: number, sunBearingDeg?: number) => [{id: 'race' as const, localTime: '11:00', sunElevationDeg: race, sunBearingDeg}, {id: 'qualify' as const, localTime: '15:00', sunElevationDeg: 46.1},
  {id: 'practice1' as const, localTime: '11:00', sunElevationDeg: 51.88}, {id: 'practice2' as const, localTime: '15:30', sunElevationDeg: 40.89}];

it('lights a layout from its published daylight: race-start sun height and bearing', () => {
  const fuji = sceneLighting(venue({date: '2023-09-10', sessions: raceSessions(51.88, 136.26), airPollution: 0.5, hazeBaseScale: 0.55, ...TEST_HAZE_WEIGHTS, latitudeDeg: 35.37, longitudeDeg: 138.93, utcOffsetHours: 9}));
  expect(Math.asin(fuji.sunDirection.y) * 180 / Math.PI).toBeCloseTo(51.88, 6);
  expect(fuji.sunDirection.x).toBeCloseTo(0.42680, 5);
  expect(fuji.sunDirection.z).toBeCloseTo(0.44600, 5);
  expect(fuji.sunDirection.length()).toBeCloseTo(1, 9);
  // A published race start after sunset is held on the horizon.
  expect(sceneLighting(venue({date: '2023-11-04', sessions: raceSessions(-3, 250), airPollution: 0.8, hazeBaseScale: 1, ...TEST_HAZE_WEIGHTS, latitudeDeg: 35.37, longitudeDeg: 138.93, utcOffsetHours: 9})).sunDirection.y).toBe(0);
  // A package session without a bearing shows nothing rather than a guessed sun.
  expect(() => sceneLighting(venue({...afternoon, sessions: raceSessions(40)}))).toThrow('race session has no sun bearing');
});

const height = (lighting: {sunDirection: {y: number}}) => Math.asin(lighting.sunDirection.y) * 180 / Math.PI;

it("places the sun at the replay's clock: session start plus session time at the layout's location", () => {
  const sessions = [{id: 'race' as const, localTime: '13:00', sunElevationDeg: 50, sunBearingDeg: 180}, {id: 'qualify' as const, localTime: '12:45', sunElevationDeg: 46.1},
    {id: 'practice1' as const, localTime: '11:00', sunElevationDeg: 51.88}, {id: 'practice2' as const, localTime: '15:30', sunElevationDeg: 40.89}];
  const located = {date: '2023-09-10', sessions, airPollution: 0.5, hazeBaseScale: 0.55, ...TEST_HAZE_WEIGHTS, latitudeDeg: 35.37, longitudeDeg: 138.93, utcOffsetHours: 9};
  const fuji = {latitudeDeg: 35.37, longitudeDeg: 138.93, utcOffsetHours: 9};
  // An online event's start (here 15:30 qualifying, 120 s in) wins over the session default.
  expect(height(sceneLighting(venue(located), {session: 'qualify', startMinute: 930, sessionTimeSec: 120})))
    .toBeCloseTo(skyBodies(fuji, '2023-09-10', 932 * 60).sun.elevationDeg, 6);
  // Offline, the session's default time, plus the session time.
  expect(height(sceneLighting(venue(located), {session: 'practice1', startMinute: null, sessionTimeSec: 3600})))
    .toBeCloseTo(skyBodies(fuji, '2023-09-10', 720 * 60).sun.elevationDeg, 6);
  // Without a clock, the race session's published sun.
  expect(height(sceneLighting(venue(located)))).toBeCloseTo(50, 6);
});

const sunAt = (latitudeDeg: number, date: string, minute: number) => skyBodies({latitudeDeg, longitudeDeg: 0, utcOffsetHours: 0}, date, minute * 60).sun;

it('places the sun as the sky middleware does: overhead at the equator at solar noon on the equinox, east in the morning, west in the afternoon', () => {
  expect(sunAt(0, '2026-03-20', 12 * 60 + 7).elevationDeg).toBeGreaterThan(89);
  const morning = sunAt(48, '2026-06-21', 9 * 60), lateAfternoon = sunAt(48, '2026-06-21', 15 * 60 + 4);
  expect(morning.bearingDeg).toBeGreaterThan(90); expect(morning.bearingDeg).toBeLessThan(135);
  expect(lateAfternoon.bearingDeg).toBeGreaterThan(225); expect(lateAfternoon.bearingDeg).toBeLessThan(270);
  expect(morning.elevationDeg).toBeCloseTo(lateAfternoon.elevationDeg, 0);
});

it("takes the sun's colour and strength from the layout's sun grid in scene units, dimmed by the replay's cloud cover", () => {
  // Grid samples come back exactly, scaled by the one unit conversion.
  expect(sunColour(testSun(), 90, 0).toArray().map(v => +v.toFixed(9))).toEqual([100 * GAME_LIGHT_UNIT, 104 * GAME_LIGHT_UNIT, 95 * GAME_LIGHT_UNIT].map(v => +v.toFixed(9)));
  const low = sunColour(testSun(), 3, 0), high = sunColour(testSun(), 90, 0);
  expect(low.b / low.r).toBeLessThan(high.b / high.r); expect(low.r).toBeLessThan(high.r);
  // Full cover halves the synthetic grid; half cover sits between.
  expect(sunColour(testSun(), 90, 1).g).toBeCloseTo(52 * GAME_LIGHT_UNIT, 9);
  expect(sunColour(testSun(), 90, 0.5).g).toBeCloseTo(78 * GAME_LIGHT_UNIT, 9);
});

it("thickens the haze with the layout's haze scale and air pollution and colours it with the sky above the horizon toward the view", () => {
  const scene = new Scene(), renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer()} as unknown as WebGLRenderer;
  const daylight = {date: '2023-06-10', sessions: [{id: 'qualify' as const, localTime: '20:45', sunElevationDeg: 12, sunBearingDeg: 290}], airPollution: 0.6, hazeBaseScale: 1, ...TEST_HAZE_WEIGHTS, latitudeDeg: 47.95, longitudeDeg: 0.22, utcOffsetHours: 2};
  // The replay's cloud cover sets the weather, dims the sun and thickens the haze.
  const clock = {session: 'qualify' as const, startMinute: null, sessionTimeSec: 0, cloudCover: 0.62};
  const environment = addSceneEnvironment(scene, renderer, venue(daylight), new Vector3(), 'chase', null, sceneSun(venue(daylight), 0, clock)), fog = scene.fog as FogExp2;
  try {
    const sun = sceneLighting(venue(daylight), clock).sunDirection, sunElevationDeg = Math.asin(sun.y) * 180 / Math.PI, weather = skyConditions(daylight, 0.62);
    expect(fog.density).toBeCloseTo(hazeDensity(testSky(), daylight, weather, sunElevationDeg), 12);
    const horizon = hazeColour(testSky(), sun, weather);
    expect((scene.getObjectByName('sun') as DirectionalLight).color.toArray()).toEqual(sunColour(testSun(), sunElevationDeg, 0.62).toArray());
    const camera = new PerspectiveCamera(48, 1.5, 0.5, 15000), toward = (x: number, z: number) => { camera.lookAt(x, 0, z); camera.updateMatrixWorld(); environment.update(); return fog.color.clone(); };
    environment.setCamera(camera);
    const sunward = toward(sun.x * 100, sun.z * 100), away = toward(-sun.x * 100, -sun.z * 100);
    const heading = Math.atan2(-sun.z, -sun.x), expected = horizon(heading, new Color());
    expect(away.toArray().map(v => +v.toFixed(6))).toEqual(expected.toArray().map(v => +v.toFixed(6)));
    // The haze toward a low sun is brighter than away from it.
    expect(sunward.r).toBeGreaterThan(away.r);
    // The scene's haze terms are in the scene block hazed programs share: its origin height, its sun and its sunward share, and the fog's colour.
    const shader = composedMaterial(unlitTemplate, [hazePart]);
    environment.applyHaze();
    expect(shader.uniforms).not.toHaveProperty('HAZE_ORIGIN_Y'); expect(shader.fog).toBe(false);
    expect(sceneValue('HAZE_ORIGIN_Y')).toBe(0); expect(blockVector('HAZE_SUN_DIRECTION').distanceTo(sun)).toBeLessThan(1e-6);
    expect(sceneValue('HAZE_SUNWARD')).toBeGreaterThan(0); expect(sceneValue('haze_density')).toBe(Math.fround(fog.density));
    expect(blockVector('haze_colour').toArray()).toEqual(fog.color.toArray().map(Math.fround));
  } finally { environment.dispose(); }
});

it("captures the venue at the package's probe without the cars, twice, and lights the scene with the second capture", () => {
  const render = vi.fn<(scene: Scene, camera: Camera) => void>(), scene = new Scene(), renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer(), render} as unknown as WebGLRenderer;
  const car = new Mesh(new BoxGeometry(), new MeshBasicMaterial()); scene.add(car);
  const seen: {at: number[]; car: boolean; lit: boolean; composedLit: boolean; environment: Texture | null; emission: number; reflecting: number}[] = [];
  render.mockImplementation((_scene, camera) => {
    _scene.onBeforeRender(renderer, _scene, camera, null as never, null as never, null as never);
    if (camera.parent instanceof CubeCamera) seen.push({at: camera.parent.position.toArray(), car: car.visible, lit: scene.environmentIntensity > 0, composedLit: passValues().lit_environmentIntensity > 0, environment: scene.environment, emission: passValues().surface_emission, reflecting: sceneryReflectionUniforms.surface_reflectionReady.value});
  });
  const environment = environmentAt(scene, renderer, venue(afternoon, [110, 7, -40]), new Vector3(100, 5, 20));
  environment.setDynamic([car]);
  try {
    const first = scene.environment, cubemaps = probe.cubemaps;
    environment.captureVenue();
    expect(probe.cubemaps - cubemaps).toBe(2); expect(seen).toHaveLength(12);
    // LMU local (110, 7, -40) against the origin (100, 5, 20): scene x right, y up, z mirrored.
    expect(seen.every(face => face.at.join() === '10,2,60' && !face.car)).toBe(true);
    // Unlit like the game's probe: no emission while it is captured, back on after.
    expect(seen.every(face => face.emission === 0) && passValues().surface_emission === 1).toBe(true);
    expect(seen.slice(0, 6).every(face => !face.lit) && seen.slice(6).every(face => face.lit)).toBe(true);
    expect(seen.every(face => face.composedLit === face.lit)).toBe(true); // The composed programs follow the scene's intensity.
    // The sun-only pass keeps the first environment bound (at zero intensity), so no material needs a second program.
    expect(seen.slice(0, 6).every(face => face.environment === first)).toBe(true); expect(scene.environmentIntensity).toBe(1);
    expect(car.visible).toBe(true); expect(scene.environment).not.toBe(first); expect(scene.environment).toBeInstanceOf(Texture);
    // A capture again (another sun) sees the scenery as the first did, without the last capture's reflection in it.
    expect(sceneryReflectionUniforms.surface_reflectionReady.value).toBe(1);
    environment.captureVenue();
    expect(seen).toHaveLength(24); expect(seen.every(face => face.reflecting === 0)).toBe(true);
    expect(sceneryReflectionUniforms.surface_reflectionReady.value).toBe(1);
  } finally { environment.dispose(); }
  expect(scene.environment).toBeNull();
});

it("captures the local probes the camera is within range of and blends them with the venue's by the camera's place", () => {
  const render = vi.fn<(scene: Scene, camera: Camera) => void>(), scene = new Scene(), renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer(), render} as unknown as WebGLRenderer;
  const faces: string[] = [];
  render.mockImplementation((root, camera) => { if (root === scene && camera.parent instanceof CubeCamera) faces.push(camera.parent.position.toArray().join()); });
  const blends = () => render.mock.calls.filter(([root, camera]) => root !== scene && camera.parent instanceof CubeCamera).length;
  // One local probe at LMU (50, 2, 0), its volume the box (40..60, 0..10, -10..10), weighing to 100 m from it.
  const positions = [40, 0, -10, 60, 0, -10, 60, 10, -10, 40, 10, -10, 40, 0, 10, 60, 0, 10, 60, 10, 10, 40, 10, 10];
  const triangles = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
  const at = {...venue(), irradianceProbes: [{name: 'IRRAD_0', position: [50, 2, 0] as [number, number, number], rangeM: 100, volumes: [{name: 'IRRAD_VOL_0', positions, triangles}]}]};
  const view = new PerspectiveCamera(48, 1.5, 0.5, 15000), place = (x: number) => { view.position.set(x, 5, 0); view.updateMatrixWorld(); };
  const environment = environmentAt(scene, renderer, at);
  environment.setCamera(view);
  // The scenery around the venue's probe shows while its faces draw, the camera's again after; the local probes see the camera's.
  const shownFor: Array<string | null> = [];
  environment.setVenueScenery((point, reachM) => { shownFor.push(point ? `${point.toArray().join()} ${reachM}` : null); });
  try {
    // Inside the volume at load: the venue's probe, then the local one, each two passes of six faces.
    place(50); const cubemaps = probe.cubemaps;
    environment.captureVenue();
    expect(faces).toEqual([...Array<string>(12).fill('0,0,0'), ...Array<string>(12).fill('50,2,0')]);
    expect(shownFor).toEqual(['0,0,0 3000', null, '0,0,0 3000', null]);
    expect(probe.cubemaps - cubemaps).toBe(4); expect(blends()).toBe(0); // Each shown alone: prefiltered as captured.
    expect(environment.stepCapture()).toBe('idle');
    // Far from the volume the venue's probe lights the scene alone; 40 m out the local one weighs 0.6: a blend of the two.
    place(1000); environment.update(); expect(probe.cubemaps - cubemaps).toBe(5); expect(blends()).toBe(0);
    place(100); environment.update(); expect(probe.cubemaps - cubemaps).toBe(6); expect(blends()).toBe(6);
    // A small move does not blend again.
    place(100.3); environment.update(); expect(probe.cubemaps - cubemaps).toBe(6);
    // More scenery loaded: the venue's probe alone is captured again, with the scenery around it.
    environment.renewVenue(); faces.length = 0; shownFor.length = 0;
    while (environment.stepCapture() !== 'captured');
    expect(faces).toEqual(Array<string>(12).fill('0,0,0')); expect(shownFor.filter(Boolean)).toHaveLength(2);
    expect(environment.stepCapture()).toBe('idle');
  } finally { environment.dispose(); }
});

it('captures a local probe once the camera comes within its range, after the frames', () => {
  const render = vi.fn<(scene: Scene, camera: Camera) => void>(), scene = new Scene(), renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer(), render} as unknown as WebGLRenderer;
  const faces: string[] = [];
  render.mockImplementation((root, camera) => { if (root === scene && camera.parent instanceof CubeCamera) faces.push(camera.parent.position.toArray().join()); });
  const positions = [40, 0, -10, 60, 0, -10, 60, 10, -10, 40, 10, -10, 40, 0, 10, 60, 0, 10, 60, 10, 10, 40, 10, 10];
  const triangles = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
  const at = {...venue(), irradianceProbes: [{name: 'IRRAD_0', position: [50, 2, 0] as [number, number, number], rangeM: 100, volumes: [{name: 'IRRAD_VOL_0', positions, triangles}]}]};
  const view = new PerspectiveCamera(48, 1.5, 0.5, 15000);
  const environment = environmentAt(scene, renderer, at);
  environment.setCamera(view);
  try {
    view.position.set(1000, 5, 0); view.updateMatrixWorld();
    environment.captureVenue(); environment.update();
    expect(faces).toHaveLength(12); expect(environment.stepCapture()).toBe('idle'); // Out of range: the venue's probe only.
    view.position.set(50, 5, 0); view.updateMatrixWorld(); environment.update();
    const shown = scene.environment;
    expect([environment.stepCapture(), environment.stepCapture(), environment.stepCapture()]).toEqual(['stepped', 'stepped', 'captured']);
    expect(faces.slice(12)).toEqual(Array<string>(12).fill('50,2,0')); expect(environment.stepCapture()).toBe('idle');
    expect(scene.environment).not.toBe(shown);
  } finally { environment.dispose(); }
});

it('captures the venue with the clouds the moment shows, as the game\'s probe sees them', () => {
  const render = vi.fn<(scene: Scene, camera: Camera) => void>(), scene = new Scene(), renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer(), render} as unknown as WebGLRenderer;
  const seen: boolean[] = [];
  render.mockImplementation((_scene, camera) => { if (camera.parent instanceof CubeCamera) seen.push(scene.getObjectByName('clouds')?.visible === true); });
  const at = venue(), clock = {session: 'race' as const, startMinute: null, sessionTimeSec: 0, cloudField: {cells: '0ffff', upperDrift: 0, lowerDrift: 0, startUpperDrift: 0, startLowerDrift: 0}};
  const environment = addSceneEnvironment(scene, renderer, at, new Vector3(), 'chase', null, sceneSun(at, 0, clock));
  try {
    environment.captureVenue();
    expect(seen).toHaveLength(12); expect(seen.every(Boolean)).toBe(true);
  } finally { environment.dispose(); }
});

it("samples the package's cascade set from its first draw, for any camera, and holds the surfaces lit on the next set's atlas", () => {
  const scene = new Scene(), render = vi.fn<(scene: Scene, camera: OrthographicCamera) => void>();
  const renderer = {...fakeRenderer(), render} as unknown as WebGLRenderer;
  const environment = environmentAt(scene, renderer, venue());
  // From the start the surfaces sample an allocated depth texture, unread: WebGL drops draws whose shadow sampler has none.
  const chaseAtlas = cascadeAtlasUniform.value;
  expect(chaseAtlas?.isDepthTexture).toBe(true); expect(sceneValue('surface_cascadeCount')).toBe(0);
  try {
    expect(environment.update()).toBe(false); expect(render).not.toHaveBeenCalled(); // No camera yet.
    environment.setCamera(new PerspectiveCamera(48, 1.5, 0.5, 15000));
    // The first frame draws the test chase set's three cascades from the scene (its two held tiles then copied from their static depth),
    // then the surfaces sample them.
    const sceneRenders = () => render.mock.calls.filter(([root]) => root === scene).length;
    environment.update(); expect(sceneRenders()).toBe(3); expect(sceneValue('surface_cascadeCount')).toBe(3);
    // The cockpit set (two cascades) replaces it: lit on its own atlas until its first draw.
    environment.setShadowCascades('cockpit', null); expect(sceneValue('surface_cascadeCount')).toBe(0);
    expect(cascadeAtlasUniform.value).not.toBe(chaseAtlas);
    environment.update(); expect(sceneValue('surface_cascadeCount')).toBe(2);
    // The overhead camera is orthographic: the cascades follow it as well.
    render.mockClear(); environment.setShadowCascades('chase', null); environment.setCamera(new OrthographicCamera(-80, 80, 80, -80, 0.5, 15000));
    environment.update(); expect(sceneRenders()).toBe(3); expect(sceneValue('surface_cascadeCount')).toBe(3);
  } finally { environment.dispose(); }
  expect(sceneValue('surface_cascadeCount')).toBe(0); expect(cascadeAtlasUniform.value).toBeNull();
});

it("lights the scene by another moment's sun: sky, haze, light, foliage and shadow, and captures the venue again once captured", () => {
  const scene = new Scene(), render = vi.fn<(scene: Scene, camera: Camera) => void>();
  const renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer(), render} as unknown as WebGLRenderer;
  const daylight = {date: '2023-06-10', sessions: [{id: 'race' as const, localTime: '15:00', sunElevationDeg: 50, sunBearingDeg: 200}], airPollution: 0.6, hazeBaseScale: 1, ...TEST_HAZE_WEIGHTS, latitudeDeg: 47.95, longitudeDeg: 0.22, utcOffsetHours: 2};
  const at = (sessionTimeSec: number, cloudCover: number) => sceneSun(venue(daylight), 0, {session: 'race', startMinute: null, sessionTimeSec, cloudCover});
  const environment = addSceneEnvironment(scene, renderer, venue(daylight), new Vector3(), 'chase', null, at(0, 0));
  const sunLight = scene.getObjectByName('sun') as DirectionalLight, fog = scene.fog as FogExp2;
  try {
    // Before the venue is captured, a new sun makes a new first environment from the new sky.
    const firstSky = skyMaterial(scene), renders = probe.render.mock.calls.length, evening = at(5 * 3600, 0.4);
    environment.setSun(evening);
    expect(probe.render.mock.calls.length).toBe(renders + 1);
    expect((probe.render.mock.calls.at(-1)![0].getObjectByName('sky') as Mesh).material).toBe(skyMaterial(scene));
    // One sky material: only its uniforms change, so its program is never linked again.
    expect(skyMaterial(scene)).toBe(firstSky);
    const toSun = evening.lighting.sunDirection.clone().normalize();
    expect((skyMaterial(scene).uniforms.sunDirection.value as Vector3).distanceTo(toSun)).toBeLessThan(1e-9);
    expect(sunLight.position.distanceTo(toSun)).toBeLessThan(1e-9); expect(blockVector('surface_crownSun').distanceTo(toSun)).toBeLessThan(1e-6);
    expect(sunLight.color.toArray()).toEqual(sunColour(testSun(), evening.sunElevationDeg, 0.4).toArray());
    expect(fog.density).toBeCloseTo(hazeDensity(testSky(), daylight, evening.weather, evening.sunElevationDeg), 12);
    // Once captured, a new sun captures the venue again (twice), and the next frame draws every cascade from the new direction.
    environment.setCamera(new PerspectiveCamera(48, 1.5, 0.5, 15000));
    environment.captureVenue(); environment.update();
    const cubemaps = probe.cubemaps, firstEnvironments = probe.render.mock.calls.length;
    // A settled frame draws nothing from the scene (the held tiles only take their static depth again).
    render.mockClear(); environment.update(); const settled = render.mock.calls.filter(([root]) => root === scene).length;
    environment.setSun(at(6 * 3600, 0.4));
    render.mockClear(); environment.update();
    expect(settled).toBe(0); expect(render.mock.calls.filter(([root, camera]) => root === scene && camera instanceof OrthographicCamera)).toHaveLength(3);
    // The capture steps after the frames, the last capture's light shown until its convolution's step.
    const shown = scene.environment, faces = () => render.mock.calls.filter(([, camera]) => camera.parent instanceof CubeCamera).length;
    render.mockClear();
    expect(environment.stepCapture(0, true)).toBe('stepped'); expect(faces()).toBe(0); // A busy frame waits.
    const steps: string[] = [];
    for (let step = 0; step < 13; step++) steps.push(environment.stepCapture(0)); // Past its time: one face a step.
    expect(steps).toEqual([...Array<string>(12).fill('stepped'), 'captured']); expect(faces()).toBe(12);
    expect(probe.cubemaps - cubemaps).toBe(2); expect(probe.render.mock.calls.length).toBe(firstEnvironments);
    expect(scene.environment).not.toBe(shown); expect(environment.stepCapture(0)).toBe('idle');
    // A sun step while a capture is drawn takes another once it shows; with time left, a step draws a pass's six faces.
    environment.setSun(at(6.5 * 3600, 0.4)); environment.stepCapture(0); environment.setSun(at(7 * 3600, 0.4));
    render.mockClear();
    const more = [environment.stepCapture(), environment.stepCapture(), environment.stepCapture()];
    expect(more).toEqual(['stepped', 'stepped', 'captured']); expect(faces()).toBe(11);
    expect(environment.stepCapture()).toBe('stepped'); expect(environment.stepCapture()).toBe('stepped'); expect(environment.stepCapture()).toBe('captured');
    expect(environment.stepCapture()).toBe('idle');
  } finally { environment.dispose(); }
});

it("follows the sun's visibility from elsewhere: sky, haze and light, without capturing the venue again or drawing the shadows again", () => {
  const scene = new Scene(), render = vi.fn<(scene: Scene, camera: Camera) => void>();
  const renderer = {toneMapping: 0, toneMappingExposure: 0, ...fakeRenderer(), render} as unknown as WebGLRenderer;
  const daylight = {date: '2023-06-10', sessions: [{id: 'race' as const, localTime: '15:00', sunElevationDeg: 50, sunBearingDeg: 200}], airPollution: 0.6, hazeBaseScale: 1, ...TEST_HAZE_WEIGHTS, latitudeDeg: 47.95, longitudeDeg: 0.22, utcOffsetHours: 2};
  const sun = sceneSun(venue(daylight), 0, {session: 'race', startMinute: null, sessionTimeSec: 0, cloudCover: 0.4});
  const environment = addSceneEnvironment(scene, renderer, venue(daylight), new Vector3(), 'chase', null, sun);
  const sunLight = scene.getObjectByName('sun') as DirectionalLight, fog = scene.fog as FogExp2;
  try {
    environment.setCamera(new PerspectiveCamera(48, 1.5, 0.5, 15000));
    environment.captureVenue(); environment.update();
    const cubemaps = probe.cubemaps, firstEnvironments = probe.render.mock.calls.length, sky = skyMaterial(scene), seen = sunSeenFrom(sun, 0.5);
    environment.setSunVisibility(seen);
    expect(sunLight.color.toArray()).toEqual(sunColour(testSun(), sun.sunElevationDeg, 0.4).multiplyScalar(0.5).toArray());
    expect(seen.weather.sunVisibility).toBe(0.5); expect(skyMaterial(scene)).toBe(sky);
    expect(fog.density).toBeCloseTo(hazeDensity(testSky(), daylight, seen.weather, sun.sunElevationDeg), 12);
    expect(probe.cubemaps).toBe(cubemaps); expect(probe.render.mock.calls.length).toBe(firstEnvironments);
    render.mockClear(); environment.update();
    expect(render.mock.calls.filter(([root]) => root === scene)).toHaveLength(0);
  } finally { environment.dispose(); }
});
