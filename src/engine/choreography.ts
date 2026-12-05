import { FACTORY_SPRINT_LOADOUTS } from './agentRuntime';
import { ROOM_BLUEPRINTS } from './blueprints/roomBlueprints';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  type AgentMetadata,
  createDefaultLoadout,
  MODULE_CATALOG,
  PRESET_LAYOUTS,
} from './catalog';
import { assignAgentsToRooms, collectStationGroups, coordinateGroupArrivalMut } from './coordination';
import type { RecordedFactoryThreadSeed, RecordedFactoryTurn } from './fixtures/nasFactoryThreads';
import { getRoomsCenterUV, hasRoom, ROOM_S, wPt } from './isometric';
import {
  computeAStarPath,
  doesPathIntersectObstacles,
  doesRectsOverlap,
  facingFromDelta,
  findNearestWalkableUV,
  isPointWalkable,
} from './pathfinding';
import { computePortraitCamera } from './portraitFraming';
import { ROLES_SPEC } from './roles';
import { interpolateRelayPoint, resolveStationByCapability } from './spatialLoops';
import type {
  AgentCarriedAttachment,
  AgentChoreographyPresentation,
  AgentId,
  AgentLoadout,
  AgentPose,
  AgentRuntimeState,
  AgentWorkstyle,
  ArchivedOutputEntry,
  AuditVerdict,
  CameraPose,
  ChoreographyAct,
  ChoreographyTargetStationRef,
  ContextCarrierKind,
  ContextCarrierPhase,
  EphemeralHoloRigKind,
  EphemeralStageProp,
  EphemeralStagePropPlan,
  Facing,
  HoloRigPhase,
  McpModuleId,
  OutputKind,
  PreferredCollabProp,
  PropInteractionState,
  PropPresentationOverride,
  ReplaySpeed,
  RoleId,
  RoomModuleInstance,
  RuntimeEvent,
  SceneIntent,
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
  WorldObstacleRect,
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

function cloneEphemeralProp(rig: EphemeralStageProp): EphemeralStageProp {
  return {
    ...rig,
    participantAgentIds: [...rig.participantAgentIds],
    footprint: { ...rig.footprint },
    approaches: rig.approaches.map((a) => ({
      agentId: a.agentId,
      uv: { ...a.uv },
    })),
  };
}

export function getObstacleRectsFromEphemeralProps(
  props?: readonly EphemeralStageProp[] | null,
): WorldObstacleRect[] {
  if (!props || props.length === 0) return [];
  return props.map((rig) => ({ ...rig.footprint }));
}

function cloneStageWorldSnapshot(
  snapshot: StageWorldSnapshot,
): StageWorldSnapshot {
  const carriedCopy: Partial<Record<AgentId, AgentCarriedAttachment>> = {};
  for (const key of Object.keys(snapshot.carriedByAgent) as AgentId[]) {
    const item = snapshot.carriedByAgent[key];
    if (item) carriedCopy[key] = { ...item };
  }

  const presentationCopy: Partial<Record<AgentId, AgentChoreographyPresentation>> = {};
  if (snapshot.agentPresentation) {
    for (const key of Object.keys(snapshot.agentPresentation) as AgentId[]) {
      const pres = snapshot.agentPresentation[key];
      if (pres) presentationCopy[key] = { ...pres };
    }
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
    ephemeralProps: (snapshot.ephemeralProps ?? []).map(cloneEphemeralProp),
    propPresentationOverrides: snapshot.propPresentationOverrides
      ? snapshot.propPresentationOverrides.map((o) => ({ ...o }))
      : [],
    agentPresentation: presentationCopy,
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
  ephemeralProps?: readonly EphemeralStageProp[];
  propPresentationOverrides?: readonly PropPresentationOverride[];
  agentPresentation?: Partial<Record<AgentId, AgentChoreographyPresentation>>;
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
    ephemeralProps: input.ephemeralProps ? input.ephemeralProps.map(cloneEphemeralProp) : [],
    propPresentationOverrides: input.propPresentationOverrides
      ? input.propPresentationOverrides.map((o) => ({ ...o }))
      : [],
    agentPresentation: input.agentPresentation ? { ...input.agentPresentation } : {},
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
  const centerU = r.ru * ROOM_S + 2.75;
  const centerV = r.rv * ROOM_S + 2.75;
  return findNearestWalkableUV([...rooms], centerU, centerV) ?? { u: centerU, v: centerV };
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

export function evaluateEphemeralRigPhase(
  normalizedProgress: number,
): { phase: HoloRigPhase; phaseProgress: number } | null {
  if (
    !Number.isFinite(normalizedProgress) ||
    normalizedProgress <= 0 ||
    normalizedProgress >= 1
  ) {
    return null;
  }
  if (normalizedProgress < 0.15) {
    return {
      phase: 'materialize',
      phaseProgress: clampUnitProgress(normalizedProgress / 0.15),
    };
  }
  if (normalizedProgress < 0.88) {
    return {
      phase: 'active',
      phaseProgress: clampUnitProgress((normalizedProgress - 0.15) / (0.88 - 0.15)),
    };
  }
  return {
    phase: 'dissolve',
    phaseProgress: clampUnitProgress((normalizedProgress - 0.88) / (1 - 0.88)),
  };
}

export function computeSilhouettePresentation(
  profile: AgentMetadata,
  localT: number,
): AgentChoreographyPresentation {
  const clamped = clampUnitProgress(localT);
  const rawEnvelope = clamped <= 0.001 || clamped >= 0.999 ? 0 : Math.sin(clamped * Math.PI);
  const envelope = rawEnvelope <= 1e-6 ? 0 : +rawEnvelope.toFixed(4);
  return {
    silhouette: profile.silhouette,
    localYOffsetPx: profile.silhouette === 'feminine' ? -1 : 1,
    strideMultiplier: profile.silhouette === 'feminine' ? 1.04 : 0.96,
    envelope,
  };
}

interface SceneIntentResolution {
  intent: SceneIntent;
  isFuzz: boolean;
  requiredProp: PreferredCollabProp | null;
}

const VALID_OUTPUT_KIND_TO_INTENT: Record<OutputKind, SceneIntent> = {
  design_kit: 'design',
  code_pr: 'code',
  audit_verdict: 'audit',
  spec_dossier: 'spec',
};

const INTENT_TO_OUTPUT_KIND: Partial<Record<SceneIntent, OutputKind>> = {
  design: 'design_kit',
  code: 'code_pr',
  audit: 'audit_verdict',
  spec: 'spec_dossier',
};

const VALID_WORKSTYLE_TO_INTENT: Record<AgentWorkstyle, SceneIntent> = {
  sketcher: 'design',
  systems_hacker: 'code',
  precision_auditor: 'audit',
  archivist: 'spec',
  conductor: 'briefing',
};

function intentFromRoleValue(role?: RoleId | null): SceneIntent | null {
  switch (role) {
    case 'creator':
      return 'design';
    case 'builder':
      return 'code';
    case 'auditor':
      return 'audit';
    case 'strategist':
      return 'spec';
    case 'orchestrator':
      return 'briefing';
    default:
      return null;
  }
}

function rigKindForIntent(intent: SceneIntent): EphemeralHoloRigKind | null {
  switch (intent) {
    case 'design':
      return 'holo_easel';
    case 'code':
      return 'fold_diff_rig';
    case 'audit':
      return 'audit_spec_grid';
    case 'spec':
      return 'citation_pinboard';
    case 'briefing':
      return null;
  }
}

function candidatePropsForIntent(intent: SceneIntent, isFuzz: boolean): PreferredCollabProp[] {
  switch (intent) {
    case 'design':
      return ['whiteboard'];
    case 'code':
      return isFuzz ? ['arcade', 'collab_desk', 'cmd_desk'] : ['collab_desk', 'cmd_desk'];
    case 'audit':
      return ['collab_desk', 'cmd_desk'];
    case 'spec':
      return ['holo_table', 'cmd_desk'];
    case 'briefing':
      return ['cmd_desk', 'holo_table'];
  }
}

export function resolveSceneIntent(
  event: RuntimeEvent,
  actorProfile?: AgentMetadata,
  partnerProfile?: AgentMetadata,
  actorLoadout?: AgentLoadout,
  partnerLoadout?: AgentLoadout,
  opts: { isDispatchAssignment?: boolean } = {},
): SceneIntentResolution {
  const verdict = 'verdict' in event ? event.verdict : undefined;
  const isFuzzTopic = Boolean(
    event.fuzzIntent ||
      event.requiredProp === 'arcade' ||
      event.station === 'fuzz_rig' ||
      event.station === 'arcade' ||
      ('mcp' in event && event.mcp === 'mcp_redteam') ||
      ('tool' in event && (event.tool === 'fuzz' || event.tool === 'redteam')),
  );
  const rawRequiredProp: PreferredCollabProp | null =
    event.requiredProp ??
    (event.station === 'pitch_board' || event.station === 'board'
      ? 'whiteboard'
      : event.station === 'roundtable' || event.station === 'holo'
        ? 'holo_table'
        : event.station === 'fuzz_rig' || event.station === 'arcade'
          ? 'arcade'
          : null);

  // 1. QA event or explicit audit verdict context -> audit
  if (event.event === 'qa.completed' || verdict === 'PASS' || verdict === 'REVISE') {
    const compatReq =
      rawRequiredProp === 'collab_desk' || rawRequiredProp === 'cmd_desk'
        ? rawRequiredProp
        : null;
    return {
      intent: 'audit',
      isFuzz: false,
      requiredProp: compatReq,
    };
  }

  // 2. Explicit validated intentHint or outputKind
  if (event.intentHint) {
    const allowed = candidatePropsForIntent(event.intentHint, isFuzzTopic);
    const compatReq = rawRequiredProp && allowed.includes(rawRequiredProp) ? rawRequiredProp : null;
    return {
      intent: event.intentHint,
      isFuzz: event.intentHint === 'code' && isFuzzTopic,
      requiredProp: compatReq,
    };
  }
  if (event.outputKind && event.outputKind in VALID_OUTPUT_KIND_TO_INTENT) {
    const intent = VALID_OUTPUT_KIND_TO_INTENT[event.outputKind];
    const allowed = candidatePropsForIntent(intent, isFuzzTopic);
    const compatReq = rawRequiredProp && allowed.includes(rawRequiredProp) ? rawRequiredProp : null;
    return {
      intent,
      isFuzz: intent === 'code' && isFuzzTopic,
      requiredProp: compatReq,
    };
  }

  // 3. Typed mcp / Station / requiredProp topic
  if (isFuzzTopic) {
    return {
      intent: 'code',
      isFuzz: true,
      requiredProp:
        event.requiredProp ??
        (event.station === 'fuzz_rig' || event.station === 'arcade' ? 'arcade' : null),
    };
  }
  if (
    rawRequiredProp === 'whiteboard' ||
    ('mcp' in event && (event.mcp === 'mcp_brand' || event.mcp === 'mcp_stylus_bridge'))
  ) {
    return {
      intent: 'design',
      isFuzz: false,
      requiredProp: rawRequiredProp,
    };
  }
  if (
    rawRequiredProp === 'holo_table' ||
    ('mcp' in event && (event.mcp === 'mcp_memory' || event.mcp === 'mcp_search'))
  ) {
    return {
      intent: 'spec',
      isFuzz: false,
      requiredProp: rawRequiredProp,
    };
  }
  if (
    event.requiredProp === 'collab_desk' ||
    event.station === 'workstation' ||
    event.station === 'desk' ||
    ('mcp' in event && (event.mcp === 'mcp_sandbox' || event.mcp === 'mcp_api'))
  ) {
    return {
      intent: 'code',
      isFuzz: false,
      requiredProp: event.requiredProp ?? null,
    };
  }
  if (event.station === 'qa_review') {
    return {
      intent: 'audit',
      isFuzz: false,
      requiredProp: null,
    };
  }
  if (event.requiredProp === 'cmd_desk') {
    return {
      intent: 'briefing',
      isFuzz: false,
      requiredProp: 'cmd_desk',
    };
  }

  // 4. Effective Role on meaningful work (for Orchestrator discussion use partner Role when present)
  const effectiveActorRole: RoleId | undefined = opts.isDispatchAssignment
    ? event.role && event.role !== 'orchestrator'
      ? event.role
      : actorLoadout?.role
    : event.role ?? actorLoadout?.role;

  if (effectiveActorRole === 'orchestrator') {
    const partnerIntent = intentFromRoleValue(partnerLoadout?.role);
    if (partnerIntent && partnerIntent !== 'briefing') {
      return { intent: partnerIntent, isFuzz: false, requiredProp: null };
    }
    return { intent: 'briefing', isFuzz: false, requiredProp: null };
  }

  const actorRoleIntent = intentFromRoleValue(effectiveActorRole);
  if (actorRoleIntent) {
    return { intent: actorRoleIntent, isFuzz: false, requiredProp: null };
  }

  // 5. Missing Role falls back to actor workstyle (then partner workstyle for conductor)
  if (actorProfile) {
    const wsIntent = VALID_WORKSTYLE_TO_INTENT[actorProfile.workstyle];
    if (wsIntent === 'briefing' && partnerProfile) {
      const pWs = VALID_WORKSTYLE_TO_INTENT[partnerProfile.workstyle];
      if (pWs !== 'briefing') {
        return { intent: pWs, isFuzz: false, requiredProp: null };
      }
    }
    return { intent: wsIntent, isFuzz: false, requiredProp: null };
  }

  return { intent: 'briefing', isFuzz: false, requiredProp: null };
}

function resolveCarrierAttachment(
  event: RuntimeEvent,
  baseKind: 'dossier_relay' | 'dossier_review' | 'output_case',
  outputNumber: number | undefined,
  actorProfile?: AgentMetadata,
  partnerProfile?: AgentMetadata,
  actorLoadout?: AgentLoadout,
  partnerLoadout?: AgentLoadout,
): AgentCarriedAttachment {
  const verdict =
    'verdict' in event && (event.verdict === 'PASS' || event.verdict === 'REVISE')
      ? event.verdict
      : undefined;
  const defaultPhase: ContextCarrierPhase =
    baseKind === 'output_case' ? 'seal' : 'carry';

  const explicitOutputKind: OutputKind | undefined =
    event.outputKind && event.outputKind in VALID_OUTPUT_KIND_TO_INTENT
      ? event.outputKind
      : event.event === 'output.archived' &&
          event.priorOutputKind &&
          event.priorOutputKind in VALID_OUTPUT_KIND_TO_INTENT
        ? event.priorOutputKind
        : undefined;

  if (explicitOutputKind) {
    return {
      kind: baseKind,
      ...(outputNumber !== undefined ? { outputNumber } : {}),
      carrierKind: explicitOutputKind,
      carrierPhase: defaultPhase,
      ...(verdict ? { verdict } : {}),
    };
  }

  if (verdict) {
    return {
      kind: baseKind,
      ...(outputNumber !== undefined ? { outputNumber } : {}),
      carrierKind: 'audit_verdict',
      carrierPhase: defaultPhase,
      verdict,
    };
  }

  const hasPartner =
    partnerProfile !== undefined && actorProfile?.id !== partnerProfile.id;
  const resolved = resolveSceneIntent(
    event,
    actorProfile,
    partnerProfile,
    actorLoadout,
    partnerLoadout,
  );
  let carrierKind: ContextCarrierKind | undefined =
    INTENT_TO_OUTPUT_KIND[resolved.intent];

  if (!carrierKind && event.event === 'dossier.relayed' && hasPartner) {
    carrierKind = 'spec_dossier';
  }

  if (!carrierKind) {
    return {
      kind: baseKind,
      ...(outputNumber !== undefined ? { outputNumber } : {}),
    };
  }

  return {
    kind: baseKind,
    ...(outputNumber !== undefined ? { outputNumber } : {}),
    carrierKind,
    carrierPhase: defaultPhase,
    ...(verdict ? { verdict } : {}),
  };
}

interface PhysicalCollabCandidate {
  propKind: PreferredCollabProp;
  roomKey: string;
  placementKey: string;
  ru: number;
  rv: number;
  group: StationGroup | null;
  actorSlot: StationSlot;
  partnerSlot: StationSlot | null;
  actorWaypoints: WorldUV[];
  partnerWaypoints: WorldUV[];
  totalPathLength: number;
  contextualMatchRank: number;
  candIndex: number;
  actorPrefRank: number;
  partnerPrefRank: number;
  stableSortKey: string;
  targetUV: WorldUV;
  capability: StationCapability;
}

function measurePolylineLength(origin: WorldUV, waypoints: readonly WorldUV[]): number {
  if (waypoints.length === 0) return 0;
  let total = 0;
  let prev = origin;
  for (let i = 0; i < waypoints.length; i++) {
    total += Math.hypot(waypoints[i].u - prev.u, waypoints[i].v - prev.v);
    prev = waypoints[i];
  }
  return total;
}

function buildWalkWaypoints(
  rooms: RoomModuleInstance[],
  fromUV: WorldUV,
  toUV: WorldUV,
  extraObstacles?: readonly WorldObstacleRect[],
): { waypoints: WorldUV[]; degradedInPlace: boolean } {
  const dist = Math.hypot(toUV.u - fromUV.u, toUV.v - fromUV.v);
  if (dist < 0.08) {
    return { waypoints: [], degradedInPlace: false };
  }
  const astar = computeAStarPath(
    rooms,
    fromUV.u,
    fromUV.v,
    toUV.u,
    toUV.v,
    extraObstacles,
  );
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

function placementMatchesPropKind(
  pl: (typeof ROOM_BLUEPRINTS)[keyof typeof ROOM_BLUEPRINTS]['placements'][number],
  propKind: PreferredCollabProp,
): boolean {
  switch (propKind) {
    case 'cmd_desk':
      return pl.kind === 'command_desk';
    case 'whiteboard':
      return pl.kind === 'whiteboard';
    case 'holo_table':
      return pl.kind === 'round_table';
    case 'arcade':
      return pl.kind === 'arcade';
    case 'collab_desk':
      return pl.kind === 'standard_desk' && pl.propKey === 'collab_desk';
  }
}

function capabilityForPropKind(propKind: PreferredCollabProp): StationCapability {
  switch (propKind) {
    case 'cmd_desk':
      return 'command';
    case 'whiteboard':
      return 'pitch_board';
    case 'holo_table':
      return 'roundtable';
    case 'arcade':
      return 'fuzz_rig';
    case 'collab_desk':
      return 'workstation';
  }
}

function buildStandaloneWorkSlot(
  ru: number,
  rv: number,
  roomKey: string,
  pl: (typeof ROOM_BLUEPRINTS)[keyof typeof ROOM_BLUEPRINTS]['placements'][number],
  propKind: PreferredCollabProp,
  rooms: RoomModuleInstance[],
  obstacles: readonly WorldObstacleRect[],
  offsetIdx: number,
): StationSlot | null {
  const u0 = ru * ROOM_S;
  const v0 = rv * ROOM_S;
  const targetU = u0 + pl.lu + (offsetIdx === 1 ? 0.55 : 0);
  const targetV = v0 + pl.lv + (offsetIdx === 1 ? 0.35 : 0.55);
  const walkable = findNearestWalkableUV(rooms, targetU, targetV, obstacles);
  if (!walkable) return null;
  return {
    groupKey: '',
    tag: propKind === 'whiteboard' ? 'board' : propKind === 'holo_table' ? 'holo' : 'desk',
    ru,
    rv,
    subKey: 'subKey' in pl && pl.subKey ? pl.subKey : pl.keySuffix,
    key: `${roomKey}_${pl.keySuffix}_work_${offsetIdx}`,
    u: walkable.u,
    v: walkable.v,
    z: 0,
    walkU: walkable.u,
    walkV: walkable.v,
    pose: propKind === 'whiteboard' ? 'point_back' : propKind === 'arcade' ? 'stand_gamepad' : 'stand_tablet',
    facing: facingFromDelta(u0 + pl.lu - walkable.u, v0 + pl.lv - walkable.v),
    chairSlot: null,
    status: 'COLLABORATING',
    activity: 'Collaborating at Station',
    bubble: null,
  };
}

function findBestPhysicalCandidate(opts: {
  rooms: RoomModuleInstance[];
  groups: readonly StationGroup[];
  activeIds: readonly AgentId[];
  agents: Readonly<Record<AgentId, AgentRuntimeState>>;
  actorId: AgentId;
  partnerId?: AgentId;
  actorProfile?: AgentMetadata;
  partnerProfile?: AgentMetadata;
  intent: SceneIntent;
  isFuzz: boolean;
  requiredProp: PreferredCollabProp | null;
  requirePartnerSlot: boolean;
  preferPartnerSeatedHere?: boolean;
  explicitContextualProp?: PreferredCollabProp | null;
  obstacles: readonly WorldObstacleRect[];
}): PhysicalCollabCandidate | null {
  const {
    rooms,
    groups,
    activeIds,
    agents,
    actorId,
    partnerId,
    actorProfile,
    partnerProfile,
    intent,
    isFuzz,
    requiredProp,
    requirePartnerSlot,
    preferPartnerSeatedHere,
    explicitContextualProp,
    obstacles,
  } = opts;

  const propOrder = candidatePropsForIntent(intent, isFuzz);
  const allowedProps = requiredProp
    ? propOrder.filter((p) => p === requiredProp)
    : propOrder;
  if (allowedProps.length === 0) return null;

  const actorAg = agents[actorId];
  const partnerAg = partnerId ? agents[partnerId] : undefined;
  const actorOrigin = getAgentCurrentUV(actorAg, rooms);
  const partnerOrigin = partnerId ? getAgentCurrentUV(partnerAg, rooms) : null;
  const needsPair = Boolean(partnerId && partnerId !== actorId && partnerAg);

  const isSlotOccupiedByThirdParty = (slotKey: string): boolean =>
    activeIds.some(
      (oid) =>
        oid !== actorId &&
        oid !== partnerId &&
        agents[oid]?.stationKey === slotKey,
    );

  const isSlotWalkableClear = (slot: StationSlot): boolean =>
    isPointWalkable(rooms, slot.walkU, slot.walkV, obstacles);

  const candidates: PhysicalCollabCandidate[] = [];

  for (const room of rooms) {
    const bp = ROOM_BLUEPRINTS[room.kind];
    if (!bp) continue;
    const roomKey = `${room.ru}_${room.rv}`;

    for (const pl of bp.placements) {
      const matchedProp = allowedProps.find((p) => placementMatchesPropKind(pl, p));
      if (!matchedProp) continue;

      const placementKey = `${roomKey}_${pl.keySuffix}`;
      const targetSubKey =
        ('subKey' in pl ? pl.subKey : undefined) ??
        (matchedProp === 'cmd_desk'
          ? 'cmd'
          : matchedProp === 'whiteboard'
            ? 'board'
            : matchedProp === 'holo_table'
              ? 'holo'
              : matchedProp === 'arcade'
                ? 'arcade'
                : pl.keySuffix);
      const group =
        groups.find(
          (g) => g.ru === room.ru && g.rv === room.rv && g.subKey === targetSubKey,
        ) ?? null;

      let actorSlot: StationSlot | null = null;
      let partnerSlot: StationSlot | null = null;
      let targetUV: WorldUV = {
        u: room.ru * ROOM_S + pl.lu,
        v: room.rv * ROOM_S + pl.lv,
      };

      if (group) {
        if (group.archetype === 'seat_with_partners') {
          const primaryOccThird = isSlotOccupiedByThirdParty(group.primarySeat.key);
          const freePartners = group.partnerSlots.filter(
            (s) => !isSlotOccupiedByThirdParty(s.key) && isSlotWalkableClear(s),
          );

          if (needsPair || requirePartnerSlot) {
            const partnerAtPrimary = partnerAg?.stationKey === group.primarySeat.key;
            if (primaryOccThird || !isSlotWalkableClear(group.primarySeat)) {
              continue;
            }
            if (freePartners.length === 0) {
              continue;
            }
            if (preferPartnerSeatedHere || partnerAtPrimary) {
              partnerSlot = group.primarySeat;
              actorSlot = freePartners[0];
            } else if (actorAg?.stationKey === group.primarySeat.key) {
              actorSlot = group.primarySeat;
              partnerSlot = freePartners[0];
            } else if (requirePartnerSlot) {
              partnerSlot = group.primarySeat;
              actorSlot = freePartners[0];
            } else {
              actorSlot = group.primarySeat;
              partnerSlot = freePartners[0];
            }
          } else {
            if (primaryOccThird || !isSlotWalkableClear(group.primarySeat)) {
              continue;
            }
            actorSlot = group.primarySeat;
          }
          targetUV = resolveDeskScreenUV(group);
        } else if (group.archetype === 'formation') {
          if (needsPair) {
            const freeMulti = group.multiSlots.filter(
              (s) => !isSlotOccupiedByThirdParty(s.key) && isSlotWalkableClear(s),
            );
            const fallbackSolo =
              !isSlotOccupiedByThirdParty(group.soloSlot.key) &&
              isSlotWalkableClear(group.soloSlot)
                ? group.soloSlot
                : null;
            const pool =
              freeMulti.length >= 2
                ? freeMulti
                : fallbackSolo && freeMulti.length >= 1
                  ? [freeMulti[0], fallbackSolo]
                  : [];
            if (pool.length < 2) continue;
            actorSlot = pool[0];
            partnerSlot = pool[1];
          } else {
            const candidatesList = [group.soloSlot, ...group.multiSlots].filter(
              (s) => !isSlotOccupiedByThirdParty(s.key) && isSlotWalkableClear(s),
            );
            if (candidatesList.length === 0) continue;
            actorSlot = candidatesList[0];
          }
          targetUV = { u: group.centerU, v: group.centerV };
        }
      } else {
        if (requirePartnerSlot && (matchedProp === 'collab_desk' || matchedProp === 'cmd_desk')) {
          continue;
        }
        actorSlot = buildStandaloneWorkSlot(
          room.ru,
          room.rv,
          roomKey,
          pl,
          matchedProp,
          rooms,
          obstacles,
          0,
        );
        if (!actorSlot) continue;
        if (needsPair) {
          partnerSlot = buildStandaloneWorkSlot(
            room.ru,
            room.rv,
            roomKey,
            pl,
            matchedProp,
            rooms,
            obstacles,
            1,
          );
          if (
            !partnerSlot ||
            Math.hypot(partnerSlot.walkU - actorSlot.walkU, partnerSlot.walkV - actorSlot.walkV) <
              0.3
          ) {
            continue;
          }
        }
      }

      if (!actorSlot) continue;

      const actorRoute = buildWalkWaypoints(
        rooms,
        actorOrigin,
        { u: actorSlot.walkU, v: actorSlot.walkV },
        obstacles,
      );
      if (actorRoute.degradedInPlace) continue;

      let partnerWaypoints: WorldUV[] = [];
      let partnerDist = 0;
      if (needsPair && partnerSlot && partnerOrigin) {
        if (
          partnerAg?.stationKey === partnerSlot.key &&
          isPointWalkable(rooms, partnerSlot.walkU, partnerSlot.walkV, obstacles)
        ) {
          partnerWaypoints = [];
          partnerDist = 0;
        } else {
          const pRoute = buildWalkWaypoints(
            rooms,
            partnerOrigin,
            { u: partnerSlot.walkU, v: partnerSlot.walkV },
            obstacles,
          );
          if (pRoute.degradedInPlace) continue;
          partnerWaypoints = pRoute.waypoints;
          partnerDist = measurePolylineLength(partnerOrigin, partnerWaypoints);
        }
      }

      const actorDist = measurePolylineLength(actorOrigin, actorRoute.waypoints);
      const candIndex = propOrder.indexOf(matchedProp);
      const isContextual =
        (requiredProp && matchedProp === requiredProp) ||
        (explicitContextualProp && matchedProp === explicitContextualProp) ||
        (requirePartnerSlot &&
          partnerAg?.stationKey !== null &&
          group !== null &&
          partnerAg?.groupKey === group.groupKey);

      candidates.push({
        propKind: matchedProp,
        roomKey,
        placementKey,
        ru: room.ru,
        rv: room.rv,
        group,
        actorSlot,
        partnerSlot,
        actorWaypoints: actorRoute.waypoints,
        partnerWaypoints,
        totalPathLength: +(actorDist + partnerDist).toFixed(4),
        contextualMatchRank: isContextual ? 0 : 1,
        candIndex: candIndex >= 0 ? candIndex : 99,
        actorPrefRank:
          actorProfile && matchedProp === actorProfile.preferredCollabProp ? 0 : 1,
        partnerPrefRank:
          partnerProfile && matchedProp === partnerProfile.preferredCollabProp ? 0 : 1,
        stableSortKey: `${group?.groupKey ?? ''}|${placementKey}|${actorSlot.key}|${partnerSlot?.key ?? ''}`,
        targetUV,
        capability: capabilityForPropKind(matchedProp),
      });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.contextualMatchRank !== b.contextualMatchRank) {
      return a.contextualMatchRank - b.contextualMatchRank;
    }
    if (a.candIndex !== b.candIndex) return a.candIndex - b.candIndex;
    if (a.actorPrefRank !== b.actorPrefRank) return a.actorPrefRank - b.actorPrefRank;
    if (a.partnerPrefRank !== b.partnerPrefRank) return a.partnerPrefRank - b.partnerPrefRank;
    if (Math.abs(a.totalPathLength - b.totalPathLength) > 1e-4) {
      return a.totalPathLength - b.totalPathLength;
    }
    if (a.ru !== b.ru) return a.ru - b.ru;
    if (a.rv !== b.rv) return a.rv - b.rv;
    return a.stableSortKey < b.stableSortKey ? -1 : a.stableSortKey > b.stableSortKey ? 1 : 0;
  });

  return candidates[0];
}

function sanitizeRigIdSegment(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'rig';
}

interface EphemeralRigResolution {
  plan: EphemeralStagePropPlan;
  actorWaypoints: WorldUV[];
  partnerWaypoints: WorldUV[];
  actorApproach: WorldUV;
  partnerApproach: WorldUV | null;
}

function isRigCenterFree(
  rooms: RoomModuleInstance[],
  room: RoomModuleInstance,
  u: number,
  v: number,
  footprint: WorldObstacleRect,
  obstacles: readonly WorldObstacleRect[],
  reservedPoints: readonly WorldUV[],
): boolean {
  const u0 = room.ru * ROOM_S;
  const v0 = room.rv * ROOM_S;
  const minLu = footprint.minU - u0;
  const maxLu = footprint.maxU - u0;
  const minLv = footprint.minV - v0;
  const maxLv = footprint.maxV - v0;

  // Center +- 0.40 must stay cleanly inside a single room clear of walls & doorway edges
  if (minLu < 0.34 || maxLu > ROOM_S - 0.34 || minLv < 0.34 || maxLv > ROOM_S - 0.34) {
    return false;
  }

  const bp = ROOM_BLUEPRINTS[room.kind];
  if (!bp) return false;

  for (const [lu1, lv1, lu2, lv2] of bp.obstacles) {
    const obsRect: WorldObstacleRect = {
      minU: u0 + lu1,
      minV: v0 + lv1,
      maxU: u0 + lu2,
      maxV: v0 + lv2,
    };
    if (doesRectsOverlap(footprint, obsRect, 0)) {
      return false;
    }
  }

  for (let i = 0; i < obstacles.length; i++) {
    if (doesRectsOverlap(footprint, obstacles[i], 0)) {
      return false;
    }
  }

  for (let i = 0; i < reservedPoints.length; i++) {
    const pt = reservedPoints[i];
    if (
      pt.u >= footprint.minU - 0.04 &&
      pt.u <= footprint.maxU + 0.04 &&
      pt.v >= footprint.minV - 0.04 &&
      pt.v <= footprint.maxV + 0.04
    ) {
      return false;
    }
  }

  return (
    isPointWalkable(rooms, u, v, obstacles) &&
    isPointWalkable(rooms, footprint.minU + 0.01, footprint.minV + 0.01, obstacles) &&
    isPointWalkable(rooms, footprint.maxU - 0.01, footprint.minV + 0.01, obstacles) &&
    isPointWalkable(rooms, footprint.minU + 0.01, footprint.maxV - 0.01, obstacles) &&
    isPointWalkable(rooms, footprint.maxU - 0.01, footprint.maxV - 0.01, obstacles)
  );
}

function findEphemeralRigPlan(opts: {
  rooms: RoomModuleInstance[];
  groups: readonly StationGroup[];
  activeIds: readonly AgentId[];
  agents: Readonly<Record<AgentId, AgentRuntimeState>>;
  actorId: AgentId;
  partnerId?: AgentId;
  rigKind: EphemeralHoloRigKind;
  rigId: string;
  verdict?: AuditVerdict;
  obstacles: readonly WorldObstacleRect[];
}): EphemeralRigResolution | null {
  const {
    rooms,
    groups,
    activeIds,
    agents,
    actorId,
    partnerId,
    rigKind,
    rigId,
    verdict,
    obstacles,
  } = opts;

  const actorAg = agents[actorId];
  const partnerAg = partnerId && partnerId !== actorId ? agents[partnerId] : undefined;
  const actorOrigin = getAgentCurrentUV(actorAg, rooms);
  const partnerOrigin = partnerAg ? getAgentCurrentUV(partnerAg, rooms) : null;
  const needsPair = Boolean(partnerAg && partnerOrigin);
  const participantIds: AgentId[] = needsPair && partnerId ? [actorId, partnerId] : [actorId];

  const midU = partnerOrigin ? (actorOrigin.u + partnerOrigin.u) / 2 : actorOrigin.u;
  const midV = partnerOrigin ? (actorOrigin.v + partnerOrigin.v) / 2 : actorOrigin.v;

  const reservedPoints: WorldUV[] = [actorOrigin];
  if (partnerOrigin) reservedPoints.push(partnerOrigin);
  for (const grp of groups) {
    for (const slot of getSlotsOfStationGroup(grp)) {
      reservedPoints.push({ u: slot.u, v: slot.v });
      reservedPoints.push({ u: slot.walkU, v: slot.walkV });
    }
  }
  for (const aid of activeIds) {
    const ag = agents[aid];
    if (ag) {
      reservedPoints.push({ u: ag.u, v: ag.v });
      if (ag.targetStation) {
        reservedPoints.push({ u: ag.targetStation.u, v: ag.targetStation.v });
        reservedPoints.push({ u: ag.targetStation.walkU, v: ag.targetStation.walkV });
      }
    }
  }

  const originRoomKeys = new Set<string>([getRoomKeyFromUV(actorOrigin)]);
  if (partnerOrigin) originRoomKeys.add(getRoomKeyFromUV(partnerOrigin));

  const sortedRooms = [...rooms].sort((a, b) => a.ru - b.ru || a.rv - b.rv);
  const bucketRooms: RoomModuleInstance[][] = [
    sortedRooms.filter((r) => originRoomKeys.has(`${r.ru}_${r.rv}`)),
    sortedRooms.filter((r) => !originRoomKeys.has(`${r.ru}_${r.rv}`)),
  ];

  const thirdPartyPositions: WorldUV[] = activeIds
    .filter((aid) => aid !== actorId && aid !== partnerId && agents[aid])
    .map((aid) => ({ u: agents[aid].u, v: agents[aid].v }));

  const approachOffsets: Array<{ du: number; dv: number }> = [];
  for (let du = -1; du <= 1; du += 0.5) {
    for (let dv = -1; dv <= 1; dv += 0.5) {
      const dist = Math.hypot(du, dv);
      if (dist >= 0.5 - 1e-6 && dist <= 1.0 + 1e-6) {
        approachOffsets.push({ du, dv });
      }
    }
  }
  approachOffsets.sort((a, b) => a.du - b.du || a.dv - b.dv);

  for (const roomsInBucket of bucketRooms) {
    if (roomsInBucket.length === 0) continue;

    interface RigCenterCandidate {
      room: RoomModuleInstance;
      roomKey: string;
      u: number;
      v: number;
      footprint: WorldObstacleRect;
      sqMid: number;
      sumOrigin: number;
    }

    const freeCenters: RigCenterCandidate[] = [];
    for (const room of roomsInBucket) {
      const u0 = room.ru * ROOM_S;
      const v0 = room.rv * ROOM_S;
      const roomKey = `${room.ru}_${room.rv}`;
      for (let lu = 0.75; lu <= ROOM_S - 0.75 + 1e-6; lu += 0.5) {
        for (let lv = 0.75; lv <= ROOM_S - 0.75 + 1e-6; lv += 0.5) {
          const u = +(u0 + lu).toFixed(2);
          const v = +(v0 + lv).toFixed(2);
          const footprint: WorldObstacleRect = {
            minU: +(u - 0.4).toFixed(2),
            maxU: +(u + 0.4).toFixed(2),
            minV: +(v - 0.4).toFixed(2),
            maxV: +(v + 0.4).toFixed(2),
          };
          if (!isRigCenterFree(rooms, room, u, v, footprint, obstacles, reservedPoints)) {
            continue;
          }
          const sqMid = (u - midU) ** 2 + (v - midV) ** 2;
          const sumOrigin =
            Math.hypot(u - actorOrigin.u, v - actorOrigin.v) +
            (partnerOrigin ? Math.hypot(u - partnerOrigin.u, v - partnerOrigin.v) : 0);
          freeCenters.push({ room, roomKey, u, v, footprint, sqMid, sumOrigin });
        }
      }
    }

    freeCenters.sort((a, b) => {
      if (Math.abs(a.sqMid - b.sqMid) > 1e-6) return a.sqMid - b.sqMid;
      if (Math.abs(a.sumOrigin - b.sumOrigin) > 1e-6) return a.sumOrigin - b.sumOrigin;
      if (a.room.ru !== b.room.ru) return a.room.ru - b.room.ru;
      if (a.room.rv !== b.room.rv) return a.room.rv - b.room.rv;
      if (a.u !== b.u) return a.u - b.u;
      return a.v - b.v;
    });

    const cappedCenters = freeCenters.slice(0, 64);

    for (const cand of cappedCenters) {
      const obstaclesWithRig = [...obstacles, cand.footprint];
      const validApproaches: WorldUV[] = [];

      for (const off of approachOffsets) {
        const au = +(cand.u + off.du).toFixed(2);
        const av = +(cand.v + off.dv).toFixed(2);
        const outsideBounds =
          au < cand.footprint.minU - 1e-6 ||
          au > cand.footprint.maxU + 1e-6 ||
          av < cand.footprint.minV - 1e-6 ||
          av > cand.footprint.maxV + 1e-6;
        if (!outsideBounds) continue;
        if (!isPointWalkable(rooms, au, av, obstaclesWithRig)) continue;
        if (thirdPartyPositions.some((tp) => Math.hypot(tp.u - au, tp.v - av) < 0.25)) {
          continue;
        }
        validApproaches.push({ u: au, v: av });
      }

      if (validApproaches.length < participantIds.length) continue;

      const actorReachable: Array<{ uv: WorldUV; waypoints: WorldUV[]; len: number; idx: number }> =
        [];
      const partnerReachable: Array<{
        uv: WorldUV;
        waypoints: WorldUV[];
        len: number;
        idx: number;
      }> = [];

      for (let idx = 0; idx < validApproaches.length; idx++) {
        const ap = validApproaches[idx];
        const aRoute = buildWalkWaypoints(rooms, actorOrigin, ap, obstaclesWithRig);
        if (
          !aRoute.degradedInPlace &&
          !doesPathIntersectObstacles(aRoute.waypoints, actorOrigin, obstaclesWithRig)
        ) {
          actorReachable.push({
            uv: ap,
            waypoints: aRoute.waypoints,
            len: measurePolylineLength(actorOrigin, aRoute.waypoints),
            idx,
          });
        }
        if (needsPair && partnerOrigin) {
          const pRoute = buildWalkWaypoints(rooms, partnerOrigin, ap, obstaclesWithRig);
          if (
            !pRoute.degradedInPlace &&
            !doesPathIntersectObstacles(pRoute.waypoints, partnerOrigin, obstaclesWithRig)
          ) {
            partnerReachable.push({
              uv: ap,
              waypoints: pRoute.waypoints,
              len: measurePolylineLength(partnerOrigin, pRoute.waypoints),
              idx,
            });
          }
        }
      }

      if (actorReachable.length === 0) continue;

      if (!needsPair) {
        actorReachable.sort((a, b) => {
          if (Math.abs(a.len - b.len) > 1e-4) return a.len - b.len;
          return a.idx - b.idx;
        });
        const bestA = actorReachable[0];
        return {
          plan: {
            id: rigId,
            kind: rigKind,
            u: cand.u,
            v: cand.v,
            roomKey: cand.roomKey,
            participantAgentIds: participantIds,
            footprint: cand.footprint,
            approaches: [{ agentId: actorId, uv: bestA.uv }],
            ...(verdict ? { verdict } : {}),
          },
          actorWaypoints: bestA.waypoints,
          partnerWaypoints: [],
          actorApproach: bestA.uv,
          partnerApproach: null,
        };
      }

      let bestPair: {
        a: (typeof actorReachable)[number];
        p: (typeof partnerReachable)[number];
        totalLen: number;
      } | null = null;

      for (const aOpt of actorReachable) {
        for (const pOpt of partnerReachable) {
          if (aOpt.idx === pOpt.idx) continue;
          const totalLen = aOpt.len + pOpt.len;
          if (
            !bestPair ||
            totalLen < bestPair.totalLen - 1e-4 ||
            (Math.abs(totalLen - bestPair.totalLen) <= 1e-4 &&
              (aOpt.idx < bestPair.a.idx ||
                (aOpt.idx === bestPair.a.idx && pOpt.idx < bestPair.p.idx)))
          ) {
            bestPair = { a: aOpt, p: pOpt, totalLen };
          }
        }
      }

      if (bestPair && partnerId) {
        return {
          plan: {
            id: rigId,
            kind: rigKind,
            u: cand.u,
            v: cand.v,
            roomKey: cand.roomKey,
            participantAgentIds: participantIds,
            footprint: cand.footprint,
            approaches: [
              { agentId: actorId, uv: bestPair.a.uv },
              { agentId: partnerId, uv: bestPair.p.uv },
            ],
            ...(verdict ? { verdict } : {}),
          },
          actorWaypoints: bestPair.a.waypoints,
          partnerWaypoints: bestPair.p.waypoints,
          actorApproach: bestPair.a.uv,
          partnerApproach: bestPair.p.uv,
        };
      }
    }
  }

  return null;
}

function propSlideFieldForKind(
  propKind: PreferredCollabProp,
): 'whiteboard' | 'holo_table' | 'cmd_desk' | null {
  if (propKind === 'whiteboard' || propKind === 'holo_table' || propKind === 'cmd_desk') {
    return propKind;
  }
  return null;
}

function buildTargetedPropOverride(
  cand: PhysicalCollabCandidate,
  propState: PropInteractionState,
  minInteractFraction: number = 0.35,
): ChoreographyAct['propPresentationOverride'] {
  const field = propSlideFieldForKind(cand.propKind);
  if (!field) return null;
  const baseVal =
    field === 'whiteboard'
      ? propState.whiteboardSlide
      : field === 'holo_table'
        ? propState.holoProjectorMode
        : propState.cmdScreenSlide;
  return {
    roomKey: cand.roomKey,
    placementKey: cand.placementKey,
    propKey: field,
    minInteractFraction,
    nextSlide: (baseVal + 1) % 3,
  };
}

function buildPhysicalCmdOverride(
  rooms: readonly RoomModuleInstance[],
  group: StationGroup | null,
  propState: PropInteractionState,
): ChoreographyAct['propPresentationOverride'] {
  if (!group) return null;
  const room = rooms.find((r) => r.ru === group.ru && r.rv === group.rv);
  const bp = room ? ROOM_BLUEPRINTS[room.kind] : undefined;
  const cmdPl = bp?.placements.find((p) => p.kind === 'command_desk');
  if (!room || !cmdPl) return null;
  const roomKey = `${room.ru}_${room.rv}`;
  return {
    roomKey,
    placementKey: `${roomKey}_${cmdPl.keySuffix}`,
    propKey: 'cmd_desk',
    minInteractFraction: 0.35,
    nextSlide: (propState.cmdScreenSlide + 1) % 3,
  };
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

export interface ComposeSceneBeatsOptions {
  extraObstacles?: readonly WorldObstacleRect[];
}

export function composeSceneBeats(
  event: RuntimeEvent,
  actorProfile: AgentMetadata | undefined,
  partnerProfile: AgentMetadata | undefined,
  boundFloorplan: readonly RoomModuleInstance[],
  snapshotBefore: StageWorldSnapshot,
  options: ComposeSceneBeatsOptions = {},
): readonly ChoreographyAct[] {
  const rooms = (
    boundFloorplan.length > 0 ? boundFloorplan : snapshotBefore.rooms
  ).map((r) => ({ ...r }));
  const groups = collectStationGroups(rooms);
  const agents = cloneAgentsMap(snapshotBefore.agents);
  const activeIds = [...snapshotBefore.activeAgentIds];
  const loadouts = cloneLoadoutsMap(snapshotBefore.agentLoadouts);
  const activeObstacles =
    options.extraObstacles ??
    getObstacleRectsFromEphemeralProps(snapshotBefore.ephemeralProps);

  const fromId = isAgentId(event.from) ? event.from : undefined;
  const toId = isAgentId(event.to) ? event.to : undefined;
  const explicitAgentId = isAgentId(event.agentId) ? event.agentId : undefined;
  const fallbackActor: AgentId =
    actorProfile?.id ?? explicitActor(event, activeIds) ?? activeIds[0] ?? 'ara';

  const rigBaseId = sanitizeRigIdSegment(
    `${event.runId ?? 'live'}_${event.eventId ?? event.event}_${fallbackActor}${partnerProfile ? `_${partnerProfile.id}` : ''}`,
  );

  switch (event.event) {
    case 'run.started': {
      const actorId = fromId ?? explicitAgentId ?? fallbackActor;
      const actorAg = agents[actorId];
      const aProfile = actorProfile ?? AGENT_ROSTER[actorId];
      const partnerId =
        partnerProfile?.id ??
        (event.target && event.target !== 'squad' && isAgentId(event.target) && event.target !== actorId
          ? event.target
          : undefined);
      const pProfile = partnerId ? AGENT_ROSTER[partnerId] : undefined;

      const intentRes = resolveSceneIntent(
        event,
        aProfile,
        pProfile,
        loadouts[actorId],
        partnerId ? loadouts[partnerId] : undefined,
      );
      const cmdRes = resolveStationByCapability('command', rooms, groups, agents);
      const startUV = getAgentCurrentUV(actorAg, rooms);
      const stationRef = stationRefFromGroup(cmdRes.group, 'command', startUV, rooms);
      const cmdSlot =
        cmdRes.group && cmdRes.group.archetype === 'seat_with_partners'
          ? cmdRes.group.primarySeat
          : null;
      const walkUV = cmdSlot ? { u: cmdSlot.walkU, v: cmdSlot.walkV } : startUV;
      const cmdWalkSafe = cmdSlot
        ? isPointWalkable(rooms, walkUV.u, walkUV.v, activeObstacles)
        : false;
      const { waypoints, degradedInPlace } =
        cmdSlot && cmdWalkSafe
          ? buildWalkWaypoints(rooms, startUV, walkUV, activeObstacles)
          : { waypoints: [], degradedInPlace: true };
      const targetUV = !degradedInPlace && cmdSlot ? { u: cmdSlot.u, v: cmdSlot.v } : startUV;
      const participants: AgentId[] =
        partnerId && partnerId !== actorId ? [actorId, partnerId] : [actorId];

      // Ordinary dispatch never spawns an ephemeral rig if Command Desk is missing
      return [
        {
          id: `act_run_started_${actorId}`,
          kind: 'command_briefing',
          eventType: 'run.started',
          actorId,
          targetAgentId: partnerId,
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
          endStationKey: !degradedInPlace ? cmdSlot?.key ?? actorAg?.stationKey ?? null : actorAg?.stationKey ?? null,
          endGroupKey: !degradedInPlace ? cmdRes.group?.groupKey ?? actorAg?.groupKey ?? null : actorAg?.groupKey ?? null,
          endChairSlot: !degradedInPlace ? cmdSlot?.chairSlot ?? null : actorAg?.chairSlot ?? null,
          endStatus: 'DISPATCHING',
          endActivity: event.title ?? 'Decomposing workflow across Squad',
          endBubble: 'bulb',
          propPresentationOverride:
            !degradedInPlace
              ? buildPhysicalCmdOverride(rooms, cmdRes.group, snapshotBefore.propState)
              : null,
          sceneIntent: intentRes.intent,
          useSilhouettePresentation: true,
          degradedInPlace,
        },
      ];
    }

    case 'task.assigned': {
      const dispatcherId = fromId && agents[fromId] ? fromId : undefined;
      const assigneeId = toId ?? explicitAgentId ?? dispatcherId ?? fallbackActor;
      const assigneeAg = agents[assigneeId];
      const assigneeProfile = actorProfile?.id === assigneeId ? actorProfile : AGENT_ROSTER[assigneeId];
      const dispProfile = dispatcherId && dispatcherId !== assigneeId ? AGENT_ROSTER[dispatcherId] : undefined;
      const isDispatch = Boolean(dispatcherId && dispatcherId !== assigneeId);

      const intentRes = resolveSceneIntent(
        event,
        assigneeProfile,
        dispProfile,
        loadouts[assigneeId],
        dispatcherId ? loadouts[dispatcherId] : undefined,
        { isDispatchAssignment: isDispatch },
      );

      const startUV = getAgentCurrentUV(assigneeAg, rooms);
      const participants: AgentId[] =
        dispatcherId && dispatcherId !== assigneeId
          ? [dispatcherId, assigneeId]
          : [assigneeId];

      const physCand = findBestPhysicalCandidate({
        rooms,
        groups,
        activeIds,
        agents,
        actorId: assigneeId,
        actorProfile: assigneeProfile,
        intent: intentRes.intent,
        isFuzz: intentRes.isFuzz,
        requiredProp: intentRes.requiredProp,
        requirePartnerSlot: false,
        obstacles: activeObstacles,
      });

      const rigKind = !physCand ? rigKindForIntent(intentRes.intent) : null;
      const rigRes =
        !physCand && rigKind
          ? findEphemeralRigPlan({
              rooms,
              groups,
              activeIds,
              agents,
              actorId: assigneeId,
              rigKind,
              rigId: `rig_${rigBaseId}`,
              obstacles: activeObstacles,
            })
          : null;

      let targetSlot: StationSlot | null = physCand ? physCand.actorSlot : null;
      let stationRef: ChoreographyTargetStationRef;
      let waypoints: WorldUV[] = [];
      let degradedInPlace = false;
      let walkTarget = startUV;
      let endUV = startUV;
      let endPose: AgentPose = assigneeAg?.pose ?? 'sit_desk';
      let endFacing: Facing = assigneeAg?.facing ?? 'NE';
      let endStationKey: string | null = assigneeAg?.stationKey ?? null;
      let endGroupKey: string | null = assigneeAg?.groupKey ?? null;
      let endChairSlot: string | null = assigneeAg?.chairSlot ?? null;
      let endActivity = event.title ?? 'Executing assigned workflow task';
      let endBubble = assigneeAg?.bubble ?? null;

      if (physCand && targetSlot) {
        stationRef = stationRefFromGroup(
          physCand.group,
          physCand.capability,
          physCand.targetUV,
          rooms,
        );
        stationRef.slotKey = targetSlot.key;
        stationRef.uv = { u: targetSlot.u, v: targetSlot.v };
        waypoints = physCand.actorWaypoints;
        walkTarget = { u: targetSlot.walkU, v: targetSlot.walkV };
        endUV = { u: targetSlot.u, v: targetSlot.v };
        endPose =
          physCand.propKind === 'whiteboard'
            ? 'point_back'
            : physCand.propKind === 'arcade'
              ? 'stand_gamepad'
              : physCand.propKind === 'holo_table'
                ? 'stand_tablet'
                : targetSlot.pose;
        endFacing = targetSlot.facing;
        endStationKey = targetSlot.key;
        endGroupKey = targetSlot.groupKey || null;
        endChairSlot = targetSlot.chairSlot;
        endActivity = event.title ?? targetSlot.activity;
        endBubble = targetSlot.bubble;
      } else if (rigRes) {
        const approach = rigRes.actorApproach;
        stationRef = {
          groupKey: null,
          slotKey: null,
          roomKey: rigRes.plan.roomKey,
          subKey: null,
          capability: null,
          label: 'Holo Rig Station',
          uv: { u: rigRes.plan.u, v: rigRes.plan.v },
        };
        waypoints = rigRes.actorWaypoints;
        walkTarget = approach;
        endUV = approach;
        endPose = rigKind === 'holo_easel' ? 'point_back' : 'stand_tablet';
        endFacing = facingFromDelta(rigRes.plan.u - approach.u, rigRes.plan.v - approach.v);
        endStationKey = null;
        endGroupKey = null;
        endChairSlot = null;
      } else {
        degradedInPlace = true;
        stationRef = stationRefFromGroup(null, null, startUV, rooms);
      }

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
          sceneIntent: intentRes.intent,
          useSilhouettePresentation: true,
        });
        cursorMs = 650;
      }

      if (waypoints.length > 0 && !degradedInPlace) {
        const walkDur = cursorMs > 0 ? 1100 : 1400;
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
          endPose,
          endFacing,
          endUV,
          endWalkOriginUV: walkTarget,
          endStationKey,
          endGroupKey,
          endChairSlot,
          endStatus: 'WALKING',
          endActivity: `Moving to ${stationRef.label}`,
          endBubble: null,
          sceneIntent: intentRes.intent,
          useSilhouettePresentation: true,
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
        startPose: endPose,
        endPose,
        endFacing,
        endUV,
        endWalkOriginUV: walkTarget,
        endStationKey,
        endGroupKey,
        endChairSlot,
        endStatus: 'EXECUTING',
        endActivity,
        endBubble,
        sceneIntent: intentRes.intent,
        ephemeralRigPlan: rigRes ? rigRes.plan : null,
        propPresentationOverride: physCand
          ? buildTargetedPropOverride(physCand, snapshotBefore.propState, 0.35)
          : null,
        useSilhouettePresentation: true,
        resolvedViaFallbackRig: Boolean(rigRes),
        degradedInPlace,
      });

      return acts;
    }

    case 'dossier.relayed': {
      const senderId = fromId ?? explicitAgentId ?? fallbackActor;
      const recipientId = toId ?? explicitAgentId ?? senderId;
      const senderAg = agents[senderId];
      const recipientAg = agents[recipientId];
      const senderProfile = AGENT_ROSTER[senderId];
      const recipientProfile = AGENT_ROSTER[recipientId];
      const senderStartUV = getAgentCurrentUV(senderAg, rooms);

      const carriedProp = resolveCarrierAttachment(
        event,
        'dossier_relay',
        undefined,
        senderProfile,
        recipientProfile,
        loadouts[senderId],
        loadouts[recipientId],
      );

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
            carriedProp,
            useSilhouettePresentation: true,
            degradedInPlace: true,
          },
        ];
      }

      const intentRes = resolveSceneIntent(
        event,
        senderProfile,
        recipientProfile,
        loadouts[senderId],
        loadouts[recipientId],
      );

      const physCand = findBestPhysicalCandidate({
        rooms,
        groups,
        activeIds,
        agents,
        actorId: senderId,
        partnerId: recipientId,
        actorProfile: senderProfile,
        partnerProfile: recipientProfile,
        intent: intentRes.intent,
        isFuzz: intentRes.isFuzz,
        requiredProp: intentRes.requiredProp,
        requirePartnerSlot: false,
        preferPartnerSeatedHere: true,
        obstacles: activeObstacles,
      });

      const rigKind = !physCand ? rigKindForIntent(intentRes.intent) : null;
      const rigRes =
        !physCand && rigKind
          ? findEphemeralRigPlan({
              rooms,
              groups,
              activeIds,
              agents,
              actorId: senderId,
              partnerId: recipientId,
              rigKind,
              rigId: `rig_${rigBaseId}`,
              verdict:
                'verdict' in event && (event.verdict === 'PASS' || event.verdict === 'REVISE')
                  ? event.verdict
                  : undefined,
              obstacles: activeObstacles,
            })
          : null;

      const origSlot = findGroupSlotByKey(groups, senderAg.stationKey);
      const origStillAvailable =
        origSlot !== null &&
        hasRoom(rooms, origSlot.ru, origSlot.rv) &&
        isPointWalkable(rooms, origSlot.walkU, origSlot.walkV, activeObstacles) &&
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
        if (safeSlot && isPointWalkable(rooms, safeSlot.walkU, safeSlot.walkV, activeObstacles)) {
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
          const near =
            findNearestWalkableUV(rooms, senderStartUV.u, senderStartUV.v, activeObstacles) ??
            senderStartUV;
          returnUV = near;
          returnWalkUV = near;
          returnPose = 'stand_mug';
          returnStationKey = null;
          returnGroupKey = null;
          returnChairSlot = null;
        }
      }

      if (physCand) {
        const senderTarget = { u: physCand.actorSlot.walkU, v: physCand.actorSlot.walkV };
        const partnerTarget = physCand.partnerSlot ?? physCand.actorSlot;
        const outWaypoints = physCand.actorWaypoints;
        const degradedInPlace =
          Math.hypot(senderTarget.u - senderStartUV.u, senderTarget.v - senderStartUV.v) >= 0.08 &&
          outWaypoints.length === 0;
        const handoffPoint = degradedInPlace ? senderStartUV : senderTarget;
        const { waypoints: returnWaypoints } = degradedInPlace
          ? { waypoints: [] }
          : buildWalkWaypoints(rooms, handoffPoint, returnWalkUV, activeObstacles);

        const stationRef = stationRefFromGroup(
          physCand.group,
          physCand.capability,
          physCand.targetUV,
          rooms,
        );
        stationRef.slotKey = physCand.actorSlot.key;

        const partnerUV = { u: partnerTarget.u, v: partnerTarget.v };
        const acts: ChoreographyAct[] = [
          {
            id: `act_relay_${senderId}_${recipientId}`,
            kind: 'dossier_handoff',
            eventType: 'dossier.relayed',
            actorId: senderId,
            targetAgentId: recipientId,
            participants: [senderId, recipientId],
            station: stationRef,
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
            carriedProp,
            propPresentationOverride: buildTargetedPropOverride(
              physCand,
              snapshotBefore.propState,
              0.35,
            ),
            targetFacingOverride: facingFromDelta(
              handoffPoint.u - partnerUV.u,
              handoffPoint.v - partnerUV.v,
            ),
            targetStatusOverride: 'RECEIVED DOSSIER',
            targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${AGENT_ROSTER[senderId]?.name ?? senderId}`,
            targetBubbleOverride: 'bulb',
            sceneIntent: intentRes.intent,
            useSilhouettePresentation: true,
            degradedInPlace,
          },
        ];
        if (physCand.partnerWaypoints.length > 0 && partnerTarget) {
          acts.push({
            id: `act_relay_partner_walk_${recipientId}`,
            kind: 'approach_walk',
            eventType: 'dossier.relayed',
            actorId: recipientId,
            participants: [senderId, recipientId],
            station: stationRef,
            waypoints: physCand.partnerWaypoints,
            offsetMs: 0,
            durationMs: 1100,
            startPose: 'walk',
            endPose: partnerTarget.pose,
            endFacing: facingFromDelta(
              handoffPoint.u - partnerTarget.u,
              handoffPoint.v - partnerTarget.v,
            ),
            endUV: { u: partnerTarget.u, v: partnerTarget.v },
            endWalkOriginUV: { u: partnerTarget.walkU, v: partnerTarget.walkV },
            endStationKey: partnerTarget.key,
            endGroupKey: partnerTarget.groupKey || null,
            endChairSlot: partnerTarget.chairSlot,
            endStatus: partnerTarget.status,
            endActivity: partnerTarget.activity,
            endBubble: 'dots',
            sceneIntent: intentRes.intent,
            useSilhouettePresentation: true,
          });
        }
        return acts;
      }

      if (rigRes) {
        const senderApproach = rigRes.actorApproach;
        const recipientApproach = rigRes.partnerApproach ?? senderApproach;
        const obstaclesWithRig = [...activeObstacles, rigRes.plan.footprint];
        const returnCheck = buildWalkWaypoints(
          rooms,
          senderApproach,
          returnWalkUV,
          obstaclesWithRig,
        );
        const returnWaypoints = returnCheck.degradedInPlace ? [] : returnCheck.waypoints;
        const rigStationRef: ChoreographyTargetStationRef = {
          groupKey: null,
          slotKey: null,
          roomKey: rigRes.plan.roomKey,
          subKey: null,
          capability: null,
          label: 'Holo Rig Station',
          uv: { u: rigRes.plan.u, v: rigRes.plan.v },
        };

        const acts: ChoreographyAct[] = [
          {
            id: `act_relay_rig_${senderId}_${recipientId}`,
            kind: 'dossier_handoff',
            eventType: 'dossier.relayed',
            actorId: senderId,
            targetAgentId: recipientId,
            participants: [senderId, recipientId],
            station: rigStationRef,
            waypoints: rigRes.actorWaypoints,
            returnWaypoints,
            offsetMs: 0,
            durationMs: 3000,
            startPose: 'stand_tablet',
            endPose: returnPose,
            endFacing: returnFacing,
            endUV: returnUV,
            endWalkOriginUV: returnWalkUV,
            endStationKey: returnStationKey,
            endGroupKey: returnGroupKey,
            endChairSlot: returnChairSlot,
            endStatus: returnStatus,
            endActivity: returnActivity,
            endBubble: returnBubble,
            carriedProp,
            targetFacingOverride: facingFromDelta(
              rigRes.plan.u - recipientApproach.u,
              rigRes.plan.v - recipientApproach.v,
            ),
            targetStatusOverride: 'RECEIVED DOSSIER',
            targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${senderProfile.name}`,
            targetBubbleOverride: 'bulb',
            sceneIntent: intentRes.intent,
            ephemeralRigPlan: rigRes.plan,
            useSilhouettePresentation: true,
            resolvedViaFallbackRig: true,
          },
        ];
        if (rigRes.partnerWaypoints.length > 0 && rigRes.partnerApproach) {
          acts.push({
            id: `act_relay_rig_partner_${recipientId}`,
            kind: 'approach_walk',
            eventType: 'dossier.relayed',
            actorId: recipientId,
            participants: [senderId, recipientId],
            station: rigStationRef,
            waypoints: rigRes.partnerWaypoints,
            offsetMs: 0,
            durationMs: 1100,
            startPose: 'walk',
            endPose: 'stand_tablet',
            endFacing: facingFromDelta(
              rigRes.plan.u - rigRes.partnerApproach.u,
              rigRes.plan.v - rigRes.partnerApproach.v,
            ),
            endUV: rigRes.partnerApproach,
            endWalkOriginUV: rigRes.partnerApproach,
            endStationKey: null,
            endGroupKey: null,
            endChairSlot: null,
            endStatus: 'COLLABORATING',
            endActivity: `Collaborating with ${senderProfile.name} at Holo-Rig`,
            endBubble: 'dots',
            sceneIntent: intentRes.intent,
            useSilhouettePresentation: true,
          });
        }
        return acts;
      }

      const partnerTarget = resolvePartnerSlotNearAgent(
        rooms,
        groups,
        agents,
        recipientId,
        senderId,
      );
      const partnerSafe =
        !rigKind &&
        isPointWalkable(rooms, partnerTarget.walkUV.u, partnerTarget.walkUV.v, activeObstacles);
      const { waypoints: fallbackOut, degradedInPlace } = partnerSafe
        ? buildWalkWaypoints(rooms, senderStartUV, partnerTarget.walkUV, activeObstacles)
        : { waypoints: [], degradedInPlace: true };
      const handoffPoint = degradedInPlace ? senderStartUV : partnerTarget.walkUV;
      const { waypoints: fallbackReturn } = degradedInPlace
        ? { waypoints: [] }
        : buildWalkWaypoints(rooms, handoffPoint, returnWalkUV, activeObstacles);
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
          waypoints: degradedInPlace ? [] : fallbackOut,
          returnWaypoints: fallbackReturn,
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'stand_tablet',
          endPose: degradedInPlace ? senderAg.pose : returnPose,
          endFacing: degradedInPlace ? senderAg.facing : returnFacing,
          endUV: degradedInPlace ? senderStartUV : returnUV,
          endWalkOriginUV: degradedInPlace ? senderStartUV : returnWalkUV,
          endStationKey: degradedInPlace ? senderAg.stationKey : returnStationKey,
          endGroupKey: degradedInPlace ? senderAg.groupKey : returnGroupKey,
          endChairSlot: degradedInPlace ? senderAg.chairSlot : returnChairSlot,
          endStatus: degradedInPlace ? senderAg.status : returnStatus,
          endActivity: degradedInPlace ? senderAg.activity : returnActivity,
          endBubble: degradedInPlace ? senderAg.bubble : returnBubble,
          carriedProp,
          targetFacingOverride: facingFromDelta(
            handoffPoint.u - recipientUV.u,
            handoffPoint.v - recipientUV.v,
          ),
          targetStatusOverride: 'RECEIVED DOSSIER',
          targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${senderProfile.name}`,
          targetBubbleOverride: 'bulb',
          sceneIntent: intentRes.intent,
          useSilhouettePresentation: true,
          degradedInPlace,
        },
      ];
    }

    case 'tool.invoked': {
      const actorId = explicitAgentId ?? fromId ?? fallbackActor;
      const actorAg = agents[actorId];
      const aProfile = actorProfile ?? AGENT_ROSTER[actorId];
      const startUV = getAgentCurrentUV(actorAg, rooms);
      const explicitNonCollabStation =
        !event.outputKind &&
        !event.requiredProp &&
        (event.station === 'deep_focus' ||
          event.station === 'focus' ||
          event.station === 'compaction_lounge' ||
          event.station === 'coffee' ||
          event.station === 'sofa');

      if (explicitNonCollabStation) {
        const cap = resolveCapabilityFromEvent(
          event.station,
          event.mcp,
          event.role ?? loadouts[actorId]?.role,
          'tool.invoked',
        );
        const capRes = resolveStationByCapability(cap, rooms, groups, agents);
        const targetSlot = resolveStationTargetSlot(
          rooms,
          activeIds,
          agents,
          actorId,
          capRes.group,
          loadouts,
        );
        const stationRef = stationRefFromGroup(capRes.group, cap, startUV, rooms);
        if (targetSlot) {
          stationRef.slotKey = targetSlot.key;
          stationRef.uv = { u: targetSlot.u, v: targetSlot.v };
        }
        const walkTarget = targetSlot ? { u: targetSlot.walkU, v: targetSlot.walkV } : startUV;
        const slotWalkable = targetSlot
          ? isPointWalkable(rooms, walkTarget.u, walkTarget.v, activeObstacles)
          : false;
        const { waypoints, degradedInPlace } = slotWalkable
          ? buildWalkWaypoints(rooms, startUV, walkTarget, activeObstacles)
          : { waypoints: [], degradedInPlace: true };
        const endUV = !degradedInPlace && targetSlot ? { u: targetSlot.u, v: targetSlot.v } : startUV;
        const endWalkUV = !degradedInPlace && targetSlot ? walkTarget : startUV;
        const endPose: AgentPose =
          cap === 'deep_focus' ? 'sit_desk' : cap === 'compaction_lounge' ? 'sit_sofa' : targetSlot?.pose ?? 'sit_desk';
        const propPatch: Partial<PropInteractionState> =
          cap === 'deep_focus' ? { execApprovedSeal: true } : { coffeeSteaming: true };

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
            useSilhouettePresentation: true,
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
          useSilhouettePresentation: true,
          degradedInPlace,
        });
        return acts;
      }

      const intentRes = resolveSceneIntent(
        event,
        aProfile,
        partnerProfile,
        loadouts[actorId],
        partnerProfile ? loadouts[partnerProfile.id] : undefined,
      );

      const physCand = findBestPhysicalCandidate({
        rooms,
        groups,
        activeIds,
        agents,
        actorId,
        actorProfile: aProfile,
        intent: intentRes.intent,
        isFuzz: intentRes.isFuzz,
        requiredProp: intentRes.requiredProp,
        requirePartnerSlot: false,
        obstacles: activeObstacles,
      });

      const rigKind = !physCand ? rigKindForIntent(intentRes.intent) : null;
      const rigRes =
        !physCand && rigKind
          ? findEphemeralRigPlan({
              rooms,
              groups,
              activeIds,
              agents,
              actorId,
              rigKind,
              rigId: `rig_${rigBaseId}`,
              obstacles: activeObstacles,
            })
          : null;

      let stationRef: ChoreographyTargetStationRef;
      let waypoints: WorldUV[] = [];
      let degradedInPlace = false;
      let walkTarget = startUV;
      let endUV = startUV;
      let endPose: AgentPose = actorAg?.pose ?? 'sit_desk';
      let endFacing: Facing = actorAg?.facing ?? 'NE';
      let endStationKey: string | null = actorAg?.stationKey ?? null;
      let endGroupKey: string | null = actorAg?.groupKey ?? null;
      let endChairSlot: string | null = actorAg?.chairSlot ?? null;
      let endActivity = event.title ?? 'Executing MCP Module operation';
      let endBubble = actorAg?.bubble ?? null;
      let propPatch: Partial<PropInteractionState> | undefined;

      if (physCand) {
        const targetSlot = physCand.actorSlot;
        stationRef = stationRefFromGroup(
          physCand.group,
          physCand.capability,
          physCand.targetUV,
          rooms,
        );
        stationRef.slotKey = targetSlot.key;
        stationRef.uv = { u: targetSlot.u, v: targetSlot.v };
        waypoints = physCand.actorWaypoints;
        walkTarget = { u: targetSlot.walkU, v: targetSlot.walkV };
        endUV = { u: targetSlot.u, v: targetSlot.v };
        endPose =
          physCand.propKind === 'whiteboard'
            ? 'point_back'
            : physCand.propKind === 'arcade'
              ? 'stand_gamepad'
              : physCand.propKind === 'holo_table'
                ? 'stand_tablet'
                : 'sit_desk';
        endFacing = targetSlot.facing;
        endStationKey = targetSlot.key;
        endGroupKey = targetSlot.groupKey || null;
        endChairSlot = targetSlot.chairSlot;
        endActivity = event.title ?? targetSlot.activity;
        endBubble = targetSlot.bubble;
        if (physCand.propKind === 'arcade') {
          propPatch = { arcadeScreen: 2 };
        }
      } else if (rigRes) {
        const approach = rigRes.actorApproach;
        stationRef = {
          groupKey: null,
          slotKey: null,
          roomKey: rigRes.plan.roomKey,
          subKey: null,
          capability: null,
          label: 'Holo Rig Station',
          uv: { u: rigRes.plan.u, v: rigRes.plan.v },
        };
        waypoints = rigRes.actorWaypoints;
        walkTarget = approach;
        endUV = approach;
        endPose = rigKind === 'holo_easel' ? 'point_back' : 'stand_tablet';
        endFacing = facingFromDelta(rigRes.plan.u - approach.u, rigRes.plan.v - approach.v);
        endStationKey = null;
        endGroupKey = null;
        endChairSlot = null;
      } else {
        degradedInPlace = true;
        stationRef = stationRefFromGroup(null, null, startUV, rooms);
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
          endFacing,
          endUV,
          endWalkOriginUV: walkTarget,
          endStationKey,
          endGroupKey,
          endChairSlot,
          endStatus: 'WALKING',
          endActivity: `Moving to ${stationRef.label}`,
          endBubble: null,
          sceneIntent: intentRes.intent,
          useSilhouettePresentation: true,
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
        endFacing,
        endUV,
        endWalkOriginUV: walkTarget,
        endStationKey,
        endGroupKey,
        endChairSlot,
        endStatus: 'TOOL ACTIVE',
        endActivity,
        endBubble,
        propPatch,
        propPresentationOverride: physCand
          ? buildTargetedPropOverride(physCand, snapshotBefore.propState, 0.35)
          : null,
        ephemeralRigPlan: rigRes ? rigRes.plan : null,
        sceneIntent: intentRes.intent,
        useSilhouettePresentation: true,
        resolvedViaFallbackRig: Boolean(rigRes),
        degradedInPlace,
      });
      return acts;
    }

    case 'qa.completed': {
      const auditorId = explicitAgentId ?? fromId ?? (agents.leo ? 'leo' : fallbackActor);
      const targetAgentId =
        partnerProfile?.id ??
        (isAgentId(event.targetAgentId)
          ? event.targetAgentId
          : toId && toId !== auditorId
            ? toId
            : toId);
      const auditorAg = agents[auditorId];
      const startUV = getAgentCurrentUV(auditorAg, rooms);
      const verdict: AuditVerdict = event.verdict === 'REVISE' ? 'REVISE' : 'PASS';
      const participants: AgentId[] =
        targetAgentId && targetAgentId !== auditorId
          ? [auditorId, targetAgentId]
          : [auditorId];

      const physCand = findBestPhysicalCandidate({
        rooms,
        groups,
        activeIds,
        agents,
        actorId: auditorId,
        partnerId: targetAgentId,
        actorProfile: AGENT_ROSTER[auditorId],
        partnerProfile: targetAgentId ? AGENT_ROSTER[targetAgentId] : undefined,
        intent: 'audit',
        isFuzz: false,
        requiredProp: event.requiredProp ?? null,
        requirePartnerSlot: true,
        preferPartnerSeatedHere: true,
        obstacles: activeObstacles,
      });

      const rigRes = !physCand
        ? findEphemeralRigPlan({
            rooms,
            groups,
            activeIds,
            agents,
            actorId: auditorId,
            partnerId: targetAgentId,
            rigKind: 'audit_spec_grid',
            rigId: `rig_${rigBaseId}`,
            verdict,
            obstacles: activeObstacles,
          })
        : null;

      if (physCand) {
        const partnerSlot = physCand.actorSlot;
        const stationRef = stationRefFromGroup(
          physCand.group,
          'qa_review',
          physCand.targetUV,
          rooms,
        );
        stationRef.slotKey = partnerSlot.key;
        stationRef.uv =
          physCand.group && physCand.group.archetype === 'seat_with_partners'
            ? resolveDeskScreenUV(physCand.group)
            : physCand.targetUV;
        const walkGoal = { u: partnerSlot.walkU, v: partnerSlot.walkV };
        const endUV = { u: partnerSlot.u, v: partnerSlot.v };
        const targetDeskSlot = physCand.partnerSlot;

        const acts: ChoreographyAct[] = [
          {
            id: `act_qa_${auditorId}_${targetAgentId ?? 'station'}`,
            kind: 'qa_over_shoulder',
            eventType: 'qa.completed',
            actorId: auditorId,
            targetAgentId,
            participants,
            station: stationRef,
            waypoints: physCand.actorWaypoints,
            offsetMs: 0,
            durationMs: 3000,
            startPose: 'walk',
            endPose: 'stand_tablet',
            endFacing:
              partnerSlot.facing ??
              facingFromDelta(stationRef.uv.u - endUV.u, stationRef.uv.v - endUV.v),
            endUV,
            endWalkOriginUV: walkGoal,
            endStationKey: partnerSlot.key,
            endGroupKey: physCand.group?.groupKey ?? auditorAg?.groupKey ?? null,
            endChairSlot: null,
            endStatus: verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS',
            endActivity:
              verdict === 'REVISE'
                ? 'Flagged revision notes during over-the-shoulder scan'
                : 'Stamped QA PASS after over-the-shoulder verification',
            endBubble: null,
            verdict,
            propPresentationOverride: buildTargetedPropOverride(
              physCand,
              snapshotBefore.propState,
              0.35,
            ),
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
            degradedInPlace: false,
          },
        ];
        if (
          targetAgentId &&
          targetAgentId !== auditorId &&
          targetDeskSlot &&
          physCand.partnerWaypoints.length > 0
        ) {
          acts.push({
            id: `act_qa_partner_walk_${targetAgentId}`,
            kind: 'approach_walk',
            eventType: 'qa.completed',
            actorId: targetAgentId,
            participants,
            station: stationRef,
            waypoints: physCand.partnerWaypoints,
            offsetMs: 0,
            durationMs: 1100,
            startPose: 'walk',
            endPose: targetDeskSlot.pose,
            endFacing: targetDeskSlot.facing,
            endUV: { u: targetDeskSlot.u, v: targetDeskSlot.v },
            endWalkOriginUV: { u: targetDeskSlot.walkU, v: targetDeskSlot.walkV },
            endStationKey: targetDeskSlot.key,
            endGroupKey: targetDeskSlot.groupKey || null,
            endChairSlot: targetDeskSlot.chairSlot,
            endStatus: targetDeskSlot.status,
            endActivity: targetDeskSlot.activity,
            endBubble: null,
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
          });
        }
        return acts;
      }

      if (rigRes) {
        const approach = rigRes.actorApproach;
        const rigStationRef: ChoreographyTargetStationRef = {
          groupKey: null,
          slotKey: null,
          roomKey: rigRes.plan.roomKey,
          subKey: null,
          capability: 'qa_review',
          label: 'Audit Spec Grid',
          uv: { u: rigRes.plan.u, v: rigRes.plan.v },
        };
        const acts: ChoreographyAct[] = [
          {
            id: `act_qa_rig_${auditorId}_${targetAgentId ?? 'station'}`,
            kind: 'qa_over_shoulder',
            eventType: 'qa.completed',
            actorId: auditorId,
            targetAgentId,
            participants,
            station: rigStationRef,
            waypoints: rigRes.actorWaypoints,
            offsetMs: 0,
            durationMs: 3000,
            startPose: rigRes.actorWaypoints.length > 0 ? 'walk' : 'stand_tablet',
            endPose: 'stand_tablet',
            endFacing: facingFromDelta(rigRes.plan.u - approach.u, rigRes.plan.v - approach.v),
            endUV: approach,
            endWalkOriginUV: approach,
            endStationKey: null,
            endGroupKey: null,
            endChairSlot: null,
            endStatus: verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS',
            endActivity:
              verdict === 'REVISE'
                ? 'Flagged revision notes at Audit Spec Grid'
                : 'Stamped QA PASS at Audit Spec Grid',
            endBubble: null,
            verdict,
            ephemeralRigPlan: rigRes.plan,
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
            resolvedViaFallbackRig: true,
          },
        ];
        if (targetAgentId && targetAgentId !== auditorId && rigRes.partnerApproach) {
          acts.push({
            id: `act_qa_rig_partner_${targetAgentId}`,
            kind: 'approach_walk',
            eventType: 'qa.completed',
            actorId: targetAgentId,
            participants,
            station: rigStationRef,
            waypoints: rigRes.partnerWaypoints,
            offsetMs: 0,
            durationMs: 1100,
            startPose: rigRes.partnerWaypoints.length > 0 ? 'walk' : 'stand_tablet',
            endPose: 'stand_tablet',
            endFacing: facingFromDelta(
              rigRes.plan.u - rigRes.partnerApproach.u,
              rigRes.plan.v - rigRes.partnerApproach.v,
            ),
            endUV: rigRes.partnerApproach,
            endWalkOriginUV: rigRes.partnerApproach,
            endStationKey: null,
            endGroupKey: null,
            endChairSlot: null,
            endStatus: 'QA REVIEWED',
            endActivity: 'Reviewing Audit Spec Grid findings',
            endBubble: null,
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
          });
        }
        return acts;
      }

      const fallbackStation = stationRefFromGroup(null, 'qa_review', startUV, rooms);
      return [
        {
          id: `act_qa_${auditorId}_${targetAgentId ?? 'station'}`,
          kind: 'qa_over_shoulder',
          eventType: 'qa.completed',
          actorId: auditorId,
          targetAgentId,
          participants,
          station: fallbackStation,
          waypoints: [],
          offsetMs: 0,
          durationMs: 3000,
          startPose: 'stand_tablet',
          endPose: 'stand_tablet',
          endFacing: auditorAg?.facing ?? 'SE',
          endUV: startUV,
          endWalkOriginUV: startUV,
          endStationKey: auditorAg?.stationKey ?? null,
          endGroupKey: auditorAg?.groupKey ?? null,
          endChairSlot: auditorAg?.chairSlot ?? null,
          endStatus: verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS',
          endActivity:
            verdict === 'REVISE'
              ? 'Flagged revision notes during QA verification'
              : 'Stamped QA PASS after verification',
          endBubble: null,
          verdict,
          sceneIntent: 'audit',
          useSilhouettePresentation: true,
          degradedInPlace: true,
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
        findNearestWalkableUV(
          rooms,
          startUV.u + 0.35,
          startUV.v + 0.35,
          activeObstacles,
        ) ?? startUV;
      const { waypoints, degradedInPlace } = buildWalkWaypoints(
        rooms,
        startUV,
        stepForwardGoal,
        activeObstacles,
      );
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
          useSilhouettePresentation: true,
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
        const sealedProp: AgentCarriedAttachment =
          event.outputKind || event.priorOutputKind
            ? resolveCarrierAttachment(
                event,
                'output_case',
                undefined,
                AGENT_ROSTER[actorId],
                partnerProfile,
                loadouts[actorId],
                partnerProfile ? loadouts[partnerProfile.id] : undefined,
              )
            : { kind: 'output_case' };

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
            carriedProp: sealedProp,
            postureRingTone: 'approved_seal',
            useSilhouettePresentation: true,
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
      const pivotWalkSafe = targetSlot
        ? isPointWalkable(rooms, pivotWalkTarget.u, pivotWalkTarget.v, activeObstacles)
        : false;
      const { waypoints, degradedInPlace } = pivotWalkSafe
        ? buildWalkWaypoints(rooms, startUV, pivotWalkTarget, activeObstacles)
        : { waypoints: [], degradedInPlace: true };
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
          useSilhouettePresentation: true,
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
      const outWalkSafe = outSlot
        ? isPointWalkable(rooms, walkTarget.u, walkTarget.v, activeObstacles)
        : false;
      const { waypoints, degradedInPlace } = outWalkSafe
        ? buildWalkWaypoints(rooms, startUV, walkTarget, activeObstacles)
        : { waypoints: [], degradedInPlace: true };
      const endUV = !degradedInPlace && outSlot ? { u: outSlot.u, v: outSlot.v } : startUV;
      const stationRef = stationRefFromGroup(outRes.group, 'outbox', endUV, rooms);
      if (outSlot) {
        stationRef.slotKey = outSlot.key;
      }
      const outputNum = event.outputNumber;
      const carriedProp: AgentCarriedAttachment =
        event.outputKind || event.priorOutputKind
          ? resolveCarrierAttachment(
              event,
              'output_case',
              outputNum,
              AGENT_ROSTER[authorId],
              undefined,
              loadouts[authorId],
              undefined,
            )
          : { kind: 'output_case', outputNumber: outputNum };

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
          carriedProp,
          postureRingTone: 'approved_seal',
          outputNumber: outputNum,
          propPatch: {
            boxesUnpacked: false,
            execApprovedSeal: true,
          },
          useSilhouettePresentation: true,
          degradedInPlace,
        },
      ];
    }
  }
}

export function compileChoreography(
  event: RuntimeEvent,
  snapshotBefore: StageWorldSnapshot,
): readonly ChoreographyAct[] {
  const fromId = isAgentId(event.from) ? event.from : undefined;
  const toId = isAgentId(event.to) ? event.to : undefined;
  const explicitAgentId = isAgentId(event.agentId) ? event.agentId : undefined;
  const targetAgentField =
    'targetAgentId' in event && isAgentId(event.targetAgentId)
      ? event.targetAgentId
      : undefined;
  const runTargetId =
    event.event === 'run.started' && event.target && event.target !== 'squad' && isAgentId(event.target)
      ? event.target
      : undefined;

  let actorId: AgentId;
  let partnerId: AgentId | undefined;

  if (event.event === 'task.assigned') {
    actorId = toId ?? explicitAgentId ?? fromId ?? snapshotBefore.activeAgentIds[0] ?? 'ara';
    partnerId = fromId && fromId !== actorId ? fromId : undefined;
  } else if (event.event === 'dossier.relayed') {
    actorId = fromId ?? explicitAgentId ?? snapshotBefore.activeAgentIds[0] ?? 'ara';
    partnerId = toId && toId !== actorId ? toId : undefined;
  } else if (event.event === 'qa.completed') {
    actorId =
      explicitAgentId ??
      fromId ??
      (snapshotBefore.agents.leo ? 'leo' : snapshotBefore.activeAgentIds[0] ?? 'ara');
    partnerId = targetAgentField ?? (toId && toId !== actorId ? toId : undefined);
  } else {
    actorId =
      fromId ??
      explicitAgentId ??
      explicitActor(event, snapshotBefore.activeAgentIds) ??
      snapshotBefore.activeAgentIds[0] ??
      'ara';
    partnerId =
      runTargetId ??
      (toId && toId !== actorId ? toId : undefined);
  }

  return composeSceneBeats(
    event,
    AGENT_ROSTER[actorId],
    partnerId ? AGENT_ROSTER[partnerId] : undefined,
    snapshotBefore.rooms,
    snapshotBefore,
  );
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

function appendTargetedOverride(
  existing: readonly PropPresentationOverride[] | undefined,
  ov: NonNullable<ChoreographyAct['propPresentationOverride']>,
): PropPresentationOverride[] {
  const nextEntry: PropPresentationOverride = {
    roomKey: ov.roomKey,
    placementKey: ov.placementKey,
    ...(ov.propKey === 'whiteboard' ? { whiteboardSlide: ov.nextSlide } : {}),
    ...(ov.propKey === 'holo_table' ? { holoProjectorMode: ov.nextSlide } : {}),
    ...(ov.propKey === 'cmd_desk' ? { cmdScreenSlide: ov.nextSlide } : {}),
  };
  const filtered = (existing ?? []).filter(
    (entry) => !(entry.roomKey === ov.roomKey && entry.placementKey === ov.placementKey),
  );
  return [...filtered, nextEntry];
}

function applySilhouetteIfActive(
  working: StageWorldSnapshot,
  agentId: AgentId,
  localT: number,
): void {
  const pres = computeSilhouettePresentation(AGENT_ROSTER[agentId], localT);
  if (pres.envelope <= 0) return;
  if (!working.agentPresentation) {
    working.agentPresentation = {};
  }
  working.agentPresentation[agentId] = pres;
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

  if (isCurrentAct && act.useSilhouettePresentation && clampedT > 0.001 && clampedT < 0.999) {
    applySilhouetteIfActive(working, act.actorId, clampedT);
  }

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
      if (
        isCurrentAct &&
        act.propPresentationOverride &&
        clampedT >= act.propPresentationOverride.minInteractFraction &&
        clampedT < 1
      ) {
        working.propPresentationOverrides = appendTargetedOverride(
          working.propPresentationOverrides,
          act.propPresentationOverride,
        );
      }
      if (clampedT >= 0.35 && act.propPatch) {
        working.propState = { ...working.propState, ...act.propPatch };
      }
    }
    return;
  }

  if (act.kind === 'approach_walk') {
    if (act.id.includes('_partner_') && isAgentAwaitingGate(actorAg)) {
      actorAg.bubble = null;
      return;
    }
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
    if (
      isCurrentAct &&
      act.propPresentationOverride &&
      clampedT >= act.propPresentationOverride.minInteractFraction &&
      clampedT < 1
    ) {
      working.propPresentationOverrides = appendTargetedOverride(
        working.propPresentationOverrides,
        act.propPresentationOverride,
      );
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
      if (act.ephemeralRigPlan && recipientAg && recipientAg.path.length === 0) {
        recipientAg.facing = facingFromDelta(
          act.ephemeralRigPlan.u - recipientAg.u,
          act.ephemeralRigPlan.v - recipientAg.v,
        );
      }
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = {
          ...act.carriedProp,
          ...(act.carriedProp.carrierKind ? { carrierPhase: 'carry' } : {}),
        };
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
        actorAg.facing = act.ephemeralRigPlan
          ? facingFromDelta(act.ephemeralRigPlan.u - handoffUV.u, act.ephemeralRigPlan.v - handoffUV.v)
          : facingFromDelta(recipientAg.u - handoffUV.u, recipientAg.v - handoffUV.v);
        if (!isAgentAwaitingGate(recipientAg)) {
          if (act.targetFacingOverride) recipientAg.facing = act.targetFacingOverride;
          if (act.targetStatusOverride) recipientAg.status = act.targetStatusOverride;
          if (act.targetActivityOverride) recipientAg.activity = act.targetActivityOverride;
          if (act.targetBubbleOverride !== undefined) recipientAg.bubble = act.targetBubbleOverride;
          if (isCurrentAct && act.useSilhouettePresentation && act.targetAgentId) {
            applySilhouetteIfActive(working, act.targetAgentId, (clampedT - 0.58) / 0.2);
          }
        } else {
          recipientAg.bubble = null;
        }
      }
      actorAg.status = 'HANDOFF';
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = {
          ...act.carriedProp,
          ...(act.carriedProp.carrierKind ? { carrierPhase: 'handoff' } : {}),
        };
      }
      const handoffT = (clampedT - 0.58) / 0.2;
      if (
        isCurrentAct &&
        act.propPresentationOverride &&
        handoffT >= act.propPresentationOverride.minInteractFraction
      ) {
        working.propPresentationOverrides = appendTargetedOverride(
          working.propPresentationOverrides,
          act.propPresentationOverride,
        );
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

      if (act.ephemeralRigPlan?.kind !== 'audit_spec_grid') {
        working.auditProbes.push({
          auditorId: act.actorId,
          targetId: act.targetAgentId ?? act.actorId,
          verdict: act.verdict ?? 'PASS',
          fromUV: { u: actorAg.u, v: actorAg.v },
          toUV: { ...act.station.uv },
        });
      }
      if (
        isCurrentAct &&
        act.propPresentationOverride &&
        clampedT < 1 &&
        (clampedT - 0.38) / 0.62 >= act.propPresentationOverride.minInteractFraction
      ) {
        working.propPresentationOverrides = appendTargetedOverride(
          working.propPresentationOverrides,
          act.propPresentationOverride,
        );
      }
      if (isCurrentAct && act.useSilhouettePresentation && act.targetAgentId && clampedT < 0.999) {
        applySilhouetteIfActive(working, act.targetAgentId, (clampedT - 0.38) / 0.62);
      }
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
        working.carriedByAgent[act.actorId] = {
          ...act.carriedProp,
          ...(act.carriedProp.carrierKind ? { carrierPhase: 'carry' } : {}),
        };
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
      working.carriedByAgent[act.actorId] = {
        ...act.carriedProp,
        ...(act.carriedProp.carrierKind ? { carrierPhase: 'seal' } : {}),
      };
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
  for (const rig of working.ephemeralProps) {
    targetPoints.push({ u: rig.u, v: rig.v });
    for (const ap of rig.approaches) {
      targetPoints.push({ u: ap.uv.u, v: ap.uv.v });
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
  working.ephemeralProps = [];
  working.propPresentationOverrides = [];
  working.agentPresentation = {};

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

  const rigPhaseInfo = evaluateEphemeralRigPhase(progress);
  if (rigPhaseInfo) {
    const seenRigIds = new Set<string>();
    for (const { act } of orderedActs) {
      const plan = act.ephemeralRigPlan;
      if (!plan || seenRigIds.has(plan.id)) continue;
      seenRigIds.add(plan.id);
      working.ephemeralProps.push({
        id: plan.id,
        kind: plan.kind,
        u: plan.u,
        v: plan.v,
        roomKey: plan.roomKey,
        participantAgentIds: [...plan.participantAgentIds],
        footprint: { ...plan.footprint },
        approaches: plan.approaches.map((a) => ({ agentId: a.agentId, uv: { ...a.uv } })),
        phase: rigPhaseInfo.phase,
        phaseProgress: rigPhaseInfo.phaseProgress,
        ...(plan.verdict ? { verdict: plan.verdict } : {}),
      });
    }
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
  const primaryAct =
    acts.find(
      (a) =>
        a.kind === 'dossier_handoff' ||
        a.kind === 'qa_over_shoulder' ||
        a.kind === 'outbox_seal' ||
        a.kind === 'gate_posture' ||
        a.kind === 'gate_resolution' ||
        a.kind === 'station_interact',
    ) ??
    acts[acts.length - 1] ??
    acts[0];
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

  const filteredPresentation: Partial<Record<AgentId, AgentChoreographyPresentation>> = {};
  if (snapshot.agentPresentation) {
    for (const id of orderedCast) {
      const pres = snapshot.agentPresentation[id];
      if (pres) filteredPresentation[id] = { ...pres };
    }
  }

  return {
    ...snapshot,
    agents: nextAgents,
    activeAgentIds: orderedCast,
    ephemeralProps: (snapshot.ephemeralProps ?? [])
      .map(cloneEphemeralProp)
      .filter((rig) => rig.participantAgentIds.some((id) => castSet.has(id))),
    propPresentationOverrides: snapshot.propPresentationOverrides
      ? snapshot.propPresentationOverrides.map((o) => ({ ...o }))
      : [],
    agentPresentation: filteredPresentation,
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
  priorOutputKind?: OutputKind,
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
    ...(turn.outputKind ? { outputKind: turn.outputKind } : {}),
    ...(priorOutputKind ? { priorOutputKind } : {}),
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
  let lastOutputKind: OutputKind | undefined;

  for (const turn of seed.turns) {
    const event = buildRuntimeEventFromSeedTurn(seed, turn, lastOutputKind);
    const snapshotBefore = projectCastFilteredSnapshot(workingSnapshot, castOrder);
    const actScript = compileChoreography(event, snapshotBefore);
    if (turn.outputKind && turn.outputKind !== 'audit_verdict') {
      lastOutputKind = turn.outputKind;
    }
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
