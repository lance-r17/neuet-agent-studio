import { PRESET_LAYOUTS, TEAMS } from '../../engine/catalog';
import {
  compileRecordedFactoryThread,
  evaluateChoreographyAtProgress,
  evaluateSettledDagThread,
  getChronologicalReplayableEntries,
  projectCastFilteredSnapshot,
} from '../../engine/choreography';
import { assignAgentsToRooms } from '../../engine/coordination';
import {
  NAS_FACTORY_THREAD_IDS,
  NAS_FACTORY_THREAD_SEEDS,
} from '../../engine/fixtures/nasFactoryThreads';
import type {
  AgentId,
  AgentLoadout,
  ArchivedOutputEntry,
  PendingApprovalGate,
  StageWorldSnapshot,
  StudioThread,
  TeamId,
  ThreadEntry,
} from '../../engine/types';
import type { ChromeHooks, SpatialHooksForRuntime, StateAccess, WorkspaceState } from './types';

function mergeParticipantLoadouts(
  base: Record<AgentId, AgentLoadout>,
  patch?: Partial<Record<AgentId, AgentLoadout>>,
): Record<AgentId, AgentLoadout> {
  if (!patch) return base;
  return {
    ara: patch.ara ?? base.ara,
    miro: patch.miro ?? base.miro,
    remi: patch.remi ?? base.remi,
    ace: patch.ace ?? base.ace,
    zoe: patch.zoe ?? base.zoe,
    kai: patch.kai ?? base.kai,
    luna: patch.luna ?? base.luna,
    leo: patch.leo ?? base.leo,
    nia: patch.nia ?? base.nia,
    finn: patch.finn ?? base.finn,
  };
}

let compiledFactoryCache: Record<string, StudioThread> | null = null;

function getCompiledFactoryThreads(): Record<string, StudioThread> {
  if (!compiledFactoryCache) {
    const map: Record<string, StudioThread> = {};
    for (const seed of NAS_FACTORY_THREAD_SEEDS) {
      map[seed.threadId] = compileRecordedFactoryThread(seed);
    }
    compiledFactoryCache = map;
  }
  return compiledFactoryCache;
}

function hasActiveLiveMovement(state: WorkspaceState): boolean {
  if (state.workflowRunStatus === 'completed') return false;
  return (
    state.activeDossierRelay !== null ||
    Object.values(state.agents).some((agent) => agent.path.length > 0)
  );
}

export function createInitialThreadEnvelopeState(initialTeamId: TeamId): Pick<
  WorkspaceState,
  | 'threadsById'
  | 'threadIdsBySquad'
  | 'displayedSquadId'
  | 'displayedThreadId'
  | 'activeLiveThreadId'
  | 'lastViewedThreadBySquad'
  | 'pendingSquadSwitchId'
  | 'displayedSelectedAgentId'
  | 'displayedCamera'
  | 'lastReplayFocusEntryId'
> {
  const factoryMap = getCompiledFactoryThreads();
  const threadsById: Record<string, StudioThread> = {};
  for (const id of NAS_FACTORY_THREAD_IDS) {
    threadsById[id] = factoryMap[id];
  }

  return {
    threadsById,
    threadIdsBySquad: {
      mkt: [],
      lead: [],
      dev: [],
      design: [],
      ops: [],
      factory: [...NAS_FACTORY_THREAD_IDS],
    },
    displayedSquadId: initialTeamId,
    displayedThreadId: initialTeamId === 'factory' ? 'factory-14' : null,
    activeLiveThreadId: null,
    lastViewedThreadBySquad: {
      factory: 'factory-14',
    },
    pendingSquadSwitchId: null,
    displayedSelectedAgentId: null,
    displayedCamera: null,
    lastReplayFocusEntryId: null,
  };
}

