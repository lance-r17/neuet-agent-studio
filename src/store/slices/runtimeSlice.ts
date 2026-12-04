import {
  type AgentRuntimeAdapter,
  FACTORY_SPRINT_AGENT_IDS,
  FACTORY_SPRINT_LOADOUTS,
  isKnownFactoryReplayId,
  isKnownScenarioPresetId,
} from '../../engine/agentRuntime';
import { AGENT_ORDER, AGENT_ROSTER } from '../../engine/catalog';
import type { ToastIcon } from '../../engine/icons';
import { MockScenarioAdapter } from '../../engine/mockScenarioAdapter';
import { MCP_MODULES, ROLES_SPEC } from '../../engine/roles';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  ApprovalGateKind,
  ArchivedOutputEntry,
  DossierRelayState,
  FloatingFxPayload,
  HarnessScenarioParam,
  PendingApprovalGate,
  RoomModuleInstance,
  RuntimeEvent,
  ScenarioPresetId,
  ThreadEntry,
} from '../../engine/types';
import type {
  ChromeHooks,
  PreparedManualRelay,
  RelayLandingResult,
  SpatialHooksForRuntime,
  StateAccess,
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
  ensureAnimationLoop: () => void;
}

export function createRuntimeSlice({
  autoAnimate,
  customAdapter,
  stateAccess,
  spatial,
  chrome,
  ensureAnimationLoop,
}: RuntimeSliceDeps) {
  let activeRunId: string | null = null;

  function handleFactoryReplayDrained(drainedRunId: string) {
    if (stateAccess.isDisposed()) return;
    const state = stateAccess.getState();
    if (
      !state.factoryReplayActive ||
      state.workflowRunStatus !== 'running' ||
      state.pendingApprovalGate !== null ||
      activeRunId !== drainedRunId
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
  let preReplaySnapshot: {
    loadouts: Record<AgentId, AgentLoadout>;
    activeAgentIds: AgentId[];
    selectedAgentId: AgentId;
  } | null = null;
  let unsubscribeAdapter: (() => void) | null = null;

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

    const entryId = `thread_${++threadSeq}`;
    const baseEntry: ThreadEntry = {
      id: entryId,
      ts: ev.ts,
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
          ? (ev.delivered ?? !(autoAnimate && !state.freeze && !instantChoreographySnap))
          : undefined,
    };

    const nextActiveIds = [...state.activeAgentIds];
    const nextAgents = spatial.cloneAgents(state.agents);

    let nextStatus = state.workflowRunStatus;
    let nextRunTitle = state.activeRunTitle;
    let nextGate = state.pendingApprovalGate;
    let nextThread =
      ev.event === 'run.started' ? [baseEntry] : [...state.threadEntries, baseEntry];
    if (ev.event === 'run.started') {
      relayThreadEntryMap.clear();
    }
    let nextRelay = state.activeDossierRelay;
    let nextFloatingFx = state.floatingFx;
    let nextOutputCount = state.archivedOutputCount;
    let nextOutputs = state.archivedOutputs;
    let nextSelectedOutId = state.selectedOutputId;
    let nextFallback = state.lastCapabilityFallback;
    let nextPropState = state.propState;
    let fxToSpawn: { agentId: AgentId; payload: FloatingFxPayload } | null = null;
    let toastPayload: { icon: ToastIcon; text: string } | null = null;

    switch (ev.event) {
      case 'run.started': {
        activeRunId = runId;
        nextStatus = 'running';
        nextGate = null;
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
            ag.status = 'EXECUTING';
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
          const fAg = nextAgents[fromAgentId];
          const tAg = nextAgents[toAgentId];
          if (instantChoreographySnap) {
            const applied = applyDossierReceiptMut(
              tAg,
              fromAgentId,
              ev.title ?? 'Dossier',
              nextGate,
            );
            if (applied && !silentChoreography) {
              fxToSpawn = {
                agentId: toAgentId,
                payload: { icon: 'proto_handoff', text: 'DOSSIER RECEIVED' },
              };
            }
          } else {
            nextThread = flushSupersededRelayEntries(nextThread);
            nextRelay = spatial.createDossierRelay({
              kind: 'dossier',
              label: ev.title ?? 'Workflow Dossier',
              fromAgentId,
              toAgentId,
              fromUV: { u: fAg.walkOriginU ?? fAg.u, v: fAg.walkOriginV ?? fAg.v },
              toUV: { u: tAg.walkOriginU ?? tAg.u, v: tAg.walkOriginV ?? tAg.v },
              initialProgress: autoAnimate && !state.freeze ? 0 : 0.55,
            });
            relayThreadEntryMap.set(nextRelay.id, entryId);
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
        }
        break;
      }

      case 'hitl.requested': {
        const gateOwner = ev.agentId ?? fromAgentId ?? 'miro';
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
        if (ev.interactiveGate === false) {
          break;
        }
        const ownerAg = nextAgents[gateOwner];
        if (ownerAg) {
          ownerAg.status = 'NEEDS YOU';
          ownerAg.bubble = null;
          if (ownerAg.targetStation) {
            ownerAg.targetStation = {
              ...ownerAg.targetStation,
              status: 'NEEDS YOU',
              bubble: null,
            };
          }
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
        if (!silentChoreography) {
          toastPayload = {
            icon: { kind: 'portrait', agentId: gateOwner },
            text: `${AGENT_ROSTER[gateOwner].name} paused at Approval Gate (NEEDS YOU)`,
          };
        }
        break;
      }

      case 'hitl.resolved': {
        nextGate = null;
        nextStatus = 'running';
        const resolvedAgent = ev.agentId ?? toAgentId;
        if (resolvedAgent && nextAgents[resolvedAgent]) {
          nextAgents[resolvedAgent].status =
            ev.decision === 'approved' ? 'APPROVED' : 'REVISING DRAFT';
        }
        break;
      }

      case 'output.archived': {
        const author = ev.agentId ?? fromAgentId ?? 'miro';
        spatial.ensureAgentActiveMut(author, nextActiveIds, nextAgents);
        const outMeta = spatial.resolveOutboxMeta(state.rooms);
        const isDegraded = ev.degradedFallback ?? outMeta.degradedFallback;
        const destLabel = ev.destinationLabel ?? outMeta.destinationLabel;
        if (outMeta.degradedFallback) {
          nextFallback = outMeta.fallbackResolution;
        }

        const outNum = ev.outputNumber ?? nextOutputCount + 1;
        nextOutputCount = Math.max(nextOutputCount + 1, outNum);
        const outId = ev.outputId ?? `output_${outNum}`;
        const outTitle = ev.outputTitle ?? ev.title ?? `Verified Output #${outNum}`;
        const authorRole = ev.role ?? state.agentLoadouts[author]?.role ?? 'creator';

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
        };

        nextOutputs = [newArchived, ...nextOutputs.filter((item) => item.id !== outId)];
        nextSelectedOutId = outId;
        nextStatus = 'completed';
        nextGate = null;
        nextPropState = {
          ...nextPropState,
          boxesUnpacked: false,
          execApprovedSeal: true,
        };

        if (!instantChoreographySnap && nextAgents[author]) {
          nextThread = flushSupersededRelayEntries(nextThread);
          const fromAg = nextAgents[author];
          const outGroup = outMeta.fallbackResolution.group;
          const outSlot = outGroup ? spatial.getGroupPrimarySlot(outGroup) : null;
          const toUV = outSlot
            ? { u: outSlot.walkU, v: outSlot.walkV }
            : { u: fromAg.walkOriginU ?? fromAg.u, v: fromAg.walkOriginV ?? fromAg.v };
          nextRelay = spatial.createDossierRelay({
            kind: 'output',
            label: `OUTPUT #${outNum}`,
            fromAgentId: author,
            toAgentId: author,
            fromUV: { u: fromAg.walkOriginU ?? fromAg.u, v: fromAg.walkOriginV ?? fromAg.v },
            toUV,
            initialProgress: autoAnimate && !state.freeze ? 0 : 0.55,
          });
          workflowCountedRelays.add(nextRelay.id);
        }

        if (!silentChoreography) {
          toastPayload = {
            icon: { kind: 'icon', icon: 'prop_boxes' },
            text: `Sealed OUTPUT #${outNum} at ${destLabel}`,
          };
        }
        break;
      }
    }

    stateAccess.commit({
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
    });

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

  function advanceAdapter(clampedDt: number): boolean {
    const state = stateAccess.getState();
    let active = false;
    if (!state.freeze && clampedDt > 0 && adapter.advanceByMs) {
      if (adapter.advanceByMs(clampedDt * 1000)) {
        active = true;
      }
    }
    const fresh = stateAccess.getState();
    if (!fresh.freeze && fresh.workflowRunStatus === 'running') {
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
    disposeRuntime,
  };
}
