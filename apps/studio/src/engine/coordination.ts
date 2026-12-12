import { ROOM_BLUEPRINTS, type LocalSlotBlueprint } from './blueprints/roomBlueprints';
import { AGENT_ROSTER } from './catalog';
import { hasRoom, ROOM_S } from './isometric';
import {
  computeAStarPath,
  facingFromDelta,
  findNearestWalkableUV,
  isPointWalkable,
} from './pathfinding';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  RoomModuleInstance,
  StationGroup,
  StationSlot,
  WorldObstacleRect,
  WorldUV,
} from './types';

const MIN_PERSONAL_DIST = 0.76;

function instantiateSlot(
  groupKey: string,
  ru: number,
  rv: number,
  u0: number,
  v0: number,
  rk: string,
  local: LocalSlotBlueprint,
): StationSlot {
  return {
    groupKey,
    tag: local.tag,
    ru,
    rv,
    subKey: local.subKey,
    key: `${rk}_${local.keySuffix}`,
    u: u0 + local.lu,
    v: v0 + local.lv,
    z: 0,
    walkU: u0 + local.walkLu,
    walkV: v0 + local.walkLv,
    pose: local.pose,
    facing: local.facing,
    chairSlot: local.chairSlotSuffix ? `${rk}_${local.chairSlotSuffix}` : null,
    status: local.status,
    activity: local.activity,
    bubble: local.bubble ?? null,
  };
}

export function collectStationGroups(rooms: RoomModuleInstance[]): StationGroup[] {
  const groups: StationGroup[] = [];

  for (const { ru, rv, kind } of rooms) {
    const bp = ROOM_BLUEPRINTS[kind];
    if (!bp) continue;
    const u0 = ru * ROOM_S;
    const v0 = rv * ROOM_S;
    const rk = `${ru}_${rv}`;

    for (const st of bp.stations) {
      const gk = `${rk}_${st.groupSuffix}`;
      if (st.archetype === 'seat_with_partners') {
        groups.push({
          groupKey: gk,
          archetype: 'seat_with_partners',
          tag: st.tag,
          subKey: st.subKey,
          ru,
          rv,
          centerU: u0 + st.centerLu,
          centerV: v0 + st.centerLv,
          primarySeat: instantiateSlot(gk, ru, rv, u0, v0, rk, st.primarySeat),
          partnerSlots: st.partnerSlots.map((p) => instantiateSlot(gk, ru, rv, u0, v0, rk, p)),
        });
      } else if (st.archetype === 'sofa2') {
        groups.push({
          groupKey: gk,
          archetype: 'sofa2',
          tag: st.tag,
          subKey: st.subKey,
          ru,
          rv,
          centerU: u0 + st.centerLu,
          centerV: v0 + st.centerLv,
          cushions: [
            instantiateSlot(gk, ru, rv, u0, v0, rk, st.cushions[0]),
            instantiateSlot(gk, ru, rv, u0, v0, rk, st.cushions[1]),
          ],
          sideSlot: instantiateSlot(gk, ru, rv, u0, v0, rk, st.sideSlot),
        });
      } else {
        groups.push({
          groupKey: gk,
          archetype: 'formation',
          tag: st.tag,
          subKey: st.subKey,
          ru,
          rv,
          centerU: u0 + st.centerLu,
          centerV: v0 + st.centerLv,
          soloSlot: instantiateSlot(gk, ru, rv, u0, v0, rk, st.soloSlot),
          multiSlots: st.multiSlots.map((m) => instantiateSlot(gk, ru, rv, u0, v0, rk, m)),
        });
      }
    }
  }

  return groups;
}

function getAgentEffectiveUV(ag: AgentRuntimeState): WorldUV {
  if (ag.targetStation) {
    return { u: ag.targetStation.u, v: ag.targetStation.v };
  }
  return { u: ag.u, v: ag.v };
}

