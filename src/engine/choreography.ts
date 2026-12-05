import { FACTORY_SPRINT_LOADOUTS } from './agentRuntime';
import { AGENT_ORDER, AGENT_ROSTER, createDefaultLoadout, MODULE_CATALOG, PRESET_LAYOUTS } from './catalog';
import { assignAgentsToRooms, collectStationGroups, coordinateGroupArrivalMut } from './coordination';
import type { RecordedFactoryThreadSeed, RecordedFactoryTurn } from './fixtures/nasFactoryThreads';
import { getRoomsCenterUV, hasRoom, ROOM_S, wPt } from './isometric';
import {
  computeAStarPath,
  facingFromDelta,
  findNearestWalkableUV,
} from './pathfinding';
import { computePortraitCamera } from './portraitFraming';
import { ROLES_SPEC } from './roles';
import { interpolateRelayPoint, resolveStationByCapability } from './spatialLoops';
import type {
  AgentCarriedAttachment,
  AgentId,
  AgentLoadout,
  AgentPose,
  AgentRuntimeState,
  ArchivedOutputEntry,
  AuditVerdict,
  CameraPose,
  ChoreographyAct,
  ChoreographyTargetStationRef,
  Facing,
  McpModuleId,
  OutputKind,
  PropInteractionState,
  ReplaySpeed,
  RoleId,
  RoomModuleInstance,
  RuntimeEvent,
  StageAuditProbeOverlay,
  StageFootstepTrail,
  StagePostureRingState,
  StageSpotlightState,
  StageWorldSnapshot,
  StationCapability,
  StationGroup,
  StationSlot,
  StudioThread,
  ThreadEntry,
  WorldUV,
} from './types';

export const HARNESS_FROZEN_REPLAY_PROGRESS = 0.45;
const DEFAULT_REPLAY_BASE_3X_MS = 3000;
const MIN_REPLAY_BASE_3X_MS = 2200;
const MAX_REPLAY_BASE_3X_MS = 5500;
const REPLAY_LOG_MIN_SEC = 3;
const REPLAY_LOG_MAX_SEC = 7920;

const VALID_AGENT_SET: ReadonlySet<string> = new Set(Object.keys(AGENT_ROSTER));

function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && VALID_AGENT_SET.has(value);
}

export function clampUnitProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function normalizeReplayDurationAt3x(sourceDurationMs?: number | null): number {
  if (
    typeof sourceDurationMs !== 'number' ||
    !Number.isFinite(sourceDurationMs) ||
    sourceDurationMs < 0
  ) {
    return DEFAULT_REPLAY_BASE_3X_MS;
  }
  if (sourceDurationMs === 0) {
    return MIN_REPLAY_BASE_3X_MS;
  }
  const seconds = sourceDurationMs / 1000;
  const ratio =
    Math.log(Math.max(seconds, REPLAY_LOG_MIN_SEC) / REPLAY_LOG_MIN_SEC) /
    Math.log(REPLAY_LOG_MAX_SEC / REPLAY_LOG_MIN_SEC);
  const clamped = Math.max(0, Math.min(1, ratio));
  return Math.round(
    MIN_REPLAY_BASE_3X_MS + clamped * (MAX_REPLAY_BASE_3X_MS - MIN_REPLAY_BASE_3X_MS),
  );
}

export function computeReplayWallDurationMs(
  base3xMs: number,
  speed: ReplaySpeed,
): number {
  const safeBase =
    Number.isFinite(base3xMs) && base3xMs > 0 ? base3xMs : DEFAULT_REPLAY_BASE_3X_MS;
  return Math.round((safeBase * 3) / speed);
}

function cloneAgentsMap(
  agents: Readonly<Record<AgentId, AgentRuntimeState>>,
): Record<AgentId, AgentRuntimeState> {
  const copy = {} as Record<AgentId, AgentRuntimeState>;
  for (const key of Object.keys(agents) as AgentId[]) {
    const ag = agents[key];
    if (!ag) continue;
    copy[key] = {
      ...ag,
      path: ag.path.map((pt) => ({ ...pt })),
      targetStation: ag.targetStation ? { ...ag.targetStation } : null,
    };
  }
  return copy;
}

function cloneLoadoutsMap(
  loadouts: Readonly<Record<AgentId, AgentLoadout>>,
): Record<AgentId, AgentLoadout> {
  const copy = {} as Record<AgentId, AgentLoadout>;
  for (const key of Object.keys(loadouts) as AgentId[]) {
    copy[key] = { ...loadouts[key] };
  }
  return copy;
}

function cloneStageWorldSnapshot(
  snapshot: StageWorldSnapshot,
): StageWorldSnapshot {
  const carriedCopy: Partial<Record<AgentId, AgentCarriedAttachment>> = {};
  for (const key of Object.keys(snapshot.carriedByAgent) as AgentId[]) {
    const item = snapshot.carriedByAgent[key];
    if (item) carriedCopy[key] = { ...item };
  }

  return {
    rooms: snapshot.rooms.map((r) => ({ ...r })),
    activeAgentIds: [...snapshot.activeAgentIds],
    agentLoadouts: cloneLoadoutsMap(snapshot.agentLoadouts),
    agents: cloneAgentsMap(snapshot.agents),
    propState: { ...snapshot.propState },
    archivedOutputCount: snapshot.archivedOutputCount,
    activeDossierRelay: snapshot.activeDossierRelay
      ? {
          ...snapshot.activeDossierRelay,
          waypoints: snapshot.activeDossierRelay.waypoints.map((pt) => ({ ...pt })),
        }
      : null,
    carriedByAgent: carriedCopy,
    postureRings: snapshot.postureRings.map((ring) => ({ ...ring })),
    auditProbes: snapshot.auditProbes.map((probe) => ({
      ...probe,
      fromUV: { ...probe.fromUV },
      toUV: { ...probe.toUV },
    })),
    footstepTrails: snapshot.footstepTrails.map((trail) => ({
      agentId: trail.agentId,
      points: trail.points.map((pt) => ({ ...pt })),
    })),
    spotlight: snapshot.spotlight
      ? {
          active: snapshot.spotlight.active,
          participantAgentIds: [...snapshot.spotlight.participantAgentIds],
          targetRoomKeys: [...snapshot.spotlight.targetRoomKeys],
          targetStationKeys: [...snapshot.spotlight.targetStationKeys],
        }
      : null,
    camera: { ...snapshot.camera },
  };
}

export function buildStageWorldSnapshot(input: {
  rooms: readonly RoomModuleInstance[];
  activeAgentIds: readonly AgentId[];
  agentLoadouts: Readonly<Record<AgentId, AgentLoadout>>;
  agents: Readonly<Record<AgentId, AgentRuntimeState>>;
  propState: PropInteractionState;
  archivedOutputCount: number;
  activeDossierRelay: StageWorldSnapshot['activeDossierRelay'];
  carriedByAgent?: Readonly<Partial<Record<AgentId, AgentCarriedAttachment>>>;
  postureRings?: readonly StagePostureRingState[];
  auditProbes?: readonly StageAuditProbeOverlay[];
  footstepTrails?: readonly StageFootstepTrail[];
  spotlight?: StageSpotlightState | null;
  camera: CameraPose;
}): StageWorldSnapshot {
  return cloneStageWorldSnapshot({
    rooms: [...input.rooms],
    activeAgentIds: [...input.activeAgentIds],
    agentLoadouts: input.agentLoadouts as Record<AgentId, AgentLoadout>,
    agents: input.agents as Record<AgentId, AgentRuntimeState>,
    propState: input.propState,
    archivedOutputCount: input.archivedOutputCount,
    activeDossierRelay: input.activeDossierRelay,
    carriedByAgent: input.carriedByAgent ? { ...input.carriedByAgent } : {},
    postureRings: input.postureRings ? [...input.postureRings] : [],
    auditProbes: input.auditProbes ? [...input.auditProbes] : [],
    footstepTrails: input.footstepTrails ? [...input.footstepTrails] : [],
    spotlight: input.spotlight ?? null,
    camera: input.camera,
  });
}

function getRoomKeyFromUV(uv: WorldUV): string {
  const ru = Math.floor(uv.u / ROOM_S);
  const rv = Math.floor(uv.v / ROOM_S);
  return `${ru}_${rv}`;
}

function resolveCapabilityFromEvent(
  rawStation: string | undefined,
  mcp: McpModuleId | undefined,
  role: RoleId | undefined,
  eventType: RuntimeEvent['event'],
): StationCapability {
  if (rawStation === 'command' || rawStation === 'cmd') return 'command';
  if (rawStation === 'workstation' || rawStation === 'desk') return 'workstation';
  if (rawStation === 'pitch_board' || rawStation === 'board') return 'pitch_board';
  if (rawStation === 'roundtable' || rawStation === 'holo') return 'roundtable';
  if (rawStation === 'deep_focus' || rawStation === 'focus') return 'deep_focus';
  if (rawStation === 'fuzz_rig' || rawStation === 'arcade') return 'fuzz_rig';
  if (rawStation === 'outbox') return 'outbox';
  if (rawStation === 'compaction_lounge' || rawStation === 'coffee' || rawStation === 'sofa') {
    return 'compaction_lounge';
  }
  if (rawStation === 'qa_review') return 'qa_review';

  if (eventType === 'output.archived') return 'outbox';
  if (eventType === 'qa.completed') return 'qa_review';
  if (mcp === 'mcp_search') return 'pitch_board';
  if (mcp === 'mcp_redteam') return 'fuzz_rig';
  if (mcp === 'mcp_memory') return 'roundtable';
  if (mcp === 'mcp_brand' || mcp === 'mcp_stylus_bridge' || mcp === 'mcp_sandbox') {
    return 'workstation';
  }

  switch (role) {
    case 'orchestrator':
      return 'command';
    case 'strategist':
      return 'pitch_board';
    case 'creator':
    case 'builder':
      return 'workstation';
    case 'auditor':
      return 'qa_review';
    default:
      return 'command';
  }
}

function stationRefFromGroup(
  group: StationGroup | null,
  capability: StationCapability | null,
  fallbackUV: WorldUV,
  rooms: readonly RoomModuleInstance[],
): ChoreographyTargetStationRef {
  if (!group) {
    const rKey = getRoomKeyFromUV(fallbackUV);
    return {
      groupKey: null,
      slotKey: null,
      roomKey: rKey,
      subKey: null,
      capability,
      label: 'Studio Floorplan',
      uv: { ...fallbackUV },
    };
  }
  const slot =
    group.archetype === 'seat_with_partners'
      ? group.primarySeat
      : group.archetype === 'sofa2'
        ? group.cushions[0]
        : group.soloSlot;
  const roomObj = rooms.find((r) => r.ru === group.ru && r.rv === group.rv);
  const modName = roomObj ? MODULE_CATALOG[roomObj.kind].name : 'Studio';
  const label =
    capability === 'outbox' && group.subKey === 'outbox'
      ? 'Output Outbox'
      : capability === 'command' && group.subKey === 'cmd'
        ? 'Command Desk'
        : capability === 'pitch_board' && group.subKey === 'board'
          ? 'Pitch Whiteboard'
          : capability === 'roundtable' && group.subKey === 'holo'
            ? 'Holo Roundtable'
            : capability === 'fuzz_rig' && group.subKey === 'arcade'
              ? 'Fuzz Rig'
              : `${modName}`;
  return {
    groupKey: group.groupKey,
    slotKey: slot.key,
    roomKey: `${group.ru}_${group.rv}`,
    subKey: group.subKey,
    capability,
    label,
    uv: { u: slot.u, v: slot.v },
  };
}

