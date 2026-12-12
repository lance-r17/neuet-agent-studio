import { collectStationGroups } from './coordination';
import { ROOM_S } from './isometric';
import { computeAStarPath } from './pathfinding';
import { ROLE_ORDER, ROLES_SPEC } from './roles';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  AuditorScanBeam,
  CapabilityResolution,
  DeskDockingState,
  DeskScreenMode,
  DeskSideDockKind,
  ExecutionFieldKind,
  HoloConsensusState,
  RoleId,
  RoomExecutionField,
  RoomKind,
  RoomModuleInstance,
  StageSmartTransferPhase,
  StationCapability,
  StationGroup,
  WorldObstacleRect,
  WorldUV,
} from './types';

export interface CanonicalOutboxPlacement {
  roomKey: string;
  ru: number;
  rv: number;
  group: StationGroup;
  layoutMode: 'standard' | 'compact';
  compactAtRoundtable: boolean;
  degraded: boolean;
  monumentUV: WorldUV;
  approachUV: WorldUV;
  depth: number;
  destinationLabel: string;
}

export function resolveCanonicalOutboxPlacement(
  rooms: readonly RoomModuleInstance[],
  stationGroups?: readonly StationGroup[],
): CanonicalOutboxPlacement | null {
  const groups = stationGroups ?? collectStationGroups([...rooms]);
  const makerRoom = rooms.find((r) => r.kind === 'maker');
  if (makerRoom) {
    const outGroup = groups.find(
      (g) => g.ru === makerRoom.ru && g.rv === makerRoom.rv && g.subKey === 'outbox',
    );
    if (outGroup) {
      const u0 = makerRoom.ru * ROOM_S;
      const v0 = makerRoom.rv * ROOM_S;
      const primary =
        outGroup.archetype === 'formation' ? outGroup.soloSlot : outGroup.archetype === 'seat_with_partners' ? outGroup.primarySeat : outGroup.cushions[0];
      return {
        roomKey: `${makerRoom.ru}_${makerRoom.rv}`,
        ru: makerRoom.ru,
        rv: makerRoom.rv,
        group: outGroup,
        layoutMode: 'standard',
        compactAtRoundtable: false,
        degraded: false,
        monumentUV: { u: +(u0 + 4.15).toFixed(2), v: +(v0 + 3.8).toFixed(2) },
        approachUV: { u: primary.walkU, v: primary.walkV },
        depth: +(u0 + 3.85 + (v0 + 3.55)).toFixed(2),
        destinationLabel: 'Output Outbox (Arcade & Supply)',
      };
    }
  }

  const pitchRoom = rooms.find((r) => r.kind === 'pitch');
  if (pitchRoom) {
    const holoGroup =
      groups.find((g) => g.ru === pitchRoom.ru && g.rv === pitchRoom.rv && g.subKey === 'holo') ??
      groups.find((g) => g.ru === pitchRoom.ru && g.rv === pitchRoom.rv);
    if (holoGroup) {
      const u0 = pitchRoom.ru * ROOM_S;
      const v0 = pitchRoom.rv * ROOM_S;
      const monumentUV: WorldUV = { u: +(u0 + 4.55).toFixed(2), v: +(v0 + 1.25).toFixed(2) };
      return {
        roomKey: `${pitchRoom.ru}_${pitchRoom.rv}`,
        ru: pitchRoom.ru,
        rv: pitchRoom.rv,
        group: holoGroup,
        layoutMode: 'compact',
        compactAtRoundtable: true,
        degraded: true,
        monumentUV,
        approachUV: { u: +(u0 + 4.15).toFixed(2), v: +(v0 + 1.65).toFixed(2) },
        depth: +(monumentUV.u + monumentUV.v).toFixed(2),
        destinationLabel: 'Output Outbox (Pitch Roundtable Compact)',
      };
    }
  }

  const cmdRoom = rooms.find((r) => r.kind === 'cmd');
  const cmdGroup = cmdRoom
    ? groups.find((g) => g.ru === cmdRoom.ru && g.rv === cmdRoom.rv && g.subKey === 'cmd') ??
      groups.find((g) => g.ru === cmdRoom.ru && g.rv === cmdRoom.rv)
    : null;
  if (cmdGroup) {
    const primary =
      cmdGroup.archetype === 'seat_with_partners'
        ? cmdGroup.primarySeat
        : cmdGroup.archetype === 'sofa2'
          ? cmdGroup.cushions[0]
          : cmdGroup.soloSlot;
    return {
      roomKey: `${cmdGroup.ru}_${cmdGroup.rv}`,
      ru: cmdGroup.ru,
      rv: cmdGroup.rv,
      group: cmdGroup,
      layoutMode: 'compact',
      compactAtRoundtable: false,
      degraded: true,
      monumentUV: { u: cmdGroup.centerU, v: cmdGroup.centerV },
      approachUV: { u: primary.walkU, v: primary.walkV },
      depth: +(cmdGroup.centerU + cmdGroup.centerV).toFixed(2),
      destinationLabel: 'Command Desk (Compact Floorplan Fallback)',
    };
  }

  const fallbackGroup = groups.find((g) => g.tag === 'desk') ?? groups[0] ?? null;
  if (!fallbackGroup) {
    return null;
  }
  const fallbackPrimary =
    fallbackGroup.archetype === 'seat_with_partners'
      ? fallbackGroup.primarySeat
      : fallbackGroup.archetype === 'sofa2'
        ? fallbackGroup.cushions[0]
        : fallbackGroup.soloSlot;
  return {
    roomKey: `${fallbackGroup.ru}_${fallbackGroup.rv}`,
    ru: fallbackGroup.ru,
    rv: fallbackGroup.rv,
    group: fallbackGroup,
    layoutMode: 'compact',
    compactAtRoundtable: false,
    degraded: true,
    monumentUV: { u: fallbackGroup.centerU, v: fallbackGroup.centerV },
    approachUV: { u: fallbackPrimary.walkU, v: fallbackPrimary.walkV },
    depth: +(fallbackGroup.centerU + fallbackGroup.centerV).toFixed(2),
    destinationLabel: 'Available Station (Compact Floorplan Fallback)',
  };
}

