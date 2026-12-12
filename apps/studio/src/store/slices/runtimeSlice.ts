import { normalizeRuntimeProvenance } from '@nas/shared-contracts';
import {
  type AgentRuntimeAdapter,
  FACTORY_SPRINT_AGENT_IDS,
  FACTORY_SPRINT_LOADOUTS,
  isKnownFactoryReplayId,
  isKnownScenarioPresetId,
} from '../../engine/agentRuntime';
import { AGENT_ORDER, AGENT_ROSTER } from '../../engine/catalog';
import {
  buildStageWorldSnapshot,
  buildStudioThreadDag,
  compileChoreography,
  composeApprovedSealingScript,
  computeSilhouettePresentation,
  deriveThreadParticipantCast,
  evaluateEphemeralRigPhase,
  getObstacleRectsFromEphemeralProps,
  projectCastFilteredSnapshot,
  resolveCelebrationForOutputKind,
  sanitizeCalloutCopy,
} from '../../engine/choreography';
import { collectStationGroups } from '../../engine/coordination';
import { buildChoreoHarnessBundle } from '../../engine/fixtures/choreoHarnessFixtures';
import type { ToastIcon } from '../../engine/icons';
import { MockScenarioAdapter } from '../../engine/mockScenarioAdapter';
import { doesRectsOverlap, facingFromDelta } from '../../engine/pathfinding';
import { LiveRuntimeMutationError } from '../../engine/liveSseAdapter';
import { MCP_MODULES, ROLES_SPEC } from '../../engine/roles';
import {
  computeDroneFlightPose,
  interpolateRelayPoint,
  resolveCanonicalOutboxPlacement,
  resolveStationByCapability,
} from '../../engine/spatialLoops';
import type {
  AgentCarriedAttachment,
  AgentChoreographyPresentation,
  AgentId,
  AgentLoadout,
  AgentPose,
  AgentRuntimeState,
  ApprovalGateKind,
  ArchivedOutputEntry,
  AuditVerdict,
  ChoreographyAct,
  DagCausalEdge,
  DagTrackBlock,
  DossierRelayState,
  EphemeralStageProp,
  EphemeralStagePropPlan,
  Facing,
  FloatingFxPayload,
  HarnessScenarioParam,
  OutputKind,
  PendingApprovalGate,
  PropPresentationOverride,
  RoomModuleInstance,
  RuntimeEvent,
  RuntimeEventType,
  RuntimeProvenance,
  RuntimeReplayDescriptor,
  ScenarioPresetId,
  StageAuditProbeOverlay,
  StageCelebrationAgentBeat,
  StageCelebrationCue,
  StageConversationCallout,
  StagePostureRingState,
  StageQaProbe,
  StageSmartTransfer,
  StageVoiceProjection,
  StageWorldSnapshot,
  StudioThread,
  StudioThreadDag,
  TeamId,
  ThemeId,
  ThreadEntry,
  WorkflowRunStatus,
  WorldObstacleRect,
  WorldUV,
} from '../../engine/types';
import { selectDisplayedThread, selectIsViewingAuthoritativeLiveRun } from './threadSlice';
import type {
  ChromeHooks,
  PreparedManualRelay,
  RelayLandingResult,
  ReplayHooksForRuntime,
  SpatialHooksForRuntime,
  StateAccess,
  WorkspaceState,
} from './types';

const VALID_AGENT_IDS: ReadonlySet<string> = new Set(AGENT_ORDER);

function isValidAgentId(val: unknown): val is AgentId {
  return typeof val === 'string' && VALID_AGENT_IDS.has(val);
}

function normalizeGateKind(rawGate: string | undefined): ApprovalGateKind {
  if (rawGate === 'pre_publish') return 'pre_publish';
  if (rawGate === 'merge_signoff') return 'merge_signoff';
  return 'spec_signoff';
}

function resolveValidatedDurationMs(
  explicitDurationMs: number | undefined,
  startedAt: string,
  endedAt: string | undefined,
): number | undefined {
  if (
    typeof explicitDurationMs === 'number' &&
    Number.isFinite(explicitDurationMs) &&
    explicitDurationMs >= 0
  ) {
    return explicitDurationMs;
  }
  if (startedAt && endedAt) {
    const startMs = Date.parse(startedAt);
    const endMs = Date.parse(endedAt);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      return endMs - startMs;
    }
  }
  return undefined;
}

function buildStageSnapshotFromState(state: WorkspaceState): StageWorldSnapshot {
  return buildStageWorldSnapshot({
    rooms: state.rooms,
    activeAgentIds: state.activeAgentIds,
    agentLoadouts: state.agentLoadouts,
    agents: state.agents,
    propState: state.propState,
    archivedOutputCount: state.archivedOutputCount,
    activeDossierRelay: state.activeDossierRelay,
    carriedByAgent: state.liveCarriedByAgent,
    postureRings: state.livePostureRings,
    auditProbes: state.liveAuditProbes,
    ephemeralProps: state.liveEphemeralProps,
    propPresentationOverrides: state.livePropPresentationOverrides,
    agentPresentation: state.liveAgentPresentation,
    voiceProjections: state.liveVoiceProjections,
    conversationCallouts: state.liveConversationCallouts,
    qaProbes: state.liveQaProbes,
    smartTransfers: state.liveSmartTransfers,
    celebrations: state.liveCelebrations,
    outboxArrivalProgress: state.liveOutboxArrivalProgress,
    camera: {
      camX: state.camX,
      camY: state.camY,
      camZoom: state.camZoom,
    },
  });
}

export function createSeededOutput8(
  rooms: readonly RoomModuleInstance[],
  resolveOutboxMeta: (rooms: readonly RoomModuleInstance[]) => ReturnType<SpatialHooksForRuntime['resolveOutboxMeta']>,
  squadId: TeamId = 'mkt',
): ArchivedOutputEntry {
  const { destinationLabel, degradedFallback } = resolveOutboxMeta(rooms);
  return {
    id: 'output_8',
    squadId,
    number: 8,
    title: 'August Product Teaser Campaign',
    summary: 'Multi-channel teaser copy and launch checklist verified by Ace before archival.',
    markdownBody: [
      '### August Product Teaser Summary',
      'Validated **2.8x waitlist conversion** across organic channels with `0 policy findings`.',
      '- **Headline**: Modular AI Collaboration Across Spliceable Ligne Claire Rooms',
      '- **QA Verification**: Stamped QA PASS by Ace prior to Output Outbox sealing',
    ].join('\n'),
    authorId: 'miro',
    role: 'creator',
    qaVerified: true,
    archivedAt: '2026-12-02T09:30:00Z',
    destinationLabel,
    degradedFallback,
  };
}

export interface RuntimeSliceDeps {
  autoAnimate: boolean;
  customAdapter?: AgentRuntimeAdapter;
  stateAccess: StateAccess;
  spatial: SpatialHooksForRuntime;
  chrome: ChromeHooks;
  replay?: ReplayHooksForRuntime;
  ensureAnimationLoop: () => void;
}

type LiveActorBeat =
  | {
      kind: 'dossier_handoff';
      runId: string;
      actorId: AgentId;
      recipientId: AgentId;
      label: string;
      threadEntryId: string;
      pairGroupId?: string;
      sourceEvent: Extract<RuntimeEvent, { event: 'dossier.relayed' }>;
      act: ChoreographyAct;
      elapsedMs: number;
      durationMs: number;
      handoffDelivered: boolean;
    }
  | {
      kind: 'outbox_seal';
      runId: string;
      actorId: AgentId;
      act: ChoreographyAct;
      elapsedMs: number;
      durationMs: number;
      archiveIdentityKey: string;
      archiveKeys: readonly string[];
      stagedOutput: ArchivedOutputEntry;
      outputNumber: number;
      toastText: string;
    }
  | {
      kind: 'choreo_beat';
      actorId: AgentId;
      pairGroupId?: string;
      walkFraction?: number;
      protectPartnerReceipt?: boolean;
      act: ChoreographyAct;
      elapsedMs: number;
      durationMs: number;
    };

interface SuspendedDossierDelivery {
  runId: string;
  gateId: string;
  gateOwner: AgentId;
  threadEntryId: string;
  fromAgentId: AgentId;
  toAgentId: AgentId;
  label: string;
  sourceEvent: Extract<RuntimeEvent, { event: 'dossier.relayed' }>;
}

interface LifecycleObservation {
  readonly threadId: string;
  readonly runId: string;
  readonly eventId: string;
  readonly lifecycle: 'started' | 'completed';
  readonly ts: string;
  readonly startedAt?: string;
  readonly endedAt?: string;
  readonly durationMs?: number;
  readonly eventType: RuntimeEventType;
}