const DISPLAYED_THREAD_CACHE = new WeakMap<WorkspaceState, StudioThread | null>();
const THREADS_FOR_SQUAD_CACHE = new WeakMap<WorkspaceState, StudioThread[]>();
const BOUND_STAGE_CACHE = new WeakMap<WorkspaceState, StageWorldSnapshot | null>();
const DISPLAYED_ACTIVE_CAST_CACHE = new WeakMap<WorkspaceState, AgentId[]>();
const DISPLAYED_LOADOUTS_CACHE = new WeakMap<WorkspaceState, Record<AgentId, AgentLoadout>>();
const DISPLAYED_ENTRIES_CACHE = new WeakMap<WorkspaceState, ThreadEntry[]>();
const DISPLAYED_OUTPUTS_CACHE = new WeakMap<WorkspaceState, ArchivedOutputEntry[]>();
const EMPTY_THREAD_ENTRIES: ThreadEntry[] = [];
const EMPTY_ARCHIVED_OUTPUTS: ArchivedOutputEntry[] = [];

export function resolveOutputSquadId(
  state: WorkspaceState,
  output: ArchivedOutputEntry,
): TeamId {
  return (
    output.squadId ??
    (output.threadId ? state.threadsById[output.threadId]?.squadId : undefined) ??
    (output.sourceRunId ? state.threadsById[output.sourceRunId]?.squadId : undefined) ??
    'mkt'
  );
}

function resolveThreadEntrySquadId(state: WorkspaceState, entry: ThreadEntry): TeamId {
  return (
    (entry.threadId ? state.threadsById[entry.threadId]?.squadId : undefined) ??
    (entry.runId ? state.threadsById[entry.runId]?.squadId : undefined) ??
    entry.squadId ??
    'mkt'
  );
}

function filterEntriesBySquad(
  state: WorkspaceState,
  list: ThreadEntry[],
  squadId: TeamId,
  requiredThreadId?: string,
): ThreadEntry[] {
  if (list.length === 0) return EMPTY_THREAD_ENTRIES;
  const matches = (entry: ThreadEntry) =>
    resolveThreadEntrySquadId(state, entry) === squadId &&
    (!requiredThreadId || !entry.threadId || entry.threadId === requiredThreadId);
  if (list.every(matches)) return list;
  const filtered = list.filter(matches);
  return filtered.length > 0 ? filtered : EMPTY_THREAD_ENTRIES;
}

function filterOutputsBySquad(
  state: WorkspaceState,
  list: ArchivedOutputEntry[],
  squadId: TeamId,
): ArchivedOutputEntry[] {
  if (list.length === 0) return EMPTY_ARCHIVED_OUTPUTS;
  const matches = (output: ArchivedOutputEntry) => resolveOutputSquadId(state, output) === squadId;
  if (list.every(matches)) return list;
  const filtered = list.filter(matches);
  return filtered.length > 0 ? filtered : EMPTY_ARCHIVED_OUTPUTS;
}

export function selectDisplayedThread(state: WorkspaceState): StudioThread | null {
  if (DISPLAYED_THREAD_CACHE.has(state)) {
    return DISPLAYED_THREAD_CACHE.get(state) ?? null;
  }
  const thread = state.displayedThreadId
    ? (state.threadsById[state.displayedThreadId] ?? null)
    : null;
  DISPLAYED_THREAD_CACHE.set(state, thread);
  return thread;
}

export function selectThreadsForDisplayedSquad(state: WorkspaceState): StudioThread[] {
  const cached = THREADS_FOR_SQUAD_CACHE.get(state);
  if (cached) return cached;
  const ids = state.threadIdsBySquad[state.displayedSquadId] ?? [];
  const list: StudioThread[] = [];
  for (const id of ids) {
    const t = state.threadsById[id];
    if (t) list.push(t);
  }
  THREADS_FOR_SQUAD_CACHE.set(state, list);
  return list;
}

export function selectIsViewingAuthoritativeLiveRun(state: WorkspaceState): boolean {
  if (state.replaySession) return false;
  if (state.displayedSquadId !== state.teamId) return false;
  if (state.displayedThreadId !== null && state.displayedThreadId !== state.activeLiveThreadId) {
    return false;
  }
  if (state.viewedThreadRunId !== null && state.viewedThreadRunId !== state.activeRunId) {
    return false;
  }
  return true;
}

