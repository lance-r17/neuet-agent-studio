import { FAIL_CLOSED_RUNTIME_CAPABILITIES } from '@nas/shared-contracts';
import { PRESET_LAYOUTS } from '../engine/catalog';
import {
  getChronologicalReplayableEntries,
  HARNESS_FROZEN_REPLAY_PROGRESS,
  resolveOutputProvenanceFocus,
} from '../engine/choreography';
import { projectCastFilteredSnapshot } from '../engine/choreography';
import { assignAgentsToRooms } from '../engine/coordination';
import type {
  AgentId,
  CommandPopoverKind,
  DesktopInspectorTab,
  DossierRelayKind,
  DossierRelayState,
  EditableLoadoutSlotId,
  MobileAgentSubTab,
  MobileTabId,
  SheetDetent,
  StageWorldSnapshot,
  TeamId,
  ThemeId,
} from '../engine/types';
import { applySpatialLoopPreset, type LabelsMode } from '../engine/urlHarness';
import { createChromeSlice } from './slices/chromeSlice';
import { createReplaySlice } from './slices/replaySlice';
import {
  createRuntimeConnectionSlice,
  DEFAULT_RUNTIME_URL,
} from './slices/runtimeConnectionSlice';
import { createRuntimeSlice, createSeededOutput8 } from './slices/runtimeSlice';
import {
  createInitialLoadouts,
  createSpatialSlice,
  resolveOutboxDestinationMeta,
} from './slices/spatialSlice';
import {
  createInitialThreadEnvelopeState,
  createThreadSlice,
  selectBoundStageProjection,
  selectDisplayedArchivedOutputs,
  selectDisplayedThread,
  selectDisplayedThreadEntries,
  selectIsViewingNonAuthoritativeContext,
} from './slices/threadSlice';
import type { StateAccess, WorkspaceState, WorkspaceStoreOptions } from './slices/types';

export type { WorkspaceState, WorkspaceStoreOptions };

const LIVE_STAGE_PROJECTION_CACHE = new WeakMap<WorkspaceState, StageWorldSnapshot>();

export function selectDisplayedStage(state: WorkspaceState): StageWorldSnapshot {
  if (state.replaySession) {
    return state.replaySession.workingStage;
  }
  if (selectIsViewingNonAuthoritativeContext(state)) {
    const boundProjection = selectBoundStageProjection(state);
    if (boundProjection) {
      return boundProjection;
    }
  }
  const cached = LIVE_STAGE_PROJECTION_CACHE.get(state);
  if (cached) {
    return cached;
  }
  const displayedOutputs = selectDisplayedArchivedOutputs(state);
  const displayedArchivedCount =
    displayedOutputs.length === 0
      ? 0
      : state.displayedSquadId === 'mkt'
        ? state.archivedOutputCount
        : displayedOutputs.length;
  const liveBase: StageWorldSnapshot = {
    rooms: state.rooms,
    activeAgentIds: state.activeAgentIds,
    agentLoadouts: state.agentLoadouts,
    agents: state.agents,
    propState: state.propState,
    archivedOutputCount: displayedArchivedCount,
    activeDossierRelay: state.activeDossierRelay,
    carriedByAgent: state.liveCarriedByAgent,
    postureRings: state.livePostureRings,
    auditProbes: state.liveAuditProbes,
    footstepTrails: [],
    spotlight: null,
    ephemeralProps: state.liveEphemeralProps,
    propPresentationOverrides: state.livePropPresentationOverrides,
    agentPresentation: state.liveAgentPresentation,
    voiceProjections: state.liveVoiceProjections,
    conversationCallouts: state.liveConversationCallouts,
    qaProbes: state.liveQaProbes,
    smartTransfers: state.liveSmartTransfers,
    celebrations: state.liveCelebrations,
    outboxArrivalProgress: state.liveOutboxArrivalProgress,
    camera: state.exitDisplayCamera ?? {
      camX: state.camX,
      camY: state.camY,
      camZoom: state.camZoom,
    },
  };
  const activeThread = selectDisplayedThread(state);
  const projection = activeThread
    ? projectCastFilteredSnapshot(liveBase, activeThread.participantAgentIds)
    : liveBase;
  LIVE_STAGE_PROJECTION_CACHE.set(state, projection);
  return projection;
}