function parseLiveUtcMs(ts: string | undefined): number | null {
  if (!ts || typeof ts !== 'string') return null;
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveLiveBlockActor(entry: ThreadEntry): AgentId {
  if (entry.eventType === 'task.assigned') {
    return entry.toAgentId ?? entry.fromAgentId ?? 'ara';
  }
  if (entry.eventType === 'qa.completed') {
    return entry.fromAgentId ?? 'leo';
  }
  if (entry.eventType === 'hitl.resolved') {
    return entry.toAgentId ?? entry.fromAgentId ?? 'ara';
  }
  return entry.fromAgentId ?? entry.toAgentId ?? 'ara';
}

function areDagsStructurallyEqual(a: StudioThreadDag | undefined, b: StudioThreadDag): boolean {
  if (!a) return false;
  if (a.timelineId !== b.timelineId) return false;
  if (a.blocks.length !== b.blocks.length) return false;
  if (a.causalEdges.length !== b.causalEdges.length) return false;
  for (let i = 0; i < b.blocks.length; i++) {
    const ab = a.blocks[i];
    const bb = b.blocks[i];
    if (
      ab.blockId !== bb.blockId ||
      ab.startedAt !== bb.startedAt ||
      ab.endedAt !== bb.endedAt ||
      ab.durationMs !== bb.durationMs ||
      Boolean(ab.isOpenEnded) !== Boolean(bb.isOpenEnded) ||
      ab.trackAgentId !== bb.trackAgentId ||
      ab.laneIndex !== bb.laneIndex ||
      ab.eventType !== bb.eventType ||
      ab.verdict !== bb.verdict
    ) {
      return false;
    }
  }
  for (let i = 0; i < b.causalEdges.length; i++) {
    const ae = a.causalEdges[i];
    const be = b.causalEdges[i];
    if (
      ae.edgeId !== be.edgeId ||
      ae.fromBlockId !== be.fromBlockId ||
      ae.toBlockId !== be.toBlockId ||
      ae.kind !== be.kind ||
      ae.timestampMs !== be.timestampMs
    ) {
      return false;
    }
  }
  return true;
}

function buildLiveThreadDagFromEntries(opts: {
  runId: string;
  entries: readonly ThreadEntry[];
  participantLoadouts: Partial<Record<AgentId, AgentLoadout>>;
  observations?: ReadonlyMap<string, { started?: LifecycleObservation; completed?: LifecycleObservation }>;
  existingDag?: StudioThreadDag;
}): StudioThreadDag | undefined {
  const { runId, entries, participantLoadouts, observations, existingDag } = opts;
  if (entries.length === 0) return existingDag;

  let maxObservedMs = Number.NEGATIVE_INFINITY;
  for (const entry of entries) {
    for (const candidate of [entry.startedAt, entry.endedAt, entry.ts]) {
      const ms = parseLiveUtcMs(candidate);
      if (ms !== null && ms > maxObservedMs) maxObservedMs = ms;
    }
  }
  if (observations) {
    for (const pair of observations.values()) {
      for (const obs of [pair.started, pair.completed]) {
        if (!obs) continue;
        for (const candidate of [obs.startedAt, obs.endedAt, obs.ts]) {
          const ms = parseLiveUtcMs(candidate);
          if (ms !== null && ms > maxObservedMs) maxObservedMs = ms;
        }
      }
    }
  }
  if (!Number.isFinite(maxObservedMs)) {
    maxObservedMs = Date.now();
  }
  const openHorizonEndMs = maxObservedMs + 1000;

  const rawBlocks: DagTrackBlock[] = entries.map((entry) => {
    const pair = entry.eventId ? observations?.get(entry.eventId) : undefined;
    const obsStartMs = parseLiveUtcMs(pair?.started?.startedAt ?? pair?.started?.ts);
    const entryStartMs = parseLiveUtcMs(entry.startedAt) ?? parseLiveUtcMs(entry.ts) ?? maxObservedMs;
    const startMs =
      obsStartMs !== null && obsStartMs < entryStartMs ? obsStartMs : entryStartMs;
    const isOpenEnded = entry.lifecycle === 'started';
    const rawEndMs = isOpenEnded
      ? Math.max(openHorizonEndMs, startMs + 1000)
      : Math.max(
          startMs,
          parseLiveUtcMs(entry.endedAt) ??
            parseLiveUtcMs(pair?.completed?.endedAt ?? pair?.completed?.ts) ??
            parseLiveUtcMs(entry.ts) ??
            startMs,
        );
    const blockId = entry.dagBlockId ?? entry.id;
    const trackAgentId = resolveLiveBlockActor(entry);
    const role = entry.role ?? participantLoadouts[trackAgentId]?.role ?? 'orchestrator';
    const durationMs = rawEndMs - startMs;

    return {
      blockId,
      threadId: runId,
      runId,
      trackAgentId,
      role,
      phase: entry.phase ?? entry.eventType,
      eventType: entry.eventType,
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(rawEndMs).toISOString(),
      durationMs,
      laneIndex: 0,
      station: entry.phase ?? 'command',
      headline: entry.title,
      summary: entry.summary,
      sourceEntryId: entry.id,
      ...(isOpenEnded ? { isOpenEnded: true } : {}),
      ...(!isOpenEnded && durationMs === 0 ? { isMilestone: true } : {}),
      ...(entry.toAgentId ? { targetAgentId: entry.toAgentId } : {}),
      ...(entry.fromAgentId ? { fromAgentId: entry.fromAgentId } : {}),
      ...(entry.toAgentId ? { toAgentId: entry.toAgentId } : {}),
      ...(entry.verdict ? { verdict: entry.verdict } : {}),
      ...(entry.outputKind ? { outputKind: entry.outputKind } : {}),
      ...(entry.logSummary ? { logSummary: entry.logSummary } : {}),
      ...(entry.logCursor ? { logCursor: entry.logCursor } : {}),
    };
  });

  // Derive safe acyclic causal edges from live workflow order
  const chronological = [...rawBlocks].sort((a, b) => {
    const as = Date.parse(a.startedAt);
    const bs = Date.parse(b.startedAt);
    if (as !== bs) return as - bs;
    return a.blockId < b.blockId ? -1 : a.blockId > b.blockId ? 1 : 0;
  });

  const causalEdges: DagCausalEdge[] = [];
  const edgeKeys = new Set<string>();
  const addEdge = (
    fromBlock: DagTrackBlock | undefined,
    toBlock: DagTrackBlock | undefined,
    kind: DagCausalEdge['kind'],
    transferMode?: DagCausalEdge['transferMode'],
  ) => {
    if (!fromBlock || !toBlock || fromBlock.blockId === toBlock.blockId) return;
    const fromStart = Date.parse(fromBlock.startedAt);
    const toStart = Date.parse(toBlock.startedAt);
    if (!Number.isFinite(fromStart) || !Number.isFinite(toStart) || toStart < fromStart) return;
    const dedupeKey = `${fromBlock.blockId}->${toBlock.blockId}:${kind}`;
    if (edgeKeys.has(dedupeKey)) return;
    edgeKeys.add(dedupeKey);
    causalEdges.push({
      edgeId: `edge_${runId}_${causalEdges.length + 1}`,
      fromBlockId: fromBlock.blockId,
      fromAgentId: fromBlock.trackAgentId,
      toBlockId: toBlock.blockId,
      toAgentId: toBlock.trackAgentId,
      kind,
      ...(transferMode ? { transferMode } : {}),
      timestampMs: toStart,
    });
  };

  let runStartBlock: DagTrackBlock | undefined;
  const lastBlockByActor = new Map<AgentId, DagTrackBlock>();
  let lastQaBlock: DagTrackBlock | undefined;
  let lastGateReqBlock: DagTrackBlock | undefined;
  let lastGateResBlock: DagTrackBlock | undefined;

  for (const blk of chronological) {
    if (blk.eventType === 'run.started') {
      runStartBlock = runStartBlock ?? blk;
    } else if (blk.eventType === 'task.assigned') {
      addEdge(runStartBlock, blk, 'dispatch', 'holo_call');
    } else if (blk.eventType === 'tool.invoked') {
      const prevForActor = lastBlockByActor.get(blk.trackAgentId);
      addEdge(prevForActor ?? runStartBlock, blk, 'dispatch', 'co_room');
    } else if (blk.eventType === 'dossier.relayed') {
      const prevFrom = blk.fromAgentId ? lastBlockByActor.get(blk.fromAgentId) : undefined;
      addEdge(prevFrom ?? runStartBlock, blk, 'dossier', 'portal');
    } else if (blk.eventType === 'qa.completed') {
      const targetPrev = blk.targetAgentId ? lastBlockByActor.get(blk.targetAgentId) : undefined;
      addEdge(targetPrev ?? runStartBlock, blk, 'qa_feedback', 'co_room');
      lastQaBlock = blk;
    } else if (blk.eventType === 'hitl.requested') {
      addEdge(lastQaBlock ?? runStartBlock, blk, 'gate_approval', 'holo_call');
      lastGateReqBlock = blk;
    } else if (blk.eventType === 'hitl.resolved') {
      addEdge(lastGateReqBlock ?? lastQaBlock ?? runStartBlock, blk, 'gate_approval', 'holo_call');
      lastGateResBlock = blk;
    } else if (blk.eventType === 'output.archived') {
      addEdge(
        lastGateResBlock ?? lastGateReqBlock ?? lastQaBlock ?? runStartBlock,
        blk,
        'seal',
        'drone',
      );
    }
    lastBlockByActor.set(blk.trackAgentId, blk);
  }

  const candidateDag = buildStudioThreadDag({
    timelineId: runId,
    revision: (existingDag?.revision ?? 0) + 1,
    blocks: rawBlocks,
    causalEdges,
  });

  if (areDagsStructurallyEqual(existingDag, candidateDag)) {
    return existingDag;
  }
  return candidateDag;
}

export function createRuntimeSlice({
  autoAnimate,
  customAdapter,
  stateAccess,
  spatial,
  chrome,
  replay,
  ensureAnimationLoop,
}: RuntimeSliceDeps) {
  let activeRunId: string | null = null;
  let ingestSeq = 0;

  function handleFactoryReplayDrained(drainedRunId: string) {
    if (stateAccess.isDisposed()) return;
    const state = stateAccess.getState();
    if (
      !state.factoryReplayActive ||
      state.workflowRunStatus !== 'running' ||
      state.pendingApprovalGate !== null ||
      activeRunId !== drainedRunId ||
      hasPendingOutboxSealBeat()
    ) {
      return;
    }
    stateAccess.commit({ workflowRunStatus: 'completed' });
  }

  const defaultMockAdapter: AgentRuntimeAdapter =
    customAdapter ??
    new MockScenarioAdapter({
      onReplayDrained: handleFactoryReplayDrained,
    });
  let adapter: AgentRuntimeAdapter = defaultMockAdapter;

  let threadSeq = 1;
  let archiveSeq = 0;
  let highestReservedOutputNumber = 0;
  let instantChoreographySnap = false;
  let silentChoreography = false;
  const workflowCountedRelays = new Set<string>();
  const relayThreadEntryMap = new Map<string, string>();
  const liveActorQueues = new Map<AgentId, LiveActorBeat[]>();
  const supersededOutboxSeals: Array<Extract<LiveActorBeat, { kind: 'outbox_seal' }>> = [];
  const suspendedDossierDeliveries: SuspendedDossierDelivery[] = [];
  const stagedArchiveKeys = new Set<string>();
  const committedArchiveKeys = new Set<string>();
  const celebratedArchiveKeys = new Set<string>();
  const reservedOutputIds = new Set<string>();
  const CALLOUT_EXPIRY_TAIL_MS = 600;
  const liveCalloutTracks: Array<{
    callout: StageConversationCallout;
    teamId: TeamId;
    elapsedMs: number;
    startMs: number;
    endMs: number;
  }> = [];
  const liveVoiceTracks: Array<{
    voiceProjection: StageVoiceProjection;
    teamId: TeamId;
    elapsedMs: number;
    durationMs: number;
  }> = [];
  const CELEBRATION_POSES: ReadonlySet<AgentPose> = new Set(['wave', 'cheer', 'clap']);
  function isCelebrationPose(pose: AgentPose): boolean {
    return CELEBRATION_POSES.has(pose);
  }
  const celebrationBaselineByAgent = new Map<AgentId, { pose: AgentPose; facing: Facing }>();
  const liveCelebrationTracks: Array<{
    cue: StageCelebrationCue;
    teamId: TeamId;
    priorPoses: Partial<Record<AgentId, { pose: AgentPose; facing: Facing }>>;
    elapsedMs: number;
    durationMs: number;
  }> = [];
  let liveOutboxGlowRemainingMs = 0;

  function enqueueLiveCalloutFromActs(
    acts: readonly ChoreographyAct[],
    gate: PendingApprovalGate | null,
    agentsMap: Record<AgentId, AgentRuntimeState>,
    activeTeamId: TeamId,
    eventDurationMs?: number,
  ): void {
    const evDurMs =
      typeof eventDurationMs === 'number' && Number.isFinite(eventDurationMs) && eventDurationMs > 0
        ? eventDurationMs
        : 0;
    for (const act of acts) {
      const actBaseMs =
        Number.isFinite(act.durationMs) && act.durationMs > 0 ? act.durationMs : 1400;
      const cueBaseWindowMs =
        (act.dialogue && act.dialogue.lines.length > 0) || act.voiceProjection
          ? Math.max(actBaseMs, evDurMs, 1400)
          : Math.max(actBaseMs, 1250);
      const cueId = act.voiceProjection?.cueId ?? act.id;
      let cueWindowMs = cueBaseWindowMs;

      if (act.dialogue && act.dialogue.lines.length > 0) {
        const lineSpeakers = new Set(act.dialogue.lines.map((line) => line.speakerId));
        for (let i = liveCalloutTracks.length - 1; i >= 0; i--) {
          const existing = liveCalloutTracks[i];
          if (
            lineSpeakers.has(existing.callout.speakerId) &&
            existing.callout.cueId !== cueId
          ) {
            liveCalloutTracks.splice(i, 1);
          }
        }
        let maxLineRawEndMs = 0;
        act.dialogue.lines.forEach((line, idx) => {
          const offsetRatio = Math.max(0, Math.min(0.94, line.offsetRatio));
          const durationRatio = Math.max(0.08, Math.min(1, line.durationRatio));
          const startMs = Math.round(cueBaseWindowMs * offsetRatio);
          const rawEndMs = startMs + Math.round(cueBaseWindowMs * durationRatio);
          maxLineRawEndMs = Math.max(maxLineRawEndMs, rawEndMs);
          const endMs = rawEndMs + CALLOUT_EXPIRY_TAIL_MS;
          const speakerAg = agentsMap[line.speakerId];
          if (
            !speakerAg ||
            gate?.agentId === line.speakerId ||
            speakerAg.status === 'NEEDS YOU'
          ) {
            return;
          }
          const calloutId = `${act.id}_live_line_${idx}`;
          for (let i = liveCalloutTracks.length - 1; i >= 0; i--) {
            if (liveCalloutTracks[i].callout.id === calloutId) {
              liveCalloutTracks.splice(i, 1);
            }
          }
          liveCalloutTracks.push({
            callout: {
              id: calloutId,
              cueId,
              speakerId: line.speakerId,
              ...(line.listenerId ?? act.targetAgentId
                ? { listenerId: line.listenerId ?? act.targetAgentId }
                : {}),
              mode: line.channel ?? act.conversationMode ?? 'co_room',
              mood: line.mood,
              text: sanitizeCalloutCopy(line.text, 'Coordinating workflow step'),
              progress: 0.05,
            },
            teamId: activeTeamId,
            elapsedMs: 0,
            startMs,
            endMs,
          });
        });
        cueWindowMs = Math.max(cueBaseWindowMs, maxLineRawEndMs);
      } else if (act.communicationText) {
        const speakerAg = agentsMap[act.actorId];
        if (speakerAg && gate?.agentId !== act.actorId && speakerAg.status !== 'NEEDS YOU') {
          for (let i = liveCalloutTracks.length - 1; i >= 0; i--) {
            if (liveCalloutTracks[i].callout.speakerId === act.actorId) {
              liveCalloutTracks.splice(i, 1);
            }
          }
          const baseWindow = act.voiceProjection
            ? cueBaseWindowMs
            : act.kind === 'command_briefing'
              ? 1250
              : 1400;
          cueWindowMs = baseWindow;
          liveCalloutTracks.push({
            callout: {
              id: `${act.id}_live_cue`,
              cueId,
              speakerId: act.actorId,
              ...(act.targetAgentId ? { listenerId: act.targetAgentId } : {}),
              mode: act.conversationMode ?? 'co_room',
              mood: act.communicationMood ?? 'focus',
              text: act.communicationText,
              progress: 0.05,
            },
            teamId: activeTeamId,
            elapsedMs: 0,
            startMs: 0,
            endMs: baseWindow + CALLOUT_EXPIRY_TAIL_MS,
          });
        }
      }

      if (act.voiceProjection) {
        const spAg = agentsMap[act.voiceProjection.speakerId];
        const lsAg = agentsMap[act.voiceProjection.listenerId];
        const blocked =
          !spAg ||
          !lsAg ||
          gate?.agentId === act.voiceProjection.speakerId ||
          gate?.agentId === act.voiceProjection.listenerId ||
          spAg.status === 'NEEDS YOU' ||
          lsAg.status === 'NEEDS YOU';
        if (!blocked) {
          const vpId = `vp_${act.id}`;
          for (let i = liveVoiceTracks.length - 1; i >= 0; i--) {
            const existingVp = liveVoiceTracks[i].voiceProjection;
            if (
              existingVp.id === vpId ||
              existingVp.cueId === act.voiceProjection.cueId ||
              existingVp.speakerId === act.voiceProjection.speakerId ||
              existingVp.listenerId === act.voiceProjection.speakerId ||
              existingVp.speakerId === act.voiceProjection.listenerId ||
              existingVp.listenerId === act.voiceProjection.listenerId
            ) {
              liveVoiceTracks.splice(i, 1);
            }
          }
          liveVoiceTracks.push({
            voiceProjection: {
              id: vpId,
              ...act.voiceProjection,
              progress: 0.05,
            },
            teamId: activeTeamId,
            elapsedMs: 0,
            durationMs: cueWindowMs + CALLOUT_EXPIRY_TAIL_MS,
          });
        }
      }
    }
  }

  function snapshotCalloutsAndVoices(
    gate: PendingApprovalGate | null,
    agentsMap: Record<AgentId, AgentRuntimeState>,
    activeTeamId: TeamId,
  ): {
    callouts: StageConversationCallout[];
    voiceProjections: StageVoiceProjection[];
  } {
    const callouts: StageConversationCallout[] = [];
    const voiceProjections: StageVoiceProjection[] = [];
    const seenSpeakers = new Set<AgentId>();
    const seenVpIds = new Set<string>();
    for (let i = liveCalloutTracks.length - 1; i >= 0; i--) {
      const track = liveCalloutTracks[i];
      const spAg = agentsMap[track.callout.speakerId];
      if (
        track.teamId !== activeTeamId ||
        !spAg ||
        gate?.agentId === track.callout.speakerId ||
        spAg.status === 'NEEDS YOU' ||
        track.elapsedMs >= track.endMs
      ) {
        liveCalloutTracks.splice(i, 1);
        continue;
      }
      if (track.elapsedMs < track.startMs) {
        continue;
      }
      if (seenSpeakers.has(track.callout.speakerId)) {
        continue;
      }
      seenSpeakers.add(track.callout.speakerId);
      const span = Math.max(1, track.endMs - track.startMs);
      const p = Math.max(0, Math.min(1, (track.elapsedMs - track.startMs) / span));
      callouts.unshift({ ...track.callout, progress: p });
    }
    for (let i = liveVoiceTracks.length - 1; i >= 0; i--) {
      const track = liveVoiceTracks[i];
      const vp = track.voiceProjection;
      const spAg = agentsMap[vp.speakerId];
      const lsAg = agentsMap[vp.listenerId];
      if (
        track.teamId !== activeTeamId ||
        !spAg ||
        !lsAg ||
        gate?.agentId === vp.speakerId ||
        gate?.agentId === vp.listenerId ||
        spAg.status === 'NEEDS YOU' ||
        lsAg.status === 'NEEDS YOU' ||
        track.elapsedMs >= track.durationMs
      ) {
        liveVoiceTracks.splice(i, 1);
        continue;
      }
      if (seenVpIds.has(vp.id)) {
        continue;
      }
      seenVpIds.add(vp.id);
      const vpProgress = track.durationMs > 0 ? Math.min(1, track.elapsedMs / track.durationMs) : 1;
      voiceProjections.unshift({ ...vp, progress: vpProgress });
    }
    return { callouts, voiceProjections };
  }

  function restoreCelebrationTrackPosesMut(
    expiredTrack: {
      teamId: TeamId;
      cue: StageCelebrationCue;
      priorPoses: Partial<Record<AgentId, { pose: AgentPose; facing: Facing }>>;
    },
    agentsMap: Record<AgentId, AgentRuntimeState>,
    gate: PendingApprovalGate | null,
    activeTeamId: TeamId,
  ): void {
    if (expiredTrack.teamId !== activeTeamId) {
      return;
    }
    for (const aid of expiredTrack.cue.castAgentIds) {
      let newestRemaining: (typeof liveCelebrationTracks)[number] | undefined;
      for (const other of liveCelebrationTracks) {
        if (other.teamId !== activeTeamId || !other.cue.castAgentIds.includes(aid)) continue;
        const beat = other.cue.agentBeats.find((b) => b.agentId === aid);
        if (beat && !beat.overlayOnly) {
          newestRemaining = other;
        }
      }
      const ag = agentsMap[aid];
      if (newestRemaining) {
        if (
          ag &&
          isCelebrationPose(ag.pose) &&
          gate?.agentId !== aid &&
          ag.status !== 'NEEDS YOU' &&
          ag.path.length === 0 &&
          ag.status !== 'WALKING'
        ) {
          ag.pose = newestRemaining.cue.pose;
        }
        continue;
      }

      const saved = celebrationBaselineByAgent.get(aid) ?? expiredTrack.priorPoses[aid];
      celebrationBaselineByAgent.delete(aid);
      if (
        saved &&
        ag &&
        isCelebrationPose(ag.pose) &&
        gate?.agentId !== aid &&
        ag.status !== 'NEEDS YOU' &&
        ag.path.length === 0 &&
        ag.status !== 'WALKING'
      ) {
        ag.pose = saved.pose;
        ag.facing = saved.facing;
      }
    }
  }

  function enqueueLiveCelebrationOnce(opts: {
    archiveIdentityKey: string;
    act: ChoreographyAct | undefined;
    outputKind?: OutputKind;
    theme?: ThemeId;
    rooms: readonly RoomModuleInstance[];
    agentsMap: Record<AgentId, AgentRuntimeState>;
    activeIds: readonly AgentId[];
    gate: PendingApprovalGate | null;
  }): boolean {
    if (!opts.archiveIdentityKey || celebratedArchiveKeys.has(opts.archiveIdentityKey)) {
      return false;
    }
    celebratedArchiveKeys.add(opts.archiveIdentityKey);
    const activeTeamId = stateAccess.getState().teamId;
    const canonicalOut = resolveCanonicalOutboxPlacement(opts.rooms);
    const fallbackAnchor = canonicalOut?.monumentUV ?? { u: 2, v: 2 };
    const cfg = resolveCelebrationForOutputKind(opts.outputKind, opts.theme);
    const plan = opts.act?.celebrationPlan ?? {
      archiveIdentityKey: opts.archiveIdentityKey,
      kind: cfg.kind,
      pose: cfg.pose,
      ...(opts.outputKind ? { outputKind: opts.outputKind } : {}),
      ...(cfg.useThemeFallback ? { useThemeFallback: true } : {}),
      anchorUV: fallbackAnchor,
    };
    const priorPoses: Partial<Record<AgentId, { pose: AgentPose; facing: Facing }>> = {};
    const durationMs = 1400;
    const castAgentIds = [...opts.activeIds];
    const agentBeats: StageCelebrationAgentBeat[] = castAgentIds.map((aid) => {
      const ag = opts.agentsMap[aid];
      const overlayOnly = Boolean(
        ag &&
          (opts.gate?.agentId === aid ||
            ag.status === 'NEEDS YOU' ||
            ag.path.length > 0 ||
            ag.status === 'WALKING'),
      );
      if (ag && !overlayOnly) {
        if (!celebrationBaselineByAgent.has(aid)) {
          celebrationBaselineByAgent.set(
            aid,
            !isCelebrationPose(ag.pose)
              ? { pose: ag.pose, facing: ag.facing }
              : { pose: ag.chairSlot ? 'sit_desk' : 'stand_tablet', facing: ag.facing },
          );
        }
        const saved = celebrationBaselineByAgent.get(aid);
        if (saved) {
          priorPoses[aid] = saved;
        }
        ag.pose = plan.pose;
      }
      return {
        agentId: aid,
        uv: ag ? { u: ag.u, v: ag.v } : { ...plan.anchorUV },
        pose: plan.pose,
        progress: 0,
        overlayOnly,
      };
    });

    liveCelebrationTracks.push({
      cue: {
        id: `live_celeb_${opts.archiveIdentityKey}`,
        archiveIdentityKey: opts.archiveIdentityKey,
        kind: plan.kind,
        pose: plan.pose,
        ...(plan.outputKind ? { outputKind: plan.outputKind } : {}),
        ...(plan.useThemeFallback ? { useThemeFallback: true } : {}),
        anchorUV: { ...plan.anchorUV },
        castAgentIds,
        agentBeats,
        progress: 0.01,
        durationMs,
      },
      teamId: activeTeamId,
      priorPoses,
      elapsedMs: 0,
      durationMs,
    });
    liveOutboxGlowRemainingMs = 900;
    return true;
  }
  const approvedSealingContextByRun = new Map<
    string,
    { snapshotBefore: StageWorldSnapshot; acts: readonly ChoreographyAct[] }
  >();
  const unarchivedApprovedGatesByRunAuthor = new Map<string, string[]>();
  const lastOutputKindByRun = new Map<string, OutputKind>();
  const lifecycleObservationsByRun = new Map<
    string,
    Map<string, { started?: LifecycleObservation; completed?: LifecycleObservation }>
  >();
  let preReplaySnapshot: {
    loadouts: Record<AgentId, AgentLoadout>;
    activeAgentIds: AgentId[];
    selectedAgentId: AgentId;
  } | null = null;
  let unsubscribeAdapter: (() => void) | null = null;

  function collectArchiveDedupeKeys(
    runId: string,
    ev: Extract<RuntimeEvent, { event: 'output.archived' }>,
  ): { dedupeKeys: string[]; primaryKey: string; allKeys: string[] } {
    const dedupeKeys: string[] = [];
    if (ev.eventId) {
      dedupeKeys.push(`ev:${runId}:${ev.eventId}`);
    }
    if (ev.outputId) {
      dedupeKeys.push(`oid:${runId}:${ev.outputId}`);
    }
    if (!ev.eventId && !ev.outputId && typeof ev.outputNumber === 'number') {
      dedupeKeys.push(`num:${runId}:${ev.outputNumber}`);
    }
    const primaryKey = dedupeKeys[0] ?? `seq:${runId}:${++archiveSeq}`;
    const allKeys = dedupeKeys.length > 0 ? dedupeKeys : [primaryKey];
    return { dedupeKeys, primaryKey, allKeys };
  }

  function isArchiveAlreadySeen(dedupeKeys: readonly string[]): boolean {
    return dedupeKeys.some((key) => stagedArchiveKeys.has(key) || committedArchiveKeys.has(key));
  }

  function syncReservedOutputsFromState(state: WorkspaceState) {
    highestReservedOutputNumber = Math.max(highestReservedOutputNumber, state.archivedOutputCount);
    for (const item of state.archivedOutputs) {
      if (item.number > highestReservedOutputNumber) {
        highestReservedOutputNumber = item.number;
      }
      reservedOutputIds.add(item.id);
    }
  }

  function reserveOutputIdentity(
    state: WorkspaceState,
    explicitNumber?: number,
    explicitId?: string,
  ): { outNum: number; outId: string } {
    syncReservedOutputsFromState(state);
    let outNum: number;
    if (
      typeof explicitNumber === 'number' &&
      Number.isInteger(explicitNumber) &&
      explicitNumber > highestReservedOutputNumber
    ) {
      outNum = explicitNumber;
      highestReservedOutputNumber = explicitNumber;
    } else {
      highestReservedOutputNumber += 1;
      outNum = highestReservedOutputNumber;
    }

    let outId: string;
    if (explicitId && !reservedOutputIds.has(explicitId)) {
      outId = explicitId;
    } else {
      outId = `output_${outNum}`;
      while (reservedOutputIds.has(outId)) {
        highestReservedOutputNumber += 1;
        outNum = highestReservedOutputNumber;
        outId = `output_${outNum}`;
      }
    }
    reservedOutputIds.add(outId);
    return { outNum, outId };
  }

  function hasPendingOutboxSealBeat(forRunId?: string): boolean {
    for (const beats of liveActorQueues.values()) {
      if (
        beats.some(
          (b) => b.kind === 'outbox_seal' && (forRunId === undefined || b.runId === forRunId),
        )
      ) {
        return true;
      }
    }
    return supersededOutboxSeals.some(
      (b) => forRunId === undefined || b.runId === forRunId,
    );
  }

  function markArchiveKeysCommitted(keys: readonly string[]) {
    for (const key of keys) {
      stagedArchiveKeys.delete(key);
      committedArchiveKeys.add(key);
    }
  }

  function clearNonSealingActorBeats() {
    for (const beats of liveActorQueues.values()) {
      for (const b of beats) {
        if (b.kind === 'outbox_seal') {
          supersededOutboxSeals.push(b);
        }
      }
    }
    liveActorQueues.clear();
  }

  function buildArchivedOutputRecord(opts: {
    state: WorkspaceState;
    ev: Extract<RuntimeEvent, { event: 'output.archived' }>;
    runId: string;
    entryId: string;
    author: AgentId;
    snapshotBefore: StageWorldSnapshot;
    compiledActs: readonly ChoreographyAct[];
    outMeta: ReturnType<SpatialHooksForRuntime['resolveOutboxMeta']>;
  }): {
    record: ArchivedOutputEntry;
    outNum: number;
    outId: string;
    destLabel: string;
    sealAct: ChoreographyAct | undefined;
  } {
    const { state, ev, runId, entryId, author, snapshotBefore, compiledActs, outMeta } = opts;
    const isDegraded = ev.degradedFallback ?? outMeta.degradedFallback;
    const destLabel = ev.destinationLabel ?? outMeta.destinationLabel;
    const { outNum, outId } = reserveOutputIdentity(state, ev.outputNumber, ev.outputId);
    const outTitle = ev.outputTitle ?? ev.title ?? `Verified Output #${outNum}`;
    const authorRole = ev.role ?? state.agentLoadouts[author]?.role ?? 'creator';

    const approvedCtx = approvedSealingContextByRun.get(runId);
    const composedSeal = composeApprovedSealingScript(
      approvedCtx?.snapshotBefore,
      approvedCtx?.acts,
      snapshotBefore,
      compiledActs,
    );

    const sealAct = compiledActs[0];
    const allGroups = collectStationGroups(state.rooms);
    const outboxGroup = outMeta.fallbackResolution.group;
    const outboxRoomKey = outboxGroup ? `${outboxGroup.ru}_${outboxGroup.rv}` : undefined;
    const outboxGroupKey = outboxGroup?.groupKey ?? undefined;

    const authorAgBefore = snapshotBefore.agents[author];
    const authorGroup =
      (authorAgBefore?.groupKey
        ? allGroups.find((g) => g.groupKey === authorAgBefore.groupKey)
        : undefined) ??
      resolveStationByCapability(
        authorRole === 'orchestrator'
          ? 'command'
          : authorRole === 'strategist'
            ? 'pitch_board'
            : authorRole === 'auditor'
              ? 'qa_review'
              : 'workstation',
        state.rooms,
        allGroups,
      ).group;
    const authorStationLabel =
      authorGroup?.subKey === 'cmd'
        ? 'Command Desk'
        : authorGroup?.subKey === 'board'
          ? 'Pitch Whiteboard'
          : authorGroup?.subKey === 'holo'
            ? 'Holo Roundtable'
            : authorGroup?.subKey === 'arcade'
              ? 'Fuzz Rig'
              : `${ROLES_SPEC[authorRole]?.name ?? 'Author'} Desk`;

    const owningSquadId = state.threadsById[runId]?.squadId ?? state.teamId;
    const safeOutputProvenance = normalizeRuntimeProvenance(ev.provenance);
    const record: ArchivedOutputEntry = {
      id: outId,
      threadId: runId,
      squadId: owningSquadId,
      number: outNum,
      title: outTitle,
      summary: ev.summary ?? `Sealed OUTPUT #${outNum} at ${destLabel}.`,
      markdownBody:
        ev.markdownBody ??
        `### OUTPUT #${outNum}: ${outTitle}\n- **Archive Station**: ${destLabel}`,
      authorId: author,
      role: authorRole,
      qaVerified: ev.qaVerified ?? true,
      archivedAt: ev.ts,
      destinationLabel: destLabel,
      degradedFallback: isDegraded,
      pr: ev.pr,
      fieldReportPath: ev.fieldReportPath ?? ev.fieldReport,
      sourceRunId: runId,
      sourceThreadEntryId: entryId,
      sourceEventId: ev.eventId,
      provenanceStationLabel: `${authorStationLabel} -> ${sealAct?.station.label ?? destLabel}`,
      ...(safeOutputProvenance ? { provenance: safeOutputProvenance } : {}),
      outboxRoomKey,
      outboxGroupKey,
      authorStationGroupKey: authorGroup?.groupKey,
      snapshotBeforeSeal: composedSeal.snapshotBeforeSeal,
      sealingActScript: composedSeal.sealingActScript,
    };

    return { record, outNum, outId, destLabel, sealAct };
  }

  function collectActiveLiveRigObstacles(
    liveProps: readonly EphemeralStageProp[],
  ): WorldObstacleRect[] {
    const rects = [...getObstacleRectsFromEphemeralProps(liveProps)];
    const seenIds = new Set(liveProps.map((prop) => prop.id));
    for (const beats of liveActorQueues.values()) {
      for (const b of beats) {
        const plan = b.act.ephemeralRigPlan;
        if (plan && !seenIds.has(plan.id)) {
          seenIds.add(plan.id);
          rects.push(plan.footprint);
        }
      }
    }
    return rects;
  }

  function buildInitialLiveRigProp(plan: EphemeralStagePropPlan): EphemeralStageProp {
    return {
      id: plan.id,
      kind: plan.kind,
      u: plan.u,
      v: plan.v,
      roomKey: plan.roomKey,
      participantAgentIds: [...plan.participantAgentIds],
      footprint: { ...plan.footprint },
      approaches: plan.approaches.map((a) => ({ agentId: a.agentId, uv: { ...a.uv } })),
      phase: 'materialize',
      phaseProgress: 0.01,
      ...(plan.verdict ? { verdict: plan.verdict } : {}),
    };
  }

  function collectActiveRigIdsFromQueues(): Set<string> {
    const ids = new Set<string>();
    for (const beats of liveActorQueues.values()) {
      for (const b of beats) {
        if (b.act.ephemeralRigPlan) {
          ids.add(b.act.ephemeralRigPlan.id);
        }
      }
    }
    return ids;
  }

  function collectReservedLiveStationState(
    excludeActorId: AgentId,
    activeIds: readonly AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
  ): {
    stationKeys: Set<string>;
    chairSlots: Set<string>;
    targetUVs: WorldUV[];
  } {
    const stationKeys = new Set<string>();
    const chairSlots = new Set<string>();
    const targetUVs: WorldUV[] = [];

    for (const id of activeIds) {
      if (id === excludeActorId) continue;
      const ag = agentsMap[id];
      if (!ag) continue;
      if (ag.stationKey) stationKeys.add(ag.stationKey);
      if (ag.chairSlot) chairSlots.add(ag.chairSlot);
      if (ag.targetStation) {
        if (ag.targetStation.chairSlot) chairSlots.add(ag.targetStation.chairSlot);
        targetUVs.push({ u: ag.targetStation.u, v: ag.targetStation.v });
      }
    }

    for (const [otherId, beats] of liveActorQueues.entries()) {
      if (otherId === excludeActorId) continue;
      for (const b of beats) {
        if (b.act.endStationKey) stationKeys.add(b.act.endStationKey);
        if (b.act.endChairSlot) chairSlots.add(b.act.endChairSlot);
        targetUVs.push({ u: b.act.endUV.u, v: b.act.endUV.v });
      }
    }

    return { stationKeys, chairSlots, targetUVs };
  }

  function hasLiveStationReservationConflict(
    act: ChoreographyAct,
    actorId: AgentId,
    activeIds: readonly AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
  ): boolean {
    const reserved = collectReservedLiveStationState(actorId, activeIds, agentsMap);
    if (act.endStationKey && reserved.stationKeys.has(act.endStationKey)) return true;
    if (act.endChairSlot && reserved.chairSlots.has(act.endChairSlot)) return true;
    if (
      act.endStationKey &&
      reserved.targetUVs.some(
        (uv) => Math.hypot(uv.u - act.endUV.u, uv.v - act.endUV.v) < 0.12,
      )
    ) {
      return true;
    }
    return false;
  }

  function resetAgentOutOfRelayingStateMut(
    ag: AgentRuntimeState | undefined,
    fallbackPose: AgentRuntimeState['pose'],
    nextStatus: string,
    nextActivity: string,
  ) {
    if (!ag || ag.status === 'NEEDS YOU' || ag.targetStation?.status === 'NEEDS YOU') return;
    ag.path = [];
    ag.targetStation = null;
    ag.pose = fallbackPose !== 'walk' ? fallbackPose : 'stand_tablet';
    ag.status = nextStatus;
    ag.activity = nextActivity;
  }

  function scheduleLiveDossierHandoffMut(opts: {
    runId: string;
    entryId: string;
    ev: Extract<RuntimeEvent, { event: 'dossier.relayed' }>;
    compiledActs: readonly ChoreographyAct[];
    fromAgentId: AgentId;
    toAgentId: AgentId;
    state: WorkspaceState;
    nextActiveIds: AgentId[];
    nextAgents: Record<AgentId, AgentRuntimeState>;
    nextGate: PendingApprovalGate | null;
    nextCarriedByAgent: Partial<Record<AgentId, AgentCarriedAttachment>>;
    nextThread: ThreadEntry[];
    nextRetained: Record<string, ThreadEntry[]>;
    nextLiveEphemeralProps: EphemeralStageProp[];
  }): {
    nextThread: ThreadEntry[];
    nextRetained: Record<string, ThreadEntry[]>;
    nextLiveEphemeralProps: EphemeralStageProp[];
    fxToSpawn: { agentId: AgentId; payload: FloatingFxPayload } | null;
  } {
    const {
      runId,
      entryId,
      ev,
      compiledActs,
      fromAgentId,
      toAgentId,
      state,
      nextActiveIds,
      nextAgents,
      nextGate,
      nextCarriedByAgent,
    } = opts;
    let nextThread = opts.nextThread;
    let nextRetained = opts.nextRetained;
    let nextLiveEphemeralProps = opts.nextLiveEphemeralProps;
    let fxToSpawn: { agentId: AgentId; payload: FloatingFxPayload } | null = null;

    spatial.ensureAgentActiveMut(fromAgentId, nextActiveIds, nextAgents);
    spatial.ensureAgentActiveMut(toAgentId, nextActiveIds, nextAgents);
    const senderAg = nextAgents[fromAgentId];
    const tAg = nextAgents[toAgentId];
    if (!senderAg || !tAg) {
      return { nextThread, nextRetained, nextLiveEphemeralProps, fxToSpawn };
    }

    const handoffAct = compiledActs.find((a) => a.kind === 'dossier_handoff');
    const recipientApproachAct = compiledActs.find(
      (a) => a.actorId === toAgentId && a.kind === 'approach_walk',
    );
    const existingObs = collectActiveLiveRigObstacles(nextLiveEphemeralProps);
    const rigConflicts = Boolean(
      handoffAct?.ephemeralRigPlan &&
        existingObs.some((obs) =>
          doesRectsOverlap(obs, handoffAct.ephemeralRigPlan!.footprint, 0),
        ),
    );
    const effectiveHandoffAct =
      handoffAct && rigConflicts ? { ...handoffAct, ephemeralRigPlan: undefined } : handoffAct;
    const canScheduleRecipientApproach =
      recipientApproachAct !== undefined &&
      !recipientApproachAct.degradedInPlace &&
      !rigConflicts;
    const senderAwaitingGate =
      nextGate?.agentId === fromAgentId ||
      senderAg.status === 'NEEDS YOU' ||
      senderAg.targetStation?.status === 'NEEDS YOU';
    const recipientAwaitingGate =
      nextGate?.agentId === toAgentId ||
      tAg.status === 'NEEDS YOU' ||
      tAg.targetStation?.status === 'NEEDS YOU';
    const shouldWalkPhysically =
      !instantChoreographySnap &&
      !state.freeze &&
      effectiveHandoffAct !== undefined &&
      !effectiveHandoffAct.degradedInPlace &&
      !senderAwaitingGate &&
      !recipientAwaitingGate &&
      fromAgentId !== toAgentId &&
      (effectiveHandoffAct.waypoints.length >= 2 ||
        (canScheduleRecipientApproach && recipientApproachAct.waypoints.length >= 2) ||
        Boolean(effectiveHandoffAct.ephemeralRigPlan) ||
        Boolean(effectiveHandoffAct.smartTransfer?.instant));

    if (shouldWalkPhysically && effectiveHandoffAct) {
      const firstPt = effectiveHandoffAct.waypoints[0];
      senderAg.chairSlot = null;
      senderAg.path = [];
      senderAg.targetStation = null;
      senderAg.status = 'RELAYING DOSSIER';
      senderAg.activity = `Delivering ${ev.title ?? 'Dossier'} to ${AGENT_ROSTER[toAgentId].name}`;
      if (effectiveHandoffAct.waypoints.length >= 2) {
        senderAg.pose = 'walk';
        senderAg.walkPhase = 0;
        if (firstPt) {
          senderAg.facing = facingFromDelta(firstPt.u - senderAg.u, firstPt.v - senderAg.v);
        }
      } else {
        senderAg.pose = 'stand_tablet';
        senderAg.facing = facingFromDelta(tAg.u - senderAg.u, tAg.v - senderAg.v);
      }
      nextCarriedByAgent[fromAgentId] = effectiveHandoffAct.carriedProp
        ? {
            ...effectiveHandoffAct.carriedProp,
            ...(effectiveHandoffAct.carriedProp.carrierKind ? { carrierPhase: 'carry' } : {}),
          }
        : { kind: 'dossier_relay' };
      nextThread = nextThread.map((item) =>
        item.id === entryId ? { ...item, delivered: false } : item,
      );
      nextRetained = { ...nextRetained, [runId]: nextThread };
      replaceSupersededChoreoBeats(fromAgentId, nextCarriedByAgent);
      enqueueActorBeat(fromAgentId, {
        kind: 'dossier_handoff',
        runId,
        actorId: fromAgentId,
        recipientId: toAgentId,
        label: ev.title ?? 'Workflow Dossier',
        threadEntryId: entryId,
        pairGroupId: entryId,
        sourceEvent: ev,
        act: effectiveHandoffAct,
        elapsedMs: 0,
        durationMs: 1400,
        handoffDelivered: false,
      });

      if (canScheduleRecipientApproach) {
        replaceSupersededChoreoBeats(toAgentId, nextCarriedByAgent);
        tAg.chairSlot = null;
        tAg.path = [];
        tAg.targetStation = null;
        if (recipientApproachAct.waypoints.length >= 2) {
          const recNext = recipientApproachAct.waypoints[1] ?? recipientApproachAct.waypoints[0];
          tAg.pose = 'walk';
          tAg.walkPhase = 0;
          tAg.status = 'WALKING';
          tAg.activity = recipientApproachAct.endActivity ?? 'Approaching collaboration spot';
          if (recNext) {
            tAg.facing = facingFromDelta(recNext.u - tAg.u, recNext.v - tAg.v);
          }
        } else if (recipientApproachAct.endFacing) {
          tAg.facing = recipientApproachAct.endFacing;
        }
        enqueueActorBeat(toAgentId, {
          kind: 'choreo_beat',
          actorId: toAgentId,
          pairGroupId: entryId,
          walkFraction: recipientApproachAct.waypoints.length >= 2 ? 0.52 : 0,
          protectPartnerReceipt: true,
          act: recipientApproachAct,
          elapsedMs: 0,
          durationMs: 1400,
        });
      }

      if (effectiveHandoffAct.ephemeralRigPlan) {
        if (
          !nextLiveEphemeralProps.some(
            (p) => p.id === effectiveHandoffAct.ephemeralRigPlan!.id,
          )
        ) {
          nextLiveEphemeralProps = [
            ...nextLiveEphemeralProps,
            buildInitialLiveRigProp(effectiveHandoffAct.ephemeralRigPlan),
          ];
        }
      }
      enqueueLiveCalloutFromActs(
        recipientApproachAct ? [effectiveHandoffAct, recipientApproachAct] : [effectiveHandoffAct],
        nextGate,
        nextAgents,
        state.teamId,
        ev.durationMs,
      );
      ensureAnimationLoop();
      return { nextThread, nextRetained, nextLiveEphemeralProps, fxToSpawn };
    }

    const applied = applyDossierReceiptMut(
      tAg,
      fromAgentId,
      ev.title ?? 'Dossier',
      nextGate,
    );
    delete nextCarriedByAgent[fromAgentId];
    if (senderAg.status === 'RELAYING DOSSIER' || senderAg.status === 'HANDOFF') {
      resetAgentOutOfRelayingStateMut(
        senderAg,
        effectiveHandoffAct?.endPose ?? 'stand_tablet',
        effectiveHandoffAct?.endStatus &&
          effectiveHandoffAct.endStatus !== 'RELAYING DOSSIER' &&
          effectiveHandoffAct.endStatus !== 'HANDOFF'
          ? effectiveHandoffAct.endStatus
          : 'READY',
        effectiveHandoffAct?.endActivity ?? `Delivered ${ev.title ?? 'Dossier'}`,
      );
    }
    if (applied) {
      nextThread = nextThread.map((item) =>
        item.id === entryId ? { ...item, delivered: true } : item,
      );
      nextRetained = { ...nextRetained, [runId]: nextThread };
      if (!silentChoreography && !instantChoreographySnap) {
        fxToSpawn = {
          agentId: toAgentId,
          payload: { icon: 'proto_handoff', text: 'DOSSIER RECEIVED' },
        };
      }
    }
    return { nextThread, nextRetained, nextLiveEphemeralProps, fxToSpawn };
  }

  function tryScheduleLiveComposedStationActMut(opts: {
    actorId: AgentId;
    compiledActs: readonly ChoreographyAct[];
    isCompletedTaskUpdate: boolean;
    evTitle?: string;
    state: WorkspaceState;
    nextActiveIds: AgentId[];
    nextAgents: Record<AgentId, AgentRuntimeState>;
    nextGate: PendingApprovalGate | null;
    nextCarriedByAgent: Partial<Record<AgentId, AgentCarriedAttachment>>;
    nextLiveEphemeralProps: EphemeralStageProp[];
  }): { handled: boolean; nextLiveEphemeralProps: EphemeralStageProp[] } {
    const {
      actorId,
      compiledActs,
      isCompletedTaskUpdate,
      evTitle,
      state,
      nextActiveIds,
      nextAgents,
      nextGate,
      nextCarriedByAgent,
    } = opts;
    let nextLiveEphemeralProps = opts.nextLiveEphemeralProps;

    if (instantChoreographySnap || state.freeze) {
      return { handled: false, nextLiveEphemeralProps };
    }

    const interactAct = compiledActs.find(
      (a) => a.actorId === actorId && a.kind === 'station_interact',
    );
    const walkAct = compiledActs.find(
      (a) => a.actorId === actorId && a.kind === 'approach_walk',
    );
    if (!interactAct || interactAct.degradedInPlace) {
      return { handled: false, nextLiveEphemeralProps };
    }

    const existingActor = nextAgents[actorId];
    const actorAwaitingGate =
      nextGate?.agentId === actorId ||
      existingActor?.status === 'NEEDS YOU' ||
      existingActor?.targetStation?.status === 'NEEDS YOU';
    if (actorAwaitingGate) {
      return { handled: true, nextLiveEphemeralProps };
    }

    const existingObs = collectActiveLiveRigObstacles(nextLiveEphemeralProps);
    if (interactAct.ephemeralRigPlan) {
      if (
        existingObs.some((obs) => doesRectsOverlap(obs, interactAct.ephemeralRigPlan!.footprint, 0))
      ) {
        return { handled: false, nextLiveEphemeralProps };
      }
    } else if (hasLiveStationReservationConflict(interactAct, actorId, nextActiveIds, nextAgents)) {
      return { handled: false, nextLiveEphemeralProps };
    }

    spatial.ensureAgentActiveMut(actorId, nextActiveIds, nextAgents);
    const ag = nextAgents[actorId];
    const combinedWaypoints =
      walkAct && walkAct.waypoints.length > 0 ? walkAct.waypoints : interactAct.waypoints;
    const composedAct: ChoreographyAct = {
      ...interactAct,
      waypoints: combinedWaypoints,
      ...(isCompletedTaskUpdate
        ? {
            endStatus: 'COMPLETED TASK',
            endActivity: evTitle ?? interactAct.endActivity,
          }
        : {}),
    };

    replaceSupersededChoreoBeats(actorId, nextCarriedByAgent);
    if (ag) {
      ag.chairSlot = null;
      ag.path = [];
      ag.targetStation = null;
      ag.bubble = null;
      if (composedAct.waypoints.length >= 2) {
        const nextPt = composedAct.waypoints[1] ?? composedAct.waypoints[0];
        ag.pose = 'walk';
        ag.walkPhase = 0;
        ag.stationKey = null;
        ag.groupKey = null;
        ag.status = 'WALKING';
        ag.activity = walkAct?.endActivity ?? `Moving to ${composedAct.station.label}`;
        if (nextPt) {
          ag.facing = facingFromDelta(nextPt.u - ag.u, nextPt.v - ag.v);
        }
      } else {
        ag.pose = composedAct.endPose;
        if (composedAct.endFacing) ag.facing = composedAct.endFacing;
        ag.stationKey = composedAct.endStationKey ?? null;
        ag.groupKey = composedAct.endGroupKey ?? null;
        ag.chairSlot = composedAct.endChairSlot ?? null;
        if (composedAct.endStatus) ag.status = composedAct.endStatus;
        if (composedAct.endActivity) ag.activity = composedAct.endActivity;
        ag.bubble = null;
      }
    }

    enqueueActorBeat(actorId, {
      kind: 'choreo_beat',
      actorId,
      walkFraction: composedAct.waypoints.length >= 2 ? 0.45 : 0,
      act: composedAct,
      elapsedMs: 0,
      durationMs: 1400,
    });

    if (composedAct.ephemeralRigPlan) {
      if (!nextLiveEphemeralProps.some((p) => p.id === composedAct.ephemeralRigPlan!.id)) {
        nextLiveEphemeralProps = [
          ...nextLiveEphemeralProps,
          buildInitialLiveRigProp(composedAct.ephemeralRigPlan),
        ];
      }
    }

    ensureAnimationLoop();
    return { handled: true, nextLiveEphemeralProps };
  }

  function enqueueActorBeat(actorId: AgentId, beat: LiveActorBeat) {
    const queue = liveActorQueues.get(actorId) ?? [];
    queue.push(beat);
    liveActorQueues.set(actorId, queue);
  }

  function cancelPairedBeatsForGroup(
    pairGroupId: string,
    excludeActorId: AgentId | undefined,
    carriedByAgent?: Partial<Record<AgentId, AgentCarriedAttachment>>,
    agentsMap?: Record<AgentId, AgentRuntimeState>,
  ) {
    for (const [otherId, beats] of Array.from(liveActorQueues.entries())) {
      if (otherId === excludeActorId) continue;
      let stoppedPairedBeat = false;
      const kept = beats.filter((b) => {
        const matches =
          b.kind !== 'outbox_seal' && b.pairGroupId !== undefined && b.pairGroupId === pairGroupId;
        if (matches) {
          stoppedPairedBeat = true;
          if (b.kind === 'dossier_handoff' && carriedByAgent) {
            delete carriedByAgent[otherId];
          }
        }
        return !matches;
      });
      if (stoppedPairedBeat && agentsMap?.[otherId]) {
        const otherAg = agentsMap[otherId];
        if (otherAg.pose === 'walk' && otherAg.status !== 'NEEDS YOU') {
          otherAg.pose = 'stand_tablet';
          otherAg.path = [];
        }
      }
      if (kept.length === 0) {
        liveActorQueues.delete(otherId);
      } else if (kept.length !== beats.length) {
        liveActorQueues.set(otherId, kept);
      }
    }
  }

  function replaceSupersededChoreoBeats(
    actorId: AgentId,
    carriedByAgent?: Partial<Record<AgentId, AgentCarriedAttachment>>,
  ) {
    const existing = liveActorQueues.get(actorId);
    if (!existing) return;
    const droppedGroups = new Set<string>();
    const kept = existing.filter((b) => {
      if (b.kind === 'choreo_beat') {
        if (b.pairGroupId) droppedGroups.add(b.pairGroupId);
        return false;
      }
      return true;
    });
    if (kept.length === 0) {
      liveActorQueues.delete(actorId);
    } else {
      liveActorQueues.set(actorId, kept);
    }
    for (const groupId of droppedGroups) {
      cancelPairedBeatsForGroup(groupId, actorId, carriedByAgent);
    }
  }

  function takeActorOutboxSealsAndClearQueue(
    actorId: AgentId,
  ): Array<Extract<LiveActorBeat, { kind: 'outbox_seal' }>> {
    const existing = liveActorQueues.get(actorId);
    const outboxSeals = existing
      ? existing.filter((b): b is Extract<LiveActorBeat, { kind: 'outbox_seal' }> => b.kind === 'outbox_seal')
      : [];
    liveActorQueues.delete(actorId);
    return outboxSeals;
  }

  function flushSupersededRelayEntries(entries: ThreadEntry[]): ThreadEntry[] {
    if (relayThreadEntryMap.size === 0) return entries;
    const pendingThreadIds = new Set(relayThreadEntryMap.values());
    relayThreadEntryMap.clear();
    return entries.map((item) =>
      pendingThreadIds.has(item.id) && item.delivered !== true
        ? { ...item, delivered: true }
        : item,
    );
  }

  function applyDossierReceiptMut(
    recipientAg: AgentRuntimeState | undefined,
    fromAgentId: AgentId,
    label: string,
    pendingGate: PendingApprovalGate | null,
  ): boolean {
    if (!recipientAg) return false;
    const recipientAwaitingGate =
      pendingGate?.agentId === recipientAg.id ||
      recipientAg.status === 'NEEDS YOU' ||
      recipientAg.targetStation?.status === 'NEEDS YOU';
    if (recipientAwaitingGate) {
      return false;
    }
    recipientAg.bubble = null;
    recipientAg.status = 'RECEIVED DOSSIER';
    recipientAg.activity = `Received ${label} from ${AGENT_ROSTER[fromAgentId].name}`;
    for (let i = liveCalloutTracks.length - 1; i >= 0; i--) {
      if (liveCalloutTracks[i].callout.speakerId === recipientAg.id) {
        liveCalloutTracks.splice(i, 1);
      }
    }
    liveCalloutTracks.push({
      callout: {
        id: `receipt_${recipientAg.id}_${fromAgentId}`,
        cueId: `receipt_${recipientAg.id}`,
        speakerId: recipientAg.id,
        listenerId: fromAgentId,
        mode: 'co_room',
        mood: 'focus',
        text: `Received ${label} from ${AGENT_ROSTER[fromAgentId].name}.`,
        progress: 0.05,
      },
      teamId: stateAccess.getState().teamId,
      elapsedMs: 0,
      startMs: 0,
      endMs: 1400 + CALLOUT_EXPIRY_TAIL_MS,
    });
    return true;
  }

  function sealManualOutputRelay(opts: {
    state: WorkspaceState;
    authorId: AgentId;
    label: string;
    rooms: readonly RoomModuleInstance[];
    loadouts: Record<AgentId, AgentLoadout>;
    prevOutputCount: number;
    prevOutputs: ArchivedOutputEntry[];
    prevThreadEntries: ThreadEntry[];
  }) {
    const { outNum, outId } = reserveOutputIdentity(opts.state);
    const nextOutputCount = opts.prevOutputCount + 1;
    const outMeta = spatial.resolveOutboxMeta(opts.rooms);
    const authorRole = opts.loadouts[opts.authorId]?.role ?? 'creator';
    const sealedTitle = `${AGENT_ROSTER[opts.authorId].name} Verified Output`;
    const newOutEntry: ArchivedOutputEntry = {
      id: outId,
      squadId: opts.state.teamId,
      number: outNum,
      title: sealedTitle,
      summary: `Sealed ${opts.label} at ${outMeta.destinationLabel}.`,
      markdownBody: [
        `### OUTPUT #${outNum}: ${sealedTitle}`,
        `Prepared by **${AGENT_ROSTER[opts.authorId].name}** (*${ROLES_SPEC[authorRole].name}*) and sealed into the workspace archive.`,
        `- **Archive Station**: ${outMeta.destinationLabel}`,
      ].join('\n'),
      authorId: opts.authorId,
      role: authorRole,
      qaVerified: true,
      archivedAt: '2026-12-02T09:42:00Z',
      destinationLabel: outMeta.destinationLabel,
      degradedFallback: outMeta.degradedFallback,
    };
    const nextArchivedOutputs = [newOutEntry, ...opts.prevOutputs];
    const archThreadEntry: ThreadEntry = {
      id: `thread_${++threadSeq}`,
      squadId: opts.state.teamId,
      ts: '2026-12-02T09:42:00Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T09:42:00Z',
      endedAt: '2026-12-02T09:42:00Z',
      ingestSeq: ++ingestSeq,
      runId: 'manual',
      eventType: 'output.archived',
      title: `OUTPUT #${outNum} Sealed`,
      summary: `Archived ${sealedTitle} at ${outMeta.destinationLabel}.`,
      fromAgentId: opts.authorId,
      role: authorRole,
    };
    return {
      nextOutputCount,
      nextArchivedOutputs,
      nextSelectedOutputId: outId,
      nextThreadEntries: [...opts.prevThreadEntries, archThreadEntry],
      toastText: `Sealed OUTPUT #${outNum} at ${outMeta.destinationLabel}`,
    };
  }

  function syncBoundLiveThreadPatch(opts: {
    state: WorkspaceState;
    runId: string;
    entries: ThreadEntry[];
    outputs: ArchivedOutputEntry[];
    status: WorkflowRunStatus;
    title?: string | null;
    agentIds?: AgentId[];
    loadouts?: Record<AgentId, AgentLoadout>;
  }): Partial<
    Pick<
      WorkspaceState,
      | 'threadsById'
      | 'threadIdsBySquad'
      | 'activeLiveThreadId'
      | 'displayedThreadId'
      | 'lastViewedThreadBySquad'
      | 'spliceMode'
      | 'pickerTarget'
      | 'manageTeamModalOpen'
    >
  > {
    const { state, runId, entries, outputs, status, title, loadouts } = opts;
    const existing = state.threadsById[runId];
    const squadId = existing?.squadId ?? state.teamId;
    const derivedCast = deriveThreadParticipantCast(entries);
    const mergedCast = new Set<AgentId>([
      ...(existing?.participantAgentIds ?? []),
      ...derivedCast,
    ]);
    const participantAgentIds = AGENT_ORDER.filter((id) => mergedCast.has(id));
    const lockedRooms =
      existing?.lockedRooms ?? state.rooms.map((r) => ({ ...r }));
    const participantLoadouts =
      existing?.participantLoadouts ?? spatial.cloneLoadouts(loadouts ?? state.agentLoadouts);

    const runOutputs = outputs.filter(
      (o) => o.threadId === runId || o.sourceRunId === runId,
    );
    const firstSnapshot = entries[0]?.snapshotBefore;
    const initialSnapshot =
      existing?.initialSnapshot ??
      (firstSnapshot
        ? projectCastFilteredSnapshot(firstSnapshot, participantAgentIds)
        : undefined);

    const dag = buildLiveThreadDagFromEntries({
      runId,
      entries,
      participantLoadouts,
      observations: lifecycleObservationsByRun.get(runId),
      existingDag: existing?.dag,
    });

    const updatedThread: StudioThread = {
      threadId: runId,
      squadId,
      origin: existing?.origin ?? 'live',
      title: title ?? existing?.title ?? state.activeRunTitle ?? 'Live Sprint Run',
      subtitle:
        existing?.origin === 'recorded'
          ? existing.subtitle
          : `${participantAgentIds.length} ${participantAgentIds.length === 1 ? 'Agent' : 'Agents'} · Live Run`,
      status,
      lockedRooms,
      participantLoadouts,
      participantAgentIds,
      entries: entries.map((e) => ({
        ...e,
        threadId: e.threadId ?? runId,
        squadId: e.squadId ?? squadId,
        dagBlockId: e.dagBlockId ?? e.id,
      })),
      archivedOutputs: runOutputs,
      initialSnapshot,
      issueNumber: existing?.issueNumber,
      prNumber: existing?.prNumber,
      ...(dag ? { dag } : {}),
    };

    const nextThreadsById = {
      ...state.threadsById,
      [runId]: updatedThread,
    };
    const existingSquadIds = state.threadIdsBySquad[squadId] ?? [];
    const nextThreadIdsBySquad = existingSquadIds.includes(runId)
      ? state.threadIdsBySquad
      : {
          ...state.threadIdsBySquad,
          [squadId]: [runId, ...existingSquadIds],
        };

    const userOnLiveSlot =
      state.displayedSquadId === state.teamId &&
      !state.replaySession &&
      (state.displayedThreadId === null ||
        state.displayedThreadId === state.activeLiveThreadId ||
        state.displayedThreadId === runId);

    return {
      threadsById: nextThreadsById,
      threadIdsBySquad: nextThreadIdsBySquad,
      activeLiveThreadId: runId,
      displayedThreadId: userOnLiveSlot ? runId : state.displayedThreadId,
      lastViewedThreadBySquad: userOnLiveSlot
        ? { ...state.lastViewedThreadBySquad, [state.teamId]: runId }
        : state.lastViewedThreadBySquad,
      ...(userOnLiveSlot
        ? {
            spliceMode: false,
            pickerTarget: null,
            manageTeamModalOpen: false,
          }
        : {}),
    };
  }

  function restorePreReplayLoadoutsInternal(opts: { silentToast?: boolean } = {}) {
    const state = stateAccess.getState();
    if (!preReplaySnapshot) {
      if (state.factoryReplayActive) {
        stateAccess.commit({ factoryReplayActive: false });
      }
      return;
    }
    const restoredLoadouts = spatial.cloneLoadouts(preReplaySnapshot.loadouts);
    const restoredActiveIds = [...preReplaySnapshot.activeAgentIds];
    const restoredSelected = restoredActiveIds.includes(state.selectedAgentId)
      ? state.selectedAgentId
      : restoredActiveIds.includes(preReplaySnapshot.selectedAgentId)
        ? preReplaySnapshot.selectedAgentId
        : restoredActiveIds[0];
    const restoredMention =
      state.commandMention === 'squad'
        ? 'squad'
        : restoredActiveIds.includes(state.commandMention)
          ? state.commandMention
          : restoredSelected;
    const restoredAgents = spatial.assignAgentsForLayout(
      state.rooms,
      restoredActiveIds,
      state.agents,
      true,
    );
    preReplaySnapshot = null;

    stateAccess.commit({
      activeAgentIds: restoredActiveIds,
      agentLoadouts: restoredLoadouts,
      agents: restoredAgents,
      selectedAgentId: restoredSelected,
      commandMention: restoredMention,
      factoryReplayActive: false,
    });

    if (!opts.silentToast) {
      chrome.showToast(
        { kind: 'icon', icon: 'ui_swap' },
        'Restored default Studio Loadouts across active Squad',
      );
    }
  }

  function applyFactorySprintLoadoutOverride() {
    const state = stateAccess.getState();
    if (!state.factoryReplayActive || !preReplaySnapshot) {
      preReplaySnapshot = {
        loadouts: spatial.cloneLoadouts(state.agentLoadouts),
        activeAgentIds: [...state.activeAgentIds],
        selectedAgentId: state.selectedAgentId,
      };
    }

    const nextActive = [...state.activeAgentIds];
    for (const reqId of FACTORY_SPRINT_AGENT_IDS) {
      if (!nextActive.includes(reqId)) {
        nextActive.push(reqId);
      }
    }

    const nextLoadouts = spatial.cloneLoadouts(state.agentLoadouts);
    for (const reqId of FACTORY_SPRINT_AGENT_IDS) {
      nextLoadouts[reqId] = { ...FACTORY_SPRINT_LOADOUTS[reqId] };
    }

    const nextAgents = spatial.assignAgentsForLayout(state.rooms, nextActive, state.agents, true);

    stateAccess.setStateSilent({
      activeAgentIds: nextActive,
      agentLoadouts: nextLoadouts,
      agents: nextAgents,
      factoryReplayActive: true,
    });
  }

  function consumePreReplayLoadouts(): Record<AgentId, AgentLoadout> {
    const state = stateAccess.getState();
    const restoredLoadouts =
      state.factoryReplayActive && preReplaySnapshot
        ? spatial.cloneLoadouts(preReplaySnapshot.loadouts)
        : state.agentLoadouts;
    preReplaySnapshot = null;
    return restoredLoadouts;
  }

  function handleRuntimeEvent(ev: RuntimeEvent) {
    if (stateAccess.isDisposed()) return;
    const state = stateAccess.getState();
    const runId = ev.runId ?? 'run_live';
    const owningSquadId = state.threadsById[runId]?.squadId ?? state.teamId;
    const fromAgentId = isValidAgentId(ev.from) ? ev.from : undefined;
    const toAgentId = isValidAgentId(ev.to) ? ev.to : undefined;
    const primaryActor = ev.agentId ?? toAgentId ?? fromAgentId;
    const qaTargetId =
      ev.event === 'qa.completed' && isValidAgentId(ev.targetAgentId)
        ? ev.targetAgentId
        : undefined;
    const explicitSet = new Set<AgentId>();
    if (fromAgentId) explicitSet.add(fromAgentId);
    if (toAgentId) explicitSet.add(toAgentId);
    if (isValidAgentId(ev.agentId)) explicitSet.add(ev.agentId);
    if (qaTargetId) explicitSet.add(qaTargetId);
    const explicitAgentIds = AGENT_ORDER.filter((id) => explicitSet.has(id));

    const isStaleOtherRun = Boolean(
      activeRunId && ev.event !== 'run.started' && runId !== activeRunId,
    );
    const retainedForRun = state.retainedThreadsByRun[runId] ?? [];
    const targetJournal =
      ev.event === 'run.started'
        ? state.threadEntries.some((item) => item.eventId === ev.eventId && item.runId === runId)
          ? state.threadEntries
          : retainedForRun
        : isStaleOtherRun
          ? retainedForRun
          : state.threadEntries;

    let matchedIdx = ev.eventId
      ? targetJournal.findIndex((item) => item.eventId === ev.eventId && item.runId === runId)
      : -1;
    let matchedInRetainedOnly = false;
    let matchedEntry = matchedIdx >= 0 ? targetJournal[matchedIdx] : null;
    if (!matchedEntry && ev.eventId && !isStaleOtherRun && ev.event !== 'run.started') {
      const retainedIdx = retainedForRun.findIndex(
        (item) => item.eventId === ev.eventId && item.runId === runId,
      );
      if (retainedIdx >= 0) {
        matchedEntry = retainedForRun[retainedIdx];
        matchedIdx = retainedIdx;
        matchedInRetainedOnly = true;
      }
    }
    const isStartLifecycle = ev.lifecycle === 'started';
    const effectiveLifecycle = isStartLifecycle ? 'started' : 'completed';

    let runObsMap = lifecycleObservationsByRun.get(runId);
    if (!runObsMap) {
      runObsMap = new Map();
      lifecycleObservationsByRun.set(runId, runObsMap);
    }
    const existingObsPair = ev.eventId ? runObsMap.get(ev.eventId) : undefined;

    // Strict idempotency across (runId, eventId, lifecycle) observations AND thread journal
    if (existingObsPair?.[effectiveLifecycle]) {
      return;
    }
    if (matchedEntry) {
      if (matchedEntry.lifecycle === 'completed' && !isStartLifecycle) {
        return;
      }
      if (matchedEntry.lifecycle === 'started' && isStartLifecycle) {
        return;
      }
    }

    const obsRecord: LifecycleObservation = {
      threadId: runId,
      runId,
      eventId: ev.eventId ?? `${ev.event}::${ingestSeq + 1}`,
      lifecycle: effectiveLifecycle,
      ts: ev.ts,
      startedAt: ev.startedAt,
      endedAt: ev.endedAt,
      durationMs: ev.durationMs,
      eventType: ev.event,
    };

    // Out-of-order started arriving AFTER completed: enrich bounds idempotently without re-dispatching
    if (isStartLifecycle && (existingObsPair?.completed || matchedEntry?.lifecycle === 'completed')) {
      if (ev.eventId) {
        runObsMap.set(ev.eventId, {
          ...existingObsPair,
          started: obsRecord,
        });
      }
      if (matchedEntry) {
        const candidateStart = ev.startedAt ?? ev.ts;
        const candidateStartMs = parseLiveUtcMs(candidateStart);
        const curStartMs = parseLiveUtcMs(matchedEntry.startedAt);
        const curEndMs = parseLiveUtcMs(matchedEntry.endedAt ?? matchedEntry.ts);
        if (
          candidateStartMs !== null &&
          curEndMs !== null &&
          candidateStartMs <= curEndMs &&
          (curStartMs === null || candidateStartMs < curStartMs)
        ) {
          const nextDurationMs = resolveValidatedDurationMs(
            ev.durationMs,
            candidateStart,
            matchedEntry.endedAt ?? matchedEntry.ts,
          );
          const patchedEntry: ThreadEntry = {
            ...matchedEntry,
            startedAt: candidateStart,
            durationMs: nextDurationMs,
            dagBlockId: matchedEntry.dagBlockId ?? matchedEntry.id,
          };
          const baseList =
            isStaleOtherRun || matchedInRetainedOnly ? retainedForRun : state.threadEntries;
          const updatedList = baseList.map((item, idx) =>
            idx === matchedIdx ? patchedEntry : item,
          );
          const nextRetainedMap = {
            ...state.retainedThreadsByRun,
            [runId]: updatedList,
          };
          const existingThreadObj = state.threadsById[runId];
          const updatedDag = existingThreadObj
            ? buildLiveThreadDagFromEntries({
                runId,
                entries: updatedList,
                participantLoadouts: existingThreadObj.participantLoadouts,
                observations: runObsMap,
                existingDag: existingThreadObj.dag,
              })
            : undefined;
          stateAccess.commit({
            ...(isStaleOtherRun || matchedInRetainedOnly ? {} : { threadEntries: updatedList }),
            retainedThreadsByRun: nextRetainedMap,
            ...(existingThreadObj
              ? {
                  threadsById: {
                    ...state.threadsById,
                    [runId]: {
                      ...existingThreadObj,
                      entries: updatedList,
                      ...(updatedDag ? { dag: updatedDag } : {}),
                    },
                  },
                }
              : {}),
          });
        }
      }
      return;
    }

    if (ev.eventId) {
      runObsMap.set(ev.eventId, {
        ...existingObsPair,
        [effectiveLifecycle]: obsRecord,
      });
    }

    const archiveInfo =
      ev.event === 'output.archived' ? collectArchiveDedupeKeys(runId, ev) : null;
    const isAlreadyHandledArchive = Boolean(
      archiveInfo && isArchiveAlreadySeen(archiveInfo.dedupeKeys),
    );
    if (isAlreadyHandledArchive && !(matchedEntry && !isStartLifecycle)) {
      return;
    }

    if (ev.outputKind && ev.outputKind !== 'audit_verdict') {
      lastOutputKindByRun.set(runId, ev.outputKind);
    }
    const eventWithPriorOutputKind: RuntimeEvent =
      ev.event === 'output.archived' && !ev.outputKind && lastOutputKindByRun.has(runId)
        ? { ...ev, priorOutputKind: lastOutputKindByRun.get(runId) }
        : ev;

    const snapshotBefore = buildStageSnapshotFromState(state);
    const compiledActs = compileChoreography(eventWithPriorOutputKind, snapshotBefore);
    const safeProvenance: RuntimeProvenance | undefined = normalizeRuntimeProvenance(ev.provenance);
    const liveStartedAtMs =
      matchedEntry?.liveStartedAtMs ??
      (effectiveLifecycle === 'started' ? Date.now() : undefined);
    const startedAt = matchedEntry
      ? matchedEntry.startedAt
      : ev.startedAt ?? ev.ts;
    const endedAt =
      effectiveLifecycle === 'completed' ? (ev.endedAt ?? ev.ts) : undefined;
    const durationMs =
      effectiveLifecycle === 'completed'
        ? resolveValidatedDurationMs(ev.durationMs, startedAt, endedAt)
        : undefined;

    let entryId: string;
    let nextThread: ThreadEntry[];
    let nextRetained = state.retainedThreadsByRun;

    if (ev.event === 'run.started' && !matchedEntry) {
      if (activeRunId && activeRunId !== runId && state.threadEntries.length > 0) {
        nextRetained = {
          ...nextRetained,
          [activeRunId]: state.threadEntries,
        };
      }
      clearNonSealingActorBeats();
      suspendedDossierDeliveries.length = 0;
      for (const key of Array.from(unarchivedApprovedGatesByRunAuthor.keys())) {
        if (key.startsWith(`${runId}::`)) {
          unarchivedApprovedGatesByRunAuthor.delete(key);
        }
      }
      relayThreadEntryMap.clear();
      entryId = `thread_${++threadSeq}`;
      const startEntry: ThreadEntry = {
        id: entryId,
        threadId: runId,
        squadId: owningSquadId,
        eventId: ev.eventId,
        ts: ev.ts,
        lifecycle: effectiveLifecycle,
        startedAt,
        liveStartedAtMs,
        endedAt,
        durationMs,
        ingestSeq: ++ingestSeq,
        runId,
        eventType: ev.event,
        title: ev.title ?? 'Workflow Event',
        summary: ev.summary ?? '',
        fromAgentId,
        toAgentId,
        explicitAgentIds,
        role: ev.role ?? (primaryActor ? state.agentLoadouts[primaryActor]?.role : undefined),
        mcp: undefined,
        verdict: undefined,
        auditEngine: undefined,
        pr: ev.pr,
        ...(safeProvenance ? { provenance: safeProvenance } : {}),
        snapshotBefore,
        actScript: compiledActs,
        dagBlockId: entryId,
      };
      nextThread = [startEntry];
      nextRetained = {
        ...nextRetained,
        [runId]: nextThread,
      };
    } else if (matchedEntry) {
      entryId = matchedEntry.id;
      const updatedEntry: ThreadEntry = {
        ...matchedEntry,
        ts: endedAt ?? ev.ts,
        lifecycle: 'completed',
        liveStartedAtMs,
        endedAt,
        durationMs,
        title: ev.title ?? matchedEntry.title,
        summary: ev.summary ?? matchedEntry.summary,
        verdict: ev.event === 'qa.completed' ? ev.verdict : matchedEntry.verdict,
        auditEngine: ev.event === 'qa.completed' ? ev.auditEngine : matchedEntry.auditEngine,
        explicitAgentIds: AGENT_ORDER.filter(
          (id) =>
            explicitSet.has(id) ||
            (matchedEntry.explicitAgentIds?.includes(id) ?? false),
        ),
        pr: ev.pr ?? matchedEntry.pr,
        delivered:
          ev.event === 'dossier.relayed'
            ? ev.to === 'archive'
              ? true
              : (ev.delivered ?? matchedEntry.delivered)
            : matchedEntry.delivered,
        ...((safeProvenance ?? matchedEntry.provenance)
          ? { provenance: safeProvenance ?? matchedEntry.provenance }
          : {}),
        snapshotBefore: matchedEntry.snapshotBefore ?? snapshotBefore,
        actScript:
          matchedEntry.actScript && matchedEntry.actScript.length > 0
            ? matchedEntry.actScript
            : compiledActs,
        dagBlockId: matchedEntry.dagBlockId ?? entryId,
      };
      const baseList = isStaleOtherRun || matchedInRetainedOnly ? retainedForRun : state.threadEntries;
      const updatedRunList = baseList.map((item, idx) =>
        idx === matchedIdx ? updatedEntry : item,
      );
      nextThread = isStaleOtherRun || matchedInRetainedOnly ? state.threadEntries : updatedRunList;
      nextRetained = {
        ...nextRetained,
        [runId]: updatedRunList,
      };
    } else {
      entryId = `thread_${++threadSeq}`;
      const newEntry: ThreadEntry = {
        id: entryId,
        threadId: runId,
        squadId: owningSquadId,
        eventId: ev.eventId,
        ts: endedAt ?? ev.ts,
        lifecycle: effectiveLifecycle,
        startedAt,
        liveStartedAtMs,
        endedAt,
        durationMs,
        ingestSeq: ++ingestSeq,
        runId,
        eventType: ev.event,
        title: ev.title ?? 'Workflow Event',
        summary: ev.summary ?? '',
        fromAgentId,
        toAgentId,
        explicitAgentIds,
        role: ev.role ?? (primaryActor ? state.agentLoadouts[primaryActor]?.role : undefined),
        mcp: 'mcp' in ev ? ev.mcp : undefined,
        verdict: ev.event === 'qa.completed' ? ev.verdict : undefined,
        auditEngine: ev.event === 'qa.completed' ? ev.auditEngine : undefined,
        pr: ev.pr,
        delivered:
          ev.event === 'dossier.relayed'
            ? ev.to === 'archive'
              ? true
              : (ev.delivered ?? !(!instantChoreographySnap && !state.freeze && autoAnimate))
            : undefined,
        ...(safeProvenance ? { provenance: safeProvenance } : {}),
        snapshotBefore,
        actScript: compiledActs,
        dagBlockId: entryId,
      };
      if (isStaleOtherRun) {
        nextThread = state.threadEntries;
        nextRetained = {
          ...nextRetained,
          [runId]: [...retainedForRun, newEntry],
        };
      } else {
        nextThread = [...state.threadEntries, newEntry];
        nextRetained = {
          ...nextRetained,
          [runId]: nextThread,
        };
      }
    }

    if (isStaleOtherRun) {
      const updatedRunList = nextRetained[runId] ?? retainedForRun;
      const existingStaleThread = state.threadsById[runId];
      if (ev.event === 'output.archived' && archiveInfo && !isAlreadyHandledArchive) {
        const author = ev.agentId ?? fromAgentId ?? 'miro';
        const outMeta = spatial.resolveOutboxMeta(state.rooms);
        const { record: lateArchived, outId } = buildArchivedOutputRecord({
          state,
          ev,
          runId,
          entryId,
          author,
          snapshotBefore,
          compiledActs,
          outMeta,
        });
        for (const k of archiveInfo.allKeys) {
          stagedArchiveKeys.delete(k);
          committedArchiveKeys.add(k);
        }
        const nextOutputsList = [
          lateArchived,
          ...state.archivedOutputs.filter((item) => item.id !== outId),
        ];
        const staleDag = existingStaleThread
          ? buildLiveThreadDagFromEntries({
              runId,
              entries: updatedRunList,
              participantLoadouts: existingStaleThread.participantLoadouts,
              observations: runObsMap,
              existingDag: existingStaleThread.dag,
            })
          : undefined;
        stateAccess.commit({
          retainedThreadsByRun: nextRetained,
          archivedOutputs: nextOutputsList,
          archivedOutputCount: state.archivedOutputCount + 1,
          ...(existingStaleThread
            ? {
                threadsById: {
                  ...state.threadsById,
                  [runId]: {
                    ...existingStaleThread,
                    entries: updatedRunList,
                    archivedOutputs: nextOutputsList.filter(
                      (o) => o.threadId === runId || o.sourceRunId === runId,
                    ),
                    ...(staleDag ? { dag: staleDag } : {}),
                  },
                },
              }
            : {}),
        });
      } else {
        const staleDag = existingStaleThread
          ? buildLiveThreadDagFromEntries({
              runId,
              entries: updatedRunList,
              participantLoadouts: existingStaleThread.participantLoadouts,
              observations: runObsMap,
              existingDag: existingStaleThread.dag,
            })
          : undefined;
        stateAccess.commit({
          retainedThreadsByRun: nextRetained,
          ...(existingStaleThread
            ? {
                threadsById: {
                  ...state.threadsById,
                  [runId]: {
                    ...existingStaleThread,
                    entries: updatedRunList,
                    ...(staleDag ? { dag: staleDag } : {}),
                  },
                },
              }
            : {}),
        });
      }
      return;
    }

    const nextActiveIds = [...state.activeAgentIds];
    const nextAgents = spatial.cloneAgents(state.agents);

    let nextStatus = state.workflowRunStatus;
    let nextRunTitle = state.activeRunTitle;
    let nextGate = state.pendingApprovalGate;
    let nextRelay = ev.event === 'run.started' ? null : state.activeDossierRelay;
    let nextFloatingFx = state.floatingFx;
    let nextOutputCount = state.archivedOutputCount;
    let nextOutputs = state.archivedOutputs;
    let nextSelectedOutId = state.selectedOutputId;
    let nextFallback = state.lastCapabilityFallback;
    let nextPropState = state.propState;
    let nextCarriedByAgent: Partial<Record<AgentId, AgentCarriedAttachment>> =
      ev.event === 'run.started' ? {} : { ...state.liveCarriedByAgent };
    let nextPostureRings: StagePostureRingState[] =
      ev.event === 'run.started' ? [] : [...state.livePostureRings];
    let nextAuditProbes: StageAuditProbeOverlay[] =
      ev.event === 'run.started' ? [] : [...state.liveAuditProbes];
    let nextLiveEphemeralProps: EphemeralStageProp[] =
      ev.event === 'run.started' ? [] : [...state.liveEphemeralProps];
    let nextLivePropOverrides: PropPresentationOverride[] =
      ev.event === 'run.started' ? [] : [...state.livePropPresentationOverrides];
    let nextLiveAgentPresentation: Partial<Record<AgentId, AgentChoreographyPresentation>> =
      ev.event === 'run.started' ? {} : { ...state.liveAgentPresentation };
    let nextLiveQaProbes: StageQaProbe[] =
      ev.event === 'run.started' ? [] : [...state.liveQaProbes];
    let nextLiveSmartTransfers: StageSmartTransfer[] =
      ev.event === 'run.started' ? [] : [...state.liveSmartTransfers];
    if (ev.event === 'run.started') {
      liveCalloutTracks.length = 0;
      liveVoiceTracks.length = 0;
      liveOutboxGlowRemainingMs = 0;
      for (const track of liveCelebrationTracks.splice(0, liveCelebrationTracks.length)) {
        restoreCelebrationTrackPosesMut(track, nextAgents, nextGate, state.teamId);
      }
      for (const [aid, saved] of celebrationBaselineByAgent.entries()) {
        const ag = nextAgents[aid];
        if (
          ag &&
          isCelebrationPose(ag.pose) &&
          nextGate?.agentId !== aid &&
          ag.status !== 'NEEDS YOU' &&
          ag.path.length === 0 &&
          ag.status !== 'WALKING'
        ) {
          ag.pose = saved.pose;
          ag.facing = saved.facing;
        }
      }
      celebrationBaselineByAgent.clear();
    }
    let nextViewedRunId = state.viewedThreadRunId;
    let gateUpdatedForReplay: { updated: boolean; gate: PendingApprovalGate | null } = {
      updated: false,
      gate: nextGate,
    };
    let fxToSpawn: { agentId: AgentId; payload: FloatingFxPayload } | null = null;
    let toastPayload: { icon: ToastIcon; text: string } | null = null;

    switch (ev.event) {
      case 'run.started': {
        activeRunId = runId;
        nextViewedRunId = null;
        nextStatus = 'running';
        nextGate = null;
        gateUpdatedForReplay = { updated: true, gate: null };
        nextRunTitle = ev.title ?? 'Workflow Run';
        const startActor = fromAgentId ?? (isValidAgentId(ev.agentId) ? ev.agentId : undefined);
        if (startActor) {
          const fb = spatial.routeWorkflowAgentMut(
            startActor,
            ev.station ?? 'command',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
            undefined,
            instantChoreographySnap,
          );
          if (fb) nextFallback = fb;
        }
        if (!instantChoreographySnap && !state.freeze && !silentChoreography) {
          enqueueLiveCalloutFromActs(
            compiledActs,
            nextGate,
            nextAgents,
            state.teamId,
            ev.durationMs,
          );
        }
        break;
      }

      case 'task.assigned': {
        nextStatus = 'running';
        const assignee = toAgentId ?? ev.agentId;
        if (assignee) {
          nextAuditProbes = nextAuditProbes.filter((p) => p.targetId !== assignee);
          nextLiveQaProbes = nextLiveQaProbes.filter((p) => p.targetId !== assignee);
          if (!instantChoreographySnap && !state.freeze && !silentChoreography) {
            enqueueLiveCalloutFromActs(
              compiledActs,
              nextGate,
              nextAgents,
              state.teamId,
              ev.durationMs,
            );
          }
          const scheduled = tryScheduleLiveComposedStationActMut({
            actorId: assignee,
            compiledActs,
            isCompletedTaskUpdate: Boolean(matchedEntry && !isStartLifecycle),
            evTitle: ev.title,
            state,
            nextActiveIds,
            nextAgents,
            nextGate,
            nextCarriedByAgent,
            nextLiveEphemeralProps,
          });
          nextLiveEphemeralProps = scheduled.nextLiveEphemeralProps;
          if (scheduled.handled) {
            break;
          }
          const fb = spatial.routeWorkflowAgentMut(
            assignee,
            ev.station ?? 'workstation',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
            undefined,
            instantChoreographySnap,
          );
          if (fb) nextFallback = fb;
          const ag = nextAgents[assignee];
          if (ag && instantChoreographySnap) {
            ag.status = isStartLifecycle ? 'EXECUTING' : 'COMPLETED TASK';
            ag.activity = ev.title ?? ag.activity;
          } else if (ag && matchedEntry && !isStartLifecycle) {
            ag.status = 'COMPLETED TASK';
            ag.activity = ev.title ?? ag.activity;
          }
        }
        break;
      }

      case 'tool.invoked': {
        const actor = ev.agentId ?? fromAgentId;
        if (actor) {
          if (ev.mcp && !silentChoreography && !instantChoreographySnap) {
            const modSpec = MCP_MODULES[ev.mcp];
            fxToSpawn = {
              agentId: actor,
              payload: { icon: modSpec.icon, text: modSpec.name },
            };
          }
          const scheduled = tryScheduleLiveComposedStationActMut({
            actorId: actor,
            compiledActs,
            isCompletedTaskUpdate: false,
            evTitle: ev.title,
            state,
            nextActiveIds,
            nextAgents,
            nextGate,
            nextCarriedByAgent,
            nextLiveEphemeralProps,
          });
          nextLiveEphemeralProps = scheduled.nextLiveEphemeralProps;
          if (scheduled.handled) {
            break;
          }
          const fb = spatial.routeWorkflowAgentMut(
            actor,
            ev.station ?? 'workstation',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
            undefined,
            instantChoreographySnap,
          );
          if (fb) nextFallback = fb;
        }
        break;
      }

      case 'dossier.relayed': {
        if (ev.to === 'archive') {
          if (fromAgentId) spatial.ensureAgentActiveMut(fromAgentId, nextActiveIds, nextAgents);
          break;
        }
        if (fromAgentId) spatial.ensureAgentActiveMut(fromAgentId, nextActiveIds, nextAgents);
        if (toAgentId) spatial.ensureAgentActiveMut(toAgentId, nextActiveIds, nextAgents);
        if (fromAgentId && toAgentId && nextAgents[fromAgentId] && nextAgents[toAgentId]) {
          const relayRes = scheduleLiveDossierHandoffMut({
            runId,
            entryId,
            ev,
            compiledActs,
            fromAgentId,
            toAgentId,
            state,
            nextActiveIds,
            nextAgents,
            nextGate,
            nextCarriedByAgent,
            nextThread,
            nextRetained,
            nextLiveEphemeralProps,
          });
          nextThread = relayRes.nextThread;
          nextRetained = relayRes.nextRetained;
          nextLiveEphemeralProps = relayRes.nextLiveEphemeralProps;
          if (relayRes.fxToSpawn) {
            fxToSpawn = relayRes.fxToSpawn;
          }
        }
        break;
      }

      case 'qa.completed': {
        const auditor = ev.agentId ?? fromAgentId;
        const rawTarget = isValidAgentId(ev.targetAgentId) ? ev.targetAgentId : undefined;
        const target =
          rawTarget &&
          rawTarget !== auditor &&
          nextActiveIds.includes(rawTarget) &&
          Boolean(nextAgents[rawTarget])
            ? rawTarget
            : undefined;
        if (auditor) {
          const rawVerdict: AuditVerdict | undefined =
            ev.verdict === 'PASS' || ev.verdict === 'REVISE' ? ev.verdict : undefined;
          const qaStatus =
            rawVerdict === 'REVISE'
              ? 'QA REVISE'
              : rawVerdict === 'PASS'
                ? 'QA PASS'
                : 'QA SCAN';
          const qaActivity =
            rawVerdict === 'REVISE'
              ? 'Flagged revision notes during over-the-shoulder scan'
              : rawVerdict === 'PASS'
                ? 'Stamped QA PASS after over-the-shoulder verification'
                : 'Scanning deliverable over-the-shoulder';
          const qaAct =
            compiledActs.find((a) => a.actorId === auditor && a.kind === 'qa_over_shoulder') ??
            compiledActs[0];
          const partnerAct =
            target && target !== auditor
              ? compiledActs.find((a) => a.actorId === target && a.kind === 'approach_walk')
              : undefined;
          const existingObs = collectActiveLiveRigObstacles(nextLiveEphemeralProps);
          const rigConflicts = Boolean(
            qaAct?.ephemeralRigPlan &&
              existingObs.some((obs) =>
                doesRectsOverlap(obs, qaAct.ephemeralRigPlan!.footprint, 0),
              ),
          );

          if (
            !instantChoreographySnap &&
            !state.freeze &&
            qaAct &&
            !qaAct.degradedInPlace &&
            !rigConflicts
          ) {
            spatial.ensureAgentActiveMut(auditor, nextActiveIds, nextAgents);
            if (target) {
              spatial.ensureAgentActiveMut(target, nextActiveIds, nextAgents);
            }
            nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== auditor);
            nextLiveQaProbes = nextLiveQaProbes.filter((p) => p.auditorId !== auditor);

            const audAg = nextAgents[auditor];
            const auditorAwaitingGate =
              nextGate?.agentId === auditor ||
              audAg?.status === 'NEEDS YOU' ||
              audAg?.targetStation?.status === 'NEEDS YOU';
            if (audAg && !auditorAwaitingGate) {
              replaceSupersededChoreoBeats(auditor, nextCarriedByAgent);
              audAg.chairSlot = null;
              audAg.path = [];
              audAg.targetStation = null;
              audAg.bubble = null;
              if (qaAct.waypoints.length >= 2) {
                const firstPt = qaAct.waypoints[1] ?? qaAct.waypoints[0];
                audAg.pose = 'walk';
                audAg.walkPhase = 0;
                audAg.status = 'WALKING';
                audAg.activity = 'Moving into QA verification position';
                if (firstPt) {
                  audAg.facing = facingFromDelta(firstPt.u - audAg.u, firstPt.v - audAg.v);
                }
              } else {
                audAg.pose = 'stand_tablet';
                audAg.facing = qaAct.endFacing ?? audAg.facing;
                audAg.status = qaAct.endStatus ?? qaStatus;
                audAg.activity = qaAct.endActivity ?? qaActivity;
                if (target && qaAct.qaProbePlan) {
                  if (qaAct.ephemeralRigPlan?.kind !== 'audit_spec_grid') {
                    nextAuditProbes = [
                      ...nextAuditProbes,
                      {
                        auditorId: auditor,
                        targetId: target,
                        verdict: rawVerdict ?? 'PASS',
                        fromUV: { ...qaAct.endUV },
                        toUV: { ...qaAct.qaProbePlan.targetUV },
                      },
                    ];
                  }
                  nextLiveQaProbes = [
                    ...nextLiveQaProbes,
                    {
                      id: qaAct.qaProbePlan.id,
                      ...(qaAct.qaProbePlan.runId ? { runId: qaAct.qaProbePlan.runId } : {}),
                      ...(qaAct.qaProbePlan.eventId ? { eventId: qaAct.qaProbePlan.eventId } : {}),
                      auditorId: auditor,
                      targetId: target,
                      ...(qaAct.qaProbePlan.verdict ? { verdict: qaAct.qaProbePlan.verdict } : {}),
                      orbUV: { ...qaAct.qaProbePlan.auditorUV },
                      orbZ: 72,
                      targetUV: { ...qaAct.qaProbePlan.targetUV },
                      targetZ: 56,
                      progress: 0.1,
                      ...(qaAct.qaProbePlan.remote ? { remote: true } : {}),
                    },
                  ];
                }
              }
              enqueueActorBeat(auditor, {
                kind: 'choreo_beat',
                actorId: auditor,
                pairGroupId: entryId,
                walkFraction: qaAct.waypoints.length >= 2 ? 0.38 : 0,
                act: qaAct,
                elapsedMs: 0,
                durationMs: 1400,
              });
            }

            if (
              partnerAct &&
              !partnerAct.degradedInPlace &&
              target &&
              target !== auditor &&
              nextAgents[target]
            ) {
              const targetAg = nextAgents[target];
              const targetAwaitingGate =
                nextGate?.agentId === target ||
                targetAg.status === 'NEEDS YOU' ||
                targetAg.targetStation?.status === 'NEEDS YOU';
              if (!targetAwaitingGate) {
                replaceSupersededChoreoBeats(target, nextCarriedByAgent);
                targetAg.chairSlot = null;
                targetAg.path = [];
                targetAg.targetStation = null;
                targetAg.bubble = null;
                if (partnerAct.waypoints.length >= 2) {
                  const firstTargetPt = partnerAct.waypoints[1] ?? partnerAct.waypoints[0];
                  targetAg.pose = 'walk';
                  targetAg.walkPhase = 0;
                  targetAg.status = 'WALKING';
                  targetAg.activity =
                    partnerAct.endActivity ?? 'Moving to collaborate on QA review';
                  if (firstTargetPt) {
                    targetAg.facing = facingFromDelta(
                      firstTargetPt.u - targetAg.u,
                      firstTargetPt.v - targetAg.v,
                    );
                  }
                } else {
                  targetAg.pose = partnerAct.endPose;
                  if (partnerAct.endFacing) targetAg.facing = partnerAct.endFacing;
                }
                enqueueActorBeat(target, {
                  kind: 'choreo_beat',
                  actorId: target,
                  pairGroupId: entryId,
                  walkFraction: partnerAct.waypoints.length >= 2 ? 0.38 : 0,
                  act: partnerAct,
                  elapsedMs: 0,
                  durationMs: 1400,
                });
              }
            }

            if (qaAct.ephemeralRigPlan) {
              if (!nextLiveEphemeralProps.some((p) => p.id === qaAct.ephemeralRigPlan!.id)) {
                nextLiveEphemeralProps = [
                  ...nextLiveEphemeralProps,
                  buildInitialLiveRigProp(qaAct.ephemeralRigPlan),
                ];
              }
            }
            if (!silentChoreography) {
              enqueueLiveCalloutFromActs([qaAct], nextGate, nextAgents, state.teamId, ev.durationMs);
            }

            ensureAnimationLoop();
            break;
          }

          if (!target) {
            nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== auditor);
            nextLiveQaProbes = nextLiveQaProbes.filter((p) => p.auditorId !== auditor);
            const audAg = nextAgents[auditor];
            if (audAg) {
              audAg.status = qaStatus;
              audAg.activity = qaActivity;
              audAg.bubble = null;
            }
            if (qaAct && !instantChoreographySnap && !state.freeze && !silentChoreography) {
              enqueueLiveCalloutFromActs([qaAct], nextGate, nextAgents, state.teamId, ev.durationMs);
              ensureAnimationLoop();
            }
            break;
          }

          const fb = spatial.routeWorkflowAgentMut(
            auditor,
            'qa_review',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
            target,
            instantChoreographySnap,
          );
          if (fb) nextFallback = fb;
          const audAg = nextAgents[auditor];
          if (audAg) {
            if (audAg.targetStation) {
              audAg.targetStation = {
                ...audAg.targetStation,
                pose: 'stand_tablet',
                status: qaStatus,
                activity: qaActivity,
                bubble: null,
              };
            } else {
              audAg.pose = 'stand_tablet';
              audAg.status = qaStatus;
              audAg.activity = qaActivity;
              audAg.bubble = null;
            }
          }
          if (qaAct?.qaProbePlan) {
            if (rigConflicts || qaAct.ephemeralRigPlan?.kind !== 'audit_spec_grid') {
              nextAuditProbes = [
                ...nextAuditProbes.filter((p) => p.auditorId !== auditor),
                {
                  auditorId: auditor,
                  targetId: target,
                  verdict: rawVerdict ?? 'PASS',
                  fromUV: { ...qaAct.endUV },
                  toUV: { ...qaAct.qaProbePlan.targetUV },
                },
              ];
            } else {
              nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== auditor);
            }
            nextLiveQaProbes = [
              ...nextLiveQaProbes.filter((p) => p.auditorId !== auditor),
              {
                id: qaAct.qaProbePlan.id,
                ...(qaAct.qaProbePlan.runId ? { runId: qaAct.qaProbePlan.runId } : {}),
                ...(qaAct.qaProbePlan.eventId ? { eventId: qaAct.qaProbePlan.eventId } : {}),
                auditorId: auditor,
                targetId: target,
                ...(qaAct.qaProbePlan.verdict ? { verdict: qaAct.qaProbePlan.verdict } : {}),
                orbUV: { ...qaAct.qaProbePlan.auditorUV },
                orbZ: 72,
                targetUV: { ...qaAct.qaProbePlan.targetUV },
                targetZ: 56,
                progress: 0.4,
                ...(qaAct.qaProbePlan.remote ? { remote: true } : {}),
              },
            ];
          } else {
            nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== auditor);
            nextLiveQaProbes = nextLiveQaProbes.filter((p) => p.auditorId !== auditor);
          }
          if (qaAct && !instantChoreographySnap && !state.freeze && !silentChoreography) {
            enqueueLiveCalloutFromActs([qaAct], nextGate, nextAgents, state.teamId, ev.durationMs);
            ensureAnimationLoop();
          }
        }
        break;
      }

      case 'hitl.requested': {
        if (matchedEntry && !isStartLifecycle && existingObsPair?.started) {
          break;
        }
        const gateOwner = ev.agentId ?? fromAgentId ?? 'miro';
        const resolvedGateId = ev.gateId ?? `${runId}_gate`;
        const isInteractive = ev.interactiveGate !== false;
        if (isInteractive) {
          // Preserve undelivered live dossier handoffs interrupted by this Gate & reset stranded senders
          for (const [senderId, beats] of Array.from(liveActorQueues.entries())) {
            let queueChanged = false;
            const keptBeats: LiveActorBeat[] = [];
            for (const b of beats) {
              if (
                b.kind === 'dossier_handoff' &&
                (b.recipientId === gateOwner || b.actorId === gateOwner)
              ) {
                queueChanged = true;
                const entryDelivered = nextThread.some(
                  (item) => item.id === b.threadEntryId && item.delivered === true,
                );
                const alreadyDelivered = b.handoffDelivered || entryDelivered;
                if (
                  !alreadyDelivered &&
                  !suspendedDossierDeliveries.some(
                    (s) => s.threadEntryId === b.threadEntryId && s.runId === b.runId,
                  )
                ) {
                  suspendedDossierDeliveries.push({
                    runId: b.runId,
                    gateId: resolvedGateId,
                    gateOwner,
                    threadEntryId: b.threadEntryId,
                    fromAgentId: b.actorId,
                    toAgentId: b.recipientId,
                    label: b.label,
                    sourceEvent: b.sourceEvent,
                  });
                }
                if (b.pairGroupId) {
                  cancelPairedBeatsForGroup(
                    b.pairGroupId,
                    senderId,
                    nextCarriedByAgent,
                    nextAgents,
                  );
                }
                delete nextCarriedByAgent[b.actorId];
                delete nextLiveAgentPresentation[b.actorId];
                if (b.actorId !== gateOwner) {
                  resetAgentOutOfRelayingStateMut(
                    nextAgents[b.actorId],
                    b.act.endPose,
                    !alreadyDelivered
                      ? 'READY'
                      : b.act.endStatus &&
                          b.act.endStatus !== 'RELAYING DOSSIER' &&
                          b.act.endStatus !== 'HANDOFF'
                        ? b.act.endStatus
                        : 'READY',
                    !alreadyDelivered
                      ? `Paused handoff of ${b.label} for ${AGENT_ROSTER[gateOwner].name}`
                      : b.act.endActivity ?? `Delivered ${b.label}`,
                  );
                } else if (b.recipientId !== gateOwner) {
                  delete nextLiveAgentPresentation[b.recipientId];
                  resetAgentOutOfRelayingStateMut(
                    nextAgents[b.recipientId],
                    'stand_tablet',
                    'READY',
                    nextAgents[b.recipientId]?.activity ?? 'Standing by',
                  );
                }
              } else {
                keptBeats.push(b);
              }
            }
            if (queueChanged) {
              if (keptBeats.length === 0) {
                liveActorQueues.delete(senderId);
              } else {
                liveActorQueues.set(senderId, keptBeats);
              }
            }
          }

          // Gate arrival preempts queued walk acts; synchronously commit any in-flight Outbox seals first
          const clearedOwnerBeats = liveActorQueues.get(gateOwner) ?? [];
          const preemptedSeals = takeActorOutboxSealsAndClearQueue(gateOwner);
          for (const clearedBeat of clearedOwnerBeats) {
            if (clearedBeat.kind !== 'outbox_seal' && clearedBeat.pairGroupId) {
              cancelPairedBeatsForGroup(
                clearedBeat.pairGroupId,
                gateOwner,
                nextCarriedByAgent,
                nextAgents,
              );
            }
          }
          const remainingRigIds = collectActiveRigIdsFromQueues();
          nextLiveEphemeralProps = nextLiveEphemeralProps.filter((prop) =>
            remainingRigIds.has(prop.id),
          );
          if (liveActorQueues.size === 0) {
            nextLivePropOverrides = [];
            nextLiveAgentPresentation = {};
          } else {
            delete nextLiveAgentPresentation[gateOwner];
          }
          let preemptedSealApplied = false;
          for (const sealBeat of preemptedSeals) {
            if (!committedArchiveKeys.has(sealBeat.archiveIdentityKey)) {
              markArchiveKeysCommitted(sealBeat.archiveKeys);
              nextOutputCount = nextOutputCount + 1;
              nextOutputs = [
                sealBeat.stagedOutput,
                ...nextOutputs.filter((o) => o.id !== sealBeat.stagedOutput.id),
              ];
              nextSelectedOutId = sealBeat.stagedOutput.id;
              preemptedSealApplied = true;
            }
          }
          if (preemptedSealApplied) {
            nextPropState = { ...nextPropState, boxesUnpacked: false, execApprovedSeal: true };
          }
        }
        const fb = spatial.routeWorkflowAgentMut(
          gateOwner,
          ev.station ?? 'workstation',
          nextActiveIds,
          nextAgents,
          state.agentLoadouts,
          undefined,
          instantChoreographySnap,
        );
        if (fb) nextFallback = fb;
        if (!isInteractive) {
          break;
        }
        const ownerAg = nextAgents[gateOwner];
        if (ownerAg) {
          ownerAg.status = 'NEEDS YOU';
          ownerAg.bubble = null;
          ownerAg.pose = 'stand_tablet';
          if (ownerAg.targetStation) {
            ownerAg.targetStation = {
              ...ownerAg.targetStation,
              status: 'NEEDS YOU',
              bubble: null,
              pose: 'stand_tablet',
            };
          }
          nextCarriedByAgent[gateOwner] = { kind: 'dossier_review' };
          nextPostureRings = [
            ...nextPostureRings.filter((r) => r.agentId !== gateOwner),
            {
              agentId: gateOwner,
              tone: 'needs_you',
              u: ownerAg.targetStation?.u ?? ownerAg.u,
              v: ownerAg.targetStation?.v ?? ownerAg.v,
            },
          ];
        }
        nextFloatingFx = nextFloatingFx.filter(
          (fx) => !(fx.agentId === gateOwner && fx.text === 'DOSSIER RECEIVED'),
        );
        celebrationBaselineByAgent.delete(gateOwner);
        for (let i = liveCalloutTracks.length - 1; i >= 0; i--) {
          if (liveCalloutTracks[i].callout.speakerId === gateOwner) {
            liveCalloutTracks.splice(i, 1);
          }
        }
        for (let i = liveVoiceTracks.length - 1; i >= 0; i--) {
          const vp = liveVoiceTracks[i].voiceProjection;
          if (vp.speakerId === gateOwner || vp.listenerId === gateOwner) {
            liveVoiceTracks.splice(i, 1);
          }
        }
        nextLiveQaProbes = nextLiveQaProbes.filter(
          (p) => p.auditorId !== gateOwner && p.targetId !== gateOwner,
        );
        nextAuditProbes = nextAuditProbes.filter(
          (p) => p.auditorId !== gateOwner && p.targetId !== gateOwner,
        );
        const gateKind = ev.gateKind ?? normalizeGateKind(ev.gate);
        const liveTargetId = state.liveEnabled
          ? state.runtimeCapabilities.targets?.activeTargetId ??
            (adapter.mode === 'live_sse' ? 'local-host' : undefined)
          : undefined;
        nextStatus = 'awaiting_approval';
        nextGate = {
          gateId: resolvedGateId,
          runId,
          ...(liveTargetId ? { targetId: liveTargetId } : {}),
          agentId: gateOwner,
          role: ev.role ?? state.agentLoadouts[gateOwner]?.role ?? 'creator',
          gateKind,
          title: ev.title ?? 'Approval Gate',
          summary: ev.summary ?? 'Awaiting human review and sign-off.',
          draftMarkdown: ev.draftMarkdown ?? `### ${ev.title ?? 'Pending Draft'}`,
          qaVerified: ev.qaVerified ?? true,
          revisionCount: ev.revisionCount,
          ...(ev.version ? { version: ev.version } : {}),
        };
        gateUpdatedForReplay = { updated: true, gate: nextGate };
        if (!silentChoreography) {
          toastPayload = {
            icon: { kind: 'portrait', agentId: gateOwner },
            text: `${AGENT_ROSTER[gateOwner].name} paused at Approval Gate (NEEDS YOU)`,
          };
        }
        break;
      }

      case 'hitl.resolved': {
        const resolvedAgent = ev.agentId ?? toAgentId;
        const gateMatchesActive =
          nextGate !== null &&
          nextGate.runId === runId &&
          (!ev.gateId || nextGate.gateId === ev.gateId);
        const resolvedActiveGateId =
          gateMatchesActive && nextGate ? nextGate.gateId : undefined;

        if (gateMatchesActive) {
          nextGate = null;
          gateUpdatedForReplay = { updated: true, gate: null };
          nextStatus = 'running';
          if (resolvedAgent) {
            nextPostureRings = nextPostureRings.filter(
              (r) => !(r.agentId === resolvedAgent && r.tone === 'needs_you'),
            );
          }
        }

        if (ev.decision === 'approved') {
          approvedSealingContextByRun.set(runId, {
            snapshotBefore,
            acts: compiledActs,
          });
          if (resolvedAgent && (gateMatchesActive || nextGate === null)) {
            const runAuthorKey = `${runId}::${resolvedAgent}`;
            const approvedQueue = unarchivedApprovedGatesByRunAuthor.get(runAuthorKey) ?? [];
            approvedQueue.push(ev.gateId ?? resolvedActiveGateId ?? `${runId}_approved_gate`);
            unarchivedApprovedGatesByRunAuthor.set(runAuthorKey, approvedQueue);
          }
          if (resolvedAgent && nextAgents[resolvedAgent] && gateMatchesActive) {
            const resAg = nextAgents[resolvedAgent];
            resAg.status = 'APPROVED';
            if (resAg.targetStation) {
              resAg.targetStation = {
                ...resAg.targetStation,
                status: 'APPROVED',
              };
            }
            nextCarriedByAgent[resolvedAgent] = { kind: 'output_case' };
            nextPostureRings = [
              ...nextPostureRings.filter((r) => r.agentId !== resolvedAgent),
              {
                agentId: resolvedAgent,
                tone: 'approved_seal',
                u: resAg.u,
                v: resAg.v,
              },
            ];
          }
        } else if (resolvedAgent && nextAgents[resolvedAgent] && gateMatchesActive) {
          const resAg = nextAgents[resolvedAgent];
          resAg.status = 'REVISING DRAFT';
          if (resAg.targetStation) {
            resAg.targetStation = {
              ...resAg.targetStation,
              status: 'REVISING DRAFT',
            };
          }
          delete nextCarriedByAgent[resolvedAgent];
          nextAuditProbes = nextAuditProbes.filter((p) => p.targetId !== resolvedAgent);
        }

        if (gateMatchesActive && nextGate === null) {
          const toResume: SuspendedDossierDelivery[] = [];
          for (let i = suspendedDossierDeliveries.length - 1; i >= 0; i--) {
            const p = suspendedDossierDeliveries[i];
            const matchesGate =
              p.runId === runId &&
              (p.gateId === resolvedActiveGateId ||
                (!ev.gateId && p.gateOwner === resolvedAgent));
            if (matchesGate) {
              suspendedDossierDeliveries.splice(i, 1);
              toResume.unshift(p);
            }
          }
          for (const pending of toResume) {
            const entryStillPending = nextThread.some(
              (item) => item.id === pending.threadEntryId && item.delivered !== true,
            );
            if (!entryStillPending) continue;
            const resumeSnapshot = buildStageWorldSnapshot({
              rooms: state.rooms,
              activeAgentIds: nextActiveIds,
              agentLoadouts: state.agentLoadouts,
              agents: nextAgents,
              propState: nextPropState,
              archivedOutputCount: nextOutputCount,
              activeDossierRelay: nextRelay,
              carriedByAgent: nextCarriedByAgent,
              postureRings: nextPostureRings,
              auditProbes: nextAuditProbes,
              ephemeralProps: nextLiveEphemeralProps,
              propPresentationOverrides: nextLivePropOverrides,
              agentPresentation: nextLiveAgentPresentation,
              camera: {
                camX: state.camX,
                camY: state.camY,
                camZoom: state.camZoom,
              },
            });
            const resumedActs = compileChoreography(pending.sourceEvent, resumeSnapshot);
            const resumedRes = scheduleLiveDossierHandoffMut({
              runId: pending.runId,
              entryId: pending.threadEntryId,
              ev: pending.sourceEvent,
              compiledActs: resumedActs,
              fromAgentId: pending.fromAgentId,
              toAgentId: pending.toAgentId,
              state,
              nextActiveIds,
              nextAgents,
              nextGate,
              nextCarriedByAgent,
              nextThread,
              nextRetained,
              nextLiveEphemeralProps,
            });
            nextThread = resumedRes.nextThread;
            nextRetained = resumedRes.nextRetained;
            nextLiveEphemeralProps = resumedRes.nextLiveEphemeralProps;
            if (resumedRes.fxToSpawn) {
              fxToSpawn = resumedRes.fxToSpawn;
            }
          }
        }
        break;
      }

      case 'output.archived': {
        if (isAlreadyHandledArchive) {
          break;
        }
        const keyBundle = archiveInfo ?? collectArchiveDedupeKeys(runId, ev);
        const author = ev.agentId ?? fromAgentId ?? 'miro';
        spatial.ensureAgentActiveMut(author, nextActiveIds, nextAgents);
        const outMeta = spatial.resolveOutboxMeta(state.rooms);
        if (outMeta.degradedFallback) {
          nextFallback = outMeta.fallbackResolution;
        }
        const {
          record: newArchived,
          outNum,
          outId,
          destLabel,
          sealAct,
        } = buildArchivedOutputRecord({
          state,
          ev,
          runId,
          entryId,
          author,
          snapshotBefore,
          compiledActs,
          outMeta,
        });

        const runAuthorKey = `${runId}::${author}`;
        const priorApprovedQueue = unarchivedApprovedGatesByRunAuthor.get(runAuthorKey);
        const rawGateId = 'gateId' in ev ? ev.gateId : undefined;
        const explicitGateId =
          typeof rawGateId === 'string' && rawGateId.trim().length > 0 ? rawGateId : undefined;

        let archiveMatchesActiveGate = false;
        if (explicitGateId) {
          archiveMatchesActiveGate =
            nextGate !== null && nextGate.runId === runId && nextGate.gateId === explicitGateId;
          if (priorApprovedQueue && priorApprovedQueue.length > 0) {
            const idx = priorApprovedQueue.indexOf(explicitGateId);
            if (idx >= 0) {
              priorApprovedQueue.splice(idx, 1);
              if (priorApprovedQueue.length === 0) {
                unarchivedApprovedGatesByRunAuthor.delete(runAuthorKey);
              }
            }
          }
        } else if (priorApprovedQueue && priorApprovedQueue.length > 0) {
          priorApprovedQueue.shift();
          if (priorApprovedQueue.length === 0) {
            unarchivedApprovedGatesByRunAuthor.delete(runAuthorKey);
          }
          archiveMatchesActiveGate = false;
        } else {
          archiveMatchesActiveGate =
            nextGate !== null && nextGate.runId === runId && nextGate.agentId === author;
        }

        if (archiveMatchesActiveGate) {
          nextGate = null;
          gateUpdatedForReplay = { updated: true, gate: null };
          nextPostureRings = nextPostureRings.filter(
            (r) => !(r.agentId === author && r.tone === 'needs_you'),
          );
        }

        const canWalkToOutbox =
          !instantChoreographySnap &&
          !state.freeze &&
          sealAct !== undefined &&
          !sealAct.degradedInPlace;

        if (canWalkToOutbox && sealAct) {
          for (const k of keyBundle.allKeys) {
            stagedArchiveKeys.add(k);
          }
          if (!nextGate) {
            nextStatus = 'running';
          }
          const authorAwaitingGate = nextGate?.agentId === author;
          const sealBeat: Extract<LiveActorBeat, { kind: 'outbox_seal' }> = {
            kind: 'outbox_seal',
            runId,
            actorId: author,
            act: sealAct,
            elapsedMs: 0,
            durationMs: 1200,
            archiveIdentityKey: keyBundle.primaryKey,
            archiveKeys: keyBundle.allKeys,
            stagedOutput: newArchived,
            outputNumber: outNum,
            toastText: `Sealed OUTPUT #${outNum} at ${destLabel}`,
          };
          if (authorAwaitingGate) {
            supersededOutboxSeals.push(sealBeat);
          } else {
            const authorHasQueue = (liveActorQueues.get(author)?.length ?? 0) > 0;
            const authorAg = nextAgents[author];
            const firstPt = sealAct.waypoints[0];
            if (authorAg && !authorHasQueue) {
              authorAg.pose = 'walk';
              authorAg.walkPhase = 0;
              authorAg.chairSlot = null;
              authorAg.path = [];
              authorAg.targetStation = null;
              authorAg.status = 'CARRYING OUTPUT';
              authorAg.activity = `Carrying OUTPUT #${outNum} to ${sealAct.station.label}`;
              if (firstPt) {
                authorAg.facing = facingFromDelta(firstPt.u - authorAg.u, firstPt.v - authorAg.v);
              }
            }
            nextCarriedByAgent[author] = {
              kind: 'output_case',
              outputNumber: outNum,
            };
            enqueueActorBeat(author, sealBeat);
          }
          ensureAnimationLoop();
        } else {
          markArchiveKeysCommitted(keyBundle.allKeys);
          nextOutputCount = nextOutputCount + 1;
          nextOutputs = [newArchived, ...nextOutputs.filter((item) => item.id !== outId)];
          nextSelectedOutId = outId;
          if (!nextGate && !hasPendingOutboxSealBeat(runId)) {
            nextStatus = 'completed';
          }
          nextPropState = {
            ...nextPropState,
            boxesUnpacked: false,
            execApprovedSeal: true,
          };
          if (nextGate?.agentId !== author) {
            delete nextCarriedByAgent[author];
            const outUV = sealAct?.station.uv ?? {
              u: nextAgents[author]?.u ?? 0,
              v: nextAgents[author]?.v ?? 0,
            };
            nextPostureRings = [
              ...nextPostureRings.filter((r) => r.agentId !== author),
              {
                agentId: author,
                tone: 'approved_seal',
                u: outUV.u,
                v: outUV.v,
              },
            ];
          }
          if (!instantChoreographySnap && !state.freeze && !silentChoreography) {
            if (
              enqueueLiveCelebrationOnce({
                archiveIdentityKey: keyBundle.primaryKey,
                act: sealAct,
                outputKind: ev.outputKind ?? ev.priorOutputKind,
                theme: state.theme,
                rooms: state.rooms,
                agentsMap: nextAgents,
                activeIds: nextActiveIds,
                gate: nextGate,
              })
            ) {
              ensureAnimationLoop();
            }
          }
          if (!silentChoreography) {
            toastPayload = {
              icon: { kind: 'icon', icon: 'prop_boxes' },
              text: `Sealed OUTPUT #${outNum} at ${destLabel}`,
            };
          }
        }
        break;
      }
    }

    const resolvedActiveRunId = activeRunId ?? runId;
    const boundThreadSync = syncBoundLiveThreadPatch({
      state,
      runId,
      entries: nextThread,
      outputs: nextOutputs,
      status: nextStatus,
      title: nextRunTitle,
      agentIds: nextActiveIds,
      loadouts: state.agentLoadouts,
    });

    const calloutsPatch = snapshotCalloutsAndVoices(nextGate, nextAgents, state.teamId);
    stateAccess.commit({
      activeRunId: resolvedActiveRunId,
      retainedThreadsByRun: nextRetained,
      viewedThreadRunId: nextViewedRunId,
      activeAgentIds: nextActiveIds,
      agents: nextAgents,
      workflowRunStatus: nextStatus,
      activeRunTitle: nextRunTitle,
      pendingApprovalGate: nextGate,
      threadEntries: nextThread,
      activeDossierRelay: nextRelay,
      floatingFx: nextFloatingFx,
      archivedOutputCount: nextOutputCount,
      archivedOutputs: nextOutputs,
      selectedOutputId: nextSelectedOutId,
      lastCapabilityFallback: nextFallback,
      propState: nextPropState,
      liveCarriedByAgent: nextCarriedByAgent,
      livePostureRings: nextPostureRings,
      liveAuditProbes: nextAuditProbes,
      liveEphemeralProps: nextLiveEphemeralProps,
      livePropPresentationOverrides: nextLivePropOverrides,
      liveAgentPresentation: nextLiveAgentPresentation,
      liveVoiceProjections: calloutsPatch.voiceProjections,
      liveConversationCallouts: calloutsPatch.callouts,
      liveQaProbes: nextLiveQaProbes,
      liveSmartTransfers: nextLiveSmartTransfers,
      liveCelebrations: liveCelebrationTracks.map((t) => ({ ...t.cue })),
      liveOutboxArrivalProgress:
        liveOutboxGlowRemainingMs > 0
          ? Math.max(0, Math.min(1, 1 - liveOutboxGlowRemainingMs / 900))
          : null,
      ...boundThreadSync,
    });

    if (
      !instantChoreographySnap &&
      !state.freeze &&
      (liveCalloutTracks.length > 0 ||
        liveVoiceTracks.length > 0 ||
        liveCelebrationTracks.length > 0)
    ) {
      ensureAnimationLoop();
    }

    if (!silentChoreography) {
      replay?.onLiveEventAccepted(ev);
    }
    if (gateUpdatedForReplay.updated) {
      replay?.onLiveGateUpdated(gateUpdatedForReplay.gate);
    }

    if (fxToSpawn) {
      chrome.spawnAgentFloatingFx(fxToSpawn.agentId, fxToSpawn.payload);
    }
    if (toastPayload) {
      chrome.showToast(toastPayload.icon, toastPayload.text);
    }
  }

  function flushAdapterSynchronously() {
    if (!adapter.flushNextStep) return;
    let guard = 0;
    while (adapter.flushNextStep() && guard < 128) {
      guard += 1;
    }
  }

  function startAdapterRunWithChoreography(invokeFn: () => void) {
    if (stateAccess.getState().freeze) {
      const prevSnap = instantChoreographySnap;
      instantChoreographySnap = true;
      try {
        invokeFn();
        flushAdapterSynchronously();
      } finally {
        instantChoreographySnap = prevSnap;
      }
    } else {
      invokeFn();
      ensureAnimationLoop();
    }
  }

  function applyLandedRelay(
    landedRelay: DossierRelayState,
    nextAgents: Record<AgentId, AgentRuntimeState>,
  ): RelayLandingResult {
    const state = stateAccess.getState();
    let nextOutputCount = state.archivedOutputCount;
    let nextArchivedOutputs = state.archivedOutputs;
    let nextSelectedOutputId = state.selectedOutputId;
    let nextThreadEntries = state.threadEntries;
    let completedDossierRecipient: AgentId | null = null;
    let standaloneSealedToast: string | null = null;

    if (landedRelay.kind === 'dossier') {
      const recipientAg = nextAgents[landedRelay.toAgentId];
      if (
        applyDossierReceiptMut(
          recipientAg,
          landedRelay.fromAgentId,
          landedRelay.label,
          state.pendingApprovalGate,
        )
      ) {
        completedDossierRecipient = landedRelay.toAgentId;
      }
      const linkedThreadId = relayThreadEntryMap.get(landedRelay.id);
      if (linkedThreadId) {
        nextThreadEntries = nextThreadEntries.map((item) =>
          item.id === linkedThreadId ? { ...item, delivered: true } : item,
        );
        relayThreadEntryMap.delete(landedRelay.id);
      }
    } else if (landedRelay.kind === 'output') {
      if (!workflowCountedRelays.has(landedRelay.id)) {
        const sealed = sealManualOutputRelay({
          state,
          authorId: landedRelay.fromAgentId,
          label: landedRelay.label,
          rooms: state.rooms,
          loadouts: state.agentLoadouts,
          prevOutputCount: nextOutputCount,
          prevOutputs: nextArchivedOutputs,
          prevThreadEntries: nextThreadEntries,
        });
        nextOutputCount = sealed.nextOutputCount;
        nextArchivedOutputs = sealed.nextArchivedOutputs;
        nextSelectedOutputId = sealed.nextSelectedOutputId;
        nextThreadEntries = sealed.nextThreadEntries;
        standaloneSealedToast = sealed.toastText;
        enqueueLiveCelebrationOnce({
          archiveIdentityKey: `manual:${landedRelay.id}`,
          act: undefined,
          theme: state.theme,
          rooms: state.rooms,
          agentsMap: nextAgents,
          activeIds: state.activeAgentIds,
          gate: state.pendingApprovalGate,
        });
      } else {
        workflowCountedRelays.delete(landedRelay.id);
      }
    }

    const landedCalloutsPatch = snapshotCalloutsAndVoices(
      state.pendingApprovalGate,
      nextAgents,
      state.teamId,
    );
    return {
      statePatch: {
        archivedOutputCount: nextOutputCount,
        archivedOutputs: nextArchivedOutputs,
        selectedOutputId: nextSelectedOutputId,
        threadEntries: nextThreadEntries,
        liveConversationCallouts: landedCalloutsPatch.callouts,
        liveVoiceProjections: landedCalloutsPatch.voiceProjections,
        liveCelebrations: liveCelebrationTracks.map((t) => ({ ...t.cue })),
        liveOutboxArrivalProgress:
          liveOutboxGlowRemainingMs > 0
            ? Math.max(0, Math.min(1, 1 - liveOutboxGlowRemainingMs / 900))
            : null,
      },
      completedDossierRecipient,
      standaloneSealedToast,
    };
  }

  function commitManualRelay(prepared: PreparedManualRelay, silentToast = false) {
    const state = stateAccess.getState();
    const { relay, fromRole, fallbackRes } = prepared;
    let nextThreadEntries = flushSupersededRelayEntries(state.threadEntries);
    let nextArchivedOutputs = state.archivedOutputs;
    let nextSelectedOutputId = state.selectedOutputId;
    let nextOutputCount = state.archivedOutputCount;

    if (relay.kind === 'dossier') {
      const manualThreadId = `thread_${++threadSeq}`;
      const manualEntry: ThreadEntry = {
        id: manualThreadId,
        squadId: state.teamId,
        ts: '2026-12-02T09:42:00Z',
        lifecycle: 'completed',
        startedAt: '2026-12-02T09:42:00Z',
        endedAt: state.freeze ? '2026-12-02T09:42:00Z' : undefined,
        ingestSeq: ++ingestSeq,
        runId: state.activeRunTitle ? 'workflow' : 'manual',
        eventType: 'dossier.relayed',
        title: relay.label,
        summary: `${AGENT_ROSTER[relay.fromAgentId].name} relayed ${relay.label} across the Floorplan to ${AGENT_ROSTER[relay.toAgentId].name}.`,
        fromAgentId: relay.fromAgentId,
        toAgentId: relay.toAgentId,
        role: fromRole,
        delivered: state.freeze,
      };
      nextThreadEntries = [...nextThreadEntries, manualEntry];
      if (!state.freeze) {
        relayThreadEntryMap.set(relay.id, manualThreadId);
      }
    } else if (relay.kind === 'output' && state.freeze) {
      workflowCountedRelays.add(relay.id);
      const sealed = sealManualOutputRelay({
        state,
        authorId: relay.fromAgentId,
        label: relay.label,
        rooms: state.rooms,
        loadouts: state.agentLoadouts,
        prevOutputCount: nextOutputCount,
        prevOutputs: nextArchivedOutputs,
        prevThreadEntries: nextThreadEntries,
      });
      nextOutputCount = sealed.nextOutputCount;
      nextArchivedOutputs = sealed.nextArchivedOutputs;
      nextSelectedOutputId = sealed.nextSelectedOutputId;
      nextThreadEntries = sealed.nextThreadEntries;
    }

    stateAccess.commit({
      activeDossierRelay: relay,
      archivedOutputCount: nextOutputCount,
      archivedOutputs: nextArchivedOutputs,
      selectedOutputId: nextSelectedOutputId,
      threadEntries: nextThreadEntries,
      lastCapabilityFallback: fallbackRes ?? state.lastCapabilityFallback,
    });

    if (autoAnimate && !stateAccess.getState().freeze) {
      ensureAnimationLoop();
    }

    if (!silentToast) {
      if (fallbackRes?.hint) {
        chrome.showToast({ kind: 'icon', icon: 'ui_puzzle' }, fallbackRes.hint);
      } else if (relay.kind === 'output') {
        chrome.showToast(
          { kind: 'icon', icon: 'proto_handoff' },
          `${AGENT_ROSTER[relay.fromAgentId].name} relaying ${relay.label} to Output Outbox`,
        );
      } else {
        chrome.showToast(
          { kind: 'icon', icon: 'proto_handoff' },
          `${AGENT_ROSTER[relay.fromAgentId].name} relayed ${relay.label} to ${AGENT_ROSTER[relay.toAgentId].name}`,
        );
      }
    }
  }

  function stepLiveActs(
    dtSec: number,
    nextAgents: Record<AgentId, AgentRuntimeState>,
  ): {
    patch: Partial<WorkspaceState>;
    anyLiveActsActive: boolean;
    fxToSpawn: Array<{ agentId: AgentId; payload: FloatingFxPayload }>;
    toasts: Array<{ icon: ToastIcon; text: string }>;
  } {
    if (
      liveActorQueues.size === 0 &&
      supersededOutboxSeals.length === 0 &&
      liveCalloutTracks.length === 0 &&
      liveVoiceTracks.length === 0 &&
      liveCelebrationTracks.length === 0 &&
      liveOutboxGlowRemainingMs <= 0
    ) {
      return { patch: {}, anyLiveActsActive: false, fxToSpawn: [], toasts: [] };
    }

    const state = stateAccess.getState();
    const dtMs = Math.max(0, dtSec * 1000);
    let mutated = false;
    let nextThread = state.threadEntries;
    let nextRetained = state.retainedThreadsByRun;
    let nextOutputs = state.archivedOutputs;
    let nextOutputCount = state.archivedOutputCount;
    let nextSelectedOutId = state.selectedOutputId;
    let nextStatus = state.workflowRunStatus;
    let nextPropState = state.propState;
    const nextCarried = { ...state.liveCarriedByAgent };
    let nextPostureRings = state.livePostureRings;
    let nextAuditProbes = state.liveAuditProbes;
    let nextQaProbes: StageQaProbe[] = [];
    const nextSmartTransfers: StageSmartTransfer[] = [];
    const nextEphemeralProps: EphemeralStageProp[] = [];
    const nextPropOverrides: PropPresentationOverride[] = [];
    const nextAgentPresentation: Partial<Record<AgentId, AgentChoreographyPresentation>> = {};
    const seenLiveRigIds = new Set<string>();
    const fxToSpawn: Array<{ agentId: AgentId; payload: FloatingFxPayload }> = [];
    const toasts: Array<{ icon: ToastIcon; text: string }> = [];

    if (liveCalloutTracks.length > 0) {
      for (const track of liveCalloutTracks) {
        track.elapsedMs += dtMs;
      }
      mutated = true;
    }

    if (liveVoiceTracks.length > 0) {
      for (const track of liveVoiceTracks) {
        track.elapsedMs += dtMs;
      }
      mutated = true;
    }

    if (liveOutboxGlowRemainingMs > 0) {
      liveOutboxGlowRemainingMs = Math.max(0, liveOutboxGlowRemainingMs - dtMs);
      mutated = true;
    }

    const expiredCelebrationTracks: Array<(typeof liveCelebrationTracks)[number]> = [];
    for (let i = liveCelebrationTracks.length - 1; i >= 0; i--) {
      const track = liveCelebrationTracks[i];
      if (track.teamId !== state.teamId) {
        liveCelebrationTracks.splice(i, 1);
        mutated = true;
        continue;
      }
      track.elapsedMs = Math.min(track.durationMs, track.elapsedMs + dtMs);
      mutated = true;
      if (track.elapsedMs >= track.durationMs) {
        liveCelebrationTracks.splice(i, 1);
        expiredCelebrationTracks.push(track);
      }
    }
    for (const expired of expiredCelebrationTracks) {
      restoreCelebrationTrackPosesMut(
        expired,
        nextAgents,
        state.pendingApprovalGate,
        state.teamId,
      );
    }
    if (!liveCelebrationTracks.some((tr) => tr.teamId === state.teamId)) {
      celebrationBaselineByAgent.clear();
    }
    for (const track of liveCelebrationTracks) {
      const p = track.durationMs > 0 ? Math.min(1, track.elapsedMs / track.durationMs) : 1;
      const prevCue = track.cue;
      track.cue = Object.assign({}, prevCue, {
        progress: p,
        agentBeats: prevCue.castAgentIds.map((aid, idx) => {
          const ag = nextAgents[aid];
          const overlayOnly = Boolean(
            ag &&
              (state.pendingApprovalGate?.agentId === aid ||
                ag.status === 'NEEDS YOU' ||
                ag.path.length > 0 ||
                ag.status === 'WALKING'),
          );
          if (ag && !isCelebrationPose(ag.pose)) {
            celebrationBaselineByAgent.delete(aid);
          } else if (
            ag &&
            overlayOnly &&
            (state.pendingApprovalGate?.agentId === aid ||
              ag.status === 'NEEDS YOU' ||
              ag.path.length > 0 ||
              ag.status === 'WALKING')
          ) {
            celebrationBaselineByAgent.delete(aid);
          }
          const staggerRatio = Math.min(0.65, (idx * 80) / track.durationMs);
          return {
            agentId: aid,
            uv: ag ? { u: ag.u, v: ag.v } : { ...prevCue.anchorUV },
            pose: prevCue.pose,
            progress: Math.max(0, Math.min(1, (p - staggerRatio) / Math.max(0.1, 1 - staggerRatio))),
            overlayOnly,
          };
        }),
      });
    }

    for (let i = supersededOutboxSeals.length - 1; i >= 0; i--) {
      const sBeat = supersededOutboxSeals[i];
      sBeat.elapsedMs = Math.min(sBeat.durationMs, sBeat.elapsedMs + dtMs);
      if (sBeat.elapsedMs >= sBeat.durationMs) {
        supersededOutboxSeals.splice(i, 1);
        if (!committedArchiveKeys.has(sBeat.archiveIdentityKey)) {
          markArchiveKeysCommitted(sBeat.archiveKeys);
          nextOutputCount = nextOutputCount + 1;
          nextOutputs = [
            sBeat.stagedOutput,
            ...nextOutputs.filter((o) => o.id !== sBeat.stagedOutput.id),
          ];
          if (sBeat.runId === activeRunId && !state.pendingApprovalGate && !silentChoreography) {
            toasts.push({
              icon: { kind: 'icon', icon: 'prop_boxes' },
              text: sBeat.toastText,
            });
          }
          mutated = true;
        }
      }
    }

    let retainedCloned = false;
    let sealedCurrentOutboxProp = false;
    for (const [actorId, queue] of Array.from(liveActorQueues.entries())) {
      const beat = queue[0];
      if (!beat) {
        liveActorQueues.delete(actorId);
        continue;
      }

      beat.elapsedMs = Math.min(beat.durationMs, beat.elapsedMs + dtMs);
      const t = beat.durationMs > 0 ? Math.min(1, beat.elapsedMs / beat.durationMs) : 1;
      const actorAg = nextAgents[actorId];

      if (t < 1 && beat.act.ephemeralRigPlan) {
        const plan = beat.act.ephemeralRigPlan;
        const phaseInfo = evaluateEphemeralRigPhase(t);
        if (
          phaseInfo &&
          !seenLiveRigIds.has(plan.id) &&
          !nextEphemeralProps.some((existing) => doesRectsOverlap(existing.footprint, plan.footprint, 0))
        ) {
          seenLiveRigIds.add(plan.id);
          nextEphemeralProps.push({
            id: plan.id,
            kind: plan.kind,
            u: plan.u,
            v: plan.v,
            roomKey: plan.roomKey,
            participantAgentIds: [...plan.participantAgentIds],
            footprint: { ...plan.footprint },
            approaches: plan.approaches.map((a) => ({ agentId: a.agentId, uv: { ...a.uv } })),
            phase: phaseInfo.phase,
            phaseProgress: phaseInfo.phaseProgress,
            ...(plan.verdict ? { verdict: plan.verdict } : {}),
          });
        }
      }

      if (t > 0.001 && t < 0.999 && beat.act.useSilhouettePresentation) {
        const pres = computeSilhouettePresentation(AGENT_ROSTER[actorId], t);
        if (pres.envelope > 0) {
          nextAgentPresentation[actorId] = pres;
        }
      }

      if (t < 1 && beat.act.propPresentationOverride) {
        const ov = beat.act.propPresentationOverride;
        const beatWalkFrac = beat.kind === 'choreo_beat'
          ? (beat.walkFraction ?? (beat.act.waypoints.length >= 2 ? 0.55 : 0))
          : 0;
        const interactFrac =
          beat.kind === 'dossier_handoff'
            ? t >= 0.58
              ? (t - 0.58) / 0.2
              : 0
            : beat.act.kind === 'qa_over_shoulder'
              ? t >= 0.38
                ? (t - 0.38) / 0.62
                : 0
              : beatWalkFrac > 0
                ? t >= beatWalkFrac
                  ? (t - beatWalkFrac) / (1 - beatWalkFrac)
                  : 0
                : t;
        if (interactFrac >= ov.minInteractFraction) {
          const rigPhase = ov.substituteHoloEasel ? evaluateEphemeralRigPhase(t) : null;
          nextPropOverrides.push({
            roomKey: ov.roomKey,
            placementKey: ov.placementKey,
            ...(ov.propKey === 'whiteboard' ? { whiteboardSlide: ov.nextSlide } : {}),
            ...(ov.propKey === 'holo_table' ? { holoProjectorMode: ov.nextSlide } : {}),
            ...(ov.propKey === 'cmd_desk' ? { cmdScreenSlide: ov.nextSlide } : {}),
            ...(ov.substituteHoloEasel
              ? {
                  substituteHoloEasel: true,
                  rigId: ov.rigId,
                  anchorUV: ov.anchorUV ? { ...ov.anchorUV } : undefined,
                  rigPhase: rigPhase?.phase ?? 'active',
                  rigPhaseProgress: rigPhase?.phaseProgress ?? t,
                }
              : {}),
          });
        }
      }

      if (beat.kind === 'dossier_handoff') {
        const { act } = beat;
        const isInstantPortal = Boolean(act.smartTransfer?.instant);
        const transitStart = isInstantPortal ? 0.25 : 0.58;
        const transitEnd = isInstantPortal ? 0.8 : 0.78;
        const transitMid = (transitStart + transitEnd) / 2;

        if (t < transitStart) {
          const walkT = t / transitStart;
          if (actorAg && act.waypoints.length >= 2) {
            const pt = interpolateRelayPoint(act.waypoints, walkT);
            const nxt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
            actorAg.u = pt.u;
            actorAg.v = pt.v;
            actorAg.walkOriginU = pt.u;
            actorAg.walkOriginV = pt.v;
            actorAg.pose = 'walk';
            actorAg.facing = facingFromDelta(nxt.u - pt.u, nxt.v - pt.v);
            actorAg.walkPhase = (actorAg.walkPhase || 0) + dtSec * 11;
            actorAg.chairSlot = null;
            actorAg.path = [];
          } else if (actorAg) {
            actorAg.pose = isInstantPortal ? actorAg.pose : 'stand_tablet';
            actorAg.status = 'RELAYING DOSSIER';
            actorAg.bubble = null;
            actorAg.facing = facingFromDelta(act.station.uv.u - actorAg.u, act.station.uv.v - actorAg.v);
          }
          const carried = act.carriedProp;
          nextCarried[actorId] = carried
            ? {
                ...carried,
                ...(carried.carrierKind
                  ? { carrierPhase: walkT >= 0.84 ? 'handoff' : 'carry' }
                  : {}),
              }
            : { kind: 'dossier_relay' };
          mutated = true;
        } else if (t < transitEnd) {
          if (actorAg) {
            if (act.waypoints.length > 0) {
              const hp = act.waypoints[act.waypoints.length - 1];
              actorAg.u = hp.u;
              actorAg.v = hp.v;
              actorAg.walkOriginU = hp.u;
              actorAg.walkOriginV = hp.v;
            }
            actorAg.pose = 'stand_tablet';
            actorAg.status = 'HANDOFF';
            actorAg.bubble = null;
            actorAg.facing =
              isInstantPortal && act.voiceProjection?.listenerBustUV
                ? facingFromDelta(
                    act.voiceProjection.listenerBustUV.u - actorAg.u,
                    act.voiceProjection.listenerBustUV.v - actorAg.v,
                  )
                : facingFromDelta(act.station.uv.u - actorAg.u, act.station.uv.v - actorAg.v);
          }
          const recAg = nextAgents[beat.recipientId];
          if (
            recAg &&
            recAg.status !== 'NEEDS YOU' &&
            state.pendingApprovalGate?.agentId !== beat.recipientId
          ) {
            if (act.targetPoseOverride) recAg.pose = act.targetPoseOverride;
            if (act.targetFacingOverride) recAg.facing = act.targetFacingOverride;
            recAg.bubble = null;
          }
          const carried = act.carriedProp;
          nextCarried[actorId] = carried
            ? {
                ...carried,
                ...(carried.carrierKind ? { carrierPhase: 'handoff' } : {}),
                inTransit: true,
              }
            : { kind: 'dossier_relay', inTransit: true };
          if (act.smartTransfer) {
            const pT = Math.max(0, Math.min(1, (t - transitStart) / (transitEnd - transitStart)));
            const phase = t < transitMid ? 'depart' : 'arrive';
            const anchor = phase === 'depart' ? act.smartTransfer.fromUV : act.smartTransfer.toUV;
            nextSmartTransfers.push({
              id: act.smartTransfer.id,
              kind: 'portal',
              phase,
              actorId,
              targetAgentId: beat.recipientId,
              fromUV: { ...act.smartTransfer.fromUV },
              toUV: { ...act.smartTransfer.toUV },
              pairToUV: { ...act.smartTransfer.toUV },
              u: anchor.u,
              v: anchor.v,
              z: 18,
              progress: pT,
              ...(act.smartTransfer.outputKind ? { outputKind: act.smartTransfer.outputKind } : {}),
              ...(act.smartTransfer.label ? { label: act.smartTransfer.label } : {}),
            });
          }
          mutated = true;
        } else {
          if (!beat.handoffDelivered) {
            const recAg = nextAgents[beat.recipientId];
            const deliveredOk = applyDossierReceiptMut(
              recAg,
              actorId,
              beat.label,
              state.pendingApprovalGate,
            );
            if (deliveredOk) {
              beat.handoffDelivered = true;
              if (!silentChoreography) {
                fxToSpawn.push({
                  agentId: beat.recipientId,
                  payload: { icon: 'proto_handoff', text: 'DOSSIER RECEIVED' },
                });
              }
              nextThread = nextThread.map((item) =>
                item.id === beat.threadEntryId ? { ...item, delivered: true } : item,
              );
              if (activeRunId) {
                if (!retainedCloned) {
                  nextRetained = { ...state.retainedThreadsByRun };
                  retainedCloned = true;
                }
                nextRetained[activeRunId] = nextThread;
              }
            }
          }

          delete nextCarried[actorId];
          if (t < 1) {
            const retT = (t - transitEnd) / (1 - transitEnd);
            const rWps = act.returnWaypoints ?? [];
            if (actorAg && rWps.length >= 2) {
              const pt = interpolateRelayPoint(rWps, retT);
              const nxt = interpolateRelayPoint(rWps, Math.min(1, retT + 0.06));
              actorAg.u = pt.u;
              actorAg.v = pt.v;
              actorAg.walkOriginU = pt.u;
              actorAg.walkOriginV = pt.v;
              actorAg.pose = 'walk';
              actorAg.facing = facingFromDelta(nxt.u - pt.u, nxt.v - pt.v);
              actorAg.walkPhase = (actorAg.walkPhase || 0) + dtSec * 10;
            }
            mutated = true;
          } else {
            if (actorAg) {
              actorAg.u = act.endUV.u;
              actorAg.v = act.endUV.v;
              actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
              actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
              actorAg.pose = act.endPose;
              if (act.endFacing) actorAg.facing = act.endFacing;
              actorAg.stationKey = act.endStationKey ?? null;
              actorAg.groupKey = act.endGroupKey ?? null;
              actorAg.chairSlot = act.endChairSlot ?? null;
              actorAg.path = [];
              actorAg.bubble = null;
              if (act.endStatus && actorAg.status !== 'NEEDS YOU') {
                actorAg.status = act.endStatus;
              }
              if (act.endActivity && actorAg.status !== 'NEEDS YOU') {
                actorAg.activity = act.endActivity;
              }
            }
            const recAg = nextAgents[beat.recipientId];
            if (
              recAg &&
              recAg.status !== 'NEEDS YOU' &&
              state.pendingApprovalGate?.agentId !== beat.recipientId
            ) {
              if (act.restoreTargetPose) recAg.pose = act.restoreTargetPose;
              if (act.restoreTargetFacing) recAg.facing = act.restoreTargetFacing;
              recAg.bubble = null;
            }
            queue.shift();
            if (queue.length === 0) liveActorQueues.delete(actorId);
            mutated = true;
          }
        }
      } else if (beat.kind === 'outbox_seal') {
        const { act } = beat;
        const isCurrentRunBeat = !activeRunId || beat.runId === activeRunId;
        const actorAwaitingGate =
          state.pendingApprovalGate?.agentId === actorId || actorAg?.status === 'NEEDS YOU';
        const walkCutoff = act.waypoints.length >= 2 ? 0.5 : 0.08;
        if (t < 1) {
          if (isCurrentRunBeat && !actorAwaitingGate) {
            if (t < walkCutoff) {
              if (actorAg && act.waypoints.length >= 2) {
                const walkT = t / walkCutoff;
                const pt = interpolateRelayPoint(act.waypoints, walkT);
                const nxt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
                actorAg.u = pt.u;
                actorAg.v = pt.v;
                actorAg.walkOriginU = pt.u;
                actorAg.walkOriginV = pt.v;
                actorAg.pose = 'walk';
                actorAg.facing = facingFromDelta(nxt.u - pt.u, nxt.v - pt.v);
                actorAg.walkPhase = (actorAg.walkPhase || 0) + dtSec * 12;
                actorAg.chairSlot = null;
                actorAg.path = [];
                actorAg.status = 'CARRYING OUTPUT';
              }
              nextCarried[actorId] = act.carriedProp
                ? {
                    ...act.carriedProp,
                    ...(act.carriedProp.carrierKind ? { carrierPhase: 'carry' } : {}),
                  }
                : {
                    kind: 'output_case',
                    outputNumber: beat.outputNumber,
                  };
            } else {
              if (actorAg) {
                actorAg.u = act.endUV.u;
                actorAg.v = act.endUV.v;
                actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
                actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
                actorAg.pose = 'stand_tablet';
                if (act.endFacing) actorAg.facing = act.endFacing;
                actorAg.chairSlot = null;
                actorAg.path = [];
                actorAg.status = 'DISPATCHING DRONE';
              }
              nextCarried[actorId] = act.carriedProp
                ? {
                    ...act.carriedProp,
                    ...(act.carriedProp.carrierKind ? { carrierPhase: 'seal' } : {}),
                    inTransit: true,
                  }
                : {
                    kind: 'output_case',
                    outputNumber: beat.outputNumber,
                    inTransit: true,
                  };
              if (act.smartTransfer) {
                const droneT = Math.max(0, Math.min(1, (t - walkCutoff) / (1 - walkCutoff)));
                const pose = computeDroneFlightPose(
                  act.smartTransfer.fromUV,
                  act.smartTransfer.toUV,
                  droneT,
                );
                nextSmartTransfers.push({
                  id: act.smartTransfer.id,
                  kind: 'drone',
                  phase: pose.phase,
                  actorId,
                  fromUV: { ...act.smartTransfer.fromUV },
                  toUV: { ...act.smartTransfer.toUV },
                  u: pose.u,
                  v: pose.v,
                  z: pose.z,
                  headingDeg: pose.headingDeg,
                  progress: droneT,
                  ...(typeof act.smartTransfer.outputNumber === 'number'
                    ? { outputNumber: act.smartTransfer.outputNumber }
                    : {}),
                  ...(act.smartTransfer.outputKind ? { outputKind: act.smartTransfer.outputKind } : {}),
                  ...(act.smartTransfer.label ? { label: act.smartTransfer.label } : {}),
                });
              }
            }
            mutated = true;
          }
        } else {
          queue.shift();
          if (queue.length === 0) liveActorQueues.delete(actorId);
          if (isCurrentRunBeat && !actorAwaitingGate) {
            if (actorAg) {
              actorAg.u = act.endUV.u;
              actorAg.v = act.endUV.v;
              actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
              actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
              actorAg.pose = 'stand_tablet';
              if (act.endFacing) actorAg.facing = act.endFacing;
              actorAg.stationKey = act.endStationKey ?? null;
              actorAg.groupKey = act.endGroupKey ?? null;
              actorAg.chairSlot = null;
              actorAg.path = [];
              actorAg.status = 'SEALED OUTPUT';
              actorAg.activity = act.endActivity ?? actorAg.activity;
              actorAg.bubble = null;
            }
            delete nextCarried[actorId];
          }
          if (!committedArchiveKeys.has(beat.archiveIdentityKey)) {
            markArchiveKeysCommitted(beat.archiveKeys);
            nextOutputCount = nextOutputCount + 1;
            nextOutputs = [
              beat.stagedOutput,
              ...nextOutputs.filter((o) => o.id !== beat.stagedOutput.id),
            ];
            if (isCurrentRunBeat) {
              nextSelectedOutId = beat.stagedOutput.id;
              if (!state.pendingApprovalGate && !hasPendingOutboxSealBeat(activeRunId ?? undefined)) {
                nextStatus = 'completed';
              }
              sealedCurrentOutboxProp = true;
              if (!actorAwaitingGate) {
                nextPostureRings = [
                  ...nextPostureRings.filter((r) => r.agentId !== actorId),
                  {
                    agentId: actorId,
                    tone: 'approved_seal',
                    u: act.station.uv.u,
                    v: act.station.uv.v,
                  },
                ];
              }
              if (!silentChoreography) {
                enqueueLiveCelebrationOnce({
                  archiveIdentityKey: beat.archiveIdentityKey,
                  act,
                  outputKind: beat.stagedOutput.outputKind,
                  theme: state.theme,
                  rooms: state.rooms,
                  agentsMap: nextAgents,
                  activeIds: state.activeAgentIds,
                  gate: state.pendingApprovalGate,
                });
              }
            }
            if (!silentChoreography) {
              toasts.push({
                icon: { kind: 'icon', icon: 'prop_boxes' },
                text: beat.toastText,
              });
            }
          }
          mutated = true;
        }
      } else if (beat.kind === 'choreo_beat') {
        const { act } = beat;
        const actorAwaitingGate =
          state.pendingApprovalGate?.agentId === actorId ||
          actorAg?.status === 'NEEDS YOU' ||
          actorAg?.targetStation?.status === 'NEEDS YOU';
        if (actorAwaitingGate) {
          queue.shift();
          if (queue.length === 0) liveActorQueues.delete(actorId);
          mutated = true;
        } else if (t < 1) {
          const walkFrac = beat.walkFraction ?? (act.waypoints.length >= 2 ? 0.55 : 0);
          if (walkFrac > 0 && t < walkFrac && act.waypoints.length >= 2) {
            const walkT = t / walkFrac;
            if (actorAg) {
              const pt = interpolateRelayPoint(act.waypoints, walkT);
              const nxt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
              actorAg.u = pt.u;
              actorAg.v = pt.v;
              actorAg.walkOriginU = pt.u;
              actorAg.walkOriginV = pt.v;
              actorAg.pose = 'walk';
              actorAg.facing = facingFromDelta(nxt.u - pt.u, nxt.v - pt.v);
              actorAg.walkPhase = (actorAg.walkPhase || 0) + dtSec * 11;
              actorAg.chairSlot = null;
              actorAg.path = [];
              actorAg.targetStation = null;
            }
          } else {
            if (actorAg) {
              actorAg.u = act.endUV.u;
              actorAg.v = act.endUV.v;
              actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
              actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
              actorAg.pose = act.endPose;
              if (act.endFacing) actorAg.facing = act.endFacing;
              actorAg.stationKey = act.endStationKey ?? null;
              actorAg.groupKey = act.endGroupKey ?? null;
              actorAg.chairSlot = act.endChairSlot ?? null;
              actorAg.path = [];
              actorAg.targetStation = null;
              if (act.kind === 'qa_over_shoulder') {
                actorAg.status = act.endStatus ?? 'QA PASS';
                if (act.endActivity) actorAg.activity = act.endActivity;
                actorAg.bubble = null;
                const partnerAg = act.targetAgentId ? nextAgents[act.targetAgentId] : undefined;
                if (
                  partnerAg &&
                  partnerAg.status !== 'NEEDS YOU' &&
                  state.pendingApprovalGate?.agentId !== act.targetAgentId
                ) {
                  if (act.targetPoseOverride) partnerAg.pose = act.targetPoseOverride;
                  if (act.targetFacingOverride) partnerAg.facing = act.targetFacingOverride;
                  partnerAg.bubble = null;
                }
              } else if (act.kind === 'station_interact') {
                if (act.endStatus) actorAg.status = act.endStatus;
                if (act.endActivity) actorAg.activity = act.endActivity;
                actorAg.bubble = null;
              }
            }
            if (act.kind === 'qa_over_shoulder') {
              if (act.qaProbePlan && nextAgents[act.qaProbePlan.targetId]) {
                const probeT = Math.max(0, Math.min(1, (t - walkFrac) / Math.max(0.1, 1 - walkFrac)));
                const angle = probeT * Math.PI * 1.5;
                const midU = act.qaProbePlan.remote
                  ? act.qaProbePlan.auditorUV.u + 0.32
                  : act.qaProbePlan.auditorUV.u * 0.45 + act.qaProbePlan.targetUV.u * 0.55;
                const midV = act.qaProbePlan.remote
                  ? act.qaProbePlan.auditorUV.v + 0.16
                  : act.qaProbePlan.auditorUV.v * 0.45 + act.qaProbePlan.targetUV.v * 0.55;
                if (act.ephemeralRigPlan?.kind !== 'audit_spec_grid') {
                  nextAuditProbes = [
                    ...nextAuditProbes.filter((p) => p.auditorId !== actorId),
                    {
                      auditorId: actorId,
                      targetId: act.qaProbePlan.targetId,
                      verdict: act.verdict ?? 'PASS',
                      fromUV: { ...act.endUV },
                      toUV: { ...act.qaProbePlan.targetUV },
                    },
                  ];
                } else {
                  nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== actorId);
                }
                nextQaProbes.push({
                  id: act.qaProbePlan.id,
                  ...(act.qaProbePlan.runId ? { runId: act.qaProbePlan.runId } : {}),
                  ...(act.qaProbePlan.eventId ? { eventId: act.qaProbePlan.eventId } : {}),
                  auditorId: act.qaProbePlan.auditorId,
                  targetId: act.qaProbePlan.targetId,
                  ...(act.qaProbePlan.verdict ? { verdict: act.qaProbePlan.verdict } : {}),
                  orbUV: {
                    u: +(midU + Math.cos(angle) * 0.24).toFixed(3),
                    v: +(midV + Math.sin(angle) * 0.24).toFixed(3),
                  },
                  orbZ: 72,
                  targetUV: { ...act.qaProbePlan.targetUV },
                  targetZ: 56,
                  progress: probeT,
                  ...(act.qaProbePlan.remote ? { remote: true } : {}),
                });
              } else {
                nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== actorId);
              }
            }
          }
          mutated = true;
        } else {
          if (actorAg) {
            actorAg.u = act.endUV.u;
            actorAg.v = act.endUV.v;
            actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
            actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
            actorAg.pose = act.restoreActorPose ?? act.endPose;
            if (act.restoreActorFacing ?? act.endFacing) {
              actorAg.facing = act.restoreActorFacing ?? act.endFacing!;
            }
            actorAg.stationKey = act.endStationKey ?? null;
            actorAg.groupKey = act.endGroupKey ?? null;
            actorAg.chairSlot = act.endChairSlot ?? null;
            actorAg.path = [];
            actorAg.targetStation = null;
            const preserveReceipt =
              Boolean(beat.protectPartnerReceipt) && actorAg.status === 'RECEIVED DOSSIER';
            if (!preserveReceipt) {
              if (act.endStatus) actorAg.status = act.endStatus;
              if (act.endActivity) actorAg.activity = act.endActivity;
              actorAg.bubble = null;
            }
          }
          if (act.kind === 'qa_over_shoulder') {
            nextAuditProbes = nextAuditProbes.filter((p) => p.auditorId !== actorId);
            const partnerAg = act.targetAgentId ? nextAgents[act.targetAgentId] : undefined;
            if (
              partnerAg &&
              partnerAg.status !== 'NEEDS YOU' &&
              state.pendingApprovalGate?.agentId !== act.targetAgentId
            ) {
              if (act.restoreTargetPose) partnerAg.pose = act.restoreTargetPose;
              if (act.restoreTargetFacing) partnerAg.facing = act.restoreTargetFacing;
              partnerAg.bubble = null;
            }
          }
          queue.shift();
          if (queue.length === 0) liveActorQueues.delete(actorId);
          mutated = true;
        }
      }
    }
    if (sealedCurrentOutboxProp) {
      nextPropState = { ...nextPropState, boxesUnpacked: false, execApprovedSeal: true };
    }

    if (!mutated) {
      const stillAny =
        liveActorQueues.size > 0 ||
        supersededOutboxSeals.length > 0 ||
        liveCalloutTracks.length > 0 ||
        liveVoiceTracks.length > 0 ||
        liveCelebrationTracks.length > 0 ||
        liveOutboxGlowRemainingMs > 0;
      return { patch: {}, anyLiveActsActive: stillAny, fxToSpawn, toasts };
    }

    const calloutSnap = snapshotCalloutsAndVoices(
      state.pendingApprovalGate,
      nextAgents,
      state.teamId,
    );
    const anyLiveActsActive =
      liveActorQueues.size > 0 ||
      supersededOutboxSeals.length > 0 ||
      liveCalloutTracks.length > 0 ||
      liveVoiceTracks.length > 0 ||
      liveCelebrationTracks.length > 0 ||
      liveOutboxGlowRemainingMs > 0;
    const freshForSync = stateAccess.getState();
    const beatRunId = freshForSync.activeRunId ?? freshForSync.activeLiveThreadId;
    const beatThreadSync = beatRunId
      ? syncBoundLiveThreadPatch({
          state: freshForSync,
          runId: beatRunId,
          entries: nextThread,
          outputs: nextOutputs,
          status: nextStatus,
          title: freshForSync.activeRunTitle,
          agentIds: freshForSync.activeAgentIds,
          loadouts: freshForSync.agentLoadouts,
        })
      : {};

    return {
      patch: {
        threadEntries: nextThread,
        retainedThreadsByRun: nextRetained,
        archivedOutputs: nextOutputs,
        archivedOutputCount: nextOutputCount,
        selectedOutputId: nextSelectedOutId,
        workflowRunStatus: nextStatus,
        propState: nextPropState,
        liveCarriedByAgent: nextCarried,
        livePostureRings: nextPostureRings,
        liveAuditProbes: nextAuditProbes,
        liveEphemeralProps: nextEphemeralProps,
        livePropPresentationOverrides: nextPropOverrides,
        liveAgentPresentation: nextAgentPresentation,
        liveVoiceProjections: calloutSnap.voiceProjections,
        liveConversationCallouts: calloutSnap.callouts,
        liveQaProbes: nextQaProbes,
        liveSmartTransfers: nextSmartTransfers,
        liveCelebrations: liveCelebrationTracks.map((tr) => ({ ...tr.cue })),
        liveOutboxArrivalProgress:
          liveOutboxGlowRemainingMs > 0
            ? Math.max(0, Math.min(1, 1 - liveOutboxGlowRemainingMs / 900))
            : null,
        ...beatThreadSync,
      },
      anyLiveActsActive,
      fxToSpawn,
      toasts,
    };
  }

  function advanceAdapter(clampedDt: number): boolean {
    const state = stateAccess.getState();
    let active = false;
    if (!state.freeze && clampedDt > 0 && adapter.advanceByMs) {
      if (adapter.advanceByMs(clampedDt * 1000)) {
        active = true;
      }
    }
    const fresh = stateAccess.getState();
    if (
      !fresh.freeze &&
      (fresh.workflowRunStatus === 'running' ||
        liveActorQueues.size > 0 ||
        supersededOutboxSeals.length > 0)
    ) {
      active = true;
    }
    return active;
  }

  function subscribeToAdapter() {
    if (unsubscribeAdapter) {
      unsubscribeAdapter();
      unsubscribeAdapter = null;
    }
    unsubscribeAdapter = adapter.subscribe(handleRuntimeEvent);
  }

  function setActiveAdapter(nextAdapter: AgentRuntimeAdapter) {
    if (adapter === nextAdapter) {
      subscribeToAdapter();
      return;
    }
    if (unsubscribeAdapter) {
      unsubscribeAdapter();
      unsubscribeAdapter = null;
    }
    if (adapter !== defaultMockAdapter) {
      adapter.dispose();
    }
    adapter = nextAdapter;
    unsubscribeAdapter = adapter.subscribe(handleRuntimeEvent);
  }

  function resetLiveTargetViewState() {
    if (stateAccess.isDisposed()) return;
    const state = stateAccess.getState();
    const prevActiveRunId = activeRunId;
    activeRunId = null;
    liveActorQueues.clear();
    supersededOutboxSeals.length = 0;
    suspendedDossierDeliveries.length = 0;
    stagedArchiveKeys.clear();
    committedArchiveKeys.clear();
    celebratedArchiveKeys.clear();
    liveCalloutTracks.length = 0;
    liveVoiceTracks.length = 0;
    liveCelebrationTracks.length = 0;
    celebrationBaselineByAgent.clear();
    liveOutboxGlowRemainingMs = 0;
    reservedOutputIds.clear();
    approvedSealingContextByRun.clear();
    unarchivedApprovedGatesByRunAuthor.clear();
    lastOutputKindByRun.clear();
    lifecycleObservationsByRun.clear();
    workflowCountedRelays.clear();
    relayThreadEntryMap.clear();

    const nextAgents = spatial.cloneAgents(state.agents);
    for (const ag of Object.values(nextAgents)) {
      if (ag.status === 'NEEDS YOU' || ag.bubble !== null) {
        ag.status = 'IDLE';
        ag.bubble = null;
        if (ag.pose === 'stand_tablet' || ag.pose === 'cheer' || ag.pose === 'clap') {
          ag.pose = 'walk';
        }
      }
      if (ag.targetStation && (ag.targetStation.status === 'NEEDS YOU' || ag.targetStation.bubble !== null)) {
        const tsPose = ag.targetStation.pose;
        ag.targetStation = Object.assign({}, ag.targetStation, {
          status: 'IDLE',
          bubble: null,
          pose: tsPose === 'stand_tablet' || tsPose === 'cheer' || tsPose === 'clap' ? 'walk' : tsPose,
        });
      }
    }

    const activeLiveThread =
      state.activeLiveThreadId !== null ? state.threadsById[state.activeLiveThreadId] : undefined;
    const viewingActiveLiveThread =
      state.displayedThreadId !== null &&
      (state.displayedThreadId === state.activeLiveThreadId ||
        (state.threadsById[state.displayedThreadId]?.origin !== 'recorded' &&
          state.displayedThreadId === prevActiveRunId));
    const cleanedThreadsById = { ...state.threadsById };
    const cleanedThreadIdsBySquad = { ...state.threadIdsBySquad };
    if (activeLiveThread && activeLiveThread.origin !== 'recorded') {
      delete cleanedThreadsById[activeLiveThread.threadId];
      const squadList = cleanedThreadIdsBySquad[activeLiveThread.squadId];
      if (squadList) {
        cleanedThreadIdsBySquad[activeLiveThread.squadId] = squadList.filter(
          (id) => id !== activeLiveThread.threadId,
        );
      }
    }

    stateAccess.commit({
      activeRunId: null,
      activeLiveThreadId: null,
      viewedThreadRunId: null,
      displayedThreadId:
        viewingActiveLiveThread ||
        (state.displayedThreadId !== null && !cleanedThreadsById[state.displayedThreadId])
          ? null
          : state.displayedThreadId,
      retainedThreadsByRun: {},
      threadsById: cleanedThreadsById,
      threadIdsBySquad: cleanedThreadIdsBySquad,
      agents: nextAgents,
      workflowRunStatus: 'idle',
      activeRunTitle: null,
      pendingApprovalGate: null,
      threadEntries: [],
      activeDossierRelay: null,
      floatingFx: [],
      runtimeMutationConflict: null,
      liveCarriedByAgent: {},
      livePostureRings: [],
      liveAuditProbes: [],
      liveEphemeralProps: [],
      livePropPresentationOverrides: [],
      liveAgentPresentation: {},
      liveVoiceProjections: [],
      liveConversationCallouts: [],
      liveQaProbes: [],
      liveSmartTransfers: [],
      liveCelebrations: [],
      liveOutboxArrivalProgress: null,
    });
    replay?.onLiveGateUpdated(null);
  }

  function restoreDefaultMockAdapter() {
    if (adapter === defaultMockAdapter) {
      if (!unsubscribeAdapter) {
        unsubscribeAdapter = adapter.subscribe(handleRuntimeEvent);
      }
      return;
    }
    if (unsubscribeAdapter) {
      unsubscribeAdapter();
      unsubscribeAdapter = null;
    }
    adapter.dispose();
    adapter = defaultMockAdapter;
    unsubscribeAdapter = adapter.subscribe(handleRuntimeEvent);
  }

  function injectLiveReplayThread(
    descriptor: RuntimeReplayDescriptor,
    events: readonly RuntimeEvent[],
  ): string {
    const state = stateAccess.getState();
    const targetScope = descriptor.targetId?.trim() || 'local-host';
    const namespacedId = `live_replay:${targetScope}:${descriptor.id}`;
    const owningSquadId = state.teamId;
    const lockedRooms = state.rooms.map((r) => ({ ...r }));
    const entries: ThreadEntry[] = [];
    const archivedOutputs: ArchivedOutputEntry[] = [];
    const castSet = new Set<AgentId>();
    const participantLoadouts = spatial.cloneLoadouts(state.agentLoadouts);

    const chronological = [...events].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    for (const ev of chronological) {
      if (isValidAgentId(ev.from)) castSet.add(ev.from);
      if (isValidAgentId(ev.to)) castSet.add(ev.to);
      if (isValidAgentId(ev.agentId)) castSet.add(ev.agentId);
      if (ev.event === 'qa.completed' && isValidAgentId(ev.targetAgentId)) {
        castSet.add(ev.targetAgentId);
      }
    }
    const participantAgentIds =
      castSet.size > 0
        ? AGENT_ORDER.filter((id) => castSet.has(id))
        : [...state.activeAgentIds];
    const assignedAgents = spatial.assignAgentsForLayout(
      lockedRooms,
      participantAgentIds,
      {},
      false,
    );
    const workingSnapshot = projectCastFilteredSnapshot(
      buildStageWorldSnapshot({
        rooms: lockedRooms,
        activeAgentIds: participantAgentIds,
        agentLoadouts: participantLoadouts,
        agents: assignedAgents,
        propState: { ...state.propState },
        archivedOutputCount: 0,
        activeDossierRelay: null,
        camera: { camX: 0, camY: 18, camZoom: 0.88 },
      }),
      participantAgentIds,
    );

    const obsByEventId = new Map<
      string,
      { started?: LifecycleObservation; completed?: LifecycleObservation }
    >();
    let replaySeq = 0;

    for (const ev of chronological) {
      const fromAgentId = isValidAgentId(ev.from) ? ev.from : undefined;
      const toAgentId = isValidAgentId(ev.to) ? ev.to : undefined;
      const explicitSet = new Set<AgentId>();
      if (fromAgentId) explicitSet.add(fromAgentId);
      if (toAgentId) explicitSet.add(toAgentId);
      if (isValidAgentId(ev.agentId)) explicitSet.add(ev.agentId);
      const explicitAgentIds = AGENT_ORDER.filter((id) => explicitSet.has(id));
      const primaryActor = ev.agentId ?? toAgentId ?? fromAgentId ?? participantAgentIds[0] ?? 'ara';
      const safeReplayProvenance = normalizeRuntimeProvenance(ev.provenance);
      const lifecycle = ev.lifecycle === 'started' ? 'started' : 'completed';

      if (ev.eventId) {
        const pair = obsByEventId.get(ev.eventId) ?? {};
        obsByEventId.set(ev.eventId, {
          ...pair,
          [lifecycle]: {
            threadId: namespacedId,
            runId: namespacedId,
            eventId: ev.eventId,
            lifecycle,
            ts: ev.ts,
            startedAt: ev.startedAt,
            endedAt: ev.endedAt,
            durationMs: ev.durationMs,
            eventType: ev.event,
          },
        });
      }

      const existingIdx = ev.eventId ? entries.findIndex((item) => item.eventId === ev.eventId) : -1;
      const existing = existingIdx >= 0 ? entries[existingIdx] : null;
      const compiledActs = compileChoreography(ev, workingSnapshot);

      if (existing && lifecycle === 'completed') {
        entries[existingIdx] = {
          ...existing,
          ts: ev.endedAt ?? ev.ts,
          lifecycle: 'completed',
          endedAt: ev.endedAt ?? ev.ts,
          durationMs: resolveValidatedDurationMs(ev.durationMs, existing.startedAt, ev.endedAt ?? ev.ts),
          title: ev.title ?? existing.title,
          summary: ev.summary ?? existing.summary,
          verdict: ev.event === 'qa.completed' ? ev.verdict : existing.verdict,
          auditEngine: ev.event === 'qa.completed' ? ev.auditEngine : existing.auditEngine,
          delivered:
            ev.event === 'dossier.relayed'
              ? ev.to === 'archive'
                ? true
                : (ev.delivered ?? true)
              : existing.delivered,
          ...((safeReplayProvenance ?? existing.provenance)
            ? { provenance: safeReplayProvenance ?? existing.provenance }
            : {}),
          actScript: compiledActs.length > 0 ? compiledActs : existing.actScript,
        };
      } else if (!existing) {
        const entryId = `${namespacedId}_entry_${++replaySeq}`;
        entries.push({
          id: entryId,
          threadId: namespacedId,
          squadId: owningSquadId,
          eventId: ev.eventId,
          ts: ev.ts,
          lifecycle,
          startedAt: ev.startedAt ?? ev.ts,
          endedAt: lifecycle === 'completed' ? (ev.endedAt ?? ev.ts) : undefined,
          durationMs:
            lifecycle === 'completed'
              ? resolveValidatedDurationMs(ev.durationMs, ev.startedAt ?? ev.ts, ev.endedAt ?? ev.ts)
              : undefined,
          ingestSeq: replaySeq,
          runId: namespacedId,
          eventType: ev.event,
          title: ev.title ?? ev.event,
          summary: ev.summary ?? '',
          fromAgentId,
          toAgentId,
          explicitAgentIds,
          role: ev.role ?? participantLoadouts[primaryActor]?.role ?? 'orchestrator',
          mcp: 'mcp' in ev ? ev.mcp : undefined,
          verdict: ev.event === 'qa.completed' ? ev.verdict : undefined,
          auditEngine: ev.event === 'qa.completed' ? ev.auditEngine : undefined,
          pr: ev.pr,
          delivered:
            ev.event === 'dossier.relayed'
              ? ev.to === 'archive'
                ? true
                : (ev.delivered ?? true)
              : undefined,
          ...(safeReplayProvenance ? { provenance: safeReplayProvenance } : {}),
          snapshotBefore: workingSnapshot,
          actScript: compiledActs,
          dagBlockId: entryId,
        });
      }

      if (ev.event === 'output.archived') {
        const outNum = ev.outputNumber ?? archivedOutputs.length + 1;
        const outId = ev.outputId ?? `${namespacedId}_out_${outNum}`;
        archivedOutputs.push({
          id: outId,
          threadId: namespacedId,
          squadId: owningSquadId,
          number: outNum,
          title: ev.outputTitle ?? ev.title ?? `Archived Output #${outNum}`,
          summary: ev.summary ?? 'Historical live replay output.',
          markdownBody: ev.markdownBody ?? `### ${ev.outputTitle ?? 'Archived Output'}`,
          authorId: primaryActor,
          role: ev.role ?? participantLoadouts[primaryActor]?.role ?? 'creator',
          qaVerified: ev.qaVerified ?? true,
          archivedAt: ev.ts,
          destinationLabel: ev.destinationLabel ?? 'Output Outbox (Arcade & Supply)',
          pr: ev.pr,
          fieldReportPath: ev.fieldReportPath ?? ev.fieldReport,
          sourceRunId: namespacedId,
          ...(safeReplayProvenance ? { provenance: safeReplayProvenance } : {}),
          snapshotBeforeSeal: workingSnapshot,
          sealingActScript: compiledActs,
        });
      }
    }

    const dag = buildLiveThreadDagFromEntries({
      runId: namespacedId,
      entries,
      participantLoadouts,
      observations: obsByEventId,
    });

    const recordedThread: StudioThread = {
      threadId: namespacedId,
      squadId: owningSquadId,
      origin: 'recorded',
      title: descriptor.title,
      subtitle: descriptor.subtitle,
      status: 'completed',
      lockedRooms,
      participantLoadouts,
      participantAgentIds,
      entries,
      archivedOutputs,
      initialSnapshot: workingSnapshot,
      issueNumber: descriptor.issue,
      ...(dag ? { dag } : {}),
    };

    const prevIds = state.threadIdsBySquad[owningSquadId] ?? [];
    const nextIds = prevIds.includes(namespacedId) ? prevIds : [namespacedId, ...prevIds];
    stateAccess.commit({
      threadsById: {
        ...state.threadsById,
        [namespacedId]: recordedThread,
      },
      threadIdsBySquad: {
        ...state.threadIdsBySquad,
        [owningSquadId]: nextIds,
      },
      displayedSquadId: owningSquadId,
      displayedThreadId: namespacedId,
      lastViewedThreadBySquad: {
        ...state.lastViewedThreadBySquad,
        [owningSquadId]: namespacedId,
      },
      inspectorOpen: true,
      desktopInspectorTab: 'thread',
      mobileAgentSubTab: 'thread',
      timelineOpen: true,
      timelineView: 'timeline',
      commandPopoverKind: null,
    });

    return namespacedId;
  }

  function initializeHarnessScenario(scenario: HarnessScenarioParam) {
    suspendedDossierDeliveries.length = 0;
    instantChoreographySnap = true;
    silentChoreography = true;
    try {
      const state = stateAccess.getState();
      const outMeta = spatial.resolveOutboxMeta(state.rooms);
      if (scenario === 'hitl') {
        adapter.startRun({
          scenarioId: 'launch_campaign',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        flushAdapterSynchronously();
      } else if (scenario === 'completed') {
        adapter.startRun({
          scenarioId: 'launch_campaign',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        flushAdapterSynchronously();
        const freshGate = stateAccess.getState().pendingApprovalGate;
        if (freshGate) {
          adapter.resolveApprovalGate({
            gateId: freshGate.gateId,
            decision: 'approved',
          });
          flushAdapterSynchronously();
        }
      } else if (scenario === 'parallel') {
        adapter.startRun({
          scenarioId: 'parallel',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        if (state.freeze) {
          // Flush only through the 3 parallel started tasks (kai, zoe, remi), never draining to completion
          for (let i = 0; i < 3; i++) {
            adapter.flushNextStep?.();
          }
        } else {
          ensureAnimationLoop();
        }
      } else if (scenario === 'factory4') {
        applyFactorySprintLoadoutOverride();
        const fresh = stateAccess.getState();
        adapter.startRun({
          scenarioId: 'factory_issue_4',
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: Math.max(fresh.archivedOutputCount, highestReservedOutputNumber) + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        flushAdapterSynchronously();
      } else if (scenario === 'factory2') {
        applyFactorySprintLoadoutOverride();
        const fresh = stateAccess.getState();
        adapter.startRun({
          scenarioId: 'factory_issue_2',
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: Math.max(fresh.archivedOutputCount, highestReservedOutputNumber) + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        flushAdapterSynchronously();
      } else if (
        scenario === 'choreo-easel' ||
        scenario === 'choreo-diff' ||
        scenario === 'choreo-audit' ||
        scenario === 'choreo-outbox' ||
        scenario === 'choreo-comms' ||
        scenario === 'choreo-qa-verdicts' ||
        scenario === 'choreo-transfer' ||
        scenario === 'choreo-celebrate'
      ) {
        if (!state.freeze) return;
        const bundle = buildChoreoHarnessBundle(scenario);
        activeRunId = bundle.runId;
        const existingSquadThreads = state.threadIdsBySquad[bundle.squadId] ?? [];
        const choreoThread: StudioThread = {
          threadId: bundle.runId,
          squadId: bundle.squadId,
          origin: 'live',
          title: bundle.title,
          status: 'completed',
          lockedRooms: bundle.rooms.map((r) => ({ ...r })),
          participantLoadouts: bundle.agentLoadouts,
          participantAgentIds: [...bundle.activeAgentIds],
          entries: bundle.entries,
          archivedOutputs: [],
        };
        stateAccess.commit({
          rooms: bundle.rooms,
          teamId: bundle.squadId,
          displayedSquadId: bundle.squadId,
          displayedThreadId: bundle.runId,
          activeLiveThreadId: bundle.runId,
          threadsById: {
            ...state.threadsById,
            [bundle.runId]: choreoThread,
          },
          threadIdsBySquad: {
            ...state.threadIdsBySquad,
            [bundle.squadId]: existingSquadThreads.includes(bundle.runId)
              ? existingSquadThreads
              : [bundle.runId, ...existingSquadThreads],
          },
          viewedThreadRunId: null,
          activeRunId: bundle.runId,
          activeRunTitle: bundle.title,
          workflowRunStatus: 'completed',
          activeAgentIds: bundle.activeAgentIds,
          agentLoadouts: bundle.agentLoadouts,
          agents: bundle.agents,
          propState: bundle.propState,
          archivedOutputs: [],
          archivedOutputCount: bundle.previewSnapshot.archivedOutputCount ?? 0,
          selectedOutputId: null,
          pendingApprovalGate: null,
          activeDossierRelay: null,
          threadEntries: bundle.entries,
          retainedThreadsByRun: {
            ...state.retainedThreadsByRun,
            [bundle.runId]: bundle.entries,
          },
          liveCarriedByAgent: bundle.previewSnapshot.carriedByAgent,
          livePostureRings: bundle.previewSnapshot.postureRings,
          liveAuditProbes: bundle.previewSnapshot.auditProbes,
          liveEphemeralProps: bundle.previewSnapshot.ephemeralProps,
          livePropPresentationOverrides: [
            ...(bundle.previewSnapshot.propPresentationOverrides ?? []),
          ],
          liveAgentPresentation: bundle.previewSnapshot.agentPresentation ?? {},
          liveVoiceProjections: [...(bundle.previewSnapshot.voiceProjections ?? [])],
          liveConversationCallouts: [...(bundle.previewSnapshot.conversationCallouts ?? [])],
          liveQaProbes: [...(bundle.previewSnapshot.qaProbes ?? [])],
          liveSmartTransfers: [...(bundle.previewSnapshot.smartTransfers ?? [])],
          liveCelebrations: [...(bundle.previewSnapshot.celebrations ?? [])],
          liveOutboxArrivalProgress: bundle.previewSnapshot.outboxArrivalProgress ?? null,
          camX: bundle.previewSnapshot.camera.camX,
          camY: bundle.previewSnapshot.camera.camY,
          camZoom: bundle.previewSnapshot.camera.camZoom,
        });
      }
    } finally {
      instantChoreographySnap = false;
      silentChoreography = false;
    }
  }

  function disposeRuntime() {
    if (unsubscribeAdapter) {
      unsubscribeAdapter();
      unsubscribeAdapter = null;
    }
    adapter.dispose();
    activeRunId = null;
    archiveSeq = 0;
    highestReservedOutputNumber = 0;
    liveActorQueues.clear();
    supersededOutboxSeals.length = 0;
    suspendedDossierDeliveries.length = 0;
    stagedArchiveKeys.clear();
    committedArchiveKeys.clear();
    celebratedArchiveKeys.clear();
    liveCalloutTracks.length = 0;
    liveVoiceTracks.length = 0;
    liveCelebrationTracks.length = 0;
    celebrationBaselineByAgent.clear();
    liveOutboxGlowRemainingMs = 0;
    reservedOutputIds.clear();
    approvedSealingContextByRun.clear();
    unarchivedApprovedGatesByRunAuthor.clear();
    lastOutputKindByRun.clear();
    lifecycleObservationsByRun.clear();
    workflowCountedRelays.clear();
    relayThreadEntryMap.clear();
    preReplaySnapshot = null;
  }

  function ensureCanStartLiveRun(state: WorkspaceState): boolean {
    if (!state.liveEnabled) return true;
    if (state.runtimePhase !== 'connected' || !state.runtimeCapabilities.canStartRuns) {
      const reason =
        state.runtimeCapabilities.readOnlyReason ??
        state.runtimeError ??
        'Live runtime is disconnected or read-only.';
      stateAccess.commit({ runtimeError: reason });
      chrome.showToast({ kind: 'icon', icon: 'ui_lock' }, reason);
      return false;
    }
    return true;
  }

  function ensureLiveGateMatchesActiveTarget(
    state: WorkspaceState,
    gate: PendingApprovalGate,
  ): boolean {
    if (!state.liveEnabled || !gate.targetId) {
      return true;
    }
    const activeTargetId = state.runtimeCapabilities.targets?.activeTargetId;
    if (!activeTargetId || gate.targetId === activeTargetId) {
      return true;
    }
    const mismatchMsg = `Approval Gate "${gate.gateId}" belongs to target "${gate.targetId}", not active target "${activeTargetId}".`;
    stateAccess.commit({
      pendingApprovalGate: null,
      runtimeError: mismatchMsg,
      runtimeMutationConflict: {
        gateId: gate.gateId,
        message: mismatchMsg,
        recoveryHint:
          'Switch back to the owning runtime target before resolving this Approval Gate.',
        currentVersion: gate.version,
      },
    });
    replay?.onLiveGateUpdated(null);
    chrome.showToast({ kind: 'icon', icon: 'ui_alert' }, mismatchMsg);
    return false;
  }

  function ensureCanResolveLiveGate(state: WorkspaceState): boolean {
    if (!state.liveEnabled) return true;
    if (state.runtimePhase !== 'connected' || !state.runtimeCapabilities.canResolveGates) {
      const reason =
        state.runtimeCapabilities.readOnlyReason ??
        state.runtimeError ??
        'Approval Gate decisions are locked in read-only mode.';
      stateAccess.commit({ runtimeError: reason });
      chrome.showToast({ kind: 'icon', icon: 'proto_hitl' }, reason);
      return false;
    }
    return true;
  }

  function handleAsyncLiveMutationFailure(
    err: unknown,
    opts?: { gateId?: string; restorePrompt?: string },
  ): void {
    const isMutErr = err instanceof LiveRuntimeMutationError;
    const message = err instanceof Error ? err.message : 'Live runtime request failed.';
    if (isMutErr && err.code === 'CONFLICT') {
      stateAccess.commit({
        runtimeMutationConflict: {
          gateId: opts?.gateId,
          message,
          recoveryHint: err.recoveryHint,
          currentVersion: err.currentVersion,
        },
        runtimeError: message,
      });
    } else {
      stateAccess.commit({
        runtimeError: message,
        ...(opts?.restorePrompt !== undefined ? { commandPrompt: opts.restorePrompt } : {}),
      });
    }
    chrome.showToast({ kind: 'icon', icon: 'ui_alert' }, message);
  }

  const actions = {
    submitCommandPrompt() {
      const preState = stateAccess.getState();
      if (
        !selectIsViewingAuthoritativeLiveRun(preState) ||
        selectDisplayedThread(preState)?.origin === 'recorded'
      ) {
        return;
      }
      if (!ensureCanStartLiveRun(preState)) {
        return;
      }
      const requestedTarget = preState.commandMention;
      let targetRemovedOnRestore = false;

      if (preState.factoryReplayActive && preReplaySnapshot) {
        restorePreReplayLoadoutsInternal({ silentToast: true });
        const postRestore = stateAccess.getState();
        if (
          requestedTarget !== 'squad' &&
          !postRestore.activeAgentIds.includes(requestedTarget)
        ) {
          targetRemovedOnRestore = true;
          stateAccess.commit({
            commandPopoverKind: null,
          });
          chrome.showToast(
            { kind: 'portrait', agentId: postRestore.selectedAgentId },
            `${AGENT_ROSTER[requestedTarget].name} left after replay; restored target to @${AGENT_ROSTER[postRestore.selectedAgentId].name} — press Run to dispatch`,
          );
        }
      }

      if (targetRemovedOnRestore) {
        return;
      }

      const state = stateAccess.getState();
      const promptText = state.commandPrompt;
      if (state.liveEnabled && !promptText.trim()) {
        chrome.showToast(
          { kind: 'icon', icon: 'ui_alert' },
          'Enter a prompt before starting a live run.',
        );
        return;
      }
      const targetMention = state.commandMention;
      const outMeta = spatial.resolveOutboxMeta(state.rooms);

      stateAccess.commit({
        ...chrome.openThreadAfterSubmit({ clearPrompt: true }),
        displayedSquadId: state.teamId,
        displayedThreadId: null,
        pendingSquadSwitchId: null,
        displayedCamera: null,
        runtimeMutationConflict: null,
      });

      suspendedDossierDeliveries.length = 0;
      startAdapterRunWithChoreography(() => {
        const fresh = stateAccess.getState();
        const result = adapter.startRun({
          prompt: promptText,
          target: targetMention,
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: Math.max(fresh.archivedOutputCount, highestReservedOutputNumber) + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        if (fresh.liveEnabled) {
          void Promise.resolve(result).catch((err) =>
            handleAsyncLiveMutationFailure(err, { restorePrompt: promptText }),
          );
        }
      });
    },

    runScenarioPreset(scenarioId: ScenarioPresetId) {
      const initialState = stateAccess.getState();
      if (
        !selectIsViewingAuthoritativeLiveRun(initialState) ||
        selectDisplayedThread(initialState)?.origin === 'recorded'
      ) {
        return;
      }
      if (!ensureCanStartLiveRun(initialState)) {
        return;
      }
      if (!isKnownScenarioPresetId(scenarioId)) {
        return;
      }
      const isFactoryReplay = isKnownFactoryReplayId(scenarioId);
      if (isFactoryReplay) {
        applyFactorySprintLoadoutOverride();
      } else if (stateAccess.getState().factoryReplayActive && preReplaySnapshot) {
        restorePreReplayLoadoutsInternal({ silentToast: true });
      }

      const state = stateAccess.getState();
      const outMeta = spatial.resolveOutboxMeta(state.rooms);
      stateAccess.commit({
        ...chrome.openThreadAfterSubmit(),
        displayedSquadId: state.teamId,
        displayedThreadId: null,
        pendingSquadSwitchId: null,
        displayedCamera: null,
        runtimeMutationConflict: null,
      });

      suspendedDossierDeliveries.length = 0;
      startAdapterRunWithChoreography(() => {
        const fresh = stateAccess.getState();
        const result = adapter.startRun({
          scenarioId,
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: Math.max(fresh.archivedOutputCount, highestReservedOutputNumber) + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        if (fresh.liveEnabled) {
          void Promise.resolve(result).catch((err) => handleAsyncLiveMutationFailure(err));
        }
      });
    },

    approvePendingGate() {
      const state = stateAccess.getState();
      if (!selectIsViewingAuthoritativeLiveRun(state)) return;
      if (!ensureCanResolveLiveGate(state)) return;
      const gate = state.pendingApprovalGate;
      if (!gate) return;
      if (!ensureLiveGateMatchesActiveTarget(state, gate)) return;

      startAdapterRunWithChoreography(() => {
        const result = adapter.resolveApprovalGate({
          gateId: gate.gateId,
          runId: gate.runId,
          decision: 'approved',
          ...(gate.version ? { expectedVersion: gate.version } : {}),
          ...(gate.targetId ? { targetId: gate.targetId } : {}),
        });
        if (stateAccess.getState().liveEnabled) {
          void Promise.resolve(result).catch((err) =>
            handleAsyncLiveMutationFailure(err, { gateId: gate.gateId }),
          );
        }
      });
    },

    requestApprovalRevisions(feedback: string) {
      const state = stateAccess.getState();
      if (!selectIsViewingAuthoritativeLiveRun(state)) return;
      if (!ensureCanResolveLiveGate(state)) return;
      const gate = state.pendingApprovalGate;
      if (!gate) return;
      if (!ensureLiveGateMatchesActiveTarget(state, gate)) return;

      startAdapterRunWithChoreography(() => {
        const result = adapter.resolveApprovalGate({
          gateId: gate.gateId,
          runId: gate.runId,
          decision: 'revisions_requested',
          feedback,
          ...(gate.version ? { expectedVersion: gate.version } : {}),
          ...(gate.targetId ? { targetId: gate.targetId } : {}),
        });
        if (stateAccess.getState().liveEnabled) {
          void Promise.resolve(result).catch((err) =>
            handleAsyncLiveMutationFailure(err, { gateId: gate.gateId }),
          );
        }
      });
    },

    requestOutputRevisions(outputId: string, feedback: string) {
      const state = stateAccess.getState();
      if (
        !selectIsViewingAuthoritativeLiveRun(state) ||
        selectDisplayedThread(state)?.origin === 'recorded'
      ) {
        return;
      }
      if (!ensureCanStartLiveRun(state) || !ensureCanResolveLiveGate(state)) {
        return;
      }
      const targetOutput = state.archivedOutputs.find((item) => item.id === outputId);
      if (!targetOutput) return;
      if (state.factoryReplayActive && preReplaySnapshot) {
        restorePreReplayLoadoutsInternal({ silentToast: true });
      }
      const freshState = stateAccess.getState();
      const outMeta = spatial.resolveOutboxMeta(freshState.rooms);
      const revisionPrompt = feedback.trim() || `Revise ${targetOutput.title}`;

      stateAccess.commit({
        ...chrome.openThreadAfterSubmit(),
        displayedSquadId: freshState.teamId,
        displayedThreadId: null,
        pendingSquadSwitchId: null,
        displayedCamera: null,
        runtimeMutationConflict: null,
      });

      suspendedDossierDeliveries.length = 0;
      startAdapterRunWithChoreography(() => {
        const current = stateAccess.getState();
        const result = adapter.startRun({
          prompt: revisionPrompt,
          target: targetOutput.authorId,
          activeAgentIds: current.activeAgentIds,
          agentLoadouts: current.agentLoadouts,
          nextOutputNumber: Math.max(current.archivedOutputCount, highestReservedOutputNumber) + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
          outboxDestinationLabel: outMeta.destinationLabel,
        });
        if (current.liveEnabled) {
          void Promise.resolve(result).catch((err) => handleAsyncLiveMutationFailure(err));
        }
      });
    },
  };

  return {
    actions,
    advanceAdapter,
    applyLandedRelay,
    commitManualRelay,
    consumePreReplayLoadouts,
    subscribeToAdapter,
    setActiveAdapter,
    restoreDefaultMockAdapter,
    resetLiveTargetViewState,
    injectLiveReplayThread,
    initializeHarnessScenario,
    stepLiveActs,
    disposeRuntime,
  };
}
