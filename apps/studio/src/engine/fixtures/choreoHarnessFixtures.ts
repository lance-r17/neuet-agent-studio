import { AGENT_ROSTER, createDefaultLoadout, PRESET_LAYOUTS } from '../catalog';
import {
  buildStageWorldSnapshot,
  compileChoreography,
  evaluateChoreographyAtProgress,
  HARNESS_FROZEN_REPLAY_PROGRESS,
} from '../choreography';
import { assignAgentsToRooms, collectStationGroups } from '../coordination';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  PropInteractionState,
  RoomModuleInstance,
  RuntimeEvent,
  StageWorldSnapshot,
  StationSlot,
  TeamId,
  ThreadEntry,
} from '../types';

export type ChoreoHarnessScenarioId =
  | 'choreo-easel'
  | 'choreo-diff'
  | 'choreo-audit'
  | 'choreo-outbox'
  | 'choreo-comms'
  | 'choreo-qa-verdicts'
  | 'choreo-transfer'
  | 'choreo-celebrate';

export interface ChoreoHarnessBundle {
  runId: ChoreoHarnessScenarioId;
  title: string;
  squadId: TeamId;
  rooms: RoomModuleInstance[];
  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  agents: Record<AgentId, AgentRuntimeState>;
  propState: PropInteractionState;
  entries: ThreadEntry[];
  previewSnapshot: StageWorldSnapshot;
}