function resolveStationTargetSlot(
  rooms: RoomModuleInstance[],
  activeIds: AgentId[],
  agents: Readonly<Record<AgentId, AgentRuntimeState>>,
  agentId: AgentId,
  group: StationGroup | null,
  loadouts: Record<AgentId, AgentLoadout>,
): StationSlot | null {
  if (!group) return null;
  const tempAgents = cloneAgentsMap(agents);
  if (!tempAgents[agentId]) {
    const startUV = getAgentCurrentUV(undefined, rooms);
    tempAgents[agentId] = {
      id: agentId,
      u: startUV.u,
      v: startUV.v,
      z: 0,
      walkOriginU: startUV.u,
      walkOriginV: startUV.v,
      pose: 'stand_mug',
      facing: 'SE',
      status: 'READY',
      activity: 'Standing by',
      bubble: null,
      stationKey: null,
      groupKey: null,
      chairSlot: null,
      arrivedAt: 1,
      path: [],
      walkPhase: 0,
      targetStation: null,
    };
  }
  const tempActive = activeIds.includes(agentId) ? [...activeIds] : [...activeIds, agentId];
  const seq = { current: 100 };
  coordinateGroupArrivalMut(rooms, tempActive, tempAgents, agentId, group, seq, {
    agentLoadouts: loadouts,
  });
  const ag = tempAgents[agentId];
  if (!ag) return null;
  const target = ag.targetStation;
  if (target) {
    return {
      groupKey: ag.groupKey ?? group.groupKey,
      tag: group.tag,
      ru: group.ru,
      rv: group.rv,
      subKey: group.subKey,
      key: ag.stationKey ?? `${group.groupKey}_slot`,
      u: target.u,
      v: target.v,
      z: target.z,
      walkU: target.walkU,
      walkV: target.walkV,
      pose: target.pose,
      facing: target.facing,
      chairSlot: target.chairSlot,
      status: target.status,
      activity: target.activity,
      bubble: target.bubble,
    };
  }
  return (
    findGroupSlotByKey([group], ag.stationKey) ??
    (group.archetype === 'seat_with_partners'
      ? group.primarySeat
      : group.archetype === 'sofa2'
        ? group.cushions[0]
        : group.soloSlot)
  );
}

function getAgentCurrentUV(ag: AgentRuntimeState | undefined, rooms: readonly RoomModuleInstance[]): WorldUV {
  if (ag) {
    return {
      u: ag.walkOriginU ?? ag.u,
      v: ag.walkOriginV ?? ag.v,
    };
  }
  const r = rooms[0] ?? { ru: 0, rv: 0, kind: 'cmd' as const };
  return { u: r.ru * ROOM_S + 2.75, v: r.rv * ROOM_S + 2.75 };
}

function findGroupSlotByKey(
  groups: readonly StationGroup[],
  stationKey: string | null | undefined,
): StationSlot | null {
  if (!stationKey) return null;
  for (const g of groups) {
    const slots =
      g.archetype === 'seat_with_partners'
        ? [g.primarySeat, ...g.partnerSlots]
        : g.archetype === 'sofa2'
          ? [...g.cushions, g.sideSlot]
          : [g.soloSlot, ...g.multiSlots];
    const hit = slots.find((s) => s.key === stationKey);
    if (hit) return hit;
  }
  return null;
}

function resolvePartnerSlotNearAgent(
  rooms: RoomModuleInstance[],
  groups: readonly StationGroup[],
  agents: Readonly<Record<AgentId, AgentRuntimeState>>,
  targetAgentId: AgentId,
  senderId: AgentId,
): {
  uv: WorldUV;
  walkUV: WorldUV;
  stationRef: ChoreographyTargetStationRef;
} {
  const targetAg = agents[targetAgentId];
  if (targetAg?.groupKey) {
    const grp = groups.find((g) => g.groupKey === targetAg.groupKey);
    if (grp && grp.archetype === 'seat_with_partners') {
      const partner = grp.partnerSlots[0];
      if (partner) {
        return {
          uv: { u: partner.u, v: partner.v },
          walkUV: { u: partner.walkU, v: partner.walkV },
          stationRef: {
            ...stationRefFromGroup(grp, 'workstation', { u: partner.u, v: partner.v }, rooms),
            slotKey: partner.key,
          },
        };
      }
    }
    if (grp && grp.archetype === 'formation') {
      const partner =
        grp.multiSlots.find((s) => s.key !== targetAg.stationKey) ?? grp.multiSlots[0];
      if (partner) {
        return {
          uv: { u: partner.u, v: partner.v },
          walkUV: { u: partner.walkU, v: partner.walkV },
          stationRef: {
            ...stationRefFromGroup(grp, null, { u: partner.u, v: partner.v }, rooms),
            slotKey: partner.key,
          },
        };
      }
    }
    if (grp && grp.archetype === 'sofa2') {
      return {
        uv: { u: grp.sideSlot.u, v: grp.sideSlot.v },
        walkUV: { u: grp.sideSlot.walkU, v: grp.sideSlot.walkV },
        stationRef: {
          ...stationRefFromGroup(grp, 'compaction_lounge', { u: grp.sideSlot.u, v: grp.sideSlot.v }, rooms),
          slotKey: grp.sideSlot.key,
        },
      };
    }
  }

  const targetBase = getAgentCurrentUV(targetAg, rooms);
  const senderBase = getAgentCurrentUV(agents[senderId], rooms);
  const candidate =
    findNearestWalkableUV(rooms, targetBase.u + 0.8, targetBase.v + 0.5) ??
    findNearestWalkableUV(rooms, targetBase.u, targetBase.v) ??
    senderBase;
  return {
    uv: candidate,
    walkUV: candidate,
    stationRef: {
      groupKey: targetAg?.groupKey ?? null,
      slotKey: targetAg?.stationKey ?? null,
      roomKey: getRoomKeyFromUV(candidate),
      subKey: null,
      capability: null,
      label: `${AGENT_ROSTER[targetAgentId]?.name ?? 'Partner'} Station`,
      uv: candidate,
    },
  };
}

function buildWalkWaypoints(
  rooms: RoomModuleInstance[],
  fromUV: WorldUV,
  toUV: WorldUV,
): { waypoints: WorldUV[]; degradedInPlace: boolean } {
  const dist = Math.hypot(toUV.u - fromUV.u, toUV.v - fromUV.v);
  if (dist < 0.08) {
    return { waypoints: [], degradedInPlace: false };
  }
  const astar = computeAStarPath(rooms, fromUV.u, fromUV.v, toUV.u, toUV.v);
  if (astar.length === 0) {
    return { waypoints: [], degradedInPlace: true };
  }
  const start: WorldUV = { u: +fromUV.u.toFixed(3), v: +fromUV.v.toFixed(3) };
  const first = astar[0];
  if (Math.hypot(first.u - start.u, first.v - start.v) < 0.04) {
    return { waypoints: astar, degradedInPlace: false };
  }
  return { waypoints: [start, ...astar], degradedInPlace: false };
}

function resolveDeskScreenUV(
  group: Extract<StationGroup, { archetype: 'seat_with_partners' }>,
): WorldUV {
  const u0 = group.ru * ROOM_S;
  const v0 = group.rv * ROOM_S;
  switch (group.subKey) {
    case 'cmd':
      return { u: u0 + 1.02, v: v0 + 1.02 };
    case 'col1':
      return { u: u0 + 0.805, v: v0 + 1.87 };
    case 'col2':
      return { u: u0 + 3.365, v: v0 + 1.87 };
    case 'exec':
      return { u: u0 + 0.865, v: v0 + 1.94 };
    default:
      return { u: group.primarySeat.u - 0.85, v: group.primarySeat.v - 0.35 };
  }
}

