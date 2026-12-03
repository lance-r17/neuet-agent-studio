import {
  type AgentRuntimeAdapter,
  FACTORY_SPRINT_AGENT_IDS,
  FACTORY_SPRINT_LOADOUTS,
} from '../engine/agentRuntime';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  createDefaultLoadout,
  MODULE_CATALOG,
  PRESET_LAYOUTS,
  PROP_METADATA,
  TEAMS,
} from '../engine/catalog';
import {
  assignAgentsToRooms,
  collectStationGroups,
  coordinateGroupArrivalMut,
  getAgentWalkSpeed,
  sendAgentToFloorPointMut,
} from '../engine/coordination';
import { THEME_ICON_MAP, type ToastIcon } from '../engine/icons';
import {
  computeSnapCandidates,
  getRoomsCenterUV,
  hasRoom,
  ROOM_S,
  wPt,
} from '../engine/isometric';
import { MockScenarioAdapter } from '../engine/mockScenarioAdapter';
import { facingFromDelta } from '../engine/pathfinding';
import {
  computeFollowAgentCamera,
  computePortraitCamera,
  computeRoomsWorldBounds,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
} from '../engine/portraitFraming';
import {
  MCP_MODULES,
  migrateLoadoutForRole,
  PROTOCOLS,
  ROLES_SPEC,
  validateAgentLoadout,
} from '../engine/roles';
import {
  buildDossierRelayWaypoints,
  isFloorplanConnectedAfterRemoval,
  resolveStationByCapability,
} from '../engine/spatialLoops';
import { THEMES } from '../engine/themes';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  ApprovalGateKind,
  ArchivedOutputEntry,
  CapabilityResolution,
  DesktopInspectorTab,
  DossierRelayKind,
  DossierRelayState,
  EditableLoadoutSlotId,
  FloatingFx,
  FloatingFxPayload,
  LoadoutSlotId,
  McpModuleId,
  MobileAgentSubTab,
  MobileTabId,
  PendingApprovalGate,
  PickerTarget,
  PresetId,
  PropInteractionState,
  PropKey,
  ProtocolId,
  RoleId,
  RoomKind,
  RoomModuleInstance,
  RuntimeEvent,
  ScenarioPresetId,
  SheetDetent,
  StationCapability,
  StationGroup,
  StationSlot,
  TeamId,
  ThemeId,
  ThreadEntry,
  WorkflowRunStatus,
} from '../engine/types';
import { applySpatialLoopPreset, type HarnessParams, type LabelsMode } from '../engine/urlHarness';

export interface WorkspaceState {
  theme: ThemeId;
  teamId: TeamId;
  presetId: PresetId;
  rooms: RoomModuleInstance[];
  spliceMode: boolean;
  pickerTarget: PickerTarget | null;

  propState: PropInteractionState;
  inspectedPropBadge: string;
  inspectedPropDesc: string;

  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  openLoadoutSlot: EditableLoadoutSlotId | null;
  agents: Record<AgentId, AgentRuntimeState>;
  selectedAgentId: AgentId;
  inspectorMode: 'agent' | 'prop';
  lastInspectedProp: PropKey;

  walkRipple: { u: number; v: number; ts: number } | null;
  floatingFx: FloatingFx[];
  toast: { icon: ToastIcon; text: string; visible: boolean };

  archivedOutputCount: number;
  activeDossierRelay: DossierRelayState | null;
  lastCapabilityFallback: CapabilityResolution | null;

  workflowRunStatus: WorkflowRunStatus;
  activeRunTitle: string | null;
  threadEntries: ThreadEntry[];
  pendingApprovalGate: PendingApprovalGate | null;
  archivedOutputs: ArchivedOutputEntry[];
  selectedOutputId: string | null;
  commandMention: AgentId | 'squad';
  commandPrompt: string;
  commandPopoverOpen: boolean;
  mobileAgentSubTab: MobileAgentSubTab;
  factoryReplayActive: boolean;

  manageTeamModalOpen: boolean;
  roleCodexModalOpen: boolean;

  mobileTab: MobileTabId;
  sheetDetent: SheetDetent;
  inspectorOpen: boolean;
  desktopInspectorTab: DesktopInspectorTab;
  squadDrawerOpen: boolean;
  desktopHelpOpen: boolean;
  followSelectedAgent: boolean;
  labelsMode: LabelsMode;
  freeze: boolean;
  debugViewport: boolean;
  pinnedClock: string | null;
  stageViewportSize: { width: number; height: number };

  camX: number;
  camY: number;
  camZoom: number;
}

export interface WorkspaceStoreOptions {
  /** Automatically drive `requestAnimationFrame` when agents walk in browser environments. */
  autoAnimate?: boolean;
  /** Custom clock source (ms) for deterministic headless testing. */
  now?: () => number;
  initialPreset?: 'lshape' | 'quad' | 'tshape' | 'mega';
  initialSquad?: AgentId[];
  initialTheme?: ThemeId;
  /** Validated URL query harness parameters parsed once at initialization. */
  harness?: HarnessParams;
  /** Optional `ADR-0002` runtime adapter (`MockScenarioAdapter` by default; `LiveSseAdapter` in Issue #6). */
  adapter?: AgentRuntimeAdapter;
}

function createInitialLoadouts(): Record<AgentId, AgentLoadout> {
  const map = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    map[id] = createDefaultLoadout(id);
  }
  return map;
}

function cloneAgents(
  agents: Record<AgentId, AgentRuntimeState>,
): Record<AgentId, AgentRuntimeState> {
  const copy = {} as Record<AgentId, AgentRuntimeState>;
  for (const key of Object.keys(agents) as AgentId[]) {
    const ag = agents[key];
    if (ag) {
      copy[key] = { ...ag, path: [...ag.path] };
    }
  }
  return copy;
}

const STATION_CAPABILITY_SET: ReadonlySet<StationCapability> = new Set([
  'command',
  'workstation',
  'pitch_board',
  'roundtable',
  'deep_focus',
  'fuzz_rig',
  'outbox',
  'compaction_lounge',
  'qa_review',
]);

function mapTagToCapability(tagOrCap: string): StationCapability {
  if (STATION_CAPABILITY_SET.has(tagOrCap as StationCapability)) {
    return tagOrCap as StationCapability;
  }
  switch (tagOrCap) {
    case 'arcade':
      return 'fuzz_rig';
    case 'outbox':
      return 'outbox';
    case 'focus':
      return 'deep_focus';
    case 'holo':
      return 'roundtable';
    case 'board':
      return 'pitch_board';
    case 'coffee':
    case 'sofa':
      return 'compaction_lounge';
    default:
      return 'command';
  }
}

function defaultDossierLabelForRole(role: RoleId): string {
  switch (role) {
    case 'strategist':
      return 'Research Dossier';
    case 'builder':
      return 'Build Dossier';
    case 'creator':
      return 'Creative Dossier';
    case 'auditor':
      return 'Audit Dossier';
    case 'orchestrator':
      return 'Dispatch Dossier';
  }
}

function getGroupPrimarySlot(group: StationGroup): StationSlot {
  if (group.archetype === 'seat_with_partners') return group.primarySeat;
  if (group.archetype === 'sofa2') return group.cushions[0];
  return group.soloSlot;
}

const VALID_AGENT_IDS: ReadonlySet<string> = new Set(AGENT_ORDER);

function isValidAgentId(val: unknown): val is AgentId {
  return typeof val === 'string' && VALID_AGENT_IDS.has(val);
}

function cloneLoadouts(
  loadouts: Record<AgentId, AgentLoadout>,
): Record<AgentId, AgentLoadout> {
  const copy = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    copy[id] = { ...loadouts[id] };
  }
  return copy;
}

function resolveOutboxDestinationMeta(rooms: readonly RoomModuleInstance[]): {
  destinationLabel: string;
  degradedFallback: boolean;
  fallbackResolution: CapabilityResolution;
} {
  const res = resolveStationByCapability('outbox', rooms);
  return {
    destinationLabel: res.degraded
      ? 'Command Desk (Compact Floorplan Fallback)'
      : 'Output Outbox (Arcade & Supply)',
    degradedFallback: res.degraded,
    fallbackResolution: res,
  };
}