function isSpotClearOfOtherAgents(
  activeAgentIds: AgentId[],
  agents: Partial<Record<AgentId, AgentRuntimeState>>,
  u: number,
  v: number,
  excludeIds: AgentId[] = [],
  minDist: number = MIN_PERSONAL_DIST,
): boolean {
  for (const id of activeAgentIds) {
    if (excludeIds.includes(id)) continue;
    const other = agents[id];
    if (!other) continue;
    const pos = getAgentEffectiveUV(other);
    if (Math.hypot(pos.u - u, pos.v - v) < minDist) return false;
  }
  return true;
}

function findFreeWalkableSpotNear(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Partial<Record<AgentId, AgentRuntimeState>>,
  targetU: number,
  targetV: number,
  excludeIds: AgentId[] = [],
  extraObstacles?: readonly WorldObstacleRect[],
): WorldUV | null {
  if (
    isPointWalkable(rooms, targetU, targetV, extraObstacles) &&
    isSpotClearOfOtherAgents(activeAgentIds, agents, targetU, targetV, excludeIds)
  ) {
    return { u: targetU, v: targetV };
  }
  for (let rad = 0.45; rad <= 3.6; rad += 0.42) {
    const samples = 12;
    for (let i = 0; i < samples; i++) {
      const ang = (i / samples) * Math.PI * 2;
      const cu = +(targetU + Math.cos(ang) * rad).toFixed(2);
      const cv = +(targetV + Math.sin(ang) * rad).toFixed(2);
      if (
        isPointWalkable(rooms, cu, cv, extraObstacles) &&
        isSpotClearOfOtherAgents(activeAgentIds, agents, cu, cv, excludeIds)
      ) {
        return { u: cu, v: cv };
      }
    }
  }
  return findNearestWalkableUV(rooms, targetU, targetV, extraObstacles);
}

export function assignAgentsToRooms(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  existingAgents: Partial<Record<AgentId, AgentRuntimeState>>,
  preservePositions: boolean,
  seqCounter: { current: number },
): Record<AgentId, AgentRuntimeState> {
  const groups = collectStationGroups(rooms);
  const usedGroupCount = new Map<string, number>();
  const usedKeys = new Set<string>();
  const nextAgents: Partial<Record<AgentId, AgentRuntimeState>> = {};

  if (preservePositions) {
    for (const id of activeAgentIds) {
      const ag = existingAgents[id];
      if (ag && hasRoom(rooms, Math.floor(ag.u / ROOM_S), Math.floor(ag.v / ROOM_S))) {
        nextAgents[id] = { ...ag, path: [...ag.path] };
        if (ag.stationKey) usedKeys.add(ag.stationKey);
        if (ag.groupKey) {
          usedGroupCount.set(ag.groupKey, (usedGroupCount.get(ag.groupKey) || 0) + 1);
        }
      }
    }
  }

  const primaryPool: StationSlot[] = [];
  const secondaryPool: StationSlot[] = [];
  for (const g of groups) {
    if (g.archetype === 'seat_with_partners') {
      primaryPool.push(g.primarySeat);
      secondaryPool.push(...g.partnerSlots);
    } else if (g.archetype === 'sofa2') {
      primaryPool.push(...g.cushions);
      secondaryPool.push(g.sideSlot);
    } else if (g.archetype === 'formation') {
      primaryPool.push(g.soloSlot);
      secondaryPool.push(...g.multiSlots.slice(1));
    }
  }
  const allPool = [...primaryPool, ...secondaryPool];

  activeAgentIds.forEach((id, idx) => {
    if (preservePositions && nextAgents[id]) {
      return;
    }
    const meta = AGENT_ROSTER[id];
    const canUseSlot = (s: StationSlot) => {
      if (usedKeys.has(s.key)) return false;
      if (s.key.endsWith('_solo') && (usedGroupCount.get(s.groupKey) || 0) > 0) {
        return false;
      }
      return isSpotClearOfOtherAgents(activeAgentIds, nextAgents, s.u, s.v, [id], 0.68);
    };

    const st =
      primaryPool.find((s) => canUseSlot(s) && s.tag === meta.pref) ||
      allPool.find((s) => canUseSlot(s) && s.tag === meta.pref) ||
      primaryPool.find((s) => canUseSlot(s)) ||
      allPool.find((s) => canUseSlot(s));

    if (st) {
      usedKeys.add(st.key);
      usedGroupCount.set(st.groupKey, (usedGroupCount.get(st.groupKey) || 0) + 1);
      nextAgents[id] = {
        id,
        u: st.u,
        v: st.v,
        z: st.z || 0,
        walkOriginU: st.walkU,
        walkOriginV: st.walkV,
        pose: st.pose,
        facing: st.facing,
        status: st.status,
        activity: st.activity,
        bubble: st.bubble,
        stationKey: st.key,
        groupKey: st.groupKey,
        chairSlot: st.chairSlot,
        arrivedAt: ++seqCounter.current,
        path: [],
        walkPhase: idx * 1.1,
        targetStation: null,
      };
    } else {
      const r = rooms[idx % rooms.length];
      const fallback =
        findFreeWalkableSpotNear(
          rooms,
          activeAgentIds,
          nextAgents,
          r.ru * ROOM_S + 2.85,
          r.rv * ROOM_S + 3.15,
          [id],
        ) || { u: r.ru * ROOM_S + 2.75, v: r.rv * ROOM_S + 2.75 };
      nextAgents[id] = {
        id,
        u: fallback.u,
        v: fallback.v,
        z: 0,
        walkOriginU: fallback.u,
        walkOriginV: fallback.v,
        pose: 'stand_mug',
        facing: idx % 2 ? 'SW' : 'SE',
        status: 'READY',
        activity: 'Standing by in walkway',
        bubble: null,
        stationKey: null,
        groupKey: null,
        chairSlot: null,
        arrivedAt: ++seqCounter.current,
        path: [],
        walkPhase: 0,
        targetStation: null,
      };
    }
  });

  // SAFETY: every activeAgentId entry in the squad array is populated in nextAgents above.
  return nextAgents as Record<AgentId, AgentRuntimeState>;
}