export function selectIsViewingNonAuthoritativeContext(state: WorkspaceState): boolean {
  return !selectIsViewingAuthoritativeLiveRun(state);
}

export function selectDisplayedPendingApprovalGate(
  state: WorkspaceState,
): PendingApprovalGate | null {
  if (!state.pendingApprovalGate) return null;
  return selectIsViewingAuthoritativeLiveRun(state) ? state.pendingApprovalGate : null;
}

function selectIsViewingBoundContext(state: WorkspaceState): boolean {
  if (state.displayedSquadId !== state.teamId) return true;
  return selectDisplayedThread(state) !== null;
}

export function selectIsDisplayedViewLocked(state: WorkspaceState): boolean {
  return Boolean(state.replaySession) || selectIsViewingBoundContext(state);
}

export function selectDisplayedThreadEntries(state: WorkspaceState): ThreadEntry[] {
  const cached = DISPLAYED_ENTRIES_CACHE.get(state);
  if (cached) return cached;
  const thread = selectDisplayedThread(state);
  let entries: ThreadEntry[];
  if (thread) {
    if (thread.squadId !== state.displayedSquadId) {
      entries = EMPTY_THREAD_ENTRIES;
    } else if (
      thread.origin === 'recorded' ||
      state.displayedSquadId !== state.teamId ||
      thread.threadId !== state.activeLiveThreadId
    ) {
      entries = thread.entries;
    } else if (
      state.viewedThreadRunId &&
      state.viewedThreadRunId !== state.activeRunId &&
      state.retainedThreadsByRun[state.viewedThreadRunId]
    ) {
      const viewedThread = state.threadsById[state.viewedThreadRunId];
      entries =
        viewedThread && viewedThread.squadId !== state.displayedSquadId
          ? EMPTY_THREAD_ENTRIES
          : filterEntriesBySquad(
              state,
              state.retainedThreadsByRun[state.viewedThreadRunId],
              state.displayedSquadId,
            );
    } else {
      entries = filterEntriesBySquad(
        state,
        state.threadEntries,
        state.displayedSquadId,
        thread.threadId,
      );
    }
  } else if (state.displayedSquadId !== state.teamId) {
    entries = EMPTY_THREAD_ENTRIES;
  } else if (
    state.viewedThreadRunId &&
    state.viewedThreadRunId !== state.activeRunId &&
    state.retainedThreadsByRun[state.viewedThreadRunId]
  ) {
    const viewedThread = state.threadsById[state.viewedThreadRunId];
    entries =
      viewedThread && viewedThread.squadId !== state.displayedSquadId
        ? EMPTY_THREAD_ENTRIES
        : filterEntriesBySquad(
            state,
            state.retainedThreadsByRun[state.viewedThreadRunId],
            state.displayedSquadId,
          );
  } else {
    entries = filterEntriesBySquad(state, state.threadEntries, state.displayedSquadId);
  }
  DISPLAYED_ENTRIES_CACHE.set(state, entries);
  return entries;
}

export function selectDisplayedArchivedOutputs(state: WorkspaceState): ArchivedOutputEntry[] {
  const cached = DISPLAYED_OUTPUTS_CACHE.get(state);
  if (cached) return cached;
  const thread = selectDisplayedThread(state);
  let outputs: ArchivedOutputEntry[];
  if (thread) {
    if (thread.squadId !== state.displayedSquadId) {
      outputs = EMPTY_ARCHIVED_OUTPUTS;
    } else if (
      thread.origin === 'recorded' ||
      state.displayedSquadId !== state.teamId ||
      thread.threadId !== state.activeLiveThreadId
    ) {
      outputs = thread.archivedOutputs;
    } else {
      outputs = filterOutputsBySquad(state, state.archivedOutputs, state.displayedSquadId);
    }
  } else if (state.displayedSquadId !== state.teamId) {
    outputs = EMPTY_ARCHIVED_OUTPUTS;
  } else {
    outputs = filterOutputsBySquad(state, state.archivedOutputs, state.displayedSquadId);
  }
  DISPLAYED_OUTPUTS_CACHE.set(state, outputs);
  return outputs;
}

