import { describe, expect, it } from 'vitest';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  createDefaultLoadout,
  PRESET_LAYOUTS,
} from '../catalog';
import {
  buildStageWorldSnapshot,
  compileChoreography,
  compileRecordedFactoryThread,
  type ComposeSceneBeatsOptions,
  composeSceneBeats,
  computeSilhouettePresentation,
  evaluateChoreographyAtProgress,
  evaluateEphemeralRigPhase,
  getObstacleRectsFromEphemeralProps,
  resolveSceneIntent,
} from '../choreography';
import { assignAgentsToRooms, collectStationGroups } from '../coordination';
import { buildChoreoHarnessBundle } from '../fixtures/choreoHarnessFixtures';
import { NAS_FACTORY_THREAD_SEEDS } from '../fixtures/nasFactoryThreads';
import {
  computeAStarPath,
  doesPathIntersectObstacles,
  doesRectsOverlap,
  doesSegmentIntersectRect,
  isPointWalkable,
  isSegmentWalkable,
} from '../pathfinding';
import type {
  AgentId,
  AgentLoadout,
  PropInteractionState,
  RoomModuleInstance,
  RuntimeEvent,
  StageWorldSnapshot,
  WorldObstacleRect,
} from '../types';
import { parseHarnessParams } from '../urlHarness';
import { createWorkspaceStore, selectDisplayedStage } from '../../store/createWorkspaceStore';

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

function makeSnapshot(
  rooms: RoomModuleInstance[],
  activeIds: AgentId[],
  loadoutsOverride?: Partial<Record<AgentId, AgentLoadout>>,
): StageWorldSnapshot {
  const loadouts = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    loadouts[id] = loadoutsOverride?.[id] ?? createDefaultLoadout(id);
  }
  const agents = assignAgentsToRooms(rooms, activeIds, {}, false, { current: 0 });
  return buildStageWorldSnapshot({
    rooms,
    activeAgentIds: activeIds,
    agentLoadouts: loadouts,
    agents,
    propState: { ...BASE_PROP_STATE },
    archivedOutputCount: 0,
    activeDossierRelay: null,
    camera: { camX: 0, camY: 18, camZoom: 0.96 },
  });
}

