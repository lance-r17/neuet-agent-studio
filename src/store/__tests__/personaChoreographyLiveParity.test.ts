import { describe, expect, it } from 'vitest';
import type { AgentRuntimeAdapter, RuntimeRunRequest } from '../../engine/agentRuntime';
import { HARNESS_FROZEN_REPLAY_PROGRESS } from '../../engine/choreography';
import { MockScenarioAdapter } from '../../engine/mockScenarioAdapter';
import { doesRectsOverlap } from '../../engine/pathfinding';
import type { AuditVerdict, RuntimeEvent } from '../../engine/types';
import { createWorkspaceStore } from '../createWorkspaceStore';

function createControlledAdapter() {
  let listener: ((ev: RuntimeEvent) => void) | null = null;
  let runSeq = 0;

  const adapter: AgentRuntimeAdapter = {
    mode: 'mock',
    subscribe(fn) {
      listener = fn;
      return () => {
        listener = null;
      };
    },
    startRun(req: RuntimeRunRequest) {
      const runId = `parity_run_${++runSeq}`;
      listener?.({
        ts: '2026-12-05T09:42:00Z',
        eventId: `${runId}_start`,
        lifecycle: 'completed',
        runId,
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        title: req.prompt || 'Live Parity Run',
      });
      return runId;
    },
    resolveApprovalGate() {},
    dispose() {},
  };

  return {
    adapter,
    emit(ev: RuntimeEvent) {
      listener?.(ev);
    },
  };
}

function stepFrames(
  store: ReturnType<typeof createWorkspaceStore>,
  frames: number,
  dtSec = 1 / 60,
): void {
  for (let i = 0; i < frames; i++) {
    store.stepSimulation(dtSec);
  }
}

