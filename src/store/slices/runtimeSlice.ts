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
  compileChoreography,
  composeApprovedSealingScript,
} from '../../engine/choreography';
import { collectStationGroups } from '../../engine/coordination';
import type { ToastIcon } from '../../engine/icons';
import { MockScenarioAdapter } from '../../engine/mockScenarioAdapter';
import { facingFromDelta } from '../../engine/pathfinding';
import { MCP_MODULES, ROLES_SPEC } from '../../engine/roles';
import { interpolateRelayPoint, resolveStationByCapability } from '../../engine/spatialLoops';
import type {
  AgentCarriedAttachment,
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  ApprovalGateKind,
  ArchivedOutputEntry,
  ChoreographyAct,
  DossierRelayState,
  FloatingFxPayload,
  HarnessScenarioParam,
  PendingApprovalGate,
  RoomModuleInstance,
  RuntimeEvent,
  ScenarioPresetId,
  StageAuditProbeOverlay,
  StagePostureRingState,
  StageWorldSnapshot,
  ThreadEntry,
} from '../../engine/types';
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
): ArchivedOutputEntry {
  const { destinationLabel, degradedFallback } = resolveOutboxMeta(rooms);
  return {
    id: 'output_8',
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
      actorId: AgentId;
      recipientId: AgentId;
      label: string;
      threadEntryId: string;
      act: ChoreographyAct;
      elapsedMs: number;
      durationMs: number;
      handoffDelivered: boolean;
    }
  | {
      kind: 'outbox_seal';
      actorId: AgentId;
      act: ChoreographyAct;
      elapsedMs: number;
      durationMs: number;
      archiveIdentityKey: string;
      stagedOutput: ArchivedOutputEntry;
      outputNumber: number;
      toastText: string;
    };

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

  const adapter: AgentRuntimeAdapter =
    customAdapter ??
    new MockScenarioAdapter({
      onReplayDrained: handleFactoryReplayDrained,
    });

  let threadSeq = 1;
  let instantChoreographySnap = false;
  let silentChoreography = false;
  const workflowCountedRelays = new Set<string>();
  const relayThreadEntryMap = new Map<string, string>();
  const liveActorQueues = new Map<AgentId, LiveActorBeat[]>();
  const committedArchiveKeys = new Set<string>();
  const approvedSealingContextByRun = new Map<
    string,
    { snapshotBefore: StageWorldSnapshot; acts: readonly ChoreographyAct[] }
  >();
  let preReplaySnapshot: {
    loadouts: Record<AgentId, AgentLoadout>;
    activeAgentIds: AgentId[];
    selectedAgentId: AgentId;
  } | null = null;
  let unsubscribeAdapter: (() => void) | null = null;

  function hasPendingOutboxSealBeat(): boolean {
    for (const beats of liveActorQueues.values()) {
      if (beats.some((b) => b.kind === 'outbox_seal')) return true;
    }
    return false;
  }

  function enqueueActorBeat(actorId: AgentId, beat: LiveActorBeat) {
    const queue = liveActorQueues.get(actorId) ?? [];
    queue.push(beat);
    liveActorQueues.set(actorId, queue);
  }

  function clearActorQueueForGate(actorId: AgentId) {
    liveActorQueues.delete(actorId);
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
    recipientAg.bubble = 'bulb';
    recipientAg.status = 'RECEIVED DOSSIER';
    recipientAg.activity = `Received ${label} from ${AGENT_ROSTER[fromAgentId].name}`;
    return true;
  }

  function sealManualOutputRelay(opts: {
    authorId: AgentId;
    label: string;
    rooms: readonly RoomModuleInstance[];
    loadouts: Record<AgentId, AgentLoadout>;
    prevOutputCount: number;
    prevOutputs: ArchivedOutputEntry[];
    prevThreadEntries: ThreadEntry[];
  }) {
    const nextOutputCount = opts.prevOutputCount + 1;
    const outMeta = spatial.resolveOutboxMeta(opts.rooms);
    const authorRole = opts.loadouts[opts.authorId]?.role ?? 'creator';
    const outId = `output_${nextOutputCount}`;
    const sealedTitle = `${AGENT_ROSTER[opts.authorId].name} Verified Output`;
    const newOutEntry: ArchivedOutputEntry = {
      id: outId,
      number: nextOutputCount,
      title: sealedTitle,
      summary: `Sealed ${opts.label} at ${outMeta.destinationLabel}.`,
      markdownBody: [
        `### OUTPUT #${nextOutputCount}: ${sealedTitle}`,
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
      ts: '2026-12-02T09:42:00Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T09:42:00Z',
      endedAt: '2026-12-02T09:42:00Z',
      ingestSeq: ++ingestSeq,
      runId: 'manual',
      eventType: 'output.archived',
      title: `OUTPUT #${nextOutputCount} Sealed`,
      summary: `Archived ${sealedTitle} at ${outMeta.destinationLabel}.`,
      fromAgentId: opts.authorId,
      role: authorRole,
    };
    return {
      nextOutputCount,
      nextArchivedOutputs,
      nextSelectedOutputId: outId,
      nextThreadEntries: [...opts.prevThreadEntries, archThreadEntry],
      toastText: `Sealed OUTPUT #${nextOutputCount} at ${outMeta.destinationLabel}`,
    };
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
    const fromAgentId = isValidAgentId(ev.from) ? ev.from : undefined;
    const toAgentId = isValidAgentId(ev.to) ? ev.to : undefined;
    const primaryActor = ev.agentId ?? toAgentId ?? fromAgentId;

    const isSameRunPairedEvent =
      Boolean(ev.eventId) &&
      state.threadEntries.some(
        (item) => item.eventId === ev.eventId && item.runId === runId,
      );
    const existingForRun =
      ev.event === 'run.started' && !isSameRunPairedEvent
        ? []
        : state.threadEntries;
    const matchedIdx =
      ev.eventId
        ? existingForRun.findIndex(
            (item) => item.eventId === ev.eventId && item.runId === runId,
          )
        : -1;
    const matchedEntry = matchedIdx >= 0 ? existingForRun[matchedIdx] : null;
    const isStartLifecycle = ev.lifecycle === 'started';

    // Strict idempotency for duplicate completions or duplicate active starts
    if (matchedEntry) {
      if (matchedEntry.lifecycle === 'completed') {
        return;
      }
      if (matchedEntry.lifecycle === 'started' && isStartLifecycle) {
        return;
      }
    }

    const snapshotBefore = buildStageSnapshotFromState(state);
    const compiledActs = compileChoreography(ev, snapshotBefore);
    const effectiveLifecycle = isStartLifecycle ? 'started' : 'completed';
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
      liveActorQueues.clear();
      relayThreadEntryMap.clear();
      entryId = `thread_${++threadSeq}`;
      const startEntry: ThreadEntry = {
        id: entryId,
        eventId: ev.eventId,
        ts: ev.ts,
        lifecycle: effectiveLifecycle,
        startedAt,
        endedAt,
        durationMs,
        ingestSeq: ++ingestSeq,
        runId,
        eventType: ev.event,
        title: ev.title ?? 'Workflow Event',
        summary: ev.summary ?? '',
        fromAgentId,
        toAgentId,
        role: ev.role ?? (primaryActor ? state.agentLoadouts[primaryActor]?.role : undefined),
        mcp: undefined,
        verdict: undefined,
        auditEngine: undefined,
        pr: ev.pr,
        snapshotBefore,
        actScript: compiledActs,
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
        endedAt,
        durationMs,
        title: ev.title ?? matchedEntry.title,
        summary: ev.summary ?? matchedEntry.summary,
        verdict: ev.event === 'qa.completed' ? ev.verdict : matchedEntry.verdict,
        auditEngine: ev.event === 'qa.completed' ? ev.auditEngine : matchedEntry.auditEngine,
        pr: ev.pr ?? matchedEntry.pr,
        delivered:
          ev.event === 'dossier.relayed'
            ? (ev.delivered ?? matchedEntry.delivered)
            : matchedEntry.delivered,
        snapshotBefore: matchedEntry.snapshotBefore ?? snapshotBefore,
        actScript:
          matchedEntry.actScript && matchedEntry.actScript.length > 0
            ? matchedEntry.actScript
            : compiledActs,
      };
      nextThread = existingForRun.map((item, idx) =>
        idx === matchedIdx ? updatedEntry : item,
      );
      nextRetained = {
        ...nextRetained,
        [runId]: nextThread,
      };
    } else {
      entryId = `thread_${++threadSeq}`;
      const newEntry: ThreadEntry = {
        id: entryId,
        eventId: ev.eventId,
        ts: endedAt ?? ev.ts,
        lifecycle: effectiveLifecycle,
        startedAt,
        endedAt,
        durationMs,
        ingestSeq: ++ingestSeq,
        runId,
        eventType: ev.event,
        title: ev.title ?? 'Workflow Event',
        summary: ev.summary ?? '',
        fromAgentId,
        toAgentId,
        role: ev.role ?? (primaryActor ? state.agentLoadouts[primaryActor]?.role : undefined),
        mcp: 'mcp' in ev ? ev.mcp : undefined,
        verdict: ev.event === 'qa.completed' ? ev.verdict : undefined,
        auditEngine: ev.event === 'qa.completed' ? ev.auditEngine : undefined,
        pr: ev.pr,
        delivered:
          ev.event === 'dossier.relayed'
            ? (ev.delivered ?? !(!instantChoreographySnap && !state.freeze && autoAnimate))
            : undefined,
        snapshotBefore,
        actScript: compiledActs,
      };
      nextThread = [...state.threadEntries, newEntry];
      nextRetained = {
        ...nextRetained,
        [runId]: nextThread,
      };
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
        break;
      }

      case 'task.assigned': {
        nextStatus = 'running';
        const assignee = toAgentId ?? ev.agentId;
        if (assignee) {
          nextAuditProbes = nextAuditProbes.filter((p) => p.targetId !== assignee);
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
          if (ev.mcp && !silentChoreography && !instantChoreographySnap) {
            const modSpec = MCP_MODULES[ev.mcp];
            fxToSpawn = {
              agentId: actor,
              payload: { icon: modSpec.icon, text: modSpec.name },
            };
          }
        }
        break;
      }

      case 'dossier.relayed': {
        if (fromAgentId) spatial.ensureAgentActiveMut(fromAgentId, nextActiveIds, nextAgents);
        if (toAgentId) spatial.ensureAgentActiveMut(toAgentId, nextActiveIds, nextAgents);
        if (fromAgentId && toAgentId && nextAgents[fromAgentId] && nextAgents[toAgentId]) {
          const tAg = nextAgents[toAgentId];
          const handoffAct = compiledActs.find((a) => a.kind === 'dossier_handoff');
          const shouldWalkPhysically =
            !instantChoreographySnap &&
            !state.freeze &&
            handoffAct !== undefined &&
            !handoffAct.degradedInPlace &&
            handoffAct.waypoints.length >= 2 &&
            fromAgentId !== toAgentId;

          if (shouldWalkPhysically && handoffAct) {
            // Runtime workflow handoff uses physical walking + CarriedDossierFolio (no dashed floor trail)
            const firstPt = handoffAct.waypoints[0];
            const senderAg = nextAgents[fromAgentId];
            if (senderAg) {
              senderAg.pose = 'walk';
              senderAg.walkPhase = 0;
              senderAg.chairSlot = null;
              senderAg.path = [];
              senderAg.targetStation = null;
              senderAg.status = 'RELAYING DOSSIER';
              senderAg.activity = `Delivering ${ev.title ?? 'Dossier'} to ${AGENT_ROSTER[toAgentId].name}`;
              if (firstPt) {
                senderAg.facing = facingFromDelta(firstPt.u - senderAg.u, firstPt.v - senderAg.v);
              }
            }
            nextCarriedByAgent[fromAgentId] = { kind: 'dossier_relay' };
            nextThread = nextThread.map((item) =>
              item.id === entryId ? { ...item, delivered: false } : item,
            );
            nextRetained = { ...nextRetained, [runId]: nextThread };
            enqueueActorBeat(fromAgentId, {
              kind: 'dossier_handoff',
              actorId: fromAgentId,
              recipientId: toAgentId,
              label: ev.title ?? 'Workflow Dossier',
              threadEntryId: entryId,
              act: handoffAct,
              elapsedMs: 0,
              durationMs: 1400,
              handoffDelivered: false,
            });
            ensureAnimationLoop();
          } else {
            const applied = applyDossierReceiptMut(
              tAg,
              fromAgentId,
              ev.title ?? 'Dossier',
              nextGate,
            );
            if (applied && !silentChoreography && !instantChoreographySnap) {
              fxToSpawn = {
                agentId: toAgentId,
                payload: { icon: 'proto_handoff', text: 'DOSSIER RECEIVED' },
              };
            }
          }
        }
        break;
      }

      case 'qa.completed': {
        const auditor = ev.agentId ?? fromAgentId;
        const target = ev.targetAgentId ?? (toAgentId !== 'ara' ? toAgentId : undefined);
        if (auditor) {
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
            const qaStatus = ev.verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS';
            const qaActivity =
              ev.verdict === 'REVISE'
                ? 'Flagged revision notes during over-the-shoulder scan'
                : 'Stamped QA PASS after over-the-shoulder verification';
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
          const qaAct = compiledActs[0];
          if (qaAct) {
            nextAuditProbes = [
              ...nextAuditProbes.filter((p) => p.auditorId !== auditor),
              {
                auditorId: auditor,
                targetId: target ?? auditor,
                verdict: ev.verdict,
                fromUV: { ...qaAct.endUV },
                toUV: { ...qaAct.station.uv },
              },
            ];
          }
        }
        break;
      }

      case 'hitl.requested': {
        const gateOwner = ev.agentId ?? fromAgentId ?? 'miro';
        const isInteractive = ev.interactiveGate !== false;
        if (isInteractive) {
          // Gate arrival preempts any queued relay/return walk for gateOwner
          clearActorQueueForGate(gateOwner);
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
        const gateKind = ev.gateKind ?? normalizeGateKind(ev.gate);
        nextStatus = 'awaiting_approval';
        nextGate = {
          gateId: ev.gateId ?? `${runId}_gate`,
          runId,
          agentId: gateOwner,
          role: ev.role ?? state.agentLoadouts[gateOwner]?.role ?? 'creator',
          gateKind,
          title: ev.title ?? 'Approval Gate',
          summary: ev.summary ?? 'Awaiting human review and sign-off.',
          draftMarkdown: ev.draftMarkdown ?? `### ${ev.title ?? 'Pending Draft'}`,
          qaVerified: ev.qaVerified ?? true,
          revisionCount: ev.revisionCount,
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
          if (resolvedAgent && nextAgents[resolvedAgent] && gateMatchesActive) {
            nextAgents[resolvedAgent].status = 'APPROVED';
            nextCarriedByAgent[resolvedAgent] = { kind: 'output_case' };
            nextPostureRings = [
              ...nextPostureRings.filter((r) => r.agentId !== resolvedAgent),
              {
                agentId: resolvedAgent,
                tone: 'approved_seal',
                u: nextAgents[resolvedAgent].u,
                v: nextAgents[resolvedAgent].v,
              },
            ];
          }
        } else if (resolvedAgent && nextAgents[resolvedAgent] && gateMatchesActive) {
          nextAgents[resolvedAgent].status = 'REVISING DRAFT';
          delete nextCarriedByAgent[resolvedAgent];
          nextAuditProbes = nextAuditProbes.filter((p) => p.targetId !== resolvedAgent);
        }
        break;
      }

      case 'output.archived': {
        const archiveKey = `${runId}:${ev.eventId ?? ev.outputId ?? ev.outputNumber ?? ev.ts}`;
        if (committedArchiveKeys.has(archiveKey)) {
          nextStatus = 'completed';
          nextGate = null;
          gateUpdatedForReplay = { updated: true, gate: null };
          break;
        }

        const author = ev.agentId ?? fromAgentId ?? 'miro';
        spatial.ensureAgentActiveMut(author, nextActiveIds, nextAgents);
        const outMeta = spatial.resolveOutboxMeta(state.rooms);
        const isDegraded = ev.degradedFallback ?? outMeta.degradedFallback;
        const destLabel = ev.destinationLabel ?? outMeta.destinationLabel;
        if (outMeta.degradedFallback) {
          nextFallback = outMeta.fallbackResolution;
        }

        const outNum = ev.outputNumber ?? nextOutputCount + 1;
        const outId = ev.outputId ?? `output_${outNum}`;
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

        const newArchived: ArchivedOutputEntry = {
          id: outId,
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
          provenanceStationLabel: `${authorStationLabel} -> ${sealAct?.station.label ?? destLabel}`,
          outboxRoomKey,
          outboxGroupKey,
          authorStationGroupKey: authorGroup?.groupKey,
          snapshotBeforeSeal: composedSeal.snapshotBeforeSeal,
          sealingActScript: composedSeal.sealingActScript,
        };

        const canWalkToOutbox =
          !instantChoreographySnap &&
          !state.freeze &&
          sealAct !== undefined &&
          !sealAct.degradedInPlace &&
          sealAct.waypoints.length >= 2;

        if (canWalkToOutbox && sealAct) {
          nextStatus = 'running';
          nextGate = null;
          gateUpdatedForReplay = { updated: true, gate: null };
          const authorAg = nextAgents[author];
          const firstPt = sealAct.waypoints[0];
          if (authorAg) {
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
          enqueueActorBeat(author, {
            kind: 'outbox_seal',
            actorId: author,
            act: sealAct,
            elapsedMs: 0,
            durationMs: 1200,
            archiveIdentityKey: archiveKey,
            stagedOutput: newArchived,
            outputNumber: outNum,
            toastText: `Sealed OUTPUT #${outNum} at ${destLabel}`,
          });
          ensureAnimationLoop();
        } else {
          committedArchiveKeys.add(archiveKey);
          nextOutputCount = Math.max(nextOutputCount + 1, outNum);
          nextOutputs = [newArchived, ...nextOutputs.filter((item) => item.id !== outId)];
          nextSelectedOutId = outId;
          nextStatus = 'completed';
          nextGate = null;
          gateUpdatedForReplay = { updated: true, gate: null };
          nextPropState = {
            ...nextPropState,
            boxesUnpacked: false,
            execApprovedSeal: true,
          };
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

    stateAccess.commit({
      activeRunId: activeRunId ?? runId,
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
    });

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
      } else {
        workflowCountedRelays.delete(landedRelay.id);
      }
    }

    return {
      statePatch: {
        archivedOutputCount: nextOutputCount,
        archivedOutputs: nextArchivedOutputs,
        selectedOutputId: nextSelectedOutputId,
        threadEntries: nextThreadEntries,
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
    if (liveActorQueues.size === 0) {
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
    const fxToSpawn: Array<{ agentId: AgentId; payload: FloatingFxPayload }> = [];
    const toasts: Array<{ icon: ToastIcon; text: string }> = [];

    for (const [actorId, queue] of Array.from(liveActorQueues.entries())) {
      const beat = queue[0];
      if (!beat) {
        liveActorQueues.delete(actorId);
        continue;
      }

      beat.elapsedMs = Math.min(beat.durationMs, beat.elapsedMs + dtMs);
      const t = beat.durationMs > 0 ? Math.min(1, beat.elapsedMs / beat.durationMs) : 1;
      const actorAg = nextAgents[actorId];

      if (beat.kind === 'dossier_handoff') {
        const { act } = beat;
        if (t < 0.58) {
          const walkT = t / 0.58;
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
          }
          nextCarried[actorId] = { kind: 'dossier_relay' };
          mutated = true;
        } else {
          if (!beat.handoffDelivered) {
            beat.handoffDelivered = true;
            const recAg = nextAgents[beat.recipientId];
            if (
              applyDossierReceiptMut(
                recAg,
                actorId,
                beat.label,
                state.pendingApprovalGate,
              ) &&
              !silentChoreography
            ) {
              fxToSpawn.push({
                agentId: beat.recipientId,
                payload: { icon: 'proto_handoff', text: 'DOSSIER RECEIVED' },
              });
            }
            nextThread = nextThread.map((item) =>
              item.id === beat.threadEntryId ? { ...item, delivered: true } : item,
            );
            if (activeRunId) {
              nextRetained = { ...nextRetained, [activeRunId]: nextThread };
            }
          }

          delete nextCarried[actorId];
          if (t < 0.78) {
            if (actorAg && act.waypoints.length > 0) {
              const hp = act.waypoints[act.waypoints.length - 1];
              actorAg.u = hp.u;
              actorAg.v = hp.v;
              actorAg.walkOriginU = hp.u;
              actorAg.walkOriginV = hp.v;
              actorAg.pose = 'stand_tablet';
              actorAg.status = 'HANDOFF';
            }
            mutated = true;
          } else if (t < 1) {
            const retT = (t - 0.78) / 0.22;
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
              if (act.endStatus && actorAg.status !== 'NEEDS YOU') {
                actorAg.status = act.endStatus;
              }
              if (act.endActivity && actorAg.status !== 'NEEDS YOU') {
                actorAg.activity = act.endActivity;
              }
              if (act.endBubble !== undefined && actorAg.status !== 'NEEDS YOU') {
                actorAg.bubble = act.endBubble;
              }
            }
            queue.shift();
            if (queue.length === 0) liveActorQueues.delete(actorId);
            mutated = true;
          }
        }
      } else if (beat.kind === 'outbox_seal') {
        const { act } = beat;
        if (t < 1) {
          const walkT = Math.min(1, t / 0.85);
          if (actorAg && act.waypoints.length >= 2) {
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
          nextCarried[actorId] = {
            kind: 'output_case',
            outputNumber: beat.outputNumber,
          };
          mutated = true;
        } else {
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
          if (!committedArchiveKeys.has(beat.archiveIdentityKey)) {
            committedArchiveKeys.add(beat.archiveIdentityKey);
            nextOutputCount = Math.max(nextOutputCount + 1, beat.outputNumber);
            nextOutputs = [
              beat.stagedOutput,
              ...nextOutputs.filter((o) => o.id !== beat.stagedOutput.id),
            ];
            nextSelectedOutId = beat.stagedOutput.id;
            nextStatus = 'completed';
            nextPropState = {
              ...nextPropState,
              boxesUnpacked: false,
              execApprovedSeal: true,
            };
            nextPostureRings = [
              ...nextPostureRings.filter((r) => r.agentId !== actorId),
              {
                agentId: actorId,
                tone: 'approved_seal',
                u: act.station.uv.u,
                v: act.station.uv.v,
              },
            ];
            if (!silentChoreography) {
              toasts.push({
                icon: { kind: 'icon', icon: 'prop_boxes' },
                text: beat.toastText,
              });
            }
          }
          queue.shift();
          if (queue.length === 0) liveActorQueues.delete(actorId);
          mutated = true;
        }
      }
    }

    const anyLiveActsActive = liveActorQueues.size > 0;
    if (!mutated) {
      return { patch: {}, anyLiveActsActive, fxToSpawn, toasts };
    }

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
    if (!fresh.freeze && (fresh.workflowRunStatus === 'running' || liveActorQueues.size > 0)) {
      active = true;
    }
    return active;
  }

  function subscribeToAdapter() {
    unsubscribeAdapter = adapter.subscribe(handleRuntimeEvent);
  }

  function initializeHarnessScenario(scenario: HarnessScenarioParam) {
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
        });
        flushAdapterSynchronously();
      } else if (scenario === 'completed') {
        adapter.startRun({
          scenarioId: 'launch_campaign',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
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
          nextOutputNumber: fresh.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
        flushAdapterSynchronously();
      } else if (scenario === 'factory2') {
        applyFactorySprintLoadoutOverride();
        const fresh = stateAccess.getState();
        adapter.startRun({
          scenarioId: 'factory_issue_2',
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: fresh.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
        flushAdapterSynchronously();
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
    liveActorQueues.clear();
    committedArchiveKeys.clear();
    approvedSealingContextByRun.clear();
    workflowCountedRelays.clear();
    relayThreadEntryMap.clear();
    preReplaySnapshot = null;
  }

  const actions = {
    restoreStudioLoadouts(opts: { silentToast?: boolean } = {}) {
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
    },

    submitCommandPrompt() {
      const preState = stateAccess.getState();
      const requestedTarget = preState.commandMention;
      let targetRemovedOnRestore = false;

      if (preState.factoryReplayActive && preReplaySnapshot) {
        actions.restoreStudioLoadouts({ silentToast: true });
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
      const targetMention = state.commandMention;
      const outMeta = spatial.resolveOutboxMeta(state.rooms);

      stateAccess.commit(chrome.openThreadAfterSubmit({ clearPrompt: true }));

      startAdapterRunWithChoreography(() => {
        const fresh = stateAccess.getState();
        adapter.startRun({
          prompt: promptText,
          target: targetMention,
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: fresh.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
      });
    },

    runScenarioPreset(scenarioId: ScenarioPresetId) {
      if (!isKnownScenarioPresetId(scenarioId)) {
        return;
      }
      const isFactoryReplay = isKnownFactoryReplayId(scenarioId);
      if (isFactoryReplay) {
        applyFactorySprintLoadoutOverride();
      } else if (stateAccess.getState().factoryReplayActive && preReplaySnapshot) {
        actions.restoreStudioLoadouts({ silentToast: true });
      }

      const state = stateAccess.getState();
      const outMeta = spatial.resolveOutboxMeta(state.rooms);
      stateAccess.commit(chrome.openThreadAfterSubmit());

      startAdapterRunWithChoreography(() => {
        const fresh = stateAccess.getState();
        adapter.startRun({
          scenarioId,
          activeAgentIds: fresh.activeAgentIds,
          agentLoadouts: fresh.agentLoadouts,
          nextOutputNumber: fresh.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
      });
    },

    approvePendingGate() {
      const gate = stateAccess.getState().pendingApprovalGate;
      if (!gate) return;

      startAdapterRunWithChoreography(() => {
        adapter.resolveApprovalGate({
          gateId: gate.gateId,
          runId: gate.runId,
          decision: 'approved',
        });
      });
    },

    requestApprovalRevisions(feedback: string) {
      const gate = stateAccess.getState().pendingApprovalGate;
      if (!gate) return;

      startAdapterRunWithChoreography(() => {
        adapter.resolveApprovalGate({
          gateId: gate.gateId,
          runId: gate.runId,
          decision: 'revisions_requested',
          feedback,
        });
      });
    },

    requestOutputRevisions(outputId: string, feedback: string) {
      const state = stateAccess.getState();
      const targetOutput = state.archivedOutputs.find((item) => item.id === outputId);
      if (!targetOutput) return;
      if (state.factoryReplayActive && preReplaySnapshot) {
        actions.restoreStudioLoadouts({ silentToast: true });
      }
      const freshState = stateAccess.getState();
      const outMeta = spatial.resolveOutboxMeta(freshState.rooms);
      const revisionPrompt = feedback.trim() || `Revise ${targetOutput.title}`;

      stateAccess.commit(chrome.openThreadAfterSubmit());

      startAdapterRunWithChoreography(() => {
        const current = stateAccess.getState();
        adapter.startRun({
          prompt: revisionPrompt,
          target: targetOutput.authorId,
          activeAgentIds: current.activeAgentIds,
          agentLoadouts: current.agentLoadouts,
          nextOutputNumber: current.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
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
    initializeHarnessScenario,
    stepLiveActs,
    disposeRuntime,
  };
}
