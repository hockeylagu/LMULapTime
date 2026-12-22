import { createElement, use, type ComponentType } from 'react';

/**
 * Route pages load on demand so the first screen parses only its own page: the current route's page downloads
 * alongside the session data (`preloadRoutePage`). Production prefetches the rest while idle; dev loads only visited pages.
 * Import pages from their own module, never from the components barrel, or the split is lost.
 *
 * Not `React.lazy`: lazy suspends on first render even when the module is already loaded, and React 19 then holds the
 * page behind its Suspense fallback for the reveal throttle (~300 ms). A loaded page here renders straight away.
 */
interface RoutePage<P extends object> {
  Page: ComponentType<P>;
  load: () => Promise<void>;
}

function routePage<M, P extends object>(importPage: () => Promise<M>, pick: (module: M) => ComponentType<P>): RoutePage<P> {
  let Loaded: ComponentType<P> | undefined;
  let pending: Promise<void> | undefined;
  const load = (): Promise<void> => {
    pending ??= importPage().then(
      (module) => { Loaded = pick(module); },
      (error: unknown) => { pending = undefined; throw error; },
    );
    return pending;
  };
  function PendingPage(props: P) {
    use(load());
    return Loaded ? createElement(Loaded, props) : null;
  }
  function Page(props: P) {
    // A suspended component must still call use() when it resumes. Keep that boundary
    // separate so an already preloaded page can render immediately without suspending.
    return Loaded ? createElement(Loaded, props) : createElement(PendingPage, props);
  }
  return { Page, load };
}

const dashboard = routePage(() => import('./components/dashboard/Dashboard.js'), (m) => m.Dashboard);
const firstRun = routePage(() => import('./components/first-run/FirstRunPage.js'), (m) => m.FirstRunPage);
const tracks = routePage(() => import('./components/track-summaries/TrackSummaries.js'), (m) => m.TrackSummaries);
const cars = routePage(() => import('./components/cars/CarsPage.js'), (m) => m.CarsPage);
const car = routePage(() => import('./components/car-detail/CarDetailPage.js'), (m) => m.CarDetailPage);
const carSetups = routePage(() => import('./components/setups/CarSetupsPage.js'), (m) => m.CarSetupsPage);
const setupBuilder = routePage(() => import('./components/setups/builder/SetupBuilderPage.js'), (m) => m.SetupBuilderPage);
const session = routePage(() => import('./components/session-detail/SessionDetail.js'), (m) => m.SessionDetail);
const track = routePage(() => import('./components/track-detail/TrackDetail.js'), (m) => m.TrackDetail);
const leaderboard = routePage(() => import('./components/leaderboard/LeaderboardPage.js'), (m) => m.LeaderboardPage);
const settings = routePage(() => import('./components/settings/Settings.js'), (m) => m.Settings);
const live = routePage(() => import('./components/live/LivePage.js'), (m) => m.LivePage);
const telemetry = routePage(() => import('./components/replay/ReplayInspectorPage.js'), (m) => m.ReplayInspectorPage);

/**
 * Pages by the first segment of their route path; a page under a parameter by its first and third (`/car/:carId/setups`),
 * and fourth (`/car/:carId/setups/edit`, `/car/:carId/setups/new`).
 */
const pagesByRoute = { dashboard, tracks, cars, car, 'car/setups': carSetups, 'car/setups/edit': setupBuilder, 'car/setups/new': setupBuilder, session, track, leaderboard, settings, telemetry, live };

export const Dashboard = dashboard.Page;
/** Takes the dashboard's place until a session is stored, so it is no route of its own. */
export const FirstRunPage = firstRun.Page;
export const TrackSummaries = tracks.Page;
export const CarsPage = cars.Page;
export const CarDetailPage = car.Page;
export const CarSetupsPage = carSetups.Page;
export const SetupBuilderPage = setupBuilder.Page;
export const SessionDetail = session.Page;
export const TrackDetail = track.Page;
export const LeaderboardPage = leaderboard.Page;
export const Settings = settings.Page;
export const ReplayInspectorPage = telemetry.Page;
export const LivePage = live.Page;

const isRoute = (key: string): key is keyof typeof pagesByRoute => key in pagesByRoute;

/** Starts fetching the page for `pathname` (first, third and fourth segments, else first and third, else the first, dashboard by default). */
export function preloadRoutePage(pathname: string): void {
  const [, first = '', , third, fourth] = pathname.split('/');
  const nested = `${first}/${third ?? ''}`;
  const deeper = `${nested}/${fourth ?? ''}`;
  const page = isRoute(deeper) ? pagesByRoute[deeper] : isRoute(nested) ? pagesByRoute[nested] : isRoute(first) ? pagesByRoute[first] : dashboard;
  page.load().catch(() => undefined);
}

/** Fetches every page chunk; a failed fetch is retried when the page renders. */
export function prefetchRoutePages(): Promise<void> {
  return Promise.all(Object.values(pagesByRoute).map((page) => page.load().catch(() => undefined))).then(() => undefined);
}
