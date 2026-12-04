import { PRESET_LAYOUTS, TEAMS } from '../engine/catalog';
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
  TeamId,
  ThemeId,
} from '../engine/types';
import { applySpatialLoopPreset, type LabelsMode } from '../engine/urlHarness';
import { createChromeSlice } from './slices/chromeSlice';
import { createRuntimeSlice, createSeededOutput8 } from './slices/runtimeSlice';
import {
  createInitialLoadouts,
  createSpatialSlice,
  resolveOutboxDestinationMeta,
} from './slices/spatialSlice';
import type { StateAccess, WorkspaceState, WorkspaceStoreOptions } from './slices/types';

export type { WorkspaceState, WorkspaceStoreOptions };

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
    archivedOutputs: [createSeededOutput8(initialRooms, resolveOutboxDestinationMeta)],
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

    return {
      ...next,
      activeAgentIds: nextActive,
      selectedAgentId: validSelected,
      commandMention: nextMention,
      commandPopoverKind: nextPopoverKind,
      commandPopoverOpen: nextPopoverKind !== null,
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

  const chrome = createChromeSlice({
    autoAnimate,
    stateAccess,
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
    ensureAnimationLoop,
  });

  function stepSimulation(dtSec: number, explicitNowMs?: number): boolean {
    if (disposed) return false;
    const clampedDt = Math.max(0, Math.min(0.25, dtSec));
    simClockMs = explicitNowMs !== undefined ? explicitNowMs : simClockMs + clampedDt * 1000;

    const adapterActive = runtime.advanceAdapter(clampedDt);
    const spatialStep = spatial.stepSpatialFrame(clampedDt, simClockMs);
    const landing = spatialStep.landedRelay
      ? runtime.applyLandedRelay(spatialStep.landedRelay, spatialStep.nextAgents)
      : null;

    const anyActive = adapterActive || spatialStep.anySpatialActive;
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
      ...cameraPatch,
    });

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

    selectSidebarTeam(teamId: TeamId) {
      const t = TEAMS.find((item) => item.id === teamId);
      if (!t) return;
      const restoredLoadouts = runtime.consumePreReplayLoadouts();
      const nextRooms = PRESET_LAYOUTS[t.preset].map((r) => ({ ...r }));
      const nextSquad = [...t.squad];
      const nextAgents = spatial.assignAgentsForLayout(nextRooms, nextSquad, {}, false);

      stateAccess.commit({
        teamId: t.id,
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
        agents: nextAgents,
        ...chrome.getRoomResetCameraPatch(nextRooms.length),
      });
      chrome.showToast(
        { kind: 'icon', icon: t.icon },
        `Applied ${nextRooms.length}-module layout with ${nextSquad.length} active agents`,
      );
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

  // Construct all three slices cleanly before wiring adapter subscription & deterministic startup
  runtime.subscribeToAdapter();
  if (options.harness?.scenario) {
    runtime.initializeHarnessScenario(options.harness.scenario);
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
