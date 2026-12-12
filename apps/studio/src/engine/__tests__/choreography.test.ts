import { describe, expect, it } from 'vitest';
import { PRESET_LAYOUTS, createDefaultLoadout } from '../catalog';
import {
  buildStageWorldSnapshot,
  compileChoreography,
  composeApprovedSealingScript,
  computeReplayWallDurationMs,
  deriveThreadPresentation,
  evaluateChoreographyAtProgress,
  normalizeReplayDurationAt3x,
  resolveOutputProvenanceFocus,
} from '../choreography';
import { assignAgentsToRooms } from '../coordination';
import { mergeChangedPropStateMut } from '../propStateMerge';
import type { ArchivedOutputEntry, AgentId, AgentLoadout, RuntimeEvent, ThreadEntry } from '../types';

function makeQuadSnapshot(opts?: { singleRoom?: boolean }) {
  const rooms = opts?.singleRoom
    ? [{ ru: 0, rv: 0, kind: 'cmd' as const }]
    : PRESET_LAYOUTS.mega.map((r) => ({ ...r }));
  const squad: AgentId[] = ['ara', 'miro', 'remi', 'kai', 'zoe', 'leo'];
  const loadouts = {} as Record<AgentId, AgentLoadout>;
  for (const id of squad) {
    loadouts[id] = createDefaultLoadout(id);
  }
  const arrivalSeq = { current: 1 };
  const agents = assignAgentsToRooms(rooms, squad, {}, false, arrivalSeq);

  return buildStageWorldSnapshot({
    rooms,
    activeAgentIds: squad,
    agentLoadouts: loadouts,
    agents,
    propState: {
      cmdScreenSlide: 0,
      whiteboardSlide: 0,
      coffeeSteaming: true,
      arcadeScreen: 0,
      lampOn: true,
      boxesUnpacked: true,
      plantBloomed: false,
      sofaPillowAlt: false,
      execApprovedSeal: false,
      holoTableMode: 'pillar',
      holoProjectorMode: 0,
    },
    archivedOutputCount: 8,
    activeDossierRelay: null,
    camera: { camX: 0, camY: 18, camZoom: 0.88 },
  });
}

