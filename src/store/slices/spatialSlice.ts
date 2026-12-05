import {
  AGENT_ORDER,
  AGENT_ROSTER,
  createDefaultLoadout,
  MODULE_CATALOG,
  PRESET_LAYOUTS,
  PROP_METADATA,
  TEAMS,
} from '../../engine/catalog';
import {
  assignAgentsToRooms,
  collectStationGroups,
  coordinateGroupArrivalMut,
  getAgentWalkSpeed,
  sendAgentToFloorPointMut,
} from '../../engine/coordination';
import { getObstacleRectsFromEphemeralProps } from '../../engine/choreography';
import { hasRoom } from '../../engine/isometric';
import {
  computeAStarPath,
  doesPathIntersectObstacles,
  facingFromDelta,
  findNearestWalkableUV,
  isPointWalkable,
} from '../../engine/pathfinding';
import {
  MCP_MODULES,
  migrateLoadoutForRole,
  PROTOCOLS,
  ROLES_SPEC,
  validateAgentLoadout,
} from '../../engine/roles';
import {
  buildDossierRelayWaypoints,
  isFloorplanConnectedAfterRemoval,
  resolveStationByCapability,
} from '../../engine/spatialLoops';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  CapabilityResolution,
  DossierRelayKind,
  DossierRelayState,
  LoadoutSlotId,
  McpModuleId,
  PropKey,
  ProtocolId,
  RoleId,
  RoomKind,
  RoomModuleInstance,
  StationCapability,
  StationGroup,
  StationSlot,
  WorldUV,
} from '../../engine/types';
import {
  selectDisplayedThread,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
} from './threadSlice';
import type {
  ChromeHooks,
  PreparedManualRelay,
  SpatialStepResult,
  StateAccess,
  StoreClock,
} from './types';

export function createInitialLoadouts(): Record<AgentId, AgentLoadout> {
  const map = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    map[id] = createDefaultLoadout(id);
  }
  return map;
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