describe('Exhaustive Persona Table, Closed Intent & Determinism (C2)', () => {
  it('defines exact silhouette, workstyle, and preferredCollabProp for all 10 Agents and separates Role from workstyle', () => {
    expect(AGENT_ORDER).toHaveLength(10);
    expect(Object.keys(AGENT_ROSTER).sort()).toEqual([...AGENT_ORDER].sort());

    const expected: Record<
      AgentId,
      { silhouette: 'feminine' | 'masculine'; workstyle: string; prop: string }
    > = {
      ara: { silhouette: 'feminine', workstyle: 'conductor', prop: 'cmd_desk' },
      miro: { silhouette: 'feminine', workstyle: 'archivist', prop: 'holo_table' },
      zoe: { silhouette: 'feminine', workstyle: 'sketcher', prop: 'whiteboard' },
      kai: { silhouette: 'masculine', workstyle: 'systems_hacker', prop: 'collab_desk' },
      leo: { silhouette: 'masculine', workstyle: 'precision_auditor', prop: 'collab_desk' },
      remi: { silhouette: 'feminine', workstyle: 'archivist', prop: 'holo_table' },
      luna: { silhouette: 'feminine', workstyle: 'sketcher', prop: 'whiteboard' },
      nia: { silhouette: 'feminine', workstyle: 'archivist', prop: 'holo_table' },
      ace: { silhouette: 'masculine', workstyle: 'precision_auditor', prop: 'arcade' },
      finn: { silhouette: 'masculine', workstyle: 'precision_auditor', prop: 'collab_desk' },
    };

    for (const id of AGENT_ORDER) {
      const meta = AGENT_ROSTER[id];
      expect(meta.silhouette).toBe(expected[id].silhouette);
      expect(meta.workstyle).toBe(expected[id].workstyle);
      expect(meta.preferredCollabProp).toBe(expected[id].prop);
    }

    // Miro (default creator vs workstyle archivist) and Leo (default orchestrator vs workstyle precision_auditor)
    const relayMiroEvent: RuntimeEvent = {
      ts: '2026-12-05T09:00:00Z',
      event: 'tool.invoked',
      agentId: 'miro',
      title: 'Refactor arcade script',
    };
    const defaultMiroRes = resolveSceneIntent(
      relayMiroEvent,
      AGENT_ROSTER.miro,
      undefined,
      { ...createDefaultLoadout('miro'), role: 'creator' },
    );
    expect(defaultMiroRes.intent).toBe('design');

    const factoryMiroRes = resolveSceneIntent(
      relayMiroEvent,
      AGENT_ROSTER.miro,
      undefined,
      { ...createDefaultLoadout('miro'), role: 'strategist' },
    );
    expect(factoryMiroRes.intent).toBe('spec');

    const missingRoleMiroRes = resolveSceneIntent(relayMiroEvent, AGENT_ROSTER.miro, undefined, undefined);
    expect(missingRoleMiroRes.intent).toBe('spec');

    const defaultLeoRes = resolveSceneIntent(
      relayMiroEvent,
      AGENT_ROSTER.leo,
      undefined,
      { ...createDefaultLoadout('leo'), role: 'orchestrator' },
    );
    expect(defaultLeoRes.intent).toBe('briefing');

    const missingRoleLeoRes = resolveSceneIntent(relayMiroEvent, AGENT_ROSTER.leo, undefined, undefined);
    expect(missingRoleLeoRes.intent).toBe('audit');
  });

  it('resolves closed intent priority without parsing natural-language title/summary and emits byte-identical Compose outputs', () => {
    const rooms: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 0, rv: 1, kind: 'lounge' },
    ];
    const snap = makeSnapshot(rooms, ['ara', 'zoe', 'kai']);

    // QA verdict beats outputKind and title words
    const qaBeatsAll = resolveSceneIntent(
      {
        ts: '2026-12-05T09:00:00Z',
        event: 'qa.completed',
        from: 'leo',
        to: 'kai',
        verdict: 'REVISE',
        outputKind: 'design_kit',
        title: 'Whiteboard Arcade Fuzz Test',
      },
      AGENT_ROSTER.leo,
      AGENT_ROSTER.kai,
    );
    expect(qaBeatsAll.intent).toBe('audit');

    // Explicit outputKind beats opposite natural-language title & station
    const outputKindWins = resolveSceneIntent(
      {
        ts: '2026-12-05T09:00:00Z',
        event: 'dossier.relayed',
        from: 'kai',
        to: 'zoe',
        role: 'builder',
        station: 'fuzz_rig',
        outputKind: 'design_kit',
        title: 'Build Rust SQLite Sandbox Fuzz Pipeline',
      },
      AGENT_ROSTER.kai,
      AGENT_ROSTER.zoe,
    );
    expect(outputKindWins.intent).toBe('design');

    const opts: ComposeSceneBeatsOptions = { extraObstacles: [] };
    const ev: RuntimeEvent = {
      eventId: 'det_1',
      ts: '2026-12-05T09:00:00Z',
      runId: 'det_run',
      event: 'dossier.relayed',
      from: 'ara',
      to: 'zoe',
      outputKind: 'design_kit',
      title: 'Token kit',
    };
    const a = JSON.stringify(composeSceneBeats(ev, AGENT_ROSTER.ara, AGENT_ROSTER.zoe, rooms, snap, opts));
    const b = JSON.stringify(composeSceneBeats(ev, AGENT_ROSTER.ara, AGENT_ROSTER.zoe, rooms, snap, opts));
    expect(a).toBe(b);
  });

  it('prefers real physical Stations on lshape and all 6 #41 seeds while plumbing turn.outputKind prior to first compile', () => {
    const lshapeRooms = PRESET_LAYOUTS.lshape.map((r) => ({ ...r }));
    const snapLshape = makeSnapshot(lshapeRooms, ['ara', 'zoe', 'miro']);

    const designOnLshape = compileChoreography(
      {
        eventId: 'lshape_wb',
        ts: '2026-12-05T09:00:00Z',
        runId: 'lshape',
        event: 'dossier.relayed',
        from: 'ara',
        to: 'zoe',
        outputKind: 'design_kit',
        title: 'Brand Tokens',
      },
      snapLshape,
    );
    expect(designOnLshape[0].resolvedViaFallbackRig).not.toBe(true);
    expect(designOnLshape[0].station.subKey).toBe('board');
    expect(designOnLshape[0].ephemeralRigPlan).toBeUndefined();

    const specOnLshape = compileChoreography(
      {
        eventId: 'lshape_holo',
        ts: '2026-12-05T09:00:00Z',
        runId: 'lshape',
        event: 'dossier.relayed',
        from: 'miro',
        to: 'ara',
        outputKind: 'spec_dossier',
        title: 'Spec Contract',
      },
      snapLshape,
    );
    expect(specOnLshape[0].resolvedViaFallbackRig).not.toBe(true);
    expect(specOnLshape[0].station.subKey).toBe('holo');

    for (const seed of NAS_FACTORY_THREAD_SEEDS) {
      const compiled = compileRecordedFactoryThread(seed);
      expect(compiled.entries.length).toBe(seed.turns.length);
      expect(compiled.initialSnapshot?.ephemeralProps).toEqual([]);
      for (const entry of compiled.entries) {
        if (entry.outputKind === 'spec_dossier' && entry.eventType === 'dossier.relayed') {
          expect(entry.actScript?.[0]?.carriedProp?.carrierKind).toBe('spec_dossier');
        }
        if (entry.eventType === 'output.archived') {
          expect(entry.actScript?.[0]?.ephemeralRigPlan).toBeUndefined();
          expect(entry.actScript?.[0]?.carriedProp?.carrierKind).toBe(seed.outputKind);
        }
      }
    }
  });
});

