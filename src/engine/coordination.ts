import { AGENT_ROSTER, evaluateSynergiesForLoadout } from './catalog';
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
  AgentPose,
  AgentRuntimeState,
  BubbleKind,
  Facing,
  RoomModuleInstance,
  StationGroup,
  StationSlot,
  WorldUV,
} from './types';

export const MIN_PERSONAL_DIST = 0.76;

function mkSlot(
  groupKey: string,
  tag: string,
  ru: number,
  rv: number,
  subKey: string,
  key: string,
  u: number,
  v: number,
  walkU: number,
  walkV: number,
  pose: AgentPose,
  facing: Facing,
  chairSlot: string | null,
  status: string,
  activity: string,
  bubble: BubbleKind = null,
): StationSlot {
  return {
    groupKey,
    tag,
    ru,
    rv,
    subKey,
    key,
    u,
    v,
    z: 0,
    walkU,
    walkV,
    pose,
    facing,
    chairSlot,
    status,
    activity,
    bubble,
  };
}

export function collectStationGroups(rooms: RoomModuleInstance[]): StationGroup[] {
  const groups: StationGroup[] = [];

  for (const { ru, rv, kind } of rooms) {
    const u0 = ru * ROOM_S;
    const v0 = rv * ROOM_S;
    const rk = `${ru}_${rv}`;

    if (kind === 'cmd') {
      const gk = `${rk}_cmd_grp`;
      groups.push({
        groupKey: gk,
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'cmd',
        ru,
        rv,
        centerU: u0 + 2.1,
        centerV: v0 + 2.1,
        primarySeat: mkSlot(gk, 'desk', ru, rv, 'cmd', `${rk}_cmd_desk`, u0 + 2.1, v0 + 2.1, u0 + 2.75, v0 + 2.75, 'sit_desk', 'NW', `${rk}_cmd`, 'WORKING', 'Coordinating at Command Desk', null),
        partnerSlots: [
          mkSlot(gk, 'tablet', ru, rv, 'cmd', `${rk}_cmd_collab1`, u0 + 3.25, v0 + 2.15, u0 + 3.25, v0 + 2.15, 'stand_tablet', 'NW', null, 'PAIRING', 'Co-reviewing at Command Desk', 'dots'),
          mkSlot(gk, 'tablet', ru, rv, 'cmd', `${rk}_cmd_collab2`, u0 + 2.15, v0 + 3.25, u0 + 2.15, v0 + 3.25, 'point_back', 'NE', null, 'SYNCING', 'Discussing metrics at Command Desk', 'bulb'),
        ],
      });
    } else if (kind === 'collab') {
      const gk1 = `${rk}_col1_grp`;
      groups.push({
        groupKey: gk1,
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'col1',
        ru,
        rv,
        centerU: u0 + 1.92,
        centerV: v0 + 1.9,
        primarySeat: mkSlot(gk1, 'desk', ru, rv, 'col1', `${rk}_col_desk1`, u0 + 1.92, v0 + 1.9, u0 + 2.35, v0 + 2.35, 'sit_desk', 'NE', `${rk}_col1`, 'WORKING', 'Shipping features at Dev Desk A', null),
        partnerSlots: [
          mkSlot(gk1, 'tablet', ru, rv, 'col1', `${rk}_col1_partner`, u0 + 2.28, v0 + 2.92, u0 + 2.28, v0 + 2.92, 'stand_tablet', 'NE', null, 'PAIRING', 'Pair-programming at Dev Desk A', 'dots'),
        ],
      });

      const gk2 = `${rk}_col2_grp`;
      groups.push({
        groupKey: gk2,
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'col2',
        ru,
        rv,
        centerU: u0 + 4.48,
        centerV: v0 + 1.9,
        primarySeat: mkSlot(gk2, 'desk', ru, rv, 'col2', `${rk}_col_desk2`, u0 + 4.48, v0 + 1.9, u0 + 4.78, v0 + 2.45, 'sit_desk', 'NE', `${rk}_col2`, 'WORKING', 'Prototyping at Dev Desk B', null),
        partnerSlots: [
          mkSlot(gk2, 'tablet', ru, rv, 'col2', `${rk}_col2_partner`, u0 + 4.72, v0 + 3.02, u0 + 4.72, v0 + 3.02, 'stand_mug', 'NE', null, 'PAIRING', 'Reviewing code at Dev Desk B', 'bulb'),
        ],
      });
    } else if (kind === 'pitch') {
      const gkBoard = `${rk}_board_grp`;
      groups.push({
        groupKey: gkBoard,
        archetype: 'formation',
        tag: 'board',
        subKey: 'board',
        ru,
        rv,
        centerU: u0 + 1.68,
        centerV: v0 + 1.52,
        soloSlot: mkSlot(gkBoard, 'board', ru, rv, 'board', `${rk}_board_solo`, u0 + 1.68, v0 + 1.52, u0 + 1.68, v0 + 1.52, 'point_back', 'NW', null, 'PRESENTING', 'Presenting funnel on Pitch Board', 'bulb'),
        multiSlots: [
          mkSlot(gkBoard, 'board', ru, rv, 'board', `${rk}_board_left`, u0 + 1.08, v0 + 1.48, u0 + 1.08, v0 + 1.48, 'point_back', 'NW', null, 'CO-PRESENTING', 'Co-presenting on Pitch Board', 'bulb'),
          mkSlot(gkBoard, 'board', ru, rv, 'board', `${rk}_board_right`, u0 + 2.26, v0 + 1.58, u0 + 2.26, v0 + 1.58, 'stand_tablet', 'NW', null, 'DISCUSSING', 'Discussing charts at Pitch Board', 'dots'),
          mkSlot(gkBoard, 'board', ru, rv, 'board', `${rk}_board_third`, u0 + 1.52, v0 + 2.18, u0 + 1.52, v0 + 2.18, 'stand_mug', 'NW', null, 'REVIEWING', 'Reviewing slides at Pitch Board', 'dots'),
        ],
      });

      const gkHolo = `${rk}_holo_grp`;
      const holoSlots: StationSlot[] = [
        mkSlot(gkHolo, 'holo', ru, rv, 'holo', `${rk}_holo_ne`, u0 + 1.98, v0 + 3.35, u0 + 1.98, v0 + 3.35, 'stand_tablet', 'SE', null, 'STRATEGY', 'Reviewing projections at Holo-Table', null),
        mkSlot(gkHolo, 'holo', ru, rv, 'holo', `${rk}_holo_sw`, u0 + 4.72, v0 + 3.35, u0 + 4.72, v0 + 3.35, 'point_back', 'NW', null, 'STRATEGY', 'Discussing roadmap at Holo-Table', 'dots'),
        mkSlot(gkHolo, 'holo', ru, rv, 'holo', `${rk}_holo_nw`, u0 + 3.35, v0 + 1.98, u0 + 3.35, v0 + 1.98, 'stand_mug', 'SW', null, 'STRATEGY', 'Syncing KPIs around Holo-Table', null),
        mkSlot(gkHolo, 'holo', ru, rv, 'holo', `${rk}_holo_se`, u0 + 3.35, v0 + 4.72, u0 + 3.35, v0 + 4.72, 'point_back', 'NE', null, 'STRATEGY', 'Planning sprint at Holo-Table', 'bulb'),
      ];
      groups.push({
        groupKey: gkHolo,
        archetype: 'formation',
        tag: 'holo',
        subKey: 'holo',
        ru,
        rv,
        centerU: u0 + 3.35,
        centerV: v0 + 3.35,
        soloSlot: holoSlots[0],
        multiSlots: holoSlots,
      });
    } else if (kind === 'lounge') {
      const gkSofa = `${rk}_sofa_grp`;
      groups.push({
        groupKey: gkSofa,
        archetype: 'sofa2',
        tag: 'sofa',
        subKey: 'lounge_sofa',
        ru,
        rv,
        centerU: u0 + 1.77,
        centerV: v0 + 1.76,
        cushions: [
          mkSlot(gkSofa, 'sofa', ru, rv, 'lounge_sofa', `${rk}_sofa1`, u0 + 1.77, v0 + 1.35, u0 + 2.08, v0 + 1.35, 'sit_sofa', 'SW', null, 'LOUNGING', 'Recharging on Lounge Sofa', 'coffee'),
          mkSlot(gkSofa, 'sofa', ru, rv, 'lounge_sofa', `${rk}_sofa2`, u0 + 1.77, v0 + 2.18, u0 + 2.08, v0 + 2.18, 'sit_sofa', 'SW', null, 'CHATTING', 'Brainstorming on Lounge Sofa', 'dots'),
        ],
        sideSlot: mkSlot(gkSofa, 'sofa_side', ru, rv, 'lounge_sofa', `${rk}_sofa_chat`, u0 + 2.88, v0 + 1.8, u0 + 2.88, v0 + 1.8, 'stand_mug', 'NE', null, 'CHATTING', 'Chatting beside Lounge Sofa', 'dots'),
      });

      const gkCoffee = `${rk}_coffee_grp`;
      groups.push({
        groupKey: gkCoffee,
        archetype: 'formation',
        tag: 'coffee',
        subKey: 'coffee',
        ru,
        rv,
        centerU: u0 + 2.12,
        centerV: v0 + 4.25,
        soloSlot: mkSlot(gkCoffee, 'coffee', ru, rv, 'coffee', `${rk}_coffee_solo`, u0 + 2.12, v0 + 4.25, u0 + 2.12, v0 + 4.25, 'stand_mug', 'SW', null, 'COFFEE BREAK', 'Enjoying fresh hot espresso', 'coffee'),
        multiSlots: [
          mkSlot(gkCoffee, 'coffee', ru, rv, 'coffee', `${rk}_coffee_side`, u0 + 2.72, v0 + 3.68, u0 + 2.72, v0 + 3.68, 'stand_mug', 'SE', null, 'COFFEE CHAT', 'Sipping espresso & chatting', 'coffee'),
          mkSlot(gkCoffee, 'coffee', ru, rv, 'coffee', `${rk}_coffee_counter`, u0 + 2.08, v0 + 4.48, u0 + 2.08, v0 + 4.48, 'stand_mug', 'SW', null, 'BREWING', 'Pouring fresh espresso at cart', 'coffee'),
          mkSlot(gkCoffee, 'coffee', ru, rv, 'coffee', `${rk}_coffee_third`, u0 + 3.12, v0 + 4.35, u0 + 3.12, v0 + 4.35, 'stand_mug', 'NE', null, 'COFFEE CHAT', 'Catching up on coffee break', 'dots'),
        ],
      });
    } else if (kind === 'maker') {
      const gkArcade = `${rk}_arcade_grp`;
      groups.push({
        groupKey: gkArcade,
        archetype: 'formation',
        tag: 'arcade',
        subKey: 'arcade',
        ru,
        rv,
        centerU: u0 + 1.98,
        centerV: v0 + 3.05,
        soloSlot: mkSlot(gkArcade, 'arcade', ru, rv, 'arcade', `${rk}_arcade_solo`, u0 + 1.98, v0 + 3.05, u0 + 1.98, v0 + 3.05, 'stand_gamepad', 'SE', null, 'PLAYTESTING', 'Playtesting NEUET Arcade stage', 'dots'),
        multiSlots: [
          mkSlot(gkArcade, 'arcade', ru, rv, 'arcade', `${rk}_arcade_p1`, u0 + 1.95, v0 + 2.6, u0 + 1.95, v0 + 2.6, 'stand_gamepad', 'SE', null, 'CO-OP P1', 'Playing 2P co-op on NEUET Arcade', 'dots'),
          mkSlot(gkArcade, 'arcade', ru, rv, 'arcade', `${rk}_arcade_p2`, u0 + 2.25, v0 + 3.52, u0 + 2.25, v0 + 3.52, 'stand_gamepad', 'NW', null, 'CO-OP P2', 'Challenging high score on Arcade', 'bulb'),
        ],
      });

      const gkSnack = `${rk}_snack_grp`;
      groups.push({
        groupKey: gkSnack,
        archetype: 'formation',
        tag: 'snack',
        subKey: 'snack',
        ru,
        rv,
        centerU: u0 + 1.85,
        centerV: v0 + 1.35,
        soloSlot: mkSlot(gkSnack, 'snack', ru, rv, 'snack', `${rk}_snack_solo`, u0 + 1.85, v0 + 1.35, u0 + 1.85, v0 + 1.35, 'stand_mug', 'SW', null, 'SNACK BREAK', 'Grabbing treats at Snack Rack', null),
        multiSlots: [
          mkSlot(gkSnack, 'snack', ru, rv, 'snack', `${rk}_snack_p1`, u0 + 1.82, v0 + 1.08, u0 + 1.82, v0 + 1.08, 'stand_mug', 'SW', null, 'SNACK BREAK', 'Sharing snacks in Supply Room', 'dots'),
          mkSlot(gkSnack, 'snack', ru, rv, 'snack', `${rk}_snack_p2`, u0 + 2.45, v0 + 1.65, u0 + 2.45, v0 + 1.65, 'stand_mug', 'NE', null, 'SNACK BREAK', 'Chatting by Snack Rack', null),
        ],
      });
    } else if (kind === 'focus') {
      const gkExec = `${rk}_exec_grp`;
      groups.push({
        groupKey: gkExec,
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'exec',
        ru,
        rv,
        centerU: u0 + 1.98,
        centerV: v0 + 1.97,
        primarySeat: mkSlot(gkExec, 'desk', ru, rv, 'exec', `${rk}_exec_desk`, u0 + 1.98, v0 + 1.97, u0 + 2.45, v0 + 2.35, 'sit_desk', 'NE', `${rk}_exec`, 'REVIEWING', 'Signing briefs in Focus Suite', null),
        partnerSlots: [
          mkSlot(gkExec, 'tablet', ru, rv, 'exec', `${rk}_exec_partner`, u0 + 2.55, v0 + 2.65, u0 + 2.55, v0 + 2.65, 'stand_tablet', 'NE', null, 'BRIEFING', 'Reviewing executive brief together', 'dots'),
        ],
      });

      const gkChair = `${rk}_focus_chair_grp`;
      groups.push({
        groupKey: gkChair,
        archetype: 'seat_with_partners',
        tag: 'sofa',
        subKey: 'focus_chair',
        ru,
        rv,
        centerU: u0 + 1.87,
        centerV: v0 + 4.3,
        primarySeat: mkSlot(gkChair, 'sofa', ru, rv, 'focus_chair', `${rk}_focus_chair`, u0 + 1.87, v0 + 4.3, u0 + 2.15, v0 + 4.3, 'sit_sofa', 'SW', null, 'DEEP FOCUS', 'Deep reading in Focus Suite', 'bulb'),
        partnerSlots: [
          mkSlot(gkChair, 'sofa_side', ru, rv, 'focus_chair', `${rk}_focus_rug`, u0 + 2.98, v0 + 3.85, u0 + 2.98, v0 + 3.85, 'stand_mug', 'NE', null, 'CHATTING', 'Discussing notes in Focus Suite', 'dots'),
        ],
      });
    }
  }

  return groups;
}

