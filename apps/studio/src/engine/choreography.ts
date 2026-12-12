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
import { sanitizeTraceText } from './factoryTraceLoader';
import type { RecordedFactoryThreadSeed } from './fixtures/nasFactoryThreads';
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
import { mergeChangedPropStateMut } from './propStateMerge';
import { ROLES_SPEC } from './roles';
import {
  computeDroneFlightPose,
  interpolateRelayPoint,
  resolveCanonicalOutboxPlacement,
  resolveStationByCapability,
} from './spatialLoops';
import type {
  AgentCarriedAttachment,
  AgentChoreographyPresentation,
  AgentId,
  AgentLoadout,
  AgentPose,
  AgentRuntimeState,
  AgentWorkstyle,
  ApprovalGateDecision,
  ArchivedOutputEntry,
  AuditVerdict,
  BlockLogEntry,
  BlockLogKind,
  BlockLogSummary,
  BubbleKind,
  CameraPose,
  ChoreographyAct,
  ChoreographyTargetStationRef,
  ContextCarrierKind,
  ContextCarrierPhase,
  DagCausalEdge,
  DagTrackBlock,
  DialogueExchange,
  DossierRelayState,
  EphemeralHoloRigKind,
  EphemeralStageProp,
  EphemeralStagePropPlan,
  Facing,
  HoloRigPhase,
  McpModuleId,
  OutputKind,
  PiecewiseTimeMap,
  PiecewiseTimeSpan,
  PreferredCollabProp,
  PropInteractionState,
  PropPresentationOverride,
  ReplaySpeed,
  RoleId,
  RoomModuleInstance,
  RuntimeEvent,
  SceneIntent,
  StageAuditProbeOverlay,
  StageCelebrationAgentBeat,
  StageCelebrationCue,
  StageCelebrationKind,
  StageCelebrationPose,
  StageConversationCallout,
  StageConversationMode,
  StageConversationMood,
  StageFootstepTrail,
  StagePostureRingState,
  StageQaProbe,
  StageSmartTransfer,
  StageSpotlightState,
  StageVoiceProjection,
  StageWorldSnapshot,
  StationCapability,
  StationGroup,
  StationSlot,
  StudioThread,
  StudioThreadDag,
  ThreadEntry,
  WorldObstacleRect,
  WorldUV,
} from './types';

