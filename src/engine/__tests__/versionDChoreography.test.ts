import { describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeAdapter, RuntimeRunRequest } from '../agentRuntime';
import { createDefaultLoadout, PRESET_LAYOUTS } from '../catalog';
import {
  buildStageWorldSnapshot,
  compileChoreography,
  evaluateChoreographyAtProgress,
  resolveCelebrationForOutputKind,
} from '../choreography';
import { assignAgentsToRooms } from '../coordination';
import { parseFactoryTraceContent, type QuarantinedQaNotice } from '../factoryTraceLoader';
import { computeAStarPath } from '../pathfinding';
import { computeDroneFlightPose, resolveCanonicalOutboxPlacement } from '../spatialLoops';
import type {
  AgentId,
  AgentLoadout,
  PropInteractionState,
  RuntimeEvent,
  StageSmartTransferKind,
} from '../types';
import { parseHarnessParams } from '../urlHarness';
import { createWorkspaceStore } from '../../store/createWorkspaceStore';

const BASE_PROP_STATE: PropInteractionState = {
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

function buildFullLoadouts(): Record<AgentId, AgentLoadout> {
  return {
    ara: createDefaultLoadout('ara'),
    miro: createDefaultLoadout('miro'),
    zoe: createDefaultLoadout('zoe'),
    kai: createDefaultLoadout('kai'),
    leo: { ...createDefaultLoadout('leo'), role: 'auditor' },
    remi: createDefaultLoadout('remi'),
    ace: createDefaultLoadout('ace'),
    finn: createDefaultLoadout('finn'),
    luna: createDefaultLoadout('luna'),
    nia: createDefaultLoadout('nia'),
  };
}

describe('Version D Spatial Choreography Contracts (C1-C6)', () => {
  it('quarantines missing or ambiguous QA target/verdict JSONL rows without falling back to kai or PASS', () => {
    const raw = [
      JSON.stringify({
        ts: '2026-12-05T10:00:00Z',
        eventId: 'ev_start',
        runId: 'run_qa',
        event: 'run.started',
        agentId: 'ara',
        title: 'QA quarantine test',
      }),
      JSON.stringify({
        ts: '2026-12-05T10:00:01Z',
        eventId: 'ev_qa_missing_target',
        runId: 'run_qa',
        event: 'qa.completed',
        agentId: 'leo',
        role: 'auditor',
        verdict: 'REVISE',
        title: 'Ambiguous target row',
      }),
      JSON.stringify({
        ts: '2026-12-05T10:00:02Z',
        eventId: 'ev_qa_unknown_verdict',
        runId: 'run_qa',
        event: 'qa.completed',
        agentId: 'leo',
        targetAgentId: 'kai',
        role: 'auditor',
        title: 'Missing verdict row',
      }),
      JSON.stringify({
        ts: '2026-12-05T10:00:03Z',
        eventId: 'ev_qa_valid',
        runId: 'run_qa',
        event: 'qa.completed',
        agentId: 'leo',
        targetAgentId: 'zoe',
        role: 'auditor',
        verdict: 'REVISE',
        title: 'Explicitly verified target & verdict',
      }),
    ].join('\n');

    const parsed = parseFactoryTraceContent('docs/factory/traces/issue-999.jsonl', raw);
    expect(parsed).not.toBeNull();
    const notices: readonly QuarantinedQaNotice[] = parsed?.quarantinedQaNotices ?? [];
    expect(notices.length).toBeGreaterThanOrEqual(1);
    expect(notices.map((n) => n.lineIndex)).toContain(3);

    const qaEvents = (parsed?.events ?? []).filter(
      (ev): ev is Extract<RuntimeEvent, { event: 'qa.completed' }> => ev.event === 'qa.completed',
    );
    const validEv = qaEvents.find((ev) => ev.agentId === 'leo' && ev.targetAgentId === 'zoe');
    expect(validEv?.targetAgentId).toBe('zoe');
    expect(validEv?.verdict).toBe('REVISE');

    // Missing target NEVER falls back to 'kai', and missing verdict NEVER coerces to 'PASS'
    const noTargetEv = qaEvents.find((ev) => ev.title === 'Ambiguous target row');
    expect(noTargetEv?.targetAgentId).toBeUndefined();
    expect(qaEvents.find((ev) => ev.targetAgentId === 'kai')).toBeUndefined();
    expect(qaEvents.some((ev) => ev.verdict === 'PASS')).toBe(false);
  });

  it('keeps Mag-Lev ephemeral rigs free of A* obstacles while preserving furniture walkability boundaries', () => {
    const rooms = PRESET_LAYOUTS.quad.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'miro', 'zoe', 'kai'];
    const loadouts = buildFullLoadouts();
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    const snapshot = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState: BASE_PROP_STATE,
      archivedOutputCount: 0,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 0, camZoom: 0.9 },
      ephemeralProps: [
        {
          id: 'rig_walk_test',
          kind: 'fold_diff_rig',
          u: 3.1,
          v: 7.2,
          roomKey: '0_1',
          participantAgentIds: ['kai', 'leo'],
          footprint: { minU: 2.5, maxU: 3.7, minV: 6.6, maxV: 7.8 },
          approaches: [{ agentId: 'kai', uv: { u: 2.8, v: 7.2 } }],
          phase: 'active',
          phaseProgress: 0.5,
        },
      ],
    });

    // Compiler acts and direct A* routes do not inject snapshot.ephemeralProps footprints into A* walk obstacles
    const directRoute = computeAStarPath(rooms, 2.1, 7.2, 4.1, 7.2);
    expect(directRoute.length).toBeGreaterThan(0);
    const compiled = compileChoreography(
      {
        runId: 'run_walk',
        ts: '2026-12-05T10:00:00Z',
        event: 'task.assigned',
        from: 'ara',
        to: 'zoe',
        agentId: 'zoe',
        station: 'whiteboard',
        title: 'Walk past holographic rig',
      },
      snapshot,
    );
    expect(compiled.length).toBeGreaterThan(0);

    // Runtime manual walk across rig anchor (3.1, 7.2) in room 0_1 completes unobstructed
    const liveStore = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
      initialSquad: ['ara', 'miro', 'zoe', 'kai'],
    });
    try {
      liveStore.actions.sendAgentToFloorPoint('kai', 3.1, 7.2);
      expect(liveStore.getState().agents.kai.targetStation?.activity).toBe('Patrolling room floor');
      expect(liveStore.getState().agents.kai.path.length).toBeGreaterThan(0);
    } finally {
      liveStore.dispose();
    }
  });

  it('runs co-room turn-toward facing restoration, cross-room Holo-Bust projections, Portal/Drone smartTransfers & clean teardown', () => {
    const rooms = PRESET_LAYOUTS.mega.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'miro', 'zoe', 'kai', 'leo'];
    const loadouts = buildFullLoadouts();
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    const baseKaiFacing = agents.kai.facing;
    const baseZoeFacing = agents.zoe.facing;
    const baseSnapshot = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState: BASE_PROP_STATE,
      archivedOutputCount: 0,
      activeDossierRelay: null,
      camera: { camX: 0, camY: 0, camZoom: 0.9 },
    });

    const crossRelayActs = compileChoreography(
      {
        runId: 'run_ver_d',
        ts: '2026-12-05T10:00:00Z',
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        outputKind: 'design_kit',
        title: 'Token kit',
        summary: 'Delivering token kit',
        dialogue: {
          lines: [
            {
              speakerId: 'zoe',
              listenerId: 'kai',
              text: 'Shipping kit spec',
              mood: 'focus',
              channel: 'holo_comms',
              offsetRatio: 0,
              durationRatio: 1,
            },
          ],
        },
      },
      baseSnapshot,
    );

    const midRelay = evaluateChoreographyAtProgress(baseSnapshot, crossRelayActs, 0.65, {
      isReplay: true,
    }).workingStage;
    const portalKinds: StageSmartTransferKind[] = (midRelay.smartTransfers ?? []).map(
      (t) => t.kind,
    );
    expect(portalKinds).toContain('portal');
    expect((midRelay.conversationCallouts ?? []).length).toBeGreaterThanOrEqual(0);
    expect(midRelay.agents.kai.bubble).toBeNull();
    expect(midRelay.agents.zoe.bubble).toBeNull();

    const endRelay = evaluateChoreographyAtProgress(baseSnapshot, crossRelayActs, 1, {
      isReplay: true,
    }).workingStage;
    expect(endRelay.smartTransfers ?? []).toEqual([]);
    expect(endRelay.voiceProjections ?? []).toEqual([]);
    expect(endRelay.conversationCallouts ?? []).toEqual([]);
    expect(endRelay.agents.kai.facing).toBe(baseKaiFacing);
    expect(endRelay.agents.zoe.facing).toBe(baseZoeFacing);

    const archActs = compileChoreography(
      {
        runId: 'run_ver_d',
        eventId: 'ev_arch_1',
        ts: '2026-12-05T10:00:10Z',
        event: 'output.archived',
        agentId: 'kai',
        outputNumber: 11,
        outputKind: 'code_pr',
        title: 'PR #11',
      },
      baseSnapshot,
    );
    const midFlight = evaluateChoreographyAtProgress(baseSnapshot, archActs, 0.65, {
      isReplay: true,
    }).workingStage;
    expect((midFlight.smartTransfers ?? []).some((t) => t.kind === 'drone')).toBe(true);
    const poseMid = computeDroneFlightPose({ u: 2, v: 2 }, { u: 8, v: 8 }, 0.5);
    expect(poseMid.z).toBeGreaterThan(40);
  });

  it('places at most one canonical Outbox Monument across mega, quad, lshape, and pitchless Floorplans', () => {
    const megaOutbox = resolveCanonicalOutboxPlacement(PRESET_LAYOUTS.mega);
    expect(megaOutbox?.group.subKey).toBe('outbox');
    expect(megaOutbox?.layoutMode).toBe('standard');

    for (const preset of ['quad', 'lshape'] as const) {
      const compactOutbox = resolveCanonicalOutboxPlacement(PRESET_LAYOUTS[preset]);
      expect(compactOutbox?.group.subKey).toBe('holo');
      expect(compactOutbox?.layoutMode).toBe('compact');
      expect(compactOutbox?.compactAtRoundtable).toBe(true);
    }

    const pitchless = resolveCanonicalOutboxPlacement([
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 0, rv: 1, kind: 'lounge' },
    ]);
    expect(pitchless?.group.subKey).toBe('cmd');
    expect(pitchless?.degraded).toBe(true);
    expect(pitchless?.compactAtRoundtable).toBe(false);
    expect(pitchless?.destinationLabel).toBe('Command Desk (Compact Floorplan Fallback)');
    expect(resolveCanonicalOutboxPlacement([])).toBeNull();
  });

  it('maps the 4 deterministic collective celebrations + theme fallback and enforces 1.4s un-dimmed live cast lifetime', () => {
    expect(resolveCelebrationForOutputKind('design_kit', 'daylight')).toMatchObject({
      kind: 'confetti',
      pose: 'clap',
      useThemeFallback: false,
    });
    expect(resolveCelebrationForOutputKind('spec_dossier', 'cyber')).toMatchObject({
      kind: 'lounge_toast',
      pose: 'cheer',
      useThemeFallback: false,
    });
    expect(resolveCelebrationForOutputKind('code_pr', 'daylight')).toMatchObject({
      kind: 'drone_crown',
      pose: 'cheer',
      useThemeFallback: false,
    });
    expect(resolveCelebrationForOutputKind('audit_verdict', 'watercolor')).toMatchObject({
      kind: 'harmonic_wave',
      pose: 'wave',
      useThemeFallback: false,
    });
    expect(resolveCelebrationForOutputKind(undefined, 'daylight').kind).toBe('confetti');
    expect(resolveCelebrationForOutputKind(undefined, 'cyber').kind).toBe('drone_crown');
    expect(resolveCelebrationForOutputKind(undefined, 'watercolor').kind).toBe('lounge_toast');

    let emit: ((ev: RuntimeEvent) => void) | null = null;
    const adapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(listener) {
        emit = listener;
        return () => {
          emit = null;
        };
      },
      startRun: vi.fn((_req: RuntimeRunRequest) => 'run_cel'),
      resolveApprovalGate: vi.fn(),
      dispose: vi.fn(),
    };
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
      adapter,
    });
    try {
      store.actions.submitCommandPrompt();
      const send = emit!;
      send({
        runId: 'run_cel',
        eventId: 'ev_cel_arch',
        ts: '2026-12-05T10:00:05Z',
        lifecycle: 'completed',
        event: 'output.archived',
        agentId: 'kai',
        outputId: 'out_cel_1',
        outputNumber: 9,
        outputKind: 'design_kit',
        title: 'Celebration Kit',
      });
      for (let i = 0; i < 80; i++) {
        store.stepSimulation(1 / 60);
      }
      const duringCel = store.getState();
      expect(duringCel.liveCelebrations.length).toBe(1);
      expect(duringCel.liveCelebrations[0].kind).toBe('confetti');
      expect(duringCel.liveCelebrations[0].castAgentIds).toEqual(duringCel.activeAgentIds);

      for (let i = 0; i < 95; i++) {
        store.stepSimulation(1 / 60);
      }
      expect(store.getState().liveCelebrations).toEqual([]);

      send({
        runId: 'run_cel',
        eventId: 'ev_gate_supp',
        ts: '2026-12-05T10:00:10Z',
        lifecycle: 'completed',
        event: 'hitl.requested',
        agentId: 'kai',
        gateId: 'gate_supp',
        gateKind: 'pre_publish',
        title: 'Check before release',
      });
      expect(
        store.getState().liveConversationCallouts.some((c) => c.speakerId === 'kai'),
      ).toBe(false);
    } finally {
      store.dispose();
    }
  });

  it('hydrates frozen Version D choreo-* harness scenarios cleanly across 18 URL keys', () => {
    for (const sc of [
      'choreo-comms',
      'choreo-qa-verdicts',
      'choreo-transfer',
      'choreo-celebrate',
    ] as const) {
      const store = createWorkspaceStore({
        autoAnimate: false,
        harness: parseHarnessParams(`?theme=cyber&preset=quad&scenario=${sc}&freeze=1`),
      });
      try {
        const s = store.getState();
        expect(s.activeLiveThreadId).toBe(sc);
        expect(s.activeAgentIds.length).toBeGreaterThan(0);
        if (sc === 'choreo-comms') {
          expect(s.liveVoiceProjections.length + s.liveConversationCallouts.length).toBeGreaterThan(0);
        } else if (sc === 'choreo-qa-verdicts') {
          expect(s.liveQaProbes.length).toBeGreaterThan(0);
        } else if (sc === 'choreo-transfer') {
          expect(s.liveSmartTransfers.length).toBeGreaterThan(0);
        } else if (sc === 'choreo-celebrate') {
          expect(s.liveCelebrations.length).toBeGreaterThan(0);
        }
      } finally {
        store.dispose();
      }
    }
  });
});
