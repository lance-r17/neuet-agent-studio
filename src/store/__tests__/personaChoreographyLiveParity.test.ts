import { describe, expect, it, vi } from 'vitest';
import type {
  AgentRuntimeAdapter,
  ApprovalGateResolution,
  RuntimeRunRequest,
} from '../../engine/agentRuntime';
import { HARNESS_FROZEN_REPLAY_PROGRESS } from '../../engine/choreography';
import { MockScenarioAdapter } from '../../engine/mockScenarioAdapter';
import { doesRectsOverlap } from '../../engine/pathfinding';
import { MCP_MODULES } from '../../engine/roles';
import type { AgentId, AuditVerdict, RuntimeEvent } from '../../engine/types';
import { createWorkspaceStore, selectDisplayedStage } from '../createWorkspaceStore';

function createControlledAdapter() {
  let listener: ((ev: RuntimeEvent) => void) | null = null;
  let runSeq = 0;
  let resolveSeq = 0;
  let activeGate: {
    gateId: string;
    runId: string;
    agentId: AgentId;
    gateKind: 'spec_signoff' | 'pre_publish' | 'merge_signoff';
  } | null = null;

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
      activeGate = null;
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
    resolveApprovalGate(resolution: ApprovalGateResolution) {
      const gate = activeGate;
      if (!gate || gate.gateId !== resolution.gateId) return;
      if (resolution.runId && gate.runId !== resolution.runId) return;
      activeGate = null;
      listener?.({
        ts: '2026-12-05T09:42:09Z',
        eventId: `${gate.gateId}_resolved_${++resolveSeq}`,
        lifecycle: 'completed',
        runId: gate.runId,
        event: 'hitl.resolved',
        from: 'owner',
        to: gate.agentId,
        agentId: gate.agentId,
        role: 'builder',
        gateId: gate.gateId,
        gateKind: gate.gateKind,
        decision: resolution.decision,
        title:
          resolution.decision === 'approved'
            ? 'Human Approved Gate'
            : 'Revisions Requested',
      });
    },
    dispose() {
      activeGate = null;
    },
  };

  return {
    adapter,
    emit(ev: RuntimeEvent) {
      if (ev.event === 'run.started') {
        activeGate = null;
      } else if (ev.event === 'hitl.requested' && ev.interactiveGate !== false) {
        const runId = ev.runId ?? 'run_live';
        const fallbackFrom =
          ev.from && ev.from !== 'owner' && ev.from !== 'archive' && ev.from !== 'squad'
            ? ev.from
            : undefined;
        activeGate = {
          gateId: ev.gateId ?? `${runId}_gate`,
          runId,
          agentId: ev.agentId ?? fallbackFrom ?? 'miro',
          gateKind: ev.gateKind ?? 'spec_signoff',
        };
      }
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
        expect(midState.liveQaProbes).toHaveLength(1);
        expect(midState.liveQaProbes[0]).toMatchObject({
          runId,
          eventId: `qa_${verdict}`,
          auditorId: 'leo',
          targetId: 'kai',
          verdict,
        });
        expect(midState.liveQaProbes[0].orbZ).toBeGreaterThanOrEqual(72);
        expect(midState.liveQaProbes[0].targetZ).toBeGreaterThanOrEqual(56);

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
        expect(endState.liveQaProbes).toEqual([]);
        expect(endState.agents.leo.status).toBe(verdict === 'REVISE' ? 'QA REVISE' : 'QA PASS');
        expect(endState.agents.kai.status).toBe('QA REVIEWED');

        // Replay the same Thread entry and confirm live/replay parity at 0.45
        const qaEntry = endState.threadEntries.find((e) => e.eventType === 'qa.completed')!;
        store.actions.startThreadReplay(qaEntry.id);
        store.actions.seekReplay(0);
        expect(store.getState().replaySession!.workingStage.qaProbes ?? []).toEqual([]);
        store.actions.seekReplay(HARNESS_FROZEN_REPLAY_PROGRESS);
        const replayStage = store.getState().replaySession!.workingStage;
        const replayRig = replayStage.ephemeralProps.find((p) => p.kind === 'audit_spec_grid');
        expect(replayRig).toBeDefined();
        expect(replayRig?.verdict).toBe(verdict);
        expect(replayRig?.u).toBeCloseTo(midRig!.u, 2);
        expect(replayRig?.v).toBeCloseTo(midRig!.v, 2);
        expect(replayRig?.approaches).toEqual(midRig!.approaches);
        expect(replayStage.auditProbes).toEqual([]);
        expect(replayStage.qaProbes).toHaveLength(1);
        expect(replayStage.qaProbes![0]).toMatchObject({
          runId,
          eventId: `qa_${verdict}`,
          auditorId: 'leo',
          targetId: 'kai',
          verdict,
        });
        expect(replayStage.qaProbes![0].orbZ).toBeGreaterThanOrEqual(72);
        expect(replayStage.qaProbes![0].targetZ).toBeGreaterThanOrEqual(56);
        store.actions.seekReplay(1);
        expect(store.getState().replaySession!.workingStage.qaProbes ?? []).toEqual([]);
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

      stepFrames(store, 38, 1 / 60);
      const midState = store.getState();
      expect(midState.liveEphemeralProps.some((p) => p.kind === 'audit_spec_grid')).toBe(true);
      expect(midState.liveAuditProbes.filter((p) => p.auditorId === 'leo')).toHaveLength(0);
      expect(midState.liveQaProbes.filter((p) => p.auditorId === 'leo')).toHaveLength(1);

      // Interrupt with hitl.requested on kai mid-act -> both queues, live rig, and QA probe clean up immediately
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
      expect(preempted.liveQaProbes).toEqual([]);
      expect(preempted.liveAgentPresentation).toEqual({});

      // Advance simulation; preempted partner queue must not overwrite NEEDS YOU or resurrect rig
      stepFrames(store, 80, 1 / 60);
      expect(store.getState().agents.kai.status).toBe('NEEDS YOU');
      expect(store.getState().liveEphemeralProps).toEqual([]);
      expect(store.getState().liveQaProbes).toEqual([]);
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

      // Portal transit [0.58..0.78): payload is still inTransit and ownership stays guarded until receipt
      stepFrames(store, 28, 1 / 60);
      const midPortalState = store.getState();
      expect(midPortalState.liveCarriedByAgent.zoe?.inTransit).toBe(true);
      expect(midPortalState.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(0);

      // Post-receipt threshold (t >= 0.78): receipt fires strictly ONCE and retired solo bubbles stay null
      stepFrames(store, 20, 1 / 60);
      const handoffState = store.getState();
      expect(handoffState.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(1);
      expect(handoffState.agents.kai.status).toBe('RECEIVED DOSSIER');
      expect(handoffState.agents.kai.bubble).toBeNull();
      expect(handoffState.pendingApprovalGate).toBeNull();

      // Finish beat to t = 1: single receipt preserved, no duplicate FX, rig cleaned up
      stepFrames(store, 35, 1 / 60);
      const settledState = store.getState();
      expect(settledState.floatingFx.filter((f) => f.text === 'DOSSIER RECEIVED')).toHaveLength(1);
      expect(settledState.agents.kai.status).toBe('RECEIVED DOSSIER');
      expect(settledState.agents.kai.bubble).toBeNull();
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

describe('Audit Round 2 Final Revisions: Recipient Gate Preemption Resumption & Live Physical-First Station Consumption', () => {
  it('suspends pre-receipt dossier delivery on recipient hitl.requested and resumes once via approvePendingGate + single archive', () => {
    const { adapter, emit } = createControlledAdapter();
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialSquad: ['ara', 'zoe', 'kai', 'leo'],
      adapter,
    });

    const receiptFxIds = new Set<number>();
    const unsub = store.subscribe(() => {
      for (const fx of store.getState().floatingFx) {
        if (fx.text === 'DOSSIER RECEIVED' && fx.agentId === 'kai') {
          receiptFxIds.add(fx.id);
        }
      }
    });

    try {
      store.actions.submitCommandPrompt();
      const runId = store.getState().activeLiveThreadId!;
      const startOutputs = store.getState().archivedOutputCount;

      emit({
        ts: '2026-12-05T09:42:02Z',
        eventId: 'r2_relay_approve',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:00Z',
        endedAt: '2026-12-05T09:42:02Z',
        durationMs: 2000,
        runId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Pre-Receipt Visual Kit',
      });

      // Step before t = 0.58 receipt threshold (~20 frames = 0.33s / 1.4s = 0.24)
      stepFrames(store, 20, 1 / 60);
      expect(store.getState().threadEntries.find((e) => e.eventId === 'r2_relay_approve')?.delivered).toBe(false);
      expect(store.getState().agents.zoe.status).toBe('RELAYING DOSSIER');
      expect(receiptFxIds.size).toBe(0);

      // Interrupt recipient Kai with interactive hitl.requested before t = 0.58
      emit({
        ts: '2026-12-05T09:42:04Z',
        eventId: 'r2_gate_kai_approve',
        lifecycle: 'completed',
        runId,
        event: 'hitl.requested',
        from: 'kai',
        to: 'owner',
        agentId: 'kai',
        role: 'builder',
        gateId: 'gate_kai_1',
        gateKind: 'spec_signoff',
        interactiveGate: true,
        title: 'Kai Gate Mid-Relay',
      });

      const pausedState = store.getState();
      expect(pausedState.pendingApprovalGate?.agentId).toBe('kai');
      expect(pausedState.agents.kai.status).toBe('NEEDS YOU');
      expect(pausedState.agents.zoe.status).not.toBe('RELAYING DOSSIER');
      expect(pausedState.agents.zoe.pose).not.toBe('walk');
      expect(pausedState.liveCarriedByAgent.zoe).toBeUndefined();
      expect(pausedState.liveEphemeralProps).toEqual([]);
      expect(pausedState.threadEntries.find((e) => e.eventId === 'r2_relay_approve')?.delivered).toBe(false);

      // Stepping while Gate is open keeps NEEDS YOU and suspended delivery untouched
      stepFrames(store, 40, 1 / 60);
      expect(store.getState().agents.kai.status).toBe('NEEDS YOU');
      expect(store.getState().threadEntries.find((e) => e.eventId === 'r2_relay_approve')?.delivered).toBe(false);
      expect(receiptFxIds.size).toBe(0);

      // Resolve via approvePendingGate -> resumes delivery cleanly
      store.actions.approvePendingGate();
      stepFrames(store, 95, 1 / 60);

      const resumedState = store.getState();
      expect(resumedState.pendingApprovalGate).toBeNull();
      expect(resumedState.threadEntries.find((e) => e.eventId === 'r2_relay_approve')?.delivered).toBe(true);
      expect(receiptFxIds.size).toBe(1);
      expect(resumedState.agents.kai.status).toBe('RECEIVED DOSSIER');
      expect(resumedState.agents.kai.bubble).toBeNull();
      expect(resumedState.agents.zoe.status).not.toBe('RELAYING DOSSIER');
      expect(resumedState.liveEphemeralProps).toEqual([]);

      // Emit single output.archived for Kai -> exactly 1 archive
      emit({
        ts: '2026-12-05T09:42:12Z',
        eventId: 'r2_arch_approve',
        lifecycle: 'completed',
        runId,
        event: 'output.archived',
        from: 'kai',
        agentId: 'kai',
        role: 'builder',
        outputKind: 'code_pr',
        outputTitle: 'Approved Kai Output',
      });
      stepFrames(store, 85, 1 / 60);

      const finalState = store.getState();
      expect(finalState.archivedOutputCount).toBe(startOutputs + 1);
      expect(receiptFxIds.size).toBe(1);
    } finally {
      unsub();
      store.dispose();
    }
  });

  it('resumes suspended pre-receipt delivery cleanly when resolved via requestApprovalRevisions', () => {
    const { adapter, emit } = createControlledAdapter();
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialSquad: ['ara', 'zoe', 'kai', 'leo'],
      adapter,
    });

    const receiptFxIds = new Set<number>();
    const unsub = store.subscribe(() => {
      for (const fx of store.getState().floatingFx) {
        if (fx.text === 'DOSSIER RECEIVED' && fx.agentId === 'kai') {
          receiptFxIds.add(fx.id);
        }
      }
    });

    try {
      store.actions.removeRoomAt(1, 0); // compact cmd+lounge -> ephemeral holo_easel on Zoe->Kai
      store.actions.submitCommandPrompt();
      const runId = store.getState().activeLiveThreadId!;

      emit({
        ts: '2026-12-05T09:42:02Z',
        eventId: 'r2_relay_revisions',
        lifecycle: 'completed',
        runId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Pre-Receipt Compact Kit',
      });

      stepFrames(store, 18, 1 / 60);
      expect(store.getState().liveEphemeralProps.some((p) => p.kind === 'holo_easel')).toBe(true);

      emit({
        ts: '2026-12-05T09:42:03Z',
        eventId: 'r2_gate_kai_rev',
        lifecycle: 'completed',
        runId,
        event: 'hitl.requested',
        from: 'kai',
        to: 'owner',
        agentId: 'kai',
        role: 'builder',
        gateId: 'gate_kai_rev',
        gateKind: 'spec_signoff',
        interactiveGate: true,
        title: 'Kai Gate Revision Interrupt',
      });

      expect(store.getState().liveEphemeralProps).toEqual([]);
      expect(store.getState().agents.zoe.status).not.toBe('RELAYING DOSSIER');
      expect(store.getState().agents.kai.status).toBe('NEEDS YOU');

      store.actions.requestApprovalRevisions('Tighten layout contrast');
      stepFrames(store, 95, 1 / 60);

      const afterRev = store.getState();
      expect(afterRev.threadEntries.find((e) => e.eventId === 'r2_relay_revisions')?.delivered).toBe(true);
      expect(receiptFxIds.size).toBe(1);
      expect(afterRev.agents.kai.status).toBe('RECEIVED DOSSIER');
      expect(afterRev.agents.zoe.status).not.toBe('RELAYING DOSSIER');
      expect(afterRev.liveEphemeralProps).toEqual([]);
    } finally {
      unsub();
      store.dispose();
    }
  });

  it('does NOT duplicate delivery when hitl.requested arrives after t >= 0.58 and purges suspended deliveries on new run / dispose', () => {
    const { adapter, emit } = createControlledAdapter();
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialSquad: ['ara', 'zoe', 'kai', 'leo'],
      adapter,
    });

    const receiptFxIds = new Set<number>();
    const unsub = store.subscribe(() => {
      for (const fx of store.getState().floatingFx) {
        if (fx.text === 'DOSSIER RECEIVED' && fx.agentId === 'kai') {
          receiptFxIds.add(fx.id);
        }
      }
    });

    try {
      store.actions.submitCommandPrompt();
      const run1 = store.getState().activeLiveThreadId!;

      emit({
        ts: '2026-12-05T09:42:02Z',
        eventId: 'r2_relay_post',
        lifecycle: 'completed',
        runId: run1,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Post-Receipt Kit',
      });

      // Step past t >= 0.78 Portal receipt completion before gate arrives (72 / 60 = 1.20s -> t = 0.857)
      stepFrames(store, 72, 1 / 60);
      expect(store.getState().threadEntries.find((e) => e.eventId === 'r2_relay_post')?.delivered).toBe(true);
      expect(receiptFxIds.size).toBe(1);

      emit({
        ts: '2026-12-05T09:42:04Z',
        eventId: 'r2_gate_post',
        lifecycle: 'completed',
        runId: run1,
        event: 'hitl.requested',
        from: 'kai',
        to: 'owner',
        agentId: 'kai',
        role: 'builder',
        gateId: 'gate_post_1',
        gateKind: 'spec_signoff',
        interactiveGate: true,
        title: 'Post-Receipt Gate',
      });

      expect(store.getState().agents.zoe.status).not.toBe('RELAYING DOSSIER');
      expect(store.getState().agents.zoe.status).not.toBe('HANDOFF');
      expect(store.getState().agents.zoe.pose).not.toBe('walk');

      store.actions.approvePendingGate();
      stepFrames(store, 95, 1 / 60);
      expect(receiptFxIds.size).toBe(1);

      // Verify suspended deliveries are purged when a new run starts before Gate resolves
      emit({
        ts: '2026-12-05T09:42:10Z',
        eventId: 'r2_relay_purged',
        lifecycle: 'completed',
        runId: run1,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Superseded Pending Kit',
      });
      stepFrames(store, 15, 1 / 60);
      emit({
        ts: '2026-12-05T09:42:11Z',
        eventId: 'r2_gate_purged',
        lifecycle: 'completed',
        runId: run1,
        event: 'hitl.requested',
        from: 'kai',
        to: 'owner',
        agentId: 'kai',
        role: 'builder',
        gateId: 'gate_purge_1',
        interactiveGate: true,
        title: 'Gate Before Run Switch',
      });

      // Start fresh run before Gate resolves, then check stale resolved gate does not trigger run1 receipt
      store.actions.setCommandPrompt('Start Run 2');
      store.actions.submitCommandPrompt();
      const run2 = store.getState().activeLiveThreadId!;
      expect(run2).not.toBe(run1);

      emit({
        ts: '2026-12-05T09:42:15Z',
        eventId: 'r2_run2_gate',
        lifecycle: 'completed',
        runId: run2,
        event: 'hitl.requested',
        from: 'kai',
        to: 'owner',
        agentId: 'kai',
        role: 'builder',
        gateId: 'gate_run2',
        interactiveGate: true,
        title: 'Run 2 Gate',
      });
      store.actions.approvePendingGate();
      stepFrames(store, 90, 1 / 60);
      expect(receiptFxIds.size).toBe(1);

      store.dispose();
      expect(store.stepSimulation(1 / 60)).toBe(false);
    } finally {
      unsub();
    }
  });

  it('aligns live task.assigned & tool.invoked with physical-first whiteboard routing, transient override, MCP fx & seat reservations', () => {
    const { adapter, emit } = createControlledAdapter();
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialSquad: ['ara', 'zoe', 'luna', 'kai'],
      adapter,
    });

    try {
      store.actions.submitCommandPrompt();
      const runId = store.getState().activeLiveThreadId!;
      const initialSlide = store.getState().propState.whiteboardSlide;

      // 1. Live task.assigned on Zoe with outputKind: design_kit & omitted ev.station -> Pitch Whiteboard
      emit({
        ts: '2026-12-05T09:42:01Z',
        eventId: 'r2_task_zoe_board',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:00Z',
        endedAt: '2026-12-05T09:42:01Z',
        durationMs: 1000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        outputKind: 'design_kit',
        title: 'Sketch Wireframes at Whiteboard',
      });

      // Step to interact fraction >= 0.35 after arrival (~58 frames = 0.967s -> t = 0.69)
      stepFrames(store, 58, 1 / 60);
      const midTask = store.getState();
      expect(midTask.liveEphemeralProps).toEqual([]);
      expect(midTask.agents.zoe.stationKey).toBe('1_0_board_left');
      expect(midTask.agents.zoe.pose).toBe('point_back');
      expect(midTask.livePropPresentationOverrides).toContainEqual(
        expect.objectContaining({
          roomKey: '1_0',
          placementKey: '1_0_board',
          whiteboardSlide: (initialSlide + 1) % 3,
          substituteHoloEasel: true,
        }),
      );
      // Authoritative state.propState never mutated by composed override
      expect(midTask.propState.whiteboardSlide).toBe(initialSlide);

      // Step past t = 1 -> override clears cleanly
      stepFrames(store, 40, 1 / 60);
      expect(store.getState().livePropPresentationOverrides).toEqual([]);
      expect(store.getState().propState.whiteboardSlide).toBe(initialSlide);
      expect(store.getState().agents.zoe.status).toBe('EXECUTING');

      // 2. Live tool.invoked on Zoe with mcp: mcp_search + design_kit -> preserves MCP fx + Whiteboard override
      emit({
        ts: '2026-12-05T09:42:03Z',
        eventId: 'r2_tool_zoe_board',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:02Z',
        endedAt: '2026-12-05T09:42:03Z',
        durationMs: 1000,
        runId,
        event: 'tool.invoked',
        from: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        mcp: 'mcp_search',
        outputKind: 'design_kit',
        title: 'Search Design Specs on Whiteboard',
      });

      const toolMid = store.getState();
      expect(
        toolMid.floatingFx.some((fx) => fx.agentId === 'zoe' && fx.text === MCP_MODULES.mcp_search.name),
      ).toBe(true);
      // Zoe already stands at 1_0_board_left (0 waypoints -> interactFrac = t >= 0.35 at frame 32)
      stepFrames(store, 32, 1 / 60);
      expect(store.getState().livePropPresentationOverrides).toContainEqual(
        expect.objectContaining({
          roomKey: '1_0',
          placementKey: '1_0_board',
          whiteboardSlide: (initialSlide + 1) % 3,
          substituteHoloEasel: true,
        }),
      );
      expect(store.getState().propState.whiteboardSlide).toBe(initialSlide);

      stepFrames(store, 65, 1 / 60);
      expect(store.getState().livePropPresentationOverrides).toEqual([]);
      expect(store.getState().propState.whiteboardSlide).toBe(initialSlide);

      // Verify Thread Replay alignment + 0 -> 50 -> 100 -> 50 -> 0 scrub hygiene
      const toolEntry = store
        .getState()
        .threadEntries.find((e) => e.eventId === 'r2_tool_zoe_board')!;
      store.actions.startThreadReplay(toolEntry.id);
      store.actions.seekReplay(0);
      const s0 = JSON.stringify(store.getState().replaySession!.workingStage);
      store.actions.seekReplay(0.5);
      const s50First = JSON.stringify(store.getState().replaySession!.workingStage);
      expect(store.getState().replaySession!.workingStage.propPresentationOverrides).toContainEqual(
        expect.objectContaining({
          roomKey: '1_0',
          placementKey: '1_0_board',
          whiteboardSlide: (initialSlide + 1) % 3,
          substituteHoloEasel: true,
        }),
      );
      store.actions.seekReplay(1);
      expect(store.getState().replaySession!.workingStage.propPresentationOverrides).toEqual([]);
      store.actions.seekReplay(0.5);
      expect(JSON.stringify(store.getState().replaySession!.workingStage)).toBe(s50First);
      store.actions.seekReplay(0);
      expect(JSON.stringify(store.getState().replaySession!.workingStage)).toBe(s0);
      expect(store.getState().propState.whiteboardSlide).toBe(initialSlide);
      store.actions.returnToLive();

      // 3. Seat reservation conflict -> legacy routeWorkflowAgentMut fallback when two agents contend for the same composed Slot while walking
      const { adapter: resAdapter, emit: resEmit } = createControlledAdapter();
      const resStore = createWorkspaceStore({
        autoAnimate: false,
        initialPreset: 'lshape',
        initialSquad: ['ara', 'zoe', 'luna', 'kai'],
        adapter: resAdapter,
      });
      try {
        resStore.actions.submitCommandPrompt();
        const resRunId = resStore.getState().activeLiveThreadId!;
        resEmit({
          ts: '2026-12-05T09:42:06Z',
          eventId: 'r2_conflict_zoe',
          lifecycle: 'completed',
          runId: resRunId,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          agentId: 'zoe',
          role: 'creator',
          outputKind: 'design_kit',
          title: 'Zoe Reserves Whiteboard While Walking',
        });
        // While Zoe is mid-walk (stationKey still null in snapshotBefore), dispatch Luna -> live reservation detects conflict and runs legacy fallback
        resEmit({
          ts: '2026-12-05T09:42:06Z',
          eventId: 'r2_conflict_luna',
          lifecycle: 'completed',
          runId: resRunId,
          event: 'task.assigned',
          from: 'ara',
          to: 'luna',
          agentId: 'luna',
          role: 'creator',
          outputKind: 'design_kit',
          title: 'Luna Falls Back Safely On Live Reservation Conflict',
        });

        const conflictState = resStore.getState();
        expect(conflictState.lastCapabilityFallback).toMatchObject({
          capability: 'workstation',
          degraded: true,
        });

        stepFrames(resStore, 95, 1 / 60);
        const settledConflict = resStore.getState();
        expect(settledConflict.agents.zoe.stationKey).toBe('1_0_board_left');
        expect(settledConflict.agents.luna.stationKey).not.toBe('1_0_board_left');
        expect(settledConflict.liveEphemeralProps).toEqual([]);
      } finally {
        resStore.dispose();
      }
    } finally {
      store.dispose();
    }
  });
});

