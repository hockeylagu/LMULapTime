import { setImmediate as yieldToEventLoop } from 'node:timers/promises';
import type { DetailedSession } from '../../../shared/types/index.js';
import type { LmuParser } from '../../sessions/parser.js';
import type { ReplayFileEntry } from '../../sessions/sessionXmlTypes.js';
import { SessionReplayLinks } from '../../sessions/sessionReplayLinks.js';
import {
  decideTelemetryLinks, TELEMETRY_LINK_RULE, TelemetryLinks, telemetryCandidateWindow, telemetryFileChunks, type TelemetryLinkInput,
} from '../../telemetry/telemetryLinks.js';
import type { TelemetrySessionCandidate } from '../../telemetry/telemetryMatcher.js';
import { replaceCachedLastUpdateDiff } from '../../benchmarks/referenceLaptimes.js';
import { BENCHMARK_IMPACT_RULE, enrichBenchmarkDiffWithCompactImpact } from '../../benchmarks/benchmarkImpact.js';
import type { SessionDatabase } from '../db.js';
import type { TelemetryLink } from '../dbTelemetryStore.js';
import { startYieldSlice } from '../yieldSlice.js';

/** When the replay links were last reconciled (cache_metadata): later changes are the next candidates. */
const REPLAY_LINKS_RECONCILED_AT = 'replay_links_reconciled_at';
const REPLAY_LINKS_RULE_VERSION = 'replay_links_rule_version';
const REPLAY_LINKS_RULE = 'exact-layout-type-time-v2';

/**
 * Owns post-ingest reconciliation and enrichment: linking sessions to replays, deciding DuckDB telemetry
 * ownership, and recomputing stored benchmark diff impacts.
 */
export class SessionReconciler {
  private readonly replayLinks: SessionReplayLinks;
  private sessionReplayReconciliationRunning = false;
  private telemetryOwnershipReconciliationRunning = false;
  private sessionReplayReconciliation: Promise<void> | null = null;
  private telemetryOwnershipReconciliation: Promise<void> | null = null;

  public constructor(private readonly sessionDb: SessionDatabase) {
    this.replayLinks = new SessionReplayLinks(sessionDb);
  }

  public get isReplayReconciling(): boolean { return this.sessionReplayReconciliationRunning; }
  public get isTelemetryReconciling(): boolean { return this.telemetryOwnershipReconciliationRunning; }
  public get isReconciling(): boolean {
    return this.sessionReplayReconciliationRunning || this.telemetryOwnershipReconciliationRunning;
  }

  public configureReplayLookup(parser: LmuParser): void {
    parser.setReplayLookup(target => this.sessionDb.getReplayMatchingEntries(target));
  }

  private replayByName() {
    return { get: (name: string) => this.sessionDb.getReplayMatchingEntry(name) };
  }

  /**
   * Links the replays and decides the DuckDB owners of `sessions`, then stores each one's main
   * file on its row (`applySessionTelemetry`), so reads never consult the telemetry catalog.
   */
  public enrichSessionsWithTelemetry(sessions: DetailedSession[], parser: LmuParser): void {
    try {
      this.configureReplayLookup(parser);
      this.replayLinks.linkSessions(sessions, parser, this.replayByName());
      this.resetTelemetryLinksIfRuleChanged();
      const catalog = { files: this.sessionDb.getTelemetryFiles(), stored: this.sessionDb.getTelemetryMetadata() };
      this.storeNewTelemetryLinks(sessions, this.sessionDb.getReplayMatchingEntries(), catalog);
      for (const session of sessions) this.applySessionTelemetry(session);
    } catch (error) {
      console.warn('[Telemetry Matcher] Error enriching sessions with DuckDB telemetry:', error);
    }
  }

  /** Sets the session's main DuckDB file from the stored ownership, and stores it when it changed. */
  private applySessionTelemetry(session: DetailedSession): void {
    const filename = TelemetryLinks.load(this.sessionDb, session.id).forSession(session);
    if (filename) session.duckdbFilename = filename;
    else delete session.duckdbFilename;
    this.sessionDb.updateSessionTelemetryFile(session.id, filename);
  }

  /** Persist the main file for an owner without hydrating its laps, events, or driver history. */
  private applySessionTelemetryById(sessionId: string): void {
    const filename = TelemetryLinks.load(this.sessionDb, sessionId).forSession({ id: sessionId });
    this.sessionDb.updateSessionTelemetryFile(sessionId, filename);
  }

  private resetTelemetryLinksIfRuleChanged(): void {
    if (this.sessionDb.resetTelemetryLinksForRule(TELEMETRY_LINK_RULE)) {
      console.log('[Telemetry Matcher] Stored telemetry matches cleared to be decided again: each file goes to the session it was recorded in');
    }
  }

  /**
   * Decides the DuckDB matches of `catalog.files` that have none yet and stores them. Matches are
   * decided once: a stored match is only read afterwards. `catalog.stored` is updated in place so
   * later decisions in the same run see the ownership just committed.
   */
  private storeNewTelemetryLinks(
    sessions: TelemetrySessionCandidate[],
    replays: ReplayFileEntry[],
    catalog: Pick<TelemetryLinkInput, 'files' | 'stored'>,
    replayOwnerByName?: ReadonlyMap<string, string>,
  ): TelemetryLink[] {
    const links = decideTelemetryLinks({
      sessionEndMs: session => this.replayLinks.xmlMtime(session),
      ...catalog,
      sessions,
      replays,
      replayOwnerByName,
      loadReplayMetadata: replayName => this.sessionDb.getStoredReplayMetadata(replayName),
    });
    this.sessionDb.linkTelemetryFiles(links, catalog.files);
    const storedByName = new Map(catalog.stored.map(row => [row.filename, row] as const));
    for (const link of links) {
      const row = storedByName.get(link.filename);
      if (row) { row.matchedSessionId = link.sessionId; row.matchedReplayFilename = link.replayName; }
    }
    return links;
  }

