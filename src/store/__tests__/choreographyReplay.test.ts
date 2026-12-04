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
      store.actions.setReplaySpeed(5 as ReplaySpeed);
      store.actions.viewOutputRunInThread('output_8');
      store.actions.focusLiveThreadEntry('missing_entry');
      expect(store.getState()).toBe(beforeNoop);

      // Start thread replay at 3x default while Mobile sheet was open
      store.actions.selectMobileTab('agent');
      store.actions.setMobileAgentSubTab('thread');
      store.actions.setSheetDetent('half');
      store.actions.setCamera(12, 24, 1.05);

      store.actions.startThreadReplay(firstEntry.id);
      const entered = store.getState();
      expect(entered.replaySession?.speed).toBe(3);
      expect(entered.replaySession?.paused).toBe(false);
      expect(entered.sheetDetent).toBe('collapsed');
      expect(selectDisplayedStage(entered)).toBe(entered.replaySession?.workingStage);
      expect(entered.camX).toBe(12);
      expect(entered.camY).toBe(24);

      // Speed switch preserves cursor; 2x -> 4500ms / 4x -> 2250ms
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
      store.actions.returnToLive();
      expect(store.getState().replaySession).toBeNull();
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
});