export function getAgentWalkSpeed(_loadout?: AgentLoadout): number {
  return 3.2;
}

function sendAgentToStationMut(
  rooms: RoomModuleInstance[],
  agents: Record<AgentId, AgentRuntimeState>,
  agentId: AgentId,
  station: StationSlot,
  seqCounter: { current: number },
  isAdjustment: boolean = false,
  extraObstacles?: readonly WorldObstacleRect[],
): boolean {
  const ag = agents[agentId];
  if (!ag || !station) return false;

  const startU = ag.path && ag.path.length > 0 ? ag.u : (ag.walkOriginU ?? ag.u);
  const startV = ag.path && ag.path.length > 0 ? ag.v : (ag.walkOriginV ?? ag.v);
  const distToWalk = Math.hypot(station.walkU - startU, station.walkV - startV);

  if (ag.stationKey === station.key && (!ag.path || ag.path.length === 0) && distToWalk < 0.05) {
    ag.pose = station.pose;
    ag.facing = station.facing;
    ag.status = station.status;
    ag.activity = station.activity;
    ag.bubble = station.bubble;
    return true;
  }

  const path = computeAStarPath(rooms, startU, startV, station.walkU, station.walkV, extraObstacles);
  if (!path.length) return false;

  ag.u = startU;
  ag.v = startV;
  ag.z = 0;
  ag.chairSlot = null;
  ag.stationKey = station.key;
  ag.groupKey = station.groupKey || null;
  ag.targetStation = station;
  ag.arrivedAt = isAdjustment ? ag.arrivedAt || ++seqCounter.current : ++seqCounter.current;
  ag.path = path;
  ag.status = isAdjustment ? 'ADJUSTING' : 'WALKING';
  ag.activity = isAdjustment
    ? `Making room — ${station.activity.toLowerCase()}`
    : `Walking to ${station.activity.replace(/^[A-Za-z-]+ing (at |on |in |beside )?/, '')}`;
  ag.bubble = null;
  return true;
}