  /**
   * Links and re-checks the replay links of the sessions a scan could have changed: rows written
   * and replays stored since the last reconciliation (`dbReconciliationStore`), ten at a time. The
   * first run after an upgrade or a cache clear has no stamp and checks every session once.
   */
  public reconcileSessionReplayLinks(parser: LmuParser, onSettled?: () => void): Promise<void> {
    if (this.sessionReplayReconciliation) return this.sessionReplayReconciliation;
    this.sessionReplayReconciliationRunning = true;
    const task = (async () => {
      const startedAt = Date.now();
      const priorRule = this.sessionDb.getMetadata(REPLAY_LINKS_RULE_VERSION);
      const since = priorRule === REPLAY_LINKS_RULE
        ? Number(this.sessionDb.getMetadata(REPLAY_LINKS_RECONCILED_AT) ?? 0) : 0;
      this.configureReplayLookup(parser);
      const replaysByName = this.replayByName();
      const ids = this.sessionDb.getReplayReconciliationCandidateIds(since);
      const sliceUsed = startYieldSlice();
      for (let i = 0; i < ids.length; i += 10) {
        this.replayLinks.linkSessions(this.sessionDb.getSessionsByIds(ids.slice(i, i + 10)), parser, replaysByName);
        // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of session links is used up.
        if (sliceUsed()) await yieldToEventLoop();
      }
      // Rows written during this run carry a later stamp and are checked again next time.
      this.sessionDb.setMetadata(REPLAY_LINKS_RECONCILED_AT, String(startedAt));
      this.sessionDb.setMetadata(REPLAY_LINKS_RULE_VERSION, REPLAY_LINKS_RULE);
    })().finally(() => {
      this.sessionReplayReconciliationRunning = false;
      this.sessionReplayReconciliation = null;
      onSettled?.();
    });
    this.sessionReplayReconciliation = task;
    return task;
  }

  /**
   * Decides the owners of DuckDB files that have none, from the sessions and replays recorded
   * around each file (indexed time windows), never from the whole history. Files are taken in
   * time order, in small chunks loaded with every candidate their files could belong to; then the
   * sessions that gained files store their main file. A file without a recording time has no
   * window and stays unattached.
   */
  public reconcileTelemetryOwnership(): Promise<void> {
    if (this.telemetryOwnershipReconciliation) return this.telemetryOwnershipReconciliation;
    this.telemetryOwnershipReconciliationRunning = true;
    const task = (async () => {
      this.resetTelemetryLinksIfRuleChanged();
      const catalog = { files: this.sessionDb.getTelemetryFiles(), stored: this.sessionDb.getTelemetryMetadata() };
      const claimed = new Set(catalog.stored.filter(row => row.matchedSessionId || row.matchedReplayFilename).map(row => row.filename));
      const pending = catalog.files.filter(file => !claimed.has(file.filename) && file.timestampEpochMs > 0)
        .sort((a, b) => a.timestampEpochMs - b.timestampEpochMs);
      const owners = new Set<string>();
      const sliceUsed = startYieldSlice();
      for (const chunk of telemetryFileChunks(pending)) {
        const window = telemetryCandidateWindow(chunk[0].timestampEpochMs, chunk[chunk.length - 1].timestampEpochMs);
        const sessions = this.sessionDb.getTelemetrySessionCandidatesStartingBetween(window.sessionsFromMs, window.sessionsToMs);
        const replays = this.sessionDb.getReplayMatchingEntriesOverlapping(window.replaysFromMs, window.replaysToMs);
        const links = this.storeNewTelemetryLinks(sessions, replays, { files: chunk, stored: catalog.stored },
          this.sessionDb.getRecordingOwners(replays.map(replay => replay.name)));
        for (const link of links) if (link.sessionId) owners.add(link.sessionId);
        // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of telemetry links is used up.
        if (sliceUsed()) await yieldToEventLoop();
      }
      // Rows stored before the attachment was persisted on them.
      for (const id of this.sessionDb.getTelemetryOwnersWithoutFile()) owners.add(id);
      for (const id of owners) {
        this.applySessionTelemetryById(id);
        // oxlint-disable-next-line eslint/no-await-in-loop -- Gives HTTP and SSE a turn once a slice of session updates is used up.
        if (sliceUsed()) await yieldToEventLoop();
      }
    })().finally(() => {
      this.telemetryOwnershipReconciliationRunning = false;
      this.telemetryOwnershipReconciliation = null;
    });
    this.telemetryOwnershipReconciliation = task;
    return task;
  }

  /**
   * Recomputes the effect on your laps of stored benchmark updates counted with an older rule
   * (`BENCHMARK_IMPACT_RULE`), in the history row, its metadata copy and the in-memory latest update.
   */
  public refreshBenchmarkDiffImpacts(): void {
    try {
      const ids = this.sessionDb.getBenchmarkDiffIdsWithImpactRuleOtherThan(BENCHMARK_IMPACT_RULE);
      if (ids.length === 0) return;
      for (const id of ids) {
        const diff = this.sessionDb.getBenchmarkDiffById(id);
        if (!diff) continue;
        const enriched = { ...enrichBenchmarkDiffWithCompactImpact(diff, this.sessionDb.getDb()), id };
        this.sessionDb.updateBenchmarkDiffImpact(id, enriched);
        replaceCachedLastUpdateDiff(enriched);
      }
    } catch (error: unknown) {
      console.warn('[Benchmark Impact] Unable to recompute stored update impacts:', error);
    }
  }
}