export function getAgentEffectiveUV(ag: AgentRuntimeState): WorldUV {
  if (ag.targetStation) {
    return { u: ag.targetStation.u, v: ag.targetStation.v };
  }
  return { u: ag.u, v: ag.v };
}

export function isSpotClearOfOtherAgents(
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

export function findFreeWalkableSpotNear(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Partial<Record<AgentId, AgentRuntimeState>>,
  targetU: number,
  targetV: number,
  excludeIds: AgentId[] = [],
): WorldUV | null {
  if (
    isPointWalkable(rooms, targetU, targetV) &&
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
        isPointWalkable(rooms, cu, cv) &&
        isSpotClearOfOtherAgents(activeAgentIds, agents, cu, cv, excludeIds)
      ) {
        return { u: cu, v: cv };
      }
    }
  }
  return findNearestWalkableUV(rooms, targetU, targetV);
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

  return nextAgents as Record<AgentId, AgentRuntimeState>;
}

export function getAgentWalkSpeed(loadout: AgentLoadout): number {
  const syns = evaluateSynergiesForLoadout(loadout);
  if (syns.some((s) => s.id === 'overclocked_hacker')) return 4.5;
  if (syns.some((s) => s.id === 'chaos_qa')) return 4.3;
  if (loadout.relic === 'espresso' || loadout.relic === 'energy_soda') return 3.9;
  return 3.2;
}