describe('Pure Choreography Compiler & Evaluator (C2)', () => {
  it('compiles all 8 canonical RuntimeEventTypes into serializable ChoreographyActs with valid phase timing and routes', () => {
    const baseSnapshot = makeQuadSnapshot();
    const snapJsonBefore = JSON.stringify(baseSnapshot);

    const events: RuntimeEvent[] = [
      { ts: '2026-12-02T09:42:00Z', runId: 'r1', event: 'run.started', from: 'ara', target: 'squad', station: 'command', title: 'Start Sprint' },
      { ts: '2026-12-02T09:42:10Z', runId: 'r1', event: 'task.assigned', from: 'ara', to: 'remi', agentId: 'remi', role: 'strategist', mcp: 'mcp_search', station: 'pitch_board', title: 'Research' },
      { ts: '2026-12-02T09:42:20Z', runId: 'r1', event: 'tool.invoked', from: 'remi', agentId: 'remi', role: 'strategist', mcp: 'mcp_search', station: 'pitch_board', title: 'Pitch Board RAG' },
      { ts: '2026-12-02T09:42:30Z', runId: 'r1', event: 'dossier.relayed', from: 'remi', to: 'miro', agentId: 'miro', role: 'strategist', delivered: true, title: 'Metrics Dossier' },
      { ts: '2026-12-02T09:42:40Z', runId: 'r1', event: 'qa.completed', from: 'leo', to: 'miro', agentId: 'leo', targetAgentId: 'miro', role: 'auditor', station: 'qa_review', verdict: 'PASS', auditEngine: 'pi', title: 'QA PASS' },
      { ts: '2026-12-02T09:42:50Z', runId: 'r1', event: 'hitl.requested', from: 'miro', to: 'owner', agentId: 'miro', role: 'creator', station: 'workstation', gateId: 'g1', gateKind: 'pre_publish', interactiveGate: true, title: 'Review Gate' },
      { ts: '2026-12-02T09:43:00Z', runId: 'r1', event: 'hitl.resolved', from: 'owner', to: 'miro', agentId: 'miro', role: 'creator', gateId: 'g1', gateKind: 'pre_publish', decision: 'approved', title: 'Approved' },
      { ts: '2026-12-02T09:43:10Z', runId: 'r1', event: 'output.archived', from: 'miro', to: 'archive', agentId: 'miro', role: 'creator', station: 'outbox', outputNumber: 9, title: 'OUTPUT #9' },
    ];

    for (const ev of events) {
      const acts = compileChoreography(ev, baseSnapshot);
      expect(acts.length).toBeGreaterThan(0);
      expect(JSON.stringify(baseSnapshot)).toBe(snapJsonBefore);

      const mid = evaluateChoreographyAtProgress(baseSnapshot, acts, 0.45, { isReplay: true });
      const end = evaluateChoreographyAtProgress(baseSnapshot, acts, 1, { isReplay: true });
      expect(mid.workingStage.spotlight?.active).toBe(true);
      expect(end.workingStage.spotlight?.participantAgentIds.length).toBeGreaterThan(0);
      expect(JSON.stringify(baseSnapshot)).toBe(snapJsonBefore);
    }

    // Dossier handoff carries folio mid-walk with footstep chevrons, and protects NEEDS YOU status at handoff
    const relayActs = compileChoreography(events[3], baseSnapshot);
    expect(relayActs[0].kind).toBe('dossier_handoff');
    expect(relayActs[0].waypoints.length).toBeGreaterThanOrEqual(2);
    const relayMid = evaluateChoreographyAtProgress(baseSnapshot, relayActs, 0.3, { isReplay: true });
    expect(relayMid.workingStage.carriedByAgent.remi).toMatchObject({
      kind: 'dossier_relay',
      carrierKind: 'spec_dossier',
      carrierPhase: 'carry',
    });
    expect(relayMid.workingStage.footstepTrails.length).toBeGreaterThan(0);

    const pausedSnap = makeQuadSnapshot();
    pausedSnap.agents.miro.status = 'NEEDS YOU';
    pausedSnap.agents.miro.bubble = null;
    const pausedRelayEnd = evaluateChoreographyAtProgress(pausedSnap, relayActs, 0.68, { isReplay: true });
    expect(pausedRelayEnd.workingStage.agents.miro.status).toBe('NEEDS YOU');
    expect(pausedRelayEnd.workingStage.agents.miro.bubble).toBeNull();

    // QA completed renders DiagnosticAuditProbe in target room; Outbox seal carries Output case
    const qaActs = compileChoreography(events[4], baseSnapshot);
    const qaEnd = evaluateChoreographyAtProgress(baseSnapshot, qaActs, 0.9, { isReplay: true });
    expect(qaEnd.workingStage.auditProbes[0]).toMatchObject({ auditorId: 'leo', verdict: 'PASS' });

    const archiveActs = compileChoreography(events[7], baseSnapshot);
    const archiveMid = evaluateChoreographyAtProgress(baseSnapshot, archiveActs, 0.4, { isReplay: true });
    expect(archiveMid.workingStage.carriedByAgent.miro).toEqual({
      kind: 'output_case',
      outputNumber: 9,
    });
    expect(archiveMid.workingStage.archivedOutputCount).toBe(8);
    const archiveEnd = evaluateChoreographyAtProgress(baseSnapshot, archiveActs, 1, { isReplay: true });
    expect(archiveEnd.workingStage.postureRings.some((r) => r.tone === 'approved_seal')).toBe(true);
  });

  it('normalizes 3x durations along monotone log curve in 2200-5500ms (3000ms default) and scales across 2x/3x/4x', () => {
    expect(normalizeReplayDurationAt3x(undefined)).toBe(3000);
    expect(normalizeReplayDurationAt3x(null)).toBe(3000);
    expect(normalizeReplayDurationAt3x(-10)).toBe(3000);
    expect(normalizeReplayDurationAt3x(0)).toBe(2200);
    expect(normalizeReplayDurationAt3x(3000)).toBe(2200);
    expect(normalizeReplayDurationAt3x(7920000)).toBe(5500);
    expect(normalizeReplayDurationAt3x(20000000)).toBe(5500);

    const samples = [3000, 30000, 300000, 1800000, 7920000].map((ms) =>
      normalizeReplayDurationAt3x(ms),
    );
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1]);
    }
    expect(samples[samples.length - 1]).toBeGreaterThan(samples[0]);

    expect(computeReplayWallDurationMs(3000, 0.5)).toBe(18000);
    expect(computeReplayWallDurationMs(3000, 1)).toBe(9000);
    expect(computeReplayWallDurationMs(3000, 2)).toBe(4500);
    expect(computeReplayWallDurationMs(3000, 3)).toBe(3000);
    expect(computeReplayWallDurationMs(3000, 4)).toBe(2250);
  });

  it('evaluates exact deterministic forward and backward seeks from immutable snapshotBefore', () => {
    const snap = makeQuadSnapshot();
    const ev: RuntimeEvent = {
      ts: '2026-12-02T09:42:30Z',
      runId: 'r_seek',
      event: 'dossier.relayed',
      from: 'remi',
      to: 'miro',
      delivered: true,
    };
    const acts = compileChoreography(ev, snap);
    const passForwardHalf = evaluateChoreographyAtProgress(snap, acts, 0.45, { isReplay: true });
    const passEnd = evaluateChoreographyAtProgress(snap, acts, 1, { isReplay: true });
    const passRewindHalf = evaluateChoreographyAtProgress(snap, acts, 0.45, { isReplay: true });

    expect(passEnd.workingStage.agents.remi.u).not.toBeCloseTo(passForwardHalf.workingStage.agents.remi.u, 2);
    expect(passRewindHalf.workingStage.agents.remi).toEqual(passForwardHalf.workingStage.agents.remi);
    expect(passRewindHalf.workingStage.footstepTrails).toEqual(passForwardHalf.workingStage.footstepTrails);
    expect(passRewindHalf.workingStage.carriedByAgent).toEqual(passForwardHalf.workingStage.carriedByAgent);
  });

  it('degrades gracefully in place without path invention when rooms or Stations are missing, and avoids Seed #8 provenance fabrication', () => {
    const singleRoomSnap = makeQuadSnapshot({ singleRoom: true });
    const evSameRoomMissingTarget: RuntimeEvent = {
      ts: '2026-12-02T09:43:00Z',
      runId: 'r_deg',
      event: 'dossier.relayed',
      from: 'ara',
      to: 'ara',
      delivered: true,
    };
    const acts = compileChoreography(evSameRoomMissingTarget, singleRoomSnap);
    expect(acts[0].degradedInPlace).toBe(true);
    expect(acts[0].waypoints).toEqual([]);

    const seedOutput8: ArchivedOutputEntry = {
      id: 'output_8',
      number: 8,
      title: 'August Product Teaser Campaign',
      summary: 'Teaser summary',
      markdownBody: '### Teaser',
      authorId: 'miro',
      role: 'creator',
      qaVerified: true,
      archivedAt: '2026-12-02T09:30:00Z',
      destinationLabel: 'Output Outbox',
    };
    const seedFocus = resolveOutputProvenanceFocus(seedOutput8, PRESET_LAYOUTS.mega);
    expect(seedFocus.targetPoints).toEqual([]);
    expect(seedFocus.provenanceStationLabel).toBeNull();
  });

  it('composes combined approved -> seal choreography when actor and rooms match, and derives reverse-chronological Thread + distinct active Agents', () => {
    const snapA = makeQuadSnapshot();
    const approveEv: RuntimeEvent = {
      ts: '2026-12-02T09:43:00Z',
      runId: 'r_c',
      event: 'hitl.resolved',
      from: 'owner',
      to: 'miro',
      agentId: 'miro',
      decision: 'approved',
    };
    const sealEv: RuntimeEvent = {
      ts: '2026-12-02T09:43:10Z',
      runId: 'r_c',
      event: 'output.archived',
      from: 'miro',
      to: 'archive',
      agentId: 'miro',
      outputNumber: 9,
    };
    const combined = composeApprovedSealingScript(
      snapA,
      compileChoreography(approveEv, snapA),
      snapA,
      compileChoreography(sealEv, snapA),
    );
    expect(combined.sealingActScript).toHaveLength(2);
    expect(combined.sealingActScript[0].kind).toBe('gate_resolution');
    expect(combined.sealingActScript[1].kind).toBe('outbox_seal');

    const entries: ThreadEntry[] = [
      { id: 't1', ts: '2026-12-02T09:42:00Z', lifecycle: 'completed', startedAt: '2026-12-02T09:42:00Z', endedAt: '2026-12-02T09:42:02Z', ingestSeq: 1, runId: 'r', eventType: 'run.started', title: 'Older', summary: 'Older' },
      { id: 't2', ts: '2026-12-02T09:42:10Z', lifecycle: 'started', startedAt: '2026-12-02T09:42:10Z', ingestSeq: 2, runId: 'r', eventType: 'task.assigned', toAgentId: 'kai', title: 'Kai P1', summary: 'P1' },
      { id: 't3', ts: '2026-12-02T09:42:12Z', lifecycle: 'started', startedAt: '2026-12-02T09:42:12Z', ingestSeq: 3, runId: 'r', eventType: 'tool.invoked', fromAgentId: 'kai', title: 'Kai P2', summary: 'P2' },
      { id: 't4', ts: '2026-12-02T09:42:12Z', lifecycle: 'started', startedAt: '2026-12-02T09:42:12Z', ingestSeq: 4, runId: 'r', eventType: 'task.assigned', toAgentId: 'zoe', title: 'Zoe Task', summary: 'Zoe' },
      { id: 't5', ts: '2026-12-02T09:42:20Z', lifecycle: 'completed', startedAt: '2026-12-02T09:42:15Z', endedAt: '2026-12-02T09:42:20Z', ingestSeq: 5, runId: 'r', eventType: 'qa.completed', title: 'Tie First', summary: 'A' },
      { id: 't6', ts: '2026-12-02T09:42:20Z', lifecycle: 'completed', startedAt: '2026-12-02T09:42:16Z', endedAt: '2026-12-02T09:42:20Z', ingestSeq: 6, runId: 'r', eventType: 'hitl.resolved', title: 'Tie Newer Seq', summary: 'B' },
    ];
    const pres = deriveThreadPresentation(entries);
    // Distinct Agents in Active Now (Kai deduplicated + Zoe -> 2, not 3 packets)
    expect(pres.activeByAgent.map((a) => a.agentId)).toEqual(['kai', 'zoe']);
    // Reverse chronological with newest ingestSeq breaking exact timestamp ties
    expect(pres.historyEntries.map((h) => h.id)).toEqual(['t6', 't5', 't1']);
  });

  it('merges changed PropInteractionState fields without mutating baseline values (mergeChangedPropStateMut)', () => {
    const baseline = makeQuadSnapshot().propState;
    const target = { ...baseline, cmdScreenSlide: 4 };
    const source = { ...baseline, plantBloomed: true, holoTableMode: 'floating' as const };
    mergeChangedPropStateMut(target, source, baseline);
    expect(target.cmdScreenSlide).toBe(4);
    expect(target.plantBloomed).toBe(true);
    expect(target.holoTableMode).toBe('floating');
    expect(baseline.plantBloomed).toBe(false);
  });
});
