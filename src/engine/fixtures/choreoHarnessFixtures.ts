import { createDefaultLoadout } from '../catalog';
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
  | 'choreo-outbox';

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