export function computeDroneFlightPose(
  fromUV: WorldUV,
  toUV: WorldUV,
  progress: number,
): {
  u: number;
  v: number;
  z: number;
  phase: StageSmartTransferPhase;
  headingDeg: number;
} {
  const t = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const u = +(fromUV.u + (toUV.u - fromUV.u) * t).toFixed(3);
  const v = +(fromUV.v + (toUV.v - fromUV.v) * t).toFixed(3);
  const dist = Math.hypot(toUV.u - fromUV.u, toUV.v - fromUV.v);
  const arcHeight = Math.min(48, Math.max(18, 14 + dist * 4.5));
  const baseZ = 26 + (22 - 26) * t;
  const z = +(baseZ + 4 * arcHeight * t * (1 - t)).toFixed(2);
  const phase: StageSmartTransferPhase = t < 0.16 ? 'depart' : t < 0.86 ? 'transit' : 'arrive';
  const sx = ((toUV.v - toUV.u) - (fromUV.v - fromUV.u)) * 32;
  const sy = ((toUV.v + toUV.u) - (fromUV.v + fromUV.u)) * 16;
  const headingDeg =
    Math.abs(sx) < 0.01 && Math.abs(sy) < 0.01
      ? 0
      : +((Math.atan2(sy, sx) * 180) / Math.PI).toFixed(1);
  return { u, v, z, phase, headingDeg };
}

const STANDBY_SLIDE_ACCENTS: readonly [string, string, string] = [
  '#38bdf8',
  '#10b981',
  '#f59e0b',
];

export function isFloorplanConnectedAfterRemoval(
  rooms: readonly RoomModuleInstance[],
  ru: number,
  rv: number,
): boolean {
  const remaining = rooms.filter((r) => !(r.ru === ru && r.rv === rv));
  if (remaining.length === 0) {
    return false;
  }

  const coordKey = (u: number, v: number) => `${u},${v}`;
  const remainingByCoord = new Map<string, RoomModuleInstance>();
  for (const room of remaining) {
    remainingByCoord.set(coordKey(room.ru, room.rv), room);
  }

  const start = remaining[0];
  const visited = new Set<string>([coordKey(start.ru, start.rv)]);
  const queue: Array<{ ru: number; rv: number }> = [{ ru: start.ru, rv: start.rv }];
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const [du, dv] of dirs) {
      const nu = cur.ru + du;
      const nv = cur.rv + dv;
      const nk = coordKey(nu, nv);
      if (!visited.has(nk) && remainingByCoord.has(nk)) {
        visited.add(nk);
        queue.push({ ru: nu, rv: nv });
      }
    }
  }

  return visited.size === remainingByCoord.size;
}

