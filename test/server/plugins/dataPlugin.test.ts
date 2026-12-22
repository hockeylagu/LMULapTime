import fs from 'node:fs';
import path from 'node:path';
import {afterEach,describe,it,expect} from 'vitest';
import express from 'express';
import request from 'supertest';
import {DataPlugin,formatPluginStatusLog} from '../../../server/plugins/dataPlugin.js';
import {parseVehicleCatalog as parseCatalog} from '../../../shared/packageContract/index.js';
import {createDataPluginRouter} from '../../../server/routes/dataPluginRoutes.js';
import {syntheticPackage} from '../../helpers/scenes/syntheticPackage.js';
import {TrackGeometryStore} from '../../../server/tracks/trackGeometryStore.js';
import {applyCanonicalProjection,enrichTrajectoryWithTrackGeometry} from '../../../server/tracks/serverTrackSync.js';
import type {ReplayTrajectoryData} from '../../../shared/types/replay.js';

const directories:string[]=[];
afterEach(()=>{for(const dir of directories.splice(0))fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
/** The record fields alone: the contract's parser without the bodies list. */
const parseVehicleCatalog=(value:unknown)=>parseCatalog(value,{bodies:'optional'}).vehicles;
const catalog={vehicles:[{id:'synthetic',model:'Test Car',carClass:'Hyper',vehicleIds:['TEST_CAR'],dimensions:{lengthM:5,widthM:2},outlineXZ:[[-1,-2.5],[1,-2.5],[1,2.5],[-1,2.5]],replayOriginOffsetXZ:[0,0]}]};
const parse=(value:unknown)=>parseVehicleCatalog({...catalog,vehicles:[{...catalog.vehicles[0],handling:value}]});

/** A model variant of the synthetic car with its own deployment list. */
const variantOf=(ids:string[],list?:number[])=>({id:ids[0].toLowerCase(),vehicleIds:ids,extra:{deploymentKw:list}});

it('accepts bounded physics defaults while rejecting incomplete or inconsistent steering data',()=>{
  const handling={wheelbaseM:3.1,steeringRatio:12,defaultSteeringWheelRangeDeg:480,defaultSteeringLockDeg:20};
  expect(parse(handling)[0].handling).toEqual(handling);
  expect(parse({wheelbaseM:3.1})[0].handling).toEqual({wheelbaseM:3.1});
  for(const value of [{},null,{wheelbaseM:NaN},{wheelbaseM:6},{wheelbaseM:'3'},
    {steeringRatio:12},{...handling,defaultSteeringLockDeg:10},{...handling,source:'private'},
    {...handling,defaultSteeringWheelRangeDeg:Infinity}])expect(()=>parse(value)).toThrow();
});
it('accepts an ascending kW deployment list and rejects malformed ones',()=>{
  const parseDeployment=(value:unknown)=>parseVehicleCatalog({...catalog,vehicles:[{...catalog.vehicles[0],deploymentKw:value}]});
  expect(parseDeployment([0,40,60,120])[0].deploymentKw).toEqual([0,40,60,120]);
  expect(parseVehicleCatalog(catalog)[0].deploymentKw).toBeUndefined();
  for(const value of [[],[60],[0,20,20],[0,40,20],[0,NaN],[-5,0],[0,600],['20',40],{}])expect(()=>parseDeployment(value)).toThrow();
});
function fixture() {
  const built=syntheticPackage();directories.push(built.dir);
  return built;
}
describe('local data plugin snapshot',()=>{
  it('has explicit absent and invalid states without paths',()=>{expect(new DataPlugin().status.state).toBe('absent');expect(new DataPlugin('/missing').status).toEqual({state:'invalid',revision:'none',tracks:false,vehicles:false});});
  it('formats human-readable startup log indicating if plugins are loaded or not', () => {
    expect(formatPluginStatusLog({ state: 'absent', revision: 'none', tracks: false, vehicles: false }))
      .toBe('[Data Plugin] Plugins loaded: no (LMU_PLUGIN_ROOT not configured)');
    expect(formatPluginStatusLog({ state: 'invalid', revision: 'none', tracks: false, vehicles: false }))
      .toBe('[Data Plugin] Plugins loaded: no (package at LMU_PLUGIN_ROOT is invalid)');
    expect(formatPluginStatusLog({ state: 'ready', revision: '0123456789abcdef', tracks: true, vehicles: true }))
      .toBe('[Data Plugin] Plugins loaded: yes (tracks: yes, vehicles: yes, revision: 01234567)');
    expect(formatPluginStatusLog({ state: 'ready', revision: '0123456789abcdef', tracks: false, vehicles: true }))
      .toBe('[Data Plugin] Plugins loaded: yes (tracks: no, vehicles: yes, revision: 01234567)');
    expect(formatPluginStatusLog({
      state: 'ready',
      revision: '0123456789abcdef',
      tracks: true,
      vehicles: true,
      logos: true,
      scenery: true,
      bodies: true,
      counts: {
        tracks: 32,
        vehicles: 80,
        logos: 25,
        scenery: 32,
        bodies: 12,
      },
    })).toBe('[Data Plugin] Plugins loaded: yes (tracks: 32, vehicles: 80, logos: 25, scenery: 32, bodies: 12, revision: 01234567)');
    const { dir } = fixture();
    const plugin = new DataPlugin(dir);
    expect(plugin.status.packageId).toBe('synthetic');
    expect(plugin.status.packageVersion).toBe('1');
    expect(plugin.status.counts).toEqual({ tracks: 1, vehicles: 1, logos: 1, scenery: 1, bodies: 1 });
    expect(plugin.trackKeys()).toEqual(['monza_gp']);
    expect(formatPluginStatusLog(plugin.status)).toBe(
      `[Data Plugin] Plugins loaded: yes (tracks: 1, vehicles: 1, logos: 1, scenery: 1, bodies: 1, revision: ${plugin.status.revision.slice(0, 8)})`
    );
  });
  it('uses exact aliases, unambiguous model fallback and defensive snapshots',()=>{const {dir,write}=fixture();const p=new DataPlugin(dir);expect(p.vehicle({vehicleId:'test_car.veh'})?.model).toBe('Test Car');expect(p.vehicle({carType:'Test Car'})?.id).toBe('synthetic');expect(p.vehicle({carType:'Unknown'})).toBeNull();p.vehicles()[0].model='Changed';expect(p.vehicles()[0].model).toBe('Test Car');write('vehicles/index.json',{});expect(p.vehicle({vehicleId:'TEST_CAR'})?.id).toBe('synthetic');expect(new DataPlugin(dir).status.state).toBe('invalid');});
  it('shares a deployment list across model variants only when they agree',()=>{
    const built=fixture();
    const load=(variant:{id:string;vehicleIds:string[];extra:{deploymentKw?:number[]}})=>{built.setVehicles([{id:'synthetic',vehicleIds:['TEST_CAR'],extra:{deploymentKw:[0,20,40]}},variant]);built.commit();return new DataPlugin(built.dir);};
    expect(load(variantOf(['TEST_VARIANT'],[0,20,40])).deploymentKw({carType:'Test Car',carClass:'Hyper'})).toEqual([0,20,40]);
    expect(load(variantOf(['TEST_VARIANT'],[0,20,40])).deploymentKw({carType:'Test Car',carClass:'GT3'})).toBeNull();
    expect(load(variantOf(['TEST_VARIANT'],[0,10,20])).deploymentKw({carType:'Test Car',carClass:'Hyper'})).toBeNull();
    expect(load(variantOf(['TEST_VARIANT'])).deploymentKw({carType:'Test Car',carClass:'Hyper'})).toBeNull();
  });
  it('does not choose arbitrary model variants',()=>{const built=fixture();built.setVehicles([{id:'synthetic',vehicleIds:['TEST_CAR']},{id:'variant',vehicleIds:['TEST_VARIANT']}]);built.commit();const p=new DataPlugin(built.dir);expect(p.vehicle({carType:'Test Car'})).toBeNull();expect(p.vehicle({vehicleId:'TEST_VARIANT'})?.id).toBe('variant');});
  it('rejects junction escapes',()=>{const a=fixture(),b=fixture();fs.rmSync(path.join(a.dir,'vehicles'),{recursive:true});fs.symlinkSync(path.join(b.dir,'vehicles'),path.join(a.dir,'vehicles'),'junction');expect(new DataPlugin(a.dir).status.state).toBe('invalid');});
  it.each([4,5,8,'9',undefined])('accepts manifest schema 9 only, not %s',schemaVersion=>{const {dir,write,manifest}=fixture();write('manifest.json',{...manifest,schemaVersion});expect(new DataPlugin(dir).status.state).toBe('invalid');});
  it.each(['cars','brakeBoardArtwork'])('rejects the removed manifest key %s',key=>{const {dir,write,manifest}=fixture();write('manifest.json',{...manifest,[key]:{catalog:'x.json'}});expect(new DataPlugin(dir).status.state).toBe('invalid');});
  it('rejects the schema 3 vehicle catalog fields and a record without bodies',()=>{
    const {dir,write}=fixture();
    write('vehicles/index.json',{schemaVersion:1,coordinates:'local-xz-metres-forward-minus-z',vehicles:[]});expect(new DataPlugin(dir).status.state).toBe('invalid');
    write('vehicles/index.json',catalog);expect(new DataPlugin(dir).status.state).toBe('invalid');
    write('vehicles/index.json',{vehicles:[{...catalog.vehicles[0],bodies:[]}],bodies:[]});expect(new DataPlugin(dir).status.state).toBe('invalid');
  });
  it('serves the track with its surfaces and brake markers, and keeps no display sidecar',()=>{
    const {dir,geometry}=fixture();const track=new DataPlugin(dir).track('monza_gp')!;
    expect(Object.keys(track)).toEqual(['geometry']);
    expect(track.geometry.surfaces).toEqual(geometry.surfaces);expect(track.geometry.brakeMarkers).toEqual(geometry.brakeMarkers);
    expect(fs.existsSync(path.join(dir,'tracks-display'))).toBe(false);
  });
  it('keeps geometryRevision when only surfaces or brake markers change',()=>{
    const {dir,write,geometry}=fixture();
    write('tracks/monza_gp.json',{...geometry,surfaces:{road:[[[[0,0],[1,0],[1,1],[0,0]]]],kerb:[],runoff:[]},brakeMarkers:[]});
    const changed=new DataPlugin(dir);expect(changed.status.state).toBe('ready');expect(changed.track('monza_gp')!.geometry.geometryRevision).toBe(geometry.geometryRevision);
  });
  it.each([{lengthM:1},{pointsCount:2048},{bounds:{}},{startFinish:[0,0]}])('rejects a catalog row carrying the schema 3 field %j',extra=>{
    const {dir,write}=fixture();
    write('tracks/index.json',[{layoutKey:'monza_gp',circuitId:'monza',layoutId:'gp',trackVenue:'V',trackCourse:'C',hasElevation:true,hasPitLane:false,...extra}]);
    expect(new DataPlugin(dir).status.state).toBe('invalid');
  });
  it('rejects a catalog row naming another circuit or layout',()=>{
    const {dir,write}=fixture();
    write('tracks/index.json',[{layoutKey:'monza_gp',circuitId:'spa',layoutId:'gp',trackVenue:'V',trackCourse:'C',hasElevation:true,hasPitLane:false}]);
    expect(new DataPlugin(dir).status.state).toBe('invalid');
  });
  it('rejects malformed dimensions, polygons, aliases and unknown payload fields',()=>{
    for(const record of [{...catalog.vehicles[0],dimensions:{lengthM:NaN,widthM:2}},{...catalog.vehicles[0],outlineXZ:[[-1,-2.5],[1,2.5],[1,-2.5],[-1,2.5]]},{...catalog.vehicles[0],source:'private'}])expect(()=>parseVehicleCatalog({...catalog,vehicles:[record]})).toThrow();
    expect(()=>parseVehicleCatalog({...catalog,vehicles:[...catalog.vehicles,{...catalog.vehicles[0],id:'second'}]})).toThrow();
  });
  it('reads a track file on first use and gives no geometry for a file naming another layout',()=>{
    const {dir,write,geometry}=fixture();write('tracks/monza_gp.json',{...geometry,layoutKey:'monza_curva_grande'});
    const plugin=new DataPlugin(dir);
    expect(plugin.status.state).toBe('ready');
    expect(plugin.trackKeys()).toEqual(['monza_gp']);
    expect(plugin.track('monza_gp')).toBeNull();
  });
  it('rejects a track catalog row that differs from the circuit definitions',()=>{
    const {dir,write}=fixture();
    write('tracks/index.json',[{layoutKey:'monza_gp',circuitId:'monza',layoutId:'curva_grande',trackVenue:'V',trackCourse:'C',hasElevation:true,hasPitLane:false}]);
    expect(new DataPlugin(dir).status.state).toBe('invalid');
  });
  it('feeds the same metric geometry into banking and kerb enrichment while missing profiles remain null',()=>{
    const {dir}=fixture();const p=new DataPlugin(dir),store=new TrackGeometryStore(key=>p.trackGeometry(key)),definition=store.get('monza_gp')!;
    const shared = p.trackGeometry('monza_gp')!;
    expect(definition.centerline).toBe(shared.centerline);
    expect(definition.surfaceProfile).toBe(shared.surfaceProfile);
    const publicCopy = p.track('monza_gp')!;
    publicCopy.geometry.centerline[0][0] = 42;
    expect(shared.centerline[0][0]).not.toBe(42);
    const trajectory:ReplayTrajectoryData={replayName:'Test.Vcr',pointsCount:2,points:definition.centerline.slice(2,4).map(([x,z],i)=>({x,y:0,z,timeSec:i})),bounds:definition.bounds};
    applyCanonicalProjection(trajectory,definition);expect(trajectory.stationSource).toBe('track');expect(trajectory.points[0].leftRoadDistanceM).not.toBeUndefined();
    const without=enrichTrajectoryWithTrackGeometry(trajectory,'Unknown','Unknown');expect(without.stationSource).toBe('odometer');expect(without.points[0].leftRoadDistanceM).toBeUndefined();
  });
  it('serves validated payloads without a local caller restriction and does not expose package files',async()=>{
    const {dir}=fixture();const app=express();app.use('/api/data-plugin',createDataPluginRouter(new DataPlugin(dir)));
    expect((await request(app).get('/api/data-plugin/tracks/monza_gp')).body).toHaveProperty('geometry.layoutKey', 'monza_gp');
    expect((await request(app).get('/api/data-plugin/tracks/monza_gp').set('Host','app.example')).status).toBe(200);
    expect((await request(app).get('/api/data-plugin/tracks/monza_gp').set('Origin','https://app.example')).status).toBe(200);
    expect((await request(app).get('/api/data-plugin/manifest.json')).status).toBe(404);
    expect(await request(app).get('/api/data-plugin/tracks/unknown')).toMatchObject({ status: 200, body: null });
  });
  it('loads and serves the vehicle logos', async () => {
    const { dir, logos } = fixture();
    const plugin = new DataPlugin(dir), svgContent = logos.logos.Ferrari;
    expect(plugin.status.logos).toBe(true);
    expect(plugin.logo('Ferrari')).toBe(svgContent);
    expect(plugin.logo('Porsche')).toBeNull();
    expect(plugin.logos()).toEqual({ Ferrari: svgContent });

    const app = express();
    app.use('/api/data-plugin', createDataPluginRouter(plugin));
    const res = await request(app).get('/api/data-plugin/vehicles/logos');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('logos.Ferrari', svgContent);
  });
  it('serves each listed car\'s outline by car id', async () => {
    const built = fixture();
    built.setVehicles([{ id: 'amr', vehicleIds: ['397_24_AMV', '397_25_AMV'] }]);
    built.commit();
    const app = express();
    app.use('/api/data-plugin', createDataPluginRouter(new DataPlugin(built.dir)));
    const res = await request(app).get('/api/data-plugin/vehicles/outlines');
    expect(res.status).toBe(200);
    const { outlines } = res.body as { outlines: Record<string, string> };
    expect(Object.keys(outlines)).toEqual(['gt3-aston-martin-vantage-amr-lmgt3']);
    expect(outlines['gt3-aston-martin-vantage-amr-lmgt3']).toMatch(/^<svg viewBox="-2600 -1400 5200 1420"/);
    // The synthetic car resolves to no listed car: no outline, and no package means none at all.
    const synthetic = express();
    synthetic.use('/api/data-plugin', createDataPluginRouter(new DataPlugin(fixture().dir)));
    expect((await request(synthetic).get('/api/data-plugin/vehicles/outlines')).body).toHaveProperty('outlines', {});
    const absent = express();
    absent.use('/api/data-plugin', createDataPluginRouter(new DataPlugin()));
    expect((await request(absent).get('/api/data-plugin/vehicles/outlines')).body).toEqual({ packageRevision: 'none', outlines: {} });
  });
  it.each([
    ['an entry that is not an svg', { logos: { Ferrari: 'not an svg' } }],
    ['a key that is not a brand name', { logos: { 'bad/key': '<svg viewBox="0 0 1 1"/>' } }],
    ['a payload without logos', {}],
    ['a payload that is not an object', 'garbage'],
    ['an unknown field', { logos: {}, extra: 1 }],
  ])('rejects a logos file with %s: the pipeline writes only valid logos', (_name, payload) => {
    const { dir, write } = fixture();
    write('vehicles/logos.json', payload as object);
    expect(new DataPlugin(dir).status.state).toBe('invalid');
  });
  it('rejects a malformed or missing logos file', () => {
    const { dir } = fixture();
    fs.writeFileSync(path.join(dir, 'vehicles/logos.json'), '{not json');
    expect(new DataPlugin(dir).status.state).toBe('invalid');
    fs.rmSync(path.join(dir, 'vehicles/logos.json'));
    expect(new DataPlugin(dir).status.state).toBe('invalid');
  });
});
