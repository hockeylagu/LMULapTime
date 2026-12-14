import { Router } from 'express';
import { COMPARE_LAP_SORTS, SESSION_TYPE_BY_KIND, WEATHER_CONDITIONS, type SessionKind } from '../../shared/domain/compareLapScope.js';
import { findMatchingTrackBenchmarkEntries } from '../../shared/domain/paceCategory.js';
import { loadReferenceLaptimesFromCache } from '../benchmarks/referenceLaptimes.js';
import { ServerContext } from '../core/serverContext.js';
import { queryString } from './queryParams.js';
import { requireSessionSummaries } from './summaryReadiness.js';
import { attachPitServices } from '../sessions/sessionPitStops.js';
import { querySessionPage, queryProgression, type SessionQuery } from '../core/sessionSummaries/pageQueries.js';
import { queryCompactComparableLaps, queryTelemetryComparableLaps, type CompactCompareFilters } from '../core/sessionSummaries/comparisonQueries.js';
import { queryTrackDetailFilters, queryTrackDetailSummary, queryTrackLatestSessionContext, queryTrackPositionAverages, queryTrackSummaries } from '../core/sessionSummaries/trackQueries.js';
import { queryCarsOverview } from '../core/sessionSummaries/carQueries.js';
import { queryCarDetail, resolveCarId } from '../core/sessionSummaries/carDetailQueries.js';
import { dataPlugin } from '../plugins/dataPlugin.js';
import { rateSessionDetail } from '../core/sessionSummaries/readTimePace.js';
import { querySessionContext, querySessionPersonalBestById } from '../core/sessionSummaries/contextQueries.js';
import { queryCompactDashboard } from '../core/sessionSummaries/dashboardQueries.js';
import { isGuestSession } from '../core/sessionSummaries/guestSessions.js';
import { markGuestSession } from '../core/sessionSummaries/store.js';
import { getSessionLiveCaptures } from '../core/live/dbLiveCaptureStore.js';
import { readSessionStrategy } from '../sessions/sessionStrategy.js';
import { readSessionRacePlan } from '../core/live/dbRacePlanStore.js';
import { readSessionRadioCalls } from '../core/live/dbRadioLogStore.js';
import { queryCarSetupFile, queryCarSetups, querySavedSetupView, querySessionSetups, querySetupView, replaceSavedSetup, saveCarSetup } from '../core/setups/queries.js';
import { queryCarSetupDefinition } from '../core/setups/definitionQueries.js';
import { deleteSavedSetup } from '../core/setups/savedStore.js';
import { listSetupFiles } from '../setups/setupFolder.js';
import { readLayoutQuery, readSavedSetupBody, readSavedSetupCreate } from './savedSetupBody.js';

function pageNumber(value: unknown, fallback: number, max = 500): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(max, Math.floor(parsed)) : fallback;
}

const options = (query: Record<string, unknown>): SessionQuery => ({
  track: queryString(query.track), car: queryString(query.car), carClass: queryString(query.carClass),
  hideEmpty: query.hideEmpty === 'true', search: queryString(query.q), hasReplay: query.hasReplay === 'true',
  sessionType: queryString(query.type), sort: queryString(query.sort),
  page: pageNumber(query.page, 1, 1000000), pageSize: pageNumber(query.pageSize, 25, 100),
});

/** A saved setup id of the address; null when it is not one. */
const savedId = (value: string): number | null => (/^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null);