export const HARNESS_FROZEN_REPLAY_PROGRESS = 0.45;
export const IDLE_FOLD_THRESHOLD_MS = 120_000;
export const IDLE_FOLD_WIDTH_PX = 24;
export const IDLE_FOLD_PLAYBACK_3X_MS = 350;
export const DEFAULT_SNAPSHOT_EVERY_N_SPANS = 16;
export const ALL_BLOCK_LOG_KINDS: readonly BlockLogKind[] = [
  'comms',
  'tool_read',
  'tool_edit',
  'command',
  'test_check',
  'verdict',
  'git',
];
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
  const copy = /* SAFETY: populated across every AgentId key in source map */ {} as Record<AgentId, AgentRuntimeState>;
  for (const key of /* SAFETY: source keys are canonical AgentId entries */ Object.keys(agents) as AgentId[]) {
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
  const copy = /* SAFETY: populated across every AgentId key in loadouts */ {} as Record<AgentId, AgentLoadout>;
  for (const key of /* SAFETY: loadout keys are canonical AgentId entries */ Object.keys(loadouts) as AgentId[]) {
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

function cloneVoiceProjection(vp: StageVoiceProjection): StageVoiceProjection {
  return {
    ...vp,
    ...(vp.speakerBustUV ? { speakerBustUV: { ...vp.speakerBustUV } } : {}),
    ...(vp.listenerBustUV ? { listenerBustUV: { ...vp.listenerBustUV } } : {}),
    fromUV: { ...vp.fromUV },
    toUV: { ...vp.toUV },
  };
}

function cloneQaProbe(probe: StageQaProbe): StageQaProbe {
  return {
    ...probe,
    orbUV: { ...probe.orbUV },
    targetUV: { ...probe.targetUV },
  };
}

function cloneSmartTransfer(xfer: StageSmartTransfer): StageSmartTransfer {
  return {
    ...xfer,
    fromUV: { ...xfer.fromUV },
    toUV: { ...xfer.toUV },
    ...(xfer.pairToUV ? { pairToUV: { ...xfer.pairToUV } } : {}),
  };
}

function cloneCelebrationCue(cue: StageCelebrationCue): StageCelebrationCue {
  return {
    ...cue,
    anchorUV: { ...cue.anchorUV },
    castAgentIds: [...cue.castAgentIds],
    agentBeats: cue.agentBeats.map((b) => ({
      ...b,
      uv: { ...b.uv },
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
  for (const key of /* SAFETY: carriedByAgent keys are AgentId entries */ Object.keys(snapshot.carriedByAgent) as AgentId[]) {
    const item = snapshot.carriedByAgent[key];
    if (item) carriedCopy[key] = { ...item };
  }

  const presentationCopy: Partial<Record<AgentId, AgentChoreographyPresentation>> = {};
  if (snapshot.agentPresentation) {
    for (const key of /* SAFETY: agentPresentation keys are AgentId entries */ Object.keys(snapshot.agentPresentation) as AgentId[]) {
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
      ? snapshot.propPresentationOverrides.map((o) => ({
          ...o,
          ...(o.anchorUV ? { anchorUV: { ...o.anchorUV } } : {}),
        }))
      : [],
    agentPresentation: presentationCopy,
    voiceProjections: (snapshot.voiceProjections ?? []).map(cloneVoiceProjection),
    conversationCallouts: (snapshot.conversationCallouts ?? []).map((c) => ({ ...c })),
    qaProbes: (snapshot.qaProbes ?? []).map(cloneQaProbe),
    smartTransfers: (snapshot.smartTransfers ?? []).map(cloneSmartTransfer),
    celebrations: (snapshot.celebrations ?? []).map(cloneCelebrationCue),
    outboxArrivalProgress: snapshot.outboxArrivalProgress ?? null,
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
  voiceProjections?: readonly StageVoiceProjection[];
  conversationCallouts?: readonly StageConversationCallout[];
  qaProbes?: readonly StageQaProbe[];
  smartTransfers?: readonly StageSmartTransfer[];
  celebrations?: readonly StageCelebrationCue[];
  outboxArrivalProgress?: number | null;
  camera: CameraPose;
}): StageWorldSnapshot {
  return cloneStageWorldSnapshot({
    rooms: [...input.rooms],
    activeAgentIds: [...input.activeAgentIds],
    agentLoadouts: /* SAFETY: caller supplies complete AgentId loadout map */ input.agentLoadouts as Record<AgentId, AgentLoadout>,
    agents: /* SAFETY: caller supplies complete AgentId state map */ input.agents as Record<AgentId, AgentRuntimeState>,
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
      ? input.propPresentationOverrides.map((o) => ({
          ...o,
          ...(o.anchorUV ? { anchorUV: { ...o.anchorUV } } : {}),
        }))
      : [],
    agentPresentation: input.agentPresentation ? { ...input.agentPresentation } : {},
    voiceProjections: input.voiceProjections ? input.voiceProjections.map(cloneVoiceProjection) : [],
    conversationCallouts: input.conversationCallouts
      ? input.conversationCallouts.map((c) => ({ ...c }))
      : [],
    qaProbes: input.qaProbes ? input.qaProbes.map(cloneQaProbe) : [],
    smartTransfers: input.smartTransfers ? input.smartTransfers.map(cloneSmartTransfer) : [],
    celebrations: input.celebrations ? input.celebrations.map(cloneCelebrationCue) : [],
    outboxArrivalProgress: input.outboxArrivalProgress ?? null,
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
  visualBounds?: readonly WorldObstacleRect[];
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
    visualBounds,
  } = opts;
  const placementBounds = visualBounds ?? obstacles;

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
          if (!isRigCenterFree(rooms, room, u, v, footprint, placementBounds, reservedPoints)) {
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
      // Legless Mag-Lev rigs add 0 A* walk obstacles; keep approach slots visually outside the projector disc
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
        if (!isPointWalkable(rooms, au, av, obstacles)) continue;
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
        const aRoute = buildWalkWaypoints(rooms, actorOrigin, ap, obstacles);
        if (
          !aRoute.degradedInPlace &&
          !doesPathIntersectObstacles(aRoute.waypoints, actorOrigin, obstacles)
        ) {
          actorReachable.push({
            uv: ap,
            waypoints: aRoute.waypoints,
            len: measurePolylineLength(actorOrigin, aRoute.waypoints),
            idx,
          });
        }
        if (needsPair && partnerOrigin) {
          const pRoute = buildWalkWaypoints(rooms, partnerOrigin, ap, obstacles);
          if (
            !pRoute.degradedInPlace &&
            !doesPathIntersectObstacles(pRoute.waypoints, partnerOrigin, obstacles)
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
  const anchorUV: WorldUV | undefined =
    field === 'whiteboard'
      ? { u: +(cand.ru * ROOM_S + 1.75).toFixed(2), v: +(cand.rv * ROOM_S + 0.92).toFixed(2) }
      : undefined;
  return {
    roomKey: cand.roomKey,
    placementKey: cand.placementKey,
    propKey: field,
    minInteractFraction,
    nextSlide: (baseVal + 1) % 3,
    ...(field === 'whiteboard'
      ? {
          substituteHoloEasel: true,
          rigId: `wb_holo_${cand.placementKey}`,
          anchorUV,
        }
      : {}),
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

const TABLETOP_BUST_OFFSETS: Readonly<Record<string, WorldUV>> = {
  command_desk: { u: 1.55, v: 0.72 },
  standard_desk: { u: 0.95, v: 0.25 },
  round_table: { u: 0, v: 0 },
};

function resolveTabletopBustAnchor(
  agent: AgentRuntimeState | undefined,
  rooms: readonly RoomModuleInstance[],
  groups: readonly StationGroup[],
): WorldUV | undefined {
  if (!agent) return undefined;
  const agRu = Math.floor(agent.u / ROOM_S);
  const agRv = Math.floor(agent.v / ROOM_S);
  const room = rooms.find((r) => r.ru === agRu && r.rv === agRv);
  if (!room) return undefined;
  const bp = ROOM_BLUEPRINTS[room.kind];
  if (!bp) return undefined;
  const u0 = room.ru * ROOM_S;
  const v0 = room.rv * ROOM_S;

  const group = agent.groupKey ? groups.find((g) => g.groupKey === agent.groupKey) : undefined;
  if (group) {
    if (group.subKey === 'cmd') {
      const cmdPl = bp.placements.find((p) => p.kind === 'command_desk');
      if (cmdPl) {
        return {
          u: +(u0 + cmdPl.lu + TABLETOP_BUST_OFFSETS.command_desk.u).toFixed(2),
          v: +(v0 + cmdPl.lv + TABLETOP_BUST_OFFSETS.command_desk.v).toFixed(2),
        };
      }
    }
    if (group.subKey === 'col1' || group.subKey === 'col2' || group.subKey === 'exec') {
      const deskPl = bp.placements.find(
        (p) => p.kind === 'standard_desk' && p.subKey === group.subKey,
      );
      if (deskPl) {
        return {
          u: +(u0 + deskPl.lu + TABLETOP_BUST_OFFSETS.standard_desk.u).toFixed(2),
          v: +(v0 + deskPl.lv + TABLETOP_BUST_OFFSETS.standard_desk.v).toFixed(2),
        };
      }
    }
    if (group.subKey === 'holo') {
      const holoPl = bp.placements.find((p) => p.kind === 'round_table');
      if (holoPl) {
        return { u: +(u0 + holoPl.lu).toFixed(2), v: +(v0 + holoPl.lv).toFixed(2) };
      }
    }
  }

  const anyTablePl = bp.placements.find(
    (p) => p.kind === 'command_desk' || p.kind === 'standard_desk' || p.kind === 'round_table',
  );
  if (anyTablePl) {
    if (anyTablePl.kind === 'command_desk') {
      return {
        u: +(u0 + anyTablePl.lu + TABLETOP_BUST_OFFSETS.command_desk.u).toFixed(2),
        v: +(v0 + anyTablePl.lv + TABLETOP_BUST_OFFSETS.command_desk.v).toFixed(2),
      };
    }
    if (anyTablePl.kind === 'standard_desk') {
      return {
        u: +(u0 + anyTablePl.lu + TABLETOP_BUST_OFFSETS.standard_desk.u).toFixed(2),
        v: +(v0 + anyTablePl.lv + TABLETOP_BUST_OFFSETS.standard_desk.v).toFixed(2),
      };
    }
    return { u: +(u0 + anyTablePl.lu).toFixed(2), v: +(v0 + anyTablePl.lv).toFixed(2) };
  }
  return undefined;
}

export function sanitizeCalloutCopy(raw: string | undefined, fallback: string): string {
  const cleaned = sanitizeTraceText(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned.length > 0 ? cleaned : sanitizeTraceText(fallback);
  if (base.length <= 96) return base;
  return `${base.slice(0, 93).trimEnd()}...`;
}

export function resolveCelebrationForOutputKind(
  outputKind?: OutputKind,
  theme?: StageWorldSnapshot['agents'][AgentId] extends never ? never : 'daylight' | 'cyber' | 'watercolor',
): {
  kind: StageCelebrationKind;
  pose: StageCelebrationPose;
  useThemeFallback: boolean;
} {
  if (outputKind === 'design_kit') {
    return { kind: 'confetti', pose: 'clap', useThemeFallback: false };
  }
  if (outputKind === 'spec_dossier') {
    return { kind: 'lounge_toast', pose: 'cheer', useThemeFallback: false };
  }
  if (outputKind === 'code_pr') {
    return { kind: 'drone_crown', pose: 'cheer', useThemeFallback: false };
  }
  if (outputKind === 'audit_verdict') {
    return { kind: 'harmonic_wave', pose: 'wave', useThemeFallback: false };
  }
  if (theme === 'cyber') {
    return { kind: 'drone_crown', pose: 'cheer', useThemeFallback: true };
  }
  if (theme === 'watercolor') {
    return { kind: 'lounge_toast', pose: 'cheer', useThemeFallback: true };
  }
  return { kind: 'confetti', pose: 'clap', useThemeFallback: true };
}

function bustScreenFacing(fromUV: WorldUV, toUV: WorldUV): 1 | -1 {
  const f = facingFromDelta(toUV.u - fromUV.u, toUV.v - fromUV.v);
  return f === 'SW' || f === 'NW' ? -1 : 1;
}

function buildCommunicationChannelForPair(opts: {
  cueId: string;
  speakerId: AgentId;
  listenerId: AgentId;
  speakerAg: AgentRuntimeState | undefined;
  listenerAg: AgentRuntimeState | undefined;
  rooms: readonly RoomModuleInstance[];
  groups: readonly StationGroup[];
}): {
  mode: StageConversationMode;
  voiceProjection: Omit<StageVoiceProjection, 'id' | 'progress'> | null;
} {
  const { cueId, speakerId, listenerId, speakerAg, listenerAg, rooms, groups } = opts;
  const speakerUV = getAgentCurrentUV(speakerAg, rooms);
  const listenerUV = getAgentCurrentUV(listenerAg, rooms);
  if (getRoomKeyFromUV(speakerUV) === getRoomKeyFromUV(listenerUV)) {
    return { mode: 'co_room', voiceProjection: null };
  }
  const speakerBustUV = resolveTabletopBustAnchor(listenerAg, rooms, groups);
  const listenerBustUV = resolveTabletopBustAnchor(speakerAg, rooms, groups);
  return {
    mode: 'holo_comms',
    voiceProjection:
      speakerBustUV || listenerBustUV
        ? {
            cueId,
            speakerId,
            listenerId,
            ...(speakerBustUV
              ? {
                  speakerBustUV,
                  speakerBustFacing: bustScreenFacing(speakerBustUV, listenerUV),
                }
              : {}),
            ...(listenerBustUV
              ? {
                  listenerBustUV,
                  listenerBustFacing: bustScreenFacing(listenerBustUV, speakerUV),
                }
              : {}),
            fromUV: speakerUV,
            toUV: listenerUV,
          }
        : null,
  };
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
  const walkObstacles: WorldObstacleRect[] = [...(options.extraObstacles ?? [])];
  const visualRigBounds: WorldObstacleRect[] = [
    ...getObstacleRectsFromEphemeralProps(snapshotBefore.ephemeralProps),
    ...walkObstacles,
  ];
  const activeObstacles = walkObstacles;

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
          endBubble: null,
          propPresentationOverride:
            !degradedInPlace
              ? buildPhysicalCmdOverride(rooms, cmdRes.group, snapshotBefore.propState)
              : null,
          conversationMode: 'co_room',
          communicationText: sanitizeCalloutCopy(
            event.summary ?? event.title,
            'Decomposing workflow across Squad',
          ),
          communicationMood: 'focus',
          dialogue: event.dialogue,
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
        obstacles: walkObstacles,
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
              obstacles: walkObstacles,
              visualBounds: visualRigBounds,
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
      let endBubble: BubbleKind = null;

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
        endBubble = null;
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
        const comm = buildCommunicationChannelForPair({
          cueId: `cue_assign_${rigBaseId}`,
          speakerId: dispatcherId,
          listenerId: assigneeId,
          speakerAg: dispAg,
          listenerAg: assigneeAg,
          rooms,
          groups,
        });
        const dispPose: AgentPose =
          comm.mode === 'co_room'
            ? dispAg.pose === 'sit_desk'
              ? 'stand_tablet'
              : 'point_back'
            : dispAg.pose === 'walk'
              ? 'stand_tablet'
              : dispAg.pose;
        const dispFacing: Facing =
          comm.mode === 'co_room'
            ? facingFromDelta(startUV.u - dispUV.u, startUV.v - dispUV.v)
            : comm.voiceProjection?.listenerBustUV
              ? facingFromDelta(
                  comm.voiceProjection.listenerBustUV.u - dispUV.u,
                  comm.voiceProjection.listenerBustUV.v - dispUV.v,
                )
              : dispAg.facing;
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
          durationMs:
            comm.mode === 'holo_comms' || (event.dialogue?.lines.length ?? 0) > 0
              ? 1500
              : 650,
          startPose: dispAg.pose,
          endPose: dispPose,
          endFacing: dispFacing,
          endUV: dispUV,
          endWalkOriginUV: dispUV,
          endStationKey: dispAg.stationKey,
          endGroupKey: dispAg.groupKey,
          endChairSlot: dispAg.chairSlot,
          endStatus: 'DISPATCHING',
          endActivity: `Assigning task to ${AGENT_ROSTER[assigneeId]?.name ?? assigneeId}`,
          endBubble: null,
          restoreActorPose: dispAg.pose,
          restoreActorFacing: dispAg.facing,
          ...(assigneeAg
            ? {
                restoreTargetPose: assigneeAg.pose,
                restoreTargetFacing: assigneeAg.facing,
              }
            : {}),
          conversationMode: comm.mode,
          communicationText: sanitizeCalloutCopy(
            event.summary ?? event.title,
            `Assigned task to ${AGENT_ROSTER[assigneeId]?.name ?? assigneeId}`,
          ),
          communicationMood: 'focus',
          dialogue: event.dialogue,
          voiceProjection: comm.mode === 'holo_comms' ? comm.voiceProjection : null,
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
            endBubble: null,
            carriedProp,
            conversationMode: 'co_room',
            communicationText: sanitizeCalloutCopy(
              event.summary ?? event.title,
              'Dossier handoff complete',
            ),
            communicationMood: 'focus',
            dialogue: event.dialogue,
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

      const comm = buildCommunicationChannelForPair({
        cueId: `cue_relay_${rigBaseId}`,
        speakerId: senderId,
        listenerId: recipientId,
        speakerAg: senderAg,
        listenerAg: recipientAg,
        rooms,
        groups,
      });
      const relayCopy = sanitizeCalloutCopy(
        event.summary ?? event.title,
        `Relaying ${event.title ?? 'Dossier'} to ${recipientProfile.name}`,
      );
      const explicitRemoteHolo =
        comm.mode === 'holo_comms' &&
        Boolean(event.dialogue?.lines.some((line) => line.channel === 'holo_comms'));
      const recipientCurrentUV = getAgentCurrentUV(recipientAg, rooms);

      if (explicitRemoteHolo) {
        return [
          {
            id: `act_relay_holo_${senderId}_${recipientId}`,
            kind: 'dossier_handoff',
            eventType: 'dossier.relayed',
            actorId: senderId,
            targetAgentId: recipientId,
            participants: [senderId, recipientId],
            station: stationRefFromGroup(
              groups.find((g) => g.groupKey === senderAg.groupKey) ?? null,
              null,
              senderStartUV,
              rooms,
            ),
            waypoints: [],
            returnWaypoints: [],
            offsetMs: 0,
            durationMs: 3000,
            startPose: senderAg.pose === 'walk' ? 'stand_tablet' : senderAg.pose,
            endPose: senderAg.pose === 'walk' ? 'stand_tablet' : senderAg.pose,
            endFacing: senderAg.facing,
            endUV: senderStartUV,
            endWalkOriginUV: senderStartUV,
            endStationKey: senderAg.stationKey,
            endGroupKey: senderAg.groupKey,
            endChairSlot: senderAg.chairSlot,
            endStatus: senderAg.status,
            endActivity: senderAg.activity,
            endBubble: null,
            carriedProp,
            targetFacingOverride: comm.voiceProjection?.speakerBustUV
              ? facingFromDelta(
                  comm.voiceProjection.speakerBustUV.u - recipientCurrentUV.u,
                  comm.voiceProjection.speakerBustUV.v - recipientCurrentUV.v,
                )
              : recipientAg.facing,
            restoreTargetPose: recipientAg.pose,
            restoreTargetFacing: recipientAg.facing,
            targetStatusOverride: 'RECEIVED DOSSIER',
            targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${senderProfile.name}`,
            targetBubbleOverride: null,
            conversationMode: 'holo_comms',
            voiceProjection: comm.voiceProjection,
            communicationText: relayCopy,
            communicationMood: 'focus',
            dialogue: event.dialogue,
            smartTransfer: {
              id: `xfer_${rigBaseId}`,
              kind: 'portal',
              fromUV: senderStartUV,
              toUV: recipientCurrentUV,
              outputKind: carriedProp.carrierKind,
              label: event.title ?? 'Dossier',
              instant: true,
            },
            sceneIntent: intentRes.intent,
            useSilhouettePresentation: true,
          },
        ];
      }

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
        obstacles: walkObstacles,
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
              obstacles: walkObstacles,
              visualBounds: visualRigBounds,
            })
          : null;

      const origSlot = findGroupSlotByKey(groups, senderAg.stationKey);
      const origStillAvailable =
        origSlot !== null &&
        hasRoom(rooms, origSlot.ru, origSlot.rv) &&
        isPointWalkable(rooms, origSlot.walkU, origSlot.walkV, walkObstacles) &&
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
      const returnBubble: BubbleKind = null;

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
        if (safeSlot && isPointWalkable(rooms, safeSlot.walkU, safeSlot.walkV, walkObstacles)) {
          returnUV = { u: safeSlot.u, v: safeSlot.v };
          returnWalkUV = { u: safeSlot.walkU, v: safeSlot.walkV };
          returnPose = safeSlot.pose;
          returnFacing = safeSlot.facing;
          returnStationKey = safeSlot.key;
          returnGroupKey = safeSlot.groupKey;
          returnChairSlot = safeSlot.chairSlot;
          returnStatus = safeSlot.status;
          returnActivity = safeSlot.activity;
        } else {
          const near =
            findNearestWalkableUV(rooms, senderStartUV.u, senderStartUV.v, walkObstacles) ??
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
          : buildWalkWaypoints(rooms, handoffPoint, returnWalkUV, walkObstacles);

        const stationRef = stationRefFromGroup(
          physCand.group,
          physCand.capability,
          physCand.targetUV,
          rooms,
        );
        stationRef.slotKey = physCand.actorSlot.key;

        const partnerUV = { u: partnerTarget.u, v: partnerTarget.v };
        const effectiveMode: StageConversationMode = degradedInPlace ? comm.mode : 'co_room';
        const effectiveVoice =
          degradedInPlace && comm.mode === 'holo_comms' ? comm.voiceProjection : null;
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
            targetFacingOverride:
              effectiveMode === 'holo_comms' && effectiveVoice?.speakerBustUV
                ? facingFromDelta(
                    effectiveVoice.speakerBustUV.u - recipientCurrentUV.u,
                    effectiveVoice.speakerBustUV.v - recipientCurrentUV.v,
                  )
                : facingFromDelta(handoffPoint.u - partnerUV.u, handoffPoint.v - partnerUV.v),
            targetPoseOverride:
              recipientAg.pose === 'sit_desk' && effectiveMode === 'co_room'
                ? 'stand_tablet'
                : recipientAg.pose,
            restoreTargetPose: recipientAg.pose,
            restoreTargetFacing: recipientAg.facing,
            targetStatusOverride: 'RECEIVED DOSSIER',
            targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${AGENT_ROSTER[senderId]?.name ?? senderId}`,
            targetBubbleOverride: null,
            conversationMode: effectiveMode,
            voiceProjection: effectiveVoice,
            communicationText: relayCopy,
            communicationMood: 'focus',
            dialogue: event.dialogue,
            smartTransfer: {
              id: `xfer_${rigBaseId}`,
              kind: 'portal',
              fromUV: handoffPoint,
              toUV: effectiveMode === 'holo_comms' ? recipientCurrentUV : partnerUV,
              outputKind: carriedProp.carrierKind,
              label: event.title ?? 'Dossier',
              instant: degradedInPlace && effectiveMode === 'holo_comms',
            },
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
            endBubble: null,
            sceneIntent: intentRes.intent,
            useSilhouettePresentation: true,
          });
        }
        return acts;
      }

      if (rigRes) {
        const senderApproach = rigRes.actorApproach;
        const recipientApproach = rigRes.partnerApproach ?? senderApproach;
        const returnCheck = buildWalkWaypoints(
          rooms,
          senderApproach,
          returnWalkUV,
          walkObstacles,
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
            targetPoseOverride: recipientAg.pose === 'sit_desk' ? 'stand_tablet' : recipientAg.pose,
            restoreTargetPose: recipientAg.pose,
            restoreTargetFacing: recipientAg.facing,
            targetStatusOverride: 'RECEIVED DOSSIER',
            targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${senderProfile.name}`,
            targetBubbleOverride: null,
            conversationMode: 'co_room',
            communicationText: relayCopy,
            communicationMood: 'focus',
            dialogue: event.dialogue,
            smartTransfer: {
              id: `xfer_${rigBaseId}`,
              kind: 'portal',
              fromUV: senderApproach,
              toUV: recipientApproach,
              outputKind: carriedProp.carrierKind,
              label: event.title ?? 'Dossier',
            },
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
            endBubble: null,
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
        comm.mode === 'co_room' &&
        isPointWalkable(rooms, partnerTarget.walkUV.u, partnerTarget.walkUV.v, walkObstacles);
      const { waypoints: fallbackOut, degradedInPlace } = partnerSafe
        ? buildWalkWaypoints(rooms, senderStartUV, partnerTarget.walkUV, walkObstacles)
        : { waypoints: [], degradedInPlace: true };
      const handoffPoint = degradedInPlace ? senderStartUV : partnerTarget.walkUV;
      const { waypoints: fallbackReturn } = degradedInPlace
        ? { waypoints: [] }
        : buildWalkWaypoints(rooms, handoffPoint, returnWalkUV, walkObstacles);
      const recipientUV = getAgentCurrentUV(recipientAg, rooms);
      const fallbackMode: StageConversationMode = degradedInPlace ? comm.mode : 'co_room';
      const fallbackVoice =
        fallbackMode === 'holo_comms' ? comm.voiceProjection : null;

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
          endBubble: null,
          carriedProp,
          targetFacingOverride:
            fallbackMode === 'holo_comms' && fallbackVoice?.speakerBustUV
              ? facingFromDelta(
                  fallbackVoice.speakerBustUV.u - recipientUV.u,
                  fallbackVoice.speakerBustUV.v - recipientUV.v,
                )
              : facingFromDelta(handoffPoint.u - recipientUV.u, handoffPoint.v - recipientUV.v),
          targetPoseOverride:
            recipientAg.pose === 'sit_desk' && fallbackMode === 'co_room'
              ? 'stand_tablet'
              : recipientAg.pose,
          restoreTargetPose: recipientAg.pose,
          restoreTargetFacing: recipientAg.facing,
          targetStatusOverride: 'RECEIVED DOSSIER',
          targetActivityOverride: `Received ${event.title ?? 'Dossier'} from ${senderProfile.name}`,
          targetBubbleOverride: null,
          conversationMode: fallbackMode,
          voiceProjection: fallbackVoice,
          communicationText: relayCopy,
          communicationMood: 'focus',
          dialogue: event.dialogue,
          smartTransfer: {
            id: `xfer_${rigBaseId}`,
            kind: 'portal',
            fromUV: handoffPoint,
            toUV: recipientUV,
            outputKind: carriedProp.carrierKind,
            label: event.title ?? 'Dossier',
            instant: fallbackMode === 'holo_comms',
          },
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
          endBubble: null,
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
        obstacles: walkObstacles,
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
              obstacles: walkObstacles,
              visualBounds: visualRigBounds,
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
      let endBubble: BubbleKind = null;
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
        endBubble = null;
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
      const rawTargetCandidate =
        partnerProfile?.id ?? (isAgentId(event.targetAgentId) ? event.targetAgentId : undefined);
      const targetAgentId =
        rawTargetCandidate &&
        rawTargetCandidate !== auditorId &&
        activeIds.includes(rawTargetCandidate) &&
        Boolean(agents[rawTargetCandidate])
          ? rawTargetCandidate
          : undefined;
      const auditorAg = agents[auditorId];
      const targetAg = targetAgentId ? agents[targetAgentId] : undefined;
      const startUV = getAgentCurrentUV(auditorAg, rooms);
      const rawVerdict = 'verdict' in event ? event.verdict : undefined;
      const verdict: AuditVerdict | undefined =
        rawVerdict === 'PASS' || rawVerdict === 'REVISE' ? rawVerdict : undefined;
      const qaStatusLabel =
        verdict === 'REVISE' ? 'QA REVISE' : verdict === 'PASS' ? 'QA PASS' : 'QA SCAN';
      const qaCopy = sanitizeCalloutCopy(
        event.summary ?? event.title,
        verdict === 'REVISE'
          ? 'QA REVISE: flagged notes for revision'
          : verdict === 'PASS'
            ? 'QA PASS: checks verified'
            : 'QA SCAN: inspecting deliverable',
      );
      const qaMood: StageConversationMood =
        verdict === 'REVISE' ? 'revise' : verdict === 'PASS' ? 'approved' : 'focus';

      if (!targetAgentId || !targetAg) {
        return [
          {
            id: `act_qa_notice_${auditorId}`,
            kind: 'qa_over_shoulder',
            eventType: 'qa.completed',
            actorId: auditorId,
            participants: [auditorId],
            station: stationRefFromGroup(
              groups.find((g) => g.groupKey === auditorAg?.groupKey) ?? null,
              'qa_review',
              startUV,
              rooms,
            ),
            waypoints: [],
            offsetMs: 0,
            durationMs: 3000,
            startPose: auditorAg?.pose ?? 'stand_tablet',
            endPose: auditorAg?.pose === 'walk' ? 'stand_tablet' : auditorAg?.pose ?? 'stand_tablet',
            endFacing: auditorAg?.facing ?? 'SE',
            endUV: startUV,
            endWalkOriginUV: startUV,
            endStationKey: auditorAg?.stationKey ?? null,
            endGroupKey: auditorAg?.groupKey ?? null,
            endChairSlot: auditorAg?.chairSlot ?? null,
            endStatus: qaStatusLabel,
            endActivity:
              verdict === 'REVISE'
                ? 'Recorded QA REVISE notice without active target match'
                : verdict === 'PASS'
                  ? 'Recorded QA PASS notice without active target match'
                  : 'Recorded QA scan notice without active target match',
            endBubble: null,
            ...(verdict ? { verdict } : {}),
            qaProbePlan: null,
            ephemeralRigPlan: null,
            conversationMode: 'co_room',
            communicationText: qaCopy,
            communicationMood: qaMood,
            dialogue: event.dialogue,
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
            degradedInPlace: true,
          },
        ];
      }

      const participants: AgentId[] = [auditorId, targetAgentId];
      const targetStartUV = getAgentCurrentUV(targetAg, rooms);
      const initialComm = buildCommunicationChannelForPair({
        cueId: `cue_qa_${rigBaseId}`,
        speakerId: auditorId,
        listenerId: targetAgentId,
        speakerAg: auditorAg,
        listenerAg: targetAg,
        rooms,
        groups,
      });
      const explicitRemoteQa =
        initialComm.mode === 'holo_comms' &&
        Boolean(event.dialogue?.lines.some((line) => line.channel === 'holo_comms'));

      if (explicitRemoteQa) {
        return [
          {
            id: `act_qa_holo_${auditorId}_${targetAgentId}`,
            kind: 'qa_over_shoulder',
            eventType: 'qa.completed',
            actorId: auditorId,
            targetAgentId,
            participants,
            station: stationRefFromGroup(
              groups.find((g) => g.groupKey === auditorAg?.groupKey) ?? null,
              'qa_review',
              startUV,
              rooms,
            ),
            waypoints: [],
            offsetMs: 0,
            durationMs: 3000,
            startPose: 'stand_tablet',
            endPose: 'stand_tablet',
            endFacing: initialComm.voiceProjection?.listenerBustUV
              ? facingFromDelta(
                  initialComm.voiceProjection.listenerBustUV.u - startUV.u,
                  initialComm.voiceProjection.listenerBustUV.v - startUV.v,
                )
              : auditorAg?.facing ?? 'SE',
            endUV: startUV,
            endWalkOriginUV: startUV,
            endStationKey: auditorAg?.stationKey ?? null,
            endGroupKey: auditorAg?.groupKey ?? null,
            endChairSlot: auditorAg?.chairSlot ?? null,
            endStatus: qaStatusLabel,
            endActivity:
              verdict === 'REVISE'
                ? 'Flagged revision notes over remote Holo-Comms scan'
                : verdict === 'PASS'
                  ? 'Stamped QA PASS over remote Holo-Comms verification'
                  : 'Scanning deliverable over remote Holo-Comms',
            endBubble: null,
            ...(verdict ? { verdict } : {}),
            restoreActorPose: auditorAg?.pose,
            restoreActorFacing: auditorAg?.facing,
            restoreTargetPose: targetAg.pose,
            restoreTargetFacing: targetAg.facing,
            targetFacingOverride: initialComm.voiceProjection?.speakerBustUV
              ? facingFromDelta(
                  initialComm.voiceProjection.speakerBustUV.u - targetStartUV.u,
                  initialComm.voiceProjection.speakerBustUV.v - targetStartUV.v,
                )
              : targetAg.facing,
            conversationMode: 'holo_comms',
            voiceProjection: initialComm.voiceProjection,
            communicationText: qaCopy,
            communicationMood: qaMood,
            dialogue: event.dialogue,
            qaProbePlan: {
              id: `qa_${rigBaseId}`,
              runId: event.runId,
              eventId: event.eventId,
              auditorId,
              targetId: targetAgentId,
              ...(verdict ? { verdict } : {}),
              auditorUV: startUV,
              targetUV: targetStartUV,
              remote: true,
            },
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
          },
        ];
      }

      const physCand = findBestPhysicalCandidate({
        rooms,
        groups,
        activeIds,
        agents,
        actorId: auditorId,
        partnerId: targetAgentId,
        actorProfile: AGENT_ROSTER[auditorId],
        partnerProfile: AGENT_ROSTER[targetAgentId],
        intent: 'audit',
        isFuzz: false,
        requiredProp: event.requiredProp ?? null,
        requirePartnerSlot: true,
        preferPartnerSeatedHere: true,
        obstacles: walkObstacles,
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
            obstacles: walkObstacles,
            visualBounds: visualRigBounds,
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
        const resolvedTargetUV = targetDeskSlot
          ? { u: targetDeskSlot.u, v: targetDeskSlot.v }
          : targetStartUV;

        const acts: ChoreographyAct[] = [
          {
            id: `act_qa_${auditorId}_${targetAgentId}`,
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
            endFacing: facingFromDelta(
              resolvedTargetUV.u - endUV.u,
              resolvedTargetUV.v - endUV.v,
            ),
            endUV,
            endWalkOriginUV: walkGoal,
            endStationKey: partnerSlot.key,
            endGroupKey: physCand.group?.groupKey ?? auditorAg?.groupKey ?? null,
            endChairSlot: null,
            endStatus: qaStatusLabel,
            endActivity:
              verdict === 'REVISE'
                ? 'Flagged revision notes during over-the-shoulder scan'
                : verdict === 'PASS'
                  ? 'Stamped QA PASS after over-the-shoulder verification'
                  : 'Scanning deliverable over-the-shoulder',
            endBubble: null,
            ...(verdict ? { verdict } : {}),
            restoreActorPose: auditorAg?.pose,
            restoreActorFacing: auditorAg?.facing,
            restoreTargetPose: targetAg.pose,
            restoreTargetFacing: targetAg.facing,
            targetFacingOverride: facingFromDelta(
              endUV.u - resolvedTargetUV.u,
              endUV.v - resolvedTargetUV.v,
            ),
            targetPoseOverride: targetAg.pose === 'sit_desk' ? 'stand_tablet' : targetAg.pose,
            conversationMode: 'co_room',
            communicationText: qaCopy,
            communicationMood: qaMood,
            dialogue: event.dialogue,
            qaProbePlan: {
              id: `qa_${rigBaseId}`,
              runId: event.runId,
              eventId: event.eventId,
              auditorId,
              targetId: targetAgentId,
              ...(verdict ? { verdict } : {}),
              auditorUV: endUV,
              targetUV: resolvedTargetUV,
              remote: false,
            },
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
            endFacing: facingFromDelta(
              endUV.u - resolvedTargetUV.u,
              endUV.v - resolvedTargetUV.v,
            ),
            endUV: resolvedTargetUV,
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
            id: `act_qa_rig_${auditorId}_${targetAgentId}`,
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
            endStatus: qaStatusLabel,
            endActivity:
              verdict === 'REVISE'
                ? 'Flagged revision notes at Audit Spec Grid'
                : verdict === 'PASS'
                  ? 'Stamped QA PASS at Audit Spec Grid'
                  : 'Scanning deliverable at Audit Spec Grid',
            endBubble: null,
            ...(verdict ? { verdict } : {}),
            qaProbePlan: rigRes.partnerApproach
              ? {
                  id: `qa_${rigBaseId}`,
                  runId: event.runId,
                  eventId: event.eventId,
                  auditorId,
                  targetId: targetAgentId,
                  ...(verdict ? { verdict } : {}),
                  auditorUV: approach,
                  targetUV: rigRes.partnerApproach,
                  remote: false,
                }
              : null,
            conversationMode: 'co_room',
            communicationText: qaCopy,
            communicationMood: qaMood,
            dialogue: event.dialogue,
            ephemeralRigPlan: rigRes.plan,
            sceneIntent: 'audit',
            useSilhouettePresentation: true,
            resolvedViaFallbackRig: true,
          },
        ];
        if (rigRes.partnerApproach) {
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
      const isRemoteFallback = initialComm.mode === 'holo_comms';
      return [
        {
          id: `act_qa_${auditorId}_${targetAgentId}`,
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
          endFacing:
            isRemoteFallback && initialComm.voiceProjection?.listenerBustUV
              ? facingFromDelta(
                  initialComm.voiceProjection.listenerBustUV.u - startUV.u,
                  initialComm.voiceProjection.listenerBustUV.v - startUV.v,
                )
              : facingFromDelta(targetStartUV.u - startUV.u, targetStartUV.v - startUV.v),
          endUV: startUV,
          endWalkOriginUV: startUV,
          endStationKey: auditorAg?.stationKey ?? null,
          endGroupKey: auditorAg?.groupKey ?? null,
          endChairSlot: auditorAg?.chairSlot ?? null,
          endStatus: qaStatusLabel,
          endActivity:
            verdict === 'REVISE'
              ? 'Flagged revision notes during QA verification'
              : verdict === 'PASS'
                ? 'Stamped QA PASS after verification'
                : 'Scanning deliverable during QA verification',
          endBubble: null,
          ...(verdict ? { verdict } : {}),
          restoreActorPose: auditorAg?.pose,
          restoreActorFacing: auditorAg?.facing,
          restoreTargetPose: targetAg.pose,
          restoreTargetFacing: targetAg.facing,
          targetFacingOverride:
            isRemoteFallback && initialComm.voiceProjection?.speakerBustUV
              ? facingFromDelta(
                  initialComm.voiceProjection.speakerBustUV.u - targetStartUV.u,
                  initialComm.voiceProjection.speakerBustUV.v - targetStartUV.v,
                )
              : facingFromDelta(startUV.u - targetStartUV.u, startUV.v - targetStartUV.v),
          conversationMode: initialComm.mode,
          voiceProjection: isRemoteFallback ? initialComm.voiceProjection : null,
          communicationText: qaCopy,
          communicationMood: qaMood,
          dialogue: event.dialogue,
          qaProbePlan: {
            id: `qa_${rigBaseId}`,
            runId: event.runId,
            eventId: event.eventId,
            auditorId,
            targetId: targetAgentId,
            ...(verdict ? { verdict } : {}),
            auditorUV: startUV,
            targetUV: targetStartUV,
            remote: isRemoteFallback,
          },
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
          endBubble: null,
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
      const canonicalOutbox = resolveCanonicalOutboxPlacement(rooms, groups);
      const outRes = resolveStationByCapability('outbox', rooms, groups, agents);
      const outGroup = canonicalOutbox?.group ?? outRes.group;
      const outSlot =
        !canonicalOutbox?.compactAtRoundtable && outGroup
          ? outGroup.archetype === 'seat_with_partners'
            ? outGroup.primarySeat
            : outGroup.archetype === 'sofa2'
              ? outGroup.cushions[0]
              : outGroup.soloSlot
          : null;
      const walkTarget = canonicalOutbox
        ? canonicalOutbox.approachUV
        : outSlot
          ? { u: outSlot.walkU, v: outSlot.walkV }
          : startUV;
      const outWalkSafe = canonicalOutbox
        ? isPointWalkable(rooms, walkTarget.u, walkTarget.v, walkObstacles)
        : false;
      const { waypoints, degradedInPlace } = outWalkSafe
        ? buildWalkWaypoints(rooms, startUV, walkTarget, walkObstacles)
        : { waypoints: [], degradedInPlace: true };
      const endUV = !degradedInPlace && canonicalOutbox
        ? outSlot
          ? { u: outSlot.u, v: outSlot.v }
          : { ...canonicalOutbox.approachUV }
        : startUV;
      const monumentUV = canonicalOutbox ? { ...canonicalOutbox.monumentUV } : endUV;
      const stationRef: ChoreographyTargetStationRef = canonicalOutbox
        ? {
            groupKey: canonicalOutbox.group.groupKey,
            slotKey: outSlot?.key ?? null,
            roomKey: canonicalOutbox.roomKey,
            subKey: canonicalOutbox.group.subKey,
            capability: 'outbox',
            label: canonicalOutbox.destinationLabel,
            uv: monumentUV,
          }
        : stationRefFromGroup(outRes.group, 'outbox', endUV, rooms);
      const outputNum = event.outputNumber;
      const resolvedKind = event.outputKind ?? event.priorOutputKind;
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
      const celebCfg = resolveCelebrationForOutputKind(resolvedKind);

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
          endFacing: outSlot?.facing ?? facingFromDelta(monumentUV.u - endUV.u, monumentUV.v - endUV.v),
          endUV,
          endWalkOriginUV: degradedInPlace ? startUV : walkTarget,
          endStationKey: outSlot?.key ?? authorAg?.stationKey ?? null,
          endGroupKey: canonicalOutbox?.group.groupKey ?? outRes.group?.groupKey ?? authorAg?.groupKey ?? null,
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
          conversationMode: 'co_room',
          communicationText: outputNum
            ? `Sealed OUTPUT #${outputNum}`
            : 'Sealed verified Output',
          communicationMood: 'approved',
          smartTransfer: canonicalOutbox
            ? {
                id: `drone_${rigBaseId}`,
                kind: 'drone',
                fromUV: degradedInPlace ? startUV : endUV,
                toUV: monumentUV,
                outputNumber: outputNum,
                outputKind: resolvedKind,
                label: event.outputTitle ?? (outputNum ? `OUTPUT #${outputNum}` : 'Output'),
              }
            : null,
          celebrationPlan: {
            archiveIdentityKey: `${event.runId ?? 'run'}:${event.eventId ?? outputNum ?? rigBaseId}`,
            kind: celebCfg.kind,
            pose: celebCfg.pose,
            ...(resolvedKind ? { outputKind: resolvedKind } : {}),
            ...(celebCfg.useThemeFallback ? { useThemeFallback: true } : {}),
            anchorUV: monumentUV,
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
    partnerId = targetAgentField && targetAgentField !== actorId ? targetAgentField : undefined;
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
  overallProgress: number,
): PropPresentationOverride[] {
  const rigPhase = ov.substituteHoloEasel ? evaluateEphemeralRigPhase(overallProgress) : null;
  const nextEntry: PropPresentationOverride = {
    roomKey: ov.roomKey,
    placementKey: ov.placementKey,
    ...(ov.propKey === 'whiteboard' ? { whiteboardSlide: ov.nextSlide } : {}),
    ...(ov.propKey === 'holo_table' ? { holoProjectorMode: ov.nextSlide } : {}),
    ...(ov.propKey === 'cmd_desk' ? { cmdScreenSlide: ov.nextSlide } : {}),
    ...(ov.substituteHoloEasel
      ? {
          substituteHoloEasel: true,
          rigId: ov.rigId,
          anchorUV: ov.anchorUV ? { ...ov.anchorUV } : undefined,
          rigPhase: rigPhase?.phase ?? 'active',
          rigPhaseProgress: rigPhase?.phaseProgress ?? clampUnitProgress(overallProgress),
        }
      : {}),
  };
  const filtered = (existing ?? []).filter(
    (entry) => !(entry.roomKey === ov.roomKey && entry.placementKey === ov.placementKey),
  );
  return [...filtered, nextEntry];
}

function emitConversationCueSlice(
  working: StageWorldSnapshot,
  act: ChoreographyAct,
  clampedT: number,
  defaultStart: number,
  defaultEnd: number,
): void {
  if (clampedT >= 0.99) return;
  const tailRatio = Math.min(0.24, 600 / Math.max(1, act.durationMs));
  const actorAg = working.agents[act.actorId];

  if (act.voiceProjection && clampedT >= 0.04) {
    (working.voiceProjections ??= []).push({
      id: `vp_${act.id}`,
      cueId: act.voiceProjection.cueId,
      speakerId: act.voiceProjection.speakerId,
      listenerId: act.voiceProjection.listenerId,
      ...(act.voiceProjection.speakerBustUV
        ? { speakerBustUV: { ...act.voiceProjection.speakerBustUV } }
        : {}),
      ...(act.voiceProjection.listenerBustUV
        ? { listenerBustUV: { ...act.voiceProjection.listenerBustUV } }
        : {}),
      fromUV: { ...act.voiceProjection.fromUV },
      toUV: { ...act.voiceProjection.toUV },
      progress: clampUnitProgress((clampedT - 0.04) / 0.94),
      ...(act.voiceProjection.speakerBustFacing
        ? { speakerBustFacing: act.voiceProjection.speakerBustFacing }
        : {}),
      ...(act.voiceProjection.listenerBustFacing
        ? { listenerBustFacing: act.voiceProjection.listenerBustFacing }
        : {}),
    });
  }

  if (act.dialogue && act.dialogue.lines.length > 0) {
    act.dialogue.lines.forEach((line, idx) => {
      const lineStart = Math.max(0.02, Math.min(0.94, line.offsetRatio));
      const lineEnd = Math.min(0.99, lineStart + Math.max(0.08, line.durationRatio) + tailRatio);
      if (clampedT < lineStart || clampedT >= lineEnd) return;
      const speakerAg = working.agents[line.speakerId];
      if (!speakerAg || isAgentAwaitingGate(speakerAg)) return;
      (working.conversationCallouts ??= []).push({
        id: `${act.id}_line_${idx}`,
        cueId: act.voiceProjection?.cueId ?? act.id,
        speakerId: line.speakerId,
        ...(line.listenerId ?? act.targetAgentId
          ? { listenerId: line.listenerId ?? act.targetAgentId }
          : {}),
        mode: line.channel ?? act.conversationMode ?? 'co_room',
        mood: line.mood,
        text: sanitizeCalloutCopy(line.text, 'Coordinating workflow step'),
        progress: clampUnitProgress((clampedT - lineStart) / Math.max(0.05, lineEnd - lineStart)),
      });
    });
    return;
  }

  if (act.communicationText && actorAg && !isAgentAwaitingGate(actorAg)) {
    const endBound = Math.min(0.99, defaultEnd + tailRatio);
    if (clampedT >= defaultStart && clampedT < endBound) {
      (working.conversationCallouts ??= []).push({
        id: `${act.id}_cue`,
        cueId: act.voiceProjection?.cueId ?? act.id,
        speakerId: act.actorId,
        ...(act.targetAgentId ? { listenerId: act.targetAgentId } : {}),
        mode: act.conversationMode ?? 'co_room',
        mood: act.communicationMood ?? 'focus',
        text: act.communicationText,
        progress: clampUnitProgress(
          (clampedT - defaultStart) / Math.max(0.05, endBound - defaultStart),
        ),
      });
    }
  }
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
  overallProgress: number = localT,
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
      actorAg.bubble = null;
      if (
        (isComplete || clampedT >= 0.92) &&
        act.restoreActorPose &&
        !isAgentAwaitingGate(actorAg)
      ) {
        actorAg.pose = act.restoreActorPose;
        if (act.restoreActorFacing) actorAg.facing = act.restoreActorFacing;
      }
    }

    if (isCurrentAct && clampedT < 0.99) {
      emitConversationCueSlice(working, act, clampedT, 0.05, 0.95);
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
          overallProgress,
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
      actorAg.bubble = null;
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
    actorAg.bubble = null;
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
        overallProgress,
      );
    }
    if (isCurrentAct && clampedT < 0.99) {
      emitConversationCueSlice(working, act, clampedT, 0.05, 0.95);
    }
    return;
  }

  if (act.kind === 'dossier_handoff') {
    const recipientAg = act.targetAgentId
      ? ensureAgentPresentInWorking(working, act.targetAgentId)
      : undefined;
    const isInstantPortal = Boolean(act.smartTransfer?.instant);
    const transitStart = isInstantPortal ? 0.25 : 0.58;
    const transitEnd = isInstantPortal ? 0.80 : 0.78;
    const midpointT = (transitStart + transitEnd) / 2;

    if (isCurrentAct && clampedT < 0.99) {
      emitConversationCueSlice(
        working,
        act,
        clampedT,
        isInstantPortal ? 0.06 : 0.48,
        0.78,
      );
    }

    if (clampedT < transitStart) {
      const walkT = clampedT / transitStart;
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
        actorAg.pose = isInstantPortal ? actorAg.pose : 'stand_tablet';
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

    if (clampedT < transitEnd) {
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
      if (!isInstantPortal) {
        actorAg.chairSlot = null;
      }
      if (recipientAg) {
        actorAg.facing = act.ephemeralRigPlan
          ? facingFromDelta(act.ephemeralRigPlan.u - handoffUV.u, act.ephemeralRigPlan.v - handoffUV.v)
          : isInstantPortal && act.voiceProjection?.listenerBustUV
            ? facingFromDelta(
                act.voiceProjection.listenerBustUV.u - handoffUV.u,
                act.voiceProjection.listenerBustUV.v - handoffUV.v,
              )
            : facingFromDelta(recipientAg.u - handoffUV.u, recipientAg.v - handoffUV.v);
        if (!isAgentAwaitingGate(recipientAg)) {
          if (act.targetPoseOverride) recipientAg.pose = act.targetPoseOverride;
          if (act.targetFacingOverride) recipientAg.facing = act.targetFacingOverride;
          if (act.targetStatusOverride) recipientAg.status = act.targetStatusOverride;
          if (act.targetActivityOverride) recipientAg.activity = act.targetActivityOverride;
          recipientAg.bubble = null;
          if (isCurrentAct && act.useSilhouettePresentation && act.targetAgentId) {
            applySilhouetteIfActive(
              working,
              act.targetAgentId,
              (clampedT - transitStart) / Math.max(0.05, transitEnd - transitStart),
            );
          }
        } else {
          recipientAg.bubble = null;
        }
      }
      actorAg.status = 'HANDOFF';
      actorAg.bubble = null;
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = {
          ...act.carriedProp,
          ...(act.carriedProp.carrierKind ? { carrierPhase: 'handoff' } : {}),
          inTransit: true,
        };
      }
      if (act.smartTransfer && isCurrentAct) {
        const portalProgress = clampUnitProgress(
          (clampedT - transitStart) / Math.max(0.05, transitEnd - transitStart),
        );
        const phase = clampedT < midpointT ? 'depart' : 'arrive';
        const anchor = phase === 'depart' ? act.smartTransfer.fromUV : act.smartTransfer.toUV;
        (working.smartTransfers ??= []).push({
          id: act.smartTransfer.id,
          kind: 'portal',
          phase,
          actorId: act.actorId,
          ...(act.targetAgentId ? { targetAgentId: act.targetAgentId } : {}),
          fromUV: { ...act.smartTransfer.fromUV },
          toUV: { ...act.smartTransfer.toUV },
          pairToUV: { ...act.smartTransfer.toUV },
          u: anchor.u,
          v: anchor.v,
          z: 18,
          progress: portalProgress,
          ...(act.smartTransfer.outputKind ? { outputKind: act.smartTransfer.outputKind } : {}),
          ...(act.smartTransfer.label ? { label: act.smartTransfer.label } : {}),
        });
      }
      const handoffT = (clampedT - transitStart) / Math.max(0.05, transitEnd - transitStart);
      if (
        isCurrentAct &&
        act.propPresentationOverride &&
        handoffT >= act.propPresentationOverride.minInteractFraction
      ) {
        working.propPresentationOverrides = appendTargetedOverride(
          working.propPresentationOverrides,
          act.propPresentationOverride,
          overallProgress,
        );
      }
      return;
    }

    // Phase 3: Recipient preserves update, sender returns to original/safe Slot
    if (recipientAg) {
      if (!isAgentAwaitingGate(recipientAg)) {
        if (act.targetStatusOverride) recipientAg.status = act.targetStatusOverride;
        if (act.targetActivityOverride) recipientAg.activity = act.targetActivityOverride;
        recipientAg.bubble = null;
        if (isComplete || clampedT >= 0.98) {
          if (act.restoreTargetPose) recipientAg.pose = act.restoreTargetPose;
          if (act.restoreTargetFacing) recipientAg.facing = act.restoreTargetFacing;
        }
      } else {
        recipientAg.bubble = null;
      }
    }
    delete working.carriedByAgent[act.actorId];

    const retT = (clampedT - transitEnd) / Math.max(0.05, 1 - transitEnd);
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
      actorAg.bubble = null;
    }
    return;
  }

  if (act.kind === 'qa_over_shoulder') {
    const scanStart = act.waypoints.length >= 2 ? 0.38 : 0.05;
    const partnerAg = act.targetAgentId ? working.agents[act.targetAgentId] : undefined;

    if (isCurrentAct && clampedT < 0.99) {
      emitConversationCueSlice(working, act, clampedT, scanStart, 0.97);
    }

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

      if (partnerAg && !isAgentAwaitingGate(partnerAg)) {
        if (clampedT >= 0.98 || isComplete) {
          if (act.restoreTargetPose) partnerAg.pose = act.restoreTargetPose;
          if (act.restoreTargetFacing) partnerAg.facing = act.restoreTargetFacing;
        } else if (clampedT >= scanStart) {
          if (act.targetPoseOverride) partnerAg.pose = act.targetPoseOverride;
          if (act.targetFacingOverride) partnerAg.facing = act.targetFacingOverride;
        }
      }

      if ((clampedT >= 0.98 || isComplete) && !isAgentAwaitingGate(actorAg)) {
        if (act.restoreActorPose) actorAg.pose = act.restoreActorPose;
        if (act.restoreActorFacing) actorAg.facing = act.restoreActorFacing;
      }

      if (
        act.qaProbePlan &&
        partnerAg &&
        clampedT >= scanStart &&
        clampedT < 0.99
      ) {
        const probeT = clampUnitProgress((clampedT - scanStart) / (0.99 - scanStart));
        const angle = probeT * Math.PI * 1.5;
        const midU = act.qaProbePlan.remote
          ? act.qaProbePlan.auditorUV.u + 0.32
          : act.qaProbePlan.auditorUV.u * 0.45 + act.qaProbePlan.targetUV.u * 0.55;
        const midV = act.qaProbePlan.remote
          ? act.qaProbePlan.auditorUV.v + 0.16
          : act.qaProbePlan.auditorUV.v * 0.45 + act.qaProbePlan.targetUV.v * 0.55;
        (working.qaProbes ??= []).push({
          id: act.qaProbePlan.id,
          ...(act.qaProbePlan.runId ? { runId: act.qaProbePlan.runId } : {}),
          ...(act.qaProbePlan.eventId ? { eventId: act.qaProbePlan.eventId } : {}),
          auditorId: act.qaProbePlan.auditorId,
          targetId: act.qaProbePlan.targetId,
          ...(act.qaProbePlan.verdict ? { verdict: act.qaProbePlan.verdict } : {}),
          orbUV: {
            u: +(midU + Math.cos(angle) * 0.24).toFixed(3),
            v: +(midV + Math.sin(angle) * 0.24).toFixed(3),
          },
          orbZ: 72,
          targetUV: { ...act.qaProbePlan.targetUV },
          targetZ: 56,
          progress: probeT,
          ...(act.qaProbePlan.remote ? { remote: true } : {}),
        });
        if (act.ephemeralRigPlan?.kind !== 'audit_spec_grid') {
          working.auditProbes.push({
            auditorId: act.actorId,
            targetId: act.qaProbePlan.targetId,
            verdict: act.verdict ?? 'PASS',
            fromUV: { u: actorAg.u, v: actorAg.v },
            toUV: { ...act.qaProbePlan.targetUV },
          });
        }
      }
      if (
        isCurrentAct &&
        act.propPresentationOverride &&
        clampedT < 1 &&
        (clampedT - scanStart) / Math.max(0.05, 1 - scanStart) >=
          act.propPresentationOverride.minInteractFraction
      ) {
        working.propPresentationOverrides = appendTargetedOverride(
          working.propPresentationOverrides,
          act.propPresentationOverride,
          overallProgress,
        );
      }
      if (isCurrentAct && act.useSilhouettePresentation && act.targetAgentId && clampedT < 0.999) {
        applySilhouetteIfActive(
          working,
          act.targetAgentId,
          (clampedT - scanStart) / Math.max(0.05, 1 - scanStart),
        );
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
      actorAg.bubble = null;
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
    const walkCutoff = act.waypoints.length >= 2 ? 0.50 : 0.08;

    if (clampedT < walkCutoff) {
      if (act.waypoints.length >= 2) {
        const walkT = clampedT / walkCutoff;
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
        if (isReplay) {
          const trail = buildFootstepsAlongWaypoints(act.actorId, act.waypoints, walkT, center);
          if (trail) working.footstepTrails.push(trail);
        }
      } else {
        actorAg.pose = 'stand_tablet';
        actorAg.status = 'CARRYING OUTPUT';
      }
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = {
          ...act.carriedProp,
          ...(act.carriedProp.carrierKind ? { carrierPhase: 'carry' } : {}),
        };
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
    actorAg.bubble = null;

    if (clampedT < 0.85) {
      actorAg.status = 'DISPATCHING DRONE';
      actorAg.activity = act.endActivity ?? 'Quad-Drone flying Output to Outbox';
      if (act.carriedProp) {
        working.carriedByAgent[act.actorId] = {
          ...act.carriedProp,
          ...(act.carriedProp.carrierKind ? { carrierPhase: 'seal' } : {}),
          inTransit: true,
        };
      }
      if (act.smartTransfer && isCurrentAct) {
        const droneT = clampUnitProgress((clampedT - walkCutoff) / (0.85 - walkCutoff));
        const pose = computeDroneFlightPose(act.smartTransfer.fromUV, act.smartTransfer.toUV, droneT);
        (working.smartTransfers ??= []).push({
          id: act.smartTransfer.id,
          kind: 'drone',
          phase: pose.phase,
          actorId: act.actorId,
          fromUV: { ...act.smartTransfer.fromUV },
          toUV: { ...act.smartTransfer.toUV },
          u: pose.u,
          v: pose.v,
          z: pose.z,
          headingDeg: pose.headingDeg,
          progress: droneT,
          ...(typeof act.smartTransfer.outputNumber === 'number'
            ? { outputNumber: act.smartTransfer.outputNumber }
            : {}),
          ...(act.smartTransfer.outputKind ? { outputKind: act.smartTransfer.outputKind } : {}),
          ...(act.smartTransfer.label ? { label: act.smartTransfer.label } : {}),
        });
      }
      return;
    }

    // Arrival & commit (>= 0.85)
    actorAg.status = act.endStatus ?? 'SEALED OUTPUT';
    actorAg.activity = act.endActivity ?? 'Sealed verified Output at Outbox';
    delete working.carriedByAgent[act.actorId];

    if (act.propPatch) {
      working.propState = { ...working.propState, ...act.propPatch };
    }
    if (
      typeof act.outputNumber === 'number' &&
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

    if (isCurrentAct && clampedT < 0.99) {
      const arrivalProgress = clampUnitProgress((clampedT - 0.85) / 0.14);
      working.outboxArrivalProgress = arrivalProgress;
      emitConversationCueSlice(working, act, clampedT, 0.85, 0.98);
      if (act.celebrationPlan) {
        const castAgentIds = [...working.activeAgentIds];
        const durationMs = 1400;
        const agentBeats: StageCelebrationAgentBeat[] = castAgentIds.map((aid, idx) => {
          const ag = working.agents[aid];
          const overlayOnly = Boolean(
            ag && (isAgentAwaitingGate(ag) || ag.path.length > 0 || ag.status === 'WALKING'),
          );
          if (ag && !overlayOnly) {
            ag.pose = act.celebrationPlan!.pose;
          }
          const staggerOffsetRatio = Math.min(0.65, (idx * 80) / durationMs);
          return {
            agentId: aid,
            uv: ag ? { u: ag.u, v: ag.v } : { ...act.celebrationPlan!.anchorUV },
            pose: act.celebrationPlan!.pose,
            progress: clampUnitProgress(
              (arrivalProgress - staggerOffsetRatio) / Math.max(0.1, 1 - staggerOffsetRatio),
            ),
            overlayOnly,
          };
        });
        (working.celebrations ??= []).push({
          id: `celeb_${act.id}`,
          archiveIdentityKey: act.celebrationPlan.archiveIdentityKey,
          kind: act.celebrationPlan.kind,
          pose: act.celebrationPlan.pose,
          ...(act.celebrationPlan.outputKind ? { outputKind: act.celebrationPlan.outputKind } : {}),
          ...(act.celebrationPlan.useThemeFallback ? { useThemeFallback: true } : {}),
          anchorUV: { ...act.celebrationPlan.anchorUV },
          castAgentIds,
          agentBeats,
          progress: arrivalProgress,
          durationMs,
        });
      }
    }
  }
}

export interface StageFocusCameraInsets {
  topInsetPx?: number;
  bottomInsetPx?: number;
  leftInsetPx?: number;
  rightInsetPx?: number;
}

function hasPositiveChromeInsets(insets?: StageFocusCameraInsets): boolean {
  if (!insets) return false;
  return (
    (insets.topInsetPx ?? 0) > 0 ||
    (insets.bottomInsetPx ?? 0) > 0 ||
    (insets.leftInsetPx ?? 0) > 0 ||
    (insets.rightInsetPx ?? 0) > 0
  );
}

export function computeFocusCameraForSnapshot(
  working: StageWorldSnapshot,
  acts: readonly ChoreographyAct[],
  viewportSize: { width: number; height: number },
  viewportMode: 'desktop' | 'mobile',
  chromeInsets?: StageFocusCameraInsets,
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

  const useMeasured = hasPositiveChromeInsets(chromeInsets);
  const topInsetPx = useMeasured
    ? Math.max(viewportMode === 'mobile' ? 12 : 64, chromeInsets?.topInsetPx ?? 0)
    : viewportMode === 'mobile'
      ? 96
      : 112;
  const bottomInsetPx = useMeasured
    ? Math.max(viewportMode === 'mobile' ? 12 : 64, chromeInsets?.bottomInsetPx ?? 0)
    : viewportMode === 'mobile'
      ? 68
      : 74;
  const leftInsetPx = useMeasured ? Math.max(0, chromeInsets?.leftInsetPx ?? 0) : 0;
  const rightInsetPx = useMeasured ? Math.max(0, chromeInsets?.rightInsetPx ?? 0) : 0;

  const frame = computePortraitCamera(bounds, viewportSize.width, viewportSize.height, {
    topInsetPx,
    bottomInsetPx,
    leftInsetPx,
    rightInsetPx,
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
    chromeInsets?: StageFocusCameraInsets;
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
  working.voiceProjections = [];
  working.conversationCallouts = [];
  working.qaProbes = [];
  working.smartTransfers = [];
  working.celebrations = [];
  working.outboxArrivalProgress = null;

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

    applyActSliceToWorking(working, act, localT, isCurrentAct, opts.isReplay, center, progress);
    if (
      !isCurrentAct &&
      act.kind === 'command_briefing' &&
      act.eventType === 'task.assigned' &&
      timeMs > act.offsetMs + dur &&
      timeMs <= act.offsetMs + dur + 600 &&
      progress < 0.99
    ) {
      const tailFrac = 0.72 + ((timeMs - (act.offsetMs + dur)) / 600) * 0.25;
      emitConversationCueSlice(working, act, Math.min(0.98, tailFrac), 0.05, 0.95);
    }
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
      for (const pid of (working.celebrations ?? []).flatMap((c) => c.castAgentIds)) {
        participantIds.add(pid);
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
    opts.chromeInsets,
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
  const canonicalOutbox = exactOutbox ? null : resolveCanonicalOutboxPlacement(rooms, groups);
  const outboxGroup = exactOutbox ?? canonicalOutbox?.group ?? null;

  if (!exactOutbox && canonicalOutbox) {
    targetPoints.push({ ...canonicalOutbox.monumentUV });
  } else if (outboxGroup) {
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

  const nextAgents = /* SAFETY: populated for orderedCast AgentId keys below */ {} as Record<AgentId, AgentRuntimeState>;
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
        bubble: null,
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
      bubble: null,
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
      ? snapshot.propPresentationOverrides.map((o) => ({
          ...o,
          ...(o.anchorUV ? { anchorUV: { ...o.anchorUV } } : {}),
        }))
      : [],
    agentPresentation: filteredPresentation,
    voiceProjections: (snapshot.voiceProjections ?? [])
      .filter((vp) => castSet.has(vp.speakerId) || castSet.has(vp.listenerId))
      .map(cloneVoiceProjection),
    conversationCallouts: (snapshot.conversationCallouts ?? [])
      .filter((c) => castSet.has(c.speakerId))
      .map((c) => ({ ...c })),
    qaProbes: (snapshot.qaProbes ?? [])
      .filter((p) => castSet.has(p.auditorId) && castSet.has(p.targetId))
      .map(cloneQaProbe),
    smartTransfers: (snapshot.smartTransfers ?? [])
      .filter((x) => castSet.has(x.actorId))
      .map(cloneSmartTransfer),
    celebrations: (snapshot.celebrations ?? [])
      .map((c) => ({
        ...cloneCelebrationCue(c),
        castAgentIds: c.castAgentIds.filter((id) => castSet.has(id)),
        agentBeats: c.agentBeats
          .filter((b) => castSet.has(b.agentId))
          .map((b) => ({ ...b, uv: { ...b.uv } })),
      }))
      .filter((c) => c.castAgentIds.length > 0),
    outboxArrivalProgress: snapshot.outboxArrivalProgress ?? null,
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

function buildRuntimeEventFromBlockDescriptor(
  descriptor: {
    threadId: string;
    issueNumber?: number;
    prNumber?: number;
    outputKind?: OutputKind;
    outputTitle?: string;
  },
  turn: {
    blockId: string;
    phase: string;
    eventType: RuntimeEvent['event'];
    actorId: AgentId;
    targetAgentId?: AgentId;
    fromAgentId?: AgentId;
    toAgentId?: AgentId;
    role: RoleId;
    station: string;
    verdict?: AuditVerdict;
    decision?: string;
    outputKind?: OutputKind;
    startedAt: string;
    endedAt: string;
    durationMs: number;
    headline: string;
    detail: string;
    dialogue?: DialogueExchange;
  },
  priorOutputKind?: OutputKind,
): RuntimeEvent {
  const base = {
    eventId: turn.blockId,
    ts: turn.endedAt,
    lifecycle: 'completed' as const,
    startedAt: turn.startedAt,
    endedAt: turn.endedAt,
    durationMs: turn.durationMs,
    runId: descriptor.threadId,
    issue: descriptor.issueNumber,
    pr: descriptor.prNumber,
    agentId: turn.actorId,
    from: turn.fromAgentId ?? turn.actorId,
    to: turn.toAgentId ?? turn.targetAgentId,
    role: turn.role,
    station: turn.station,
    title: turn.headline,
    summary: turn.detail,
    ...(turn.outputKind ? { outputKind: turn.outputKind } : {}),
    ...(priorOutputKind ? { priorOutputKind } : {}),
    ...(turn.dialogue ? { dialogue: turn.dialogue } : {}),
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
    case 'qa.completed': {
      if (turn.verdict === 'PASS' || turn.verdict === 'REVISE') {
        return {
          ...base,
          event: 'qa.completed',
          to: turn.toAgentId ?? turn.targetAgentId ?? 'ara',
          ...(turn.targetAgentId ? { targetAgentId: turn.targetAgentId } : {}),
          verdict: turn.verdict,
        };
      }
      return {
        ...base,
        event: 'tool.invoked',
        tool: 'qa_scan',
      };
    }
    case 'hitl.requested':
      return {
        ...base,
        event: 'hitl.requested',
        to: 'owner',
        gateId: `${descriptor.threadId}-gate`,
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
        gateId: `${descriptor.threadId}-gate`,
        decision:
          turn.decision === 'rejected' || turn.decision === 'revisions_requested'
            ? 'revisions_requested'
            : 'approved',
      };
    case 'output.archived':
      return {
        ...base,
        event: 'output.archived',
        to: 'archive',
        outputNumber: descriptor.prNumber,
        outputTitle: descriptor.outputTitle ?? turn.headline,
        markdownBody: `${turn.detail}\n\nOutput Kind: ${turn.outputKind ?? descriptor.outputKind ?? 'code_pr'}${descriptor.issueNumber ? ` | Issue #${descriptor.issueNumber}` : ''}${descriptor.prNumber ? ` | PR #${descriptor.prNumber}` : ''}`,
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

function compareAscii(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function parseStrictUtcMs(ts: string | undefined): number {
  if (!ts || typeof ts !== 'string') return Number.NaN;
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function summarizeBlockLogs(logs: readonly BlockLogEntry[]): BlockLogSummary {
  const countsByKind: Record<BlockLogKind, number> = {
    comms: 0,
    tool_read: 0,
    tool_edit: 0,
    command: 0,
    test_check: 0,
    verdict: 0,
    git: 0,
  };
  for (const log of logs) {
    countsByKind[log.kind] = (countsByKind[log.kind] ?? 0) + 1;
  }
  return {
    total: logs.length,
    countsByKind,
  };
}

export function normalizeBlockLogs(
  blockStartMs: number,
  entries: readonly Omit<BlockLogEntry, 'seq' | 'offsetMs'>[],
): readonly BlockLogEntry[] {
  if (!Number.isFinite(blockStartMs)) {
    throw new RangeError('blockStartMs must be a finite timestamp');
  }
  const indexed = entries.map((entry, idx) => {
    if (!Number.isFinite(entry.tsMs)) {
      throw new RangeError(`Log entry at index ${idx} has non-finite tsMs`);
    }
    if (entry.tsMs < blockStartMs) {
      throw new RangeError(`Log entry at index ${idx} precedes blockStartMs`);
    }
    return { entry, idx };
  });
  indexed.sort((a, b) => a.entry.tsMs - b.entry.tsMs || a.idx - b.idx);
  return indexed.map(({ entry }, seqIdx) => ({
    ...entry,
    seq: seqIdx + 1,
    offsetMs: entry.tsMs - blockStartMs,
  }));
}

interface DagValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly topoOrderByBlockId: ReadonlyMap<string, number>;
}

interface ParsedDagBlock {
  block: DagTrackBlock;
  startMs: number;
  endMs: number;
}

function parseBlockBounds(block: DagTrackBlock): { startMs: number; endMs: number } {
  const startMs = parseStrictUtcMs(block.startedAt);
  const endMs = parseStrictUtcMs(block.endedAt);
  return { startMs, endMs };
}

export function allocateDagTrackLanes(
  blocks: readonly DagTrackBlock[],
): readonly DagTrackBlock[] {
  const byId = new Map<string, ParsedDagBlock>();
  for (const block of blocks) {
    const { startMs, endMs } = parseBlockBounds(block);
    byId.set(block.blockId, { block, startMs, endMs });
  }

  // Validate parent container containment & acyclicity before allocating non-container lanes
  for (const entry of byId.values()) {
    const parentId = entry.block.parentContainerBlockId;
    if (!parentId) continue;
    const seen = new Set<string>([entry.block.blockId]);
    let curParentId: string | undefined = parentId;
    while (curParentId) {
      if (seen.has(curParentId)) {
        throw new Error(`Cyclic parentContainerBlockId reference involving ${curParentId}`);
      }
      seen.add(curParentId);
      const parentParsed = byId.get(curParentId);
      if (!parentParsed) {
        throw new Error(`Missing parentContainerBlockId ${curParentId} for block ${entry.block.blockId}`);
      }
      if (
        parentParsed.block.threadId !== entry.block.threadId ||
        parentParsed.block.trackAgentId !== entry.block.trackAgentId
      ) {
        throw new Error(
          `Container parent ${curParentId} must share threadId and trackAgentId with ${entry.block.blockId}`,
        );
      }
      if (
        Number.isFinite(parentParsed.startMs) &&
        Number.isFinite(parentParsed.endMs) &&
        Number.isFinite(entry.startMs) &&
        Number.isFinite(entry.endMs) &&
        (entry.startMs < parentParsed.startMs || entry.endMs > parentParsed.endMs)
      ) {
        throw new Error(
          `Child block ${entry.block.blockId} exceeds parent container ${curParentId} interval`,
        );
      }
      curParentId = parentParsed.block.parentContainerBlockId;
    }
  }

  const laneByBlockId = new Map<string, number>();
  const byAgent = new Map<AgentId, ParsedDagBlock[]>();
  for (const parsed of byId.values()) {
    if (parsed.block.isContainer) {
      laneByBlockId.set(parsed.block.blockId, Math.max(0, Math.floor(parsed.block.laneIndex || 0)));
      continue;
    }
    const list = byAgent.get(parsed.block.trackAgentId) ?? [];
    list.push(parsed);
    byAgent.set(parsed.block.trackAgentId, list);
  }

  for (const agentBlocks of byAgent.values()) {
    agentBlocks.sort(
      (a, b) =>
        a.startMs - b.startMs ||
        a.endMs - b.endMs ||
        compareAscii(a.block.blockId, b.block.blockId),
    );
    const laneEndMs: number[] = [];
    for (const item of agentBlocks) {
      let assigned = -1;
      for (let lane = 0; lane < laneEndMs.length; lane++) {
        // Release lane at exact endMs === nextStartMs before reusing
        if (laneEndMs[lane] <= item.startMs) {
          assigned = lane;
          break;
        }
      }
      if (assigned === -1) {
        assigned = laneEndMs.length;
        laneEndMs.push(item.endMs);
      } else {
        laneEndMs[assigned] = item.endMs;
      }
      laneByBlockId.set(item.block.blockId, assigned);
    }
  }

  return blocks.map((b) => {
    const lane = laneByBlockId.get(b.blockId) ?? 0;
    return lane === b.laneIndex ? b : { ...b, laneIndex: lane };
  });
}

export function validateDagGraph(
  blocks: readonly DagTrackBlock[],
  causalEdges: readonly DagCausalEdge[] = [],
): DagValidationResult {
  const errors: string[] = [];
  const parsedById = new Map<string, ParsedDagBlock>();
  const threadIds = new Set<string>();
  const threadActors = new Set<AgentId>();

  for (const block of blocks) {
    if (parsedById.has(block.blockId)) {
      errors.push(`Duplicate blockId: ${block.blockId}`);
      continue;
    }
    threadIds.add(block.threadId);
    threadActors.add(block.trackAgentId);
    if (block.fromAgentId) threadActors.add(block.fromAgentId);
    if (block.toAgentId) threadActors.add(block.toAgentId);
    if (block.targetAgentId) threadActors.add(block.targetAgentId);

    const { startMs, endMs } = parseBlockBounds(block);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      errors.push(`Block ${block.blockId} has invalid UTC timestamps`);
    } else if (endMs < startMs) {
      errors.push(`Block ${block.blockId} ends before it starts`);
    } else if (!block.isOpenEnded && block.durationMs !== endMs - startMs) {
      errors.push(
        `Block ${block.blockId} durationMs (${block.durationMs}) does not match endMs - startMs (${endMs - startMs})`,
      );
    }
    if (block.isMilestone && (endMs !== startMs || block.durationMs !== 0)) {
      errors.push(`Milestone block ${block.blockId} must have zero duration`);
    }
    if (!Number.isInteger(block.laneIndex) || block.laneIndex < 0) {
      errors.push(`Block ${block.blockId} has invalid laneIndex ${block.laneIndex}`);
    }

    if (block.logs) {
      let prevTs = -Infinity;
      for (let i = 0; i < block.logs.length; i++) {
        const log = block.logs[i];
        if (log.seq !== i + 1) {
          errors.push(`Block ${block.blockId} log seq ${log.seq} expected ${i + 1}`);
        }
        if (!Number.isFinite(log.tsMs) || (Number.isFinite(startMs) && log.tsMs < startMs)) {
          errors.push(`Block ${block.blockId} log seq ${log.seq} precedes block start`);
        }
        if (log.tsMs < prevTs) {
          errors.push(`Block ${block.blockId} logs are not ascending`);
        }
        if (Number.isFinite(startMs) && log.offsetMs !== log.tsMs - startMs) {
          errors.push(`Block ${block.blockId} log seq ${log.seq} offsetMs mismatch`);
        }
        prevTs = log.tsMs;
      }
      if (block.logSummary) {
        const expected = summarizeBlockLogs(block.logs);
        if (block.logSummary.total !== expected.total) {
          errors.push(`Block ${block.blockId} logSummary total mismatch`);
        }
        for (const k of ALL_BLOCK_LOG_KINDS) {
          if ((block.logSummary.countsByKind[k] ?? 0) !== expected.countsByKind[k]) {
            errors.push(`Block ${block.blockId} logSummary count mismatch for ${k}`);
          }
        }
      }
    } else if (block.logSummary) {
      let sum = 0;
      for (const k of ALL_BLOCK_LOG_KINDS) {
        if (typeof block.logSummary.countsByKind[k] !== 'number') {
          errors.push(`Block ${block.blockId} logSummary missing kind ${k}`);
        } else {
          sum += block.logSummary.countsByKind[k];
        }
      }
      if (sum !== block.logSummary.total) {
        errors.push(`Block ${block.blockId} logSummary total does not match counts sum`);
      }
    }

    if (block.dialogue) {
      let prevOffset = -1;
      for (const line of block.dialogue.lines) {
        if (!isAgentId(line.speakerId)) {
          errors.push(`Block ${block.blockId} dialogue invalid speakerId ${line.speakerId}`);
        }
        if (line.listenerId !== undefined && !isAgentId(line.listenerId)) {
          errors.push(`Block ${block.blockId} dialogue invalid listenerId ${line.listenerId}`);
        }
        if (
          line.channel !== undefined &&
          line.channel !== 'co_room' &&
          line.channel !== 'holo_comms'
        ) {
          errors.push(`Block ${block.blockId} dialogue invalid channel ${String(line.channel)}`);
        }
        if (
          !Number.isFinite(line.offsetRatio) ||
          !Number.isFinite(line.durationRatio) ||
          line.offsetRatio < 0 ||
          line.durationRatio < 0 ||
          line.offsetRatio + line.durationRatio > 1 + 1e-9
        ) {
          errors.push(`Block ${block.blockId} dialogue ratios out of [0, 1] bounds`);
        }
        if (line.offsetRatio < prevOffset) {
          errors.push(`Block ${block.blockId} dialogue lines must be sorted by offsetRatio`);
        }
        prevOffset = line.offsetRatio;
      }
    }

    parsedById.set(block.blockId, { block, startMs, endMs });
  }

  if (threadIds.size > 1) {
    errors.push(`Multiple threadIds present in single DAG: ${Array.from(threadIds).join(', ')}`);
  }

  // Validate dialogue actors belong to this Thread
  for (const { block } of parsedById.values()) {
    if (block.dialogue) {
      for (const line of block.dialogue.lines) {
        if (!threadActors.has(line.speakerId)) {
          errors.push(`Dialogue speaker ${line.speakerId} is not a Thread actor in ${block.blockId}`);
        }
        if (line.listenerId && !threadActors.has(line.listenerId)) {
          errors.push(`Dialogue listener ${line.listenerId} is not a Thread actor in ${block.blockId}`);
        }
      }
    }
  }

  // Validate container containment & acyclicity
  for (const entry of parsedById.values()) {
    const parentId = entry.block.parentContainerBlockId;
    if (!parentId) continue;
    const seen = new Set<string>([entry.block.blockId]);
    let curId: string | undefined = parentId;
    while (curId) {
      if (seen.has(curId)) {
        errors.push(`Cyclic parentContainerBlockId involving ${curId}`);
        break;
      }
      seen.add(curId);
      const parent = parsedById.get(curId);
      if (!parent) {
        errors.push(`Missing parentContainerBlockId ${curId}`);
        break;
      }
      if (
        parent.block.threadId !== entry.block.threadId ||
        parent.block.trackAgentId !== entry.block.trackAgentId
      ) {
        errors.push(`Container parent ${curId} actor/thread mismatch with ${entry.block.blockId}`);
      }
      if (
        Number.isFinite(parent.startMs) &&
        Number.isFinite(parent.endMs) &&
        Number.isFinite(entry.startMs) &&
        Number.isFinite(entry.endMs) &&
        (entry.startMs < parent.startMs || entry.endMs > parent.endMs)
      ) {
        errors.push(`Child ${entry.block.blockId} exceeds parent container ${curId}`);
      }
      curId = parent.block.parentContainerBlockId;
    }
  }

  // Validate causal edges & build Kahn topological order
  const adj = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const id of parsedById.keys()) {
    adj.set(id, []);
    indegree.set(id, 0);
  }

  const seenEdgeIds = new Set<string>();
  for (const edge of causalEdges) {
    if (seenEdgeIds.has(edge.edgeId)) {
      errors.push(`Duplicate edgeId: ${edge.edgeId}`);
      continue;
    }
    seenEdgeIds.add(edge.edgeId);

    const fromParsed = parsedById.get(edge.fromBlockId);
    const toParsed = parsedById.get(edge.toBlockId);
    if (!fromParsed || !toParsed) {
      errors.push(`Dangling causal edge ${edge.edgeId}: ${edge.fromBlockId} -> ${edge.toBlockId}`);
      continue;
    }
    if (edge.fromBlockId === edge.toBlockId) {
      errors.push(`Self-causal edge ${edge.edgeId} on ${edge.fromBlockId}`);
      continue;
    }
    if (fromParsed.block.threadId !== toParsed.block.threadId) {
      errors.push(`Cross-Thread causal edge ${edge.edgeId}`);
      continue;
    }
    if (edge.fromAgentId !== fromParsed.block.trackAgentId) {
      errors.push(
        `Edge ${edge.edgeId} fromAgentId (${edge.fromAgentId}) mismatches block track (${fromParsed.block.trackAgentId})`,
      );
    }
    if (edge.toAgentId !== toParsed.block.trackAgentId) {
      errors.push(
        `Edge ${edge.edgeId} toAgentId (${edge.toAgentId}) mismatches block track (${toParsed.block.trackAgentId})`,
      );
    }
    if (!Number.isFinite(edge.timestampMs)) {
      errors.push(`Edge ${edge.edgeId} has non-finite timestampMs`);
    } else if (
      Number.isFinite(fromParsed.startMs) &&
      edge.timestampMs < fromParsed.startMs
    ) {
      errors.push(`Edge ${edge.edgeId} timestampMs precedes source block start`);
    }
    if (
      Number.isFinite(fromParsed.startMs) &&
      Number.isFinite(toParsed.startMs) &&
      toParsed.startMs < fromParsed.startMs
    ) {
      errors.push(`Backwards-causal edge ${edge.edgeId}: target starts before source`);
    }

    adj.get(edge.fromBlockId)!.push(edge.toBlockId);
    indegree.set(edge.toBlockId, (indegree.get(edge.toBlockId) ?? 0) + 1);
  }

  const compareBlockDeterministic = (idA: string, idB: string): number => {
    const a = parsedById.get(idA)!;
    const b = parsedById.get(idB)!;
    if (a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (a.block.laneIndex !== b.block.laneIndex) return a.block.laneIndex - b.block.laneIndex;
    const agentCmp = compareAscii(a.block.trackAgentId, b.block.trackAgentId);
    if (agentCmp !== 0) return agentCmp;
    return compareAscii(a.block.blockId, b.block.blockId);
  };

  const ready: string[] = [];
  for (const [id, deg] of indegree.entries()) {
    if (deg === 0) ready.push(id);
  }
  ready.sort(compareBlockDeterministic);

  const topoOrderByBlockId = new Map<string, number>();
  let orderIdx = 0;
  while (ready.length > 0) {
    const currentId = ready.shift()!;
    topoOrderByBlockId.set(currentId, orderIdx++);
    for (const nextId of adj.get(currentId) ?? []) {
      const nextDeg = (indegree.get(nextId) ?? 0) - 1;
      indegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        ready.push(nextId);
        ready.sort(compareBlockDeterministic);
      }
    }
  }

  if (topoOrderByBlockId.size !== parsedById.size) {
    errors.push('Cyclic causal dependency detected across DAG edges');
    const remaining = Array.from(parsedById.keys())
      .filter((id) => !topoOrderByBlockId.has(id))
      .sort(compareBlockDeterministic);
    for (const remId of remaining) {
      topoOrderByBlockId.set(remId, orderIdx++);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    topoOrderByBlockId,
  };
}

export function buildPiecewiseTimeMap(
  blocks: readonly DagTrackBlock[],
  opts?: { minSpanPx?: number },
): PiecewiseTimeMap {
  const minSpanPx = opts?.minSpanPx ?? 16;
  if (typeof minSpanPx !== 'number' || !Number.isFinite(minSpanPx) || minSpanPx <= 0) {
    throw new RangeError('minSpanPx must be a positive finite number');
  }

  const boundarySet = new Set<number>();
  const markerSet = new Set<number>();
  const positiveBlocks: ParsedDagBlock[] = [];

  for (const block of blocks) {
    if (block.isContainer) continue;
    const { startMs, endMs } = parseBlockBounds(block);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      throw new RangeError(`Block ${block.blockId} has invalid interval bounds`);
    }
    boundarySet.add(startMs);
    boundarySet.add(endMs);
    if (endMs === startMs || block.isMilestone) {
      markerSet.add(startMs);
    } else {
      positiveBlocks.push({ block, startMs, endMs });
    }
  }

  const boundariesSimMs = Array.from(boundarySet).sort((a, b) => a - b);
  const markerSimMs = Array.from(markerSet).sort((a, b) => a - b);

  if (boundariesSimMs.length === 0 || positiveBlocks.length === 0) {
    const simStartMs = boundariesSimMs[0] ?? 0;
    const simEndMs = boundariesSimMs[boundariesSimMs.length - 1] ?? simStartMs;
    return {
      simStartMs,
      simEndMs,
      totalSimMs: simEndMs - simStartMs,
      totalAxisPx: 0,
      totalPlaybackMsAt3x: 0,
      minSpanPx,
      boundariesSimMs,
      markerSimMs,
      segments: [],
    };
  }

  positiveBlocks.sort(
    (a, b) =>
      a.startMs - b.startMs ||
      a.block.laneIndex - b.block.laneIndex ||
      compareAscii(a.block.trackAgentId, b.block.trackAgentId) ||
      compareAscii(a.block.blockId, b.block.blockId),
  );

  const blockDurById = new Map<string, number>();
  for (const item of positiveBlocks) {
    blockDurById.set(item.block.blockId, Math.max(1, item.endMs - item.startMs));
  }
  const targetBlock3xMs = (bDurMs: number): number =>
    Math.min(4400, Math.max(1600, Math.round(1500 + 340 * Math.log1p(bDurMs / 1000))));

  const rawIntervals: Array<{
    index: number;
    simStartMs: number;
    simEndMs: number;
    activeBlockIds: string[];
  }> = [];

  for (let i = 0; i < boundariesSimMs.length - 1; i++) {
    const segStart = boundariesSimMs[i];
    const segEnd = boundariesSimMs[i + 1];
    const activeBlockIds: string[] = [];
    for (const item of positiveBlocks) {
      // Half-open [start, end): exits & starts resolve atomically at segStart
      if (item.startMs <= segStart && item.endMs > segStart) {
        activeBlockIds.push(item.block.blockId);
      }
    }
    rawIntervals.push({
      index: i,
      simStartMs: segStart,
      simEndMs: segEnd,
      activeBlockIds,
    });
  }

  const segments: PiecewiseTimeSpan[] = [];
  let cumAxisPx = 0;
  let cumPlaybackMs = 0;
  let i = 0;

  while (i < rawIntervals.length) {
    const current = rawIntervals[i];
    if (current.activeBlockIds.length > 0) {
      const dur = current.simEndMs - current.simStartMs;
      const basePx = 16 * Math.log1p(dur / 1000);
      const width = Math.max(minSpanPx, basePx);
      const segDurMs = Math.max(1, dur);
      const activeBlockDurs: number[] = [];
      for (const bid of current.activeBlockIds) {
        const bDur = blockDurById.get(bid);
        if (bDur !== undefined && bDur > 0) {
          activeBlockDurs.push(bDur);
        }
      }
      const playbackMs =
        activeBlockDurs.length > 0
          ? Math.max(
              60,
              Math.round(
                Math.max(
                  ...activeBlockDurs.map(
                    (bDurMs) => targetBlock3xMs(bDurMs) * (segDurMs / bDurMs),
                  ),
                ),
              ),
            )
          : Math.max(60, targetBlock3xMs(segDurMs));
      segments.push({
        index: current.index,
        simStartMs: current.simStartMs,
        simEndMs: current.simEndMs,
        axisStartPx: cumAxisPx,
        axisEndPx: cumAxisPx + width,
        playbackStartMs: cumPlaybackMs,
        playbackEndMs: cumPlaybackMs + playbackMs,
        kind: 'active',
        activeBlockIds: current.activeBlockIds,
      });
      cumAxisPx += width;
      cumPlaybackMs += playbackMs;
      i += 1;
      continue;
    }

    // Maximal continuous zero-active run across any interior zero-width markers
    let runEnd = i;
    while (runEnd + 1 < rawIntervals.length && rawIntervals[runEnd + 1].activeBlockIds.length === 0) {
      runEnd += 1;
    }
    const runStartMs = rawIntervals[i].simStartMs;
    const runEndMs = rawIntervals[runEnd].simEndMs;
    const runDur = runEndMs - runStartMs;

    if (runDur > IDLE_FOLD_THRESHOLD_MS) {
      const foldGroupId = `fold_${runStartMs}`;
      const foldBaseAxis = cumAxisPx;
      const foldBasePlayback = cumPlaybackMs;
      for (let k = i; k <= runEnd; k++) {
        const sub = rawIntervals[k];
        const relStart = (sub.simStartMs - runStartMs) / runDur;
        const relEnd = (sub.simEndMs - runStartMs) / runDur;
        const axisStartPx = k === i ? foldBaseAxis : foldBaseAxis + IDLE_FOLD_WIDTH_PX * relStart;
        const axisEndPx =
          k === runEnd ? foldBaseAxis + IDLE_FOLD_WIDTH_PX : foldBaseAxis + IDLE_FOLD_WIDTH_PX * relEnd;
        const playbackStartMs =
          k === i ? foldBasePlayback : foldBasePlayback + IDLE_FOLD_PLAYBACK_3X_MS * relStart;
        const playbackEndMs =
          k === runEnd
            ? foldBasePlayback + IDLE_FOLD_PLAYBACK_3X_MS
            : foldBasePlayback + IDLE_FOLD_PLAYBACK_3X_MS * relEnd;
        segments.push({
          index: sub.index,
          simStartMs: sub.simStartMs,
          simEndMs: sub.simEndMs,
          axisStartPx,
          axisEndPx,
          playbackStartMs,
          playbackEndMs,
          kind: 'idle_fold',
          activeBlockIds: [],
          foldGroupId,
        });
      }
      cumAxisPx = foldBaseAxis + IDLE_FOLD_WIDTH_PX;
      cumPlaybackMs = foldBasePlayback + IDLE_FOLD_PLAYBACK_3X_MS;
    } else {
      for (let k = i; k <= runEnd; k++) {
        const sub = rawIntervals[k];
        const dur = sub.simEndMs - sub.simStartMs;
        const basePx = 16 * Math.log1p(dur / 1000);
        const width = Math.max(1, basePx / 2);
        const playbackMs = Math.max(1, Math.round(12 * width));
        segments.push({
          index: sub.index,
          simStartMs: sub.simStartMs,
          simEndMs: sub.simEndMs,
          axisStartPx: cumAxisPx,
          axisEndPx: cumAxisPx + width,
          playbackStartMs: cumPlaybackMs,
          playbackEndMs: cumPlaybackMs + playbackMs,
          kind: 'short_idle',
          activeBlockIds: [],
        });
        cumAxisPx += width;
        cumPlaybackMs += playbackMs;
      }
    }
    i = runEnd + 1;
  }

  const simStartMs = boundariesSimMs[0];
  const simEndMs = boundariesSimMs[boundariesSimMs.length - 1];
  return {
    simStartMs,
    simEndMs,
    totalSimMs: simEndMs - simStartMs,
    totalAxisPx: cumAxisPx,
    totalPlaybackMsAt3x: cumPlaybackMs,
    minSpanPx,
    boundariesSimMs,
    markerSimMs,
    segments,
  };
}

function binaryPiecewiseLookup(
  segments: readonly PiecewiseTimeSpan[],
  value: number,
  getInStart: (seg: PiecewiseTimeSpan) => number,
  getInEnd: (seg: PiecewiseTimeSpan) => number,
  getOutStart: (seg: PiecewiseTimeSpan) => number,
  getOutEnd: (seg: PiecewiseTimeSpan) => number,
  emptyFallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError('Time map lookup value must be finite');
  }
  if (segments.length === 0) {
    return emptyFallback;
  }
  const first = segments[0];
  if (value <= getInStart(first)) {
    return getOutStart(first);
  }
  const last = segments[segments.length - 1];
  if (value >= getInEnd(last)) {
    return getOutEnd(last);
  }

  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const seg = segments[mid];
    const inStart = getInStart(seg);
    const inEnd = getInEnd(seg);
    if (value < inStart) {
      hi = mid - 1;
    } else if (value > inEnd) {
      lo = mid + 1;
    } else {
      const span = inEnd - inStart;
      if (span <= 0) {
        return getOutStart(seg);
      }
      const t = (value - inStart) / span;
      const outStart = getOutStart(seg);
      const outEnd = getOutEnd(seg);
      return outStart + t * (outEnd - outStart);
    }
  }
  return getOutEnd(last);
}

export function mapSimMsToAxisPx(timeMap: PiecewiseTimeMap, simMs: number): number {
  return binaryPiecewiseLookup(
    timeMap.segments,
    simMs,
    (s) => s.simStartMs,
    (s) => s.simEndMs,
    (s) => s.axisStartPx,
    (s) => s.axisEndPx,
    0,
  );
}

export function mapAxisPxToSimMs(timeMap: PiecewiseTimeMap, axisPx: number): number {
  return binaryPiecewiseLookup(
    timeMap.segments,
    axisPx,
    (s) => s.axisStartPx,
    (s) => s.axisEndPx,
    (s) => s.simStartMs,
    (s) => s.simEndMs,
    timeMap.simStartMs,
  );
}

export function mapSimMsToPlaybackMs(timeMap: PiecewiseTimeMap, simMs: number): number {
  return binaryPiecewiseLookup(
    timeMap.segments,
    simMs,
    (s) => s.simStartMs,
    (s) => s.simEndMs,
    (s) => s.playbackStartMs,
    (s) => s.playbackEndMs,
    0,
  );
}

export function mapPlaybackMsToSimMs(timeMap: PiecewiseTimeMap, playbackMs: number): number {
  return binaryPiecewiseLookup(
    timeMap.segments,
    playbackMs,
    (s) => s.playbackStartMs,
    (s) => s.playbackEndMs,
    (s) => s.simStartMs,
    (s) => s.simEndMs,
    timeMap.simStartMs,
  );
}

export interface CompiledDagBlockPlan {
  readonly block: DagTrackBlock;
  readonly startMs: number;
  readonly endMs: number;
  readonly topoOrder: number;
  readonly startSnapshot: StageWorldSnapshot;
  readonly acts: readonly ChoreographyAct[];
}

interface DagKeyframeCheckpoint {
  readonly boundaryIndex: number;
  readonly simMs: number;
  readonly settledStage: StageWorldSnapshot;
  readonly committedOutboxBlockIds: ReadonlySet<string>;
}

export interface CompiledDagReplayPlan {
  readonly timelineId: string;
  readonly revision: number;
  readonly castOrder: readonly AgentId[];
  readonly initialSnapshot: StageWorldSnapshot;
  readonly timeMap: PiecewiseTimeMap;
  readonly blocksInTopoOrder: readonly CompiledDagBlockPlan[];
  readonly blocksByEndOrder: readonly CompiledDagBlockPlan[];
  readonly blockById: ReadonlyMap<string, CompiledDagBlockPlan>;
  readonly checkpoints: readonly DagKeyframeCheckpoint[];
  readonly snapshotEveryNSpans: number;
}

export interface DagPlayheadEvaluation {
  readonly playheadSimMs: number;
  readonly workingStage: StageWorldSnapshot;
  readonly focusCamera: CameraPose;
  readonly activeBlockIds: readonly string[];
  readonly activeAgentIds: readonly AgentId[];
  readonly settledBlockIds: readonly string[];
}

function clearTransientSnapshotLayersMut(snapshot: StageWorldSnapshot): void {
  snapshot.activeDossierRelay = null;
  snapshot.footstepTrails = [];
  snapshot.auditProbes = [];
  snapshot.ephemeralProps = [];
  snapshot.propPresentationOverrides = [];
  snapshot.agentPresentation = {};
  snapshot.voiceProjections = [];
  snapshot.conversationCallouts = [];
  snapshot.qaProbes = [];
  snapshot.smartTransfers = [];
  snapshot.celebrations = [];
  snapshot.outboxArrivalProgress = null;
  snapshot.spotlight = null;
}

function getActPrimaryCollisionPriority(act: ChoreographyAct): number {
  if (act.kind === 'gate_posture' || act.eventType === 'hitl.requested') {
    return 0;
  }
  if (
    act.kind === 'gate_resolution' ||
    act.kind === 'qa_over_shoulder' ||
    act.eventType === 'hitl.resolved' ||
    act.eventType === 'qa.completed'
  ) {
    return 1;
  }
  if (
    act.id.includes('_partner_') ||
    (act.kind === 'command_briefing' && act.eventType === 'task.assigned')
  ) {
    return 3;
  }
  return 2;
}

function getBlockCollisionPriorityForActor(
  cp: CompiledDagBlockPlan,
  actorId: AgentId,
): number | null {
  let best: number | null = null;
  for (const act of cp.acts) {
    if (act.actorId !== actorId) continue;
    const p = getActPrimaryCollisionPriority(act);
    if (best === null || p < best) {
      best = p;
    }
  }
  return best;
}

function applyBlockSettlementToStageMut(
  working: StageWorldSnapshot,
  cp: CompiledDagBlockPlan,
  committedOutboxBlockIds: Set<string>,
): void {
  if (cp.block.isOpenEnded) return;
  const settledEval = evaluateChoreographyAtProgress(
    cp.startSnapshot,
    cp.acts,
    1,
    { isReplay: false },
  ).workingStage;

  const touchedPrimary = new Set<AgentId>();
  const secondaryTargets = new Set<AgentId>();
  let hasGatePosture = false;
  let hasGateResolution = false;
  let hasOutboxSeal = false;
  let clearsGatePosture = false;
  let hasRunStarted = false;
  let runStartStationUV: WorldUV | null = null;
  let outboxNum: number | undefined;

  for (const act of cp.acts) {
    touchedPrimary.add(act.actorId);
    if (act.targetAgentId && act.targetAgentId !== act.actorId) {
      secondaryTargets.add(act.targetAgentId);
    }
    if (act.kind === 'gate_posture') hasGatePosture = true;
    if (act.kind === 'gate_resolution') hasGateResolution = true;
    if (act.kind === 'outbox_seal') hasOutboxSeal = true;
    if (act.kind === 'gate_resolution' || act.kind === 'outbox_seal') clearsGatePosture = true;
    if (act.kind === 'command_briefing' && act.eventType === 'run.started') {
      hasRunStarted = true;
      runStartStationUV = act.station.uv;
    }
    if (act.kind === 'outbox_seal' && typeof act.outputNumber === 'number') {
      outboxNum = act.outputNumber;
    }
  }

  for (const aid of touchedPrimary) {
    const nextAg = settledEval.agents[aid];
    if (nextAg) {
      if (!working.activeAgentIds.includes(aid)) {
        working.activeAgentIds.push(aid);
      }
      working.agents[aid] = {
        ...nextAg,
        path: nextAg.path.map((pt) => ({ ...pt })),
        targetStation: nextAg.targetStation ? { ...nextAg.targetStation } : null,
      };
    }
    const nextCarried = settledEval.carriedByAgent[aid];
    if (nextCarried) {
      working.carriedByAgent[aid] = { ...nextCarried };
    } else if (
      cp.startSnapshot.carriedByAgent[aid] !== undefined ||
      cp.acts.some(
        (a) =>
          a.actorId === aid &&
          (a.kind === 'dossier_handoff' || a.kind === 'gate_resolution' || a.kind === 'outbox_seal'),
      )
    ) {
      delete working.carriedByAgent[aid];
    }

    if (clearsGatePosture) {
      working.postureRings = working.postureRings.filter(
        (ring) => !(ring.agentId === aid && ring.tone === 'needs_you'),
      );
    }
    if (!hasGateResolution && !hasOutboxSeal) {
      working.postureRings = working.postureRings.filter(
        (ring) => !(ring.agentId === aid && ring.tone === 'approved_seal'),
      );
    }
    if (hasGatePosture) {
      const gateRing = settledEval.postureRings.find(
        (r) => r.agentId === aid && r.tone === 'needs_you',
      );
      if (gateRing) {
        working.postureRings = [
          ...working.postureRings.filter((r) => !(r.agentId === aid && r.tone === 'needs_you')),
          { ...gateRing },
        ];
      }
    }
    if (hasGateResolution || hasOutboxSeal) {
      const sealRing = settledEval.postureRings.find(
        (r) => r.agentId === aid && r.tone === 'approved_seal',
      );
      if (sealRing) {
        working.postureRings = [
          ...working.postureRings.filter((r) => !(r.agentId === aid && r.tone === 'approved_seal')),
          { ...sealRing },
        ];
      }
    }
  }

  for (const tid of secondaryTargets) {
    if (touchedPrimary.has(tid)) continue;
    const targetWorking = working.agents[tid];
    const targetEvaluated = settledEval.agents[tid];
    if (targetWorking && targetEvaluated && !isAgentAwaitingGate(targetWorking)) {
      targetWorking.pose = targetEvaluated.pose;
      targetWorking.facing = targetEvaluated.facing;
      targetWorking.status = targetEvaluated.status;
      targetWorking.activity = targetEvaluated.activity;
      targetWorking.bubble = null;
    }
  }

  if (hasRunStarted && runStartStationUV) {
    for (const id of working.activeAgentIds) {
      if (touchedPrimary.has(id)) continue;
      const other = working.agents[id];
      if (!other) continue;
      other.facing = facingFromDelta(
        runStartStationUV.u - other.u,
        runStartStationUV.v - other.v,
      );
    }
  }

  mergeChangedPropStateMut(working.propState, settledEval.propState, cp.startSnapshot.propState);

  if (cp.block.eventType === 'output.archived' && !committedOutboxBlockIds.has(cp.block.blockId)) {
    committedOutboxBlockIds.add(cp.block.blockId);
    working.archivedOutputCount =
      typeof outboxNum === 'number'
        ? Math.max(working.archivedOutputCount + 1, outboxNum)
        : working.archivedOutputCount + 1;
  }
}

function buildCombinedStartSnapshot(
  settledStage: StageWorldSnapshot,
  activeBlocksAtStart: readonly CompiledDagBlockPlan[],
  startTimeMs: number,
  castOrder: readonly AgentId[],
): StageWorldSnapshot {
  const combined = cloneStageWorldSnapshot(settledStage);
  clearTransientSnapshotLayersMut(combined);

  for (const active of activeBlocksAtStart) {
    if (active.startMs < startTimeMs) {
      const localT = clampUnitProgress(
        (startTimeMs - active.startMs) / Math.max(1, active.endMs - active.startMs),
      );
      const evalRes = evaluateChoreographyAtProgress(active.startSnapshot, active.acts, localT, {
        isReplay: false,
      }).workingStage;

      for (const act of active.acts) {
        if (getActPrimaryCollisionPriority(act) <= 2 && evalRes.agents[act.actorId]) {
          const evAg = evalRes.agents[act.actorId];
          combined.agents[act.actorId] = {
            ...evAg,
            stationKey: evAg.stationKey ?? act.endStationKey ?? null,
            groupKey: evAg.groupKey ?? act.endGroupKey ?? null,
            path: evAg.path.map((pt) => ({ ...pt })),
            targetStation: evAg.targetStation ? { ...evAg.targetStation } : null,
          };
        }
      }
      for (const rig of evalRes.ephemeralProps) {
        if (
          !combined.ephemeralProps.some(
            (existing) =>
              existing.id === rig.id || doesRectsOverlap(existing.footprint, rig.footprint),
          )
        ) {
          combined.ephemeralProps.push(cloneEphemeralProp(rig));
        }
      }
    } else {
      // Reserve same-timestamp higher-priority actors' destinations & rig footprints
      for (const act of active.acts) {
        if (getActPrimaryCollisionPriority(act) <= 2 && combined.agents[act.actorId]) {
          const targetAgent = combined.agents[act.actorId];
          Object.assign(targetAgent, {
            u: act.endUV.u,
            v: act.endUV.v,
            walkOriginU: act.endWalkOriginUV?.u ?? act.endUV.u,
            walkOriginV: act.endWalkOriginUV?.v ?? act.endUV.v,
            stationKey: act.endStationKey ?? targetAgent.stationKey,
            groupKey: act.endGroupKey ?? targetAgent.groupKey,
            chairSlot: act.endChairSlot ?? targetAgent.chairSlot,
          });
        }
        if (act.ephemeralRigPlan) {
          const plan = act.ephemeralRigPlan;
          if (
            !combined.ephemeralProps.some(
              (existing) =>
                existing.id === plan.id || doesRectsOverlap(existing.footprint, plan.footprint),
            )
          ) {
            combined.ephemeralProps.push({
              id: plan.id,
              kind: plan.kind,
              u: plan.u,
              v: plan.v,
              roomKey: plan.roomKey,
              participantAgentIds: [...plan.participantAgentIds],
              footprint: { ...plan.footprint },
              approaches: plan.approaches.map((a) => ({ agentId: a.agentId, uv: { ...a.uv } })),
              phase: 'active',
              phaseProgress: 0.5,
              ...(plan.verdict ? { verdict: plan.verdict } : {}),
            });
          }
        }
      }
    }
  }

  return projectCastFilteredSnapshot(combined, castOrder);
}

export function compileDagReplayPlan(input: {
  initialSnapshot: StageWorldSnapshot;
  castOrder: readonly AgentId[];
  dag: StudioThreadDag;
  eventsByBlockId: ReadonlyMap<string, RuntimeEvent>;
  snapshotEveryNSpans?: number;
  disableCheckpoints?: boolean;
  precompiledActsByBlockId?: ReadonlyMap<string, readonly ChoreographyAct[]>;
}): CompiledDagReplayPlan {
  const snapshotEveryNSpans = input.snapshotEveryNSpans ?? DEFAULT_SNAPSHOT_EVERY_N_SPANS;
  if (
    typeof snapshotEveryNSpans !== 'number' ||
    !Number.isInteger(snapshotEveryNSpans) ||
    snapshotEveryNSpans < 1
  ) {
    throw new RangeError('snapshotEveryNSpans must be a positive integer');
  }

  const validation = validateDagGraph(input.dag.blocks, input.dag.causalEdges);
  if (!validation.valid) {
    throw new Error(`Invalid DAG graph: ${validation.errors[0]}`);
  }

  const timeMap =
    input.dag.timeMap ?? buildPiecewiseTimeMap(input.dag.blocks);
  const baseSnapshot = projectCastFilteredSnapshot(
    cloneStageWorldSnapshot(input.initialSnapshot),
    input.castOrder,
  );
  clearTransientSnapshotLayersMut(baseSnapshot);

  const nonContainerBlocks = input.dag.blocks.filter((b) => !b.isContainer);
  const parsedBlocks = nonContainerBlocks.map((block) => {
    const { startMs, endMs } = parseBlockBounds(block);
    return {
      block,
      startMs,
      endMs,
      topoOrder: validation.topoOrderByBlockId.get(block.blockId) ?? 0,
    };
  });

  parsedBlocks.sort((a, b) => a.topoOrder - b.topoOrder);

  const settledStage = cloneStageWorldSnapshot(baseSnapshot);
  const committedOutboxBlockIds = new Set<string>();
  const compiledById = new Map<string, CompiledDagBlockPlan>();
  const activeCompiled: CompiledDagBlockPlan[] = [];
  const checkpoints: DagKeyframeCheckpoint[] = [];

  const sortedBoundaries = timeMap.boundariesSimMs;
  for (let bIdx = 0; bIdx < sortedBoundaries.length; bIdx++) {
    const t = sortedBoundaries[bIdx];

    // 1. Finalize all closed positive blocks ending at exact t before starting/checkpointing
    const endingAtT = activeCompiled
      .filter((cp) => !cp.block.isOpenEnded && cp.endMs === t)
      .sort((a, b) => a.endMs - b.endMs || a.topoOrder - b.topoOrder);
    for (const closing of endingAtT) {
      applyBlockSettlementToStageMut(settledStage, closing, committedOutboxBlockIds);
      const idx = activeCompiled.indexOf(closing);
      if (idx >= 0) activeCompiled.splice(idx, 1);
    }

    // 2. Compile and finalize zero-width milestones at t in topological order
    const milestonesAtT = parsedBlocks
      .filter((p) => p.startMs === t && p.endMs === t)
      .sort((a, b) => a.topoOrder - b.topoOrder);
    for (const msBlock of milestonesAtT) {
      const startSnapshot = buildCombinedStartSnapshot(
        settledStage,
        activeCompiled,
        t,
        input.castOrder,
      );
      const ev = input.eventsByBlockId.get(msBlock.block.blockId);
      const preActs = input.precompiledActsByBlockId?.get(msBlock.block.blockId);
      const acts = preActs
        ? [...preActs]
        : ev
          ? compileChoreography(ev, startSnapshot)
          : [];
      const compiled: CompiledDagBlockPlan = {
        block: msBlock.block,
        startMs: msBlock.startMs,
        endMs: msBlock.endMs,
        topoOrder: msBlock.topoOrder,
        startSnapshot,
        acts,
      };
      compiledById.set(msBlock.block.blockId, compiled);
      applyBlockSettlementToStageMut(settledStage, compiled, committedOutboxBlockIds);
    }

    // 3. Emit checkpoint AFTER finalizing all blocks with endMs <= t
    if (!input.disableCheckpoints && bIdx % snapshotEveryNSpans === 0) {
      checkpoints.push({
        boundaryIndex: bIdx,
        simMs: t,
        settledStage: cloneStageWorldSnapshot(settledStage),
        committedOutboxBlockIds: new Set(committedOutboxBlockIds),
      });
    }

    // 4. Compile positive-duration blocks starting at t against combined active state
    const startingAtT = parsedBlocks
      .filter((p) => p.startMs === t && p.endMs > p.startMs)
      .sort((a, b) => a.topoOrder - b.topoOrder);
    for (const item of startingAtT) {
      const startSnapshot = buildCombinedStartSnapshot(
        settledStage,
        activeCompiled,
        t,
        input.castOrder,
      );
      const ev = input.eventsByBlockId.get(item.block.blockId);
      const preActs = input.precompiledActsByBlockId?.get(item.block.blockId);
      const acts = preActs
        ? [...preActs]
        : ev
          ? compileChoreography(ev, startSnapshot)
          : [];
      const compiled: CompiledDagBlockPlan = {
        block: item.block,
        startMs: item.startMs,
        endMs: item.endMs,
        topoOrder: item.topoOrder,
        startSnapshot,
        acts,
      };
      compiledById.set(item.block.blockId, compiled);
      activeCompiled.push(compiled);
    }
  }

  const blocksInTopoOrder = parsedBlocks
    .map((p) => compiledById.get(p.block.blockId)!)
    .filter(Boolean);
  const blocksByEndOrder = [...blocksInTopoOrder].sort(
    (a, b) =>
      a.endMs - b.endMs ||
      (a.startMs === a.endMs ? 1 : 0) - (b.startMs === b.endMs ? 1 : 0) ||
      a.topoOrder - b.topoOrder,
  );

  return {
    timelineId: input.dag.timelineId,
    revision: input.dag.revision,
    castOrder: [...input.castOrder],
    initialSnapshot: baseSnapshot,
    timeMap,
    blocksInTopoOrder,
    blocksByEndOrder,
    blockById: compiledById,
    checkpoints,
    snapshotEveryNSpans,
  };
}

export function evaluateDagAtPlayhead(
  plan: CompiledDagReplayPlan,
  playheadSimMs: number,
  opts?: {
    isReplay?: boolean;
    viewportSize?: { width: number; height: number };
    viewportMode?: 'desktop' | 'mobile';
    focusBlockId?: string | null;
    chromeInsets?: StageFocusCameraInsets;
  },
): DagPlayheadEvaluation {
  if (typeof playheadSimMs !== 'number' || !Number.isFinite(playheadSimMs)) {
    throw new RangeError('playheadSimMs must be a finite number');
  }

  const clampedSimMs = Math.min(
    plan.timeMap.simEndMs,
    Math.max(plan.timeMap.simStartMs, playheadSimMs),
  );
  const isReplay = opts?.isReplay ?? true;
  const viewportSize = opts?.viewportSize ?? { width: 1440, height: 900 };
  const viewportMode = opts?.viewportMode ?? 'desktop';

  // Find latest checkpoint with simMs <= clampedSimMs
  let chosenCp: DagKeyframeCheckpoint | null = null;
  for (let i = plan.checkpoints.length - 1; i >= 0; i--) {
    if (plan.checkpoints[i].simMs <= clampedSimMs) {
      chosenCp = plan.checkpoints[i];
      break;
    }
  }

  const working = cloneStageWorldSnapshot(chosenCp ? chosenCp.settledStage : plan.initialSnapshot);
  const committedOutboxBlockIds = new Set<string>(
    chosenCp ? chosenCp.committedOutboxBlockIds : [],
  );
  const cpSimMs = chosenCp ? chosenCp.simMs : Number.NEGATIVE_INFINITY;

  const settledBlockIds: string[] = [];
  for (const cp of plan.blocksByEndOrder) {
    if (cp.block.isOpenEnded) continue;
    if (cp.endMs <= clampedSimMs) {
      settledBlockIds.push(cp.block.blockId);
      if (cp.endMs > cpSimMs) {
        applyBlockSettlementToStageMut(working, cp, committedOutboxBlockIds);
      }
    }
  }

  clearTransientSnapshotLayersMut(working);

  // Determine concurrently active blocks at clampedSimMs
  const activeBlocks: CompiledDagBlockPlan[] = [];
  for (const cp of plan.blocksInTopoOrder) {
    if (cp.block.isOpenEnded) {
      if (cp.startMs <= clampedSimMs && clampedSimMs <= cp.endMs) {
        activeBlocks.push(cp);
      }
    } else if (cp.startMs <= clampedSimMs && clampedSimMs < cp.endMs) {
      activeBlocks.push(cp);
    }
  }

  // Deterministic tie order: explicit causal topology, then (startMs, laneIndex, AgentId, blockId)
  activeBlocks.sort(
    (a, b) =>
      a.topoOrder - b.topoOrder ||
      a.startMs - b.startMs ||
      a.block.laneIndex - b.block.laneIndex ||
      compareAscii(a.block.trackAgentId, b.block.trackAgentId) ||
      compareAscii(a.block.blockId, b.block.blockId),
  );

  // Resolve same-actor collision priority strictly:
  // NEEDS YOU (0) > gate/review pose (1) > primary motion (2) > partner motion (3)
  const winnerByActor = new Map<AgentId, { blockId: string; priority: number }>();
  for (const cp of activeBlocks) {
    const actorIdsInActs = new Set<AgentId>();
    for (const act of cp.acts) {
      actorIdsInActs.add(act.actorId);
    }
    for (const aid of actorIdsInActs) {
      const p = getBlockCollisionPriorityForActor(cp, aid);
      if (p === null) continue;
      const prev = winnerByActor.get(aid);
      if (!prev || p < prev.priority) {
        winnerByActor.set(aid, { blockId: cp.block.blockId, priority: p });
      }
    }
  }

  const spotlightParticipants = new Set<AgentId>();
  const spotlightRooms = new Set<string>();
  const spotlightStations = new Set<string>();
  const seenOutboxBlocks = new Set<string>(committedOutboxBlockIds);
  const activeActsForCamera: ChoreographyAct[] = [];
  const selectedActiveActs: ChoreographyAct[] = [];
  let focusedRelay: DossierRelayState | null = null;
  let fallbackActiveRelay: DossierRelayState | null = null;

  for (const cp of activeBlocks) {
    const spanMs = Math.max(1, cp.endMs - cp.startMs);
    const rawLocalT = clampUnitProgress((clampedSimMs - cp.startMs) / spanMs);
    const localProgress = cp.block.isOpenEnded ? Math.min(0.92, rawLocalT) : rawLocalT;

    const evalRes = evaluateChoreographyAtProgress(cp.startSnapshot, cp.acts, localProgress, {
      isReplay,
      viewportSize,
      viewportMode,
    });
    const evalWorking = evalRes.workingStage;

    const winningAgentsForBlock = new Set<AgentId>();
    const secondaryTargets = new Set<AgentId>();
    for (const act of cp.acts) {
      if (winnerByActor.get(act.actorId)?.blockId === cp.block.blockId) {
        winningAgentsForBlock.add(act.actorId);
      }
      if (act.targetAgentId && act.targetAgentId !== act.actorId) {
        secondaryTargets.add(act.targetAgentId);
      }
    }

    if (winningAgentsForBlock.size > 0) {
      activeActsForCamera.push(...cp.acts);
      if (opts?.focusBlockId && opts.focusBlockId === cp.block.blockId) {
        selectedActiveActs.push(...cp.acts);
      }
    }

    for (const aid of winningAgentsForBlock) {
      const nextAg = evalWorking.agents[aid];
      if (nextAg) {
        if (!working.activeAgentIds.includes(aid)) {
          working.activeAgentIds.push(aid);
        }
        working.agents[aid] = {
          ...nextAg,
          path: nextAg.path.map((pt) => ({ ...pt })),
          targetStation: nextAg.targetStation ? { ...nextAg.targetStation } : null,
        };
      }
      const nextCarried = evalWorking.carriedByAgent[aid];
      if (nextCarried) {
        working.carriedByAgent[aid] = { ...nextCarried };
      } else {
        delete working.carriedByAgent[aid];
      }
      const nextPres = evalWorking.agentPresentation?.[aid];
      if (nextPres) {
        if (!working.agentPresentation) working.agentPresentation = {};
        working.agentPresentation[aid] = { ...nextPres };
      }
      for (const trail of evalWorking.footstepTrails) {
        if (trail.agentId === aid) {
          working.footstepTrails.push({
            agentId: trail.agentId,
            points: trail.points.map((pt) => ({ ...pt })),
          });
        }
      }
      for (const probe of evalWorking.auditProbes) {
        if (probe.auditorId === aid) {
          working.auditProbes.push({
            ...probe,
            fromUV: { ...probe.fromUV },
            toUV: { ...probe.toUV },
          });
        }
      }
      const clearsRing = cp.acts.some(
        (a) =>
          a.actorId === aid &&
          (a.kind === 'gate_resolution' || a.kind === 'outbox_seal'),
      );
      if (clearsRing) {
        working.postureRings = working.postureRings.filter(
          (ring) => !(ring.agentId === aid && ring.tone === 'needs_you'),
        );
      }
      for (const ring of evalWorking.postureRings) {
        if (ring.agentId === aid) {
          working.postureRings = [
            ...working.postureRings.filter(
              (r) => !(r.agentId === ring.agentId && r.tone === ring.tone),
            ),
            { ...ring },
          ];
        }
      }
    }

    for (const tid of secondaryTargets) {
      if (winnerByActor.has(tid)) continue;
      const targetWorking = working.agents[tid];
      const targetEval = evalWorking.agents[tid];
      if (targetWorking && targetEval && !isAgentAwaitingGate(targetWorking)) {
        targetWorking.pose = targetEval.pose;
        targetWorking.facing = targetEval.facing;
        targetWorking.status = targetEval.status;
        targetWorking.activity = targetEval.activity;
        targetWorking.bubble = null;
      }
    }

    if (winningAgentsForBlock.size > 0) {
      for (const rig of evalWorking.ephemeralProps) {
        if (
          !working.ephemeralProps.some(
            (existing) =>
              existing.id === rig.id || doesRectsOverlap(existing.footprint, rig.footprint),
          )
        ) {
          working.ephemeralProps.push(cloneEphemeralProp(rig));
        }
      }
      for (const ov of evalWorking.propPresentationOverrides ?? []) {
        working.propPresentationOverrides = [
          ...(working.propPresentationOverrides ?? []).filter(
            (e) => !(e.roomKey === ov.roomKey && e.placementKey === ov.placementKey),
          ),
          {
            ...ov,
            ...(ov.anchorUV ? { anchorUV: { ...ov.anchorUV } } : {}),
          },
        ];
      }
      for (const vp of evalWorking.voiceProjections ?? []) {
        const list = (working.voiceProjections ??= []);
        if (!list.some((existing) => existing.id === vp.id)) {
          list.push(cloneVoiceProjection(vp));
        }
      }
      for (const callout of evalWorking.conversationCallouts ?? []) {
        const speakerAg = working.agents[callout.speakerId];
        if (!speakerAg || isAgentAwaitingGate(speakerAg)) continue;
        const list = (working.conversationCallouts ??= []);
        if (!list.some((existing) => existing.id === callout.id)) {
          list.push({ ...callout });
        }
      }
      for (const probe of evalWorking.qaProbes ?? []) {
        if (!working.agents[probe.targetId]) continue;
        const list = (working.qaProbes ??= []);
        if (!list.some((existing) => existing.id === probe.id)) {
          list.push(cloneQaProbe(probe));
        }
      }
      for (const xfer of evalWorking.smartTransfers ?? []) {
        const list = (working.smartTransfers ??= []);
        if (!list.some((existing) => existing.id === xfer.id)) {
          list.push(cloneSmartTransfer(xfer));
        }
      }
      for (const celeb of evalWorking.celebrations ?? []) {
        const celebList = (working.celebrations ??= []);
        if (celebList.some((existing) => existing.id === celeb.id)) continue;
        const displayedCast = [...working.activeAgentIds];
        const nextBeats: StageCelebrationAgentBeat[] = displayedCast.map((aid, idx) => {
          const ag = working.agents[aid];
          const overlayOnly = Boolean(
            ag && (isAgentAwaitingGate(ag) || ag.path.length > 0 || ag.status === 'WALKING'),
          );
          if (ag && !overlayOnly) {
            ag.pose = celeb.pose;
          }
          spotlightParticipants.add(aid);
          const staggerOffsetRatio = Math.min(0.65, (idx * 80) / celeb.durationMs);
          return {
            agentId: aid,
            uv: ag ? { u: ag.u, v: ag.v } : { ...celeb.anchorUV },
            pose: celeb.pose,
            progress: clampUnitProgress(
              (celeb.progress - staggerOffsetRatio) / Math.max(0.1, 1 - staggerOffsetRatio),
            ),
            overlayOnly,
          };
        });
        celebList.push({
          ...cloneCelebrationCue(celeb),
          castAgentIds: displayedCast,
          agentBeats: nextBeats,
        });
      }
      if (
        typeof evalWorking.outboxArrivalProgress === 'number' &&
        (working.outboxArrivalProgress === null ||
          working.outboxArrivalProgress === undefined ||
          evalWorking.outboxArrivalProgress > working.outboxArrivalProgress)
      ) {
        working.outboxArrivalProgress = evalWorking.outboxArrivalProgress;
      }
      mergeChangedPropStateMut(working.propState, evalWorking.propState, cp.startSnapshot.propState);
      if (
        cp.block.eventType === 'output.archived' &&
        !seenOutboxBlocks.has(cp.block.blockId) &&
        evalWorking.archivedOutputCount > cp.startSnapshot.archivedOutputCount
      ) {
        seenOutboxBlocks.add(cp.block.blockId);
        working.archivedOutputCount = Math.max(
          working.archivedOutputCount + 1,
          evalWorking.archivedOutputCount,
        );
      }
      if (isReplay && evalWorking.spotlight) {
        for (const pid of evalWorking.spotlight.participantAgentIds) spotlightParticipants.add(pid);
        for (const rk of evalWorking.spotlight.targetRoomKeys) spotlightRooms.add(rk);
        for (const sk of evalWorking.spotlight.targetStationKeys) spotlightStations.add(sk);
      }
      if (evalWorking.activeDossierRelay) {
        const clonedRelay: DossierRelayState = {
          ...evalWorking.activeDossierRelay,
          waypoints: evalWorking.activeDossierRelay.waypoints.map((pt) => ({ ...pt })),
        };
        if (opts?.focusBlockId && opts.focusBlockId === cp.block.blockId) {
          focusedRelay = clonedRelay;
        } else if (!fallbackActiveRelay) {
          fallbackActiveRelay = clonedRelay;
        }
      }
    }
  }

  working.activeDossierRelay = focusedRelay ?? fallbackActiveRelay;

  const isAtTerminalEnd =
    activeBlocks.length === 0 && clampedSimMs >= plan.timeMap.simEndMs;
  if (isReplay && activeBlocks.length > 0 && !isAtTerminalEnd) {
    working.spotlight = {
      active: true,
      participantAgentIds: Array.from(spotlightParticipants),
      targetRoomKeys: Array.from(spotlightRooms),
      targetStationKeys: Array.from(spotlightStations),
    };
  } else {
    working.spotlight = null;
  }

  const projected = projectCastFilteredSnapshot(working, plan.castOrder);
  const cameraActs =
    selectedActiveActs.length > 0 ? selectedActiveActs : activeActsForCamera;
  const focusCamera =
    cameraActs.length > 0
      ? computeFocusCameraForSnapshot(
          projected,
          cameraActs,
          viewportSize,
          viewportMode,
          opts?.chromeInsets,
        )
      : { ...projected.camera };
  projected.camera = { ...focusCamera };

  const activeAgentSet = new Set<AgentId>();
  for (const [aid] of winnerByActor.entries()) {
    if (projected.agents[aid]) activeAgentSet.add(aid);
  }

  return {
    playheadSimMs: clampedSimMs,
    workingStage: projected,
    focusCamera,
    activeBlockIds: activeBlocks.map((cp) => cp.block.blockId),
    activeAgentIds: AGENT_ORDER.filter((id) => activeAgentSet.has(id)),
    settledBlockIds,
  };
}

export function buildStudioThreadDag(input: {
  timelineId: string;
  revision: number;
  blocks: readonly DagTrackBlock[];
  causalEdges?: readonly DagCausalEdge[];
}): StudioThreadDag {
  const lanedBlocks = allocateDagTrackLanes(input.blocks);
  const causalEdges = [...(input.causalEdges ?? [])];
  const validation = validateDagGraph(lanedBlocks, causalEdges);
  if (!validation.valid) {
    throw new Error(`Invalid StudioThreadDag: ${validation.errors[0]}`);
  }
  const timeMap = buildPiecewiseTimeMap(lanedBlocks);
  return {
    timelineId: input.timelineId,
    revision: input.revision,
    blocks: lanedBlocks,
    causalEdges,
    timeMap,
  };
}

export function compileThreadDagReplayPlan(
  thread: StudioThread,
  opts?: {
    snapshotEveryNSpans?: number;
    disableCheckpoints?: boolean;
  },
): CompiledDagReplayPlan | null {
  if (!thread.dag || thread.dag.blocks.length === 0) {
    return null;
  }

  const castOrder =
    thread.participantAgentIds.length > 0
      ? [...thread.participantAgentIds]
      : /* SAFETY: thread initialSnapshot keys are AgentIds */ (Object.keys(thread.initialSnapshot?.agents ?? {}) as AgentId[]);

  let initialSnapshot = thread.initialSnapshot;
  if (!initialSnapshot) {
    const rooms = thread.lockedRooms.map((r) => ({ ...r }));
    const fullLoadouts = /* SAFETY: populated across all AGENT_ORDER keys below */ {} as Record<AgentId, AgentLoadout>;
    for (const id of AGENT_ORDER) {
      fullLoadouts[id] =
        thread.participantLoadouts[id] ?? createDefaultLoadout(id);
    }
    const agents = assignAgentsToRooms(rooms, castOrder, {}, false, { current: 0 });
    initialSnapshot = projectCastFilteredSnapshot(
      buildStageWorldSnapshot({
        rooms,
        activeAgentIds: castOrder,
        agentLoadouts: fullLoadouts,
        agents,
        propState: { ...DEFAULT_RECORDED_PROP_STATE },
        archivedOutputCount: 0,
        activeDossierRelay: null,
        camera: { camX: 0, camY: 18, camZoom: rooms.length >= 5 ? 0.88 : 1.02 },
      }),
      castOrder,
    );
  }

  const entryById = new Map<string, ThreadEntry>();
  for (const entry of thread.entries) {
    entryById.set(entry.id, entry);
    if (entry.dagBlockId) entryById.set(entry.dagBlockId, entry);
  }

  const eventsByBlockId = new Map<string, RuntimeEvent>();
  const precompiledActsByBlockId = new Map<string, readonly ChoreographyAct[]>();
  let lastOutputKind: OutputKind | undefined;

  const sortedBlocks = [...thread.dag.blocks]
    .filter((b) => !b.isContainer)
    .sort(
      (a, b) =>
        parseStrictUtcMs(a.startedAt) - parseStrictUtcMs(b.startedAt) ||
        compareAscii(a.blockId, b.blockId),
    );

  for (const block of sortedBlocks) {
    const matchedEntry =
      (block.sourceEntryId ? entryById.get(block.sourceEntryId) : undefined) ??
      entryById.get(block.blockId);
    if (matchedEntry?.actScript && matchedEntry.actScript.length > 0) {
      precompiledActsByBlockId.set(block.blockId, matchedEntry.actScript);
    }
    const ev = buildRuntimeEventFromBlockDescriptor(
      {
        threadId: thread.threadId,
        issueNumber: thread.issueNumber,
        prNumber: thread.prNumber,
        outputKind: thread.outputKind,
      },
      {
        blockId: block.blockId,
        phase: block.phase,
        eventType: block.eventType,
        actorId: block.trackAgentId,
        targetAgentId: block.targetAgentId,
        fromAgentId: block.fromAgentId,
        toAgentId: block.toAgentId,
        role: block.role,
        station: block.station,
        verdict: block.verdict,
        decision: block.decision,
        outputKind: block.outputKind,
        startedAt: block.startedAt,
        endedAt: block.endedAt,
        durationMs: block.durationMs,
        headline: block.headline,
        detail: block.summary,
        dialogue: block.dialogue,
      },
      lastOutputKind,
    );
    if (block.outputKind && block.outputKind !== 'audit_verdict') {
      lastOutputKind = block.outputKind;
    }
    eventsByBlockId.set(block.blockId, ev);
  }

  return compileDagReplayPlan({
    initialSnapshot,
    castOrder,
    dag: thread.dag,
    eventsByBlockId,
    precompiledActsByBlockId,
    snapshotEveryNSpans: opts?.snapshotEveryNSpans,
    disableCheckpoints: opts?.disableCheckpoints,
  });
}

export function evaluateSettledDagThread(thread: StudioThread): StageWorldSnapshot | null {
  const plan = compileThreadDagReplayPlan(thread, { disableCheckpoints: true });
  if (!plan) return null;
  return evaluateDagAtPlayhead(plan, plan.timeMap.simEndMs, {
    isReplay: false,
  }).workingStage;
}

export function compileRecordedFactoryThread(
  seed: RecordedFactoryThreadSeed,
): StudioThread {
  const lockedRooms: RoomModuleInstance[] = PRESET_LAYOUTS[seed.layoutPreset].map((r) => ({ ...r }));
  const fullLoadouts = /* SAFETY: populated across all AGENT_ORDER keys below */ {} as Record<AgentId, AgentLoadout>;
  const participantLoadouts: Partial<Record<AgentId, AgentLoadout>> = {};
  const castOrder = [...seed.participantAgentIds];

  for (const id of AGENT_ORDER) {
    const presetLoadout = /* SAFETY: FACTORY_SPRINT_LOADOUTS contains partial AgentId overrides */ (FACTORY_SPRINT_LOADOUTS as Record<string, AgentLoadout>)[id];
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
  const initialSnapshot = projectCastFilteredSnapshot(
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

  const rawBlocks: DagTrackBlock[] =
    seed.blocks && seed.blocks.length > 0
      ? seed.blocks.map((b) => ({ ...b }))
      : seed.turns.map((turn) => ({
          blockId: turn.turnId,
          threadId: seed.threadId,
          runId: seed.threadId,
          trackAgentId: turn.actorId,
          role: turn.role,
          phase: turn.phase,
          eventType: turn.eventType,
          startedAt: turn.startedAt,
          endedAt: turn.endedAt,
          durationMs: turn.durationMs,
          laneIndex: 0,
          station: turn.station,
          headline: turn.headline,
          summary: turn.detail,
          sourceEntryId: turn.turnId,
          ...(turn.targetAgentId ? { targetAgentId: turn.targetAgentId } : {}),
          ...(turn.fromAgentId ? { fromAgentId: turn.fromAgentId } : {}),
          ...(turn.toAgentId ? { toAgentId: turn.toAgentId } : {}),
          ...(turn.verdict ? { verdict: turn.verdict } : {}),
          ...(turn.decision
            ? {
                decision:
                  turn.decision === 'rejected'
                    ? ('revisions_requested' satisfies ApprovalGateDecision)
                    : ('approved' satisfies ApprovalGateDecision),
              }
            : {}),
          ...(turn.outputKind ? { outputKind: turn.outputKind } : {}),
        }));

  const hasValidDagIntervals =
    rawBlocks.length > 0 &&
    rawBlocks.every((b) => {
      const s = parseStrictUtcMs(b.startedAt);
      const e = parseStrictUtcMs(b.endedAt);
      return Number.isFinite(s) && Number.isFinite(e) && e >= s;
    });

  if (hasValidDagIntervals) {
    const dag = buildStudioThreadDag({
      timelineId: seed.threadId,
      revision: 1,
      blocks: rawBlocks,
      causalEdges: seed.causalEdges ?? [],
    });

    const eventsByBlockId = new Map<string, RuntimeEvent>();
    let lastOutputKind: OutputKind | undefined;
    const sortedBlocksForEvents = [...dag.blocks]
      .filter((b) => !b.isContainer)
      .sort(
        (a, b) =>
          parseStrictUtcMs(a.startedAt) - parseStrictUtcMs(b.startedAt) ||
          compareAscii(a.blockId, b.blockId),
      );
    for (const block of sortedBlocksForEvents) {
      eventsByBlockId.set(
        block.blockId,
        buildRuntimeEventFromBlockDescriptor(
          {
            threadId: seed.threadId,
            issueNumber: seed.issueNumber,
            prNumber: seed.prNumber,
            outputKind: seed.outputKind,
            outputTitle: seed.outputTitle,
          },
          {
            blockId: block.blockId,
            phase: block.phase,
            eventType: block.eventType,
            actorId: block.trackAgentId,
            targetAgentId: block.targetAgentId,
            fromAgentId: block.fromAgentId,
            toAgentId: block.toAgentId,
            role: block.role,
            station: block.station,
            verdict: block.verdict,
            decision: block.decision,
            outputKind: block.outputKind,
            startedAt: block.startedAt,
            endedAt: block.endedAt,
            durationMs: block.durationMs,
            headline: block.headline,
            detail: block.summary,
            dialogue: block.dialogue,
          },
          lastOutputKind,
        ),
      );
      if (block.outputKind && block.outputKind !== 'audit_verdict') {
        lastOutputKind = block.outputKind;
      }
    }

    const plan = compileDagReplayPlan({
      initialSnapshot,
      castOrder,
      dag,
      eventsByBlockId,
    });

    const blockById = new Map<string, DagTrackBlock>();
    for (const b of dag.blocks) {
      blockById.set(b.blockId, b);
    }

    const entries: ThreadEntry[] = [];
    const archivedOutputs: ArchivedOutputEntry[] = [];

    for (const turn of seed.turns) {
      const compiledBlock = plan.blockById.get(turn.turnId);
      const dagBlock = blockById.get(turn.turnId);
      const snapshotBefore = compiledBlock?.startSnapshot ?? initialSnapshot;
      const actScript = compiledBlock?.acts ?? [];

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
        dagBlockId: dagBlock?.blockId ?? turn.turnId,
        ...(dagBlock?.logSummary ? { logSummary: dagBlock.logSummary } : {}),
      };
      entries.push(entry);

      if (turn.eventType === 'output.archived') {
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
          destinationLabel:
            resolveCanonicalOutboxPlacement(lockedRooms)?.destinationLabel ??
            (provenance.outboxRoomKey ? 'Command Outbox' : 'Outbox Archive'),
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
      dag,
    };
  }

  // Legacy fallback for point-only / non-DAG Thread seeds without valid paired intervals
  let workingSnapshot = initialSnapshot;
  const entries: ThreadEntry[] = [];
  const archivedOutputs: ArchivedOutputEntry[] = [];
  let lastOutputKind: OutputKind | undefined;

  for (const turn of seed.turns) {
    const event = buildRuntimeEventFromBlockDescriptor(
      {
        threadId: seed.threadId,
        issueNumber: seed.issueNumber,
        prNumber: seed.prNumber,
        outputKind: seed.outputKind,
        outputTitle: seed.outputTitle,
      },
      { ...turn, blockId: turn.turnId },
      lastOutputKind,
    );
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
      workingSnapshot.archivedOutputCount = archivedOutputs.length + 1;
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
        destinationLabel:
          resolveCanonicalOutboxPlacement(lockedRooms)?.destinationLabel ??
          (provenance.outboxRoomKey ? 'Command Outbox' : 'Outbox Archive'),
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