const DEFAULT_PROP_STATE: PropInteractionState = {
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

function buildAllDefaultLoadouts(): Record<AgentId, AgentLoadout> {
  return {
    ara: createDefaultLoadout('ara'),
    miro: createDefaultLoadout('miro'),
    remi: createDefaultLoadout('remi'),
    ace: createDefaultLoadout('ace'),
    zoe: createDefaultLoadout('zoe'),
    kai: createDefaultLoadout('kai'),
    luna: createDefaultLoadout('luna'),
    leo: { ...createDefaultLoadout('leo'), role: 'auditor' },
    nia: createDefaultLoadout('nia'),
    finn: createDefaultLoadout('finn'),
  };
}

function pinAgentToSlotMut(
  agents: Record<AgentId, AgentRuntimeState>,
  id: AgentId,
  slot: StationSlot | undefined,
): void {
  if (!slot) return;
  agents[id] = {
    id,
    u: slot.u,
    v: slot.v,
    z: slot.z || 0,
    walkOriginU: slot.walkU,
    walkOriginV: slot.walkV,
    pose: slot.pose,
    facing: slot.facing,
    status: slot.status,
    activity: slot.activity,
    bubble: slot.bubble,
    stationKey: slot.key,
    groupKey: slot.groupKey,
    chairSlot: slot.chairSlot,
    arrivedAt: 1,
    path: [],
    walkPhase: 0,
    targetStation: null,
  };
}

function findSlotInGroups(
  rooms: RoomModuleInstance[],
  predicate: (slot: StationSlot) => boolean,
): StationSlot | undefined {
  for (const grp of collectStationGroups(rooms)) {
    const list =
      grp.archetype === 'seat_with_partners'
        ? [grp.primarySeat, ...grp.partnerSlots]
        : grp.archetype === 'sofa2'
          ? [...grp.cushions, grp.sideSlot]
          : [grp.soloSlot, ...grp.multiSlots];
    const match = list.find(predicate);
    if (match) return match;
  }
  return undefined;
}

export function buildChoreoHarnessBundle(
  scenario: ChoreoHarnessScenarioId,
): ChoreoHarnessBundle {
  const loadouts = buildAllDefaultLoadouts();
  const propState: PropInteractionState = { ...DEFAULT_PROP_STATE };

  if (scenario === 'choreo-easel') {
    const rooms: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 0, rv: 1, kind: 'lounge' },
    ];
    const activeAgentIds: AgentId[] = ['ara', 'zoe'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    pinAgentToSlotMut(
      agents,
      'ara',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_cmd_desk')),
    );
    pinAgentToSlotMut(
      agents,
      'zoe',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_sofa1')),
    );

    const snapshotBefore = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 0,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 1.02 },
    });

    const ev: RuntimeEvent = {
      eventId: 'choreo_easel_ev1',
      ts: '2026-12-05T09:42:03Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: '2026-12-05T09:42:03Z',
      durationMs: 3000,
      runId: 'choreo-easel',
      event: 'dossier.relayed',
      from: 'ara',
      to: 'zoe',
      role: 'orchestrator',
      outputKind: 'design_kit',
      title: 'Design Kit Handoff',
      summary: 'Handing off validated Design Kit tokens for easel review.',
    };
    const actScript = compileChoreography(ev, snapshotBefore);
    const entry: ThreadEntry = {
      id: 'choreo_easel_entry_1',
      threadId: 'choreo-easel',
      squadId: 'design',
      ts: ev.ts,
      runId: 'choreo-easel',
      eventId: ev.eventId,
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: ev.ts,
      durationMs: 3000,
      ingestSeq: 1,
      eventType: 'dossier.relayed',
      outputKind: 'design_kit',
      title: ev.title ?? 'Design Kit Handoff',
      summary: ev.summary ?? '',
      fromAgentId: 'ara',
      toAgentId: 'zoe',
      explicitAgentIds: ['ara', 'zoe'],
      role: 'orchestrator',
      delivered: true,
      snapshotBefore,
      actScript,
    };
    const previewStage = evaluateChoreographyAtProgress(
      snapshotBefore,
      actScript,
      HARNESS_FROZEN_REPLAY_PROGRESS,
      { isReplay: false },
    ).workingStage;

    return {
      runId: 'choreo-easel',
      title: 'Choreo Easel Design Handoff',
      squadId: 'design',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries: [entry],
      previewSnapshot: previewStage,
    };
  }

  if (scenario === 'choreo-diff') {
    const rooms: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 0, rv: 1, kind: 'lounge' },
    ];
    const activeAgentIds: AgentId[] = ['ara', 'kai'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    pinAgentToSlotMut(
      agents,
      'ara',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_cmd_desk')),
    );
    pinAgentToSlotMut(
      agents,
      'kai',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_sofa1')),
    );

    const snapshotBefore = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 0,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 1.02 },
    });

    const ev: RuntimeEvent = {
      eventId: 'choreo_diff_ev1',
      ts: '2026-12-05T09:42:03Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: '2026-12-05T09:42:03Z',
      durationMs: 3000,
      runId: 'choreo-diff',
      event: 'task.assigned',
      from: 'kai',
      to: 'kai',
      agentId: 'kai',
      role: 'builder',
      outputKind: 'code_pr',
      requiredProp: 'collab_desk',
      title: 'Implementation Diff Review',
      summary: 'Reviewing code diff with no free Dev Workstation.',
    };
    const actScript = compileChoreography(ev, snapshotBefore);
    const entry: ThreadEntry = {
      id: 'choreo_diff_entry_1',
      threadId: 'choreo-diff',
      squadId: 'dev',
      ts: ev.ts,
      runId: 'choreo-diff',
      eventId: ev.eventId,
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: ev.ts,
      durationMs: 3000,
      ingestSeq: 1,
      eventType: 'task.assigned',
      outputKind: 'code_pr',
      title: ev.title ?? 'Implementation Diff Review',
      summary: ev.summary ?? '',
      fromAgentId: 'kai',
      toAgentId: 'kai',
      explicitAgentIds: ['kai'],
      role: 'builder',
      snapshotBefore,
      actScript,
    };
    const previewStage = evaluateChoreographyAtProgress(
      snapshotBefore,
      actScript,
      HARNESS_FROZEN_REPLAY_PROGRESS,
      { isReplay: false },
    ).workingStage;

    return {
      runId: 'choreo-diff',
      title: 'Choreo Diff Code Rig',
      squadId: 'dev',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries: [entry],
      previewSnapshot: previewStage,
    };
  }

  if (scenario === 'choreo-audit') {
    const rooms: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'collab' },
      { ru: 0, rv: 1, kind: 'lounge' },
    ];
    const activeAgentIds: AgentId[] = ['leo', 'kai', 'ace', 'finn', 'miro'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    pinAgentToSlotMut(
      agents,
      'kai',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_col_desk1')),
    );
    pinAgentToSlotMut(
      agents,
      'ace',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_col1_partner')),
    );
    pinAgentToSlotMut(
      agents,
      'finn',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_col2_partner')),
    );
    pinAgentToSlotMut(
      agents,
      'leo',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_coffee_solo')),
    );
    pinAgentToSlotMut(
      agents,
      'miro',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_sofa1')),
    );

    const snapshotRevise = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 0,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 1.02 },
    });

    const evRevise: RuntimeEvent = {
      eventId: 'choreo_audit_ev1',
      ts: '2026-12-05T09:42:03Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: '2026-12-05T09:42:03Z',
      durationMs: 3000,
      runId: 'choreo-audit',
      event: 'qa.completed',
      from: 'leo',
      to: 'kai',
      agentId: 'leo',
      targetAgentId: 'kai',
      role: 'auditor',
      verdict: 'REVISE',
      outputKind: 'audit_verdict',
      title: 'Audit Spec Grid REVISE Check',
      summary: 'Both partner Slots occupied; flagging REVISE on Audit Spec Grid.',
    };
    const actsRevise = compileChoreography(evRevise, snapshotRevise);
    const entryRevise: ThreadEntry = {
      id: 'choreo_audit_entry_1',
      threadId: 'choreo-audit',
      squadId: 'ops',
      ts: evRevise.ts,
      runId: 'choreo-audit',
      eventId: evRevise.eventId,
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: evRevise.ts,
      durationMs: 3000,
      ingestSeq: 1,
      eventType: 'qa.completed',
      outputKind: 'audit_verdict',
      verdict: 'REVISE',
      title: evRevise.title ?? 'Audit Spec Grid REVISE Check',
      summary: evRevise.summary ?? '',
      fromAgentId: 'leo',
      toAgentId: 'kai',
      explicitAgentIds: ['leo', 'kai'],
      role: 'auditor',
      snapshotBefore: snapshotRevise,
      actScript: actsRevise,
    };

    const evPinboard: RuntimeEvent = {
      eventId: 'choreo_audit_ev2',
      ts: '2026-12-05T09:42:06Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:03Z',
      endedAt: '2026-12-05T09:42:06Z',
      durationMs: 3000,
      runId: 'choreo-audit',
      event: 'dossier.relayed',
      from: 'miro',
      to: 'kai',
      role: 'strategist',
      outputKind: 'spec_dossier',
      requiredProp: 'holo_table',
      title: 'Citation Pinboard Spec Handoff',
      summary: 'Handing off Spec Dossier across Citation Pinboard.',
    };
    const actsPinboard = compileChoreography(evPinboard, snapshotRevise);
    const entryPinboard: ThreadEntry = {
      id: 'choreo_audit_entry_2',
      threadId: 'choreo-audit',
      squadId: 'ops',
      ts: evPinboard.ts,
      runId: 'choreo-audit',
      eventId: evPinboard.eventId,
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:03Z',
      endedAt: evPinboard.ts,
      durationMs: 3000,
      ingestSeq: 2,
      eventType: 'dossier.relayed',
      outputKind: 'spec_dossier',
      title: evPinboard.title ?? 'Citation Pinboard Spec Handoff',
      summary: evPinboard.summary ?? '',
      fromAgentId: 'miro',
      toAgentId: 'kai',
      explicitAgentIds: ['miro', 'kai'],
      role: 'strategist',
      delivered: true,
      snapshotBefore: snapshotRevise,
      actScript: actsPinboard,
    };

    const evPass: RuntimeEvent = {
      eventId: 'choreo_audit_ev3',
      ts: '2026-12-05T09:42:09Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:06Z',
      endedAt: '2026-12-05T09:42:09Z',
      durationMs: 3000,
      runId: 'choreo-audit',
      event: 'qa.completed',
      from: 'leo',
      to: 'kai',
      agentId: 'leo',
      targetAgentId: 'kai',
      role: 'auditor',
      verdict: 'PASS',
      outputKind: 'audit_verdict',
      title: 'Audit Spec Grid PASS Check',
      summary: 'Confirming emerald PASS stamp after follow-up review.',
    };
    const actsPass = compileChoreography(evPass, snapshotRevise);
    const entryPass: ThreadEntry = {
      id: 'choreo_audit_entry_3',
      threadId: 'choreo-audit',
      squadId: 'ops',
      ts: evPass.ts,
      runId: 'choreo-audit',
      eventId: evPass.eventId,
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:06Z',
      endedAt: evPass.ts,
      durationMs: 3000,
      ingestSeq: 3,
      eventType: 'qa.completed',
      outputKind: 'audit_verdict',
      verdict: 'PASS',
      title: evPass.title ?? 'Audit Spec Grid PASS Check',
      summary: evPass.summary ?? '',
      fromAgentId: 'leo',
      toAgentId: 'kai',
      explicitAgentIds: ['leo', 'kai'],
      role: 'auditor',
      snapshotBefore: snapshotRevise,
      actScript: actsPass,
    };

    const previewStage = evaluateChoreographyAtProgress(
      snapshotRevise,
      actsRevise,
      HARNESS_FROZEN_REPLAY_PROGRESS,
      { isReplay: false },
    ).workingStage;

    return {
      runId: 'choreo-audit',
      title: 'Choreo Audit Grid Verification',
      squadId: 'ops',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries: [entryRevise, entryPinboard, entryPass],
      previewSnapshot: previewStage,
    };
  }

  if (scenario === 'choreo-comms') {
    const rooms = PRESET_LAYOUTS.lshape.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'miro', 'remi'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    pinAgentToSlotMut(
      agents,
      'ara',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_cmd_desk')),
    );
    pinAgentToSlotMut(
      agents,
      'miro',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_holo_ne')),
    );
    pinAgentToSlotMut(
      agents,
      'remi',
      findSlotInGroups(rooms, (s) => s.key.endsWith('_holo_sw')),
    );
    const snapshotBefore = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 2,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 0.92 },
    });

    const evAssign: RuntimeEvent = {
      eventId: 'choreo_comms_ev1',
      ts: '2026-12-05T09:42:02Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: '2026-12-05T09:42:03Z',
      durationMs: 3000,
      runId: 'choreo-comms',
      event: 'task.assigned',
      from: 'ara',
      to: 'miro',
      agentId: 'miro',
      role: 'strategist',
      station: 'holo_table',
      title: 'Align Pitch Spec With Funnel Metrics',
      summary: 'Miro, align the Sprint Spec with Pitch Funnel metrics across Holo-Comms.',
      dialogue: {
        lines: [
          {
            speakerId: 'ara',
            listenerId: 'miro',
            text: 'Miro, align Sprint Spec with Pitch Funnel metrics.',
            mood: 'focus',
            channel: 'holo_comms',
            offsetRatio: 0.05,
            durationRatio: 0.65,
          },
          {
            speakerId: 'miro',
            listenerId: 'ara',
            text: 'Syncing funnel metrics on Pitch Holo-Table now.',
            mood: 'approved',
            channel: 'holo_comms',
            offsetRatio: 0.28,
            durationRatio: 0.58,
          },
        ],
      },
    };
    const assignActs = compileChoreography(evAssign, snapshotBefore);
    const afterAssign = evaluateChoreographyAtProgress(snapshotBefore, assignActs, 1, {
      isReplay: false,
    }).workingStage;

    const evCoRoom: RuntimeEvent = {
      eventId: 'choreo_comms_ev2',
      ts: '2026-12-05T09:42:06Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:03Z',
      endedAt: '2026-12-05T09:42:06Z',
      durationMs: 3000,
      runId: 'choreo-comms',
      event: 'dossier.relayed',
      from: 'remi',
      to: 'miro',
      agentId: 'remi',
      role: 'strategist',
      station: 'holo_table',
      delivered: true,
      outputKind: 'spec_dossier',
      title: 'Co-Room Strategy Handover',
      summary: 'Remi shares verified spec telemetry with Miro.',
      dialogue: {
        lines: [
          {
            speakerId: 'remi',
            listenerId: 'miro',
            text: 'Passing verified funnel telemetry face-to-face.',
            mood: 'focus',
            channel: 'co_room',
            offsetRatio: 0.15,
            durationRatio: 0.65,
          },
        ],
      },
    };
    const coRoomActs = compileChoreography(evCoRoom, afterAssign);

    const entryAssign: ThreadEntry = {
      id: 'choreo_comms_entry_1',
      threadId: 'choreo-comms',
      squadId: 'mkt',
      ts: evAssign.ts,
      runId: 'choreo-comms',
      eventId: evAssign.eventId,
      lifecycle: 'completed',
      startedAt: evAssign.startedAt ?? evAssign.ts,
      endedAt: evAssign.endedAt,
      durationMs: 3000,
      ingestSeq: 1,
      eventType: 'task.assigned',
      title: evAssign.title ?? 'Align Pitch Spec',
      summary: evAssign.summary ?? '',
      fromAgentId: 'ara',
      toAgentId: 'miro',
      explicitAgentIds: ['ara', 'miro'],
      role: 'strategist',
      snapshotBefore,
      actScript: assignActs,
    };
    const entryCoRoom: ThreadEntry = {
      id: 'choreo_comms_entry_2',
      threadId: 'choreo-comms',
      squadId: 'mkt',
      ts: evCoRoom.ts,
      runId: 'choreo-comms',
      eventId: evCoRoom.eventId,
      lifecycle: 'completed',
      startedAt: evCoRoom.startedAt ?? evCoRoom.ts,
      endedAt: evCoRoom.endedAt,
      durationMs: 3000,
      ingestSeq: 2,
      eventType: 'dossier.relayed',
      outputKind: 'spec_dossier',
      title: evCoRoom.title ?? 'Co-Room Strategy Handover',
      summary: evCoRoom.summary ?? '',
      fromAgentId: 'remi',
      toAgentId: 'miro',
      explicitAgentIds: ['remi', 'miro'],
      role: 'strategist',
      delivered: true,
      snapshotBefore: afterAssign,
      actScript: coRoomActs,
    };

    const previewStage = evaluateChoreographyAtProgress(snapshotBefore, assignActs, 0.35, {
      isReplay: false,
    }).workingStage;

    return {
      runId: 'choreo-comms',
      title: 'Choreo Co-Room & Holo-Comms',
      squadId: 'mkt',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries: [entryAssign, entryCoRoom],
      previewSnapshot: previewStage,
    };
  }

  if (scenario === 'choreo-qa-verdicts') {
    const rooms = PRESET_LAYOUTS.mega.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'miro', 'remi', 'kai', 'zoe', 'leo'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    const snapshotBefore = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 4,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 0.88 },
    });

    const evRevise: RuntimeEvent = {
      eventId: 'choreo_qa_revise',
      ts: '2026-12-05T09:42:02Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: '2026-12-05T09:42:03Z',
      durationMs: 3000,
      runId: 'choreo-qa-verdicts',
      event: 'qa.completed',
      from: 'leo',
      to: 'ara',
      agentId: 'leo',
      targetAgentId: 'kai',
      role: 'auditor',
      station: 'qa_review',
      verdict: 'REVISE',
      title: 'QA REVISE: Contrast Guardrail',
      summary: 'Leo flagged REVISE notes with Kai via Aero-Probe verification.',
    };
    const reviseActs = compileChoreography(evRevise, snapshotBefore);
    const afterRevise = evaluateChoreographyAtProgress(snapshotBefore, reviseActs, 1, {
      isReplay: false,
    }).workingStage;

    const evPass: RuntimeEvent = {
      eventId: 'choreo_qa_pass',
      ts: '2026-12-05T09:42:06Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:03Z',
      endedAt: '2026-12-05T09:42:06Z',
      durationMs: 3000,
      runId: 'choreo-qa-verdicts',
      event: 'qa.completed',
      from: 'leo',
      to: 'ara',
      agentId: 'leo',
      targetAgentId: 'kai',
      role: 'auditor',
      station: 'qa_review',
      verdict: 'PASS',
      title: 'QA PASS: Verified Checks',
      summary: 'Leo stamped QA PASS at Kai workstation with unified Aero-Probe.',
    };
    const passActs = compileChoreography(evPass, afterRevise);
    const afterPass = evaluateChoreographyAtProgress(afterRevise, passActs, 1, {
      isReplay: false,
    }).workingStage;

    const evNoTarget: RuntimeEvent = {
      eventId: 'choreo_qa_notarget',
      ts: '2026-12-05T09:42:09Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:06Z',
      endedAt: '2026-12-05T09:42:09Z',
      durationMs: 3000,
      runId: 'choreo-qa-verdicts',
      event: 'qa.completed',
      from: 'leo',
      to: 'ara',
      agentId: 'leo',
      role: 'auditor',
      station: 'qa_review',
      verdict: 'PASS',
      title: 'QA Notice Without Target',
      summary: 'Neutral QA notice with no explicit active targetAgentId.',
    };
    const noTargetActs = compileChoreography(evNoTarget, afterPass);

    const previewStage = evaluateChoreographyAtProgress(afterRevise, passActs, 0.65, {
      isReplay: false,
    }).workingStage;

    return {
      runId: 'choreo-qa-verdicts',
      title: 'Choreo Unified QA Verdicts',
      squadId: 'factory',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries: [
        {
          id: 'choreo_qa_v_entry_1',
          threadId: 'choreo-qa-verdicts',
          squadId: 'factory',
          ts: evRevise.ts,
          runId: 'choreo-qa-verdicts',
          eventId: evRevise.eventId,
          lifecycle: 'completed',
          startedAt: evRevise.startedAt ?? evRevise.ts,
          endedAt: evRevise.endedAt,
          durationMs: 3000,
          ingestSeq: 1,
          eventType: 'qa.completed',
          verdict: 'REVISE',
          title: evRevise.title ?? 'QA REVISE',
          summary: evRevise.summary ?? '',
          fromAgentId: 'leo',
          toAgentId: 'kai',
          explicitAgentIds: ['leo', 'kai'],
          role: 'auditor',
          snapshotBefore,
          actScript: reviseActs,
        },
        {
          id: 'choreo_qa_v_entry_2',
          threadId: 'choreo-qa-verdicts',
          squadId: 'factory',
          ts: evPass.ts,
          runId: 'choreo-qa-verdicts',
          eventId: evPass.eventId,
          lifecycle: 'completed',
          startedAt: evPass.startedAt ?? evPass.ts,
          endedAt: evPass.endedAt,
          durationMs: 3000,
          ingestSeq: 2,
          eventType: 'qa.completed',
          verdict: 'PASS',
          title: evPass.title ?? 'QA PASS',
          summary: evPass.summary ?? '',
          fromAgentId: 'leo',
          toAgentId: 'kai',
          explicitAgentIds: ['leo', 'kai'],
          role: 'auditor',
          snapshotBefore: afterRevise,
          actScript: passActs,
        },
        {
          id: 'choreo_qa_v_entry_3',
          threadId: 'choreo-qa-verdicts',
          squadId: 'factory',
          ts: evNoTarget.ts,
          runId: 'choreo-qa-verdicts',
          eventId: evNoTarget.eventId,
          lifecycle: 'completed',
          startedAt: evNoTarget.startedAt ?? evNoTarget.ts,
          endedAt: evNoTarget.endedAt,
          durationMs: 3000,
          ingestSeq: 3,
          eventType: 'qa.completed',
          verdict: 'PASS',
          title: evNoTarget.title ?? 'QA Notice',
          summary: evNoTarget.summary ?? '',
          fromAgentId: 'leo',
          toAgentId: 'ara',
          explicitAgentIds: ['leo'],
          role: 'auditor',
          snapshotBefore: afterPass,
          actScript: noTargetActs,
        },
      ],
      previewSnapshot: previewStage,
    };
  }

  if (scenario === 'choreo-transfer') {
    const rooms = PRESET_LAYOUTS.mega.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'remi', 'kai'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    const snapshotBefore = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 4,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 0.88 },
    });

    const evPortal: RuntimeEvent = {
      eventId: 'choreo_transfer_portal',
      ts: '2026-12-05T09:42:02Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:00Z',
      endedAt: '2026-12-05T09:42:03Z',
      durationMs: 3000,
      runId: 'choreo-transfer',
      event: 'dossier.relayed',
      from: 'remi',
      to: 'ara',
      agentId: 'remi',
      role: 'strategist',
      outputKind: 'spec_dossier',
      delivered: true,
      title: 'Slipstream Portal Dossier',
      summary: 'Remi triggers paired Quantum Slipstream Portal transfer to Ara.',
      dialogue: {
        lines: [
          {
            speakerId: 'remi',
            listenerId: 'ara',
            text: 'Opening Slipstream Portal with Spec Dossier.',
            mood: 'focus',
            channel: 'holo_comms',
            offsetRatio: 0.12,
            durationRatio: 0.66,
          },
        ],
      },
    };
    const portalActs = compileChoreography(evPortal, snapshotBefore);
    const afterPortal = evaluateChoreographyAtProgress(snapshotBefore, portalActs, 1, {
      isReplay: false,
    }).workingStage;

    const evDrone: RuntimeEvent = {
      eventId: 'choreo_transfer_drone',
      ts: '2026-12-05T09:42:06Z',
      lifecycle: 'completed',
      startedAt: '2026-12-05T09:42:03Z',
      endedAt: '2026-12-05T09:42:06Z',
      durationMs: 3000,
      runId: 'choreo-transfer',
      event: 'output.archived',
      from: 'kai',
      to: 'archive',
      agentId: 'kai',
      role: 'builder',
      outputKind: 'code_pr',
      outputNumber: 5,
      outputTitle: 'PR #5 Output Capsule',
      title: 'Quad-Drone Courier Flight',
      summary: 'Kai dispatches verified Code PR via Quad-Drone Courier to Outbox.',
    };
    const droneActs = compileChoreography(evDrone, afterPortal);
    const previewStage = evaluateChoreographyAtProgress(afterPortal, droneActs, 0.68, {
      isReplay: false,
    }).workingStage;

    return {
      runId: 'choreo-transfer',
      title: 'Choreo Portal & Quad-Drone Transfer',
      squadId: 'factory',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries: [
        {
          id: 'choreo_xfer_entry_1',
          threadId: 'choreo-transfer',
          squadId: 'factory',
          ts: evPortal.ts,
          runId: 'choreo-transfer',
          eventId: evPortal.eventId,
          lifecycle: 'completed',
          startedAt: evPortal.startedAt ?? evPortal.ts,
          endedAt: evPortal.endedAt,
          durationMs: 3000,
          ingestSeq: 1,
          eventType: 'dossier.relayed',
          outputKind: 'spec_dossier',
          title: evPortal.title ?? 'Slipstream Portal Dossier',
          summary: evPortal.summary ?? '',
          fromAgentId: 'remi',
          toAgentId: 'ara',
          explicitAgentIds: ['remi', 'ara'],
          role: 'strategist',
          delivered: true,
          snapshotBefore,
          actScript: portalActs,
        },
        {
          id: 'choreo_xfer_entry_2',
          threadId: 'choreo-transfer',
          squadId: 'factory',
          ts: evDrone.ts,
          runId: 'choreo-transfer',
          eventId: evDrone.eventId,
          lifecycle: 'completed',
          startedAt: evDrone.startedAt ?? evDrone.ts,
          endedAt: evDrone.endedAt,
          durationMs: 3000,
          ingestSeq: 2,
          eventType: 'output.archived',
          outputKind: 'code_pr',
          title: evDrone.title ?? 'Quad-Drone Courier Flight',
          summary: evDrone.summary ?? '',
          fromAgentId: 'kai',
          explicitAgentIds: ['kai'],
          role: 'builder',
          delivered: true,
          snapshotBefore: afterPortal,
          actScript: droneActs,
        },
      ],
      previewSnapshot: previewStage,
    };
  }

  if (scenario === 'choreo-celebrate') {
    const rooms = PRESET_LAYOUTS.mega.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'miro', 'remi', 'kai', 'zoe', 'leo'];
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    let curSnapshot = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState,
      archivedOutputCount: 4,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 18, camZoom: 0.88 },
    });

    const kindSpecs: Array<{
      id: string;
      author: AgentId;
      role: 'creator' | 'strategist' | 'builder' | 'auditor';
      kind: 'design_kit' | 'spec_dossier' | 'code_pr' | 'audit_verdict';
      num: number;
      title: string;
    }> = [
      { id: 'design', author: 'zoe', role: 'creator', kind: 'design_kit', num: 5, title: 'Design Kit Sealed' },
      { id: 'spec', author: 'miro', role: 'strategist', kind: 'spec_dossier', num: 6, title: 'Spec Dossier Sealed' },
      { id: 'code', author: 'kai', role: 'builder', kind: 'code_pr', num: 7, title: 'Code PR Sealed' },
      { id: 'audit', author: 'leo', role: 'auditor', kind: 'audit_verdict', num: 8, title: 'Audit Verdict Sealed' },
    ];
    const entries: ThreadEntry[] = [];
    let previewStage = curSnapshot;

    kindSpecs.forEach((spec, idx) => {
      const ev: RuntimeEvent = {
        eventId: `choreo_celeb_${spec.id}`,
        ts: `2026-12-05T09:42:0${idx + 3}Z`,
        lifecycle: 'completed',
        startedAt: `2026-12-05T09:42:0${idx}Z`,
        endedAt: `2026-12-05T09:42:0${idx + 3}Z`,
        durationMs: 3000,
        runId: 'choreo-celebrate',
        event: 'output.archived',
        from: spec.author,
        to: 'archive',
        agentId: spec.author,
        role: spec.role,
        outputKind: spec.kind,
        outputNumber: spec.num,
        outputTitle: spec.title,
        title: spec.title,
        summary: `${AGENT_ROSTER[spec.author].name} celebrates ${spec.title} across the Squad.`,
      };
      const actScript = compileChoreography(ev, curSnapshot);
      if (spec.kind === 'code_pr') {
        previewStage = evaluateChoreographyAtProgress(curSnapshot, actScript, 0.9, {
          isReplay: true,
        }).workingStage;
      }
      entries.push({
        id: `choreo_celeb_entry_${idx + 1}`,
        threadId: 'choreo-celebrate',
        squadId: 'factory',
        ts: ev.ts,
        runId: 'choreo-celebrate',
        eventId: ev.eventId,
        lifecycle: 'completed',
        startedAt: ev.startedAt ?? ev.ts,
        endedAt: ev.endedAt,
        durationMs: 3000,
        ingestSeq: idx + 1,
        eventType: 'output.archived',
        outputKind: spec.kind,
        title: spec.title,
        summary: ev.summary ?? '',
        fromAgentId: spec.author,
        explicitAgentIds: [spec.author],
        role: spec.role,
        delivered: true,
        snapshotBefore: curSnapshot,
        actScript,
      });
      curSnapshot = evaluateChoreographyAtProgress(curSnapshot, actScript, 1, {
        isReplay: false,
      }).workingStage;
    });

    return {
      runId: 'choreo-celebrate',
      title: 'Choreo Squad Celebrations',
      squadId: 'factory',
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents: previewStage.agents,
      propState,
      entries,
      previewSnapshot: previewStage,
    };
  }

  // choreo-outbox: real maker Outbox across connected rooms with mid-walk code_pr carrier
  const rooms: RoomModuleInstance[] = [
    { ru: 0, rv: 0, kind: 'cmd' },
    { ru: 0, rv: 1, kind: 'lounge' },
    { ru: 1, rv: 0, kind: 'maker' },
  ];
  const activeAgentIds: AgentId[] = ['ara', 'kai'];
  const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
  pinAgentToSlotMut(
    agents,
    'ara',
    findSlotInGroups(rooms, (s) => s.key.endsWith('_cmd_desk')),
  );
  pinAgentToSlotMut(
    agents,
    'kai',
    findSlotInGroups(rooms, (s) => s.key.endsWith('_sofa1')),
  );

  const snapshotBefore = buildStageWorldSnapshot({
    rooms,
    activeAgentIds,
    agentLoadouts: loadouts,
    agents,
    propState,
    archivedOutputCount: 0,
    activeDossierRelay: null,
    camera: { camX: 0, camY: 18, camZoom: 0.92 },
  });

  const ev: RuntimeEvent = {
    eventId: 'choreo_outbox_ev1',
    ts: '2026-12-05T09:42:03Z',
    lifecycle: 'completed',
    startedAt: '2026-12-05T09:42:00Z',
    endedAt: '2026-12-05T09:42:03Z',
    durationMs: 3000,
    runId: 'choreo-outbox',
    event: 'output.archived',
    from: 'kai',
    to: 'archive',
    agentId: 'kai',
    role: 'builder',
    outputKind: 'code_pr',
    outputNumber: 9,
    outputTitle: 'Code PR Output Delivery',
    title: 'Carrying Code PR Cartridge to Outbox',
    summary: 'Walking across connected rooms to seal Code PR at Production Outbox.',
  };
  const actScript = compileChoreography(ev, snapshotBefore);
  const entry: ThreadEntry = {
    id: 'choreo_outbox_entry_1',
    threadId: 'choreo-outbox',
    squadId: 'dev',
    ts: ev.ts,
    runId: 'choreo-outbox',
    eventId: ev.eventId,
    lifecycle: 'completed',
    startedAt: '2026-12-05T09:42:00Z',
    endedAt: ev.ts,
    durationMs: 3000,
    ingestSeq: 1,
    eventType: 'output.archived',
    outputKind: 'code_pr',
    title: ev.title ?? 'Carrying Code PR Cartridge to Outbox',
    summary: ev.summary ?? '',
    fromAgentId: 'kai',
    explicitAgentIds: ['kai'],
    role: 'builder',
    delivered: true,
    snapshotBefore,
    actScript,
  };
  const previewStage = evaluateChoreographyAtProgress(
    snapshotBefore,
    actScript,
    HARNESS_FROZEN_REPLAY_PROGRESS,
    { isReplay: false },
  ).workingStage;

  return {
    runId: 'choreo-outbox',
    title: 'Choreo Outbox Delivery',
    squadId: 'dev',
    rooms,
    activeAgentIds,
    agentLoadouts: loadouts,
    agents: previewStage.agents,
    propState,
    entries: [entry],
    previewSnapshot: previewStage,
  };
}