export function sendAgentToStationMut(
  rooms: RoomModuleInstance[],
  agents: Record<AgentId, AgentRuntimeState>,
  agentId: AgentId,
  station: StationSlot,
  seqCounter: { current: number },
  isAdjustment: boolean = false,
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

  const path = computeAStarPath(rooms, startU, startV, station.walkU, station.walkV);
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
): { moved: boolean; adjustedOtherName: string | null; goal: WorldUV | null } {
  const ag = agents[agentId];
  if (!ag) return { moved: false, adjustedOtherName: null, goal: null };
  let goal = findNearestWalkableUV(rooms, targetU, targetV);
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
        );
        const myGoal = findFreeWalkableSpotNear(
          rooms,
          activeAgentIds,
          agents,
          otherPos.u - du * 0.46,
          otherPos.v - dv * 0.46,
          [agentId, nearbyId],
        );

        if (otherNudge && myGoal) {
          const otherStartU =
            otherAg.path && otherAg.path.length > 0 ? otherAg.u : (otherAg.walkOriginU ?? otherAg.u);
          const otherStartV =
            otherAg.path && otherAg.path.length > 0 ? otherAg.v : (otherAg.walkOriginV ?? otherAg.v);
          const otherPath = computeAStarPath(rooms, otherStartU, otherStartV, otherNudge.u, otherNudge.v);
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
          goal = findFreeWalkableSpotNear(rooms, activeAgentIds, agents, goal.u, goal.v, [agentId]) || goal;
        }
      } else {
        goal = findFreeWalkableSpotNear(rooms, activeAgentIds, agents, goal.u, goal.v, [agentId]) || goal;
      }
    }
  }

  const startU = ag.path && ag.path.length > 0 ? ag.u : (ag.walkOriginU ?? ag.u);
  const startV = ag.path && ag.path.length > 0 ? ag.v : (ag.walkOriginV ?? ag.v);
  const path = computeAStarPath(rooms, startU, startV, goal.u, goal.v);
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