export function sendAgentToFloorPointMut(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Record<AgentId, AgentRuntimeState>,
  agentId: AgentId,
  targetU: number,
  targetV: number,
  seqCounter: { current: number },
  isInternalAdjust: boolean = false,
  extraObstacles?: readonly WorldObstacleRect[],
): { moved: boolean; adjustedOtherName: string | null; goal: WorldUV | null } {
  const ag = agents[agentId];
  if (!ag) return { moved: false, adjustedOtherName: null, goal: null };
  let goal = findNearestWalkableUV(rooms, targetU, targetV, extraObstacles);
  if (!goal) return { moved: false, adjustedOtherName: null, goal: null };

  let adjustedOtherName: string | null = null;
  let faceTargetUV: WorldUV | null = null;

  if (!isInternalAdjust) {
    const nearbyId = activeAgentIds.find((oid) => {
      if (oid === agentId || !agents[oid]) return false;
      const pos = getAgentEffectiveUV(agents[oid]);
      return Math.hypot(pos.u - goal!.u, pos.v - goal!.v) < MIN_PERSONAL_DIST;
    });

    if (nearbyId) {
      const otherAg = agents[nearbyId];
      const otherPos = getAgentEffectiveUV(otherAg);
      const otherIsSeated =
        (!otherAg.targetStation && (otherAg.pose === 'sit_desk' || otherAg.pose === 'sit_sofa')) ||
        (otherAg.targetStation &&
          (otherAg.targetStation.pose === 'sit_desk' || otherAg.targetStation.pose === 'sit_sofa'));

      if (!otherIsSeated) {
        let du = otherPos.u - goal.u;
        let dv = otherPos.v - goal.v;
        const len = Math.hypot(du, dv);
        if (len < 0.05) {
          du = 0;
          dv = 1;
        } else {
          du /= len;
          dv /= len;
        }

        const otherNudge = findFreeWalkableSpotNear(
          rooms,
          activeAgentIds,
          agents,
          otherPos.u + du * 0.46,
          otherPos.v + dv * 0.46,
          [nearbyId, agentId],
          extraObstacles,
        );
        const myGoal = findFreeWalkableSpotNear(
          rooms,
          activeAgentIds,
          agents,
          otherPos.u - du * 0.46,
          otherPos.v - dv * 0.46,
          [agentId, nearbyId],
          extraObstacles,
        );

        if (otherNudge && myGoal) {
          const otherStartU =
            otherAg.path && otherAg.path.length > 0 ? otherAg.u : (otherAg.walkOriginU ?? otherAg.u);
          const otherStartV =
            otherAg.path && otherAg.path.length > 0 ? otherAg.v : (otherAg.walkOriginV ?? otherAg.v);
          const otherPath = computeAStarPath(
            rooms,
            otherStartU,
            otherStartV,
            otherNudge.u,
            otherNudge.v,
            extraObstacles,
          );
          if (otherPath.length) {
            otherAg.u = otherStartU;
            otherAg.v = otherStartV;
            otherAg.z = 0;
            otherAg.chairSlot = null;
            otherAg.stationKey = null;
            otherAg.groupKey = null;
            otherAg.targetStation = {
              u: otherNudge.u,
              v: otherNudge.v,
              z: 0,
              walkU: otherNudge.u,
              walkV: otherNudge.v,
              pose: otherAg.pose === 'stand_tablet' ? 'stand_tablet' : 'stand_mug',
              facing: facingFromDelta(myGoal.u - otherNudge.u, myGoal.v - otherNudge.v),
              chairSlot: null,
              status: 'CHATTING',
              activity: `Chatting with ${AGENT_ROSTER[agentId].name}`,
              bubble: 'dots',
            };
            otherAg.path = otherPath;
            otherAg.status = 'ADJUSTING';
            adjustedOtherName = AGENT_ROSTER[nearbyId].name;
          }
          goal = myGoal;
          faceTargetUV = otherNudge;
        } else {
          goal =
            findFreeWalkableSpotNear(
              rooms,
              activeAgentIds,
              agents,
              goal.u,
              goal.v,
              [agentId],
              extraObstacles,
            ) || goal;
        }
      } else {
        goal =
          findFreeWalkableSpotNear(
            rooms,
            activeAgentIds,
            agents,
            goal.u,
            goal.v,
            [agentId],
            extraObstacles,
          ) || goal;
      }
    }
  }

  const startU = ag.path && ag.path.length > 0 ? ag.u : (ag.walkOriginU ?? ag.u);
  const startV = ag.path && ag.path.length > 0 ? ag.v : (ag.walkOriginV ?? ag.v);
  const path = computeAStarPath(rooms, startU, startV, goal.u, goal.v, extraObstacles);
  if (!path.length) return { moved: false, adjustedOtherName: null, goal: null };

  ag.u = startU;
  ag.v = startV;
  ag.z = 0;
  ag.chairSlot = null;
  ag.stationKey = null;
  ag.groupKey = null;
  ag.arrivedAt = ++seqCounter.current;
  ag.targetStation = {
    u: goal.u,
    v: goal.v,
    z: 0,
    walkU: goal.u,
    walkV: goal.v,
    pose: AGENT_ROSTER[agentId].pref === 'tablet' ? 'stand_tablet' : 'stand_mug',
    facing: faceTargetUV
      ? facingFromDelta(faceTargetUV.u - goal.u, faceTargetUV.v - goal.v)
      : facingFromDelta(goal.u - startU, goal.v - startV),
    chairSlot: null,
    status: adjustedOtherName ? 'CHATTING' : 'READY',
    activity: adjustedOtherName ? `Chatting with ${adjustedOtherName}` : 'Patrolling room floor',
    bubble: adjustedOtherName ? 'dots' : null,
  };
  ag.path = path;
  ag.status = 'WALKING';
  ag.activity = 'Walking across office...';
  ag.bubble = null;
  return { moved: true, adjustedOtherName, goal };
}

