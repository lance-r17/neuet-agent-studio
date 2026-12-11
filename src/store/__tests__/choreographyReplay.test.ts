import { describe, expect, it } from 'vitest';
import { HARNESS_FROZEN_REPLAY_PROGRESS, deriveThreadPresentation } from '../../engine/choreography';
import { MockScenarioAdapter } from '../../engine/mockScenarioAdapter';
import type { AgentRuntimeAdapter, ApprovalGateResolution, RuntimeRunRequest } from '../../engine/agentRuntime';
import type { ReplaySpeed, RuntimeEvent } from '../../engine/types';
import { createWorkspaceStore, selectDisplayedStage } from '../createWorkspaceStore';

describe('Dual-Plane Spatial Choreography, Parallel Journal & Outputs Provenance (C3-C6)', () => {
  it('supports overlapping parallel Agent tasks before independent completion and idempotent (runId, eventId) pairing', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true, scenario: 'parallel' },
    });

    try {
      const initialPres = deriveThreadPresentation(store.getState().threadEntries);
      expect(initialPres.activeByAgent.map((item) => item.agentId)).toEqual(['kai', 'zoe', 'remi']);
      expect(initialPres.historyEntries.map((h) => h.eventType)).toEqual(['run.started']);

      // Verify step-by-step settlement without losing original start identity
      const startedCardIds = Object.fromEntries(
        initialPres.activeByAgent.map((a) => [a.agentId, a.entry.id]),
      );

      store.actions.stepZoom(0); // ensure store healthy
      const unfreezeStore = createWorkspaceStore({
        autoAnimate: false,
        initialPreset: 'mega',
      });
      try {
        let emitFn: ((ev: RuntimeEvent) => void) | null = null;
        const customAdapter: AgentRuntimeAdapter = {
          mode: 'mock',
          subscribe: (fn) => {
            emitFn = fn;
            return () => {
              emitFn = null;
            };
          },
          startRun: () => 'run_p',
          resolveApprovalGate: () => {},
          dispose: () => {},
        };
        const pairedStore = createWorkspaceStore({
          autoAnimate: false,
          initialPreset: 'mega',
          adapter: customAdapter,
        });
        try {
          emitFn!({
            ts: '2026-12-02T10:00:00Z',
            eventId: 'pair_1',
            lifecycle: 'started',
            startedAt: '2026-12-02T10:00:00Z',
            runId: 'run_p',
            event: 'task.assigned',
            from: 'ara',
            to: 'kai',
            agentId: 'kai',
            role: 'builder',
            title: 'Build Check',
            summary: 'Started',
          });
          const initialEntry = pairedStore.getState().threadEntries[0];
          expect(initialEntry.lifecycle).toBe('started');
          const origCardId = initialEntry.id;

          // Complete matching (runId, eventId)
          emitFn!({
            ts: '2026-12-02T10:00:08Z',
            eventId: 'pair_1',
            lifecycle: 'completed',
            endedAt: '2026-12-02T10:00:08Z',
            durationMs: 8000,
            runId: 'run_p',
            event: 'task.assigned',
            from: 'ara',
            to: 'kai',
            agentId: 'kai',
            role: 'builder',
            title: 'Build Check Complete',
            summary: 'Settled cleanly',
          });

          const settledEntries = pairedStore.getState().threadEntries;
          expect(settledEntries).toHaveLength(1);
          expect(settledEntries[0].id).toBe(origCardId);
          expect(settledEntries[0].lifecycle).toBe('completed');
          expect(settledEntries[0].startedAt).toBe('2026-12-02T10:00:00Z');
          expect(settledEntries[0].endedAt).toBe('2026-12-02T10:00:08Z');
          expect(settledEntries[0].durationMs).toBe(8000);

          // Duplicate completion must be strictly idempotent
          emitFn!({
            ts: '2026-12-02T10:00:09Z',
            eventId: 'pair_1',
            lifecycle: 'completed',
            endedAt: '2026-12-02T10:00:09Z',
            durationMs: 9000,
            runId: 'run_p',
            event: 'task.assigned',
            from: 'ara',
            to: 'kai',
            agentId: 'kai',
            role: 'builder',
            title: 'Duplicate Complete',
            summary: 'Ignored',
          });
          expect(pairedStore.getState().threadEntries).toHaveLength(1);
          expect(pairedStore.getState().threadEntries[0].durationMs).toBe(8000);
        } finally {
          pairedStore.dispose();
        }
      } finally {
        unfreezeStore.dispose();
      }
      expect(startedCardIds.kai).toBeTruthy();
    } finally {
      store.dispose();
    }
  });

  it('isolates live vs replay planes, handles 2x/3x/4x speed, end hold, scrub, camera glides, live interrupts, and invalid-input no-ops', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { scenario: 'completed', freeze: false },
    });

    try {
      const completedState = store.getState();
      const firstEntry = completedState.threadEntries.find((e) => e.eventType === 'dossier.relayed')!;
      expect(firstEntry).toBeDefined();

      // Invalid calls are strict no-ops
      const beforeNoop = store.getState();
      store.actions.startThreadReplay('missing_entry');
      store.actions.startOutputSealingReplay('output_8');
      store.actions.seekReplay(Number.NaN);
      store.actions.setReplaySpeed(0 as ReplaySpeed);
      store.actions.setReplaySpeed(5 as ReplaySpeed);
      store.actions.setReplaySpeed(Number.NaN as ReplaySpeed);
      store.actions.viewOutputRunInThread('output_8');
      store.actions.focusLiveThreadEntry('missing_entry');
      expect(store.getState()).toBe(beforeNoop);

      // Start thread replay at 1x default while Mobile sheet was open
      store.actions.selectMobileTab('agent');
      store.actions.setMobileAgentSubTab('thread');
      store.actions.setSheetDetent('half');
      store.actions.setCamera(12, 24, 1.05);

      store.actions.startThreadReplay(firstEntry.id);
      const entered = store.getState();
      expect(entered.replaySession?.speed).toBe(1);
      expect(entered.replaySession?.paused).toBe(false);
      expect(entered.timelineOpen).toBe(true);
      expect(entered.timelineView).toBe('timeline');
      expect(entered.mobileTab).toBe('agent');
      expect(entered.mobileAgentSubTab).toBe('thread');
      expect(entered.sheetDetent).toBe('half');
      expect(selectDisplayedStage(entered)).toBe(entered.replaySession?.workingStage);
      expect(entered.camX).toBe(12);
      expect(entered.camY).toBe(24);

      // Speed switch & 1-Card pause at 1.0 preserves cursor; 2x -> 4500ms / 4x -> 2250ms
      store.actions.setReplayMode('single');
      store.actions.seekReplay(0.5);
      store.actions.setReplaySpeed(4);
      expect(store.getState().replaySession?.progress).toBeCloseTo(0.5, 4);
      expect(store.getState().replaySession?.speed).toBe(4);
      expect(store.getState().camX).toBe(12);

      // Advance past remaining 50% at 4x (0.5 * 2250ms = 1125ms) -> pauses at 1.0
      for (let i = 0; i < 10; i++) {
        store.stepSimulation(0.2);
      }
      expect(store.getState().replaySession?.progress).toBe(1);
      expect(store.getState().replaySession?.paused).toBe(true);

      // toggleReplayPlayback from 1.0 restarts from 0
      store.actions.toggleReplayPlayback();
      expect(store.getState().replaySession?.progress).toBe(0);
      expect(store.getState().replaySession?.paused).toBe(false);

      // Simulate fresh live camera movement during replay -> Return to Live glides smoothly toward fresh live camera
      store.actions.setCamera(-55, 40, 1.15);
      // Chrome inset updates frame the active replay camera without mutating authoritative live camera
      store.stepSimulation(0.2);
      store.stepSimulation(0.2); // finish 280ms enterGlide (clampedDt max 0.25s)
      const prevReplayCamY = store.getState().replaySession?.workingStage.camera.camY;
      store.actions.setStageChromeInsets({
        topPx: 76,
        bottomPx: 280,
        leftPx: 0,
        rightPx: 24,
      });
      expect(store.getState().camX).toBe(-55);
      expect(store.getState().camY).toBe(40);
      expect(store.getState().replaySession?.workingStage.camera.camY).not.toBe(prevReplayCamY);

      store.actions.returnToLive();
      expect(store.getState().replaySession).toBeNull();
      expect(store.getState().timelineOpen).toBe(true);
      expect(store.getState().mobileTab).toBe('agent');
      expect(store.getState().mobileAgentSubTab).toBe('thread');
      expect(store.getState().sheetDetent).toBe('half');
      expect(store.getState().exitDisplayCamera).not.toBeNull();

      for (let i = 0; i < 4; i++) {
        store.stepSimulation(0.12);
      }
      expect(store.getState().exitDisplayCamera).toBeNull();
      expect(store.getState().camX).toBe(-55);
      expect(store.getState().camY).toBe(40);
      expect(store.getState().archivedOutputCount).toBe(9);
    } finally {
      store.dispose();
    }
  });

  it('tracks unseen live events and live Approval Gate interrupts during replay without losing or prematurely approving the gate', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
    });

    try {
      store.actions.runScenarioPreset('launch_campaign');
      store.stepSimulation(0.05);
      const firstCompleted = store.getState().threadEntries.find((e) => e.eventType === 'run.started')!;
      store.actions.startThreadReplay(firstCompleted.id);
      expect(store.getState().replaySession?.unseenLiveEvents).toBe(0);

      // Step simulation while replaying until live workflow hits NEEDS YOU gate
      for (let i = 0; i < 30; i++) {
        store.stepSimulation(0.2);
        if (store.getState().pendingApprovalGate) break;
      }

      const midReplay = store.getState();
      expect(midReplay.pendingApprovalGate).not.toBeNull();
      expect(midReplay.replaySession).not.toBeNull();
      expect(midReplay.replaySession!.unseenLiveEvents).toBeGreaterThan(0);
      expect(midReplay.replaySession!.pendingLiveGateAlert).toMatchObject({
        runId: midReplay.pendingApprovalGate!.runId,
        gateId: midReplay.pendingApprovalGate!.gateId,
      });

      // Jump to Live switches to gate context WITHOUT approving the gate
      store.actions.returnToLive({ jumpToGate: true });
      const jumped = store.getState();
      expect(jumped.replaySession).toBeNull();
      expect(jumped.pendingApprovalGate).not.toBeNull();
      expect(jumped.desktopInspectorTab).toBe('outputs');
      expect(jumped.mobileAgentSubTab).toBe('outputs');
    } finally {
      store.dispose();
    }
  });

  it('commits a single authoritative Output on Outbox arrival, supports Output sealing replay & View Run across new runs, and preserves 60fps NEEDS YOU null-bubble guard', () => {
    let customEmit: ((ev: RuntimeEvent) => void) | null = null;
    const baseAdapter = new MockScenarioAdapter();
    const wrapperAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe: (fn) => {
        customEmit = fn;
        return baseAdapter.subscribe(fn);
      },
      startRun: (req: RuntimeRunRequest) => baseAdapter.startRun(req),
      resolveApprovalGate: (res: ApprovalGateResolution) => baseAdapter.resolveApprovalGate(res),
      advanceByMs: (ms: number) => baseAdapter.advanceByMs(ms),
      flushNextStep: () => baseAdapter.flushNextStep(),
      dispose: () => baseAdapter.dispose(),
    };

    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      adapter: wrapperAdapter,
    });

    try {
      store.actions.runScenarioPreset('launch_campaign');
      for (let i = 0; i < 300; i++) {
        store.stepSimulation(1 / 60);
        if (store.getState().pendingApprovalGate) break;
      }
      expect(store.getState().pendingApprovalGate).not.toBeNull();
      // Step 20 more 60fps frames around gate transition to confirm NEEDS YOU & bubble: null guard
      for (let i = 0; i < 35; i++) {
        store.stepSimulation(1 / 60);
        expect(store.getState().agents.miro.status).toBe('NEEDS YOU');
        expect(store.getState().agents.miro.bubble).toBeNull();
      }

      // Wrong (runId, gateId) resolution must NEVER clear active gate
      customEmit!({
        ts: '2026-12-02T10:15:00Z',
        runId: 'unrelated_run',
        event: 'hitl.resolved',
        from: 'owner',
        to: 'miro',
        gateId: 'unrelated_gate',
        decision: 'approved',
      });
      expect(store.getState().pendingApprovalGate).not.toBeNull();

      // Real approval -> live walk to Outbox -> commits ONE Output #9
      const preApproveCount = store.getState().archivedOutputCount;
      store.actions.approvePendingGate();
      for (let i = 0; i < 30; i++) {
        store.stepSimulation(0.2);
        if (store.getState().workflowRunStatus === 'completed') break;
      }
      expect(store.getState().workflowRunStatus).toBe('completed');
      expect(store.getState().archivedOutputCount).toBe(preApproveCount + 1);
      const output9 = store.getState().archivedOutputs[0];
      expect(output9.sourceRunId).toBeTruthy();
      expect(output9.sealingActScript?.length).toBeGreaterThanOrEqual(2);

      // Start another run -> Output #9 provenance & View Run in Thread MUST still find original run's cards
      store.actions.runScenarioPreset('full_stack_feature');
      store.stepSimulation(0.1);
      expect(store.getState().activeRunId).not.toBe(output9.sourceRunId);

      // Replay Sealing never creates an extra Output
      store.actions.startOutputSealingReplay(output9.id);
      expect(store.getState().replaySession).not.toBeNull();
      store.actions.seekReplay(1);
      expect(store.getState().archivedOutputCount).toBe(preApproveCount + 1);

      // View Run in Thread exits replay and switches view to output9.sourceRunId
      store.actions.viewOutputRunInThread(output9.id);
      const viewed = store.getState();
      expect(viewed.replaySession).toBeNull();
      expect(viewed.viewedThreadRunId).toBe(output9.sourceRunId);
      expect(viewed.desktopInspectorTab).toBe('thread');
    } finally {
      store.dispose();
    }
  });

  it('hydrates ?replay=1, ?replay=4, and ?replay=output deterministically under freeze=1', () => {
    const r1 = createWorkspaceStore({
      autoAnimate: false,
      harness: { freeze: true, replay: 1 },
    });
    const r4 = createWorkspaceStore({
      autoAnimate: false,
      harness: { freeze: true, replay: 4 },
    });
    const rOut = createWorkspaceStore({
      autoAnimate: false,
      harness: { freeze: true, replay: 'output' },
    });

    try {
      expect(r1.getState().replaySession?.progress).toBe(HARNESS_FROZEN_REPLAY_PROGRESS);
      expect(r1.getState().replaySession?.paused).toBe(true);
      expect(r1.getState().replaySession?.actorLabel).toBe('Ara');

      expect(r4.getState().replaySession?.actorLabel).toBe('Remi');
      expect(r4.getState().replaySession?.targetLabel).toBe('Miro');
      const r4Stage = selectDisplayedStage(r4.getState());
      expect(r4Stage.carriedByAgent.remi?.kind).toBe('dossier_relay');
      expect(r4Stage.footstepTrails.length).toBeGreaterThan(0);

      expect(rOut.getState().replaySession?.progress).toBe(HARNESS_FROZEN_REPLAY_PROGRESS);
      const outStage = selectDisplayedStage(rOut.getState());
      expect(outStage.carriedByAgent.miro?.kind).toBe('output_case');

      // Concurrent two-store isolation + out-of-range replay index leaves clean live state
      const invalidReplayStore = createWorkspaceStore({
        autoAnimate: false,
        harness: { freeze: true, replay: 999 },
      });
      try {
        expect(invalidReplayStore.getState().replaySession).toBeNull();
        expect(invalidReplayStore.hasActiveSimulation()).toBe(false);
        expect(r1.getState().replaySession).not.toBeNull();
        expect(r1.hasActiveSimulation()).toBe(false);
        r1.actions.toggleReplayPlayback(); // progress 0.45, now unpaused
        expect(r1.hasActiveSimulation()).toBe(true);
        expect(invalidReplayStore.getState().replaySession).toBeNull();
      } finally {
        invalidReplayStore.dispose();
      }
    } finally {
      r1.dispose();
      r4.dispose();
      rOut.dispose();
    }
  });

  it('Fix 1 (60fps): preserves Run B Approval Gate, NEEDS YOU posture & pendingLiveGateAlert against late/duplicate Run A archives while replaying', () => {
    let customEmit: ((ev: RuntimeEvent) => void) | null = null;
    const adapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe: (fn) => {
        customEmit = fn;
        return () => {
          customEmit = null;
        };
      },
      startRun: () => 'run_custom',
      resolveApprovalGate: () => {},
      dispose: () => {},
    };

    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      adapter,
    });

    try {
      // Sub-case A: Pre-seal Run A archive still in flight when Run B starts & raises hitl.requested
      customEmit!({
        ts: '2026-12-02T10:00:00Z',
        eventId: 'run_a_start',
        lifecycle: 'completed',
        runId: 'run_a',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        title: 'Run A Sprint',
      });
      customEmit!({
        ts: '2026-12-02T10:00:10Z',
        eventId: 'run_a_arch_ev',
        lifecycle: 'completed',
        runId: 'run_a',
        event: 'output.archived',
        from: 'miro',
        to: 'archive',
        agentId: 'miro',
        role: 'creator',
        station: 'outbox',
        outputId: 'out_run_a',
        outputNumber: 9,
        outputTitle: 'Run A Output',
        title: 'OUTPUT #9 · Run A',
      });

      // Run B starts before Run A's 1200ms Outbox walk completes, and raises hitl.requested on Miro
      customEmit!({
        ts: '2026-12-02T10:01:00Z',
        eventId: 'run_b_start',
        lifecycle: 'completed',
        runId: 'run_b',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        title: 'Run B Sprint',
      });
      customEmit!({
        ts: '2026-12-02T10:01:10Z',
        eventId: 'run_b_gate_ev',
        lifecycle: 'completed',
        runId: 'run_b',
        event: 'hitl.requested',
        from: 'miro',
        to: 'owner',
        agentId: 'miro',
        role: 'creator',
        station: 'workstation',
        gateId: 'gate_b_1',
        gateKind: 'pre_publish',
        interactiveGate: true,
        title: 'Run B Gate',
      });

      // Open replay on Run B's first settled card -> alert mirrors Run B gate
      const runBStartCard = store.getState().threadEntries[0];
      store.actions.startThreadReplay(runBStartCard.id);
      expect(store.getState().replaySession?.pendingLiveGateAlert).toEqual({
        runId: 'run_b',
        gateId: 'gate_b_1',
        label: 'Needs Approval',
      });

      const threadCountBeforeLate = store.getState().threadEntries.length;

      // 1) Duplicate Run A archive arriving WHILE Run A's seal is still staged (< 1200ms)
      customEmit!({
        ts: '2026-12-02T10:01:12Z',
        eventId: 'run_a_arch_ev',
        lifecycle: 'completed',
        runId: 'run_a',
        event: 'output.archived',
        from: 'miro',
        to: 'archive',
        agentId: 'miro',
        role: 'creator',
        station: 'outbox',
        outputId: 'out_run_a',
        outputNumber: 9,
        outputTitle: 'Run A Output',
      });

      // Step 60fps across full 1200ms window until superseded Run A seal finishes in background
      for (let i = 0; i < 80; i++) {
        store.stepSimulation(1 / 60);
        const s = store.getState();
        expect(s.pendingApprovalGate?.gateId).toBe('gate_b_1');
        expect(s.pendingApprovalGate?.runId).toBe('run_b');
        expect(s.agents.miro.status).toBe('NEEDS YOU');
        expect(s.agents.miro.bubble).toBeNull();
        expect(s.replaySession?.pendingLiveGateAlert?.gateId).toBe('gate_b_1');
        expect(s.threadEntries.length).toBe(threadCountBeforeLate);
      }
      expect(store.getState().archivedOutputCount).toBe(9);

      // 2) Duplicate Run A archive arriving AFTER Run A sealed
      customEmit!({
        ts: '2026-12-02T10:01:20Z',
        eventId: 'run_a_arch_ev',
        lifecycle: 'completed',
        runId: 'run_a',
        event: 'output.archived',
        from: 'miro',
        to: 'archive',
        agentId: 'miro',
        role: 'creator',
        station: 'outbox',
        outputId: 'out_run_a',
        outputNumber: 9,
        outputTitle: 'Run A Output',
      });

      // 3) Late non-duplicate Run A archive arriving after Run B raised hitl.requested
      customEmit!({
        ts: '2026-12-02T10:01:22Z',
        eventId: 'run_a_late_extra',
        lifecycle: 'completed',
        runId: 'run_a',
        event: 'output.archived',
        from: 'kai',
        to: 'archive',
        agentId: 'kai',
        role: 'builder',
        station: 'outbox',
        outputId: 'out_run_a_extra',
        outputTitle: 'Run A Addendum',
      });

      const finalState = store.getState();
      expect(finalState.pendingApprovalGate?.runId).toBe('run_b');
      expect(finalState.pendingApprovalGate?.gateId).toBe('gate_b_1');
      expect(finalState.agents.miro.status).toBe('NEEDS YOU');
      expect(finalState.agents.miro.bubble).toBeNull();
      expect(finalState.replaySession?.pendingLiveGateAlert?.gateId).toBe('gate_b_1');
      expect(finalState.threadEntries.length).toBe(threadCountBeforeLate);
      expect(finalState.threadEntries.every((e) => e.runId === 'run_b')).toBe(true);
      expect(finalState.archivedOutputCount).toBe(10);
    } finally {
      store.dispose();
    }
  });

  it('Fix 2: reserves unique archive identities atomically for rapid (<1200ms) archives and dedupes retries pre-seal and post-seal', () => {
    for (const freezeMode of [false, true]) {
      let customEmit: ((ev: RuntimeEvent) => void) | null = null;
      const adapter: AgentRuntimeAdapter = {
        mode: 'mock',
        subscribe: (fn) => {
          customEmit = fn;
          return () => {
            customEmit = null;
          };
        },
        startRun: () => 'run_rapid',
        resolveApprovalGate: () => {},
        dispose: () => {},
      };

      const store = createWorkspaceStore({
        autoAnimate: !freezeMode,
        initialPreset: 'mega',
        harness: freezeMode ? { freeze: true } : undefined,
        adapter,
      });

      try {
        customEmit!({
          ts: '2026-12-02T10:10:00Z',
          eventId: 'rapid_start',
          lifecycle: 'completed',
          runId: 'run_rapid',
          event: 'run.started',
          from: 'ara',
          agentId: 'ara',
          role: 'orchestrator',
          title: 'Rapid Archive Run',
        });

        // Two rapid distinct archives with omitted outputId/outputNumber/eventId
        customEmit!({
          ts: '2026-12-02T10:10:05Z',
          runId: 'run_rapid',
          event: 'output.archived',
          from: 'miro',
          to: 'archive',
          agentId: 'miro',
          role: 'creator',
          station: 'outbox',
          outputTitle: 'First Rapid Deliverable',
        });
        customEmit!({
          ts: '2026-12-02T10:10:05Z',
          runId: 'run_rapid',
          event: 'output.archived',
          from: 'kai',
          to: 'archive',
          agentId: 'kai',
          role: 'builder',
          station: 'outbox',
          outputTitle: 'Second Rapid Deliverable',
        });

        // Explicit-ID archive + pre-seal retry before 1200ms completes
        customEmit!({
          ts: '2026-12-02T10:10:06Z',
          eventId: 'exp_arch_ev',
          runId: 'run_rapid',
          event: 'output.archived',
          from: 'zoe',
          to: 'archive',
          agentId: 'zoe',
          role: 'creator',
          station: 'outbox',
          outputId: 'custom_out_zoe',
          outputTitle: 'Third Explicit Deliverable',
        });
        // Retry matching staged explicit eventId/outputId (pre-seal in non-frozen mode, post-seal in frozen mode)
        customEmit!({
          ts: '2026-12-02T10:10:06Z',
          eventId: 'exp_arch_ev',
          runId: 'run_rapid',
          event: 'output.archived',
          from: 'zoe',
          to: 'archive',
          agentId: 'zoe',
          role: 'creator',
          station: 'outbox',
          outputId: 'custom_out_zoe',
          outputTitle: 'Third Explicit Deliverable Retry Pre-Seal',
        });

        if (!freezeMode) {
          for (let i = 0; i < 90; i++) {
            store.stepSimulation(1 / 60);
          }
          // Post-seal retry after custom_out_zoe has committed
          customEmit!({
            ts: '2026-12-02T10:10:09Z',
            eventId: 'exp_arch_ev',
            runId: 'run_rapid',
            event: 'output.archived',
            from: 'zoe',
            to: 'archive',
            agentId: 'zoe',
            role: 'creator',
            station: 'outbox',
            outputId: 'custom_out_zoe',
            outputTitle: 'Third Explicit Deliverable Retry Post-Seal',
          });
        }

        const s = store.getState();
        // Seed Output #8 + 3 distinct new archived outputs = 4 entries, count 8 -> 11
        expect(s.archivedOutputCount).toBe(11);
        expect(s.archivedOutputs.length).toBe(4);
        const numbers = s.archivedOutputs.map((o) => o.number).sort((a, b) => a - b);
        expect(numbers).toEqual([8, 9, 10, 11]);
        const ids = new Set(s.archivedOutputs.map((o) => o.id));
        expect(ids.size).toBe(4);
      } finally {
        store.dispose();
      }
    }
  });

  it('Fix 4: binds viewOutputRunInThread and startOutputSealingReplay to exact sourceThreadEntryId in multi-Output runs', () => {
    let customEmit: ((ev: RuntimeEvent) => void) | null = null;
    const adapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe: (fn) => {
        customEmit = fn;
        return () => {
          customEmit = null;
        };
      },
      startRun: () => 'run_multi_out',
      resolveApprovalGate: () => {},
      dispose: () => {},
    };

    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true },
      adapter,
    });

    try {
      customEmit!({
        ts: '2026-12-02T11:00:00Z',
        eventId: 'multi_start',
        lifecycle: 'completed',
        runId: 'run_multi',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        title: 'Multi Output Run',
      });
      customEmit!({
        ts: '2026-12-02T11:01:00Z',
        eventId: 'arch_ev_a',
        lifecycle: 'completed',
        startedAt: '2026-12-02T11:00:40Z',
        endedAt: '2026-12-02T11:01:00Z',
        durationMs: 20000,
        runId: 'run_multi',
        event: 'output.archived',
        from: 'miro',
        to: 'archive',
        agentId: 'miro',
        role: 'creator',
        station: 'outbox',
        outputId: 'out_a',
        outputTitle: 'Output Alpha',
        title: 'OUTPUT #9 · Alpha',
      });
      customEmit!({
        ts: '2026-12-02T11:02:00Z',
        eventId: 'arch_ev_b',
        lifecycle: 'completed',
        startedAt: '2026-12-02T11:01:45Z',
        endedAt: '2026-12-02T11:02:00Z',
        durationMs: 15000,
        runId: 'run_multi',
        event: 'output.archived',
        from: 'kai',
        to: 'archive',
        agentId: 'kai',
        role: 'builder',
        station: 'outbox',
        outputId: 'out_b',
        outputTitle: 'Output Beta',
        title: 'OUTPUT #10 · Beta',
      });

      const outA = store.getState().archivedOutputs.find((o) => o.id === 'out_a')!;
      const outB = store.getState().archivedOutputs.find((o) => o.id === 'out_b')!;
      expect(outA.sourceThreadEntryId).toBeTruthy();
      expect(outB.sourceThreadEntryId).toBeTruthy();
      expect(outA.sourceThreadEntryId).not.toBe(outB.sourceThreadEntryId);

      // Seed Output #8 has no provenance -> safe no-op
      expect(store.getState().archivedOutputs.find((o) => o.id === 'output_8')?.sourceThreadEntryId).toBeUndefined();
      store.actions.viewOutputRunInThread('output_8');
      expect(store.getState().highlightedThreadEntryId).toBeNull();

      // Active run: Output A highlights Output A's card, Output B highlights Output B's card
      store.actions.viewOutputRunInThread('out_a');
      expect(store.getState().highlightedThreadEntryId).toBe(outA.sourceThreadEntryId);
      store.actions.viewOutputRunInThread('out_b');
      expect(store.getState().highlightedThreadEntryId).toBe(outB.sourceThreadEntryId);

      // Start a later run moving run_multi into retainedThreadsByRun -> exact linkage still holds
      customEmit!({
        ts: '2026-12-02T11:05:00Z',
        eventId: 'later_run_start',
        lifecycle: 'completed',
        runId: 'run_later',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        title: 'Later Run',
      });
      store.actions.viewOutputRunInThread('out_a');
      expect(store.getState().viewedThreadRunId).toBe('run_multi');
      expect(store.getState().highlightedThreadEntryId).toBe(outA.sourceThreadEntryId);

      store.actions.startOutputSealingReplay('out_a');
      expect(store.getState().replaySession?.sourceDurationMs).toBe(20000);
      store.actions.returnToLive();

      store.actions.viewOutputRunInThread('out_b');
      expect(store.getState().viewedThreadRunId).toBe('run_multi');
      expect(store.getState().highlightedThreadEntryId).toBe(outB.sourceThreadEntryId);
    } finally {
      store.dispose();
    }
  });

  it('Fix A (60fps + replay): preserves same-run same-author Gate B on late Archive A (omitted and explicit gateId)', () => {
    for (const explicitGateMode of [false, true]) {
      let customEmit: ((ev: RuntimeEvent) => void) | null = null;
      const adapter: AgentRuntimeAdapter = {
        mode: 'mock',
        subscribe: (fn) => {
          customEmit = fn;
          return () => {
            customEmit = null;
          };
        },
        startRun: () => 'run_two_gates',
        resolveApprovalGate: () => {},
        dispose: () => {},
      };

      const store = createWorkspaceStore({
        autoAnimate: false,
        initialPreset: 'mega',
        adapter,
      });

      try {
        customEmit!({
          ts: '2026-12-02T12:00:00Z',
          eventId: 'two_gate_start',
          lifecycle: 'completed',
          runId: 'run_two_gates',
          event: 'run.started',
          from: 'ara',
          agentId: 'ara',
          role: 'orchestrator',
          title: 'Two Gate Same-Run Workflow',
        });

        // Gate A for Miro -> human approves Gate A -> Gate B immediately opens for Miro
        customEmit!({
          ts: '2026-12-02T12:00:10Z',
          eventId: 'gate_a_req',
          lifecycle: 'completed',
          runId: 'run_two_gates',
          event: 'hitl.requested',
          from: 'miro',
          to: 'owner',
          agentId: 'miro',
          role: 'creator',
          station: 'workstation',
          gateId: 'gateA',
          gateKind: 'spec_signoff',
          interactiveGate: true,
          title: 'Gate A Sign-Off',
        });
        customEmit!({
          ts: '2026-12-02T12:00:20Z',
          eventId: 'gate_a_res',
          lifecycle: 'completed',
          runId: 'run_two_gates',
          event: 'hitl.resolved',
          from: 'owner',
          to: 'miro',
          agentId: 'miro',
          role: 'creator',
          gateId: 'gateA',
          decision: 'approved',
        });
        customEmit!({
          ts: '2026-12-02T12:00:30Z',
          eventId: 'gate_b_req',
          lifecycle: 'completed',
          runId: 'run_two_gates',
          event: 'hitl.requested',
          from: 'miro',
          to: 'owner',
          agentId: 'miro',
          role: 'creator',
          station: 'workstation',
          gateId: 'gateB',
          gateKind: 'pre_publish',
          interactiveGate: true,
          title: 'Gate B Sign-Off',
        });

        // Enter replay on settled run.started card while Gate B is live -> alert mirrors gateB
        const startCard = store.getState().threadEntries[0];
        store.actions.startThreadReplay(startCard.id);
        expect(store.getState().replaySession?.pendingLiveGateAlert).toEqual({
          runId: 'run_two_gates',
          gateId: 'gateB',
          label: 'Needs Approval',
        });

        // Late Archive A arrives while Gate B is active on Miro
        const archiveAEvent = {
          ts: '2026-12-02T12:00:40Z',
          eventId: 'arch_a_late',
          lifecycle: 'completed' as const,
          runId: 'run_two_gates',
          event: 'output.archived' as const,
          from: 'miro',
          to: 'archive',
          agentId: 'miro' as const,
          role: 'creator' as const,
          station: 'outbox',
          outputId: 'out_gate_a',
          outputTitle: 'Gate A Deliverable',
          ...(explicitGateMode ? { gateId: 'gateA' } : {}),
        } as RuntimeEvent;
        customEmit!(archiveAEvent);

        // Step full 1200ms Outbox seal window at 60fps: Archive A must seal without disturbing Gate B
        for (let i = 0; i < 80; i++) {
          store.stepSimulation(1 / 60);
          const s = store.getState();
          expect(s.pendingApprovalGate?.gateId).toBe('gateB');
          expect(s.workflowRunStatus).toBe('awaiting_approval');
          expect(s.agents.miro.status).toBe('NEEDS YOU');
          expect(s.agents.miro.bubble).toBeNull();
          expect(s.liveCarriedByAgent.miro?.kind).toBe('dossier_review');
          expect(
            s.livePostureRings.some((r) => r.agentId === 'miro' && r.tone === 'needs_you'),
          ).toBe(true);
          expect(s.replaySession?.pendingLiveGateAlert?.gateId).toBe('gateB');
        }

        expect(store.getState().archivedOutputCount).toBe(9);
        expect(store.getState().archivedOutputs.some((o) => o.id === 'out_gate_a')).toBe(true);

        // Exit replay, approve Gate B, and seal Output B -> total 2 new distinct Outputs (count 10)
        store.actions.returnToLive();
        customEmit!({
          ts: '2026-12-02T12:00:50Z',
          eventId: 'gate_b_res',
          lifecycle: 'completed',
          runId: 'run_two_gates',
          event: 'hitl.resolved',
          from: 'owner',
          to: 'miro',
          agentId: 'miro',
          role: 'creator',
          gateId: 'gateB',
          decision: 'approved',
        });
        customEmit!({
          ts: '2026-12-02T12:01:00Z',
          eventId: 'arch_b_ev',
          lifecycle: 'completed',
          runId: 'run_two_gates',
          event: 'output.archived',
          from: 'miro',
          to: 'archive',
          agentId: 'miro',
          role: 'creator',
          station: 'outbox',
          outputId: 'out_gate_b',
          outputTitle: 'Gate B Deliverable',
        });
        for (let i = 0; i < 80; i++) {
          store.stepSimulation(1 / 60);
        }

        const finalState = store.getState();
        expect(finalState.archivedOutputCount).toBe(10);
        expect(finalState.archivedOutputs.some((o) => o.id === 'out_gate_a')).toBe(true);
        expect(finalState.archivedOutputs.some((o) => o.id === 'out_gate_b')).toBe(true);
        expect(finalState.pendingApprovalGate).toBeNull();
        expect(finalState.workflowRunStatus).toBe('completed');
      } finally {
        store.dispose();
      }
    }
  });

  it('Fix B (60fps & freeze): commits in-flight outbox_seal synchronously when same-author hitl.requested preempts walk queue and dedupes retries', () => {
    for (const freezeMode of [false, true]) {
      let customEmit: ((ev: RuntimeEvent) => void) | null = null;
      const adapter: AgentRuntimeAdapter = {
        mode: 'mock',
        subscribe: (fn) => {
          customEmit = fn;
          return () => {
            customEmit = null;
          };
        },
        startRun: () => 'run_preempt_seal',
        resolveApprovalGate: () => {},
        dispose: () => {},
      };

      const store = createWorkspaceStore({
        autoAnimate: !freezeMode,
        initialPreset: 'mega',
        harness: freezeMode ? { freeze: true } : undefined,
        adapter,
      });

      try {
        customEmit!({
          ts: '2026-12-02T12:10:00Z',
          eventId: 'preempt_start',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'run.started',
          from: 'ara',
          agentId: 'ara',
          role: 'orchestrator',
          title: 'Preempted Seal Run',
        });
        customEmit!({
          ts: '2026-12-02T12:10:10Z',
          eventId: 'preempt_gate_a_req',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'hitl.requested',
          from: 'miro',
          to: 'owner',
          agentId: 'miro',
          role: 'creator',
          station: 'workstation',
          gateId: 'gateA',
          interactiveGate: true,
          title: 'Gate A',
        });
        customEmit!({
          ts: '2026-12-02T12:10:15Z',
          eventId: 'preempt_gate_a_res',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'hitl.resolved',
          from: 'owner',
          to: 'miro',
          agentId: 'miro',
          role: 'creator',
          gateId: 'gateA',
          decision: 'approved',
        });

        // Start Archive A walk (1200ms in animated mode, synchronous in frozen mode)
        customEmit!({
          ts: '2026-12-02T12:10:20Z',
          eventId: 'arch_a_ev',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'output.archived',
          from: 'miro',
          to: 'archive',
          agentId: 'miro',
          role: 'creator',
          station: 'outbox',
          outputId: 'out_preempt_a',
          outputTitle: 'Preempted Archive A',
        });

        if (!freezeMode) {
          // Step ~400ms (24 frames at 60fps): walk still in flight, Output A unsealed
          for (let i = 0; i < 24; i++) {
            store.stepSimulation(1 / 60);
          }
          expect(store.getState().archivedOutputCount).toBe(8);
        }

        // Gate B arrives on Miro mid-walk -> must synchronously commit Output A before taking NEEDS YOU
        customEmit!({
          ts: '2026-12-02T12:10:22Z',
          eventId: 'preempt_gate_b_req',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'hitl.requested',
          from: 'miro',
          to: 'owner',
          agentId: 'miro',
          role: 'creator',
          station: 'workstation',
          gateId: 'gateB',
          interactiveGate: true,
          title: 'Gate B',
        });

        const midState = store.getState();
        expect(midState.archivedOutputCount).toBe(9);
        expect(midState.archivedOutputs.some((o) => o.id === 'out_preempt_a')).toBe(true);
        expect(midState.pendingApprovalGate?.gateId).toBe('gateB');
        expect(midState.workflowRunStatus).toBe('awaiting_approval');
        expect(midState.agents.miro.status).toBe('NEEDS YOU');
        expect(midState.agents.miro.bubble).toBeNull();
        expect(midState.liveCarriedByAgent.miro?.kind).toBe('dossier_review');

        // Duplicate Archive A retry after preemption must be ignored without double commit or clearing Gate B
        customEmit!({
          ts: '2026-12-02T12:10:23Z',
          eventId: 'arch_a_ev',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'output.archived',
          from: 'miro',
          to: 'archive',
          agentId: 'miro',
          role: 'creator',
          station: 'outbox',
          outputId: 'out_preempt_a',
          outputTitle: 'Preempted Archive A Retry',
        });
        expect(store.getState().archivedOutputCount).toBe(9);
        expect(store.getState().pendingApprovalGate?.gateId).toBe('gateB');

        // Approve and seal Gate B -> Output B seals cleanly (total 2 new Outputs)
        customEmit!({
          ts: '2026-12-02T12:10:30Z',
          eventId: 'preempt_gate_b_res',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'hitl.resolved',
          from: 'owner',
          to: 'miro',
          agentId: 'miro',
          role: 'creator',
          gateId: 'gateB',
          decision: 'approved',
        });
        customEmit!({
          ts: '2026-12-02T12:10:35Z',
          eventId: 'arch_b_ev',
          lifecycle: 'completed',
          runId: 'run_preempt',
          event: 'output.archived',
          from: 'miro',
          to: 'archive',
          agentId: 'miro',
          role: 'creator',
          station: 'outbox',
          outputId: 'out_preempt_b',
          outputTitle: 'Output B After Preemption',
        });
        if (!freezeMode) {
          for (let i = 0; i < 80; i++) {
            store.stepSimulation(1 / 60);
          }
        }

        const doneState = store.getState();
        expect(doneState.archivedOutputCount).toBe(10);
        expect(doneState.archivedOutputs.some((o) => o.id === 'out_preempt_a')).toBe(true);
        expect(doneState.archivedOutputs.some((o) => o.id === 'out_preempt_b')).toBe(true);
        expect(doneState.archivedOutputs.length).toBe(3); // Seed #8 + out_preempt_a + out_preempt_b
      } finally {
        store.dispose();
      }
    }
  });
});