export function compileChoreography(
  event: RuntimeEvent,
  snapshotBefore: StageWorldSnapshot,
): readonly ChoreographyAct[] {
  const rooms = snapshotBefore.rooms.map((r) => ({ ...r }));
  const groups = collectStationGroups(rooms);
  const agents = cloneAgentsMap(snapshotBefore.agents);
  const activeIds = [...snapshotBefore.activeAgentIds];
  const loadouts = cloneLoadoutsMap(snapshotBefore.agentLoadouts);

  const fromId = isAgentId(event.from) ? event.from : undefined;
  const toId = isAgentId(event.to) ? event.to : undefined;
  const explicitAgentId = isAgentId(event.agentId) ? event.agentId : undefined;
  const fallbackActor: AgentId =
    explicitActor(event, activeIds) ?? activeIds[0] ?? 'ara';

  switch (event.event) {
    case 'run.started': {
      const actorId = fromId ?? explicitAgentId ?? fallbackActor;
      const actorAg = agents[actorId];
      const cmdRes = resolveStationByCapability('command', rooms, groups, agents);
      const startUV = getAgentCurrentUV(actorAg, rooms);
      const stationRef = stationRefFromGroup(cmdRes.group, 'command', startUV, rooms);
      const cmdSlot =
        cmdRes.group && cmdRes.group.archetype === 'seat_with_partners'
          ? cmdRes.group.primarySeat
          : null;
      const targetUV = cmdSlot ? { u: cmdSlot.u, v: cmdSlot.v } : startUV;
      const walkUV = cmdSlot ? { u: cmdSlot.walkU, v: cmdSlot.walkV } : startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, walkUV);
      const participants: AgentId[] =
        event.target && event.target !== 'squad' && isAgentId(event.target) && event.target !== actorId
          ? [actorId, event.target]
          : [actorId];

      return [
        {
          id: `act_run_started_${actorId}`,
          kind: 'command_briefing',
          eventType: 'run.started',
          actorId,
          targetAgentId:
            event.target && event.target !== 'squad' && isAgentId(event.target)
              ? event.target
              : undefined,
          participants,
          station: stationRef,
          waypoints: degradedInPlace ? [] : waypoints,
          offsetMs: 0,
          durationMs: 3000,
          startPose: actorAg?.pose ?? 'sit_desk',
          endPose: 'point_back',
          endFacing: cmdSlot?.facing ?? actorAg?.facing ?? 'NW',
          endUV: degradedInPlace ? startUV : targetUV,
          endWalkOriginUV: degradedInPlace ? startUV : walkUV,
          endStationKey: cmdSlot?.key ?? actorAg?.stationKey ?? null,
          endGroupKey: cmdRes.group?.groupKey ?? actorAg?.groupKey ?? null,
          endChairSlot: cmdSlot?.chairSlot ?? null,
          endStatus: 'DISPATCHING',
          endActivity: event.title ?? 'Decomposing workflow across Squad',
          endBubble: 'bulb',
          propPatch: {
            cmdScreenSlide: (snapshotBefore.propState.cmdScreenSlide + 1) % 3,
          },
          degradedInPlace,
        },
      ];
    }

    case 'task.assigned': {
      const dispatcherId = fromId && agents[fromId] ? fromId : undefined;
      const assigneeId = toId ?? explicitAgentId ?? dispatcherId ?? fallbackActor;
      const assigneeAg = agents[assigneeId];
      const role = event.role ?? loadouts[assigneeId]?.role;
      const capability = resolveCapabilityFromEvent(
        event.station,
        event.mcp,
        role,
        'task.assigned',
      );
      const targetGroupRes = resolveStationByCapability(capability, rooms, groups, agents);
      let chosenGroup = targetGroupRes.group;

      if (capability === 'workstation') {
        const collabDesks = groups.filter(
          (g): g is Extract<StationGroup, { archetype: 'seat_with_partners' }> =>
            g.archetype === 'seat_with_partners' &&
            (g.subKey === 'col1' || g.subKey === 'col2'),
        );
        if (collabDesks.length > 0) {
          const already = collabDesks.find(
            (g) => assigneeAg?.stationKey === g.primarySeat.key,
          );
          const free = collabDesks.find(
            (g) =>
              !activeIds.some(
                (oid) => oid !== assigneeId && agents[oid]?.stationKey === g.primarySeat.key,
              ),
          );
          chosenGroup = already ?? free ?? collabDesks[0];
        }
      }

      const startUV = getAgentCurrentUV(assigneeAg, rooms);
      const targetSlot = resolveStationTargetSlot(
        rooms,
        activeIds,
        agents,
        assigneeId,
        chosenGroup,
        loadouts,
      );
      const stationRef = stationRefFromGroup(chosenGroup, capability, startUV, rooms);
      if (targetSlot) {
        stationRef.slotKey = targetSlot.key;
        stationRef.uv = { u: targetSlot.u, v: targetSlot.v };
      }
      const walkTarget = targetSlot ? { u: targetSlot.walkU, v: targetSlot.walkV } : startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, walkTarget);
      const endUV =
        !degradedInPlace && targetSlot ? { u: targetSlot.u, v: targetSlot.v } : startUV;
      const endWalkUV = !degradedInPlace && targetSlot ? walkTarget : startUV;
      const participants: AgentId[] =
        dispatcherId && dispatcherId !== assigneeId
          ? [dispatcherId, assigneeId]
          : [assigneeId];

      const acts: ChoreographyAct[] = [];
      let cursorMs = 0;

      if (dispatcherId && dispatcherId !== assigneeId && agents[dispatcherId]) {
        const dispAg = agents[dispatcherId];
        const dispUV = getAgentCurrentUV(dispAg, rooms);
        acts.push({
          id: `act_task_brief_${dispatcherId}_${assigneeId}`,
          kind: 'command_briefing',
          eventType: 'task.assigned',
          actorId: dispatcherId,
          targetAgentId: assigneeId,
          participants,
          station: stationRefFromGroup(
            groups.find((g) => g.groupKey === dispAg.groupKey) ?? null,
            'command',
            dispUV,
            rooms,
          ),
          waypoints: [],
          offsetMs: 0,
          durationMs: 650,
          startPose: dispAg.pose,
          endPose: 'point_back',
          endFacing: facingFromDelta(endUV.u - dispUV.u, endUV.v - dispUV.v),
          endUV: dispUV,
          endWalkOriginUV: dispUV,
          endStationKey: dispAg.stationKey,
          endGroupKey: dispAg.groupKey,
          endChairSlot: dispAg.chairSlot,
          endStatus: 'DISPATCHING',
          endActivity: `Assigning task to ${AGENT_ROSTER[assigneeId]?.name ?? assigneeId}`,
          endBubble: null,
        });
        cursorMs = 650;
      }

      if (waypoints.length > 0 && !degradedInPlace) {
        const walkDur = cursorMs > 0 ? 1700 : 2100;
        acts.push({
          id: `act_task_walk_${assigneeId}`,
          kind: 'approach_walk',
          eventType: 'task.assigned',
          actorId: assigneeId,
          participants,
          station: stationRef,
          waypoints,
          offsetMs: cursorMs,
          durationMs: walkDur,
          startPose: 'walk',
          endPose: targetSlot?.pose ?? 'sit_desk',
          endFacing: targetSlot?.facing ?? facingFromDelta(endUV.u - startUV.u, endUV.v - startUV.v),
          endUV,
          endWalkOriginUV: endWalkUV,
          endStationKey: targetSlot?.key ?? assigneeAg?.stationKey ?? null,
          endGroupKey: targetSlot?.groupKey ?? chosenGroup?.groupKey ?? null,
          endChairSlot: targetSlot?.chairSlot ?? null,
          endStatus: 'WALKING',
          endActivity: `Moving to ${stationRef.label}`,
          endBubble: null,
        });
        cursorMs += walkDur;
      }

      acts.push({
        id: `act_task_dock_${assigneeId}`,
        kind: 'station_interact',
        eventType: 'task.assigned',
        actorId: assigneeId,
        participants,
        station: stationRef,
        waypoints: [],
        offsetMs: cursorMs,
        durationMs: Math.max(600, 3000 - cursorMs),
        startPose: targetSlot?.pose ?? assigneeAg?.pose ?? 'sit_desk',
        endPose: targetSlot?.pose ?? assigneeAg?.pose ?? 'sit_desk',
        endFacing: targetSlot?.facing ?? assigneeAg?.facing ?? 'NE',
        endUV,
        endWalkOriginUV: endWalkUV,
        endStationKey: targetSlot?.key ?? assigneeAg?.stationKey ?? null,
        endGroupKey: targetSlot?.groupKey ?? chosenGroup?.groupKey ?? null,
        endChairSlot: targetSlot?.chairSlot ?? null,
        endStatus: 'EXECUTING',
        endActivity: event.title ?? targetSlot?.activity ?? 'Executing assigned workflow task',
        endBubble: targetSlot?.bubble ?? null,
        degradedInPlace,
      });

      return acts;
    }

    case 'dossier.relayed': {
      const senderId = fromId ?? explicitAgentId ?? fallbackActor;
      const recipientId = toId ?? explicitAgentId ?? senderId;
      const senderAg = agents[senderId];
      const recipientAg = agents[recipientId];
      const senderStartUV = getAgentCurrentUV(senderAg, rooms);

      if (senderId === recipientId || !senderAg || !recipientAg) {
        return [
          {
            id: `act_relay_inplace_${senderId}`,
            kind: 'dossier_handoff',
            eventType: 'dossier.relayed',
            actorId: senderId,
            targetAgentId: recipientId,
            participants: senderId === recipientId ? [senderId] : [senderId, recipientId],
            station: stationRefFromGroup(
              groups.find((g) => g.groupKey === senderAg?.groupKey) ?? null,
              null,
              senderStartUV,
              rooms,
            ),
            waypoints: [],
            returnWaypoints: [],
            offsetMs: 0,
            durationMs: 3000,
            startPose: 'stand_tablet',
            endPose: senderAg?.pose ?? 'stand_tablet',
            endFacing: senderAg?.facing ?? 'SE',
            endUV: senderStartUV,
            endWalkOriginUV: senderStartUV,
            endStationKey: senderAg?.stationKey ?? null,
            endGroupKey: senderAg?.groupKey ?? null,
            endChairSlot: senderAg?.chairSlot ?? null,
            endStatus: senderAg?.status ?? 'READY',
            endActivity: event.title ?? 'Dossier handoff',
            endBubble: senderAg?.bubble ?? null,
            carriedProp: { kind: 'dossier_relay' },
            degradedInPlace: true,
          },
        ];
      }

      const partnerTarget = resolvePartnerSlotNearAgent(
        rooms,
        groups,
        agents,
        recipientId,
        senderId,
      );
      const { waypoints: outWaypoints, degradedInPlace } = buildWalkWaypoints(
        rooms,
        senderStartUV,
        partnerTarget.walkUV,
      );

      // Compute safe return slot: prefer sender's original Slot if still free & valid in rooms
      const origSlot = findGroupSlotByKey(groups, senderAg.stationKey);
      const origStillAvailable =
        origSlot !== null &&
        hasRoom(rooms, origSlot.ru, origSlot.rv) &&
        !activeIds.some(
          (oid) => oid !== senderId && agents[oid]?.stationKey === origSlot.key,
        );

      let returnUV = senderStartUV;
      let returnWalkUV = senderStartUV;
      let returnPose: AgentPose = senderAg.pose;
      let returnFacing: Facing = senderAg.facing;
      let returnStationKey = senderAg.stationKey;
      let returnGroupKey = senderAg.groupKey;
      let returnChairSlot = senderAg.chairSlot;
      let returnStatus = senderAg.status;
      let returnActivity = senderAg.activity;
      let returnBubble = senderAg.bubble;

      if (origStillAvailable && origSlot) {
        returnUV = { u: origSlot.u, v: origSlot.v };
        returnWalkUV = { u: origSlot.walkU, v: origSlot.walkV };
        returnPose = origSlot.pose;
        returnFacing = origSlot.facing;
        returnStationKey = origSlot.key;
        returnGroupKey = origSlot.groupKey;
        returnChairSlot = origSlot.chairSlot;
      } else {
        const tempAgents = cloneAgentsMap(agents);
        if (tempAgents[senderId]) {
          tempAgents[senderId].stationKey = null;
          tempAgents[senderId].groupKey = null;
          tempAgents[senderId].chairSlot = null;
        }
        const safeGrp =
          groups.find(
            (g) =>
              g.archetype === 'seat_with_partners' &&
              !activeIds.some(
                (oid) => oid !== senderId && tempAgents[oid]?.stationKey === g.primarySeat.key,
              ),
          ) ?? groups[0] ?? null;
        const safeSlot = safeGrp
          ? resolveStationTargetSlot(rooms, activeIds, tempAgents, senderId, safeGrp, loadouts)
          : null;
        if (safeSlot) {
          returnUV = { u: safeSlot.u, v: safeSlot.v };
          returnWalkUV = { u: safeSlot.walkU, v: safeSlot.walkV };
          returnPose = safeSlot.pose;
          returnFacing = safeSlot.facing;
          returnStationKey = safeSlot.key;
          returnGroupKey = safeSlot.groupKey;
          returnChairSlot = safeSlot.chairSlot;
          returnStatus = safeSlot.status;
          returnActivity = safeSlot.activity;
          returnBubble = safeSlot.bubble;
        } else {
          const near = findNearestWalkableUV(rooms, senderStartUV.u, senderStartUV.v) ?? senderStartUV;
          returnUV = near;
          returnWalkUV = near;
          returnPose = 'stand_mug';
          returnStationKey = null;
          returnGroupKey = null;
          returnChairSlot = null;
        }
      }

      const handoffPoint = degradedInPlace ? senderStartUV : partnerTarget.walkUV;
      const { waypoints: returnWaypoints } = degradedInPlace
        ? { waypoints: [] }
        : buildWalkWaypoints(rooms, handoffPoint, returnWalkUV);
      const recipientUV = getAgentCurrentUV(recipientAg, rooms);

      return [
        {
          id: `act_relay_${senderId}_${recipientId}`,
          kind: 'dossier_handoff',
          eventType: 'dossier.relayed',
          actorId: senderId,
          targetAgentId: recipientId,
          participants: [senderId, recipientId],
          station: partnerTarget.stationRef,
          waypoints: degradedInPlace ? [] : outWaypoints,
          returnWaypoints,
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'stand_tablet',
          endPose: returnPose,
          endFacing: returnFacing,
          endUV: degradedInPlace ? senderStartUV : returnUV,
          endWalkOriginUV: degradedInPlace ? senderStartUV : returnWalkUV,
          endStationKey: returnStationKey,
          endGroupKey: returnGroupKey,
          endChairSlot: returnChairSlot,
          endStatus: returnStatus,
          endActivity: returnActivity,
          endBubble: returnBubble,
          carriedProp: { kind: 'dossier_relay' },
          targetFacingOverride: facingFromDelta(
            handoffPoint.u - recipientUV.u,
            handoffPoint.v - recipientUV.v,
          ),
          targetStatusOverride: 'RECEIVED DOSSIER',
          targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${AGENT_ROSTER[senderId]?.name ?? senderId}`,
          targetBubbleOverride: 'bulb',
          degradedInPlace,
        },
      ];
    }

    case 'tool.invoked': {
      const actorId = explicitAgentId ?? fromId ?? fallbackActor;
      const actorAg = agents[actorId];
      const role = event.role ?? loadouts[actorId]?.role;
      const capability = resolveCapabilityFromEvent(
        event.station,
        event.mcp,
        role,
        'tool.invoked',
      );
      const capRes = resolveStationByCapability(capability, rooms, groups, agents);
      const startUV = getAgentCurrentUV(actorAg, rooms);
      const targetSlot = resolveStationTargetSlot(
        rooms,
        activeIds,
        agents,
        actorId,
        capRes.group,
        loadouts,
      );
      const stationRef = stationRefFromGroup(capRes.group, capability, startUV, rooms);
      if (targetSlot) {
        stationRef.slotKey = targetSlot.key;
        stationRef.uv = { u: targetSlot.u, v: targetSlot.v };
      }

      const walkTarget = targetSlot ? { u: targetSlot.walkU, v: targetSlot.walkV } : startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, walkTarget);
      const endUV = !degradedInPlace && targetSlot ? { u: targetSlot.u, v: targetSlot.v } : startUV;
      const endWalkUV = !degradedInPlace && targetSlot ? walkTarget : startUV;

      let endPose: AgentPose = targetSlot?.pose ?? actorAg?.pose ?? 'sit_desk';
      let propPatch: Partial<PropInteractionState> | undefined;

      switch (capability) {
        case 'pitch_board':
          endPose = 'point_back';
          propPatch = {
            whiteboardSlide: (snapshotBefore.propState.whiteboardSlide + 1) % 3,
          };
          break;
        case 'fuzz_rig':
          endPose = 'stand_gamepad';
          propPatch = { arcadeScreen: 2 };
          break;
        case 'roundtable':
          endPose = 'stand_tablet';
          propPatch = {
            holoProjectorMode: (snapshotBefore.propState.holoProjectorMode + 1) % 3,
          };
          break;
        case 'deep_focus':
          endPose = 'sit_desk';
          propPatch = { execApprovedSeal: true };
          break;
        case 'compaction_lounge':
          endPose = 'sit_sofa';
          propPatch = { coffeeSteaming: true };
          break;
        case 'command':
          endPose = 'sit_desk';
          propPatch = {
            cmdScreenSlide: (snapshotBefore.propState.cmdScreenSlide + 1) % 3,
          };
          break;
        default:
          endPose = targetSlot?.pose ?? 'sit_desk';
          break;
      }

      const acts: ChoreographyAct[] = [];
      let cursorMs = 0;
      if (waypoints.length > 0 && !degradedInPlace) {
        acts.push({
          id: `act_tool_walk_${actorId}`,
          kind: 'approach_walk',
          eventType: 'tool.invoked',
          actorId,
          participants: [actorId],
          station: stationRef,
          waypoints,
          offsetMs: 0,
          durationMs: 1400,
          startPose: 'walk',
          endPose,
          endFacing: targetSlot?.facing ?? actorAg?.facing ?? 'NE',
          endUV,
          endWalkOriginUV: endWalkUV,
          endStationKey: targetSlot?.key ?? actorAg?.stationKey ?? null,
          endGroupKey: targetSlot?.groupKey ?? capRes.group?.groupKey ?? null,
          endChairSlot: targetSlot?.chairSlot ?? null,
          endStatus: 'WALKING',
          endActivity: `Moving to ${stationRef.label}`,
          endBubble: null,
        });
        cursorMs = 1400;
      }

      acts.push({
        id: `act_tool_use_${actorId}`,
        kind: 'station_interact',
        eventType: 'tool.invoked',
        actorId,
        participants: [actorId],
        station: stationRef,
        waypoints: [],
        offsetMs: cursorMs,
        durationMs: 3000 - cursorMs,
        startPose: endPose,
        endPose,
        endFacing: targetSlot?.facing ?? actorAg?.facing ?? 'NE',
        endUV,
        endWalkOriginUV: endWalkUV,
        endStationKey: targetSlot?.key ?? actorAg?.stationKey ?? null,
        endGroupKey: targetSlot?.groupKey ?? capRes.group?.groupKey ?? null,
        endChairSlot: targetSlot?.chairSlot ?? null,
        endStatus: 'TOOL ACTIVE',
        endActivity: event.title ?? targetSlot?.activity ?? 'Executing MCP Module operation',
        endBubble: targetSlot?.bubble ?? null,
        propPatch,
        degradedInPlace,
      });
      return acts;
    }

    case 'qa.completed': {
      const auditorId = explicitAgentId ?? fromId ?? (agents.leo ? 'leo' : fallbackActor);
      const targetAgentId =
        isAgentId(event.targetAgentId)
          ? event.targetAgentId
          : toId && toId !== auditorId && toId !== 'ara'
            ? toId
            : toId;
      const auditorAg = agents[auditorId];
      const startUV = getAgentCurrentUV(auditorAg, rooms);

      const targetAg = targetAgentId ? agents[targetAgentId] : undefined;
      let targetDeskGroup = targetAg
        ? groups.find(
            (g): g is Extract<StationGroup, { archetype: 'seat_with_partners' }> =>
              g.archetype === 'seat_with_partners' &&
              g.tag === 'desk' &&
              (g.groupKey === targetAg.groupKey || g.primarySeat.key === targetAg.stationKey),
          )
        : undefined;

      if (!targetDeskGroup) {
        const qaRes = resolveStationByCapability('qa_review', rooms, groups, agents);
        if (qaRes.group && qaRes.group.archetype === 'seat_with_partners') {
          targetDeskGroup = qaRes.group;
        }
      }

      const partnerSlot = targetDeskGroup?.partnerSlots[0] ?? null;
      const stationRef = stationRefFromGroup(targetDeskGroup ?? null, 'qa_review', startUV, rooms);
      if (partnerSlot) {
        stationRef.slotKey = partnerSlot.key;
        stationRef.uv = targetDeskGroup
          ? resolveDeskScreenUV(targetDeskGroup)
          : { u: partnerSlot.u, v: partnerSlot.v };
      } else if (targetAg) {
        stationRef.uv = getAgentCurrentUV(targetAg, rooms);
      }

      const walkGoal = partnerSlot
        ? { u: partnerSlot.walkU, v: partnerSlot.walkV }
        : targetAg
          ? getAgentCurrentUV(targetAg, rooms)
          : startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, walkGoal);
      const endUV = !degradedInPlace
        ? partnerSlot
          ? { u: partnerSlot.u, v: partnerSlot.v }
          : walkGoal
        : startUV;
      const verdict: AuditVerdict = event.verdict === 'REVISE' ? 'REVISE' : 'PASS';
      const participants: AgentId[] =
        targetAgentId && targetAgentId !== auditorId
          ? [auditorId, targetAgentId]
          : [auditorId];

      return [
        {
          id: `act_qa_${auditorId}_${targetAgentId ?? 'station'}`,
          kind: 'qa_over_shoulder',
          eventType: 'qa.completed',
          actorId: auditorId,
          targetAgentId,
          participants,
          station: stationRef,
          waypoints: degradedInPlace ? [] : waypoints,
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'walk',
          endPose: 'stand_tablet',
          endFacing: partnerSlot?.facing ?? facingFromDelta(stationRef.uv.u - endUV.u, stationRef.uv.v - endUV.v),
          endUV,
          endWalkOriginUV: degradedInPlace ? startUV : walkGoal,
          endStationKey: partnerSlot?.key ?? auditorAg?.stationKey ?? null,
          endGroupKey: targetDeskGroup?.groupKey ?? auditorAg?.groupKey ?? null,
          endChairSlot: null,
          endStatus: verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS',
          endActivity:
            verdict === 'REVISE'
              ? 'Flagged revision notes during over-the-shoulder scan'
              : 'Stamped QA PASS after over-the-shoulder verification',
          endBubble: null,
          verdict,
          degradedInPlace,
        },
      ];
    }

    case 'hitl.requested': {
      const gateOwner = explicitAgentId ?? fromId ?? fallbackActor;
      const ownerAg = agents[gateOwner];
      const startUV = getAgentCurrentUV(ownerAg, rooms);
      const stationGroup = ownerAg?.groupKey
        ? groups.find((g) => g.groupKey === ownerAg.groupKey) ?? null
        : resolveStationByCapability(
            resolveCapabilityFromEvent(event.station, undefined, event.role, 'hitl.requested'),
            rooms,
            groups,
            agents,
          ).group;
      const stepForwardGoal =
        findNearestWalkableUV(rooms, startUV.u + 0.35, startUV.v + 0.35) ?? startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, stepForwardGoal);
      const endUV = degradedInPlace ? startUV : stepForwardGoal;

      return [
        {
          id: `act_hitl_req_${gateOwner}`,
          kind: 'gate_posture',
          eventType: 'hitl.requested',
          actorId: gateOwner,
          participants: [gateOwner],
          station: stationRefFromGroup(stationGroup, null, endUV, rooms),
          waypoints: degradedInPlace ? [] : waypoints,
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'stand_tablet',
          endPose: 'stand_tablet',
          endFacing: 'SE',
          endUV,
          endWalkOriginUV: endUV,
          endStationKey: ownerAg?.stationKey ?? null,
          endGroupKey: ownerAg?.groupKey ?? stationGroup?.groupKey ?? null,
          endChairSlot: null,
          endStatus: 'NEEDS YOU',
          endActivity: event.title ?? 'Awaiting human Approval Gate sign-off',
          endBubble: null,
          carriedProp: { kind: 'dossier_review' },
          postureRingTone: 'needs_you',
          degradedInPlace,
        },
      ];
    }

    case 'hitl.resolved': {
      const actorId = explicitAgentId ?? toId ?? fallbackActor;
      const actorAg = agents[actorId];
      const startUV = getAgentCurrentUV(actorAg, rooms);
      const approved = event.decision === 'approved';
      const role = event.role ?? loadouts[actorId]?.role;
      const cap = resolveCapabilityFromEvent(event.station, undefined, role, 'hitl.resolved');
      const capRes = resolveStationByCapability(cap, rooms, groups, agents);
      const stationRef = stationRefFromGroup(
        groups.find((g) => g.groupKey === actorAg?.groupKey) ?? capRes.group,
        cap,
        startUV,
        rooms,
      );

      if (approved) {
        return [
          {
            id: `act_hitl_approved_${actorId}`,
            kind: 'gate_resolution',
            eventType: 'hitl.resolved',
            actorId,
            participants: [actorId],
            station: stationRef,
            waypoints: [],
            offsetMs: 0,
            durationMs: 3000,
            startPose: 'stand_tablet',
            endPose: 'stand_tablet',
            endFacing: actorAg?.facing ?? 'SE',
            endUV: startUV,
            endWalkOriginUV: startUV,
            endStationKey: actorAg?.stationKey ?? null,
            endGroupKey: actorAg?.groupKey ?? null,
            endChairSlot: actorAg?.chairSlot ?? null,
            endStatus: 'APPROVED',
            endActivity: 'Human approved release for Output archival',
            endBubble: null,
            carriedProp: { kind: 'output_case' },
            postureRingTone: 'approved_seal',
          },
        ];
      }

      const targetSlot = resolveStationTargetSlot(
        rooms,
        activeIds,
        agents,
        actorId,
        capRes.group,
        loadouts,
      );
      const pivotWalkTarget = targetSlot ? { u: targetSlot.walkU, v: targetSlot.walkV } : startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, pivotWalkTarget);
      const endUV = !degradedInPlace && targetSlot ? { u: targetSlot.u, v: targetSlot.v } : startUV;

      return [
        {
          id: `act_hitl_revise_${actorId}`,
          kind: 'gate_resolution',
          eventType: 'hitl.resolved',
          actorId,
          participants: [actorId],
          station: stationRefFromGroup(capRes.group, cap, endUV, rooms),
          waypoints: degradedInPlace ? [] : waypoints,
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'walk',
          endPose: targetSlot?.pose ?? 'sit_desk',
          endFacing: targetSlot?.facing ?? actorAg?.facing ?? 'NE',
          endUV,
          endWalkOriginUV: degradedInPlace ? startUV : pivotWalkTarget,
          endStationKey: targetSlot?.key ?? actorAg?.stationKey ?? null,
          endGroupKey: targetSlot?.groupKey ?? capRes.group?.groupKey ?? null,
          endChairSlot: targetSlot?.chairSlot ?? null,
          endStatus: 'REVISING DRAFT',
          endActivity: event.feedback
            ? `Applying revision notes: ${event.feedback}`
            : 'Returning to Station for revisions',
          endBubble: 'dots',
          carriedProp: null,
          degradedInPlace,
        },
      ];
    }

    case 'output.archived': {
      const authorId = explicitAgentId ?? fromId ?? fallbackActor;
      const authorAg = agents[authorId];
      const startUV = getAgentCurrentUV(authorAg, rooms);
      const outRes = resolveStationByCapability('outbox', rooms, groups, agents);
      const outSlot = outRes.group
        ? outRes.group.archetype === 'seat_with_partners'
          ? outRes.group.primarySeat
          : outRes.group.archetype === 'sofa2'
            ? outRes.group.cushions[0]
            : outRes.group.soloSlot
        : null;
      const walkTarget = outSlot ? { u: outSlot.walkU, v: outSlot.walkV } : startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(rooms, startUV, walkTarget);
      const endUV = !degradedInPlace && outSlot ? { u: outSlot.u, v: outSlot.v } : startUV;
      const stationRef = stationRefFromGroup(outRes.group, 'outbox', endUV, rooms);
      if (outSlot) {
        stationRef.slotKey = outSlot.key;
      }
      const outputNum = event.outputNumber;

      return [
        {
          id: `act_outbox_seal_${authorId}_${outputNum ?? 'out'}`,
          kind: 'outbox_seal',
          eventType: 'output.archived',
          actorId: authorId,
          participants: [authorId],
          station: stationRef,
          waypoints: degradedInPlace ? [] : waypoints,
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'walk',
          endPose: 'stand_tablet',
          endFacing: outSlot?.facing ?? 'SE',
          endUV,
          endWalkOriginUV: degradedInPlace ? startUV : walkTarget,
          endStationKey: outSlot?.key ?? authorAg?.stationKey ?? null,
          endGroupKey: outRes.group?.groupKey ?? authorAg?.groupKey ?? null,
          endChairSlot: null,
          endStatus: 'SEALED OUTPUT',
          endActivity: outputNum
            ? `Sealed OUTPUT #${outputNum} at ${stationRef.label}`
            : `Sealed Output at ${stationRef.label}`,
          endBubble: null,
          carriedProp: { kind: 'output_case', outputNumber: outputNum },
          postureRingTone: 'approved_seal',
          outputNumber: outputNum,
          propPatch: {
            boxesUnpacked: false,
            execApprovedSeal: true,
          },
          degradedInPlace,
        },
      ];
    }
  }
}