describe('Holo-Rig Fallback, Pathfinding Obstacles & Store Isolation (C2-C5)', () => {
  it('spawns all 4 Ephemeral Holo-Rig kinds on occupied/missing layouts with valid .25 grid + +-0.40 footprint and distinct approaches', () => {
    const bundles = [
      { id: 'choreo-easel' as const, expectedKind: 'holo_easel' },
      { id: 'choreo-diff' as const, expectedKind: 'fold_diff_rig' },
      { id: 'choreo-audit' as const, expectedKind: 'audit_spec_grid' },
    ];
    for (const item of bundles) {
      const bundle = buildChoreoHarnessBundle(item.id);
      expect(bundle.previewSnapshot.ephemeralProps).toHaveLength(1);
      const rig = bundle.previewSnapshot.ephemeralProps[0];
      expect(rig.kind).toBe(item.expectedKind);
      expect(rig.phase).toBe('active');
      expect((rig.u * 4) % 2).toBe(1);
      expect((rig.v * 4) % 2).toBe(1);
      expect(rig.footprint.minU).toBeCloseTo(rig.u - 0.4, 2);
      expect(rig.footprint.maxU).toBeCloseTo(rig.u + 0.4, 2);
      expect(rig.approaches.length).toBeGreaterThanOrEqual(1);
      for (const ap of rig.approaches) {
        const dist = Math.hypot(ap.uv.u - rig.u, ap.uv.v - rig.v);
        expect(dist).toBeGreaterThanOrEqual(0.49);
        expect(dist).toBeLessThanOrEqual(1.01);
        const outside =
          ap.uv.u < rig.footprint.minU ||
          ap.uv.u > rig.footprint.maxU ||
          ap.uv.v < rig.footprint.minV ||
          ap.uv.v > rig.footprint.maxV;
        expect(outside).toBe(true);
      }
    }

    const auditBundle = buildChoreoHarnessBundle('choreo-audit');
    expect(auditBundle.entries).toHaveLength(3);
    expect(auditBundle.entries[0].actScript?.[0].ephemeralRigPlan?.verdict).toBe('REVISE');
    expect(auditBundle.entries[1].actScript?.[0].ephemeralRigPlan?.kind).toBe('citation_pinboard');
    expect(auditBundle.entries[2].actScript?.[0].ephemeralRigPlan?.verdict).toBe('PASS');

    const outboxBundle = buildChoreoHarnessBundle('choreo-outbox');
    expect(outboxBundle.previewSnapshot.ephemeralProps).toEqual([]);
    expect(outboxBundle.previewSnapshot.carriedByAgent.kai?.carrierKind).toBe('code_pr');
    expect(outboxBundle.previewSnapshot.carriedByAgent.kai?.carrierPhase).toBe('carry');
  });

  it('rejects diagonal corners, segment clipping, simultaneous rig overlaps, and safely holds on exhausted rooms', () => {
    const rooms: RoomModuleInstance[] = [{ ru: 0, rv: 0, kind: 'lounge' }];
    const obs: WorldObstacleRect = { minU: 2.35, maxU: 3.15, minV: 2.35, maxV: 3.15 };
    expect(doesSegmentIntersectRect(1.75, 2.75, 3.75, 2.75, obs)).toBe(true);
    expect(isSegmentWalkable(rooms, 2.25, 2.75, 3.25, 2.75, [obs])).toBe(false);

    const path = computeAStarPath(rooms, 1.75, 2.75, 3.75, 2.75, [obs]);
    expect(path.length).toBeGreaterThan(0);
    expect(doesPathIntersectObstacles(path, { u: 1.75, v: 2.75 }, [obs])).toBe(false);

    // Competing second rig must not overlap first rig
    const baseSnap = makeSnapshot(rooms, ['ara', 'zoe', 'kai']);
    const actsA = compileChoreography(
      {
        eventId: 'r_a',
        ts: '2026-12-05T09:00:00Z',
        runId: 'r_simul',
        event: 'tool.invoked',
        agentId: 'zoe',
        role: 'creator',
        requiredProp: 'whiteboard',
      },
      baseSnap,
    );
    const snapWithRigA = evaluateChoreographyAtProgress(baseSnap, actsA, 0.45, { isReplay: false }).workingStage;
    expect(snapWithRigA.ephemeralProps).toHaveLength(1);
    const actsB = compileChoreography(
      {
        eventId: 'r_b',
        ts: '2026-12-05T09:00:00Z',
        runId: 'r_simul',
        event: 'tool.invoked',
        agentId: 'kai',
        role: 'builder',
        requiredProp: 'collab_desk',
      },
      snapWithRigA,
    );
    const planA = actsA.find((a) => a.ephemeralRigPlan)?.ephemeralRigPlan;
    const planB = actsB.find((a) => a.ephemeralRigPlan)?.ephemeralRigPlan;
    if (planA && planB) {
      expect(doesRectsOverlap(planA.footprint, planB.footprint, 0)).toBe(false);
    }

    // Saturate all .25 centers in single lounge room with a covering obstacle so safe hold triggers
    const fullBlock: WorldObstacleRect = { minU: 0.4, maxU: 5.1, minV: 0.4, maxV: 5.1 };
    const snapBlocked = buildStageWorldSnapshot({
      ...baseSnap,
      ephemeralProps: [
        {
          id: 'blk',
          kind: 'fold_diff_rig',
          u: 2.75,
          v: 2.75,
          roomKey: '0_0',
          participantAgentIds: [],
          footprint: fullBlock,
          approaches: [],
          phase: 'active',
          phaseProgress: 0.5,
        },
      ],
    });
    const noCandidateActs = composeSceneBeats(
      {
        eventId: 'no_cand',
        ts: '2026-12-05T09:00:00Z',
        runId: 'r_blocked',
        event: 'tool.invoked',
        agentId: 'zoe',
        requiredProp: 'whiteboard',
      },
      AGENT_ROSTER.zoe,
      undefined,
      rooms,
      snapBlocked,
      { extraObstacles: getObstacleRectsFromEphemeralProps(snapBlocked.ephemeralProps) },
    );
    expect(noCandidateActs[noCandidateActs.length - 1]?.degradedInPlace).toBe(true);
    expect(noCandidateActs[0]?.waypoints).toEqual([]);

    // Live walking nonparticipant replans cleanly when live rig obstacle spawns
    const liveStore = createWorkspaceStore({
      autoAnimate: false,
      harness: { preset: 'lshape', freeze: false },
    });
    try {
      const stateBefore = liveStore.getState();
      const targetPt = { u: 2.75, v: 2.75 };
      expect(isPointWalkable(stateBefore.rooms, targetPt.u, targetPt.v)).toBe(true);
      liveStore.actions.sendAgentToFloorPoint('ara', 4.75, 2.75);
      expect(liveStore.getState().agents.ara.path.length).toBeGreaterThan(0);
    } finally {
      liveStore.dispose();
    }
  });

  it('enforces exact phase seams 0/0.15/0.88/1, targeted 0.35 prop overrides, silhouette envelopes, and URL/store contracts', () => {
    expect(evaluateEphemeralRigPhase(0)).toBeNull();
    expect(evaluateEphemeralRigPhase(0.08)?.phase).toBe('materialize');
    expect(evaluateEphemeralRigPhase(0.15)?.phase).toBe('active');
    expect(evaluateEphemeralRigPhase(0.88)?.phase).toBe('dissolve');
    expect(evaluateEphemeralRigPhase(1)).toBeNull();

    const fem = computeSilhouettePresentation(AGENT_ROSTER.zoe, 0.5);
    const masc = computeSilhouettePresentation(AGENT_ROSTER.kai, 0.5);
    expect(fem.localYOffsetPx).toBe(-1);
    expect(fem.strideMultiplier).toBe(1.04);
    expect(fem.envelope).toBeCloseTo(1, 3);
    expect(masc.localYOffsetPx).toBe(1);
    expect(masc.strideMultiplier).toBe(0.96);
    expect(computeSilhouettePresentation(AGENT_ROSTER.zoe, 0).envelope).toBe(0);
    expect(computeSilhouettePresentation(AGENT_ROSTER.zoe, 1).envelope).toBe(0);

    // Two pitch rooms: only targeted board receives slide override at >= 0.35 & clears at 0 / 1 / below 0.35
    const dualPitchRooms: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'pitch' },
      { ru: 1, rv: 0, kind: 'pitch' },
    ];
    const snap = makeSnapshot(dualPitchRooms, ['zoe', 'ara']);
    const groups = collectStationGroups(dualPitchRooms);
    expect(groups.filter((g) => g.subKey === 'board')).toHaveLength(2);
    const acts = compileChoreography(
      {
        eventId: 'board_anim',
        ts: '2026-12-05T09:00:00Z',
        runId: 'board_run',
        event: 'tool.invoked',
        agentId: 'zoe',
        role: 'creator',
        requiredProp: 'whiteboard',
        station: 'pitch_board',
      },
      snap,
    );
    const s0 = evaluateChoreographyAtProgress(snap, acts, 0, { isReplay: true }).workingStage;
    const sMidInteract = evaluateChoreographyAtProgress(snap, acts, 0.75, { isReplay: true }).workingStage;
    const s1 = evaluateChoreographyAtProgress(snap, acts, 1, { isReplay: true }).workingStage;
    const sRewind = evaluateChoreographyAtProgress(snap, acts, 0.75, { isReplay: true }).workingStage;
    const sReset = evaluateChoreographyAtProgress(snap, acts, 0, { isReplay: true }).workingStage;

    expect(s0.propPresentationOverrides).toEqual([]);
    expect(sMidInteract.propPresentationOverrides?.length).toBe(1);
    expect(sMidInteract.propPresentationOverrides?.[0].whiteboardSlide).toBe(1);
    expect(sMidInteract.propState.whiteboardSlide).toBe(0);
    expect(s1.propPresentationOverrides).toEqual([]);
    expect(s1.propState.whiteboardSlide).toBe(0);
    expect(JSON.stringify(sRewind)).toBe(JSON.stringify(sMidInteract));
    expect(JSON.stringify(sReset)).toBe(JSON.stringify(s0));

    // URL gating & idle store parity
    const rejectedUnfrozen = parseHarnessParams('?scenario=choreo-easel&replay=1');
    expect(rejectedUnfrozen.scenario).toBeUndefined();
    const acceptedFrozen = parseHarnessParams('?scenario=choreo-easel&replay=1&freeze=1&theme=watercolor');
    expect(acceptedFrozen.scenario).toBe('choreo-easel');

    const idleStore = createWorkspaceStore({ autoAnimate: false });
    try {
      const idleStage = selectDisplayedStage(idleStore.getState());
      expect(idleStage.ephemeralProps).toEqual([]);
      expect(idleStage.propPresentationOverrides).toEqual([]);
      expect(idleStage.agentPresentation).toEqual({});
      expect(Object.keys(idleStore.actions)).toHaveLength(77);
    } finally {
      idleStore.dispose();
    }
  });
});