export function createSessionRouter(context: ServerContext): Router {
  const router = Router();
  const db = context.sessionDb.getDb();
  const revision = () => context.getScanStatus().dataRevision;
  router.use(['/dashboard', '/tracks', '/cars', '/laps'], requireSessionSummaries(context));
  router.get('/dashboard',(req,res)=>res.json(queryCompactDashboard(db,{...options(req.query),revision:revision(),referenceEntries:loadReferenceLaptimesFromCache()?.entries ?? {}})));
  router.get('/sessions/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session=context.sessionDb.getSessionById(req.params.id);
    if (!session) return res.status(404).json({error:'Session not found'});
    attachPitServices(db,session);
    return res.json({...rateSessionDetail(session),liveCaptures:getSessionLiveCaptures(db,session.id),
      guest:isGuestSession(db,session.id),historyContext:querySessionContext(db,session,loadReferenceLaptimesFromCache()?.entries ?? {}),revision:revision()});
  });
  router.put('/sessions/:id/guest', (req, res) => {
    const guest: unknown = (req.body as { guest?: unknown } | undefined)?.guest;
    if (typeof guest !== 'boolean') return res.status(400).json({ error: 'guest must be true or false' });
    if (!db.prepare('SELECT 1 FROM sessions WHERE id = ?').get(req.params.id)) return res.status(404).json({ error: 'Session not found' });
    markGuestSession(db, req.params.id, guest, Date.now());
    return res.json({ guest });
  });
  router.get('/sessions/:id/strategy', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const strategy = await readSessionStrategy(context.sessionDb, req.params.id);
    if (strategy === undefined) return res.status(404).json({ error: 'Session not found' });
    return res.json({ strategy, plan: strategy ? readSessionRacePlan(db, req.params.id) : null });
  });
  router.get('/sessions/:id/radio', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!db.prepare('SELECT 1 FROM sessions WHERE id = ?').get(req.params.id)) return res.status(404).json({ error: 'Session not found' });
    return res.json({ calls: readSessionRadioCalls(db, req.params.id) });
  });
  router.get('/sessions/:id/setups', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const setups = querySessionSetups(db, req.params.id, await listSetupFiles(context.settingsDir));
    if (!setups) return res.status(404).json({ error: 'Session not found' });
    return res.json(setups);
  });
  router.get('/setups/:id', (req, res) => {
    const view = /^\d+$/.test(req.params.id) ? querySetupView(db, Number(req.params.id)) : null;
    if (!view) return res.status(404).json({ error: 'Setup not found' });
    return res.json(view);
  });
  router.get('/sessions/:id/drivers/:driverOrdinal/personal-best', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = req.params.id;
    if (!db.prepare('SELECT 1 FROM sessions WHERE id = ?').get(sessionId)) return res.status(404).json({ error: 'Session not found' });
    const driverOrdinal = Number(req.params.driverOrdinal);
    if (!/^\d+$/.test(req.params.driverOrdinal) || !Number.isSafeInteger(driverOrdinal)) {
      return res.status(400).json({ error: 'Invalid driver ordinal' });
    }
    const personalBest = querySessionPersonalBestById(db, sessionId, driverOrdinal);
    if (!personalBest) return res.status(400).json({ error: 'Invalid driver ordinal' });
    return res.json(personalBest);
  });
  router.get('/tracks', (req,res) => res.json({tracks:queryTrackSummaries(db,queryString(req.query.carClass)),revision:revision()}));
  router.get('/cars', (req,res) => res.json(queryCarsOverview(db,{carClass:queryString(req.query.carClass),revision:revision(),referenceEntries:loadReferenceLaptimesFromCache()?.entries ?? {}})));
  router.get('/cars/:id', (req,res) => {
    const detail = queryCarDetail(db, req.params.id, { revision: revision(),
      referenceEntries: loadReferenceLaptimesFromCache()?.entries ?? {}, vehicles: dataPlugin.vehicles() });
    if (!detail) return res.status(404).json({ error: 'Car not found' });
    return res.json(detail);
  });
  router.get('/cars/:id/setups', async (req,res) => {
    const setups = queryCarSetups(db, req.params.id, await listSetupFiles(context.settingsDir));
    if (!setups) return res.status(404).json({ error: 'Car not found' });
    return res.json(setups);
  });
  // The file is looked up by folder and name among the car's listed files: the parameters never make a path.
  router.get('/cars/:id/setup-files/:folder/:name', async (req, res) => {
    const view = queryCarSetupFile(db, req.params.id, req.params.folder, req.params.name, await listSetupFiles(context.settingsDir));
    if (!view) return res.status(404).json({ error: 'Setup file not found' });
    return res.json(view);
  });
  // The car's garage settings from the data package, for the setup builder, with the levels the track picks on a layout
  // (`?layout=<layoutKey>`, the base lists without); the game picks the other upgrade levels, so none is asked. 404 for
  // a car the package has no definition for, 400 for an unknown layout.
  router.get('/cars/:id/setup-definition', (req, res) => {
    const layout = readLayoutQuery(req.query.layout);
    if ('error' in layout) return res.status(400).json({ error: layout.error });
    const definition = queryCarSetupDefinition(db, req.params.id, dataPlugin.setupDefinitions(), layout.value);
    if (!definition) return res.status(404).json({ error: 'No setup definition for this car' });
    return res.json(definition);
  });
  // The driver's setup library: a new setup from the car's defaults, a driven setup, a setup file or another saved setup, with values built in the setup builder; the source never changes.
  router.post('/cars/:id/saved-setups', async (req, res) => {
    const input = readSavedSetupCreate(req.body);
    if ('error' in input) return res.status(400).json({ error: input.error });
    const result = saveCarSetup(db, req.params.id, input.value, await listSetupFiles(context.settingsDir), Date.now(), dataPlugin.setupDefinitions());
    return 'saved' in result ? res.status(201).json(result.saved) : res.status(result.status).json({ error: result.error });
  });
  router.get('/cars/:id/saved-setups/:savedId', (req, res) => {
    const id = savedId(req.params.savedId);
    const view = id === null ? null : querySavedSetupView(db, req.params.id, id);
    if (!view) return res.status(404).json({ error: 'Saved setup not found' });
    return res.json(view);
  });
  // "Save" in the setup builder: a saved setup's identity and values overwritten together, checked against the car's setup definition.
  router.put('/cars/:id/saved-setups/:savedId', async (req, res) => {
    const id = savedId(req.params.savedId);
    if (id === null) return res.status(404).json({ error: 'Saved setup not found' });
    const body = readSavedSetupBody(req.body);
    if ('error' in body) return res.status(400).json({ error: body.error });
    const result = replaceSavedSetup(db, req.params.id, id, body.value, await listSetupFiles(context.settingsDir), dataPlugin.setupDefinitions(), Date.now());
    return 'saved' in result ? res.json(result.saved) : res.status(result.status).json({ error: result.error });
  });
  router.delete('/cars/:id/saved-setups/:savedId', (req, res) => {
    const id = savedId(req.params.savedId);
    const car = resolveCarId(db, req.params.id);
    if (!car) return res.status(404).json({ error: 'Car not found' });
    if (id === null || !deleteSavedSetup(db, car, id)) return res.status(404).json({ error: 'Saved setup not found' });
    return res.status(204).end();
  });
  router.get('/tracks/:trackName', (req,res) => {
    const trackName = req.params.trackName;
    const selected={...options(req.query),track:trackName,playerCar:queryString(req.query.car)};
    const page=querySessionPage(db,selected);
    const latestSession=queryTrackLatestSessionContext(db,trackName,selected.carClass,queryString(req.query.car));
    const course=latestSession.trackCourse ?? page.sessions[0]?.trackCourse ?? '';
    const references=loadReferenceLaptimesFromCache();
    const progression=queryProgression(db,selected);
    const filters=queryTrackDetailFilters(db,trackName,selected.carClass,queryString(req.query.car));
    res.json({...page, trackName,
      summary:queryTrackDetailSummary(db,trackName,selected.carClass,queryString(req.query.car)),
      filters,
      latestSession,
      positions:queryTrackPositionAverages(db,trackName,selected.carClass,queryString(req.query.car)),
      progression,
      benchmarks:references ? findMatchingTrackBenchmarkEntries(references.entries,trackName,course) : [],revision:revision()});
  });
  router.get('/laps',(req,res) => {
    const ordinal = (name: 'driverOrdinal' | 'lapOrdinal' | 'lapNumber' | 'excludeLapOrdinal', max: number): number | undefined => {
      const value = req.query[name];
      if (value === undefined) return undefined;
      if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) > max) {
        res.status(400).json({ error: `${name} must be a non-negative integer` });
        return undefined;
      }
      return Number(value);
    };
    const driverOrdinal = ordinal('driverOrdinal', 1000000);
    if (res.headersSent) return;
    const lapOrdinal = ordinal('lapOrdinal', 10000000);
    if (res.headersSent) return;
    const lapNumber = ordinal('lapNumber', 10000000);
    if (res.headersSent) return;
    const excludeLapOrdinal = ordinal('excludeLapOrdinal', 10000000);
    if (res.headersSent) return;
    const excludeSessionId = queryString(req.query.excludeSessionId);
    const choice = <T extends string>(name: string, allowed: readonly T[]): T | undefined => {
      const value = queryString(req.query[name]);
      if (value === undefined) return undefined;
      if (!(allowed as readonly string[]).includes(value)) {
        res.status(400).json({ error: `${name} must be one of: ${allowed.join(', ')}` });
        return undefined;
      }
      return value as T;
    };
    const sort = choice('sort', COMPARE_LAP_SORTS);
    if (res.headersSent) return;
    const sessionKind = choice('sessionType', Object.keys(SESSION_TYPE_BY_KIND) as SessionKind[]);
    if (res.headersSent) return;
    const condition = choice('condition', WEATHER_CONDITIONS);
    if (res.headersSent) return;
    const track=queryString(req.query.track);
    const filters: CompactCompareFilters = {
      sessionKind, condition, representativeOnly:req.query.representativeOnly === 'true',
      trackName:track,trackVenue:queryString(req.query.trackVenue),trackCourse:queryString(req.query.trackCourse),
      carClass:queryString(req.query.carClass),carType:queryString(req.query.carType),
      driverName:queryString(req.query.driver),sessionId:queryString(req.query.sessionId),
      driverOrdinal, lapOrdinal, lapNumber, driverNameExact:req.query.driverExact === 'true',
      excludeLap: excludeSessionId !== undefined && excludeLapOrdinal !== undefined ? { sessionId: excludeSessionId, lapOrdinal: excludeLapOrdinal } : undefined,
      playerOnly:req.query.playerOnly !== 'false',humansOnly:req.query.humansOnly === 'true',
      telemetryOnly:req.query.telemetryOnly === 'true',
    };
    const page = {page:pageNumber(req.query.page,1,1000000),pageSize:pageNumber(req.query.pageSize,50,100),sort};
    if (filters.telemetryOnly) {
      res.json({...queryTelemetryComparableLaps(db,filters,page),revision:revision()});
      return;
    }
    const references=loadReferenceLaptimesFromCache();
    const result=queryCompactComparableLaps(db,filters,page);
    res.json({...result,benchmarks:references && track ? findMatchingTrackBenchmarkEntries(references.entries,track,'') : [],revision:revision()});
  });
  return router;
}