export function resolveOutboxDestinationMeta(rooms: readonly RoomModuleInstance[]): {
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

export interface SpatialSliceDeps {
  autoAnimate: boolean;
  arrivalSeq: { current: number };
  stateAccess: StateAccess;
  clock: StoreClock;
  chrome: ChromeHooks;
  ensureAnimationLoop: () => void;
}

export function createSpatialSlice({
  autoAnimate,
  arrivalSeq,
  stateAccess,
  clock,
  chrome,
  ensureAnimationLoop,
}: SpatialSliceDeps) {
  let relayIdSeq = 1;

  function assignAgentsForLayout(
    rooms: RoomModuleInstance[],
    activeAgentIds: readonly AgentId[],
    existingAgents: Partial<Record<AgentId, AgentRuntimeState>>,
    preserveExisting: boolean,
  ): Record<AgentId, AgentRuntimeState> {
    return assignAgentsToRooms(rooms, [...activeAgentIds], existingAgents, preserveExisting, arrivalSeq);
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
      const assigned = assignAgentsToRooms(
        stateAccess.getState().rooms,
        activeIds,
        agentsMap,
        true,
        arrivalSeq,
      );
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
    snapInstantly = false,
  ): CapabilityResolution | null {
    ensureAgentActiveMut(agentId, activeIds, agentsMap);
    const rooms = stateAccess.getState().rooms;
    const allGroups = collectStationGroups(rooms);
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
      const res = resolveStationByCapability(cap, rooms, allGroups, agentsMap);
      targetGroup = res.group;
      if (res.degraded) {
        fallback = res;
      }
    }

    if (targetGroup) {
      coordinateGroupArrivalMut(rooms, activeIds, agentsMap, agentId, targetGroup, arrivalSeq, {
        agentLoadouts: loadouts,
        extraObstacles: getObstacleRectsFromEphemeralProps(
          stateAccess.getState().liveEphemeralProps,
        ),
      });
      if (snapInstantly) {
        settleWalkingAgentsMut(activeIds, agentsMap);
      }
    }

    return fallback;
  }

  function resolveOutboxMeta(rooms?: readonly RoomModuleInstance[]) {
    return resolveOutboxDestinationMeta(rooms ?? stateAccess.getState().rooms);
  }

  function createDossierRelay(opts: {
    kind: DossierRelayKind;
    label: string;
    fromAgentId: AgentId;
    toAgentId: AgentId;
    fromUV: WorldUV;
    toUV: WorldUV;
    initialProgress: number;
  }): DossierRelayState {
    const curState = stateAccess.getState();
    return {
      id: `relay_${++relayIdSeq}`,
      kind: opts.kind,
      label: opts.label,
      fromAgentId: opts.fromAgentId,
      toAgentId: opts.toAgentId,
      waypoints: buildDossierRelayWaypoints(
        curState.rooms,
        opts.fromUV,
        opts.toUV,
        getObstacleRectsFromEphemeralProps(curState.liveEphemeralProps),
      ),
      progress: opts.initialProgress,
    };
  }

  function prepareManualRelay(
    opts: {
      fromAgentId?: AgentId;
      toAgentId?: AgentId;
      kind?: DossierRelayKind;
      label?: string;
    } = {},
  ): PreparedManualRelay | null {
    const state = stateAccess.getState();
    if (
      !selectIsViewingAuthoritativeLiveRun(state) ||
      selectDisplayedThread(state)?.origin === 'recorded'
    ) {
      return null;
    }
    const fromId = opts.fromAgentId ?? state.selectedAgentId;
    const fromAg = state.agents[fromId];
    if (!fromAg) return null;

    const kind: DossierRelayKind = opts.kind ?? 'dossier';
    const fromRole = state.agentLoadouts[fromId]?.role ?? 'orchestrator';
    const otherActiveIds = state.activeAgentIds.filter(
      (id) => id !== fromId && Boolean(state.agents[id]),
    );

    let toId: AgentId;
    let toUV: { u: number; v: number };
    let fallbackRes: CapabilityResolution | null = null;

    if (kind === 'output') {
      const outboxRes = resolveStationByCapability('outbox', state.rooms, undefined, state.agents);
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
    const label =
      opts.label ?? (kind === 'output' ? 'Verified Output' : defaultDossierLabelForRole(fromRole));
    const initialProgress = autoAnimate && !state.freeze ? 0 : 0.55;

    const relay = createDossierRelay({
      kind,
      label,
      fromAgentId: fromId,
      toAgentId: toId,
      fromUV,
      toUV,
      initialProgress,
    });

    return { relay, fromRole, fallbackRes };
  }

  function stepSpatialFrame(clampedDt: number, simClockMs: number): SpatialStepResult {
    const state = stateAccess.getState();
    const nextAgents = cloneAgents(state.agents);
    const liveObstacles = getObstacleRectsFromEphemeralProps(state.liveEphemeralProps);
    let anySpatialActive = false;

    for (const id of state.activeAgentIds) {
      const ag = nextAgents[id];
      if (!ag || !ag.path || ag.path.length === 0) continue;

      if (
        liveObstacles.length > 0 &&
        doesPathIntersectObstacles(ag.path, { u: ag.u, v: ag.v }, liveObstacles)
      ) {
        const finalWp = ag.path[ag.path.length - 1];
        const safeGoal = isPointWalkable(state.rooms, finalWp.u, finalWp.v, liveObstacles)
          ? finalWp
          : ag.targetStation
            ? findNearestWalkableUV(
                state.rooms,
                ag.targetStation.walkU,
                ag.targetStation.walkV,
                liveObstacles,
              )
            : findNearestWalkableUV(state.rooms, finalWp.u, finalWp.v, liveObstacles);
        const replanned = safeGoal
          ? computeAStarPath(state.rooms, ag.u, ag.v, safeGoal.u, safeGoal.v, liveObstacles)
          : [];
        if (
          replanned.length > 0 &&
          !doesPathIntersectObstacles(replanned, { u: ag.u, v: ag.v }, liveObstacles)
        ) {
          ag.path = replanned;
        } else {
          // Hold safely outside active live obstacle until reservation releases
          ag.pose = 'stand_mug';
          anySpatialActive = true;
          continue;
        }
      }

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
        anySpatialActive = true;
      }
    }

    let nextRipple = state.walkRipple;
    if (nextRipple && simClockMs - nextRipple.ts < 760) {
      anySpatialActive = true;
    } else if (nextRipple) {
      nextRipple = null;
    }

    let nextRelay = state.activeDossierRelay;
    let landedRelay: DossierRelayState | null = null;
    if (nextRelay && !state.freeze && clampedDt > 0) {
      const nextProgress = nextRelay.progress + clampedDt / 2.2;
      if (nextProgress >= 1) {
        landedRelay = nextRelay;
        nextRelay = null;
      } else {
        nextRelay = {
          ...nextRelay,
          progress: +nextProgress.toFixed(4),
        };
        anySpatialActive = true;
      }
    } else if (nextRelay && !state.freeze) {
      anySpatialActive = true;
    }

    return {
      nextAgents,
      nextRipple,
      nextRelay,
      landedRelay,
      anySpatialActive,
    };
  }

  const actions = {
    toggleHoloTableMode() {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const nextMode = state.propState.holoTableMode === 'pillar' ? 'floating' : 'pillar';
      stateAccess.commit({
        propState: { ...state.propState, holoTableMode: nextMode },
      });
      chrome.showToast(
        { kind: 'icon', icon: 'prop_holo_table' },
        `Conference table set to ${nextMode === 'floating' ? 'Magnetic Floating (z=35)' : 'Central Pillar (z=30)'}`,
      );
    },

    confirmRoomSelection(kindId: RoomKind) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      if (!state.pickerTarget) return;
      const { ru, rv, mode } = state.pickerTarget;
      const mod = MODULE_CATALOG[kindId];
      let nextRooms = state.rooms.map((r) => ({ ...r }));

      if (mode === 'replace') {
        nextRooms = nextRooms.map((r) => (r.ru === ru && r.rv === rv ? { ...r, kind: kindId } : r));
        chrome.showToast({ kind: 'icon', icon: mod.icon }, `Swapped slot (${ru}, ${rv}) to "${mod.name}"`);
      } else {
        if (!hasRoom(nextRooms, ru, rv)) {
          nextRooms.push({ ru, rv, kind: kindId });
        }
        chrome.showToast({ kind: 'icon', icon: mod.icon }, `Snapped "${mod.name}" — adjacent walls merged!`);
      }

      const fresh = stateAccess.getState();
      const nextAgents = assignAgentsToRooms(
        nextRooms,
        fresh.activeAgentIds,
        fresh.agents,
        true,
        arrivalSeq,
      );
      stateAccess.commit({
        presetId: 'custom',
        rooms: nextRooms,
        pickerTarget: null,
        agents: nextAgents,
      });
    },

    removeRoomAt(ru: number, rv: number) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      if (!hasRoom(state.rooms, ru, rv)) return;
      if (!isFloorplanConnectedAfterRemoval(state.rooms, ru, rv)) {
        if (state.rooms.length <= 1) {
          chrome.showToast(
            { kind: 'icon', icon: 'ui_lock' },
            'Keep at least 1 Room Module on the Floorplan.',
          );
          return;
        }
        const targetRoom = state.rooms.find((r) => r.ru === ru && r.rv === rv);
        const modName = targetRoom ? MODULE_CATALOG[targetRoom.kind].name : 'Bridge Room Module';
        chrome.showToast(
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
      stateAccess.commit({
        rooms: nextRooms,
        presetId: 'custom',
        pickerTarget: closePicker,
        agents: nextAgents,
      });
      chrome.showToast(
        { kind: 'icon', icon: 'ui_trash' },
        'Removed module — agents relocated & perimeter walls re-sealed',
      );
    },

    applyPresetLayout(key: 'lshape' | 'quad' | 'tshape' | 'mega') {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const nextRooms = PRESET_LAYOUTS[key].map((r) => ({ ...r }));
      const nextAgents = assignAgentsToRooms(nextRooms, state.activeAgentIds, {}, false, arrivalSeq);
      stateAccess.commit({
        pickerTarget: null,
        presetId: key,
        rooms: nextRooms,
        agents: nextAgents,
        ...chrome.getRoomResetCameraPatch(nextRooms.length),
      });
      chrome.showToast(
        { kind: 'icon', icon: 'ui_blueprint' },
        `Applied ${nextRooms.length}-module layout with ${state.activeAgentIds.length} active agents`,
      );
    },

    dispatchSelectedAgentTo(
      stationTag: string,
      preferredRoom: { ru: number; rv: number } | null = null,
      opts: { subKey?: string; clickU?: number; clickV?: number; silentToast?: boolean } = {},
    ) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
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
          stateAccess.commit({
            lastCapabilityFallback: resolvedCapability,
          });
          if (resolvedCapability.hint && !opts.silentToast) {
            chrome.showToast({ kind: 'icon', icon: 'ui_puzzle' }, resolvedCapability.hint);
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
        {
          ...opts,
          agentLoadouts: state.agentLoadouts,
          extraObstacles: getObstacleRectsFromEphemeralProps(state.liveEphemeralProps),
        },
      );
      if (res.moved) {
        stateAccess.commit({
          agents: nextAgents,
          inspectorMode: 'agent',
          lastCapabilityFallback: resolvedCapability?.degraded ? resolvedCapability : null,
        });
        ensureAnimationLoop();
        if (!opts.silentToast) {
          if (resolvedCapability?.degraded && resolvedCapability.hint) {
            chrome.showToast({ kind: 'icon', icon: 'ui_puzzle' }, resolvedCapability.hint);
          } else {
            const adjustNote = res.adjustedNames.length
              ? ` (${res.adjustedNames.join(' & ')} shifted to make room!)`
              : '';
            chrome.showToast(
              { kind: 'portrait', agentId: id },
              `${AGENT_ROSTER[id].name} · ${res.targetActivity}${adjustNote}`,
            );
          }
        }
      }
    },

    sendAgentToFloorPoint(agentId: AgentId, targetU: number, targetV: number) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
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
        getObstacleRectsFromEphemeralProps(state.liveEphemeralProps),
      );
      if (!res.moved || !res.goal) return;

      const rippleTs = clock.now();
      clock.setSimClockMs(rippleTs);
      stateAccess.commit({
        agents: nextAgents,
        walkRipple: { u: res.goal.u, v: res.goal.v, ts: rippleTs },
      });
      if (res.adjustedOtherName) {
        chrome.showToast(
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
      if (selectIsDisplayedViewLocked(stateAccess.getState())) return;
      const info = PROP_METADATA[propKey];
      if (!info) return;

      const state = stateAccess.getState();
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
              {
                clickU: opts.clickU,
                clickV: opts.clickV,
                agentLoadouts: state.agentLoadouts,
                extraObstacles: getObstacleRectsFromEphemeralProps(state.liveEphemeralProps),
              },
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

      stateAccess.commit({
        propState: res.nextProps,
        agents: nextAgents,
        ...chrome.getPropInspectPatch(propKey, res.badge, res.msg),
      });
      chrome.showToast({ kind: 'icon', icon: info.icon }, `${res.msg}${adjustMsg}`);
    },

    triggerInspectedProp() {
      actions.handlePropClick(stateAccess.getState().lastInspectedProp);
    },

    assignRoleToSelected(role: RoleId) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const id = state.selectedAgentId;
      const roleSpec = ROLES_SPEC[role];
      if (!id || !roleSpec) return;

      const prevLd = state.agentLoadouts[id];
      const { loadout: nextLd, migrated } = migrateLoadoutForRole(prevLd, role);
      const nextLoadouts = { ...state.agentLoadouts, [id]: nextLd };

      stateAccess.commit({
        agentLoadouts: nextLoadouts,
        openLoadoutSlot: null,
      });

      const protoName =
        roleSpec.protocols.find((p) => p.id === nextLd.protocol)?.name ?? 'Protocol';
      const slotSummaryMap: Record<LoadoutSlotId, string> = {
        primary: roleSpec.lockedPrimary.name,
        mcp: MCP_MODULES[nextLd.mcp].name,
        protocol: protoName,
      };
      const migratedNames = migrated.map((slot) => slotSummaryMap[slot]).join(', ');
      const migSuffix = migrated.length ? ` · Auto-migrated ${migratedNames}` : '';

      chrome.spawnAgentFloatingFx(id, { icon: roleSpec.icon, text: roleSpec.name.toUpperCase() });
      chrome.showToast(
        { kind: 'icon', icon: roleSpec.icon },
        `${AGENT_ROSTER[id].name} assigned to ${roleSpec.name}${migSuffix}`,
      );
    },

    equipMcpModule(moduleId: McpModuleId) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const id = state.selectedAgentId;
      const mod = MCP_MODULES[moduleId];
      if (!id || !mod) return;

      const prevLd = state.agentLoadouts[id];
      const roleSpec = ROLES_SPEC[prevLd.role];
      const validation = validateAgentLoadout(prevLd.role, moduleId, prevLd.protocol);
      if (!validation.ok) {
        const reason = validation.violations[0]?.reason ?? 'Restricted for active Role.';
        chrome.showToast(
          { kind: 'icon', icon: 'ui_lock' },
          `${mod.name} locked for ${roleSpec.name} — ${reason}`,
        );
        return;
      }

      const nextLd: AgentLoadout = { ...prevLd, mcp: moduleId };
      stateAccess.commit({
        agentLoadouts: { ...state.agentLoadouts, [id]: nextLd },
        openLoadoutSlot: null,
      });

      chrome.spawnAgentFloatingFx(id, { icon: mod.icon, text: mod.name });
      chrome.showToast(
        { kind: 'icon', icon: mod.icon },
        `Equipped ${mod.name} on ${AGENT_ROSTER[id].name}`,
      );
    },

    equipProtocol(protocolId: ProtocolId) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const id = state.selectedAgentId;
      const protoBase = PROTOCOLS[protocolId];
      if (!id || !protoBase) return;

      const prevLd = state.agentLoadouts[id];
      const roleSpec = ROLES_SPEC[prevLd.role];
      const validation = validateAgentLoadout(prevLd.role, prevLd.mcp, protocolId);
      if (!validation.ok) {
        const reason = validation.violations[0]?.reason ?? 'Restricted for active Role.';
        chrome.showToast(
          { kind: 'icon', icon: 'ui_lock' },
          `Protocol locked for ${roleSpec.name} — ${reason}`,
        );
        return;
      }

      const roleProto = roleSpec.protocols.find((p) => p.id === protocolId);
      const protoLabel = roleProto?.name ?? 'Protocol';
      const nextLd: AgentLoadout = { ...prevLd, protocol: protocolId };
      stateAccess.commit({
        agentLoadouts: { ...state.agentLoadouts, [id]: nextLd },
        openLoadoutSlot: null,
      });

      chrome.spawnAgentFloatingFx(id, { icon: protoBase.icon, text: protoLabel });
      chrome.showToast(
        { kind: 'icon', icon: protoBase.icon },
        `Activated ${protoLabel} on ${AGENT_ROSTER[id].name}`,
      );
    },

    toggleAgentInTeam(id: AgentId) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const idx = state.activeAgentIds.indexOf(id);
      if (idx >= 0) {
        if (state.activeAgentIds.length <= 1) {
          chrome.showToast(
            { kind: 'icon', icon: 'ui_alert' },
            'Keep at least 1 active agent in the workspace',
          );
          return;
        }
        const nextActive = state.activeAgentIds.filter((x) => x !== id);
        const nextAgents = cloneAgents(state.agents);
        delete nextAgents[id];
        const nextSel = state.selectedAgentId === id ? nextActive[0] : state.selectedAgentId;
        stateAccess.commit({
          activeAgentIds: nextActive,
          agents: nextAgents,
          selectedAgentId: nextSel,
        });
        chrome.showToast(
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
        stateAccess.commit({
          activeAgentIds: nextActive,
          agents: nextAgents,
          selectedAgentId: id,
          inspectorMode: 'agent',
        });
        chrome.showToast(
          { kind: 'portrait', agentId: id },
          `${AGENT_ROSTER[id].name} joined the workspace!`,
        );
      }
    },

    deployAllTenAgents() {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const nextActive = [...AGENT_ORDER];
      const nextAgents = assignAgentsToRooms(
        state.rooms,
        nextActive,
        state.agents,
        true,
        arrivalSeq,
      );
      stateAccess.commit({
        activeAgentIds: nextActive,
        agents: nextAgents,
      });
      chrome.showToast(
        { kind: 'icon', icon: 'ui_people' },
        'All 10 calibrated Ligne Claire agents deployed across the office!',
      );
    },

    resetTeamDefaultAgents() {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const team = TEAMS.find((t) => t.id === state.teamId) || TEAMS[0];
      const nextActive = [...team.squad];
      const nextAgents = assignAgentsToRooms(state.rooms, nextActive, {}, false, arrivalSeq);
      stateAccess.commit({
        activeAgentIds: nextActive,
        agents: nextAgents,
        selectedAgentId: nextActive.includes(state.selectedAgentId)
          ? state.selectedAgentId
          : nextActive[0],
      });
      chrome.showToast(
        { kind: 'icon', icon: 'ui_swap' },
        `Restored default ${team.name} squad (${team.squad.length} agents)`,
      );
    },
  };

  return {
    actions,
    cloneAgents,
    cloneLoadouts,
    assignAgentsForLayout,
    ensureAgentActiveMut,
    routeWorkflowAgentMut,
    resolveOutboxMeta,
    getGroupPrimarySlot,
    createDossierRelay,
    prepareManualRelay,
    stepSpatialFrame,
  };
}