function createSeededOutput8(rooms: readonly RoomModuleInstance[]): ArchivedOutputEntry {
  const { destinationLabel, degradedFallback } = resolveOutboxDestinationMeta(rooms);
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

function normalizeGateKind(rawGate: string | undefined): ApprovalGateKind {
  if (rawGate === 'pre_publish') return 'pre_publish';
  if (rawGate === 'merge_signoff') return 'merge_signoff';
  return 'spec_signoff';
}

export function createWorkspaceStore(options: WorkspaceStoreOptions = {}) {
  const autoAnimate = options.autoAnimate ?? false;
  const getNow =
    options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const adapter: AgentRuntimeAdapter = options.adapter ?? new MockScenarioAdapter();

  const arrivalSeq = { current: 1 };
  let fxIdSeq = 1;
  let relayIdSeq = 1;
  let threadSeq = 1;
  let simClockMs = getNow();
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const fxTimers = new Set<ReturnType<typeof setTimeout>>();
  let animFrameId: number | null = null;
  let lastRafTs = 0;
  let instantChoreographySnap = false;
  let silentChoreography = false;
  const workflowCountedRelays = new Set<string>();
  const relayThreadEntryMap = new Map<string, string>();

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
  let preReplaySnapshot: {
    loadouts: Record<AgentId, AgentLoadout>;
    activeAgentIds: AgentId[];
    selectedAgentId: AgentId;
  } | null = null;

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

  let state: WorkspaceState = {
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
    archivedOutputs: [createSeededOutput8(initialRooms)],
    selectedOutputId: 'output_8',
    commandMention: 'squad',
    commandPrompt: '',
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

  const listeners = new Set<() => void>();

  function emit() {
    for (const l of listeners) l();
  }

  function stepSimulation(dtSec: number, explicitNowMs?: number): boolean {
    const clampedDt = Math.max(0, Math.min(0.25, dtSec));
    simClockMs = explicitNowMs !== undefined ? explicitNowMs : simClockMs + clampedDt * 1000;

    let anyActive = false;

    if (!state.freeze && clampedDt > 0 && adapter.advanceByMs) {
      if (adapter.advanceByMs(clampedDt * 1000)) {
        anyActive = true;
      }
    }
    if (!state.freeze && state.workflowRunStatus === 'running') {
      anyActive = true;
    }

    const nextAgents = cloneAgents(state.agents);

    for (const id of state.activeAgentIds) {
      const ag = nextAgents[id];
      if (!ag || !ag.path || ag.path.length === 0) continue;

      const speed = getAgentWalkSpeed(state.agentLoadouts[id]);
      let moveRem = speed * clampedDt;
      ag.walkPhase = (ag.walkPhase || 0) + clampedDt * (speed * 3.6);

      while (moveRem > 0 && ag.path.length > 0) {
        const wp = ag.path[0];
        const du = wp.u - ag.u;
        const dv = wp.v - ag.v;
        const dist = Math.hypot(du, dv);
        if (dist > 0.01) {
          ag.facing = facingFromDelta(du, dv);
        }
        if (dist <= moveRem) {
          ag.u = wp.u;
          ag.v = wp.v;
          ag.walkOriginU = wp.u;
          ag.walkOriginV = wp.v;
          moveRem -= dist;
          ag.path.shift();
        } else {
          ag.u += (du / dist) * moveRem;
          ag.v += (dv / dist) * moveRem;
          ag.walkOriginU = ag.u;
          ag.walkOriginV = ag.v;
          moveRem = 0;
        }
      }

      if (ag.path.length === 0 && ag.targetStation) {
        const st = ag.targetStation;
        ag.u = st.u;
        ag.v = st.v;
        ag.z = st.z || 0;
        ag.walkOriginU = st.walkU;
        ag.walkOriginV = st.walkV;
        ag.pose = st.pose;
        ag.facing = st.facing;
        ag.chairSlot = st.chairSlot;
        ag.status = st.status;
        ag.activity = st.activity;
        ag.bubble = st.bubble;
        ag.targetStation = null;
      }

      if (ag.path.length > 0) {
        anyActive = true;
      }
    }

    let nextRipple = state.walkRipple;
    if (nextRipple && simClockMs - nextRipple.ts < 760) {
      anyActive = true;
    } else if (nextRipple) {
      nextRipple = null;
    }

    let nextRelay = state.activeDossierRelay;
    let nextOutputCount = state.archivedOutputCount;
    let nextArchivedOutputs = state.archivedOutputs;
    let nextSelectedOutputId = state.selectedOutputId;
    let nextThreadEntries = state.threadEntries;
    let completedDossierRecipient: AgentId | null = null;
    let standaloneSealedToast: string | null = null;

    if (nextRelay && !state.freeze && clampedDt > 0) {
      const nextProgress = nextRelay.progress + clampedDt / 2.2;
      if (nextProgress >= 1) {
        if (nextRelay.kind === 'dossier') {
          const recipientAg = nextAgents[nextRelay.toAgentId];
          const recipientAwaitingGate =
            state.pendingApprovalGate?.agentId === nextRelay.toAgentId ||
            recipientAg?.status === 'NEEDS YOU' ||
            recipientAg?.targetStation?.status === 'NEEDS YOU';
          if (recipientAg && !recipientAwaitingGate) {
            recipientAg.bubble = 'bulb';
            recipientAg.status = 'RECEIVED DOSSIER';
            recipientAg.activity = `Received ${nextRelay.label} from ${AGENT_ROSTER[nextRelay.fromAgentId].name}`;
            completedDossierRecipient = nextRelay.toAgentId;
          }
          const linkedThreadId = relayThreadEntryMap.get(nextRelay.id);
          if (linkedThreadId) {
            nextThreadEntries = nextThreadEntries.map((item) =>
              item.id === linkedThreadId ? { ...item, delivered: true } : item,
            );
            relayThreadEntryMap.delete(nextRelay.id);
          }
        } else if (nextRelay.kind === 'output') {
          if (!workflowCountedRelays.has(nextRelay.id)) {
            nextOutputCount += 1;
            const outMeta = resolveOutboxDestinationMeta(state.rooms);
            const authorId = nextRelay.fromAgentId;
            const authorRole = state.agentLoadouts[authorId]?.role ?? 'creator';
            const outId = `output_${nextOutputCount}`;
            const sealedTitle = `${AGENT_ROSTER[authorId].name} Verified Output`;
            const newOutEntry: ArchivedOutputEntry = {
              id: outId,
              number: nextOutputCount,
              title: sealedTitle,
              summary: `Sealed ${nextRelay.label} at ${outMeta.destinationLabel}.`,
              markdownBody: [
                `### OUTPUT #${nextOutputCount}: ${sealedTitle}`,
                `Prepared by **${AGENT_ROSTER[authorId].name}** (*${ROLES_SPEC[authorRole].name}*) and sealed into the workspace archive.`,
                `- **Archive Station**: ${outMeta.destinationLabel}`,
              ].join('\n'),
              authorId,
              role: authorRole,
              qaVerified: true,
              archivedAt: '2026-12-02T09:42:00Z',
              destinationLabel: outMeta.destinationLabel,
              degradedFallback: outMeta.degradedFallback,
            };
            nextArchivedOutputs = [newOutEntry, ...nextArchivedOutputs];
            nextSelectedOutputId = outId;
            const archThreadEntry: ThreadEntry = {
              id: `thread_${++threadSeq}`,
              ts: '2026-12-02T09:42:00Z',
              runId: 'manual',
              eventType: 'output.archived',
              title: `OUTPUT #${nextOutputCount} Sealed`,
              summary: `Archived ${sealedTitle} at ${outMeta.destinationLabel}.`,
              fromAgentId: authorId,
              role: authorRole,
            };
            nextThreadEntries = [...nextThreadEntries, archThreadEntry];
            standaloneSealedToast = `Sealed OUTPUT #${nextOutputCount} at ${outMeta.destinationLabel}`;
          } else {
            workflowCountedRelays.delete(nextRelay.id);
          }
        }
        nextRelay = null;
      } else {
        nextRelay = {
          ...nextRelay,
          progress: +nextProgress.toFixed(4),
        };
        anyActive = true;
      }
    } else if (nextRelay && !state.freeze) {
      anyActive = true;
    }

    let nextCamX = state.camX;
    let nextCamY = state.camY;
    let nextCamZoom = state.camZoom;
    if (state.followSelectedAgent) {
      const selAg = nextAgents[state.selectedAgentId];
      if (selAg) {
        const center = getRoomsCenterUV(state.rooms);
        const agentPt = wPt(selAg.u, selAg.v, selAg.z || 0, center);
        const target = computeFollowAgentCamera(
          agentPt,
          state.camZoom,
          state.stageViewportSize.width,
          state.stageViewportSize.height,
          { topInsetPx: 8, bottomInsetPx: 52 },
        );
        nextCamZoom = target.zoom;
        if (anyActive) {
          const alpha = Math.min(1, Math.max(0.2, clampedDt * 12));
          nextCamX = +(state.camX + (target.panX - state.camX) * alpha).toFixed(2);
          nextCamY = +(state.camY + (target.panY - state.camY) * alpha).toFixed(2);
        } else {
          nextCamX = target.panX;
          nextCamY = target.panY;
        }
      }
    }

    state = {
      ...state,
      agents: nextAgents,
      walkRipple: nextRipple,
      activeDossierRelay: nextRelay,
      archivedOutputCount: nextOutputCount,
      archivedOutputs: nextArchivedOutputs,
      selectedOutputId: nextSelectedOutputId,
      threadEntries: nextThreadEntries,
      camX: nextCamX,
      camY: nextCamY,
      camZoom: nextCamZoom,
    };
    emit();

    if (completedDossierRecipient) {
      spawnAgentFloatingFx(completedDossierRecipient, {
        icon: 'proto_handoff',
        text: 'DOSSIER RECEIVED',
      });
    }
    if (standaloneSealedToast) {
      showToast({ kind: 'icon', icon: 'prop_boxes' }, standaloneSealedToast);
    }

    return anyActive;
  }

  function onAnimationFrame(now: number) {
    const rawDt = lastRafTs > 0 ? (now - lastRafTs) / 1000 : 1 / 60;
    const dt = Math.min(0.06, Math.max(0, rawDt));
    lastRafTs = now;
    const stillActive = stepSimulation(dt, now);
    if (stillActive && autoAnimate && typeof requestAnimationFrame !== 'undefined') {
      animFrameId = requestAnimationFrame(onAnimationFrame);
    } else {
      animFrameId = null;
    }
  }

  function ensureAnimationLoop() {
    if (autoAnimate && !animFrameId && typeof requestAnimationFrame !== 'undefined') {
      lastRafTs = 0;
      animFrameId = requestAnimationFrame(onAnimationFrame);
    }
  }

  function scheduleTimeout(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      fxTimers.delete(t);
      fn();
    }, ms);
    fxTimers.add(t);
    return t;
  }

  function showToast(icon: ToastIcon, text: string) {
    state = {
      ...state,
      toast: { icon, text, visible: true },
    };
    emit();
    if (toastTimer) clearTimeout(toastTimer);
    if (autoAnimate && !state.freeze) {
      toastTimer = setTimeout(() => {
        state = {
          ...state,
          toast: { ...state.toast, visible: false },
        };
        emit();
      }, 2800);
    }
  }

  function spawnAgentFloatingFx(agentId: AgentId, payload: FloatingFxPayload) {
    const ag = state.agents[agentId];
    if (!ag) return;
    const fxId = ++fxIdSeq;
    const fx: FloatingFx = {
      id: fxId,
      agentId,
      u: ag.u,
      v: ag.v,
      z: (ag.z || 0) + 74,
      icon: payload.icon,
      text: payload.text,
    };
    state = {
      ...state,
      floatingFx: [...state.floatingFx, fx],
    };
    emit();
    if (autoAnimate && !state.freeze) {
      scheduleTimeout(() => {
        state = {
          ...state,
          floatingFx: state.floatingFx.filter((item) => item.id !== fxId),
        };
        emit();
      }, 1250);
    }
  }

  const actions = {
    showToast,
    spawnAgentFloatingFx,

    switchTheme(themeId: ThemeId) {
      state = {
        ...state,
        theme: themeId,
        propState: {
          ...state.propState,
          holoTableMode: themeId === 'cyber' ? 'floating' : 'pillar',
        },
      };
      emit();
      showToast({ kind: 'icon', icon: THEME_ICON_MAP[themeId] }, `Switched to ${THEMES[themeId].name}`);
    },

    cycleNextTheme() {
      const order: ThemeId[] = ['daylight', 'cyber', 'watercolor'];
      const next = order[(order.indexOf(state.theme) + 1) % order.length];
      actions.switchTheme(next);
    },

    toggleHoloTableMode() {
      const nextMode = state.propState.holoTableMode === 'pillar' ? 'floating' : 'pillar';
      state = {
        ...state,
        propState: { ...state.propState, holoTableMode: nextMode },
      };
      emit();
      showToast(
        { kind: 'icon', icon: 'prop_holo_table' },
        `Conference table set to ${nextMode === 'floating' ? 'Magnetic Floating (z=35)' : 'Central Pillar (z=30)'}`,
      );
    },

    toggleSpliceMode(forceVal?: boolean) {
      const nextSplice = typeof forceVal === 'boolean' ? forceVal : !state.spliceMode;
      state = {
        ...state,
        spliceMode: nextSplice,
        commandPopoverOpen: nextSplice ? false : state.commandPopoverOpen,
        pickerTarget: nextSplice ? state.pickerTarget : null,
        camZoom: nextSplice ? Math.min(state.camZoom, 0.9) : state.camZoom,
      };
      emit();
      if (nextSplice) {
        showToast(
          { kind: 'icon', icon: 'ui_puzzle' },
          'Click any [ + Add Room ] slot to open visual room previews!',
        );
      }
    },

    openRoomPicker(
      ru: number,
      rv: number,
      mode: 'add' | 'replace',
      anchorX: number,
      anchorY: number,
      forceSplice = false,
    ) {
      state = {
        ...state,
        spliceMode: forceSplice ? true : state.spliceMode,
        commandPopoverOpen: false,
        pickerTarget: { ru, rv, mode, anchorX, anchorY },
      };
      emit();
    },

    closeRoomPicker() {
      if (!state.pickerTarget) return;
      state = { ...state, pickerTarget: null };
      emit();
    },

    confirmRoomSelection(kindId: RoomKind) {
      if (!state.pickerTarget) return;
      const { ru, rv, mode } = state.pickerTarget;
      const mod = MODULE_CATALOG[kindId];
      let nextRooms = state.rooms.map((r) => ({ ...r }));

      if (mode === 'replace') {
        nextRooms = nextRooms.map((r) => (r.ru === ru && r.rv === rv ? { ...r, kind: kindId } : r));
        showToast({ kind: 'icon', icon: mod.icon }, `Swapped slot (${ru}, ${rv}) to "${mod.name}"`);
      } else {
        if (!hasRoom(nextRooms, ru, rv)) {
          nextRooms.push({ ru, rv, kind: kindId });
        }
        showToast({ kind: 'icon', icon: mod.icon }, `Snapped "${mod.name}" — adjacent walls merged!`);
      }

      const nextAgents = assignAgentsToRooms(
        nextRooms,
        state.activeAgentIds,
        state.agents,
        true,
        arrivalSeq,
      );
      state = {
        ...state,
        presetId: 'custom',
        rooms: nextRooms,
        pickerTarget: null,
        agents: nextAgents,
      };
      emit();
    },

    removeRoomAt(ru: number, rv: number) {
      if (!hasRoom(state.rooms, ru, rv)) return;
      if (!isFloorplanConnectedAfterRemoval(state.rooms, ru, rv)) {
        if (state.rooms.length <= 1) {
          showToast(
            { kind: 'icon', icon: 'ui_lock' },
            'Keep at least 1 Room Module on the Floorplan.',
          );
          return;
        }
        const targetRoom = state.rooms.find((r) => r.ru === ru && r.rv === rv);
        const modName = targetRoom ? MODULE_CATALOG[targetRoom.kind].name : 'Bridge Room Module';
        showToast(
          { kind: 'icon', icon: 'ui_lock' },
          `${modName} (${ru}, ${rv}) is a bridge Room Module — removing it would split the Floorplan into unreachable islands.`,
        );
        return;
      }

      const nextRooms = state.rooms.filter((r) => !(r.ru === ru && r.rv === rv));
      const closePicker =
        state.pickerTarget && state.pickerTarget.ru === ru && state.pickerTarget.rv === rv
          ? null
          : state.pickerTarget;
      const nextAgents = assignAgentsToRooms(
        nextRooms,
        state.activeAgentIds,
        state.agents,
        true,
        arrivalSeq,
      );
      state = {
        ...state,
        rooms: nextRooms,
        presetId: 'custom',
        pickerTarget: closePicker,
        agents: nextAgents,
      };
      emit();
      showToast(
        { kind: 'icon', icon: 'ui_trash' },
        'Removed module — agents relocated & perimeter walls re-sealed',
      );
    },

    applyPresetLayout(key: 'lshape' | 'quad' | 'tshape' | 'mega') {
      const nextRooms = PRESET_LAYOUTS[key].map((r) => ({ ...r }));
      const nextAgents = assignAgentsToRooms(nextRooms, state.activeAgentIds, {}, false, arrivalSeq);
      state = {
        ...state,
        pickerTarget: null,
        presetId: key,
        rooms: nextRooms,
        agents: nextAgents,
        camX: 0,
        camY: 18,
        camZoom: nextRooms.length >= 5 ? 0.88 : 1.02,
      };
      emit();
      showToast(
        { kind: 'icon', icon: 'ui_blueprint' },
        `Applied ${nextRooms.length}-module layout with ${state.activeAgentIds.length} active agents`,
      );
    },

    selectSidebarTeam(teamId: TeamId) {
      const t = TEAMS.find((item) => item.id === teamId);
      if (!t) return;
      const restoredLoadouts =
        state.factoryReplayActive && preReplaySnapshot
          ? cloneLoadouts(preReplaySnapshot.loadouts)
          : state.agentLoadouts;
      preReplaySnapshot = null;

      const nextRooms = PRESET_LAYOUTS[t.preset].map((r) => ({ ...r }));
      const nextSquad = [...t.squad];
      const nextAgents = assignAgentsToRooms(nextRooms, nextSquad, {}, false, arrivalSeq);

      state = {
        ...state,
        teamId: t.id,
        presetId: t.preset,
        rooms: nextRooms,
        pickerTarget: null,
        activeAgentIds: nextSquad,
        agentLoadouts: restoredLoadouts,
        factoryReplayActive: false,
        selectedAgentId: nextSquad[0],
        inspectorMode: 'agent',
        openLoadoutSlot: null,
        agents: nextAgents,
        camX: 0,
        camY: 18,
        camZoom: nextRooms.length >= 5 ? 0.88 : 1.02,
      };
      emit();
      showToast(
        { kind: 'icon', icon: t.icon },
        `Applied ${nextRooms.length}-module layout with ${nextSquad.length} active agents`,
      );
    },

    selectAgent(agentId: AgentId) {
      if (!state.agents[agentId]) return;
      const meta = AGENT_ROSTER[agentId];
      const roleSpec = ROLES_SPEC[state.agentLoadouts[agentId].role];
      state = {
        ...state,
        selectedAgentId: agentId,
        inspectorMode: 'agent',
        openLoadoutSlot: null,
      };
      emit();
      showToast(
        { kind: 'portrait', agentId },
        `Selected ${meta.name} · ${roleSpec.name}`,
      );
    },

    cycleSelectedAgent() {
      if (!state.activeAgentIds.length) return;
      const idx = state.activeAgentIds.indexOf(state.selectedAgentId);
      const nextId = state.activeAgentIds[(idx + 1) % state.activeAgentIds.length];
      actions.selectAgent(nextId);
    },

    dispatchSelectedAgentTo(
      stationTag: string,
      preferredRoom: { ru: number; rv: number } | null = null,
      opts: { subKey?: string; clickU?: number; clickV?: number; silentToast?: boolean } = {},
    ) {
      const id = state.selectedAgentId;
      if (!id || !state.agents[id]) return;

      const nextAgents = cloneAgents(state.agents);
      const ag = nextAgents[id];
      const allGroups = collectStationGroups(state.rooms);
      const isDirectCapability = STATION_CAPABILITY_SET.has(stationTag as StationCapability);
      let groups = isDirectCapability ? [] : allGroups.filter((g) => g.tag === stationTag);
      let resolvedCapability: CapabilityResolution | null = null;

      if (!groups.length) {
        const cap = mapTagToCapability(stationTag);
        resolvedCapability = resolveStationByCapability(cap, state.rooms, allGroups, nextAgents);
        if (!resolvedCapability.group) {
          state = {
            ...state,
            lastCapabilityFallback: resolvedCapability,
          };
          emit();
          if (resolvedCapability.hint && !opts.silentToast) {
            showToast({ kind: 'icon', icon: 'ui_puzzle' }, resolvedCapability.hint);
          }
          return;
        }
        groups = [resolvedCapability.group];
      }

      if (opts.subKey && !resolvedCapability) {
        const subFiltered = groups.filter((g) => g.subKey === opts.subKey);
        if (subFiltered.length) groups = subFiltered;
      }

      const selectedRole = state.agentLoadouts[id]?.role;
      const groupOccupancyCount = (gKey: string) =>
        state.activeAgentIds.filter(
          (oid) => oid !== id && nextAgents[oid] && nextAgents[oid].groupKey === gKey,
        ).length;
      const groupMaxComfortable = (g: (typeof groups)[number]) =>
        g.archetype === 'seat_with_partners' ? 1 : g.archetype === 'sofa2' ? 2 : g.multiSlots.length;
      const hasReviewablePrimaryOccupant = (g: (typeof groups)[number]) =>
        g.archetype === 'seat_with_partners' &&
        state.activeAgentIds.some(
          (oid) =>
            oid !== id &&
            state.agentLoadouts[oid]?.role !== 'auditor' &&
            nextAgents[oid]?.stationKey === g.primarySeat.key,
        );

      groups.sort((a, b) => {
        if (preferredRoom) {
          const aRoom = a.ru === preferredRoom.ru && a.rv === preferredRoom.rv ? 0 : 1;
          const bRoom = b.ru === preferredRoom.ru && b.rv === preferredRoom.rv ? 0 : 1;
          if (aRoom !== bRoom) return aRoom - bRoom;
        } else if (selectedRole === 'auditor' && stationTag === 'desk') {
          const aPair = hasReviewablePrimaryOccupant(a) ? 0 : 1;
          const bPair = hasReviewablePrimaryOccupant(b) ? 0 : 1;
          if (aPair !== bPair) return aPair - bPair;
        } else {
          const aHasRoom = groupOccupancyCount(a.groupKey) < groupMaxComfortable(a) ? 0 : 1;
          const bHasRoom = groupOccupancyCount(b.groupKey) < groupMaxComfortable(b) ? 0 : 1;
          if (aHasRoom !== bHasRoom) return aHasRoom - bHasRoom;
        }
        return (
          Math.hypot(a.centerU - ag.u, a.centerV - ag.v) -
          Math.hypot(b.centerU - ag.u, b.centerV - ag.v)
        );
      });

      const chosenGroup = groups[0];
      const res = coordinateGroupArrivalMut(
        state.rooms,
        state.activeAgentIds,
        nextAgents,
        id,
        chosenGroup,
        arrivalSeq,
        { ...opts, agentLoadouts: state.agentLoadouts },
      );
      if (res.moved) {
        state = {
          ...state,
          agents: nextAgents,
          inspectorMode: 'agent',
          lastCapabilityFallback: resolvedCapability?.degraded ? resolvedCapability : null,
        };
        emit();
        ensureAnimationLoop();
        if (!opts.silentToast) {
          if (resolvedCapability?.degraded && resolvedCapability.hint) {
            showToast({ kind: 'icon', icon: 'ui_puzzle' }, resolvedCapability.hint);
          } else {
            const adjustNote = res.adjustedNames.length
              ? ` (${res.adjustedNames.join(' & ')} shifted to make room!)`
              : '';
            showToast(
              { kind: 'portrait', agentId: id },
              `${AGENT_ROSTER[id].name} · ${res.targetActivity}${adjustNote}`,
            );
          }
        }
      }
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
      const fromId = opts.fromAgentId ?? state.selectedAgentId;
      const fromAg = state.agents[fromId];
      if (!fromAg) return;

      const kind: DossierRelayKind = opts.kind ?? 'dossier';
      const fromRole = state.agentLoadouts[fromId]?.role ?? 'orchestrator';
      const otherActiveIds = state.activeAgentIds.filter(
        (id) => id !== fromId && Boolean(state.agents[id]),
      );

      let toId: AgentId;
      let toUV: { u: number; v: number };
      let fallbackRes: CapabilityResolution | null = null;

      if (kind === 'output') {
        const outboxRes = resolveStationByCapability(
          'outbox',
          state.rooms,
          undefined,
          state.agents,
        );
        if (outboxRes.degraded) {
          fallbackRes = outboxRes;
        }
        toId =
          opts.toAgentId ??
          otherActiveIds.find((id) => state.agentLoadouts[id]?.role === 'auditor') ??
          otherActiveIds[0] ??
          fromId;
        if (outboxRes.group) {
          const outSlot = getGroupPrimarySlot(outboxRes.group);
          toUV = { u: outSlot.walkU, v: outSlot.walkV };
        } else {
          const toAg = state.agents[toId] ?? fromAg;
          toUV = { u: toAg.walkOriginU ?? toAg.u, v: toAg.walkOriginV ?? toAg.v };
        }
      } else {
        toId =
          opts.toAgentId ??
          otherActiveIds.find((id) => state.agentLoadouts[id]?.role !== fromRole) ??
          otherActiveIds[0] ??
          fromId;
        const toAg = state.agents[toId] ?? fromAg;
        toUV = { u: toAg.walkOriginU ?? toAg.u, v: toAg.walkOriginV ?? toAg.v };
      }

      const fromUV = {
        u: fromAg.walkOriginU ?? fromAg.u,
        v: fromAg.walkOriginV ?? fromAg.v,
      };
      const waypoints = buildDossierRelayWaypoints(state.rooms, fromUV, toUV);
      const label =
        opts.label ?? (kind === 'output' ? 'Verified Output' : defaultDossierLabelForRole(fromRole));
      const initialProgress = autoAnimate && !state.freeze ? 0 : 0.55;

      const relay: DossierRelayState = {
        id: `relay_${++relayIdSeq}`,
        kind,
        label,
        fromAgentId: fromId,
        toAgentId: toId,
        waypoints,
        progress: initialProgress,
      };

      let nextThreadEntries = flushSupersededRelayEntries(state.threadEntries);
      let nextArchivedOutputs = state.archivedOutputs;
      let nextSelectedOutputId = state.selectedOutputId;
      let nextOutputCount = state.archivedOutputCount;

      if (kind === 'dossier') {
        const manualThreadId = `thread_${++threadSeq}`;
        const manualEntry: ThreadEntry = {
          id: manualThreadId,
          ts: '2026-12-02T09:42:00Z',
          runId: state.activeRunTitle ? 'workflow' : 'manual',
          eventType: 'dossier.relayed',
          title: label,
          summary: `${AGENT_ROSTER[fromId].name} relayed ${label} across the Floorplan to ${AGENT_ROSTER[toId].name}.`,
          fromAgentId: fromId,
          toAgentId: toId,
          role: fromRole,
          delivered: state.freeze,
        };
        nextThreadEntries = [...nextThreadEntries, manualEntry];
        if (!state.freeze) {
          relayThreadEntryMap.set(relay.id, manualThreadId);
        }
      } else if (kind === 'output' && state.freeze) {
        nextOutputCount += 1;
        workflowCountedRelays.add(relay.id);
        const outMeta = resolveOutboxDestinationMeta(state.rooms);
        const outId = `output_${nextOutputCount}`;
        const sealedTitle = `${AGENT_ROSTER[fromId].name} Verified Output`;
        const frozenOutEntry: ArchivedOutputEntry = {
          id: outId,
          number: nextOutputCount,
          title: sealedTitle,
          summary: `Sealed ${label} at ${outMeta.destinationLabel}.`,
          markdownBody: [
            `### OUTPUT #${nextOutputCount}: ${sealedTitle}`,
            `Prepared by **${AGENT_ROSTER[fromId].name}** (*${ROLES_SPEC[fromRole].name}*) and sealed into the workspace archive.`,
            `- **Archive Station**: ${outMeta.destinationLabel}`,
          ].join('\n'),
          authorId: fromId,
          role: fromRole,
          qaVerified: true,
          archivedAt: '2026-12-02T09:42:00Z',
          destinationLabel: outMeta.destinationLabel,
          degradedFallback: outMeta.degradedFallback,
        };
        nextArchivedOutputs = [frozenOutEntry, ...nextArchivedOutputs];
        nextSelectedOutputId = outId;
        nextThreadEntries = [
          ...nextThreadEntries,
          {
            id: `thread_${++threadSeq}`,
            ts: '2026-12-02T09:42:00Z',
            runId: 'manual',
            eventType: 'output.archived',
            title: `OUTPUT #${nextOutputCount} Sealed`,
            summary: `Archived ${sealedTitle} at ${outMeta.destinationLabel}.`,
            fromAgentId: fromId,
            role: fromRole,
          },
        ];
      }

      state = {
        ...state,
        activeDossierRelay: relay,
        archivedOutputCount: nextOutputCount,
        archivedOutputs: nextArchivedOutputs,
        selectedOutputId: nextSelectedOutputId,
        threadEntries: nextThreadEntries,
        lastCapabilityFallback: fallbackRes ?? state.lastCapabilityFallback,
      };
      emit();

      if (autoAnimate && !state.freeze) {
        ensureAnimationLoop();
      }

      if (!opts.silentToast) {
        if (fallbackRes?.hint) {
          showToast({ kind: 'icon', icon: 'ui_puzzle' }, fallbackRes.hint);
        } else if (kind === 'output') {
          showToast(
            { kind: 'icon', icon: 'proto_handoff' },
            `${AGENT_ROSTER[fromId].name} relaying ${label} to Output Outbox`,
          );
        } else {
          showToast(
            { kind: 'icon', icon: 'proto_handoff' },
            `${AGENT_ROSTER[fromId].name} relayed ${label} to ${AGENT_ROSTER[toId].name}`,
          );
        }
      }
    },

    sendAgentToFloorPoint(agentId: AgentId, targetU: number, targetV: number) {
      const nextAgents = cloneAgents(state.agents);
      const res = sendAgentToFloorPointMut(
        state.rooms,
        state.activeAgentIds,
        nextAgents,
        agentId,
        targetU,
        targetV,
        arrivalSeq,
        false,
      );
      if (!res.moved || !res.goal) return;

      const rippleTs = getNow();
      simClockMs = rippleTs;
      state = {
        ...state,
        agents: nextAgents,
        walkRipple: { u: res.goal.u, v: res.goal.v, ts: rippleTs },
      };
      emit();
      if (res.adjustedOtherName) {
        showToast(
          { kind: 'portrait', agentId },
          `${res.adjustedOtherName} stepped aside so ${AGENT_ROSTER[agentId].name} could join!`,
        );
      }
      ensureAnimationLoop();
    },

    handlePropClick(
      propKey: PropKey,
      opts: {
        ru?: number | null;
        rv?: number | null;
        subKey?: string;
        clickU?: number;
        clickV?: number;
      } = {},
    ) {
      const info = PROP_METADATA[propKey];
      if (!info) return;

      const res = info.act(state.propState, state.theme);
      const propToStation: Partial<Record<PropKey, string>> = {
        coffee_cart: 'coffee',
        whiteboard: 'board',
        sofa: 'sofa',
        arcade: 'arcade',
        snack_shelf: 'snack',
        boxes: 'outbox',
        cmd_desk: 'desk',
        collab_desk: 'desk',
        exec_desk: 'desk',
        holo_table: 'holo',
      };

      const nextAgents = cloneAgents(state.agents);
      let adjustMsg = '';
      const stationTag = propToStation[propKey];
      const ru = opts.ru ?? null;
      const rv = opts.rv ?? null;
      const subKey = opts.subKey || '';

      if (stationTag && state.selectedAgentId && !state.spliceMode) {
        const ag = nextAgents[state.selectedAgentId];
        const targetGroups = collectStationGroups(state.rooms).filter(
          (g) =>
            g.tag === stationTag &&
            (ru === null || (g.ru === ru && g.rv === rv)) &&
            (!subKey || g.subKey === subKey),
        );
        const alreadyHere =
          ag &&
          (!ag.path || ag.path.length === 0) &&
          targetGroups.some((g) => g.groupKey === ag.groupKey);

        if (!alreadyHere) {
          const prevOtherStates = new Map<AgentId, string | null>(
            state.activeAgentIds
              .filter((id) => id !== state.selectedAgentId && nextAgents[id])
              .map((id) => [id, nextAgents[id].stationKey]),
          );

          let groups = collectStationGroups(state.rooms).filter((g) => g.tag === stationTag);
          if (subKey) {
            const subFiltered = groups.filter((g) => g.subKey === subKey);
            if (subFiltered.length) groups = subFiltered;
          }
          if (groups.length && ag) {
            groups.sort((a, b) => {
              if (ru !== null && rv !== null) {
                const aRoom = a.ru === ru && a.rv === rv ? 0 : 1;
                const bRoom = b.ru === ru && b.rv === rv ? 0 : 1;
                if (aRoom !== bRoom) return aRoom - bRoom;
              }
              return (
                Math.hypot(a.centerU - ag.u, a.centerV - ag.v) -
                Math.hypot(b.centerU - ag.u, b.centerV - ag.v)
              );
            });
            coordinateGroupArrivalMut(
              state.rooms,
              state.activeAgentIds,
              nextAgents,
              state.selectedAgentId,
              groups[0],
              arrivalSeq,
              { clickU: opts.clickU, clickV: opts.clickV, agentLoadouts: state.agentLoadouts },
            );
            ensureAnimationLoop();
          }

          const shifted: string[] = [];
          prevOtherStates.forEach((oldKey, oid) => {
            if (nextAgents[oid] && nextAgents[oid].stationKey !== oldKey) {
              shifted.push(AGENT_ROSTER[oid].name);
            }
          });
          if (shifted.length) {
            adjustMsg = ` · ${shifted.join(' & ')} adjusted position for ${AGENT_ROSTER[state.selectedAgentId].name}!`;
          }
        }
      }

      state = {
        ...state,
        propState: res.nextProps,
        lastInspectedProp: propKey,
        inspectorMode: 'prop',
        inspectedPropBadge: res.badge,
        inspectedPropDesc: res.msg,
        agents: nextAgents,
      };
      emit();
      showToast({ kind: 'icon', icon: info.icon }, `${res.msg}${adjustMsg}`);
    },

    triggerInspectedProp() {
      actions.handlePropClick(state.lastInspectedProp);
    },

    assignRoleToSelected(role: RoleId) {
      const id = state.selectedAgentId;
      const roleSpec = ROLES_SPEC[role];
      if (!id || !roleSpec) return;

      const prevLd = state.agentLoadouts[id];
      const { loadout: nextLd, migrated } = migrateLoadoutForRole(prevLd, role);
      const nextLoadouts = { ...state.agentLoadouts, [id]: nextLd };

      state = {
        ...state,
        agentLoadouts: nextLoadouts,
        openLoadoutSlot: null,
      };
      emit();

      const protoName =
        roleSpec.protocols.find((p) => p.id === nextLd.protocol)?.name ?? 'Protocol';
      const slotSummaryMap: Record<LoadoutSlotId, string> = {
        primary: roleSpec.lockedPrimary.name,
        mcp: MCP_MODULES[nextLd.mcp].name,
        protocol: protoName,
      };
      const migratedNames = migrated.map((slot) => slotSummaryMap[slot]).join(', ');
      const migSuffix = migrated.length ? ` · Auto-migrated ${migratedNames}` : '';

      spawnAgentFloatingFx(id, { icon: roleSpec.icon, text: roleSpec.name.toUpperCase() });
      showToast(
        { kind: 'icon', icon: roleSpec.icon },
        `${AGENT_ROSTER[id].name} assigned to ${roleSpec.name}${migSuffix}`,
      );
    },

    toggleSlotDrawer(slot: LoadoutSlotId | null) {
      if (slot === 'primary') return;
      state = {
        ...state,
        openLoadoutSlot: state.openLoadoutSlot === slot ? null : slot,
      };
      emit();
    },

    equipMcpModule(moduleId: McpModuleId) {
      const id = state.selectedAgentId;
      const mod = MCP_MODULES[moduleId];
      if (!id || !mod) return;

      const prevLd = state.agentLoadouts[id];
      const roleSpec = ROLES_SPEC[prevLd.role];
      const validation = validateAgentLoadout(prevLd.role, moduleId, prevLd.protocol);
      if (!validation.ok) {
        const reason = validation.violations[0]?.reason ?? 'Restricted for active Role.';
        showToast(
          { kind: 'icon', icon: 'ui_lock' },
          `${mod.name} locked for ${roleSpec.name} — ${reason}`,
        );
        return;
      }

      const nextLd: AgentLoadout = { ...prevLd, mcp: moduleId };
      state = {
        ...state,
        agentLoadouts: { ...state.agentLoadouts, [id]: nextLd },
        openLoadoutSlot: null,
      };
      emit();

      spawnAgentFloatingFx(id, { icon: mod.icon, text: mod.name });
      showToast(
        { kind: 'icon', icon: mod.icon },
        `Equipped ${mod.name} on ${AGENT_ROSTER[id].name}`,
      );
    },

    equipProtocol(protocolId: ProtocolId) {
      const id = state.selectedAgentId;
      const protoBase = PROTOCOLS[protocolId];
      if (!id || !protoBase) return;

      const prevLd = state.agentLoadouts[id];
      const roleSpec = ROLES_SPEC[prevLd.role];
      const validation = validateAgentLoadout(prevLd.role, prevLd.mcp, protocolId);
      if (!validation.ok) {
        const reason = validation.violations[0]?.reason ?? 'Restricted for active Role.';
        showToast(
          { kind: 'icon', icon: 'ui_lock' },
          `Protocol locked for ${roleSpec.name} — ${reason}`,
        );
        return;
      }

      const roleProto = roleSpec.protocols.find((p) => p.id === protocolId);
      const protoLabel = roleProto?.name ?? 'Protocol';
      const nextLd: AgentLoadout = { ...prevLd, protocol: protocolId };
      state = {
        ...state,
        agentLoadouts: { ...state.agentLoadouts, [id]: nextLd },
        openLoadoutSlot: null,
      };
      emit();

      spawnAgentFloatingFx(id, { icon: protoBase.icon, text: protoLabel });
      showToast(
        { kind: 'icon', icon: protoBase.icon },
        `Activated ${protoLabel} on ${AGENT_ROSTER[id].name}`,
      );
    },

    setManageTeamModalOpen(open: boolean) {
      state = {
        ...state,
        manageTeamModalOpen: open,
        ...(open
          ? { mobileTab: 'squads' as MobileTabId, sheetDetent: 'full' as SheetDetent }
          : {}),
      };
      emit();
    },

    setRoleCodexModalOpen(open: boolean) {
      state = {
        ...state,
        roleCodexModalOpen: open,
        ...(open
          ? {
               mobileTab: 'dex' as MobileTabId,
               sheetDetent:
                 state.sheetDetent === 'collapsed' || state.sheetDetent === 'peek'
                   ? ('half' as SheetDetent)
                   : state.sheetDetent,
             }
          : state.mobileTab === 'dex'
            ? { mobileTab: 'stage' as MobileTabId, sheetDetent: 'collapsed' as SheetDetent }
            : {}),
      };
      emit();
    },

    selectMobileTab(tab: MobileTabId) {
      if (tab === 'stage') {
        if (state.mobileTab === 'stage' && state.sheetDetent === 'collapsed') {
          const ag = state.agents[state.selectedAgentId];
          if (ag) {
            const center = getRoomsCenterUV(state.rooms);
            const pt = wPt(ag.u, ag.v, ag.z || 0, center);
            const frame = computeFollowAgentCamera(
              pt,
              state.camZoom,
              state.stageViewportSize.width,
              state.stageViewportSize.height,
              { topInsetPx: 8, bottomInsetPx: 52 },
            );
            state = {
              ...state,
              camX: frame.panX,
              camY: frame.panY,
              camZoom: frame.zoom,
            };
            emit();
            showToast(
              { kind: 'portrait', agentId: state.selectedAgentId },
              `Centered camera on ${AGENT_ROSTER[state.selectedAgentId].name}`,
            );
          }
          return;
        }
        state = {
          ...state,
          mobileTab: 'stage',
          sheetDetent: 'collapsed',
          pickerTarget: null,
          manageTeamModalOpen: false,
          roleCodexModalOpen: false,
        };
        emit();
        return;
      }

      const nextDetent: SheetDetent =
        state.mobileTab === tab && (state.sheetDetent === 'half' || state.sheetDetent === 'full')
          ? state.sheetDetent
          : 'half';

      state = {
        ...state,
        mobileTab: tab,
        sheetDetent: nextDetent,
        pickerTarget: tab === 'build' ? state.pickerTarget : null,
        manageTeamModalOpen: tab === 'squads' ? state.manageTeamModalOpen : false,
        roleCodexModalOpen: tab === 'dex',
      };
      emit();
    },

    setSheetDetent(detent: SheetDetent) {
      if (detent === 'collapsed') {
        state = {
          ...state,
          sheetDetent: 'collapsed',
          mobileTab: 'stage',
          pickerTarget: null,
          manageTeamModalOpen: false,
          roleCodexModalOpen: false,
        };
      } else {
        state = {
          ...state,
          sheetDetent: detent,
          mobileTab: state.mobileTab === 'stage' ? 'agent' : state.mobileTab,
        };
      }
      emit();
    },

    openMobilePeek() {
      state = {
        ...state,
        mobileTab: 'agent',
        sheetDetent: 'peek',
        pickerTarget: null,
        manageTeamModalOpen: false,
        roleCodexModalOpen: false,
      };
      emit();
    },

    openMobileRoomPicker(
      ru: number,
      rv: number,
      mode: 'add' | 'replace',
      anchorX: number,
      anchorY: number,
      forceSplice = false,
    ) {
      const center = getRoomsCenterUV(state.rooms);
      const slotPt = wPt(ru * ROOM_S + ROOM_S * 0.5, rv * ROOM_S + ROOM_S * 0.5, 0, center);
      const sw = Math.max(1, state.stageViewportSize.width);
      const sh = Math.max(1, state.stageViewportSize.height);
      const vbScale = Math.min(sw / 1520, sh / 760);
      const outerH = sh + 108;
      const sheetH = outerH * 0.5;
      const upperH = Math.max(110, sh - sheetH);
      const targetSvgY = 80 + (upperH * 0.5 - sh * 0.5) / vbScale;
      const zoom = Math.max(PORTRAIT_MIN_ZOOM, Math.min(1.6, state.camZoom));
      const panX = +(-slotPt.x * zoom).toFixed(2);
      const panY = +(targetSvgY - slotPt.y * zoom).toFixed(2);

      state = {
        ...state,
        spliceMode: forceSplice ? true : state.spliceMode,
        commandPopoverOpen: false,
        pickerTarget: { ru, rv, mode, anchorX, anchorY },
        mobileTab: 'build',
        sheetDetent: 'half',
        followSelectedAgent: false,
        camX: panX,
        camY: panY,
        camZoom: zoom,
      };
      emit();
    },

    toggleFollowSelectedAgent(forceVal?: boolean) {
      const nextFollow = typeof forceVal === 'boolean' ? forceVal : !state.followSelectedAgent;
      if (nextFollow) {
        const ag = state.agents[state.selectedAgentId];
        if (ag) {
          const center = getRoomsCenterUV(state.rooms);
          const pt = wPt(ag.u, ag.v, ag.z || 0, center);
          const frame = computeFollowAgentCamera(
            pt,
            state.camZoom,
            state.stageViewportSize.width,
            state.stageViewportSize.height,
            { topInsetPx: 8, bottomInsetPx: 52 },
          );
          state = {
            ...state,
            followSelectedAgent: true,
            camX: frame.panX,
            camY: frame.panY,
            camZoom: frame.zoom,
          };
          emit();
          return;
        }
      }
      state = { ...state, followSelectedAgent: nextFollow };
      emit();
    },

    setLabelsMode(mode: LabelsMode) {
      state = { ...state, labelsMode: mode };
      emit();
    },

    setStageViewportSize(width: number, height: number) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (state.stageViewportSize.width === w && state.stageViewportSize.height === h) {
        return;
      }
      state = {
        ...state,
        stageViewportSize: { width: w, height: h },
      };
      emit();
    },

    framePortraitStage(opts?: { width?: number; height?: number; detent?: SheetDetent }) {
      const sw = Math.max(1, Math.round(opts?.width ?? state.stageViewportSize.width));
      const sh = Math.max(1, Math.round(opts?.height ?? state.stageViewportSize.height));
      const detent = opts?.detent ?? state.sheetDetent;
      const roomsForBounds: RoomModuleInstance[] = state.spliceMode
        ? [
            ...state.rooms,
            ...computeSnapCandidates(state.rooms).map((c) => ({
              ru: c.ru,
              rv: c.rv,
              kind: 'pod_cmd' as RoomKind,
            })),
          ]
        : state.rooms;
      const bounds = computeRoomsWorldBounds(roomsForBounds);
      const outerH = sh + 108;
      const sheetHeightPx =
        detent === 'half'
          ? Math.round(outerH * 0.5)
          : detent === 'full'
            ? Math.round(outerH * 0.72)
            : detent === 'peek'
              ? 110
              : 0;
      const frame = computePortraitCamera(bounds, sw, sh, {
        topInsetPx: 8,
        bottomInsetPx: sheetHeightPx > 0 ? 8 : 52,
        sheetHeightPx,
      });
      state = {
        ...state,
        stageViewportSize: { width: sw, height: sh },
        camX: frame.panX,
        camY: frame.panY,
        camZoom: frame.zoom,
      };
      emit();
    },

    toggleAgentInTeam(id: AgentId) {
      const idx = state.activeAgentIds.indexOf(id);
      if (idx >= 0) {
        if (state.activeAgentIds.length <= 1) {
          showToast(
            { kind: 'icon', icon: 'ui_alert' },
            'Keep at least 1 active agent in the workspace',
          );
          return;
        }
        const nextActive = state.activeAgentIds.filter((x) => x !== id);
        const nextAgents = cloneAgents(state.agents);
        delete nextAgents[id];
        const nextSel = state.selectedAgentId === id ? nextActive[0] : state.selectedAgentId;
        state = {
          ...state,
          activeAgentIds: nextActive,
          agents: nextAgents,
          selectedAgentId: nextSel,
        };
        emit();
        showToast(
          { kind: 'portrait', agentId: id },
          `${AGENT_ROSTER[id].name} stepped out to the Lounge`,
        );
      } else {
        const nextActive = [...state.activeAgentIds, id];
        const nextAgents = assignAgentsToRooms(
          state.rooms,
          nextActive,
          state.agents,
          true,
          arrivalSeq,
        );
        state = {
          ...state,
          activeAgentIds: nextActive,
          agents: nextAgents,
          selectedAgentId: id,
          inspectorMode: 'agent',
        };
        emit();
        showToast(
          { kind: 'portrait', agentId: id },
          `${AGENT_ROSTER[id].name} joined the workspace!`,
        );
      }
    },

    deployAllTenAgents() {
      const nextActive = [...AGENT_ORDER];
      const nextAgents = assignAgentsToRooms(
        state.rooms,
        nextActive,
        state.agents,
        true,
        arrivalSeq,
      );
      state = {
        ...state,
        activeAgentIds: nextActive,
        agents: nextAgents,
      };
      emit();
      showToast(
        { kind: 'icon', icon: 'ui_people' },
        'All 10 calibrated Ligne Claire agents deployed across the office!',
      );
    },

    resetTeamDefaultAgents() {
      const team = TEAMS.find((t) => t.id === state.teamId) || TEAMS[0];
      const nextActive = [...team.squad];
      const nextAgents = assignAgentsToRooms(state.rooms, nextActive, {}, false, arrivalSeq);
      state = {
        ...state,
        activeAgentIds: nextActive,
        agents: nextAgents,
        selectedAgentId: nextActive.includes(state.selectedAgentId)
          ? state.selectedAgentId
          : nextActive[0],
      };
      emit();
      showToast(
        { kind: 'icon', icon: 'ui_swap' },
        `Restored default ${team.name} squad (${team.squad.length} agents)`,
      );
    },

    setCamera(camX: number, camY: number, camZoom?: number) {
      const resolvedZoom =
        camZoom !== undefined
          ? Math.max(PORTRAIT_MIN_ZOOM, Math.min(PORTRAIT_MAX_ZOOM, +camZoom.toFixed(2)))
          : state.camZoom;
      state = {
        ...state,
        camX,
        camY,
        camZoom: resolvedZoom,
      };
      emit();
    },

    stepZoom(delta: number) {
      const nextZoom = Math.max(
        PORTRAIT_MIN_ZOOM,
        Math.min(PORTRAIT_MAX_ZOOM, +(state.camZoom + delta).toFixed(2)),
      );
      state = { ...state, camZoom: nextZoom };
      emit();
    },

    zoomToCloseup() {
      state = { ...state, camZoom: 1.4, camX: 0, camY: 24 };
      emit();
      showToast(
        { kind: 'icon', icon: 'ui_zoom' },
        'Zoomed to 140% — inspect spacious walkways & Ligne Claire linework',
      );
    },

    resetCamera() {
      state = {
        ...state,
        camX: 0,
        camY: 18,
        camZoom: state.rooms.length >= 5 ? 0.88 : 1.02,
      };
      emit();
    },

    setInspectorOpen(open: boolean) {
      if (state.inspectorOpen === open) return;
      state = { ...state, inspectorOpen: open };
      emit();
    },

    toggleInspectorOpen() {
      state = { ...state, inspectorOpen: !state.inspectorOpen };
      emit();
    },

    setDesktopInspectorTab(tab: DesktopInspectorTab) {
      if (state.desktopInspectorTab === tab && state.inspectorOpen) return;
      state = {
        ...state,
        desktopInspectorTab: tab,
        inspectorOpen: true,
      };
      emit();
    },

    setSquadDrawerOpen(open: boolean) {
      if (state.squadDrawerOpen === open) return;
      state = {
        ...state,
        squadDrawerOpen: open,
        commandPopoverOpen: open ? false : state.commandPopoverOpen,
      };
      emit();
    },

    toggleSquadDrawer() {
      const nextOpen = !state.squadDrawerOpen;
      state = {
        ...state,
        squadDrawerOpen: nextOpen,
        commandPopoverOpen: nextOpen ? false : state.commandPopoverOpen,
      };
      emit();
    },

    setDesktopHelpOpen(open: boolean) {
      if (state.desktopHelpOpen === open) return;
      state = {
        ...state,
        desktopHelpOpen: open,
        commandPopoverOpen: open ? false : state.commandPopoverOpen,
      };
      emit();
    },

    toggleDesktopHelpOpen() {
      const nextHelp = !state.desktopHelpOpen;
      state = {
        ...state,
        desktopHelpOpen: nextHelp,
        commandPopoverOpen: nextHelp ? false : state.commandPopoverOpen,
      };
      emit();
    },

    setCommandMention(target: AgentId | 'squad') {
      state = {
        ...state,
        commandMention: target,
        commandPopoverOpen: false,
      };
      emit();
    },

    setCommandPrompt(value: string) {
      state = {
        ...state,
        commandPrompt: value,
      };
      emit();
    },

    toggleCommandPopover(forceVal?: boolean) {
      const nextOpen = typeof forceVal === 'boolean' ? forceVal : !state.commandPopoverOpen;
      state = {
        ...state,
        commandPopoverOpen: nextOpen,
        spliceMode: nextOpen ? false : state.spliceMode,
        pickerTarget: nextOpen ? null : state.pickerTarget,
        squadDrawerOpen: nextOpen ? false : state.squadDrawerOpen,
        desktopHelpOpen: nextOpen ? false : state.desktopHelpOpen,
      };
      emit();
    },

    setMobileAgentSubTab(tab: MobileAgentSubTab) {
      if (state.mobileAgentSubTab === tab) return;
      state = {
        ...state,
        mobileAgentSubTab: tab,
      };
      emit();
    },

    openMobileCommandComposer() {
      state = {
        ...state,
        mobileTab: 'agent',
        mobileAgentSubTab: 'thread',
        sheetDetent: state.sheetDetent === 'full' ? 'full' : 'half',
        pickerTarget: null,
        manageTeamModalOpen: false,
        roleCodexModalOpen: false,
      };
      emit();
    },

    selectArchivedOutput(outputId: string) {
      state = {
        ...state,
        selectedOutputId: outputId,
      };
      emit();
    },

    restoreStudioLoadouts(opts: { silentToast?: boolean } = {}) {
      if (!preReplaySnapshot) {
        if (state.factoryReplayActive) {
          state = { ...state, factoryReplayActive: false };
          emit();
        }
        return;
      }
      const restoredLoadouts = cloneLoadouts(preReplaySnapshot.loadouts);
      const restoredActiveIds = [...preReplaySnapshot.activeAgentIds];
      const restoredSelected = restoredActiveIds.includes(preReplaySnapshot.selectedAgentId)
        ? preReplaySnapshot.selectedAgentId
        : restoredActiveIds[0];
      const restoredAgents = assignAgentsToRooms(
        state.rooms,
        restoredActiveIds,
        state.agents,
        true,
        arrivalSeq,
      );
      preReplaySnapshot = null;

      state = {
        ...state,
        activeAgentIds: restoredActiveIds,
        agentLoadouts: restoredLoadouts,
        agents: restoredAgents,
        selectedAgentId: restoredSelected,
        factoryReplayActive: false,
      };
      emit();

      if (!opts.silentToast) {
        showToast(
          { kind: 'icon', icon: 'ui_swap' },
          'Restored default Studio Loadouts across active Squad',
        );
      }
    },

    submitCommandPrompt() {
      if (state.factoryReplayActive && preReplaySnapshot) {
        actions.restoreStudioLoadouts({ silentToast: true });
      }
      const promptText = state.commandPrompt;
      const targetMention = state.commandMention;
      const outMeta = resolveOutboxDestinationMeta(state.rooms);

      state = {
        ...state,
        commandPrompt: '',
        commandPopoverOpen: false,
        spliceMode: false,
        inspectorOpen: true,
        desktopInspectorTab: 'thread',
        mobileAgentSubTab: 'thread',
      };
      emit();

      startAdapterRunWithChoreography(() => {
        adapter.startRun({
          prompt: promptText,
          target: targetMention,
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
      });
    },

    runScenarioPreset(scenarioId: ScenarioPresetId) {
      const isFactoryReplay = scenarioId.startsWith('factory_issue_');
      if (isFactoryReplay) {
        applyFactorySprintLoadoutOverride();
      } else if (state.factoryReplayActive && preReplaySnapshot) {
        actions.restoreStudioLoadouts({ silentToast: true });
      }

      const outMeta = resolveOutboxDestinationMeta(state.rooms);
      state = {
        ...state,
        commandPopoverOpen: false,
        spliceMode: false,
        inspectorOpen: true,
        desktopInspectorTab: 'thread',
        mobileAgentSubTab: 'thread',
      };
      emit();

      startAdapterRunWithChoreography(() => {
        adapter.startRun({
          scenarioId,
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
      });
    },

    reviewPendingApprovalDraft(opts: { openMobileSheet?: boolean } = {}) {
      state = {
        ...state,
        spliceMode: false,
        inspectorOpen: true,
        desktopInspectorTab: 'outputs',
        mobileAgentSubTab: 'outputs',
        ...(opts.openMobileSheet
          ? {
              mobileTab: 'agent' as MobileTabId,
              sheetDetent:
                state.sheetDetent === 'full' ? ('full' as SheetDetent) : ('half' as SheetDetent),
            }
          : {}),
      };
      emit();
    },

    approvePendingGate() {
      const gate = state.pendingApprovalGate;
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
      const gate = state.pendingApprovalGate;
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
      const targetOutput = state.archivedOutputs.find((item) => item.id === outputId);
      if (!targetOutput) return;
      if (state.factoryReplayActive && preReplaySnapshot) {
        actions.restoreStudioLoadouts({ silentToast: true });
      }
      const outMeta = resolveOutboxDestinationMeta(state.rooms);
      const revisionPrompt = feedback.trim() || `Revise ${targetOutput.title}`;

      state = {
        ...state,
        commandPopoverOpen: false,
        spliceMode: false,
        inspectorOpen: true,
        desktopInspectorTab: 'thread',
        mobileAgentSubTab: 'thread',
      };
      emit();

      startAdapterRunWithChoreography(() => {
        adapter.startRun({
          prompt: revisionPrompt,
          target: targetOutput.authorId,
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
      });
    },

    closeAllOverlays() {
      if (
        !state.pickerTarget &&
        !state.manageTeamModalOpen &&
        !state.roleCodexModalOpen &&
        !state.squadDrawerOpen &&
        !state.desktopHelpOpen &&
        !state.commandPopoverOpen &&
        state.sheetDetent === 'collapsed'
      ) {
        return;
      }
      state = {
        ...state,
        pickerTarget: null,
        manageTeamModalOpen: false,
        roleCodexModalOpen: false,
        squadDrawerOpen: false,
        desktopHelpOpen: false,
        commandPopoverOpen: false,
        mobileTab: 'stage',
        sheetDetent: 'collapsed',
      };
      emit();
    },
  };

  function applyFactorySprintLoadoutOverride() {
    if (!state.factoryReplayActive || !preReplaySnapshot) {
      preReplaySnapshot = {
        loadouts: cloneLoadouts(state.agentLoadouts),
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

    const nextLoadouts = cloneLoadouts(state.agentLoadouts);
    for (const reqId of FACTORY_SPRINT_AGENT_IDS) {
      nextLoadouts[reqId] = { ...FACTORY_SPRINT_LOADOUTS[reqId] };
    }

    const nextAgents = assignAgentsToRooms(
      state.rooms,
      nextActive,
      state.agents,
      true,
      arrivalSeq,
    );

    state = {
      ...state,
      activeAgentIds: nextActive,
      agentLoadouts: nextLoadouts,
      agents: nextAgents,
      factoryReplayActive: true,
    };
  }

  function settleWalkingAgentsMut(
    activeIds: readonly AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
  ) {
    for (const id of activeIds) {
      const ag = agentsMap[id];
      if (!ag) continue;
      if (ag.targetStation) {
        const st = ag.targetStation;
        ag.u = st.u;
        ag.v = st.v;
        ag.z = st.z || 0;
        ag.walkOriginU = st.walkU;
        ag.walkOriginV = st.walkV;
        ag.pose = st.pose;
        ag.facing = st.facing;
        ag.chairSlot = st.chairSlot;
        ag.status = st.status;
        ag.activity = st.activity;
        ag.bubble = st.bubble;
        ag.targetStation = null;
      }
      ag.path = [];
    }
  }

  function ensureAgentActiveMut(
    agentId: AgentId,
    activeIds: AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
  ) {
    if (!activeIds.includes(agentId)) {
      activeIds.push(agentId);
    }
    if (!agentsMap[agentId]) {
      const assigned = assignAgentsToRooms(state.rooms, activeIds, agentsMap, true, arrivalSeq);
      for (const id of activeIds) {
        if (assigned[id]) {
          agentsMap[id] = assigned[id];
        }
      }
    }
  }

  function routeWorkflowAgentMut(
    agentId: AgentId,
    stationOrCap: string | undefined,
    activeIds: AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
    loadouts: Record<AgentId, AgentLoadout>,
    partnerTargetId?: AgentId,
  ): CapabilityResolution | null {
    ensureAgentActiveMut(agentId, activeIds, agentsMap);
    const allGroups = collectStationGroups(state.rooms);
    const cap = mapTagToCapability(stationOrCap || 'command');

    let targetGroup: StationGroup | null = null;
    let fallback: CapabilityResolution | null = null;

    if (cap === 'qa_review' && partnerTargetId && agentsMap[partnerTargetId]) {
      const targetAg = agentsMap[partnerTargetId];
      const occupiedGroup = allGroups.find(
        (g): g is Extract<StationGroup, { archetype: 'seat_with_partners' }> =>
          g.archetype === 'seat_with_partners' &&
          g.tag === 'desk' &&
          (targetAg.groupKey === g.groupKey || targetAg.stationKey === g.primarySeat.key),
      );
      if (occupiedGroup) {
        targetGroup = occupiedGroup;
      }
    }

    if (!targetGroup && cap === 'workstation') {
      const collabDesks = allGroups.filter(
        (g): g is Extract<StationGroup, { archetype: 'seat_with_partners' }> =>
          g.archetype === 'seat_with_partners' && (g.subKey === 'col1' || g.subKey === 'col2'),
      );
      if (collabDesks.length > 0) {
        const alreadySeatedHere = collabDesks.find(
          (g) => agentsMap[agentId]?.stationKey === g.primarySeat.key,
        );
        const freeCollabDesk = collabDesks.find(
          (g) =>
            !activeIds.some(
              (oid) => oid !== agentId && agentsMap[oid]?.stationKey === g.primarySeat.key,
            ),
        );
        targetGroup = alreadySeatedHere ?? freeCollabDesk ?? collabDesks[0];
      }
    }

    if (!targetGroup) {
      const res = resolveStationByCapability(cap, state.rooms, allGroups, agentsMap);
      targetGroup = res.group;
      if (res.degraded) {
        fallback = res;
      }
    }

    if (targetGroup) {
      coordinateGroupArrivalMut(
        state.rooms,
        activeIds,
        agentsMap,
        agentId,
        targetGroup,
        arrivalSeq,
        { agentLoadouts: loadouts },
      );
      if (instantChoreographySnap) {
        settleWalkingAgentsMut(activeIds, agentsMap);
      }
    }

    return fallback;
  }

  function handleRuntimeEvent(ev: RuntimeEvent) {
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
    const nextAgents = cloneAgents(state.agents);
    let nextStatus = state.workflowRunStatus;
    let nextRunTitle = state.activeRunTitle;
    let nextGate = state.pendingApprovalGate;
    let nextThread =
      ev.event === 'run.started'
        ? [baseEntry]
        : [...state.threadEntries, baseEntry];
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
        nextStatus = 'running';
        nextGate = null;
        nextRunTitle = ev.title ?? 'Workflow Run';
        if (fromAgentId) {
          const fb = routeWorkflowAgentMut(
            fromAgentId,
            ev.station ?? 'command',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
          );
          if (fb) nextFallback = fb;
        }
        break;
      }

      case 'task.assigned': {
        nextStatus = 'running';
        const assignee = toAgentId ?? ev.agentId;
        if (assignee) {
          const fb = routeWorkflowAgentMut(
            assignee,
            ev.station ?? 'workstation',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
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
          const fb = routeWorkflowAgentMut(
            actor,
            ev.station ?? 'workstation',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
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
        if (fromAgentId) ensureAgentActiveMut(fromAgentId, nextActiveIds, nextAgents);
        if (toAgentId) ensureAgentActiveMut(toAgentId, nextActiveIds, nextAgents);
        if (fromAgentId && toAgentId && nextAgents[fromAgentId] && nextAgents[toAgentId]) {
          const fAg = nextAgents[fromAgentId];
          const tAg = nextAgents[toAgentId];
          const waypoints = buildDossierRelayWaypoints(
            state.rooms,
            { u: fAg.walkOriginU ?? fAg.u, v: fAg.walkOriginV ?? fAg.v },
            { u: tAg.walkOriginU ?? tAg.u, v: tAg.walkOriginV ?? tAg.v },
          );
          if (instantChoreographySnap) {
            const targetAwaitingGate =
              nextGate?.agentId === toAgentId ||
              tAg.status === 'NEEDS YOU' ||
              tAg.targetStation?.status === 'NEEDS YOU';
            if (!targetAwaitingGate) {
              tAg.bubble = 'bulb';
              tAg.status = 'RECEIVED DOSSIER';
              tAg.activity = `Received ${ev.title ?? 'Dossier'} from ${AGENT_ROSTER[fromAgentId].name}`;
              if (!silentChoreography) {
                fxToSpawn = {
                  agentId: toAgentId,
                  payload: { icon: 'proto_handoff', text: 'DOSSIER RECEIVED' },
                };
              }
            }
          } else {
            nextThread = flushSupersededRelayEntries(nextThread);
            const rId = `relay_${++relayIdSeq}`;
            nextRelay = {
              id: rId,
              kind: 'dossier',
              label: ev.title ?? 'Workflow Dossier',
              fromAgentId,
              toAgentId,
              waypoints,
              progress: autoAnimate && !state.freeze ? 0 : 0.55,
            };
            relayThreadEntryMap.set(rId, entryId);
          }
        }
        break;
      }

      case 'qa.completed': {
        const auditor = ev.agentId ?? fromAgentId;
        const target = ev.targetAgentId ?? (toAgentId !== 'ara' ? toAgentId : undefined);
        if (auditor) {
          const fb = routeWorkflowAgentMut(
            auditor,
            'qa_review',
            nextActiveIds,
            nextAgents,
            state.agentLoadouts,
            target,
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
        const fb = routeWorkflowAgentMut(
          gateOwner,
          ev.station ?? 'workstation',
          nextActiveIds,
          nextAgents,
          state.agentLoadouts,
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
        ensureAgentActiveMut(author, nextActiveIds, nextAgents);
        const outMeta = resolveOutboxDestinationMeta(state.rooms);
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
          const outSlot = outGroup ? getGroupPrimarySlot(outGroup) : null;
          const toUV = outSlot
            ? { u: outSlot.walkU, v: outSlot.walkV }
            : { u: fromAg.walkOriginU ?? fromAg.u, v: fromAg.walkOriginV ?? fromAg.v };
          const rId = `relay_${++relayIdSeq}`;
          workflowCountedRelays.add(rId);
          nextRelay = {
            id: rId,
            kind: 'output',
            label: `OUTPUT #${outNum}`,
            fromAgentId: author,
            toAgentId: author,
            waypoints: buildDossierRelayWaypoints(
              state.rooms,
              { u: fromAg.walkOriginU ?? fromAg.u, v: fromAg.walkOriginV ?? fromAg.v },
              toUV,
            ),
            progress: autoAnimate && !state.freeze ? 0 : 0.55,
          };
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

    state = {
      ...state,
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
    };
    emit();

    if (fxToSpawn) {
      spawnAgentFloatingFx(fxToSpawn.agentId, fxToSpawn.payload);
    }
    if (toastPayload) {
      showToast(toastPayload.icon, toastPayload.text);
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
    if (state.freeze) {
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

  const unsubscribeAdapter = adapter.subscribe(handleRuntimeEvent);

  // Initialize deterministic URL harness scenario (`hitl` | `completed` | `factory4` | `factory2`) if requested
  if (harness?.scenario) {
    instantChoreographySnap = true;
    silentChoreography = true;
    try {
      const outMeta = resolveOutboxDestinationMeta(state.rooms);
      if (harness.scenario === 'hitl') {
        adapter.startRun({
          scenarioId: 'launch_campaign',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
        flushAdapterSynchronously();
      } else if (harness.scenario === 'completed') {
        adapter.startRun({
          scenarioId: 'launch_campaign',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
        flushAdapterSynchronously();
        if (state.pendingApprovalGate) {
          adapter.resolveApprovalGate({
            gateId: state.pendingApprovalGate.gateId,
            decision: 'approved',
          });
          flushAdapterSynchronously();
        }
      } else if (harness.scenario === 'factory4') {
        applyFactorySprintLoadoutOverride();
        adapter.startRun({
          scenarioId: 'factory_issue_4',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
        flushAdapterSynchronously();
      } else if (harness.scenario === 'factory2') {
        applyFactorySprintLoadoutOverride();
        adapter.startRun({
          scenarioId: 'factory_issue_2',
          activeAgentIds: state.activeAgentIds,
          agentLoadouts: state.agentLoadouts,
          nextOutputNumber: state.archivedOutputCount + 1,
          degradedOutboxFallback: outMeta.degradedFallback,
        });
        flushAdapterSynchronously();
      }
    } finally {
      instantChoreographySnap = false;
      silentChoreography = false;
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
    if (state.walkRipple) return true;
    if (state.workflowRunStatus === 'running' && !state.freeze) return true;
    if (state.activeDossierRelay && !state.freeze) return true;
    return state.activeAgentIds.some((id) => {
      const ag = state.agents[id];
      return !!(ag && ag.path && ag.path.length > 0);
    });
  }

  function dispose() {
    unsubscribeAdapter();
    adapter.dispose();
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    for (const t of fxTimers) {
      clearTimeout(t);
    }
    fxTimers.clear();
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