export function selectDisplayedActiveAgentIds(state: WorkspaceState): AgentId[] {
  const cached = DISPLAYED_ACTIVE_CAST_CACHE.get(state);
  if (cached) return cached;
  let result: AgentId[];
  if (state.replaySession) {
    result = state.replaySession.workingStage.activeAgentIds;
  } else {
    const thread = selectDisplayedThread(state);
    if (thread) {
      result = thread.participantAgentIds;
    } else if (state.displayedSquadId !== state.teamId) {
      const team = TEAMS.find((item) => item.id === state.displayedSquadId);
      result = team ? [...team.squad] : state.activeAgentIds;
    } else {
      result = state.activeAgentIds;
    }
  }
  DISPLAYED_ACTIVE_CAST_CACHE.set(state, result);
  return result;
}

export function selectDisplayedSelectedAgentId(state: WorkspaceState): AgentId {
  const cast = selectDisplayedActiveAgentIds(state);
  if (selectIsViewingNonAuthoritativeContext(state)) {
    if (state.displayedSelectedAgentId && cast.includes(state.displayedSelectedAgentId)) {
      return state.displayedSelectedAgentId;
    }
    return cast[0] ?? state.selectedAgentId;
  }
  if (selectDisplayedThread(state)) {
    if (cast.includes(state.selectedAgentId)) {
      return state.selectedAgentId;
    }
    return cast[0] ?? state.selectedAgentId;
  }
  return state.selectedAgentId;
}

export function selectDisplayedLoadouts(
  state: WorkspaceState,
): Record<AgentId, AgentLoadout> {
  const cached = DISPLAYED_LOADOUTS_CACHE.get(state);
  if (cached) return cached;
  if (state.replaySession) {
    const merged = {
      ...state.agentLoadouts,
      ...state.replaySession.workingStage.agentLoadouts,
    };
    DISPLAYED_LOADOUTS_CACHE.set(state, merged);
    return merged;
  }
  const thread = selectDisplayedThread(state);
  if (thread && (thread.origin === 'recorded' || selectIsViewingNonAuthoritativeContext(state))) {
    const merged = mergeParticipantLoadouts(state.agentLoadouts, thread.participantLoadouts);
    DISPLAYED_LOADOUTS_CACHE.set(state, merged);
    return merged;
  }
  DISPLAYED_LOADOUTS_CACHE.set(state, state.agentLoadouts);
  return state.agentLoadouts;
}

export function selectHasBackgroundGate(state: WorkspaceState): boolean {
  if (!state.pendingApprovalGate) return false;
  return !selectIsViewingAuthoritativeLiveRun(state);
}