function buildInitialState(
  options: WorkspaceStoreOptions,
  arrivalSeq: { current: number },
): WorkspaceState {
  const harness = options.harness;
  const basePresetKey = harness?.preset ?? options.initialPreset ?? 'quad';
  const baseSquad: AgentId[] = options.initialSquad
    ? [...options.initialSquad]
    : ['ara', 'miro', 'remi', 'luna'];
  if (harness?.agent && !baseSquad.includes(harness.agent)) {
    baseSquad.push(harness.agent);
  }
  const initialTheme: ThemeId = harness?.theme ?? options.initialTheme ?? 'cyber';
  const initialTab: MobileTabId = harness?.tab ?? 'stage';
  const initialSplice = harness?.splice ?? initialTab === 'build';
  const initialDetent: SheetDetent =
    harness?.detent ?? (initialTab !== 'stage' ? 'half' : 'collapsed');
  const initialInspectorOpen: boolean = harness?.inspector
    ? harness.inspector === 'open'
    : true;
  const initialDesktopInspectorTab: DesktopInspectorTab = harness?.panel ?? 'inspector';
  const initialMobileAgentSubTab: MobileAgentSubTab =
    harness?.panel === 'thread' || harness?.panel === 'outputs' ? harness.panel : 'inspector';
  const initialSquadDrawerOpen: boolean = initialTab === 'squads';
  const initialLabels: LabelsMode = harness?.labels ?? 'selected';
  const initialFreeze = harness?.freeze ?? false;
  const initialDebugViewport = harness?.debugViewport ?? false;
  const initialPinnedClock = harness?.clock ?? null;
  const initialOpenSlot: EditableLoadoutSlotId | null = harness?.slot ?? null;
  const baseLoadouts = createInitialLoadouts();

  const loopSetup = harness?.loop
    ? applySpatialLoopPreset(harness.loop, {
        presetId: basePresetKey,
        explicitPreset: Boolean(harness.preset || options.initialPreset),
        explicitAgent: harness.agent,
        activeAgentIds: baseSquad,
        agentLoadouts: baseLoadouts,
        arrivalSeq,
      })
    : null;

  const presetKey = loopSetup ? loopSetup.presetId : basePresetKey;
  const initialRooms = loopSetup
    ? loopSetup.rooms
    : PRESET_LAYOUTS[presetKey].map((r) => ({ ...r }));
  const initialSquad: AgentId[] = loopSetup ? loopSetup.activeAgentIds : baseSquad;
  const initialLoadouts = loopSetup ? loopSetup.agentLoadouts : baseLoadouts;
  const initialAgents = loopSetup
    ? loopSetup.agents
    : assignAgentsToRooms(initialRooms, initialSquad, {}, false, arrivalSeq);
  const initialSelectedAgentId: AgentId = loopSetup
    ? loopSetup.selectedAgentId
    : (harness?.agent ?? initialSquad[0] ?? 'ara');
  const initialRelay: DossierRelayState | null = loopSetup
    ? loopSetup.activeDossierRelay
    : null;
  const defaultZoom = initialRooms.length >= 5 ? 0.88 : 1.02;

  return {
    theme: initialTheme,
    teamId: 'mkt',
    presetId: presetKey,
    rooms: initialRooms,
    spliceMode: initialSplice,
    pickerTarget: null,

    propState: {
      cmdScreenSlide: 0,
      whiteboardSlide: 0,
      coffeeSteaming: true,
      arcadeScreen: 0,
      lampOn: true,
      boxesUnpacked: true,
      plantBloomed: false,
      sofaPillowAlt: false,
      execApprovedSeal: false,
      holoTableMode: initialTheme === 'cyber' ? 'floating' : 'pillar',
      holoProjectorMode: 0,
    },
    inspectedPropBadge: 'FLOATING',
    inspectedPropDesc: 'Toggled center hologram (Magnetic Floating z=35)',

    activeAgentIds: initialSquad,
    agentLoadouts: initialLoadouts,
    openLoadoutSlot: initialOpenSlot,
    agents: initialAgents,
    selectedAgentId: initialSelectedAgentId,
    inspectorMode: 'agent',
    lastInspectedProp: 'holo_table',

    walkRipple: null,
    floatingFx: [],
    toast: { icon: { kind: 'icon', icon: 'ui_sparkle' }, text: 'Ready', visible: false },

    archivedOutputCount: 8,
    activeDossierRelay: initialRelay,
    lastCapabilityFallback: null,

    workflowRunStatus: 'idle',
    activeRunTitle: null,
    threadEntries: [],
    pendingApprovalGate: null,
    archivedOutputs: [createSeededOutput8(initialRooms, resolveOutboxDestinationMeta, 'mkt')],
    selectedOutputId: 'output_8',
    commandMention: 'squad',
    commandPrompt: '',
    commandPopoverKind: null,
    commandPopoverOpen: false,
    mobileAgentSubTab: initialMobileAgentSubTab,
    factoryReplayActive: false,

    manageTeamModalOpen: false,
    roleCodexModalOpen: initialTab === 'dex',

    mobileTab: initialTab,
    sheetDetent: initialDetent,
    inspectorOpen: initialInspectorOpen,
    desktopInspectorTab: initialDesktopInspectorTab,
    timelineOpen: harness?.panel === 'thread',
    timelineDockSide: harness?.dock ?? 'bottom',
    timelineView:
      harness?.panel && harness.panel !== 'thread' ? harness.panel : 'timeline',
    stageChromeInsets: { topPx: 0, bottomPx: 0, leftPx: 0, rightPx: 0 },
    squadDrawerOpen: initialSquadDrawerOpen,
    desktopHelpOpen: false,
    followSelectedAgent: false,
    labelsMode: initialLabels,
    freeze: initialFreeze,
    debugViewport: initialDebugViewport,
    pinnedClock: initialPinnedClock,
    stageViewportSize: { width: 1440, height: 900 },

    camX: 0,
    camY: 18,
    camZoom: initialSplice ? Math.min(defaultZoom, 0.9) : defaultZoom,

    replaySession: null,
    activeRunId: null,
    retainedThreadsByRun: {},
    viewedThreadRunId: null,
    highlightedThreadEntryId: null,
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
    exitDisplayCamera: null,
    ...createInitialThreadEnvelopeState('mkt'),

    liveEnabled: Boolean(harness?.live),
    runtimePhase: harness?.live ? 'connecting' : 'demo',
    runtimePopoverOpen: false,
    runtimeUrl: harness?.runtimeUrl ?? DEFAULT_RUNTIME_URL,
    hasRuntimeAuthToken: false,
    runtimeCapabilities: { ...FAIL_CLOSED_RUNTIME_CAPABILITIES },
    runtimeError: null,
    runtimeSubmittingPair: false,
    liveReplayDescriptors: [],
    liveReplayLoadingId: null,
    runtimeMutationConflict: null,
  };
}

