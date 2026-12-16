import React from 'react';
import { Link } from 'react-router';
import { useSessionDetailData } from './useSessionDetailData.js';
import { SessionDetailHeader } from './overview/SessionDetailHeader.js';
import { DriverPerformancePanel } from './overview/DriverPerformancePanel.js';
import { SessionDebriefSection } from './debrief/SessionDebriefSection.js';
import { SessionTelemetryChart } from './chart/SessionTelemetryChart.js';
import { SessionLapTable } from './table/SessionLapTable.js';
import { SessionRaceStandings } from './standings/SessionRaceStandings.js';
import { DetailedSession, SessionProgressionPoint } from '../../../shared/types/index.js';
import { LoadingState } from '../common/LoadingState.js';
import { MessageCard } from '../common/layout/MessageCard.js';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { linkClickHandler } from '../../utils/linkClick.js';

export interface SessionDetailProps {
  sessionId: string;
  onBack: () => void;
  onSelectSession?: (sessionId: string) => void;
  progression?: SessionProgressionPoint[];
  sessions?: DetailedSession[];
}

export const SessionDetail: React.FC<SessionDetailProps> = ({
  sessionId,
  onBack,
  onSelectSession,
  progression,
  sessions,
}) => {
  const {
    session,
    loading,
    loadError,
    personalBestError,
    selectedDriver,
    selectedDriverOrdinal,
    setSelectedDriverOrdinal,
    chartMetric,
    setChartMetric,
    hiddenSeries,
    handleLegendClick,
    handleNavigateToSession,
    hasTireWearData,
    hasFuelData,
    hasVirtualEnergyData,
    isMultiClass,
    activeChartMetric,
    allTimeCategoryTrackPB,
    personalBest,
    isCurrentSessionAllTimePB,
    sessionWins,
    refEntry,
    fuelStrategy,
    relatedSessions,
  } = useSessionDetailData({
    sessionId,
    onSelectSession,
    initialProgression: progression,
    initialSessions: sessions,
  });

  if (loading) {
    return (
      <LoadingState
        title="Loading Session Telemetry"
        subtitle="Loading session telemetry and lap data..."
        dataTestId="session-detail-loading"
      />
    );
  }

  if (!session) {
    return (
      <MessageCard>
        <p className="text-lg font-bold text-lmu-text mb-3">{loadError ? 'Could Not Load Session' : 'Session Not Found'}</p>
        {loadError && <p role="alert" className="text-sm text-lmu-loss mb-4">{loadError}</p>}
        <Link
          to="/dashboard"
          onClick={linkClickHandler(() => onBack())}
          className={`inline-block px-4 py-2 bg-lmu-accent text-lmu-text rounded-xl font-medium text-xs uppercase tracking-wider ${FOCUS_RING}`}
        >
          Return to Dashboard
        </Link>
      </MessageCard>
    );
  }

  return (
    <div className="space-y-6">
      {loadError && <p role="alert" className="text-sm text-lmu-loss">Session refresh failed: {loadError}</p>}
      {personalBestError && <p role="alert" className="text-sm text-lmu-loss">Personal best unavailable: {personalBestError}</p>}
      <SessionDetailHeader
        session={session}
        selectedDriver={selectedDriver}
        selectedDriverOrdinal={selectedDriverOrdinal}
        setSelectedDriverOrdinal={setSelectedDriverOrdinal}
        onBack={onBack}
        relatedSessions={relatedSessions}
        handleNavigateToSession={handleNavigateToSession}
        refEntry={refEntry}
      />

      <DriverPerformancePanel
        session={session}
        selectedDriver={selectedDriver}
        isMultiClass={isMultiClass}
        isCurrentSessionAllTimePB={isCurrentSessionAllTimePB}
        allTimeCategoryTrackPB={allTimeCategoryTrackPB}
        personalBest={personalBest}
        sessionWins={sessionWins}
      />

      {selectedDriver && <SessionDebriefSection session={session} selectedDriver={selectedDriver} />}

      {selectedDriver && selectedDriver.laps && selectedDriver.laps.length > 0 && (
        <SessionTelemetryChart
          session={session}
          selectedDriver={selectedDriver}
          chartMetric={chartMetric}
          setChartMetric={setChartMetric}
          activeChartMetric={activeChartMetric}
          hasTireWearData={hasTireWearData}
          hasFuelData={hasFuelData}
          hasVirtualEnergyData={hasVirtualEnergyData}
          isMultiClass={isMultiClass}
          fuelStrategy={fuelStrategy}
          hiddenSeries={hiddenSeries}
          handleLegendClick={handleLegendClick}
        />
      )}

      <SessionLapTable
        session={session}
        selectedDriver={selectedDriver}
        isMultiClass={isMultiClass}
        hasTireWearData={hasTireWearData}
        hasFuelData={hasFuelData}
        hasVirtualEnergyData={hasVirtualEnergyData}
        isCurrentSessionAllTimePB={isCurrentSessionAllTimePB}
      />

      <SessionRaceStandings
        session={session}
        selectedDriverOrdinal={selectedDriverOrdinal}
        setSelectedDriverOrdinal={setSelectedDriverOrdinal}
        isMultiClass={isMultiClass}
      />
    </div>
  );
};