function explicitActor(
  event: RuntimeEvent,
  activeIds: readonly AgentId[],
): AgentId | undefined {
  if (isAgentId(event.agentId)) return event.agentId;
  if (isAgentId(event.to)) return event.to;
  if (isAgentId(event.from)) return event.from;
  return activeIds[0];
}

function ensureAgentPresentInWorking(
  working: StageWorldSnapshot,
  agentId: AgentId,
): AgentRuntimeState {
  if (!working.activeAgentIds.includes(agentId)) {
    working.activeAgentIds.push(agentId);
  }
  if (!working.agents[agentId]) {
    const baseRoom = working.rooms[0] ?? { ru: 0, rv: 0, kind: 'cmd' as const };
    const pt = findNearestWalkableUV(
      working.rooms,
      baseRoom.ru * ROOM_S + 2.75,
      baseRoom.rv * ROOM_S + 2.75,
    ) ?? { u: baseRoom.ru * ROOM_S + 2.75, v: baseRoom.rv * ROOM_S + 2.75 };
    working.agents[agentId] = {
      id: agentId,
      u: pt.u,
      v: pt.v,
      z: 0,
      walkOriginU: pt.u,
      walkOriginV: pt.v,
      pose: 'stand_tablet',
      facing: 'SE',
      status: 'READY',
      activity: 'Standing by on Floorplan',
      bubble: null,
      stationKey: null,
      groupKey: null,
      chairSlot: null,
      arrivedAt: 1,
      path: [],
      walkPhase: 0,
      targetStation: null,
    };
  }
  return working.agents[agentId];
}