export function createWorkspaceStore(options: WorkspaceStoreOptions = {}) {
  const autoAnimate = options.autoAnimate ?? false;
  const getNow =
    options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

  const arrivalSeq = { current: 1 };
  let simClockMs = getNow();
  let animFrameId: number | null = null;
  let lastRafTs = 0;
  let disposed = false;

  let state: WorkspaceState = buildInitialState(options, arrivalSeq);
  const listeners = new Set<() => void>();

  function emit() {
    for (const l of listeners) l();
  }

  function applyNormalizedPatch(
    prevState: WorkspaceState,
    patch: Partial<WorkspaceState>,
  ): WorkspaceState {
    const next: WorkspaceState = { ...prevState, ...patch };
    const nextActive =
      next.activeAgentIds.length > 0 ? next.activeAgentIds : prevState.activeAgentIds;
    const validSelected = nextActive.includes(next.selectedAgentId)
      ? next.selectedAgentId
      : (nextActive[0] ?? prevState.selectedAgentId);
    const nextPopoverKind: CommandPopoverKind =
      patch.commandPopoverKind !== undefined
        ? patch.commandPopoverKind
        : patch.commandPopoverOpen === false
          ? null
          : patch.commandPopoverOpen === true
            ? (prevState.commandPopoverKind ?? 'presets')
            : next.commandPopoverKind;
    let nextMention: AgentId | 'squad' = next.commandMention;
    if (nextMention !== 'squad') {
      nextMention =
        patch.commandMention &&
        patch.commandMention !== 'squad' &&
        nextActive.includes(patch.commandMention)
          ? patch.commandMention
          : validSelected;
    }

    const nextRuntimePopoverOpen =
      patch.runtimePopoverOpen !== undefined
        ? patch.runtimePopoverOpen
        : patch.squadDrawerOpen === true ||
            patch.desktopHelpOpen === true ||
            patch.manageTeamModalOpen === true ||
            patch.roleCodexModalOpen === true ||
            patch.spliceMode === true ||
            Boolean(patch.pickerTarget) ||
            nextPopoverKind !== null
          ? false
          : next.runtimePopoverOpen;

    return {
      ...next,
      activeAgentIds: nextActive,
      selectedAgentId: validSelected,
      commandMention: nextMention,
      commandPopoverKind: nextPopoverKind,
      commandPopoverOpen: nextPopoverKind !== null,
      runtimePopoverOpen: nextRuntimePopoverOpen,
    };
  }

  const stateAccess: StateAccess = {
    getState: () => state,
    commit: (patch) => {
      if (disposed) return;
      state = applyNormalizedPatch(state, patch);
      emit();
    },
    setStateSilent: (patch) => {
      if (disposed) return;
      state = applyNormalizedPatch(state, patch);
    },
    isDisposed: () => disposed,
  };

  function onAnimationFrame(now: number) {
    if (disposed) {
      animFrameId = null;
      return;
    }
    const rawDt = lastRafTs > 0 ? (now - lastRafTs) / 1000 : 1 / 60;
    const dt = Math.min(0.06, Math.max(0, rawDt));
    lastRafTs = now;
    const stillActive = stepSimulation(dt, now);
    if (!disposed && stillActive && autoAnimate && typeof requestAnimationFrame !== 'undefined') {
      animFrameId = requestAnimationFrame(onAnimationFrame);
    } else {
      animFrameId = null;
    }
  }

  function ensureAnimationLoop() {
    if (!disposed && autoAnimate && !animFrameId && typeof requestAnimationFrame !== 'undefined') {
      lastRafTs = 0;
      animFrameId = requestAnimationFrame(onAnimationFrame);
    }
  }

  const replay = createReplaySlice({
    stateAccess,
    ensureAnimationLoop,
  });

  const chrome = createChromeSlice({
    autoAnimate,
    stateAccess,
    replay: {
      onLiveCameraManualMove: replay.onLiveCameraManualMove,
      onStageChromeInsetsChanged: replay.onStageChromeInsetsChanged,
    },
  });

  const spatial = createSpatialSlice({
    autoAnimate,
    arrivalSeq,
    stateAccess,
    clock: {
      now: getNow,
      setSimClockMs: (ms) => {
        simClockMs = ms;
      },
    },
    chrome,
    ensureAnimationLoop,
  });

  const runtime = createRuntimeSlice({
    autoAnimate,
    customAdapter: options.adapter,
    stateAccess,
    spatial,
    chrome,
    replay: {
      onLiveEventAccepted: replay.onLiveEventAccepted,
      onLiveGateUpdated: replay.onLiveGateUpdated,
    },
    ensureAnimationLoop,
  });

  const runtimeConnection = createRuntimeConnectionSlice({
    stateAccess,
    chrome,
    fetchImpl: options.fetchImpl,
    runtimeHooks: {
      setActiveAdapter: runtime.setActiveAdapter,
      restoreDefaultMockAdapter: runtime.restoreDefaultMockAdapter,
      resetLiveTargetViewState: runtime.resetLiveTargetViewState,
      injectLiveReplayThread: runtime.injectLiveReplayThread,
    },
  });

  const thread = createThreadSlice({
    stateAccess,
    spatial,
    chrome,
    consumePreReplayLoadouts: runtime.consumePreReplayLoadouts,
    exitReplayForSwitch: replay.forceExitReplayForSwitch,
  });

  function stepSimulation(dtSec: number, explicitNowMs?: number): boolean {
    if (disposed) return false;
    const clampedDt = Math.max(0, Math.min(0.25, dtSec));
    simClockMs = explicitNowMs !== undefined ? explicitNowMs : simClockMs + clampedDt * 1000;

    const adapterActive = runtime.advanceAdapter(clampedDt);
    const spatialStep = spatial.stepSpatialFrame(clampedDt, simClockMs);
    const liveActsStep = runtime.stepLiveActs(clampedDt, spatialStep.nextAgents);
    const landing = spatialStep.landedRelay
      ? runtime.applyLandedRelay(spatialStep.landedRelay, spatialStep.nextAgents)
      : null;
    const replayStep = replay.stepReplayFrame(clampedDt);

    const anyActive =
      adapterActive ||
      spatialStep.anySpatialActive ||
      liveActsStep.anyLiveActsActive ||
      replayStep.anyReplayActive;
    const cameraPatch = chrome.computeFollowCameraPatch(
      spatialStep.nextAgents,
      clampedDt,
      anyActive,
    );

    stateAccess.commit({
      agents: spatialStep.nextAgents,
      walkRipple: spatialStep.nextRipple,
      activeDossierRelay: spatialStep.nextRelay,
      ...(landing?.statePatch ?? {}),
      ...liveActsStep.patch,
      ...replayStep.patch,
      ...cameraPatch,
    });

    for (const item of liveActsStep.fxToSpawn) {
      chrome.spawnAgentFloatingFx(item.agentId, item.payload);
    }
    for (const t of liveActsStep.toasts) {
      chrome.showToast(t.icon, t.text);
    }
    if (landing?.completedDossierRecipient) {
      chrome.spawnAgentFloatingFx(landing.completedDossierRecipient, {
        icon: 'proto_handoff',
        text: 'DOSSIER RECEIVED',
      });
    }
    if (landing?.standaloneSealedToast) {
      chrome.showToast({ kind: 'icon', icon: 'prop_boxes' }, landing.standaloneSealedToast);
    }

    return anyActive;
  }

  const actions = {
    ...chrome.actions,
    ...spatial.actions,
    ...runtime.actions,
    ...runtimeConnection.actions,
    ...replay.actions,
    ...thread.actions,

    selectArchivedOutput(outputId: string) {
      if (stateAccess.getState().replaySession) {
        replay.actions.returnToLive();
      }
      chrome.actions.selectArchivedOutput(outputId);
      const fresh = stateAccess.getState();
      const targetOutput =
        selectDisplayedArchivedOutputs(fresh).find((o) => o.id === outputId) ??
        fresh.archivedOutputs.find((o) => o.id === outputId);
      if (targetOutput) {
        const stageSnapshot = selectDisplayedStage(fresh);
        const focus = resolveOutputProvenanceFocus(targetOutput, stageSnapshot.rooms);
        if (focus.targetPoints.length > 0) {
          chrome.focusLivePointsCamera(focus.targetPoints);
        }
      }
    },

    selectSidebarTeam(teamId: TeamId) {
      thread.requestSidebarTeamSwitch(teamId);
    },

    triggerDossierRelay(
      opts: {
        fromAgentId?: AgentId;
        toAgentId?: AgentId;
        kind?: DossierRelayKind;
        label?: string;
        silentToast?: boolean;
      } = {},
    ) {
      const prepared = spatial.prepareManualRelay(opts);
      if (!prepared) return;
      runtime.commitManualRelay(prepared, opts.silentToast);
    },
  };

  // Construct all slices cleanly before wiring adapter subscription & deterministic startup
  runtime.subscribeToAdapter();
  const explicitThreadId = options.harness?.thread;
  if (explicitThreadId && stateAccess.getState().threadsById[explicitThreadId]) {
    thread.actions.selectStudioThread(explicitThreadId);
    const afterSelect = stateAccess.getState();
    const targetThread = selectDisplayedThread(afterSelect);
    if (
      options.harness?.agent &&
      targetThread?.participantAgentIds.includes(options.harness.agent)
    ) {
      chrome.actions.selectAgent(options.harness.agent);
    }
    if (options.harness?.replay !== undefined) {
      const postThreadState = stateAccess.getState();
      if (options.harness.replay === 'output') {
        const outputWithProvenance = selectDisplayedArchivedOutputs(postThreadState).find(
          (out) => Boolean(out.snapshotBeforeSeal && out.sealingActScript?.length),
        );
        if (outputWithProvenance) {
          actions.startOutputSealingReplay(outputWithProvenance.id);
        }
      } else if (typeof options.harness.replay === 'number') {
        const chronological = getChronologicalReplayableEntries(
          selectDisplayedThreadEntries(postThreadState),
        );
        const targetEntry = chronological[options.harness.replay - 1];
        if (targetEntry) {
          actions.startThreadReplay(targetEntry.id);
        }
      }
      if (stateAccess.getState().replaySession && options.harness.freeze) {
        replay.forceReplayFrozenProgress(HARNESS_FROZEN_REPLAY_PROGRESS);
      }
    }
  } else {
    if (options.harness?.scenario) {
      runtime.initializeHarnessScenario(options.harness.scenario);
    }
    if (options.harness?.replay !== undefined) {
      if (!options.harness.scenario) {
        runtime.initializeHarnessScenario('completed');
      }
      const postScenarioState = stateAccess.getState();
      if (options.harness.replay === 'output') {
        const outputWithProvenance = postScenarioState.archivedOutputs.find(
          (out) => Boolean(out.snapshotBeforeSeal && out.sealingActScript?.length),
        );
        if (outputWithProvenance) {
          actions.startOutputSealingReplay(outputWithProvenance.id);
        }
      } else if (typeof options.harness.replay === 'number') {
        const chronological = getChronologicalReplayableEntries(postScenarioState.threadEntries);
        const targetEntry = chronological[options.harness.replay - 1];
        if (targetEntry) {
          actions.startThreadReplay(targetEntry.id);
        }
      }
      if (stateAccess.getState().replaySession && options.harness.freeze) {
        replay.forceReplayFrozenProgress(HARNESS_FROZEN_REPLAY_PROGRESS);
      }
    }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getState(): WorkspaceState {
    return state;
  }

  function hasActiveSimulation(): boolean {
    if (replay.hasActiveReplayWork()) return true;
    if (state.walkRipple) return true;
    if (state.workflowRunStatus === 'running' && !state.freeze) return true;
    if (state.activeDossierRelay && !state.freeze) return true;
    return state.activeAgentIds.some((id) => {
      const ag = state.agents[id];
      return !!(ag && ag.path && ag.path.length > 0);
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    runtimeConnection.disposeLiveConnection();
    replay.disposeReplay();
    runtime.disposeRuntime();
    chrome.disposeTimers();
    if (animFrameId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    listeners.clear();
  }

  return {
    getState,
    subscribe,
    stepSimulation,
    hasActiveSimulation,
    dispose,
    actions,
  };
}

export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
export type WorkspaceActions = WorkspaceStore['actions'];