function relocateEvictedAgentMut(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Record<AgentId, AgentRuntimeState>,
  evictedId: AgentId,
  preferRu: number,
  preferRv: number,
  excludeGroupKeys: string[],
  seqCounter: { current: number },
  extraObstacles?: readonly WorldObstacleRect[],
): void {
  const ag = agents[evictedId];
  if (!ag) return;

  const occupiedKeys = new Set(
    activeAgentIds
      .filter((id) => id !== evictedId && agents[id])
      .map((id) => agents[id].stationKey)
      .filter((key): key is string => Boolean(key)),
  );

  const candidates: StationSlot[] = [];
  for (const g of collectStationGroups(rooms)) {
    if (excludeGroupKeys.includes(g.groupKey)) continue;
    const slots =
      g.archetype === 'seat_with_partners'
        ? [g.primarySeat, ...g.partnerSlots]
        : g.archetype === 'sofa2'
          ? [...g.cushions, g.sideSlot]
          : g.multiSlots;
    for (const s of slots) {
      if (
        !occupiedKeys.has(s.key) &&
        isSpotClearOfOtherAgents(activeAgentIds, agents, s.u, s.v, [evictedId], 0.65)
      ) {
        candidates.push(s);
      }
    }
  }

  if (candidates.length) {
    candidates.sort((a, b) => {
      const aSame = a.ru === preferRu && a.rv === preferRv ? 0 : 1;
      const bSame = b.ru === preferRu && b.rv === preferRv ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return Math.hypot(a.walkU - ag.u, a.walkV - ag.v) - Math.hypot(b.walkU - ag.u, b.walkV - ag.v);
    });
    sendAgentToStationMut(rooms, agents, evictedId, candidates[0], seqCounter, true, extraObstacles);
    return;
  }

  const freePt = findFreeWalkableSpotNear(
    rooms,
    activeAgentIds,
    agents,
    preferRu * ROOM_S + 3.0,
    preferRv * ROOM_S + 3.0,
    [evictedId],
    extraObstacles,
  );
  if (freePt) {
    sendAgentToFloorPointMut(
      rooms,
      activeAgentIds,
      agents,
      evictedId,
      freePt.u,
      freePt.v,
      seqCounter,
      true,
      extraObstacles,
    );
  }
}

