import {
  AGENT_ORDER,
  AGENT_ROSTER,
  createDefaultLoadout,
  evaluateSynergiesForLoadout,
  LOADOUT_ITEMS,
  MODULE_CATALOG,
  PRESET_LAYOUTS,
  PROP_METADATA,
  ROLE_CLASSES,
  SYNERGY_RECIPES,
  TEAMS,
} from '../engine/catalog';
import {
  assignAgentsToRooms,
  collectStationGroups,
  coordinateGroupArrivalMut,
  findFreeWalkableSpotNear,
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
import { facingFromDelta } from '../engine/pathfinding';
import {
  computeFollowAgentCamera,
  computePortraitCamera,
  computeRoomsWorldBounds,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
} from '../engine/portraitFraming';
import { THEMES } from '../engine/themes';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  DesktopInspectorTab,
  FloatingFx,
  FloatingFxPayload,
  GearItemId,
  LoadoutItemId,
  MobileTabId,
  PickerTarget,
  PresetId,
  PrimaryItemId,
  PropInteractionState,
  PropKey,
  RelicItemId,
  RoleClassId,
  RoomKind,
  RoomModuleInstance,
  SheetDetent,
  SlotType,
  SynergyId,
  TeamId,
  ThemeId,
} from '../engine/types';
import type { HarnessParams, LabelsMode } from '../engine/urlHarness';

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
  unlockedSynergies: SynergyId[];
  openLoadoutSlot: SlotType | null;
  agents: Record<AgentId, AgentRuntimeState>;
  selectedAgentId: AgentId;
  inspectorMode: 'agent' | 'prop';
  lastInspectedProp: PropKey;

  walkRipple: { u: number; v: number; ts: number } | null;
  floatingFx: FloatingFx[];
  toast: { icon: ToastIcon; text: string; visible: boolean };

  manageTeamModalOpen: boolean;
  synergyDexModalOpen: boolean;

  mobileTab: MobileTabId;
  sheetDetent: SheetDetent;
  inspectorOpen: boolean;
  desktopInspectorTab: DesktopInspectorTab;
  squadDrawerOpen: boolean;
  desktopHelpOpen: boolean;
  followSelectedAgent: boolean;
  labelsMode: LabelsMode;
  freeze: boolean;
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
  /** Custom random source `[0, 1)` for deterministic loadout rerolls in tests. */
  random?: () => number;
  initialPreset?: 'lshape' | 'quad' | 'tshape' | 'mega';
  initialSquad?: AgentId[];
  initialTheme?: ThemeId;
  /** Validated URL query harness parameters parsed once at initialization. */
  harness?: HarnessParams;
}

function createInitialLoadouts(): Record<AgentId, AgentLoadout> {
  const map = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    map[id] = createDefaultLoadout(id);
  }
  return map;
}