export function relocateEvictedAgentMut(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Record<AgentId, AgentRuntimeState>,
  evictedId: AgentId,
  preferRu: number,
  preferRv: number,
  excludeGroupKeys: string[],
  seqCounter: { current: number },
): void {
  const ag = agents[evictedId];
  if (!ag) return;

  const occupiedKeys = new Set(
    activeAgentIds
      .filter((id) => id !== evictedId && agents[id])
      .map((id) => agents[id].stationKey)
      .filter(Boolean) as string[],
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
    sendAgentToStationMut(rooms, agents, evictedId, candidates[0], seqCounter, true);
    return;
  }

  const freePt = findFreeWalkableSpotNear(
    rooms,
    activeAgentIds,
    agents,
    preferRu * ROOM_S + 3.0,
    preferRv * ROOM_S + 3.0,
    [evictedId],
  );
  if (freePt) {
    sendAgentToFloorPointMut(rooms, activeAgentIds, agents, evictedId, freePt.u, freePt.v, seqCounter, true);
  }
}

export function coordinateGroupArrivalMut(
  rooms: RoomModuleInstance[],
  activeAgentIds: AgentId[],
  agents: Record<AgentId, AgentRuntimeState>,
  agentId: AgentId,
  group: StationGroup,
  seqCounter: { current: number },
  opts: { clickU?: number; clickV?: number } = {},
): { moved: boolean; adjustedNames: string[]; targetActivity?: string } {
  const ag = agents[agentId];
  if (!ag || !group) return { moved: false, adjustedNames: [] };

  const adjustedNames: string[] = [];
  const othersInGroup = activeAgentIds
    .filter((id) => id !== agentId && agents[id] && agents[id].groupKey === group.groupKey)
    .sort((a, b) => (agents[a].arrivedAt || 0) - (agents[b].arrivedAt || 0));

  if (group.archetype === 'formation') {
    if (othersInGroup.length === 0) {
      sendAgentToStationMut(rooms, agents, agentId, group.soloSlot, seqCounter);
      return { moved: true, adjustedNames, targetActivity: group.soloSlot.activity };
    }

    const slots = group.multiSlots;
    if (othersInGroup.length === 1) {
      const otherId = othersInGroup[0];
      const otherAg = agents[otherId];
      if (otherAg.stationKey === slots[0].key) {
        otherAg.bubble = otherAg.bubble || 'dots';
        sendAgentToStationMut(rooms, agents, agentId, slots[1], seqCounter);
      } else if (otherAg.stationKey === slots[1].key) {
        otherAg.bubble = otherAg.bubble || 'dots';
        sendAgentToStationMut(rooms, agents, agentId, slots[0], seqCounter);
      } else {
        sendAgentToStationMut(rooms, agents, otherId, slots[0], seqCounter, true);
        adjustedNames.push(AGENT_ROSTER[otherId].name);
        sendAgentToStationMut(rooms, agents, agentId, slots[1], seqCounter);
      }
      return { moved: true, adjustedNames, targetActivity: slots[1].activity };
    }

    for (const oid of othersInGroup) {
      const oAg = agents[oid];
      if (oAg.stationKey === group.soloSlot.key) {
        const taken = new Set(othersInGroup.map((x) => agents[x].stationKey));
        const openS = slots.find((s) => !taken.has(s.key));
        if (openS) {
          sendAgentToStationMut(rooms, agents, oid, openS, seqCounter, true);
          adjustedNames.push(AGENT_ROSTER[oid].name);
        }
      }
    }

    const takenNow = new Set(othersInGroup.map((x) => agents[x].stationKey));
    const freeSlot = slots.find((s) => !takenNow.has(s.key));
    if (freeSlot) {
      sendAgentToStationMut(rooms, agents, agentId, freeSlot, seqCounter);
      return { moved: true, adjustedNames, targetActivity: freeSlot.activity };
    }

    const evictedId = othersInGroup[0];
    const vacatedKey = agents[evictedId].stationKey;
    const vacatedSlot = slots.find((s) => s.key === vacatedKey) || slots[0];
    relocateEvictedAgentMut(rooms, activeAgentIds, agents, evictedId, group.ru, group.rv, [group.groupKey], seqCounter);
    adjustedNames.push(AGENT_ROSTER[evictedId].name);
    sendAgentToStationMut(rooms, agents, agentId, vacatedSlot, seqCounter);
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
      sendAgentToStationMut(rooms, agents, agentId, preferredCushion, seqCounter);
      return { moved: true, adjustedNames, targetActivity: preferredCushion.activity };
    }

    if (seatedOthers.length === 1) {
      const sitterId = seatedOthers[0];
      const sitterAg = agents[sitterId];
      const otherCushion = sitterAg.stationKey === c1.key ? c2 : c1;

      if (opts.clickV !== undefined && preferredCushion.key === sitterAg.stationKey) {
        sendAgentToStationMut(rooms, agents, sitterId, otherCushion, seqCounter, true);
        adjustedNames.push(AGENT_ROSTER[sitterId].name);
        sendAgentToStationMut(rooms, agents, agentId, preferredCushion, seqCounter);
        return { moved: true, adjustedNames, targetActivity: preferredCushion.activity };
      }

      sitterAg.bubble = sitterAg.bubble || 'dots';
      sendAgentToStationMut(rooms, agents, agentId, otherCushion, seqCounter);
      return { moved: true, adjustedNames, targetActivity: otherCushion.activity };
    }

    const evictedId = seatedOthers[0];
    const vacatedCushion = agents[evictedId].stationKey === c1.key ? c1 : c2;
    const sideHolderId = othersInGroup.find((oid) => agents[oid].stationKey === group.sideSlot.key);
    if (sideHolderId) {
      relocateEvictedAgentMut(rooms, activeAgentIds, agents, sideHolderId, group.ru, group.rv, [group.groupKey], seqCounter);
    }
    sendAgentToStationMut(rooms, agents, evictedId, group.sideSlot, seqCounter, true);
    adjustedNames.push(AGENT_ROSTER[evictedId].name);
    sendAgentToStationMut(rooms, agents, agentId, vacatedCushion, seqCounter);
    return { moved: true, adjustedNames, targetActivity: vacatedCushion.activity };
  }

  if (group.archetype === 'seat_with_partners') {
    const seatHolderId = othersInGroup.find((oid) => agents[oid].stationKey === group.primarySeat.key);
    if (!seatHolderId) {
      sendAgentToStationMut(rooms, agents, agentId, group.primarySeat, seqCounter);
      return { moved: true, adjustedNames, targetActivity: group.primarySeat.activity };
    }

    const takenPartners = new Set(othersInGroup.map((oid) => agents[oid].stationKey));
    let freePartner = group.partnerSlots.find((s) => !takenPartners.has(s.key));
    if (!freePartner) {
      const oldestPartnerId = othersInGroup.find((oid) => oid !== seatHolderId);
      if (oldestPartnerId) {
        const freedKey = agents[oldestPartnerId].stationKey;
        freePartner = group.partnerSlots.find((s) => s.key === freedKey) || group.partnerSlots[0];
        relocateEvictedAgentMut(rooms, activeAgentIds, agents, oldestPartnerId, group.ru, group.rv, [group.groupKey], seqCounter);
      } else {
        freePartner = group.partnerSlots[0];
      }
    }

    sendAgentToStationMut(rooms, agents, seatHolderId, freePartner, seqCounter, true);
    adjustedNames.push(AGENT_ROSTER[seatHolderId].name);
    sendAgentToStationMut(rooms, agents, agentId, group.primarySeat, seqCounter);
    return { moved: true, adjustedNames, targetActivity: group.primarySeat.activity };
  }

  return { moved: false, adjustedNames: [] };
}