export function coordinateGroupArrivalMut(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Record<AgentId, AgentRuntimeState>,
  agentId: AgentId,
  group: StationGroup,
  seqCounter: { current: number },
  opts: {
    clickU?: number;
    clickV?: number;
    agentLoadouts?: Record<AgentId, AgentLoadout>;
    preferPartnerSlot?: boolean;
    extraObstacles?: readonly WorldObstacleRect[];
  } = {},
): { moved: boolean; adjustedNames: string[]; targetActivity?: string } {
  const ag = agents[agentId];
  if (!ag || !group) return { moved: false, adjustedNames: [] };

  const obs = opts.extraObstacles;
  const adjustedNames: string[] = [];
  const othersInGroup = activeAgentIds
    .filter((id) => id !== agentId && agents[id] && agents[id].groupKey === group.groupKey)
    .sort((a, b) => (agents[a].arrivedAt || 0) - (agents[b].arrivedAt || 0));

  if (group.archetype === 'formation') {
    if (othersInGroup.length === 0) {
      sendAgentToStationMut(rooms, agents, agentId, group.soloSlot, seqCounter, false, obs);
      return { moved: true, adjustedNames, targetActivity: group.soloSlot.activity };
    }

    const slots = group.multiSlots;
    if (othersInGroup.length === 1) {
      const otherId = othersInGroup[0];
      const otherAg = agents[otherId];
      if (otherAg.stationKey === slots[0].key) {
        otherAg.bubble = otherAg.bubble || 'dots';
        sendAgentToStationMut(rooms, agents, agentId, slots[1], seqCounter, false, obs);
      } else if (otherAg.stationKey === slots[1].key) {
        otherAg.bubble = otherAg.bubble || 'dots';
        sendAgentToStationMut(rooms, agents, agentId, slots[0], seqCounter, false, obs);
      } else {
        sendAgentToStationMut(rooms, agents, otherId, slots[0], seqCounter, true, obs);
        adjustedNames.push(AGENT_ROSTER[otherId].name);
        sendAgentToStationMut(rooms, agents, agentId, slots[1], seqCounter, false, obs);
      }
      return { moved: true, adjustedNames, targetActivity: slots[1].activity };
    }

    for (const oid of othersInGroup) {
      const oAg = agents[oid];
      if (oAg.stationKey === group.soloSlot.key) {
        const taken = new Set(othersInGroup.map((x) => agents[x].stationKey));
        const openS = slots.find((s) => !taken.has(s.key));
        if (openS) {
          sendAgentToStationMut(rooms, agents, oid, openS, seqCounter, true, obs);
          adjustedNames.push(AGENT_ROSTER[oid].name);
        }
      }
    }

    const takenNow = new Set(othersInGroup.map((x) => agents[x].stationKey));
    const freeSlot = slots.find((s) => !takenNow.has(s.key));
    if (freeSlot) {
      sendAgentToStationMut(rooms, agents, agentId, freeSlot, seqCounter, false, obs);
      return { moved: true, adjustedNames, targetActivity: freeSlot.activity };
    }

    const evictedId = othersInGroup[0];
    const vacatedKey = agents[evictedId].stationKey;
    const vacatedSlot = slots.find((s) => s.key === vacatedKey) || slots[0];
    relocateEvictedAgentMut(rooms, activeAgentIds, agents, evictedId, group.ru, group.rv, [group.groupKey], seqCounter, obs);
    adjustedNames.push(AGENT_ROSTER[evictedId].name);
    sendAgentToStationMut(rooms, agents, agentId, vacatedSlot, seqCounter, false, obs);
    return { moved: true, adjustedNames, targetActivity: vacatedSlot.activity };
  }

  if (group.archetype === 'sofa2') {
    const [c1, c2] = group.cushions;
    const seatedOthers = othersInGroup.filter((oid) => {
      const sk = agents[oid].stationKey;
      return sk === c1.key || sk === c2.key;
    });

    let preferredCushion = c1;
    if (opts.clickV !== undefined) {
      const seamV = group.ru !== undefined ? group.rv * ROOM_S + 1.76 : group.centerV;
      preferredCushion = opts.clickV >= seamV ? c2 : c1;
    }

    if (seatedOthers.length === 0) {
      sendAgentToStationMut(rooms, agents, agentId, preferredCushion, seqCounter, false, obs);
      return { moved: true, adjustedNames, targetActivity: preferredCushion.activity };
    }

    if (seatedOthers.length === 1) {
      const sitterId = seatedOthers[0];
      const sitterAg = agents[sitterId];
      const otherCushion = sitterAg.stationKey === c1.key ? c2 : c1;

      if (opts.clickV !== undefined && preferredCushion.key === sitterAg.stationKey) {
        sendAgentToStationMut(rooms, agents, sitterId, otherCushion, seqCounter, true, obs);
        adjustedNames.push(AGENT_ROSTER[sitterId].name);
        sendAgentToStationMut(rooms, agents, agentId, preferredCushion, seqCounter, false, obs);
        return { moved: true, adjustedNames, targetActivity: preferredCushion.activity };
      }

      sitterAg.bubble = sitterAg.bubble || 'dots';
      sendAgentToStationMut(rooms, agents, agentId, otherCushion, seqCounter, false, obs);
      return { moved: true, adjustedNames, targetActivity: otherCushion.activity };
    }

    const evictedId = seatedOthers[0];
    const vacatedCushion = agents[evictedId].stationKey === c1.key ? c1 : c2;
    const sideHolderId = othersInGroup.find((oid) => agents[oid].stationKey === group.sideSlot.key);
    if (sideHolderId) {
      relocateEvictedAgentMut(rooms, activeAgentIds, agents, sideHolderId, group.ru, group.rv, [group.groupKey], seqCounter, obs);
    }
    sendAgentToStationMut(rooms, agents, evictedId, group.sideSlot, seqCounter, true, obs);
    adjustedNames.push(AGENT_ROSTER[evictedId].name);
    sendAgentToStationMut(rooms, agents, agentId, vacatedCushion, seqCounter, false, obs);
    return { moved: true, adjustedNames, targetActivity: vacatedCushion.activity };
  }

  if (group.archetype === 'seat_with_partners') {
    const seatHolderId = othersInGroup.find((oid) => agents[oid].stationKey === group.primarySeat.key);
    if (!seatHolderId) {
      sendAgentToStationMut(rooms, agents, agentId, group.primarySeat, seqCounter, false, obs);
      return { moved: true, adjustedNames, targetActivity: group.primarySeat.activity };
    }

    const takenPartners = new Set(othersInGroup.map((oid) => agents[oid].stationKey));
    let freePartner = group.partnerSlots.find((s) => !takenPartners.has(s.key));
    if (!freePartner) {
      const oldestPartnerId = othersInGroup.find((oid) => oid !== seatHolderId);
      if (oldestPartnerId) {
        const freedKey = agents[oldestPartnerId].stationKey;
        freePartner = group.partnerSlots.find((s) => s.key === freedKey) || group.partnerSlots[0];
        relocateEvictedAgentMut(rooms, activeAgentIds, agents, oldestPartnerId, group.ru, group.rv, [group.groupKey], seqCounter, obs);
        if (opts.preferPartnerSlot || opts.agentLoadouts?.[agentId]?.role === 'auditor') {
          adjustedNames.push(AGENT_ROSTER[oldestPartnerId].name);
        }
      } else {
        freePartner = group.partnerSlots[0];
      }
    }

    const arrivingRole = opts.agentLoadouts?.[agentId]?.role;
    const holderRole = opts.agentLoadouts?.[seatHolderId]?.role;
    const routeAsAuditorPartner =
      arrivingRole === 'auditor' && holderRole !== 'auditor';

    if (routeAsAuditorPartner || opts.preferPartnerSlot) {
      const partnerTarget: StationSlot = routeAsAuditorPartner
        ? {
            ...freePartner,
            pose: 'stand_tablet',
            status: 'QA SCANNING',
            activity: `Scanning ${AGENT_ROSTER[seatHolderId].name}'s screen for QA verification`,
            bubble: null,
          }
        : freePartner;
      sendAgentToStationMut(rooms, agents, agentId, partnerTarget, seqCounter, false, obs);
      return { moved: true, adjustedNames, targetActivity: partnerTarget.activity };
    }

    sendAgentToStationMut(rooms, agents, seatHolderId, freePartner, seqCounter, true, obs);
    adjustedNames.push(AGENT_ROSTER[seatHolderId].name);
    sendAgentToStationMut(rooms, agents, agentId, group.primarySeat, seqCounter, false, obs);
    return { moved: true, adjustedNames, targetActivity: group.primarySeat.activity };
  }

  return { moved: false, adjustedNames: [] };
}