export function selectBoundStageProjection(state: WorkspaceState): StageWorldSnapshot | null {
  if (BOUND_STAGE_CACHE.has(state)) {
    return BOUND_STAGE_CACHE.get(state) ?? null;
  }
  if (!selectIsViewingNonAuthoritativeContext(state)) {
    BOUND_STAGE_CACHE.set(state, null);
    return null;
  }
  const thread = selectDisplayedThread(state);
  if (thread) {
    const replayable = getChronologicalReplayableEntries(thread.entries);
    const lastEntry = replayable[replayable.length - 1];
    const castIds = thread.participantAgentIds;
    let baseSnapshot: StageWorldSnapshot;
    const dagSettled = thread.dag ? evaluateSettledDagThread(thread) : null;
    if (dagSettled) {
      baseSnapshot = dagSettled;
    } else if (lastEntry?.snapshotBefore && lastEntry.actScript) {
      baseSnapshot = evaluateChoreographyAtProgress(
        lastEntry.snapshotBefore,
        lastEntry.actScript,
        1,
        { isReplay: false },
      ).workingStage;
    } else if (thread.initialSnapshot) {
      baseSnapshot = thread.initialSnapshot;
    } else {
      const rooms = thread.lockedRooms.map((r) => ({ ...r }));
      const squad = [...castIds];
      const agents = assignAgentsToRooms(rooms, squad, {}, false, { current: 0 });
      baseSnapshot = {
        rooms,
        activeAgentIds: squad,
        agentLoadouts: mergeParticipantLoadouts(state.agentLoadouts, thread.participantLoadouts),
        agents,
        propState: { ...state.propState },
        archivedOutputCount: thread.archivedOutputs.length,
        activeDossierRelay: null,
        carriedByAgent: {},
        postureRings: [],
        auditProbes: [],
        footstepTrails: [],
        spotlight: null,
        ephemeralProps: [],
        propPresentationOverrides: [],
        agentPresentation: {},
        voiceProjections: [],
        conversationCallouts: [],
        qaProbes: [],
        smartTransfers: [],
        celebrations: [],
        outboxArrivalProgress: null,
        camera: state.displayedCamera ?? { camX: 0, camY: 18, camZoom: 0.88 },
      };
    }
    const projected = projectCastFilteredSnapshot(
      state.displayedCamera
        ? { ...baseSnapshot, camera: state.displayedCamera }
        : baseSnapshot,
      castIds,
    );
    BOUND_STAGE_CACHE.set(state, projected);
    return projected;
  }

  // Empty/idle other Squad preview (view-only, e.g. user switched to 'ops' while 'mkt' Gate runs in background)
  const team = TEAMS.find((item) => item.id === state.displayedSquadId) ?? TEAMS[0];
  const rooms = PRESET_LAYOUTS[team.preset].map((r) => ({ ...r }));
  const squad = [...team.squad];
  const agents = assignAgentsToRooms(rooms, squad, {}, false, { current: 0 });
  const projected: StageWorldSnapshot = {
    rooms,
    activeAgentIds: squad,
    agentLoadouts: state.agentLoadouts,
    agents,
    propState: { ...state.propState },
    archivedOutputCount: selectDisplayedArchivedOutputs(state).length,
    activeDossierRelay: null,
    carriedByAgent: {},
    postureRings: [],
    auditProbes: [],
    footstepTrails: [],
    spotlight: null,
    ephemeralProps: [],
    propPresentationOverrides: [],
    agentPresentation: {},
    voiceProjections: [],
    conversationCallouts: [],
    qaProbes: [],
    smartTransfers: [],
    celebrations: [],
    outboxArrivalProgress: null,
    camera: state.displayedCamera ?? {
      camX: 0,
      camY: 18,
      camZoom: rooms.length >= 5 ? 0.88 : 1.02,
    },
  };
  BOUND_STAGE_CACHE.set(state, projected);
  return projected;
}