function withManualRafPump<T>(run: (pump: {
  pumpFrame: () => number | null;
  pumpUntil: (predicate: () => boolean, maxFrames?: number) => number;
  nowMs: () => number;
  pendingCount: () => number;
}) => T): T {
  let seq = 0;
  let now = 1000;
  const queue = new Map<number, (ts: number) => void>();
  vi.stubGlobal('requestAnimationFrame', (cb: (ts: number) => void) => {
    const id = ++seq;
    queue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id);
  });

  const pumpFrame = (): number | null => {
    const nextEntry = queue.entries().next().value as [number, (ts: number) => void] | undefined;
    if (!nextEntry) return null;
    queue.delete(nextEntry[0]);
    now += 1000 / 60;
    nextEntry[1](now);
    return now;
  };

  const pumpUntil = (predicate: () => boolean, maxFrames = 400): number => {
    let steps = 0;
    while (!predicate() && steps < maxFrames) {
      if (pumpFrame() === null) break;
      steps++;
    }
    return steps;
  };

  try {
    return run({
      pumpFrame,
      pumpUntil,
      nowMs: () => now,
      pendingCount: () => queue.size,
    });
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('Audit Round 1 Blocking Phase B Fixes (Regressions)', () => {
  it('handles neutral QA verdict on valid co-present audit_spec_grid duo and emits zero probes for absent or invalid targets (Fix 3)', () => {
    const { adapter, emit } = createControlledAdapter();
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

      // Compile-time regression guard: qa.completed strictly requires verdict: AuditVerdict
      // @ts-expect-error qa.completed requires verdict
      const invalidMissingVerdictQa: Extract<RuntimeEvent, { event: 'qa.completed' }> = {
        ts: '2026-12-05T09:42:02Z',
        eventId: 'qa_compile_guard',
        lifecycle: 'completed',
        runId,
        event: 'qa.completed',
        from: 'leo',
        to: 'kai',
        agentId: 'leo',
        targetAgentId: 'kai',
      };
      expect(invalidMissingVerdictQa.event).toBe('qa.completed');

      // 1. Positive defensive neutral runtime verdict when an untyped external payload omits verdict
      emit({
        ts: '2026-12-05T09:42:02Z',
        eventId: 'qa_neutral_valid',
        lifecycle: 'completed',
        startedAt: '2026-12-05T09:42:00Z',
        endedAt: '2026-12-05T09:42:03Z',
        durationMs: 3000,
        runId,
        event: 'qa.completed',
        from: 'leo',
        to: 'kai',
        agentId: 'leo',
        targetAgentId: 'kai',
        role: 'auditor',
        station: 'qa_review',
        title: 'Neutral QA Scan On Grid',
      } as unknown as RuntimeEvent);

      stepFrames(store, 38, 1 / 60);
      const midNeutral = store.getState();
      expect(midNeutral.liveEphemeralProps.some((p) => p.kind === 'audit_spec_grid')).toBe(true);
      expect(midNeutral.liveQaProbes).toHaveLength(1);
      expect(midNeutral.liveQaProbes[0].auditorId).toBe('leo');
      expect(midNeutral.liveQaProbes[0].targetId).toBe('kai');
      expect(midNeutral.liveQaProbes[0].verdict).toBeUndefined();
      expect(midNeutral.liveQaProbes[0].orbZ).toBeGreaterThanOrEqual(72);
      expect(midNeutral.liveQaProbes[0].targetZ).toBeGreaterThanOrEqual(56);

      stepFrames(store, 60, 1 / 60);
      expect(store.getState().liveQaProbes).toEqual([]);
      expect(store.getState().agents.leo.status).toBe('QA SCAN');

      // Replay neutral entry
      const neutralEntry = store
        .getState()
        .threadEntries.find((e) => e.eventId === 'qa_neutral_valid')!;
      store.actions.startThreadReplay(neutralEntry.id);
      store.actions.seekReplay(HARNESS_FROZEN_REPLAY_PROGRESS);
      const replayNeutral = store.getState().replaySession!.workingStage;
      expect(replayNeutral.qaProbes).toHaveLength(1);
      expect(replayNeutral.qaProbes![0].verdict).toBeUndefined();
      expect(replayNeutral.qaProbes![0].orbZ).toBeGreaterThanOrEqual(72);
      expect(replayNeutral.qaProbes![0].targetZ).toBeGreaterThanOrEqual(56);
      store.actions.seekReplay(1);
      expect(store.getState().replaySession!.workingStage.qaProbes ?? []).toEqual([]);
      store.actions.returnToLive();

      // 2. Negative guard: missing target, inactive target ('finn'), same-agent target ('leo') emit 0 probes
      const invalidCases = [
        { eventId: 'qa_absent_target', targetAgentId: undefined },
        { eventId: 'qa_inactive_target', targetAgentId: 'finn' as AgentId },
        { eventId: 'qa_self_target', targetAgentId: 'leo' as AgentId },
      ];
      for (const tc of invalidCases) {
        emit({
          ts: '2026-12-05T09:42:05Z',
          eventId: tc.eventId,
          lifecycle: 'completed',
          runId,
          event: 'qa.completed',
          from: 'leo',
          agentId: 'leo',
          ...(tc.targetAgentId ? { to: tc.targetAgentId, targetAgentId: tc.targetAgentId } : {}),
          role: 'auditor',
          station: 'qa_review',
          verdict: 'REVISE',
          title: `Invalid QA Target ${tc.eventId}`,
        });
        stepFrames(store, 36, 1 / 60);
        expect(store.getState().liveQaProbes).toEqual([]);
        expect(store.getState().liveEphemeralProps.some((p) => p.kind === 'audit_spec_grid')).toBe(
          false,
        );
        stepFrames(store, 60, 1 / 60);

        const invEntry = store.getState().threadEntries.find((e) => e.eventId === tc.eventId)!;
        store.actions.startThreadReplay(invEntry.id);
        store.actions.seekReplay(HARNESS_FROZEN_REPLAY_PROGRESS);
        const invStage = store.getState().replaySession!.workingStage;
        expect(invStage.qaProbes ?? []).toEqual([]);
        expect(invStage.ephemeralProps.some((p) => p.kind === 'audit_spec_grid')).toBe(false);
        store.actions.returnToLive();
      }
    } finally {
      store.dispose();
    }
  });

  it('restores true pre-celebration poses across overlapping live output.archived celebrations without stranding poses or overwriting Approval Gates (Fix 1)', () => {
    withManualRafPump(({ pumpUntil, pendingCount }) => {
      const { adapter, emit } = createControlledAdapter();
      const store = createWorkspaceStore({
        autoAnimate: true,
        initialPreset: 'quad',
        initialSquad: ['ara', 'zoe', 'kai', 'leo'],
        adapter,
      });

      try {
        const baselineSpotlight = selectDisplayedStage(store.getState()).spotlight;
        const baselinePose = {
          ara: { pose: store.getState().agents.ara.pose, facing: store.getState().agents.ara.facing },
          leo: { pose: store.getState().agents.leo.pose, facing: store.getState().agents.leo.facing },
        };

        store.actions.submitCommandPrompt();
        const runId = store.getState().activeLiveThreadId!;

        // Put Zoe into active Approval Gate so celebrations must stay overlayOnly on Zoe
        emit({
          ts: '2026-12-05T09:42:02Z',
          eventId: 'gate_zoe_before_celeb',
          lifecycle: 'completed',
          runId,
          event: 'hitl.requested',
          from: 'zoe',
          to: 'owner',
          agentId: 'zoe',
          role: 'creator',
          gateKind: 'pre_publish',
          interactiveGate: true,
          title: 'Zoe Gate Guard',
        });
        expect(store.getState().agents.zoe.status).toBe('NEEDS YOU');
        expect(store.getState().agents.zoe.pose).toBe('stand_tablet');

        // Archive A -> design_kit ('clap')
        emit({
          ts: '2026-12-05T09:42:04Z',
          eventId: 'ev_arch_a',
          lifecycle: 'completed',
          runId,
          event: 'output.archived',
          from: 'kai',
          agentId: 'kai',
          outputId: 'out_overlap_a',
          outputNumber: 12,
          outputKind: 'design_kit',
          title: 'Archive A Kit',
        });
        pumpUntil(() => store.getState().liveCelebrations.length === 1);
        expect(store.getState().liveCelebrations[0].kind).toBe('confetti');
        expect(store.getState().agents.ara.pose).toBe('clap');
        expect(store.getState().agents.leo.pose).toBe('clap');
        expect(store.getState().agents.zoe.status).toBe('NEEDS YOU');
        expect(store.getState().agents.zoe.pose).toBe('stand_tablet');

        // Archive B while A is still active -> audit_verdict ('wave')
        emit({
          ts: '2026-12-05T09:42:05Z',
          eventId: 'ev_arch_b',
          lifecycle: 'completed',
          runId,
          event: 'output.archived',
          from: 'kai',
          agentId: 'kai',
          outputId: 'out_overlap_b',
          outputNumber: 13,
          outputKind: 'audit_verdict',
          title: 'Archive B Verdict',
        });
        pumpUntil(
          () => store.getState().liveCelebrations.some((c) => c.kind === 'harmonic_wave'),
          200,
        );
        const overlapStage = selectDisplayedStage(store.getState());
        expect(overlapStage.celebrations).toHaveLength(2);
        for (const cel of overlapStage.celebrations ?? []) {
          expect(cel.castAgentIds).toEqual(overlapStage.activeAgentIds);
        }
        expect(store.getState().agents.ara.pose).toBe('wave');
        expect(store.getState().agents.leo.pose).toBe('wave');
        expect(store.getState().agents.zoe.status).toBe('NEEDS YOU');
        expect(store.getState().agents.zoe.pose).toBe('stand_tablet');

        // Pump past A expiration while B remains active -> Ara/Leo keep 'wave', baseline NOT lost
        pumpUntil(() => store.getState().liveCelebrations.length === 1, 200);
        const afterAStage = selectDisplayedStage(store.getState());
        expect(afterAStage.celebrations).toHaveLength(1);
        expect(afterAStage.celebrations![0].kind).toBe('harmonic_wave');
        expect(afterAStage.celebrations![0].castAgentIds).toEqual(afterAStage.activeAgentIds);
        expect(store.getState().agents.ara.pose).toBe('wave');
        expect(store.getState().agents.leo.pose).toBe('wave');
        expect(store.getState().agents.zoe.status).toBe('NEEDS YOU');
        expect(store.getState().agents.zoe.pose).toBe('stand_tablet');

        // Pump until final celebration B expires -> idle baselines restored, sealing pose preserved, 0 stranded celebration poses
        pumpUntil(() => store.getState().liveCelebrations.length === 0 && pendingCount() === 0, 220);
        const afterAll = store.getState();
        const afterAllStage = selectDisplayedStage(afterAll);
        expect(afterAll.liveCelebrations).toEqual([]);
        expect(afterAllStage.celebrations ?? []).toEqual([]);
        expect(afterAllStage.spotlight).toEqual(baselineSpotlight);
        for (const aid of afterAll.activeAgentIds) {
          expect(['wave', 'cheer', 'clap']).not.toContain(afterAll.agents[aid].pose);
        }
        expect(afterAll.agents.ara.pose).toBe(baselinePose.ara.pose);
        expect(afterAll.agents.ara.facing).toBe(baselinePose.ara.facing);
        expect(afterAll.agents.kai.pose).toBe('stand_tablet');
        expect(afterAll.agents.leo.pose).toBe(baselinePose.leo.pose);
        expect(afterAll.agents.leo.facing).toBe(baselinePose.leo.facing);
        expect(afterAll.agents.zoe.status).toBe('NEEDS YOU');
        expect(afterAll.agents.zoe.pose).toBe('stand_tablet');
      } finally {
        store.dispose();
      }
    });
  });

  it('schedules all authored multi-speaker lines and binds live VoiceProjectionSvg through +600ms expiry parity across autoAnimate frames (Fix 2)', () => {
    withManualRafPump(({ pumpFrame, nowMs, pendingCount }) => {
      const { adapter, emit } = createControlledAdapter();
      const store = createWorkspaceStore({
        autoAnimate: true,
        initialPreset: 'quad',
        initialSquad: ['ara', 'miro', 'zoe', 'kai'],
        adapter,
      });

      try {
        store.actions.submitCommandPrompt();
        const runId = store.getState().activeLiveThreadId!;
        const startNow = nowMs();

        emit({
          ts: '2026-12-05T09:42:02Z',
          eventId: 'ev_holo_dialogue_1',
          lifecycle: 'completed',
          startedAt: '2026-12-05T09:42:00Z',
          endedAt: '2026-12-05T09:42:03Z',
          durationMs: 3000,
          runId,
          event: 'task.assigned',
          from: 'ara',
          to: 'miro',
          agentId: 'miro',
          role: 'strategist',
          station: 'holo_table',
          title: 'Multi-Line Holo Exchange',
          summary: 'Ara and Miro coordinate across Command and Pitch Holo-Table.',
          dialogue: {
            lines: [
              {
                speakerId: 'ara',
                listenerId: 'miro',
                text: 'Ara initiating multi-room funnel alignment.',
                mood: 'focus',
                channel: 'holo_comms',
                offsetRatio: 0.05,
                durationRatio: 0.4,
              },
              {
                speakerId: 'miro',
                listenerId: 'ara',
                text: 'Miro confirming telemetry lock on Pitch Holo-Table.',
                mood: 'approved',
                channel: 'holo_comms',
                offsetRatio: 0.42,
                durationRatio: 0.5,
              },
            ],
          },
        });

        expect(pendingCount()).toBeGreaterThan(0);

        let sawAraLine = false;
        let sawMiroLineAfter1400ms = false;
        let sawVoiceAt3300ms = false;

        for (let i = 0; i < 240; i++) {
          if (pumpFrame() === null) break;
          const elapsedMs = nowMs() - startNow;
          const st = store.getState();

          if (elapsedMs >= 250 && elapsedMs <= 1200) {
            const araCallout = st.liveConversationCallouts.find((c) => c.speakerId === 'ara');
            if (araCallout) {
              expect(araCallout.listenerId).toBe('miro');
              expect(araCallout.mode).toBe('holo_comms');
              expect(araCallout.mood).toBe('focus');
              expect(araCallout.text).toBe('Ara initiating multi-room funnel alignment.');
              expect(st.liveVoiceProjections).toHaveLength(1);
              expect(st.liveVoiceProjections[0]).toMatchObject({
                speakerId: 'ara',
                listenerId: 'miro',
              });
              sawAraLine = true;
            }
          }

          if (elapsedMs >= 1650 && elapsedMs <= 2700) {
            const miroCallout = st.liveConversationCallouts.find((c) => c.speakerId === 'miro');
            if (miroCallout) {
              expect(miroCallout.listenerId).toBe('ara');
              expect(miroCallout.mode).toBe('holo_comms');
              expect(miroCallout.mood).toBe('approved');
              expect(miroCallout.text).toBe('Miro confirming telemetry lock on Pitch Holo-Table.');
              expect(st.liveVoiceProjections).toHaveLength(1);
              sawMiroLineAfter1400ms = true;
            }
          }

          // Line 2 raw end = 3000 * (0.42 + 0.50) = 2760ms; +600ms tail = 3360ms; voice = 3600ms
          if (elapsedMs >= 3250 && elapsedMs <= 3450) {
            if (st.liveVoiceProjections.length === 1) {
              sawVoiceAt3300ms = true;
            }
          }
        }

        expect(sawAraLine).toBe(true);
        expect(sawMiroLineAfter1400ms).toBe(true);
        expect(sawVoiceAt3300ms).toBe(true);
        expect(store.getState().liveConversationCallouts).toEqual([]);
        expect(store.getState().liveVoiceProjections).toEqual([]);

        // Mid-cue Approval Gate suppresses Gate owner callout & paired voice projection on the exact same snapshot
        emit({
          ts: '2026-12-05T09:42:08Z',
          eventId: 'ev_holo_dialogue_gate',
          lifecycle: 'completed',
          durationMs: 3000,
          runId,
          event: 'task.assigned',
          from: 'ara',
          to: 'miro',
          agentId: 'miro',
          role: 'strategist',
          station: 'holo_table',
          title: 'Pre-Gate Exchange',
          dialogue: {
            lines: [
              {
                speakerId: 'ara',
                listenerId: 'miro',
                text: 'Ara line before gate interruption.',
                mood: 'focus',
                channel: 'holo_comms',
                offsetRatio: 0,
                durationRatio: 0.4,
              },
              {
                speakerId: 'miro',
                listenerId: 'ara',
                text: 'Miro line must vanish on Approval Gate.',
                mood: 'focus',
                channel: 'holo_comms',
                offsetRatio: 0.25,
                durationRatio: 0.5,
              },
            ],
          },
        });
        const gateStart = nowMs();
        while (nowMs() - gateStart < 950) {
          if (pumpFrame() === null) break;
        }
        expect(store.getState().liveConversationCallouts.some((c) => c.speakerId === 'miro')).toBe(
          true,
        );
        expect(store.getState().liveVoiceProjections).toHaveLength(1);

        emit({
          ts: '2026-12-05T09:42:09Z',
          eventId: 'ev_miro_mid_gate',
          lifecycle: 'completed',
          runId,
          event: 'hitl.requested',
          from: 'miro',
          to: 'owner',
          agentId: 'miro',
          role: 'strategist',
          gateKind: 'spec_signoff',
          interactiveGate: true,
          title: 'Interrupt Conversation',
        });

        const postGate = store.getState();
        expect(postGate.liveConversationCallouts.some((c) => c.speakerId === 'miro')).toBe(false);
        expect(postGate.liveVoiceProjections).toEqual([]);
      } finally {
        store.dispose();
      }
    });
  });
});