function buildFootstepsAlongWaypoints(
  agentId: AgentId,
  waypoints: readonly WorldUV[],
  localT: number,
  center: ReturnType<typeof getRoomsCenterUV>,
): StageFootstepTrail | null {
  if (waypoints.length < 2 || localT <= 0.03) return null;
  const stepOffsets = [0.06, 0.14, 0.22, 0.3];
  const points: Array<{ u: number; v: number; angleDeg: number; opacity: number }> = [];

  for (let i = 0; i < stepOffsets.length; i++) {
    const sampleT = localT - stepOffsets[i];
    if (sampleT < 0) continue;
    const aheadT = Math.min(1, sampleT + 0.04);
    const uvA = interpolateRelayPoint(waypoints, sampleT);
    const uvB = interpolateRelayPoint(waypoints, aheadT);
    const sA = wPt(uvA.u, uvA.v, 0.5, center);
    const sB = wPt(uvB.u, uvB.v, 0.5, center);
    const angleDeg = (Math.atan2(sB.y - sA.y, sB.x - sA.x) * 180) / Math.PI;
    points.push({
      u: uvA.u,
      v: uvA.v,
      angleDeg,
      opacity: +(0.88 - i * 0.18).toFixed(2),
    });
  }

  return points.length > 0 ? { agentId, points } : null;
}

function isAgentAwaitingGate(ag: AgentRuntimeState | undefined): boolean {
  if (!ag) return false;
  return ag.status === 'NEEDS YOU' || ag.targetStation?.status === 'NEEDS YOU';
}

function applyActSliceToWorking(
  working: StageWorldSnapshot,
  act: ChoreographyAct,
  localT: number,
  isCurrentAct: boolean,
  isReplay: boolean,
  center: ReturnType<typeof getRoomsCenterUV>,
): void {
  const actorAg = ensureAgentPresentInWorking(working, act.actorId);
  const clampedT = clampUnitProgress(localT);
  const isComplete = clampedT >= 1;

  if (act.kind === 'command_briefing') {
    if (act.waypoints.length >= 2 && clampedT < 0.72) {
      const walkT = clampedT / 0.72;
      const pt = interpolateRelayPoint(act.waypoints, walkT);
      const nextPt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
      actorAg.walkPhase = walkT * 10;
      actorAg.path = [act.endUV];
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
        if (trail) working.footstepTrails.push(trail);
      }
    } else {
      actorAg.u = act.endUV.u;
      actorAg.v = act.endUV.v;
      actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
      actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
      actorAg.pose = act.endPose;
      if (act.endFacing) actorAg.facing = act.endFacing;
      actorAg.path = [];
      actorAg.targetStation = null;
      actorAg.stationKey = act.endStationKey ?? actorAg.stationKey;
      actorAg.groupKey = act.endGroupKey ?? actorAg.groupKey;
      actorAg.chairSlot = act.endChairSlot ?? null;
      if (act.endStatus) actorAg.status = act.endStatus;
      if (act.endActivity) actorAg.activity = act.endActivity;
      if (act.endBubble !== undefined) actorAg.bubble = act.endBubble;
    }

    // Active Squad orients toward Command Pod during run.started
    if (act.eventType === 'run.started') {
      for (const id of working.activeAgentIds) {
        if (id === act.actorId) continue;
        const other = working.agents[id];
        if (!other) continue;
        other.facing = facingFromDelta(
          act.station.uv.u - other.u,
          act.station.uv.v - other.v,
        );
      }
      if (clampedT >= 0.35 && act.propPatch) {
        working.propState = { ...working.propState, ...act.propPatch };
      }
    }
    return;
  }

  if (act.kind === 'approach_walk') {
    if (act.waypoints.length >= 2 && !isComplete) {
      const pt = interpolateRelayPoint(act.waypoints, clampedT);
      const nextPt = interpolateRelayPoint(act.waypoints, Math.min(1, clampedT + 0.05));
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
      actorAg.walkPhase = clampedT * 12;
      actorAg.chairSlot = null;
      actorAg.path = [act.endUV];
      actorAg.status = 'WALKING';
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, clampedT, center);
        if (trail) working.footstepTrails.push(trail);
      }
    } else {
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
      if (act.endStatus) actorAg.status = act.endStatus;
      if (act.endActivity) actorAg.activity = act.endActivity;
    }
    return;
  }

  if (act.kind === 'station_interact') {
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
    if (act.endStatus) actorAg.status = act.endStatus;
    if (act.endActivity) actorAg.activity = act.endActivity;
    if (act.endBubble !== undefined) actorAg.bubble = act.endBubble;
    if (act.propPatch && clampedT >= 0.35) {
      working.propState = { ...working.propState, ...act.propPatch };
    }
    return;
  }

  if (act.kind === 'dossier_handoff') {
    const recipientAg = act.targetAgentId
      ? ensureAgentPresentInWorking(working, act.targetAgentId)
      : undefined;

    if (clampedT < 0.58) {
      const walkT = clampedT / 0.58;
      if (act.waypoints.length >= 2) {
        const pt = interpolateRelayPoint(act.waypoints, walkT);
        const nextPt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
        actorAg.u = pt.u;
        actorAg.v = pt.v;
        actorAg.walkOriginU = pt.u;
        actorAg.walkOriginV = pt.v;
        actorAg.pose = 'walk';
        actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
        actorAg.walkPhase = walkT * 14;
        actorAg.chairSlot = null;
        actorAg.path = [act.waypoints[act.waypoints.length - 1]];
        actorAg.status = 'RELAYING DOSSIER';
        if (isReplay) {
          const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
          if (trail) working.footstepTrails.push(trail);
        }
      } else {
        actorAg.pose = 'stand_tablet';
        actorAg.status = 'RELAYING DOSSIER';
      }
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = { ...act.carriedProp };
      }
      return;
    }

    if (clampedT < 0.78) {
      const handoffUV =
        act.waypoints.length > 0
          ? act.waypoints[act.waypoints.length - 1]
          : { u: actorAg.u, v: actorAg.v };
      actorAg.u = handoffUV.u;
      actorAg.v = handoffUV.v;
      actorAg.walkOriginU = handoffUV.u;
      actorAg.walkOriginV = handoffUV.v;
      actorAg.pose = 'stand_tablet';
      actorAg.path = [];
      actorAg.chairSlot = null;
      if (recipientAg) {
        actorAg.facing = facingFromDelta(recipientAg.u - handoffUV.u, recipientAg.v - handoffUV.v);
        if (!isAgentAwaitingGate(recipientAg)) {
          if (act.targetFacingOverride) recipientAg.facing = act.targetFacingOverride;
          if (act.targetStatusOverride) recipientAg.status = act.targetStatusOverride;
          if (act.targetActivityOverride) recipientAg.activity = act.targetActivityOverride;
          if (act.targetBubbleOverride !== undefined) recipientAg.bubble = act.targetBubbleOverride;
        } else {
          recipientAg.bubble = null;
        }
      }
      actorAg.status = 'HANDOFF';
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = { ...act.carriedProp };
      }
      return;
    }

    // Phase 3: Recipient preserves update, sender returns to original/safe Slot
    if (recipientAg) {
      if (!isAgentAwaitingGate(recipientAg)) {
        if (act.targetStatusOverride) recipientAg.status = act.targetStatusOverride;
        if (act.targetActivityOverride) recipientAg.activity = act.targetActivityOverride;
        if (act.targetBubbleOverride !== undefined) recipientAg.bubble = act.targetBubbleOverride;
      } else {
        recipientAg.bubble = null;
      }
    }
    delete working.carriedByAgent[act.actorId];

    const retT = (clampedT - 0.78) / 0.22;
    if (act.returnWaypoints && act.returnWaypoints.length >= 2 && retT < 1) {
      const pt = interpolateRelayPoint(act.returnWaypoints, retT);
      const nextPt = interpolateRelayPoint(act.returnWaypoints, Math.min(1, retT + 0.06));
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
      actorAg.walkPhase = retT * 8;
      actorAg.path = [act.endUV];
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(
          act.actorId,
          act.returnWaypoints,
          retT,
          center,
        );
        if (trail) working.footstepTrails.push(trail);
      }
    } else {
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
      if (act.endStatus) actorAg.status = act.endStatus;
      if (act.endActivity) actorAg.activity = act.endActivity;
      if (act.endBubble !== undefined) actorAg.bubble = act.endBubble;
    }
    return;
  }

  if (act.kind === 'qa_over_shoulder') {
    if (act.waypoints.length >= 2 && clampedT < 0.38) {
      const walkT = clampedT / 0.38;
      const pt = interpolateRelayPoint(act.waypoints, walkT);
      const nextPt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
      actorAg.walkPhase = walkT * 10;
      actorAg.chairSlot = null;
      actorAg.path = [act.endUV];
      actorAg.status = 'WALKING';
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
        if (trail) working.footstepTrails.push(trail);
      }
    } else {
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
      actorAg.targetStation = null;
      actorAg.status = act.endStatus ?? 'QA PASS';
      actorAg.activity = act.endActivity ?? 'Completed QA verification';
      actorAg.bubble = null;

      working.auditProbes.push({
        auditorId: act.actorId,
        targetId: act.targetAgentId ?? act.actorId,
        verdict: act.verdict ?? 'PASS',
        fromUV: { u: actorAg.u, v: actorAg.v },
        toUV: { ...act.station.uv },
      });
    }
    return;
  }

  if (act.kind === 'gate_posture') {
    if (act.waypoints.length >= 2 && clampedT < 0.35) {
      const walkT = clampedT / 0.35;
      const pt = interpolateRelayPoint(act.waypoints, walkT);
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = 'SE';
      actorAg.walkPhase = walkT * 5;
      actorAg.chairSlot = null;
      actorAg.path = [act.endUV];
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
        if (trail) working.footstepTrails.push(trail);
      }
    } else {
      actorAg.u = act.endUV.u;
      actorAg.v = act.endUV.v;
      actorAg.walkOriginU = act.endWalkOriginUV?.u ?? act.endUV.u;
      actorAg.walkOriginV = act.endWalkOriginUV?.v ?? act.endUV.v;
      actorAg.pose = 'stand_tablet';
      actorAg.facing = 'SE';
      actorAg.path = [];
      actorAg.targetStation = null;
      actorAg.status = 'NEEDS YOU';
      if (act.endActivity) actorAg.activity = act.endActivity;
      actorAg.bubble = null;
    }
    if (act.carriedProp) {
      working.carriedByAgent[act.actorId] = { ...act.carriedProp };
    }
    if (act.postureRingTone) {
      working.postureRings.push({
        agentId: act.actorId,
        tone: act.postureRingTone,
        u: actorAg.u,
        v: actorAg.v,
      });
    }
    return;
  }

  if (act.kind === 'gate_resolution') {
    if (act.waypoints.length >= 2 && clampedT < 0.85) {
      const walkT = clampedT / 0.85;
      const pt = interpolateRelayPoint(act.waypoints, walkT);
      const nextPt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.06));
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
      actorAg.walkPhase = walkT * 8;
      actorAg.chairSlot = null;
      actorAg.path = [act.endUV];
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
        if (trail) working.footstepTrails.push(trail);
      }
    } else {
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
      if (act.endStatus) actorAg.status = act.endStatus;
      if (act.endActivity) actorAg.activity = act.endActivity;
      if (act.endBubble !== undefined) actorAg.bubble = act.endBubble;
    }

    if (act.carriedProp) {
      working.carriedByAgent[act.actorId] = { ...act.carriedProp };
    } else {
      delete working.carriedByAgent[act.actorId];
    }

    if (act.postureRingTone && isCurrentAct) {
      working.postureRings.push({
        agentId: act.actorId,
        tone: act.postureRingTone,
        u: actorAg.u,
        v: actorAg.v,
      });
    }
    return;
  }

  if (act.kind === 'outbox_seal') {
    if (act.waypoints.length >= 2 && clampedT < 0.78) {
      const walkT = clampedT / 0.78;
      const pt = interpolateRelayPoint(act.waypoints, walkT);
      const nextPt = interpolateRelayPoint(act.waypoints, Math.min(1, walkT + 0.05));
      actorAg.u = pt.u;
      actorAg.v = pt.v;
      actorAg.walkOriginU = pt.u;
      actorAg.walkOriginV = pt.v;
      actorAg.pose = 'walk';
      actorAg.facing = facingFromDelta(nextPt.u - pt.u, nextPt.v - pt.v);
      actorAg.walkPhase = walkT * 14;
      actorAg.chairSlot = null;
      actorAg.path = [act.endUV];
      actorAg.status = 'CARRYING OUTPUT';
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = { ...act.carriedProp };
      }
      if (isReplay) {
        const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
        if (trail) working.footstepTrails.push(trail);
      }
      return;
    }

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
    actorAg.targetStation = null;
    actorAg.status = act.endStatus ?? 'SEALED OUTPUT';
    actorAg.activity = act.endActivity ?? 'Sealed verified Output at Outbox';
    actorAg.bubble = null;

    if (clampedT < 0.9 && act.carriedProp) {
      working.carriedByAgent[act.actorId] = { ...act.carriedProp };
    } else {
      delete working.carriedByAgent[act.actorId];
    }

    if (act.propPatch && clampedT >= 0.78) {
      working.propState = { ...working.propState, ...act.propPatch };
    }
    if (
      typeof act.outputNumber === 'number' &&
      clampedT >= 0.78 &&
      working.archivedOutputCount < act.outputNumber
    ) {
      working.archivedOutputCount = act.outputNumber;
    }
    if (act.postureRingTone) {
      working.postureRings.push({
        agentId: act.actorId,
        tone: act.postureRingTone,
        u: act.station.uv.u,
        v: act.station.uv.v,
      });
    }
  }
}