function collectUnlockedSynergies(
  prev: SynergyId[],
  activeIds: AgentId[],
  loadouts: Record<AgentId, AgentLoadout>,
): SynergyId[] {
  const set = new Set<SynergyId>(prev);
  for (const id of activeIds) {
    for (const syn of evaluateSynergiesForLoadout(loadouts[id])) {
      set.add(syn.id);
    }
  }
  return Array.from(set);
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

export function createWorkspaceStore(options: WorkspaceStoreOptions = {}) {
  const autoAnimate = options.autoAnimate ?? false;
  const getNow =
    options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const getRandom = options.random ?? Math.random;

  const arrivalSeq = { current: 1 };
  let fxIdSeq = 1;
  let simClockMs = getNow();
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const fxTimers = new Set<ReturnType<typeof setTimeout>>();
  let animFrameId: number | null = null;
  let lastRafTs = 0;

  const harness = options.harness;
  const presetKey = harness?.preset ?? options.initialPreset ?? 'quad';
  const initialRooms = PRESET_LAYOUTS[presetKey].map((r) => ({ ...r }));
  const baseSquad: AgentId[] = options.initialSquad
    ? [...options.initialSquad]
    : ['ara', 'miro', 'remi', 'luna'];
  if (harness?.agent && !baseSquad.includes(harness.agent)) {
    baseSquad.push(harness.agent);
  }
  const initialSquad: AgentId[] = baseSquad;
  const initialTheme: ThemeId = harness?.theme ?? options.initialTheme ?? 'cyber';
  const initialTab: MobileTabId = harness?.tab ?? 'stage';
  const initialSplice = harness?.splice ?? initialTab === 'build';
  const initialDetent: SheetDetent =
    harness?.detent ?? (initialTab !== 'stage' ? 'half' : 'collapsed');
  const initialInspectorOpen: boolean = harness?.inspector
    ? harness.inspector === 'open'
    : true;
  const initialDesktopInspectorTab: DesktopInspectorTab =
    initialTab === 'agent' ? 'inspector' : 'inspector';
  const initialSquadDrawerOpen: boolean = initialTab === 'squads';
  const initialLabels: LabelsMode = harness?.labels ?? 'selected';
  const initialFreeze = harness?.freeze ?? false;
  const initialPinnedClock = harness?.clock ?? null;
  const initialLoadouts = createInitialLoadouts();
  const initialAgents = assignAgentsToRooms(
    initialRooms,
    initialSquad,
    {},
    false,
    arrivalSeq,
  );
  const initialUnlocked = collectUnlockedSynergies([], initialSquad, initialLoadouts);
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
    unlockedSynergies: initialUnlocked,
    openLoadoutSlot: null,
    agents: initialAgents,
    selectedAgentId: harness?.agent ?? initialSquad[0] ?? 'ara',
    inspectorMode: 'agent',
    lastInspectedProp: 'holo_table',

    walkRipple: null,
    floatingFx: [],
    toast: { icon: { kind: 'icon', icon: 'ui_sparkle' }, text: 'Ready', visible: false },

    manageTeamModalOpen: false,
    synergyDexModalOpen: initialTab === 'dex',

    mobileTab: initialTab,
    sheetDetent: initialDetent,
    inspectorOpen: initialInspectorOpen,
    desktopInspectorTab: initialDesktopInspectorTab,
    squadDrawerOpen: initialSquadDrawerOpen,
    desktopHelpOpen: false,
    followSelectedAgent: false,
    labelsMode: initialLabels,
    freeze: initialFreeze,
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
      camX: nextCamX,
      camY: nextCamY,
      camZoom: nextCamZoom,
    };
    emit();
    return anyActive;
  }

  function onAnimationFrame(now: number) {
    const dt = Math.min(0.06, Math.max(0, (now - lastRafTs) / 1000));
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
      lastRafTs = getNow();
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
      if (state.rooms.length <= 1) return;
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
      const nextRooms = PRESET_LAYOUTS[t.preset].map((r) => ({ ...r }));
      const nextSquad = [...t.squad];
      const nextAgents = assignAgentsToRooms(nextRooms, nextSquad, {}, false, arrivalSeq);
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        nextSquad,
        state.agentLoadouts,
      );

      state = {
        ...state,
        teamId: t.id,
        presetId: t.preset,
        rooms: nextRooms,
        pickerTarget: null,
        activeAgentIds: nextSquad,
        unlockedSynergies: unlocked,
        selectedAgentId: nextSquad[0],
        inspectorMode: 'agent',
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
      const syns = evaluateSynergiesForLoadout(state.agentLoadouts[agentId]);
      const meta = AGENT_ROSTER[agentId];
      state = {
        ...state,
        selectedAgentId: agentId,
        inspectorMode: 'agent',
        openLoadoutSlot: null,
      };
      emit();
      const synTag = syns.length ? ` · Active Synergy: ${syns[0].name}` : '';
      showToast({ kind: 'portrait', agentId }, `Selected ${meta.name}${synTag}`);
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
      let groups = collectStationGroups(state.rooms).filter((g) => g.tag === stationTag);
      if (!groups.length) {
        const roomHint =
          stationTag === 'arcade'
            ? 'Arcade & Supply'
            : stationTag === 'coffee' || stationTag === 'sofa'
              ? 'Coffee Lounge'
              : 'matching';
        showToast(
          { kind: 'icon', icon: 'ui_puzzle' },
          `No ${roomHint} module connected yet — click "Edit Space" to snap one!`,
        );
        return;
      }

      if (opts.subKey) {
        const subFiltered = groups.filter((g) => g.subKey === opts.subKey);
        if (subFiltered.length) groups = subFiltered;
      }

      const groupOccupancyCount = (gKey: string) =>
        state.activeAgentIds.filter(
          (oid) => oid !== id && nextAgents[oid] && nextAgents[oid].groupKey === gKey,
        ).length;
      const groupMaxComfortable = (g: (typeof groups)[number]) =>
        g.archetype === 'seat_with_partners' ? 1 : g.archetype === 'sofa2' ? 2 : g.multiSlots.length;

      groups.sort((a, b) => {
        if (preferredRoom) {
          const aRoom = a.ru === preferredRoom.ru && a.rv === preferredRoom.rv ? 0 : 1;
          const bRoom = b.ru === preferredRoom.ru && b.rv === preferredRoom.rv ? 0 : 1;
          if (aRoom !== bRoom) return aRoom - bRoom;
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
        opts,
      );
      if (res.moved) {
        state = {
          ...state,
          agents: nextAgents,
          inspectorMode: 'agent',
        };
        emit();
        ensureAnimationLoop();
        if (!opts.silentToast) {
          const adjustNote = res.adjustedNames.length
            ? ` (${res.adjustedNames.join(' & ')} shifted to make room!)`
            : '';
          showToast(
            { kind: 'portrait', agentId: id },
            `${AGENT_ROSTER[id].name} · ${res.targetActivity}${adjustNote}`,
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
              { clickU: opts.clickU, clickV: opts.clickV },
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

    assignRoleClassToSelected(roleId: RoleClassId) {
      const id = state.selectedAgentId;
      const role = ROLE_CLASSES[roleId];
      if (!id || !role) return;

      const prevCount = state.unlockedSynergies.length;
      const nextLd: AgentLoadout = { roleClass: role.id, ...role.loadout };
      const nextLoadouts = { ...state.agentLoadouts, [id]: nextLd };
      const syns = evaluateSynergiesForLoadout(nextLd);
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        state.activeAgentIds,
        nextLoadouts,
      );

      state = {
        ...state,
        agentLoadouts: nextLoadouts,
        unlockedSynergies: unlocked,
        openLoadoutSlot: null,
      };
      emit();

      const synMsg = syns.length ? ` · Unlocked ${syns[0].name}!` : '';
      spawnAgentFloatingFx(id, { icon: role.icon, text: role.name.toUpperCase() });
      showToast(
        { kind: 'icon', icon: role.icon },
        `${AGENT_ROSTER[id].name} equipped [${role.name}] kit${synMsg}`,
      );
      if (unlocked.length > prevCount && syns.length && autoAnimate) {
        scheduleTimeout(
          () => spawnAgentFloatingFx(id, { icon: syns[0].icon, text: 'SYNERGY!' }),
          320,
        );
      }
    },

    toggleSlotDrawer(slotName: SlotType | null) {
      state = {
        ...state,
        openLoadoutSlot: state.openLoadoutSlot === slotName ? null : slotName,
      };
      emit();
    },

    equipItemInSlot(slotName: SlotType, itemId: LoadoutItemId) {
      const id = state.selectedAgentId;
      const item = LOADOUT_ITEMS[itemId];
      if (!id || !item || item.slot !== slotName) return;

      const prevLd = state.agentLoadouts[id];
      const prevSyns = evaluateSynergiesForLoadout(prevLd).map((s) => s.id);
      const nextLd: AgentLoadout = {
        ...prevLd,
        [slotName]: itemId,
      } as AgentLoadout;
      const nextLoadouts = { ...state.agentLoadouts, [id]: nextLd };
      const newSyns = evaluateSynergiesForLoadout(nextLd);
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        state.activeAgentIds,
        nextLoadouts,
      );

      state = {
        ...state,
        agentLoadouts: nextLoadouts,
        unlockedSynergies: unlocked,
        openLoadoutSlot: null,
      };
      emit();

      const newlyTriggered = newSyns.find((s) => !prevSyns.includes(s.id));
      if (newlyTriggered) {
        spawnAgentFloatingFx(id, { icon: newlyTriggered.icon, text: `${newlyTriggered.name}!` });
        showToast(
          { kind: 'icon', icon: newlyTriggered.icon },
          `SYNERGY EVOLUTION! ${AGENT_ROSTER[id].name} became [${newlyTriggered.name}]!`,
        );
      } else {
        spawnAgentFloatingFx(id, { icon: item.icon, text: item.name });
        showToast(
          { kind: 'icon', icon: item.icon },
          `Equipped ${item.name} on ${AGENT_ROSTER[id].name}`,
        );
      }
    },

    rerollAgentLoadout(targetId?: AgentId) {
      const id = targetId || state.selectedAgentId;
      if (!id) return;
      const primaries = Object.values(LOADOUT_ITEMS).filter((i) => i.slot === 'primary');
      const gears = Object.values(LOADOUT_ITEMS).filter((i) => i.slot === 'gear');
      const relics = Object.values(LOADOUT_ITEMS).filter((i) => i.slot === 'relic');
      const roleKeys = Object.keys(ROLE_CLASSES) as RoleClassId[];

      const pick = <T,>(arr: T[]) => arr[Math.floor(getRandom() * arr.length)];
      const p = pick(primaries).id as PrimaryItemId;
      const g = pick(gears).id as GearItemId;
      const r = pick(relics).id as RelicItemId;
      const matchedRole =
        roleKeys.find((rk) => ROLE_CLASSES[rk].loadout.primary === p) || pick(roleKeys);

      const nextLd: AgentLoadout = { roleClass: matchedRole, primary: p, gear: g, relic: r };
      const nextLoadouts = { ...state.agentLoadouts, [id]: nextLd };
      const syns = evaluateSynergiesForLoadout(nextLd);
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        state.activeAgentIds,
        nextLoadouts,
      );

      state = {
        ...state,
        agentLoadouts: nextLoadouts,
        unlockedSynergies: unlocked,
        openLoadoutSlot: null,
      };
      emit();

      if (syns.length) {
        spawnAgentFloatingFx(id, { icon: syns[0].icon, text: `${syns[0].name}!` });
        showToast(
          { kind: 'icon', icon: 'ui_dice' },
          `JACKPOT ROLL! ${AGENT_ROSTER[id].name} rolled [${syns[0].name}]!`,
        );
      } else {
        spawnAgentFloatingFx(id, { icon: 'ui_dice', text: 'NEW BUILD!' });
        showToast(
          { kind: 'icon', icon: 'ui_dice' },
          `Rolled [${LOADOUT_ITEMS[p].name} + ${LOADOUT_ITEMS[g].name} + ${LOADOUT_ITEMS[r].name}] for ${AGENT_ROSTER[id].name}`,
        );
      }
    },

    rerollEntireSquadLoadouts() {
      const primaries = Object.values(LOADOUT_ITEMS).filter((i) => i.slot === 'primary');
      const gears = Object.values(LOADOUT_ITEMS).filter((i) => i.slot === 'gear');
      const relics = Object.values(LOADOUT_ITEMS).filter((i) => i.slot === 'relic');
      const roleKeys = Object.keys(ROLE_CLASSES) as RoleClassId[];
      const pick = <T,>(arr: T[]) => arr[Math.floor(getRandom() * arr.length)];

      const nextLoadouts = { ...state.agentLoadouts };
      let synTotal = 0;
      for (const id of state.activeAgentIds) {
        const p = pick(primaries).id as PrimaryItemId;
        const g = pick(gears).id as GearItemId;
        const r = pick(relics).id as RelicItemId;
        const matchedRole =
          roleKeys.find((rk) => ROLE_CLASSES[rk].loadout.primary === p) || pick(roleKeys);
        const ld: AgentLoadout = { roleClass: matchedRole, primary: p, gear: g, relic: r };
        nextLoadouts[id] = ld;
        synTotal += evaluateSynergiesForLoadout(ld).length;
      }

      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        state.activeAgentIds,
        nextLoadouts,
      );
      state = {
        ...state,
        agentLoadouts: nextLoadouts,
        unlockedSynergies: unlocked,
        openLoadoutSlot: null,
      };
      emit();
      showToast(
        { kind: 'icon', icon: 'ui_dice' },
        `Rerolled all ${state.activeAgentIds.length} agents — ${synTotal} active Roguelike Synergies on floor!`,
      );
    },

    equipSynergyRecipeFromDex(synId: SynergyId) {
      const syn = SYNERGY_RECIPES.find((s) => s.id === synId);
      const id = state.selectedAgentId;
      if (!syn || !id) return;

      const nextLd: AgentLoadout = { ...state.agentLoadouts[id] };
      for (const itemId of syn.needs) {
        const item = LOADOUT_ITEMS[itemId];
        if (item.slot === 'primary') nextLd.primary = item.id as PrimaryItemId;
        if (item.slot === 'gear') nextLd.gear = item.id as GearItemId;
        if (item.slot === 'relic') nextLd.relic = item.id as RelicItemId;
      }
      const matchedRole = (Object.keys(ROLE_CLASSES) as RoleClassId[]).find(
        (rk) => ROLE_CLASSES[rk].loadout.primary === nextLd.primary,
      );
      if (matchedRole) nextLd.roleClass = matchedRole;

      const nextLoadouts = { ...state.agentLoadouts, [id]: nextLd };
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        state.activeAgentIds,
        nextLoadouts,
      );

      state = {
        ...state,
        agentLoadouts: nextLoadouts,
        unlockedSynergies: unlocked,
        synergyDexModalOpen: false,
        mobileTab: state.mobileTab === 'dex' ? 'agent' : state.mobileTab,
      };
      emit();
      spawnAgentFloatingFx(id, { icon: syn.icon, text: `${syn.name}!` });
      showToast(
        { kind: 'icon', icon: syn.icon },
        `Equipped [${syn.name}] build onto ${AGENT_ROSTER[id].name}!`,
      );
    },

    triggerActiveSynergyPerk(synId: SynergyId) {
      const id = state.selectedAgentId;
      const ag = state.agents[id];
      const syn = SYNERGY_RECIPES.find((s) => s.id === synId);
      if (!id || !ag || !syn) return;

      if (synId === 'hype_producer') {
        const nextAgents = cloneAgents(state.agents);
        const teammates = state.activeAgentIds.filter((oid) => oid !== id).slice(0, 2);
        const holoGrp = collectStationGroups(state.rooms).find(
          (g) => g.tag === 'holo' || g.tag === 'board',
        );
        if (holoGrp) {
          coordinateGroupArrivalMut(
            state.rooms,
            state.activeAgentIds,
            nextAgents,
            id,
            holoGrp,
            arrivalSeq,
          );
          for (const tid of teammates) {
            coordinateGroupArrivalMut(
              state.rooms,
              state.activeAgentIds,
              nextAgents,
              tid,
              holoGrp,
              arrivalSeq,
            );
          }
        } else {
          teammates.forEach((tid, idx) => {
            const spot = findFreeWalkableSpotNear(
              state.rooms,
              state.activeAgentIds,
              nextAgents,
              ag.u + (idx ? 0.85 : -0.85),
              ag.v + 0.65,
              [tid],
            );
            if (spot) {
              sendAgentToFloorPointMut(
                state.rooms,
                state.activeAgentIds,
                nextAgents,
                tid,
                spot.u,
                spot.v,
                arrivalSeq,
                true,
              );
            }
          });
        }
        state = { ...state, agents: nextAgents };
        emit();
        ensureAnimationLoop();
        spawnAgentFloatingFx(id, { icon: 'syn_hype_producer', text: 'STAND-UP SYNC!' });
        showToast(
          { kind: 'portrait', agentId: id },
          `${AGENT_ROSTER[id].name} called a Stand-up Sync with ${teammates.map((t) => AGENT_ROSTER[t].name).join(' & ')}!`,
        );
        return;
      }

      if (synId === 'overclocked_hacker') {
        state = {
          ...state,
          propState: { ...state.propState, cmdScreenSlide: (state.propState.cmdScreenSlide + 1) % 3 },
        };
        emit();
        actions.dispatchSelectedAgentTo('desk', null, { silentToast: true });
        spawnAgentFloatingFx(id, { icon: 'syn_overclocked_hacker', text: '140% OVERCLOCK!' });
        showToast(
          { kind: 'icon', icon: 'syn_overclocked_hacker' },
          `${AGENT_ROSTER[id].name} triggered Overclocked Sprint (+40% speed & rapid compile)!`,
        );
        return;
      }

      if (synId === 'bug_whisperer') {
        spawnAgentFloatingFx(id, { icon: 'syn_bug_whisperer', text: '0 BUGS FOUND!' });
        showToast(
          { kind: 'icon', icon: 'syn_bug_whisperer' },
          `${AGENT_ROSTER[id].name}'s Rubber Duck squashed 3 race-condition bugs!`,
        );
        return;
      }

      if (synId === 'lead_visionary') {
        state = {
          ...state,
          propState: {
            ...state.propState,
            whiteboardSlide: (state.propState.whiteboardSlide + 1) % 3,
          },
        };
        emit();
        actions.dispatchSelectedAgentTo('board', null, { silentToast: true });
        spawnAgentFloatingFx(id, { icon: 'syn_lead_visionary', text: 'VISION PINNED!' });
        showToast(
          { kind: 'icon', icon: 'syn_lead_visionary' },
          `${AGENT_ROSTER[id].name} pinned new Ligne Claire storyboards to the Pitch Board!`,
        );
        return;
      }

      if (synId === 'chaos_qa') {
        state = {
          ...state,
          propState: { ...state.propState, arcadeScreen: (state.propState.arcadeScreen + 1) % 3 },
        };
        emit();
        spawnAgentFloatingFx(id, { icon: 'syn_chaos_qa', text: '9999 CRIT QA!' });
        showToast(
          { kind: 'icon', icon: 'syn_chaos_qa' },
          `${AGENT_ROSTER[id].name} ran a 120FPS stress-test pass!`,
        );
        return;
      }

      if (synId === 'zen_pm') {
        state = {
          ...state,
          propState: { ...state.propState, execApprovedSeal: true },
        };
        emit();
        spawnAgentFloatingFx(id, { icon: 'syn_zen_pm', text: 'BRIEF STAMPED!' });
        showToast(
          { kind: 'icon', icon: 'syn_zen_pm' },
          `${AGENT_ROSTER[id].name} aligned the roadmap & stamped executive approval!`,
        );
        return;
      }

      spawnAgentFloatingFx(id, { icon: syn.icon, text: `${syn.name.toUpperCase()}!` });
      showToast(
        { kind: 'icon', icon: syn.icon },
        `${AGENT_ROSTER[id].name} activated [${syn.name}] perk!`,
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

    setSynergyDexModalOpen(open: boolean) {
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        state.activeAgentIds,
        state.agentLoadouts,
      );
      state = {
        ...state,
        unlockedSynergies: unlocked,
        synergyDexModalOpen: open,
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
          synergyDexModalOpen: false,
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
        synergyDexModalOpen: tab === 'dex',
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
          synergyDexModalOpen: false,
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
        synergyDexModalOpen: false,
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
        const unlocked = collectUnlockedSynergies(
          state.unlockedSynergies,
          nextActive,
          state.agentLoadouts,
        );
        state = {
          ...state,
          activeAgentIds: nextActive,
          agents: nextAgents,
          unlockedSynergies: unlocked,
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
      const unlocked = collectUnlockedSynergies(
        state.unlockedSynergies,
        nextActive,
        state.agentLoadouts,
      );
      state = {
        ...state,
        activeAgentIds: nextActive,
        agents: nextAgents,
        unlockedSynergies: unlocked,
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
      state = { ...state, squadDrawerOpen: open };
      emit();
    },

    toggleSquadDrawer() {
      state = { ...state, squadDrawerOpen: !state.squadDrawerOpen };
      emit();
    },

    setDesktopHelpOpen(open: boolean) {
      if (state.desktopHelpOpen === open) return;
      state = { ...state, desktopHelpOpen: open };
      emit();
    },

    toggleDesktopHelpOpen() {
      state = { ...state, desktopHelpOpen: !state.desktopHelpOpen };
      emit();
    },

    closeAllOverlays() {
      if (
        !state.pickerTarget &&
        !state.manageTeamModalOpen &&
        !state.synergyDexModalOpen &&
        !state.squadDrawerOpen &&
        !state.desktopHelpOpen &&
        state.sheetDetent === 'collapsed'
      ) {
        return;
      }
      state = {
        ...state,
        pickerTarget: null,
        manageTeamModalOpen: false,
        synergyDexModalOpen: false,
        squadDrawerOpen: false,
        desktopHelpOpen: false,
        mobileTab: 'stage',
        sheetDetent: 'collapsed',
      };
      emit();
    },
  };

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
    return state.activeAgentIds.some((id) => {
      const ag = state.agents[id];
      return !!(ag && ag.path && ag.path.length > 0);
    });
  }

  function dispose() {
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