export function createThreadSlice({
  stateAccess,
  spatial,
  chrome,
  consumePreReplayLoadouts,
  exitReplayForSwitch,
}: {
  stateAccess: StateAccess;
  spatial: Pick<SpatialHooksForRuntime, 'assignAgentsForLayout'>;
  chrome: Pick<ChromeHooks, 'showToast' | 'getRoomResetCameraPatch'>;
  consumePreReplayLoadouts: () => Record<AgentId, AgentLoadout>;
  exitReplayForSwitch: () => void;
}) {
  function applyViewOnlySwitch(targetSquadId: TeamId) {
    const state = stateAccess.getState();
    if (state.replaySession) {
      exitReplayForSwitch();
    }
    const fresh = stateAccess.getState();
    const fallbackFactoryId = fresh.threadIdsBySquad.factory?.[0] ?? 'factory-14';
    const nextThreadId =
      targetSquadId === fresh.teamId
        ? fresh.activeLiveThreadId ?? fresh.lastViewedThreadBySquad[targetSquadId] ?? null
        : targetSquadId === 'factory'
          ? fresh.lastViewedThreadBySquad.factory ?? fallbackFactoryId
          : fresh.lastViewedThreadBySquad[targetSquadId] ??
            fresh.threadIdsBySquad[targetSquadId]?.[0] ??
            null;
    const targetThread = nextThreadId ? fresh.threadsById[nextThreadId] ?? null : null;
    const team = TEAMS.find((item) => item.id === targetSquadId);
    const defaultAgent =
      targetThread?.participantAgentIds[0] ?? team?.squad[0] ?? fresh.selectedAgentId;
    const nextCamera =
      targetSquadId === fresh.teamId && nextThreadId === fresh.activeLiveThreadId
        ? null
        : {
            camX: 0,
            camY: 18,
            camZoom:
              (targetThread?.lockedRooms.length ??
                (team ? PRESET_LAYOUTS[team.preset].length : 4)) >= 5
                ? 0.88
                : 1.02,
          };

    const nextSelectedOutputId = targetThread
      ? (targetThread.archivedOutputs[0]?.id ??
        (targetSquadId === fresh.teamId && targetThread.threadId === fresh.activeLiveThreadId
          ? (fresh.archivedOutputs.find((o) => resolveOutputSquadId(fresh, o) === targetSquadId)
              ?.id ?? null)
          : null))
      : targetSquadId === fresh.teamId
        ? (fresh.archivedOutputs.find((o) => resolveOutputSquadId(fresh, o) === targetSquadId)?.id ??
          null)
        : null;

    stateAccess.commit({
      displayedSquadId: targetSquadId,
      displayedThreadId: nextThreadId,
      viewedThreadRunId: null,
      pendingSquadSwitchId: null,
      displayedSelectedAgentId: defaultAgent,
      displayedCamera: nextCamera,
      lastReplayFocusEntryId: null,
      spliceMode: false,
      pickerTarget: null,
      openLoadoutSlot: null,
      commandPopoverKind: null,
      inspectorMode: 'agent',
      selectedOutputId: nextSelectedOutputId,
    });
  }

  function applyIdlePlayableSquadSwitch(t: (typeof TEAMS)[number]) {
    const fresh = stateAccess.getState();
    const restoredLoadouts = consumePreReplayLoadouts();
    const nextRooms = PRESET_LAYOUTS[t.preset].map((r) => ({ ...r }));
    const nextSquad = [...t.squad];
    const nextAgents = spatial.assignAgentsForLayout(nextRooms, nextSquad, {}, false);
    const priorLiveThreadForSquad =
      fresh.activeLiveThreadId && fresh.threadsById[fresh.activeLiveThreadId]?.squadId === t.id
        ? fresh.activeLiveThreadId
        : null;
    const nextSelectedOutputId =
      fresh.archivedOutputs.find((o) => resolveOutputSquadId(fresh, o) === t.id)?.id ?? null;

    stateAccess.commit({
      teamId: t.id,
      displayedSquadId: t.id,
      displayedThreadId: priorLiveThreadForSquad,
      activeLiveThreadId: priorLiveThreadForSquad,
      viewedThreadRunId: null,
      pendingSquadSwitchId: null,
      displayedSelectedAgentId: nextSquad[0],
      displayedCamera: null,
      lastReplayFocusEntryId: null,
      presetId: t.preset,
      rooms: nextRooms,
      pickerTarget: null,
      activeAgentIds: nextSquad,
      agentLoadouts: restoredLoadouts,
      factoryReplayActive: false,
      selectedAgentId: nextSquad[0],
      commandPopoverKind: null,
      inspectorMode: 'agent',
      openLoadoutSlot: null,
      selectedOutputId: nextSelectedOutputId,
      liveVoiceProjections: [],
      liveConversationCallouts: [],
      liveCelebrations: [],
      liveQaProbes: [],
      liveSmartTransfers: [],
      liveOutboxArrivalProgress: null,
      agents: nextAgents,
      ...chrome.getRoomResetCameraPatch(nextRooms.length),
    });
    chrome.showToast(
      { kind: 'icon', icon: t.icon },
      `Applied ${nextRooms.length}-module layout with ${nextSquad.length} active agents`,
    );
  }

  const actions = {
    selectStudioThread(threadId: string) {
      const state = stateAccess.getState();
      const target = state.threadsById[threadId];
      if (!target) return;
      if (state.replaySession) {
        exitReplayForSwitch();
      }
      const fresh = stateAccess.getState();
      const isReturningToLive =
        target.squadId === fresh.teamId &&
        target.origin === 'live' &&
        target.threadId === fresh.activeLiveThreadId;
      stateAccess.commit({
        displayedSquadId: target.squadId,
        displayedThreadId: target.threadId,
        viewedThreadRunId: null,
        lastViewedThreadBySquad: {
          ...fresh.lastViewedThreadBySquad,
          [target.squadId]: target.threadId,
        },
        pendingSquadSwitchId: null,
        displayedSelectedAgentId: target.participantAgentIds[0] ?? fresh.selectedAgentId,
        displayedCamera: isReturningToLive
          ? null
          : {
              camX: 0,
              camY: 18,
              camZoom: target.lockedRooms.length >= 5 ? 0.88 : 1.02,
            },
        lastReplayFocusEntryId: null,
        spliceMode: false,
        pickerTarget: null,
        openLoadoutSlot: null,
        commandPopoverKind: null,
        inspectorMode: 'agent',
        selectedOutputId: target.archivedOutputs[0]?.id ?? null,
      });
    },

    confirmSquadSwitch() {
      const state = stateAccess.getState();
      const target = state.pendingSquadSwitchId;
      if (!target) return;
      const t = TEAMS.find((item) => item.id === target);
      if (!t) {
        stateAccess.commit({ pendingSquadSwitchId: null });
        return;
      }

      const liveActive =
        state.workflowRunStatus === 'running' ||
        state.workflowRunStatus === 'awaiting_approval' ||
        hasActiveLiveMovement(state);

      if (liveActive || target === 'factory') {
        applyViewOnlySwitch(target);
        chrome.showToast(
          { kind: 'icon', icon: t.icon },
          target === 'factory' && !liveActive
            ? `Viewing ${t.name} recorded corpus`
            : `Viewing ${t.name} while live work continues in background`,
        );
        return;
      }

      if (state.replaySession) {
        exitReplayForSwitch();
      }
      applyIdlePlayableSquadSwitch(t);
    },

    cancelSquadSwitch() {
      const state = stateAccess.getState();
      if (!state.pendingSquadSwitchId) return;
      stateAccess.commit({ pendingSquadSwitchId: null });
    },
  };

  function requestSidebarTeamSwitch(teamId: TeamId) {
    const t = TEAMS.find((item) => item.id === teamId);
    if (!t) return;
    const state = stateAccess.getState();

    const liveWorkRunning =
      state.workflowRunStatus === 'running' ||
      state.workflowRunStatus === 'awaiting_approval' ||
      hasActiveLiveMovement(state);
    const hasActiveReplay = state.replaySession !== null;

    if (
      teamId === state.displayedSquadId &&
      !state.pendingSquadSwitchId &&
      (liveWorkRunning || hasActiveReplay || teamId === 'factory' || teamId === state.teamId)
    ) {
      return;
    }

    if (teamId === state.displayedSquadId && state.pendingSquadSwitchId) {
      stateAccess.commit({ pendingSquadSwitchId: null });
      return;
    }

    if (hasActiveReplay && teamId !== state.displayedSquadId) {
      stateAccess.commit({ pendingSquadSwitchId: teamId });
      return;
    }

    if (liveWorkRunning && teamId !== state.teamId) {
      stateAccess.commit({ pendingSquadSwitchId: teamId });
      return;
    }

    if (liveWorkRunning && teamId === state.teamId) {
      applyViewOnlySwitch(teamId);
      return;
    }

    if (teamId === 'factory') {
      applyViewOnlySwitch('factory');
      chrome.showToast(
        { kind: 'icon', icon: t.icon },
        `Viewing ${t.name} recorded corpus`,
      );
      return;
    }

    // Idle switch between playable Squads updates authoritative live room & Squad layout cleanly
    applyIdlePlayableSquadSwitch(t);
  }

  return {
    actions,
    requestSidebarTeamSwitch,
    applyViewOnlySwitch,
  };
}