describe('Audit Round 1 Revisions: Live 60fps vs Replay QA & Paired Dossier Parity', () => {
  it.each<AuditVerdict>(['REVISE', 'PASS'])(
    'executes live 60fps audit_spec_grid, paired partner walk, obstacle deflection & suppresses duplicate foreground probe for %s QA',
    (verdict) => {
      const { adapter, emit } = createControlledAdapter();
      // Start on lshape and replace cmd with lounge so no free physical audit desk partner slots exist
      const store = createWorkspaceStore({
        autoAnimate: false,
        initialPreset: 'lshape',
        initialSquad: ['ara', 'zoe', 'kai', 'leo'],
        adapter,
      });

      try {
        store.actions.openRoomPicker(0, 0, 'replace', 400, 300);
        store.actions.confirmRoomSelection('lounge');
        store.actions.submitCommandPrompt();

        const runId = store.getState().activeLiveThreadId!;
        expect(store.getState().rooms.every((r) => r.kind !== 'cmd' && r.kind !== 'collab')).toBe(
          true,
        );

        // Start a nonparticipant walker (zoe) moving across room 0_1 -> 0_0 so live rig obstacles apply
        store.actions.sendAgentToFloorPoint('zoe', 2.75, 2.75);

        emit({
          ts: '2026-12-05T09:42:04Z',
          eventId: `qa_${verdict}`,
          lifecycle: 'completed',
          startedAt: '2026-12-05T09:42:01Z',
          endedAt: '2026-12-05T09:42:04Z',
          durationMs: 3000,
          runId,
          event: 'qa.completed',
          from: 'leo',
          to: 'kai',
          agentId: 'leo',
          targetAgentId: 'kai',
          role: 'auditor',
          station: 'qa_review',
          verdict,
          auditEngine: 'Guardrail Probe',
          title: `Live Audit Spec Grid ${verdict}`,
          summary: `Executing live ${verdict} review on compact layout.`,
        });

        // Step ~45% through the 1400ms live act at 60fps
        stepFrames(store, 38, 1 / 60);
        const midState = store.getState();
        const midRig = midState.liveEphemeralProps.find((p) => p.kind === 'audit_spec_grid');
        expect(midRig).toBeDefined();
        expect(midRig?.verdict).toBe(verdict);
        expect(midRig?.phase).toBe('active');
        expect(midState.liveAuditProbes.filter((p) => p.auditorId === 'leo')).toHaveLength(0);

        const leoApproach = midRig!.approaches.find((a) => a.agentId === 'leo')!.uv;
        const kaiApproach = midRig!.approaches.find((a) => a.agentId === 'kai')!.uv;
        expect(Math.hypot(midState.agents.leo.u - leoApproach.u, midState.agents.leo.v - leoApproach.v)).toBeLessThan(0.15);
        expect(Math.hypot(midState.agents.kai.u - kaiApproach.u, midState.agents.kai.v - kaiApproach.v)).toBeLessThan(0.15);

        // Nonparticipant walker must never step inside active audit_spec_grid footprint
        const zoeMid = midState.agents.zoe;
        const zoeFoot = {
          minU: zoeMid.u - 0.01,
          maxU: zoeMid.u + 0.01,
          minV: zoeMid.v - 0.01,
          maxV: zoeMid.v + 0.01,
        };
        expect(doesRectsOverlap(zoeFoot, midRig!.footprint, 0)).toBe(false);

        // Step to completion (100%): ephemeral rig, overrides and presentation reset cleanly
        stepFrames(store, 60, 1 / 60);
        const endState = store.getState();
        expect(endState.liveEphemeralProps).toEqual([]);
        expect(endState.liveAgentPresentation).toEqual({});
        expect(endState.livePropPresentationOverrides).toEqual([]);
        expect(endState.liveAuditProbes.filter((p) => p.auditorId === 'leo')).toHaveLength(0);
        expect(endState.agents.leo.status).toBe(verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS');
        expect(endState.agents.kai.status).toBe('QA REVIEWED');

        // Replay the same Thread entry and confirm live/replay parity at 0.45
        const qaEntry = endState.threadEntries.find((e) => e.eventType === 'qa.completed')!;
        store.actions.startThreadReplay(qaEntry.id);
        store.actions.seekReplay(HARNESS_FROZEN_REPLAY_PROGRESS);
        const replayStage = store.getState().replaySession!.workingStage;
        const replayRig = replayStage.ephemeralProps.find((p) => p.kind === 'audit_spec_grid');
        expect(replayRig).toBeDefined();
        expect(replayRig?.verdict).toBe(verdict);
        expect(replayRig?.u).toBeCloseTo(midRig!.u, 2);
        expect(replayRig?.v).toBeCloseTo(midRig!.v, 2);
        expect(replayRig?.approaches).toEqual(midRig!.approaches);
        expect(replayStage.auditProbes).toEqual([]);
      } finally {
        store.dispose();
      }
    },
  );

  it('triggers audit_spec_grid on occupied physical Stations and clears both queues cleanly on hitl.requested preemption', () => {
    const { adapter, emit } = createControlledAdapter();
    // On default quad (1 cmd + 1 collab), deploy all 10 agents so partner slots are occupied
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
      adapter,
    });

    try {
      store.actions.deployAllTenAgents();
      store.actions.submitCommandPrompt();
      const runId = store.getState().activeLiveThreadId!;

      emit({
        ts: '2026-12-05T09:42:05Z',
        eventId: 'qa_occupied',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:02Z',
        endedAt: '2026-12-05T09:42:05Z',
        durationMs: 3000,
        runId,
        event: 'qa.completed',
        from: 'leo',
        to: 'kai',
        agentId: 'leo',
        targetAgentId: 'kai',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'REVISE',
        title: 'Occupied Station QA Fallback',
        summary: 'All physical audit partner slots occupied.',
      });

      stepFrames(store, 28, 1 / 60);
      const midState = store.getState();
      expect(midState.liveEphemeralProps.some((p) => p.kind === 'audit_spec_grid')).toBe(true);
      expect(midState.liveAuditProbes.filter((p) => p.auditorId === 'leo')).toHaveLength(0);

      // Interrupt with hitl.requested on kai mid-act -> both queues and live rig clean up immediately
      emit({
        ts: '2026-12-05T09:42:06Z',
        eventId: 'gate_preempt',
        lifecycle: 'completed',
        runId,
        event: 'hitl.requested',
        from: 'kai',
        to: 'owner',
        agentId: 'kai',
        role: 'builder',
        gateKind: 'spec_signoff',
        interactiveGate: true,
        title: 'Mid-Audit Gate Preemption',
      });

      const preempted = store.getState();
      expect(preempted.agents.kai.status).toBe('NEEDS YOU');
      expect(preempted.liveEphemeralProps).toEqual([]);
      expect(preempted.liveAgentPresentation).toEqual({});

      // Advance simulation; preempted partner queue must not overwrite NEEDS YOU or resurrect rig
      stepFrames(store, 80, 1 / 60);
      expect(store.getState().agents.kai.status).toBe('NEEDS YOU');
      expect(store.getState().liveEphemeralProps).toEqual([]);
    } finally {
      store.dispose();
    }
  });

  it('retains physical Station routing and liveAuditProbes when a free collab Desk partner slot exists', () => {
    const mockAdapter = new MockScenarioAdapter();
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
      adapter: mockAdapter,
    });

    try {
      store.actions.runScenarioPreset('parallel');
      // Step to qa.completed inside MockScenarioAdapter parallel run without saturating collab desks
      let sawPhysicalProbe = false;
      for (let i = 0; i < 650; i++) {
        store.stepSimulation(1 / 60);
        const st = store.getState();
        if (st.liveAuditProbes.some((p) => p.auditorId === 'leo')) {
          sawPhysicalProbe = true;
          expect(st.liveEphemeralProps.some((p) => p.kind === 'audit_spec_grid')).toBe(false);
          break;
        }
      }
      expect(sawPhysicalProbe).toBe(true);
    } finally {
      store.dispose();
    }
  });

  it('schedules live 60fps paired recipient approach for dossier.relayed, delivers exactly once, and cleans both queues on preemption', () => {
    // 1. Ephemeral holo_easel handoff (zoe -> kai on cmd + lounge, pitch removed)
    const { adapter, emit } = createControlledAdapter();
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialSquad: ['ara', 'zoe', 'kai', 'leo'],
      adapter,
    });

    try {
      store.actions.removeRoomAt(1, 0);
      store.actions.submitCommandPrompt();
      const runId = store.getState().activeLiveThreadId!;
      const kaiInitial = { u: store.getState().agents.kai.u, v: store.getState().agents.kai.v };

      emit({
        ts: '2026-12-05T09:42:05Z',
        eventId: 'relay_easel_pair',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:02Z',
        endedAt: '2026-12-05T09:42:05Z',
        durationMs: 3000,
        runId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Visual Spec Kit',
        summary: 'Delivering visual kit across ephemeral Holo-Easel.',
      });

      // Early walk tick (~0.30): both sender and recipient have moved toward distinct rig approaches
      stepFrames(store, 26, 1 / 60);
      const earlyState = store.getState();
      const activeRig = earlyState.liveEphemeralProps.find((p) => p.kind === 'holo_easel');
      expect(activeRig).toBeDefined();
      expect(activeRig?.approaches).toHaveLength(2);
      const zoeAp = activeRig!.approaches.find((a) => a.agentId === 'zoe')!.uv;
      const kaiAp = activeRig!.approaches.find((a) => a.agentId === 'kai')!.uv;
      expect(Math.hypot(zoeAp.u - kaiAp.u, zoeAp.v - kaiAp.v)).toBeGreaterThan(0.25);

      expect(earlyState.agents.zoe.pose).toBe('walk');
      expect(earlyState.agents.zoe.status).toBe('RELAYING DOSSIER');
      expect(earlyState.liveCarriedByAgent.zoe?.carrierKind).toBe('design_kit');
      expect(
        Math.hypot(earlyState.agents.kai.u - kaiInitial.u, earlyState.agents.kai.v - kaiInitial.v),
      ).toBeGreaterThan(0.05);
      expect(earlyState.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(0);

      // Post-handoff threshold (t >= 0.58): receipt fires strictly ONCE, never duplicated at settle
      stepFrames(store, 28, 1 / 60);
      const handoffState = store.getState();
      expect(handoffState.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(1);
      expect(handoffState.agents.kai.status).toBe('RECEIVED DOSSIER');
      expect(handoffState.agents.kai.bubble).toBe('bulb');
      expect(handoffState.pendingApprovalGate).toBeNull();

      // Finish beat to t = 1: single receipt preserved, no duplicate FX, rig cleaned up
      stepFrames(store, 45, 1 / 60);
      const settledState = store.getState();
      expect(settledState.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(1);
      expect(settledState.agents.kai.status).toBe('RECEIVED DOSSIER');
      expect(settledState.agents.kai.bubble).toBe('bulb');
      expect(settledState.liveEphemeralProps).toEqual([]);
      expect(settledState.liveCarriedByAgent.zoe).toBeUndefined();

      // Compare live active rig mid-frame with replay of the same dossier.relayed Thread entry
      const relayEntry = settledState.threadEntries.find((e) => e.eventType === 'dossier.relayed')!;
      store.actions.startThreadReplay(relayEntry.id);
      store.actions.seekReplay(HARNESS_FROZEN_REPLAY_PROGRESS);
      const replayStage = store.getState().replaySession!.workingStage;
      const replayEasel = replayStage.ephemeralProps.find((p) => p.kind === 'holo_easel');
      expect(replayEasel).toBeDefined();
      expect(replayEasel?.u).toBeCloseTo(activeRig!.u, 2);
      expect(replayEasel?.v).toBeCloseTo(activeRig!.v, 2);
      expect(replayStage.carriedByAgent.zoe?.carrierKind).toBe('design_kit');
      store.actions.returnToLive();

      // Verify preemption by new run.started clears active paired relay queues and live rigs
      emit({
        ts: '2026-12-05T09:42:09Z',
        eventId: 'relay_preempt_test',
        lifecycle: 'completed',
        runId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Preempted Relay',
      });
      stepFrames(store, 10, 1 / 60);
      expect(store.getState().liveEphemeralProps.length).toBeGreaterThan(0);

      emit({
        ts: '2026-12-05T09:42:10Z',
        eventId: 'new_run_start',
        lifecycle: 'completed',
        runId: 'next_run_clears',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        title: 'Fresh Run Preempt',
      });
      expect(store.getState().liveEphemeralProps).toEqual([]);
      expect(store.getState().liveCarriedByAgent).toEqual({});
    } finally {
      store.dispose();
    }

    // 2. Physical whiteboard partner Slot handoff (lshape has Pitch Whiteboard)
    const { adapter: physAdapter, emit: emitPhys } = createControlledAdapter();
    const physStore = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialSquad: ['ara', 'zoe', 'kai', 'leo'],
      adapter: physAdapter,
    });
    try {
      physStore.actions.submitCommandPrompt();
      const physRunId = physStore.getState().activeLiveThreadId!;
      const kaiStart = {
        u: physStore.getState().agents.kai.u,
        v: physStore.getState().agents.kai.v,
      };

      emitPhys({
        ts: '2026-12-05T09:42:12Z',
        eventId: 'relay_phys_board',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:10Z',
        endedAt: '2026-12-05T09:42:12Z',
        durationMs: 2000,
        runId: physRunId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        requiredProp: 'whiteboard',
        title: 'Physical Board Handoff',
      });

      stepFrames(physStore, 25, 1 / 60);
      const midPhys = physStore.getState();
      expect(midPhys.liveEphemeralProps).toEqual([]);
      expect(
        Math.hypot(midPhys.agents.kai.u - kaiStart.u, midPhys.agents.kai.v - kaiStart.v),
      ).toBeGreaterThan(0.05);

      stepFrames(physStore, 70, 1 / 60);
      const endPhys = physStore.getState();
      expect(endPhys.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(1);
      expect(endPhys.agents.kai.status).toBe('RECEIVED DOSSIER');
    } finally {
      physStore.dispose();
    }
  });
});