function computeFocusCameraForSnapshot(
  working: StageWorldSnapshot,
  acts: readonly ChoreographyAct[],
  viewportSize: { width: number; height: number },
  viewportMode: 'desktop' | 'mobile',
): CameraPose {
  const center = getRoomsCenterUV(working.rooms);
  const participantSet = new Set<AgentId>();
  const targetPoints: WorldUV[] = [];

  for (const act of acts) {
    for (const pid of act.participants) {
      participantSet.add(pid);
    }
    targetPoints.push(act.station.uv);
    for (const wp of act.waypoints) {
      targetPoints.push(wp);
    }
  }

  for (const pid of participantSet) {
    const ag = working.agents[pid];
    if (ag) {
      targetPoints.push({ u: ag.u, v: ag.v });
    }
  }

  if (targetPoints.length === 0) {
    return { ...working.camera };
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const uv of targetPoints) {
    const ptTop = wPt(uv.u, uv.v, 76, center);
    const ptBot = wPt(uv.u, uv.v, -8, center);
    for (const pt of [ptTop, ptBot]) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  // Ensure framing box is never overly zoomed in on a single stationary point
  const padSvgX = 115;
  const padSvgY = 75;
  const bounds = {
    minX: minX - padSvgX,
    maxX: maxX + padSvgX,
    minY: minY - padSvgY,
    maxY: maxY + padSvgY,
  };

  const frame = computePortraitCamera(bounds, viewportSize.width, viewportSize.height, {
    topInsetPx: viewportMode === 'mobile' ? 96 : 112,
    bottomInsetPx: viewportMode === 'mobile' ? 68 : 74,
    horizontalPaddingPx: viewportMode === 'mobile' ? 24 : 88,
    verticalPaddingPx: 24,
    minZoom: 0.72,
    maxZoom: 1.48,
  });

  return {
    camX: frame.panX,
    camY: frame.panY,
    camZoom: frame.zoom,
  };
}

export function evaluateChoreographyAtProgress(
  snapshotBefore: StageWorldSnapshot,
  acts: readonly ChoreographyAct[],
  rawProgress: number,
  opts: {
    isReplay: boolean;
    viewportSize?: { width: number; height: number };
    viewportMode?: 'desktop' | 'mobile';
  },
): {
  workingStage: StageWorldSnapshot;
  focusCamera: CameraPose;
} {
  const progress = clampUnitProgress(rawProgress);
  const working = cloneStageWorldSnapshot(snapshotBefore);
  working.activeDossierRelay = null;
  working.footstepTrails = [];
  working.postureRings = [];
  working.auditProbes = [];

  const totalDurationMs = acts.reduce(
    (maxEnd, act) => Math.max(maxEnd, act.offsetMs + Math.max(1, act.durationMs)),
    1,
  );
  const timeMs = progress * totalDurationMs;
  const center = getRoomsCenterUV(working.rooms);

  const orderedActs = acts
    .map((act, index) => ({ act, index }))
    .sort((a, b) => a.act.offsetMs - b.act.offsetMs || a.index - b.index);

  for (const { act } of orderedActs) {
    const dur = Math.max(1, act.durationMs);
    if (timeMs < act.offsetMs && progress < 1) {
      continue;
    }
    const localT =
      progress >= 1
        ? 1
        : clampUnitProgress((timeMs - act.offsetMs) / dur);
    const isCurrentAct =
      progress >= 1
        ? act === orderedActs[orderedActs.length - 1]?.act
        : timeMs >= act.offsetMs && timeMs <= act.offsetMs + dur;

    applyActSliceToWorking(working, act, localT, isCurrentAct, opts.isReplay, center);
  }

  if (opts.isReplay) {
    const participantIds = new Set<AgentId>();
    const targetRoomKeys = new Set<string>();
    const targetStationKeys = new Set<string>();

    for (const act of acts) {
      for (const pid of act.participants) {
        participantIds.add(pid);
      }
      if (act.station.roomKey) targetRoomKeys.add(act.station.roomKey);
      if (act.station.groupKey) targetStationKeys.add(act.station.groupKey);
      if (act.station.slotKey) targetStationKeys.add(act.station.slotKey);
      if (act.station.subKey && act.station.roomKey) {
        targetStationKeys.add(`${act.station.roomKey}_${act.station.subKey}`);
      }
      if (act.endGroupKey) targetStationKeys.add(act.endGroupKey);
      if (act.endStationKey) targetStationKeys.add(act.endStationKey);
      const actorBefore = snapshotBefore.agents[act.actorId];
      if (actorBefore) {
        targetRoomKeys.add(getRoomKeyFromUV(actorBefore));
      }
      const actorNow = working.agents[act.actorId];
      if (actorNow) {
        targetRoomKeys.add(getRoomKeyFromUV(actorNow));
      }
      if (act.targetAgentId) {
        const targetNow = working.agents[act.targetAgentId];
        if (targetNow) targetRoomKeys.add(getRoomKeyFromUV(targetNow));
      }
    }

    working.spotlight = {
      active: true,
      participantAgentIds: Array.from(participantIds),
      targetRoomKeys: Array.from(targetRoomKeys),
      targetStationKeys: Array.from(targetStationKeys),
    };
  } else {
    working.spotlight = null;
  }

  const focusCamera = computeFocusCameraForSnapshot(
    working,
    acts,
    opts.viewportSize ?? { width: 1440, height: 900 },
    opts.viewportMode ?? 'desktop',
  );

  working.camera = { ...focusCamera };
  return { workingStage: working, focusCamera };
}

export function buildReplayRouteLabels(
  acts: readonly ChoreographyAct[],
  fallback?: {
    fromAgentId?: AgentId;
    toAgentId?: AgentId;
    outputNumber?: number;
    destinationLabel?: string;
    title?: string;
  },
): { actorLabel: string; targetLabel?: string } {
  const primaryAct = acts[acts.length - 1] ?? acts[0];
  const actorId = primaryAct?.actorId ?? fallback?.fromAgentId ?? 'ara';
  const actorLabel = AGENT_ROSTER[actorId]?.name ?? 'Agent';

  if (primaryAct?.eventType === 'output.archived' || fallback?.outputNumber !== undefined) {
    return {
      actorLabel,
      targetLabel: primaryAct?.station.label || 'Output Outbox',
    };
  }

  const targetAgentId = primaryAct?.targetAgentId ?? fallback?.toAgentId;
  if (targetAgentId && targetAgentId !== actorId) {
    return {
      actorLabel,
      targetLabel: AGENT_ROSTER[targetAgentId]?.name ?? undefined,
    };
  }

  if (primaryAct?.station.label) {
    return {
      actorLabel,
      targetLabel: primaryAct.station.label,
    };
  }

  return { actorLabel };
}

function parseIsoTimestampMs(ts: string | undefined): number {
  if (!ts) return 0;
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface ThreadPresentation {
  activeByAgent: Array<{
    agentId: AgentId;
    entry: ThreadEntry;
  }>;
  historyEntries: ThreadEntry[];
}

export function deriveThreadPresentation(
  entries: readonly ThreadEntry[],
): ThreadPresentation {
  const activeMap = new Map<AgentId, ThreadEntry>();
  const historyWithSeq: Array<{ entry: ThreadEntry; orderKey: number; tsMs: number }> = [];

  entries.forEach((entry, idx) => {
    const lifecycle = entry.lifecycle ?? 'completed';
    if (lifecycle === 'started') {
      const actor = entry.toAgentId ?? entry.fromAgentId;
      if (actor && isAgentId(actor)) {
        activeMap.set(actor, entry);
      }
      return;
    }
    historyWithSeq.push({
      entry,
      tsMs: parseIsoTimestampMs(entry.endedAt ?? entry.ts),
      orderKey: entry.ingestSeq ?? idx + 1,
    });
  });

  historyWithSeq.sort((a, b) => {
    if (b.tsMs !== a.tsMs) return b.tsMs - a.tsMs;
    return b.orderKey - a.orderKey;
  });

  return {
    activeByAgent: Array.from(activeMap.entries()).map(([agentId, entry]) => ({
      agentId,
      entry,
    })),
    historyEntries: historyWithSeq.map((item) => item.entry),
  };
}

export function composeApprovedSealingScript(
  approvedSnapshot: StageWorldSnapshot | null | undefined,
  approvedActs: readonly ChoreographyAct[] | null | undefined,
  sealSnapshot: StageWorldSnapshot,
  sealActs: readonly ChoreographyAct[],
): {
  snapshotBeforeSeal: StageWorldSnapshot;
  sealingActScript: readonly ChoreographyAct[];
} {
  if (
    !approvedSnapshot ||
    !approvedActs ||
    approvedActs.length === 0 ||
    sealActs.length === 0
  ) {
    return {
      snapshotBeforeSeal: sealSnapshot,
      sealingActScript: sealActs,
    };
  }

  const sameActor = approvedActs[0].actorId === sealActs[0].actorId;
  const sameRooms =
    approvedSnapshot.rooms.length === sealSnapshot.rooms.length &&
    approvedSnapshot.rooms.every((r, idx) => {
      const other = sealSnapshot.rooms[idx];
      return other && other.ru === r.ru && other.rv === r.rv && other.kind === r.kind;
    });

  if (!sameActor || !sameRooms) {
    return {
      snapshotBeforeSeal: sealSnapshot,
      sealingActScript: sealActs,
    };
  }

  return {
    snapshotBeforeSeal: approvedSnapshot,
    sealingActScript: [
      {
        ...approvedActs[0],
        offsetMs: 0,
        durationMs: 700,
      },
      {
        ...sealActs[0],
        offsetMs: 700,
        durationMs: 2300,
      },
    ],
  };
}

export function resolveOutputProvenanceFocus(
  output: ArchivedOutputEntry,
  rooms: readonly RoomModuleInstance[],
): {
  targetPoints: WorldUV[];
  outboxRoomKey: string | null;
  authorStationGroupKey: string | null;
  provenanceStationLabel: string | null;
} {
  const hasRealProvenance = Boolean(
    output.sourceRunId ||
      output.outboxGroupKey ||
      output.authorStationGroupKey ||
      (output.sealingActScript && output.sealingActScript.length > 0),
  );
  if (!hasRealProvenance) {
    return {
      targetPoints: [],
      outboxRoomKey: null,
      authorStationGroupKey: null,
      provenanceStationLabel: null,
    };
  }

  const groups = collectStationGroups([...rooms]);
  const targetPoints: WorldUV[] = [];

  const exactOutbox = output.outboxGroupKey
    ? groups.find((g) => g.groupKey === output.outboxGroupKey) ?? null
    : null;
  const fallbackOutboxRes = exactOutbox
    ? null
    : resolveStationByCapability('outbox', rooms, groups);
  const outboxGroup =
    exactOutbox ??
    (fallbackOutboxRes && !fallbackOutboxRes.degraded ? fallbackOutboxRes.group : null);

  if (outboxGroup) {
    targetPoints.push({ u: outboxGroup.centerU, v: outboxGroup.centerV });
  }

  const exactAuthor = output.authorStationGroupKey
    ? groups.find((g) => g.groupKey === output.authorStationGroupKey) ?? null
    : null;
  const authorGroup =
    exactAuthor ??
    (output.sourceRunId
      ? groups.find((g) => {
          if (output.role === 'orchestrator') return g.subKey === 'cmd';
          if (output.role === 'strategist') return g.subKey === 'board' || g.subKey === 'holo';
          if (output.role === 'creator' || output.role === 'builder') {
            return g.subKey === 'col1' || g.subKey === 'col2';
          }
          if (output.role === 'auditor') return g.subKey === 'arcade';
          return false;
        }) ?? null
      : null);

  if (authorGroup) {
    targetPoints.push({ u: authorGroup.centerU, v: authorGroup.centerV });
  }

  const provenanceLabel =
    output.provenanceStationLabel ??
    (output.sourceRunId && targetPoints.length > 0
      ? `${ROLES_SPEC[output.role]?.name ?? 'Agent'} -> ${output.destinationLabel}`
      : null);

  return {
    targetPoints,
    outboxRoomKey: outboxGroup ? `${outboxGroup.ru}_${outboxGroup.rv}` : null,
    authorStationGroupKey: authorGroup?.groupKey ?? null,
    provenanceStationLabel: provenanceLabel,
  };
}

const DEFAULT_RECORDED_PROP_STATE: PropInteractionState = {
  cmdScreenSlide: 0,
  whiteboardSlide: 0,
  coffeeSteaming: false,
  arcadeScreen: 0,
  lampOn: false,
  boxesUnpacked: false,
  plantBloomed: false,
  sofaPillowAlt: false,
  execApprovedSeal: false,
  holoTableMode: 'floating',
  holoProjectorMode: 0,
};

function getSlotsOfStationGroup(group: StationGroup): StationSlot[] {
  switch (group.archetype) {
    case 'seat_with_partners':
      return [group.primarySeat, ...group.partnerSlots];
    case 'sofa2':
      return [...group.cushions, group.sideSlot];
    case 'formation':
      return [group.soloSlot, ...group.multiSlots];
  }
}

export function deriveThreadParticipantCast(
  entries: readonly ThreadEntry[],
): AgentId[] {
  const found = new Set<AgentId>();
  for (const entry of entries) {
    if (entry.fromAgentId && isAgentId(entry.fromAgentId)) {
      found.add(entry.fromAgentId);
    }
    if (entry.toAgentId && isAgentId(entry.toAgentId)) {
      found.add(entry.toAgentId);
    }
    if (Array.isArray(entry.explicitAgentIds)) {
      for (const id of entry.explicitAgentIds) {
        if (isAgentId(id)) {
          found.add(id);
        }
      }
    }
    if (Array.isArray(entry.actScript)) {
      for (const act of entry.actScript) {
        if (isAgentId(act.actorId)) {
          found.add(act.actorId);
        }
        if (act.targetAgentId && isAgentId(act.targetAgentId)) {
          found.add(act.targetAgentId);
        }
      }
    }
  }
  return AGENT_ORDER.filter((id) => found.has(id));
}

function coordsCollide(uA: number, vA: number, uB: number, vB: number): boolean {
  return Math.abs(uA - uB) < 0.08 && Math.abs(vA - vB) < 0.08;
}

export function projectCastFilteredSnapshot(
  snapshot: StageWorldSnapshot,
  castIds: readonly AgentId[],
): StageWorldSnapshot {
  const orderedCast = AGENT_ORDER.filter((id) => castIds.includes(id));
  const castSet = new Set<AgentId>(orderedCast);
  const groups = collectStationGroups(snapshot.rooms);
  const allSlots: StationSlot[] = [];
  for (const grp of groups) {
    allSlots.push(...getSlotsOfStationGroup(grp));
  }

  const nextAgents = {} as Record<AgentId, AgentRuntimeState>;
  const occupiedPoints: Array<{ u: number; v: number }> = [];
  const usedSlotKeys = new Set<string>();

  for (const id of orderedCast) {
    const existing = snapshot.agents[id];
    if (
      existing &&
      (existing.path.length > 0 ||
        !occupiedPoints.some((p) => coordsCollide(p.u, p.v, existing.u, existing.v)))
    ) {
      nextAgents[id] = { ...existing, path: [...existing.path] };
      occupiedPoints.push({ u: existing.u, v: existing.v });
      if (existing.stationKey) usedSlotKeys.add(existing.stationKey);
    }
  }

  for (let idx = 0; idx < orderedCast.length; idx++) {
    const id = orderedCast[idx];
    if (nextAgents[id]) continue;
    const existing = snapshot.agents[id];
    const pref = AGENT_ROSTER[id].pref;
    const preferredSlot =
      allSlots.find(
        (slot) =>
          !usedSlotKeys.has(slot.key) &&
          !occupiedPoints.some((p) => coordsCollide(p.u, p.v, slot.u, slot.v)) &&
          slot.tag === pref,
      ) ??
      allSlots.find(
        (slot) =>
          !usedSlotKeys.has(slot.key) &&
          !occupiedPoints.some((p) => coordsCollide(p.u, p.v, slot.u, slot.v)),
      );

    if (preferredSlot) {
      usedSlotKeys.add(preferredSlot.key);
      occupiedPoints.push({ u: preferredSlot.u, v: preferredSlot.v });
      nextAgents[id] = {
        id,
        u: preferredSlot.u,
        v: preferredSlot.v,
        z: preferredSlot.z || 0,
        walkOriginU: preferredSlot.walkU,
        walkOriginV: preferredSlot.walkV,
        pose: existing?.pose ?? preferredSlot.pose,
        facing: existing?.facing ?? preferredSlot.facing,
        status: existing?.status ?? preferredSlot.status,
        activity: existing?.activity ?? preferredSlot.activity,
        bubble: existing?.bubble ?? preferredSlot.bubble ?? null,
        stationKey: preferredSlot.key,
        groupKey: preferredSlot.groupKey,
        chairSlot: preferredSlot.chairSlot,
        arrivedAt: existing?.arrivedAt ?? idx + 1,
        path: [],
        walkPhase: existing?.walkPhase ?? idx * 1.1,
        targetStation: null,
      };
      continue;
    }

    const baseRoom = snapshot.rooms[0] ?? { ru: 0, rv: 0, kind: 'cmd' as const };
    let placedUV: WorldUV | null = null;
    for (let ring = 0; ring < 6 && !placedUV; ring++) {
      const candidate = findNearestWalkableUV(
        snapshot.rooms,
        baseRoom.ru + 0.3 + ring * 0.14,
        baseRoom.rv + 0.35 + ((ring * 0.21) % 0.5),
      );
      if (
        candidate &&
        !occupiedPoints.some((p) => coordsCollide(p.u, p.v, candidate.u, candidate.v))
      ) {
        placedUV = candidate;
      }
    }
    const finalUV = placedUV ?? { u: baseRoom.ru + 0.5, v: baseRoom.rv + 0.5 };
    occupiedPoints.push(finalUV);
    nextAgents[id] = {
      id,
      u: finalUV.u,
      v: finalUV.v,
      z: 0,
      walkOriginU: finalUV.u,
      walkOriginV: finalUV.v,
      pose: existing?.pose ?? 'idle',
      facing: existing?.facing ?? 'SE',
      status: existing?.status ?? 'Ready',
      activity: existing?.activity ?? 'Ready at station',
      bubble: existing?.bubble ?? null,
      stationKey: existing?.stationKey ?? null,
      groupKey: existing?.groupKey ?? null,
      chairSlot: existing?.chairSlot ?? null,
      arrivedAt: existing?.arrivedAt ?? idx + 1,
      path: [],
      walkPhase: existing?.walkPhase ?? idx * 1.1,
      targetStation: null,
    };
  }

  return {
    ...snapshot,
    agents: nextAgents,
    activeAgentIds: orderedCast,
    spotlight: snapshot.spotlight
      ? {
          ...snapshot.spotlight,
          participantAgentIds: snapshot.spotlight.participantAgentIds.filter((id) =>
            castSet.has(id),
          ),
        }
      : null,
  };
}

export function isEntryReplayable(entry: ThreadEntry | null | undefined): boolean {
  if (!entry || entry.lifecycle === 'started') return false;
  if (!entry.snapshotBefore) return false;
  return Boolean(entry.actScript && entry.actScript.length > 0) || entry.lifecycle === 'completed';
}

export function getChronologicalReplayableEntries(
  entries: readonly ThreadEntry[],
): ThreadEntry[] {
  const list = entries
    .filter((entry) => isEntryReplayable(entry))
    .map((entry, idx) => ({
      entry,
      startMs: parseIsoTimestampMs(entry.startedAt ?? entry.ts),
      endMs: parseIsoTimestampMs(entry.endedAt ?? entry.ts),
      orderKey: entry.ingestSeq ?? idx + 1,
    }));

  list.sort((a, b) => {
    if (a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (a.endMs !== b.endMs) return a.endMs - b.endMs;
    if (a.orderKey !== b.orderKey) return a.orderKey - b.orderKey;
    return a.entry.id.localeCompare(b.entry.id);
  });

  return list.map((item) => item.entry);
}

function buildRuntimeEventFromSeedTurn(
  seed: RecordedFactoryThreadSeed,
  turn: RecordedFactoryTurn,
): RuntimeEvent {
  const base = {
    eventId: turn.turnId,
    ts: turn.endedAt,
    lifecycle: 'completed' as const,
    startedAt: turn.startedAt,
    endedAt: turn.endedAt,
    durationMs: turn.durationMs,
    runId: seed.threadId,
    issue: seed.issueNumber,
    pr: seed.prNumber,
    agentId: turn.actorId,
    from: turn.fromAgentId ?? turn.actorId,
    to: turn.toAgentId ?? turn.targetAgentId,
    role: turn.role,
    station: turn.station,
    title: turn.headline,
    summary: turn.detail,
  };

  switch (turn.eventType) {
    case 'run.started':
      return {
        ...base,
        event: 'run.started',
        prompt: turn.headline,
        target: 'squad',
      };
    case 'task.assigned':
      return {
        ...base,
        event: 'task.assigned',
        agentId: turn.targetAgentId ?? turn.toAgentId ?? turn.actorId,
      };
    case 'dossier.relayed':
      return {
        ...base,
        event: 'dossier.relayed',
        to: turn.toAgentId ?? turn.targetAgentId ?? 'ara',
        dossierKind: turn.outputKind === 'audit_verdict' ? 'output' : 'dossier',
        delivered: true,
      };
    case 'tool.invoked':
      return {
        ...base,
        event: 'tool.invoked',
        tool: turn.phase,
      };
    case 'qa.completed':
      return {
        ...base,
        event: 'qa.completed',
        to: turn.toAgentId ?? turn.targetAgentId ?? 'ara',
        targetAgentId: turn.targetAgentId ?? turn.toAgentId ?? 'ara',
        verdict: turn.verdict ?? 'PASS',
      };
    case 'hitl.requested':
      return {
        ...base,
        event: 'hitl.requested',
        to: 'owner',
        gateId: `${seed.threadId}-gate`,
        gateKind: 'merge_signoff',
        draftMarkdown: turn.detail,
        qaVerified: true,
      };
    case 'hitl.resolved':
      return {
        ...base,
        event: 'hitl.resolved',
        from: 'owner',
        to: 'ara',
        gateId: `${seed.threadId}-gate`,
        decision: turn.decision === 'rejected' ? 'revisions_requested' : 'approved',
      };
    case 'output.archived':
      return {
        ...base,
        event: 'output.archived',
        to: 'archive',
        outputNumber: seed.prNumber,
        outputTitle: seed.outputTitle,
        markdownBody: `${turn.detail}\n\nOutput Kind: ${turn.outputKind ?? seed.outputKind} | Issue #${seed.issueNumber} | PR #${seed.prNumber}`,
        qaVerified: true,
      };
    default:
      return {
        ...base,
        event: 'tool.invoked',
        tool: turn.phase,
      };
  }
}

export function formatOutputKindLabel(kind?: OutputKind): string {
  switch (kind) {
    case 'code_pr':
      return 'Code PR';
    case 'design_kit':
      return 'Design Kit';
    case 'spec_dossier':
      return 'Spec Dossier';
    case 'audit_verdict':
      return 'Audit Verdict';
    default:
      return 'Output';
  }
}

export function compileRecordedFactoryThread(
  seed: RecordedFactoryThreadSeed,
): StudioThread {
  const lockedRooms: RoomModuleInstance[] = PRESET_LAYOUTS[seed.layoutPreset].map((r) => ({ ...r }));
  const fullLoadouts = {} as Record<AgentId, AgentLoadout>;
  const participantLoadouts: Partial<Record<AgentId, AgentLoadout>> = {};
  const castOrder = [...seed.participantAgentIds];

  for (const id of AGENT_ORDER) {
    const presetLoadout = (FACTORY_SPRINT_LOADOUTS as Record<string, AgentLoadout>)[id];
    const base = presetLoadout ?? createDefaultLoadout(id);
    const cloned: AgentLoadout = {
      role: base.role,
      primary: base.primary,
      mcp: base.mcp,
      protocol: base.protocol,
    };
    fullLoadouts[id] = cloned;
    if (castOrder.includes(id)) {
      participantLoadouts[id] = cloned;
    }
  }

  const assignedAgents = assignAgentsToRooms(lockedRooms, castOrder, {}, false, { current: 0 });
  let workingSnapshot = projectCastFilteredSnapshot(
    buildStageWorldSnapshot({
      rooms: lockedRooms,
      activeAgentIds: castOrder,
      agentLoadouts: fullLoadouts,
      agents: assignedAgents,
      propState: { ...DEFAULT_RECORDED_PROP_STATE },
      archivedOutputCount: 0,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 0.88 },
    }),
    castOrder,
  );
  const initialSnapshot = workingSnapshot;

  const entries: ThreadEntry[] = [];
  const archivedOutputs: ArchivedOutputEntry[] = [];

  for (const turn of seed.turns) {
    const event = buildRuntimeEventFromSeedTurn(seed, turn);
    const snapshotBefore = projectCastFilteredSnapshot(workingSnapshot, castOrder);
    const actScript = compileChoreography(event, snapshotBefore);
    const { workingStage } = evaluateChoreographyAtProgress(
      snapshotBefore,
      actScript,
      1,
      { isReplay: false },
    );
    workingSnapshot = projectCastFilteredSnapshot(workingStage, castOrder);

    const entry: ThreadEntry = {
      id: turn.turnId,
      threadId: seed.threadId,
      ts: turn.endedAt,
      runId: seed.threadId,
      eventId: turn.turnId,
      lifecycle: 'completed',
      startedAt: turn.startedAt,
      endedAt: turn.endedAt,
      durationMs: turn.durationMs,
      ingestSeq: turn.sequence,
      eventType: turn.eventType,
      phase: turn.phase,
      outputKind: turn.outputKind,
      title: turn.headline,
      summary: turn.detail,
      fromAgentId: turn.fromAgentId ?? turn.actorId,
      toAgentId: turn.toAgentId ?? turn.targetAgentId,
      role: turn.role,
      verdict: turn.verdict,
      pr: seed.prNumber,
      delivered: turn.eventType === 'dossier.relayed' || turn.eventType === 'output.archived',
      snapshotBefore,
      actScript,
    };
    entries.push(entry);

    if (turn.eventType === 'output.archived') {
      workingSnapshot = {
        ...workingSnapshot,
        archivedOutputCount: archivedOutputs.length + 1,
      };
      const provenance = resolveOutputProvenanceFocus(
        {
          id: `${seed.threadId}-out-${seed.prNumber}`,
          threadId: seed.threadId,
          outputKind: turn.outputKind ?? seed.outputKind,
          number: seed.prNumber,
          title: seed.outputTitle,
          summary: turn.detail,
          markdownBody: turn.detail,
          authorId: turn.actorId,
          role: turn.role,
          qaVerified: true,
          archivedAt: turn.endedAt,
          destinationLabel: 'Outbox Archive',
          pr: seed.prNumber,
          sourceRunId: seed.threadId,
          sourceThreadEntryId: turn.turnId,
          sourceEventId: turn.turnId,
        },
        lockedRooms,
      );
      archivedOutputs.push({
        id: `${seed.threadId}-out-${seed.prNumber}`,
        threadId: seed.threadId,
        outputKind: turn.outputKind ?? seed.outputKind,
        number: seed.prNumber,
        title: seed.outputTitle,
        summary: turn.detail,
        markdownBody: `${turn.detail}\n\nOutput Kind: ${formatOutputKindLabel(turn.outputKind ?? seed.outputKind)}\nIssue: #${seed.issueNumber}\nPR: #${seed.prNumber}`,
        authorId: turn.actorId,
        role: turn.role,
        qaVerified: true,
        archivedAt: turn.endedAt,
        destinationLabel: provenance.outboxRoomKey ? 'Command Outbox' : 'Outbox Archive',
        pr: seed.prNumber,
        sourceRunId: seed.threadId,
        sourceThreadEntryId: turn.turnId,
        sourceEventId: turn.turnId,
        provenanceStationLabel: provenance.provenanceStationLabel ?? 'Orchestrator -> Outbox',
        outboxRoomKey: provenance.outboxRoomKey ?? undefined,
        authorStationGroupKey: provenance.authorStationGroupKey ?? undefined,
        snapshotBeforeSeal: snapshotBefore,
        sealingActScript: actScript,
      });
    }
  }

  const derivedCast = deriveThreadParticipantCast(entries);

  return {
    threadId: seed.threadId,
    squadId: 'factory',
    origin: 'recorded',
    title: seed.title,
    subtitle: seed.subtitle,
    status: 'completed',
    lockedRooms,
    participantLoadouts,
    participantAgentIds: derivedCast.length > 0 ? derivedCast : castOrder,
    entries,
    archivedOutputs,
    initialSnapshot,
    issueNumber: seed.issueNumber,
    prNumber: seed.prNumber,
    outputKind: seed.outputKind,
  };
}