export function resolveStationByCapability(
  capability: StationCapability,
  rooms: readonly RoomModuleInstance[],
  stationGroups?: readonly StationGroup[],
  agents?: Partial<Record<AgentId, AgentRuntimeState>>,
): CapabilityResolution {
  const groups = stationGroups ?? collectStationGroups([...rooms]);

  const findInRoomKind = (
    kind: RoomKind,
    subKeys?: readonly string[],
  ): StationGroup | null => {
    const matchingRooms = rooms.filter((r) => r.kind === kind);
    if (matchingRooms.length === 0) return null;

    if (subKeys && subKeys.length > 0) {
      for (const sk of subKeys) {
        for (const r of matchingRooms) {
          const hit = groups.find(
            (g) => g.ru === r.ru && g.rv === r.rv && g.subKey === sk,
          );
          if (hit) return hit;
        }
      }
    }

    for (const r of matchingRooms) {
      const hit = groups.find((g) => g.ru === r.ru && g.rv === r.rv);
      if (hit) return hit;
    }
    return null;
  };

  const resolveDegradedFallback = (
    missingRoomKind: RoomKind,
    cmdHint: string,
    tailHint: string,
  ): CapabilityResolution => {
    const cmdGroup = findInRoomKind('cmd', ['cmd']);
    if (cmdGroup) {
      return {
        capability,
        group: cmdGroup,
        degraded: true,
        missingRoomKind,
        hint: cmdHint,
      };
    }
    const tailGroup = groups.find((g) => g.tag === 'desk') ?? groups[0] ?? null;
    return {
      capability,
      group: tailGroup,
      degraded: true,
      missingRoomKind,
      hint: tailHint,
    };
  };

  switch (capability) {
    case 'command': {
      const primary = findInRoomKind('cmd', ['cmd']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      const tailGroup = groups.find((g) => g.tag === 'desk') ?? groups[0] ?? null;
      return {
        capability,
        group: tailGroup,
        degraded: true,
        missingRoomKind: 'cmd',
        hint: 'Command Pod not on Floorplan — routed command task to available Station (open Space Edit to add Command Pod).',
      };
    }

    case 'deep_focus': {
      const primary = findInRoomKind('focus', ['exec', 'focus_chair']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      return resolveDegradedFallback(
        'focus',
        'Focus Suite not on Floorplan — routed High-Reasoning task to Command Desk (open Space Edit to add Focus Suite).',
        'Focus Suite not on Floorplan — routed High-Reasoning task to available Station (open Space Edit to add Focus Suite).',
      );
    }

    case 'fuzz_rig': {
      const primary = findInRoomKind('maker', ['arcade']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      return resolveDegradedFallback(
        'maker',
        'Arcade & Supply not on Floorplan — routed Red-Team Fuzz drill to Command Desk (open Space Edit to add Arcade & Supply).',
        'Arcade & Supply not on Floorplan — routed Red-Team Fuzz drill to available Station (open Space Edit to add Arcade & Supply).',
      );
    }

    case 'outbox': {
      const primary = findInRoomKind('maker', ['outbox']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      const pitchHolo = findInRoomKind('pitch', ['holo']);
      if (pitchHolo) {
        return {
          capability,
          group: pitchHolo,
          degraded: true,
          missingRoomKind: 'maker',
          hint: 'Arcade & Supply not on Floorplan — sealed Output at compact Outbox beside Pitch Holo Roundtable (open Space Edit to add Arcade & Supply).',
        };
      }
      return resolveDegradedFallback(
        'maker',
        'Arcade & Supply not on Floorplan — sealed Output at Command Desk (open Space Edit to add Arcade & Supply).',
        'Arcade & Supply not on Floorplan — sealed Output at available Station (open Space Edit to add Arcade & Supply).',
      );
    }

    case 'workstation': {
      const primary = findInRoomKind('collab', ['col1', 'col2']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      return resolveDegradedFallback(
        'collab',
        'Dual Dev Studio not on Floorplan — routed Workstation task to Command Desk (open Space Edit to add Dual Dev Studio).',
        'Dual Dev Studio not on Floorplan — routed Workstation task to available Station (open Space Edit to add Dual Dev Studio).',
      );
    }

    case 'roundtable': {
      const primary = findInRoomKind('pitch', ['holo']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      const boardGroup = findInRoomKind('pitch', ['board']);
      if (boardGroup) {
        return {
          capability,
          group: boardGroup,
          degraded: true,
          missingRoomKind: null,
          hint: 'Holo Roundtable unavailable — routed consensus sync to Pitch Whiteboard.',
        };
      }
      return resolveDegradedFallback(
        'pitch',
        'Pitch & Strategy not on Floorplan — routed Roundtable consensus to Command Desk (open Space Edit to add Pitch & Strategy).',
        'Pitch & Strategy not on Floorplan — routed Roundtable consensus to available Station (open Space Edit to add Pitch & Strategy).',
      );
    }

    case 'pitch_board': {
      const primary = findInRoomKind('pitch', ['board']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      return resolveDegradedFallback(
        'pitch',
        'Pitch & Strategy not on Floorplan — routed Pitch Whiteboard presentation to Command Desk (open Space Edit to add Pitch & Strategy).',
        'Pitch & Strategy not on Floorplan — routed Pitch Whiteboard presentation to available Station (open Space Edit to add Pitch & Strategy).',
      );
    }

    case 'compaction_lounge': {
      const primary = findInRoomKind('lounge', ['lounge_sofa', 'coffee']);
      if (primary) {
        return {
          capability,
          group: primary,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      const focusChair = findInRoomKind('focus', ['focus_chair']);
      if (focusChair) {
        return {
          capability,
          group: focusChair,
          degraded: true,
          missingRoomKind: 'lounge',
          hint: 'Coffee Lounge not on Floorplan — routed Memory Compaction to Focus Suite armchair (open Space Edit to add Coffee Lounge).',
        };
      }
      return resolveDegradedFallback(
        'lounge',
        'Coffee Lounge not on Floorplan — routed Memory Compaction to Command Desk (open Space Edit to add Coffee Lounge).',
        'Coffee Lounge not on Floorplan — routed Memory Compaction to available Station (open Space Edit to add Coffee Lounge).',
      );
    }

    case 'qa_review': {
      const partnerDesks = groups.filter(
        (g): g is Extract<StationGroup, { archetype: 'seat_with_partners' }> =>
          g.archetype === 'seat_with_partners' && g.tag === 'desk',
      );
      if (partnerDesks.length > 0) {
        const agentList = agents
          ? (Object.values(agents).filter(Boolean) as AgentRuntimeState[])
          : [];
        const occupiedDesk = partnerDesks.find((g) =>
          agentList.some(
            (ag) =>
              ag.stationKey === g.primarySeat.key && (!ag.path || ag.path.length === 0),
          ),
        );
        const chosen =
          occupiedDesk ??
          partnerDesks.find((g) => g.subKey !== 'cmd') ??
          partnerDesks[0];
        return {
          capability,
          group: chosen,
          degraded: false,
          missingRoomKind: null,
          hint: null,
        };
      }
      const tailGroup = groups[0] ?? null;
      return {
        capability,
        group: tailGroup,
        degraded: true,
        missingRoomKind: 'cmd',
        hint: 'No review desk on Floorplan — routed QA scan to available Station (open Space Edit to add Dual Dev Studio or Command Pod).',
      };
    }
  }
}

export function deriveDeskDockingState(
  occupantLoadout: AgentLoadout | null,
  fallbackSlide: number,
  inFocusSuite: boolean = false,
): DeskDockingState {
  if (!occupantLoadout) {
    const slideIdx = ((Math.trunc(fallbackSlide) % 3) + 3) % 3;
    return {
      screenMode: 'standby',
      sideDock: 'none',
      inFocusSuite,
      roleId: null,
      mcpId: null,
      accentColor: STANDBY_SLIDE_ACCENTS[slideIdx],
    };
  }

  const { role, mcp } = occupantLoadout;
  const accentColor = ROLES_SPEC[role]?.color ?? '#2563eb';
  let screenMode: DeskScreenMode = 'standby';
  let sideDock: DeskSideDockKind = 'none';

  switch (role) {
    case 'builder':
      if (mcp === 'mcp_api') {
        screenMode = 'builder_webhook';
        sideDock = 'webhook_node';
      } else if (mcp === 'mcp_stylus_bridge') {
        screenMode = 'dual_ui_code';
        sideDock = 'stylus_pad';
      } else {
        screenMode = 'builder_sandbox';
        sideDock = 'sandbox_rig';
      }
      break;

    case 'creator':
      if (mcp === 'mcp_stylus_bridge') {
        screenMode = 'dual_ui_code';
        sideDock = 'stylus_pad';
      } else if (mcp === 'mcp_search') {
        screenMode = 'creator_ab_forecast';
        sideDock = 'none';
      } else {
        screenMode = 'creator_brand';
        sideDock = 'brand_tube';
      }
      break;

    case 'orchestrator':
      screenMode = 'orchestrator_dag';
      sideDock = mcp === 'mcp_memory' ? 'memory_tube' : 'none';
      break;

    case 'strategist':
      screenMode = 'strategist_rag';
      sideDock = mcp === 'mcp_memory' ? 'memory_tube' : 'none';
      break;

    case 'auditor':
      screenMode = 'auditor_guardrail';
      sideDock = mcp === 'mcp_api' ? 'webhook_node' : 'none';
      break;
  }

  return {
    screenMode,
    sideDock,
    inFocusSuite,
    roleId: role,
    mcpId: mcp,
    accentColor,
  };
}

export function buildDossierRelayWaypoints(
  rooms: readonly RoomModuleInstance[],
  fromUV: WorldUV,
  toUV: WorldUV,
  extraObstacles?: readonly WorldObstacleRect[],
): WorldUV[] {
  const astar = computeAStarPath([...rooms], fromUV.u, fromUV.v, toUV.u, toUV.v, extraObstacles);
  const startPt: WorldUV = { u: fromUV.u, v: fromUV.v };

  if (astar.length === 0) {
    return [startPt, { u: toUV.u, v: toUV.v }];
  }

  const first = astar[0];
  if (Math.hypot(first.u - startPt.u, first.v - startPt.v) < 0.02) {
    return astar.length >= 2 ? [...astar] : [startPt, { u: toUV.u, v: toUV.v }];
  }

  return [startPt, ...astar];
}

export function interpolateRelayPoint(
  waypoints: readonly WorldUV[],
  progress: number,
): WorldUV {
  if (waypoints.length === 0) {
    return { u: 0, v: 0 };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  if (waypoints.length === 1 || clamped <= 0) {
    return { u: waypoints[0].u, v: waypoints[0].v };
  }
  if (clamped >= 1) {
    const last = waypoints[waypoints.length - 1];
    return { u: last.u, v: last.v };
  }

  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const len = Math.hypot(
      waypoints[i + 1].u - waypoints[i].u,
      waypoints[i + 1].v - waypoints[i].v,
    );
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength <= 1e-6) {
    return { u: waypoints[0].u, v: waypoints[0].v };
  }

  let targetDist = clamped * totalLength;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (targetDist <= segLen || i === segLengths.length - 1) {
      const localT = segLen > 1e-6 ? Math.min(1, Math.max(0, targetDist / segLen)) : 0;
      const a = waypoints[i];
      const b = waypoints[i + 1];
      return {
        u: +(a.u + (b.u - a.u) * localT).toFixed(3),
        v: +(a.v + (b.v - a.v) * localT).toFixed(3),
      };
    }
    targetDist -= segLen;
  }

  const end = waypoints[waypoints.length - 1];
  return { u: end.u, v: end.v };
}

export function deriveHoloConsensusState(
  ru: number,
  rv: number,
  activeAgentIds: readonly AgentId[],
  agents: Partial<Record<AgentId, AgentRuntimeState>>,
  agentLoadouts: Record<AgentId, AgentLoadout>,
): HoloConsensusState {
  const holoGroupKey = `${ru}_${rv}_holo_grp`;
  const members: AgentId[] = [];
  const roleSet = new Set<RoleId>();
  let hasMemoryBoost = false;

  for (const id of activeAgentIds) {
    const ag = agents[id];
    if (!ag || (ag.path && ag.path.length > 0)) continue;
    if (ag.groupKey !== holoGroupKey) continue;
    members.push(id);
    const ld = agentLoadouts[id];
    if (ld) {
      roleSet.add(ld.role);
      if (ld.mcp === 'mcp_memory') {
        hasMemoryBoost = true;
      }
    }
  }

  const presentRoles = ROLE_ORDER.filter((role) => roleSet.has(role));
  const roleAccentByRole: Partial<Record<RoleId, string>> = {};
  for (const role of presentRoles) {
    roleAccentByRole[role] = ROLES_SPEC[role].color;
  }

  return {
    presentRoles,
    roleAccentByRole,
    hasMemoryBoost,
    consensusActive: presentRoles.length >= 2,
    memberCount: members.length,
  };
}

function resolveDeskScreenWorldUV(group: Extract<StationGroup, { archetype: 'seat_with_partners' }>): WorldUV {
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

export function deriveAuditorScanBeams(
  rooms: readonly RoomModuleInstance[],
  stationGroups: readonly StationGroup[],
  activeAgentIds: readonly AgentId[],
  agents: Partial<Record<AgentId, AgentRuntimeState>>,
  agentLoadouts: Record<AgentId, AgentLoadout>,
): AuditorScanBeam[] {
  const roomSet = new Set(rooms.map((r) => `${r.ru},${r.rv}`));
  const beams: AuditorScanBeam[] = [];

  for (const group of stationGroups) {
    if (group.archetype !== 'seat_with_partners' || group.tag !== 'desk') continue;
    if (!roomSet.has(`${group.ru},${group.rv}`)) continue;

    const targetId = activeAgentIds.find((id) => {
      const ag = agents[id];
      return Boolean(
        ag &&
          (!ag.path || ag.path.length === 0) &&
          ag.stationKey === group.primarySeat.key,
      );
    });
    if (!targetId) continue;

    const partnerKeySet = new Set(group.partnerSlots.map((p) => p.key));
    const auditorIds = activeAgentIds.filter((id) => {
      if (id === targetId) return false;
      const ag = agents[id];
      if (!ag || (ag.path && ag.path.length > 0)) return false;
      if (!ag.stationKey || !partnerKeySet.has(ag.stationKey)) return false;
      return agentLoadouts[id]?.role === 'auditor';
    });

    const toUV = resolveDeskScreenWorldUV(group);
    for (const auditorId of auditorIds) {
      const audAg = agents[auditorId]!;
      beams.push({
        groupKey: group.groupKey,
        auditorId,
        targetId,
        fromUV: { u: audAg.u, v: audAg.v },
        toUV,
        stampLabel: audAg.status === 'QA REVISE' ? 'QA REVISE' : 'QA PASS',
      });
    }
  }

  return beams;
}

export function deriveRoomExecutionFields(
  rooms: readonly RoomModuleInstance[],
  activeAgentIds: readonly AgentId[],
  agents: Partial<Record<AgentId, AgentRuntimeState>>,
  _agentLoadouts: Record<AgentId, AgentLoadout>,
): RoomExecutionField[] {
  const fields: RoomExecutionField[] = [];

  for (const room of rooms) {
    let kind: ExecutionFieldKind | null = null;
    let label = '';

    if (room.kind === 'focus') {
      kind = 'high_reasoning';
      label = 'HIGH-REASONING FOCUS';
    } else if (room.kind === 'maker') {
      kind = 'redteam_fuzz';
      label = 'ADVERSARIAL STRESS MAT';
    } else if (room.kind === 'lounge') {
      kind = 'memory_compaction';
      label = 'MEMORY COMPACT';
    }

    if (!kind) continue;

    const active = activeAgentIds.some((id) => {
      const ag = agents[id];
      if (!ag || (ag.path && ag.path.length > 0)) return false;
      const agRu = Math.floor(ag.u / ROOM_S);
      const agRv = Math.floor(ag.v / ROOM_S);
      if (agRu !== room.ru || agRv !== room.rv) return false;
      if (room.kind === 'maker') {
        return Boolean(
          ag.groupKey === `${room.ru}_${room.rv}_arcade_grp` ||
            ag.groupKey === `${room.ru}_${room.rv}_outbox_grp` ||
            _agentLoadouts[id]?.role === 'auditor',
        );
      }
      return true;
    });

    fields.push({
      roomKey: `${room.ru}_${room.rv}`,
      ru: room.ru,
      rv: room.rv,
      kind,
      active,
      label,
    });
  }

  return fields;
}
