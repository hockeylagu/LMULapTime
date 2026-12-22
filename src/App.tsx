import { useState, useEffect, useMemo, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Navbar } from './components/navbar/Navbar.js';
import { LiveGameBanner } from './components/navbar/LiveGameBanner.js';
import { ReferenceLaptimeUpdateToast } from './components/common/ReferenceLaptimeUpdateToast.js';
import { LoadingState } from './components/common/LoadingState.js';
import { ReplayViewportLoading } from './components/replay/ReplayViewportLoading.js';
import {
  Dashboard,
  FirstRunPage,
  TrackSummaries,
  CarsPage,
  CarDetailPage,
  CarSetupsPage,
  SetupBuilderPage,
  SessionDetail,
  TrackDetail,
  Settings,
  LeaderboardPage,
  ReplayInspectorPage,
  LivePage,
  prefetchRoutePages,
  preloadRoutePage,
} from './routePages.js';
import { updateSearchParams } from './utils/urlParams';

import { useAppData } from './api/useAppData.js';
import { SessionDataContext } from './api/sessionDataContext.js';
import type { TrackSummary } from '../shared/types/index.js';

interface SessionRouteProps {
  onBack: () => void;
  onSelectSession: (id: string) => void;

}

function SessionRoute({ onBack, onSelectSession }: SessionRouteProps) {
  const { sessionId } = useParams();
  if (!sessionId) return <Navigate to="/dashboard" replace />;
  return (
    <SessionDetail
      sessionId={sessionId}
      onBack={onBack}
      onSelectSession={onSelectSession}

    />
  );
}

interface TrackRouteProps {
  onSelectSession: (id: string) => void;
  selectedCarClass: string;
  setSelectedCarClass: (carClass: string) => void;

}

interface LeaderboardRouteProps {

  onSelectSession: (id: string) => void;
}

function LeaderboardRoute({ onSelectSession }: LeaderboardRouteProps) {
  const [searchParams] = useSearchParams();
  return (
    <LeaderboardPage

      onSelectSession={onSelectSession}
      initialTrack={searchParams.get('track') || undefined}
      initialCarClass={searchParams.get('carClass') || undefined}
      initialSessionId={searchParams.get('sessionId') || undefined}
      initialLapNumber={searchParams.get('lapNumber') ? parseInt(searchParams.get('lapNumber')!, 10) : undefined}
      initialCompareSessionId={searchParams.get('compareSessionId') || undefined}
      initialCompareDriver={searchParams.get('compareDriver') || undefined}
      initialCompareLapNumber={searchParams.get('compareLapNumber') ? parseInt(searchParams.get('compareLapNumber')!, 10) : undefined}
    />
  );
}

function TrackRoute({ onSelectSession, selectedCarClass, setSelectedCarClass }: TrackRouteProps) {
  const { trackName } = useParams();
  const navigate = useNavigate();
  if (!trackName) return <Navigate to="/tracks" replace />;
  return (
    <TrackDetail
      trackName={trackName}
      onBack={() => void navigate(selectedCarClass !== 'All' ? `/tracks?carClass=${encodeURIComponent(selectedCarClass)}` : '/tracks', { replace: true })}
      onSelectSession={onSelectSession}
      selectedCarClass={selectedCarClass}
      setSelectedCarClass={setSelectedCarClass}

    />
  );
}

function CarRoute({ onSelectSession }: { onSelectSession: (id: string) => void }) {
  const { carId } = useParams();
  if (!carId) return <Navigate to="/cars" replace />;
  return <CarDetailPage carId={carId} onSelectSession={onSelectSession} />;
}

function CarSetupsRoute() {
  const { carId } = useParams();
  if (!carId) return <Navigate to="/cars" replace />;
  return <CarSetupsPage carId={carId} />;
}

function SetupBuilderRoute({ newSetup }: { newSetup: boolean }) {
  const { carId } = useParams();
  if (!carId) return <Navigate to="/cars" replace />;
  return <SetupBuilderPage carId={carId} newSetup={newSetup} />;
}

function AnalysisApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isTelemetryRoute = location.pathname === '/telemetry';
  const telemetryLoadingTitle = searchParams.get('view') === '3d' ? 'Loading 3D replay' : 'Loading telemetry replay';
  // Global Filter States
  const [selectedCarClass, setSelectedCarClassState] = useState<string>('All');

  const { status, loading, serverStarting, isRefreshing, replayScanStatus, gameRunning,
    referenceUpdateCount, setReferenceUpdateCount, revision, error, fetchData,
    refreshReplayScanStatus } = useAppData({ onGameStarted: () => void navigate('/live') });

  // Keep view filters synchronized with the router URL.
  const [syncedParams, setSyncedParams] = useState<URLSearchParams | null>(null);
  if (searchParams !== syncedParams) {
    setSyncedParams(searchParams);
    setSelectedCarClassState(searchParams.get('carClass') || 'All');
  }

  const setSelectedCarClass = (carClass: string) => {
    setSelectedCarClassState(carClass);
    updateSearchParams(searchParams, setSearchParams, { carClass });
  };

  useEffect(() => { preloadRoutePage(location.pathname); }, [location.pathname]);

  // Prefetch built chunks in production; dev keeps transforms focused on the current page.
  useEffect(() => {
    if (loading || import.meta.env.DEV) return;
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 200));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const handle = idle(() => { void prefetchRoutePages(); });
    return () => cancel(handle);
  }, [loading]);

  const handleSelectSession = (id: string) => {
    void navigate(`/session/${encodeURIComponent(id)}`);
  };

  const handleBackToSessions = () => {
    void navigate('/dashboard', { replace: true });
  };

  const handleSelectTrack = (track: TrackSummary) => {
    const params = new URLSearchParams({ track: track.trackVenue });
    if (selectedCarClass !== 'All') params.set('carClass', selectedCarClass);
    void navigate(`/track/${encodeURIComponent(track.trackVenue)}?${params}`);
  };

  const packageState = status?.dataPlugin?.state;
  const sessionData = useMemo(() => ({ revision, scan: replayScanStatus, packageState }), [revision, replayScanStatus, packageState]);

  return (
    <SessionDataContext.Provider value={sessionData}>
    <div className="min-h-screen min-w-[1480px] bg-lmu-bg text-lmu-text flex flex-col font-sans">

      {!isTelemetryRoute && gameRunning && <LiveGameBanner />}
      {!isTelemetryRoute && (
        <Navbar
          status={status}
          replayScanStatus={replayScanStatus}
          onRefresh={() => { void fetchData(true); }}
          isRefreshing={isRefreshing}
        />
      )}

      {/* Main Content Area: a fixed 1500px column; the 1480px floor above (a 1500px window less its scrollbar) scrolls sideways rather than reflowing */}
      <main className={isTelemetryRoute ? 'flex-1 min-h-0 w-full' : 'flex-1 max-w-[1500px] w-full mx-auto px-8 py-6'}>

        {/* Above the serverStarting switch so a lazy route still downloading shows its fallback cleanly. */}
        <Suspense fallback={isTelemetryRoute
          ? <ReplayViewportLoading title={telemetryLoadingTitle} subtitle="Opening telemetry…" dataTestId="route-loading-state" backdrop />
          : <LoadingState size="compact" showQuote={false} title="Loading page" dataTestId="route-loading-state" />}>
        {serverStarting ? (
          isTelemetryRoute
            ? <ReplayViewportLoading title={telemetryLoadingTitle} subtitle="Preparing the replay database…" dataTestId="app-loading-state" backdrop />
            : <LoadingState title="Loading LMU Replay & Timing Database"
                subtitle="Scanning UserData\LOG\Results and UserData\Replays..." dataTestId="app-loading-state" />
        ) : (
          <Routes>
            <Route path="/dashboard" element={status?.sessionsCount === 0 ? (
              <FirstRunPage status={status} scan={replayScanStatus} onRefresh={(scanFolders) => { void fetchData(scanFolders); }} />
            ) : (
              <Dashboard

                onSelectSession={handleSelectSession}
                selectedCarClass={selectedCarClass}
                setSelectedCarClass={setSelectedCarClass}
              />
            )} />
            <Route path="/tracks" element={
              <TrackSummaries

                onSelectTrack={handleSelectTrack}
                selectedCarClass={selectedCarClass}
                setSelectedCarClass={setSelectedCarClass}
              />
            } />
            <Route path="/cars" element={
              <CarsPage
                onSelectSession={handleSelectSession}
                selectedCarClass={selectedCarClass}
                setSelectedCarClass={setSelectedCarClass}
              />
            } />
            <Route path="/car/:carId" element={<CarRoute onSelectSession={handleSelectSession} />} />
            <Route path="/car/:carId/setups" element={<CarSetupsRoute />} />
            <Route path="/car/:carId/setups/edit" element={<SetupBuilderRoute newSetup={false} />} />
            <Route path="/car/:carId/setups/new" element={<SetupBuilderRoute newSetup />} />
            <Route path="/leaderboard" element={
              <LeaderboardRoute

                onSelectSession={handleSelectSession}
              />
            } />
            <Route path="/settings" element={
              <Settings
                status={status}
                onUpdatePaths={(resultsDir) => { void fetchData(resultsDir === undefined); }}
                replayScanStatus={replayScanStatus}
                onReplayScanTriggered={refreshReplayScanStatus}
              />
            } />
            <Route path="/session/:sessionId" element={<SessionRoute onBack={handleBackToSessions} onSelectSession={handleSelectSession} />} />
            <Route path="/telemetry" element={<ReplayInspectorPage />} />
            <Route path="/track/:trackName" element={<TrackRoute onSelectSession={handleSelectSession} selectedCarClass={selectedCarClass} setSelectedCarClass={setSelectedCarClass} />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        )}
        </Suspense>
      </main>

      {error && <p role="alert" className="px-8 py-2 text-sm text-lmu-warn">{error}</p>}

      {!isTelemetryRoute && (
        <footer className="border-t border-lmu-border py-4 px-6 text-center text-xs text-lmu-muted">
          <p>LMU Lap Time & Sector Analyzer • Built for Le Mans Ultimate (Studio 397)</p>
        </footer>
      )}

      {referenceUpdateCount !== null && location.pathname !== '/settings' && (
        <ReferenceLaptimeUpdateToast
          updatedCount={referenceUpdateCount}
          onDismiss={() => setReferenceUpdateCount(null)}
        />
      )}
    </div>
    </SessionDataContext.Provider>
  );
}

/** The live dashboard is its own fullscreen page: no navbar, column or app data gate, and no analysis polling behind it. */
export default function App() {
  const { pathname } = useLocation();
  if (pathname === '/live') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-lmu-bg" />}>
        <LivePage />
      </Suspense>
    );
  }
  return <AnalysisApp />;
}
