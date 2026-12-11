import { describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeAdapter, RuntimeRunRequest } from '../../engine/agentRuntime';
import { NAS_FACTORY_THREAD_SEEDS } from '../../engine/fixtures/nasFactoryThreads';
import type { RuntimeEvent } from '../../engine/types';
import { createWorkspaceStore } from '../createWorkspaceStore';

describe('DAG Replay Store Bridge & Live Lifecycle Observations', () => {
  it('supports selectDagBlock and setPlayheadSimMs independently with clamping and strict Live isolation', () => {
    const store = createWorkspaceStore({ autoAnimate: false });
    try {
      const liveAgentsBefore = JSON.stringify(store.getState().agents);
      const liveOutputsBefore = JSON.stringify(store.getState().archivedOutputs);
      const liveCountBefore = store.getState().archivedOutputCount;

      store.actions.selectStudioThread('factory-14');
      const thread = store.getState().threadsById['factory-14'];
      const tm = thread.dag!.timeMap;
      const midMs = tm.simStartMs + Math.round(tm.totalSimMs * 0.45);

      // setPlayheadSimMs before any block is selected leaves selectedDagBlockId null
      store.actions.setPlayheadSimMs(midMs);
      expect(store.getState().replaySession).not.toBeNull();
      expect(store.getState().replaySession?.selectedDagBlockId).toBeNull();
      expect(store.getState().replaySession?.playheadSimMs).toBe(midMs);

      // Clamping outside [simStartMs, simEndMs]
      store.actions.setPlayheadSimMs(tm.simStartMs - 500_000);
      expect(store.getState().replaySession?.playheadSimMs).toBe(tm.simStartMs);
      store.actions.setPlayheadSimMs(tm.simEndMs + 500_000);
      expect(store.getState().replaySession?.playheadSimMs).toBe(tm.simEndMs);

      // Selecting a DAG block preserves the current playhead clock
      store.actions.setPlayheadSimMs(midMs);
      store.actions.selectDagBlock('factory-14-13');
      expect(store.getState().replaySession?.selectedDagBlockId).toBe('factory-14-13');
      expect(store.getState().replaySession?.playheadSimMs).toBe(midMs);

      // Cross-Thread or nonexistent block IDs are strict no-ops
      const beforeNoop = store.getState();
      store.actions.selectDagBlock('factory-18-01');
      store.actions.selectDagBlock('missing-block');
      store.actions.setPlayheadSimMs(Number.NaN);
      expect(Object.is(store.getState(), beforeNoop)).toBe(true);

      // Live state was never mutated by scrubbing or block selection
      expect(JSON.stringify(store.getState().agents)).toBe(liveAgentsBefore);
      expect(JSON.stringify(store.getState().archivedOutputs)).toBe(liveOutputsBefore);
      expect(store.getState().archivedOutputCount).toBe(liveCountBefore);
    } finally {
      store.dispose();
    }
  });

  it('scales DAG playback delta by speed / 3, preserves playheadSimMs across speed changes, and supports Flow/1-Card/Loop/Prev/Next/OutputSeal', () => {
    const store = createWorkspaceStore({ autoAnimate: false });
    try {
      const liveCountBefore = store.getState().archivedOutputCount;
      store.actions.selectStudioThread('factory-14');
      const thread = store.getState().threadsById['factory-14'];
      const b13 = thread.dag!.blocks.find((b) => b.blockId === 'factory-14-13')!;
      const b13StartMs = Date.parse(b13.startedAt);
      const b13EndMs = Date.parse(b13.endedAt);

      store.actions.startThreadReplay(thread.entries[12].id);
      const initialSimMs = store.getState().replaySession!.playheadSimMs!;
      expect(initialSimMs).toBe(b13StartMs);
      expect(store.getState().replaySession?.speed).toBe(1);

      // Invalid speeds are strict no-ops
      store.actions.setReplaySpeed(0 as never);
      store.actions.setReplaySpeed(5 as never);
      store.actions.setReplaySpeed(Number.NaN as never);
      expect(store.getState().replaySession?.speed).toBe(1);

      // Speed changes across all 5 tiers preserve exact playheadSimMs
      for (const nextSpeed of [0.5, 1, 2, 3, 4] as const) {
        store.actions.setReplaySpeed(nextSpeed);
        expect(store.getState().replaySession?.speed).toBe(nextSpeed);
        expect(store.getState().replaySession?.playheadSimMs).toBe(initialSimMs);
      }

      // Compare strictly monotonic advancement across 0.5x < 1x < 2x < 3x < 4x in 1-Card ('single') mode
      store.actions.setReplayMode('single');
      const advancements: number[] = [];
      for (const sp of [0.5, 1, 2, 3, 4] as const) {
        store.actions.restartReplay();
        store.actions.setReplaySpeed(sp);
        store.stepSimulation(0.2);
        const adv = store.getState().replaySession!.playheadSimMs! - initialSimMs;
        advancements.push(adv);
      }
      expect(advancements[0]).toBeGreaterThan(0);
      for (let idx = 1; idx < advancements.length; idx++) {
        expect(advancements[idx]).toBeGreaterThan(advancements[idx - 1]);
      }

      // Loop wraps within selected block bounds without pausing
      store.actions.setReplaySpeed(3);
      store.actions.setReplayMode('loop');
      for (let i = 0; i < 40; i++) {
        store.stepSimulation(0.2);
      }
      expect(store.getState().replaySession?.paused).toBe(false);
      expect(store.getState().replaySession!.playheadSimMs!).toBeGreaterThanOrEqual(b13StartMs);
      expect(store.getState().replaySession!.playheadSimMs!).toBeLessThanOrEqual(b13EndMs);

      // Previous & Next navigation
      store.actions.previousReplayTurn();
      expect(store.getState().replaySession?.selectedDagBlockId).toBe('factory-14-12');
      store.actions.nextReplayTurn();
      expect(store.getState().replaySession?.selectedDagBlockId).toBe('factory-14-13');

      // Flow mode runs to terminal end and pauses cleanly with zero phantom rigs
      store.actions.setReplayMode('flow');
      store.actions.toggleReplayPlayback();
      store.actions.toggleReplayPlayback();
      for (let i = 0; i < 500; i++) {
        if (store.getState().replaySession?.paused) break;
        store.stepSimulation(1.0);
      }
      expect(store.getState().replaySession?.paused).toBe(true);
      expect(store.getState().replaySession?.playheadSimMs).toBe(thread.dag!.timeMap.simEndMs);
      expect(store.getState().replaySession?.workingStage.ephemeralProps).toEqual([]);

      // startOutputSealingReplay replays sealing block without duplicating live outputs
      const out = thread.archivedOutputs[0];
      store.actions.startOutputSealingReplay(out.id);
      expect(store.getState().replaySession?.mode).toBe('single');
      expect(store.getState().replaySession?.sourceOutputKind).toBe(
        NAS_FACTORY_THREAD_SEEDS[0].outputKind,
      );
      store.actions.seekReplay(0.5);
      expect(store.getState().replaySession?.progress).toBe(0.5);
      expect(store.getState().archivedOutputCount).toBe(liveCountBefore);
    } finally {
      store.dispose();
    }
  });

  it('tracks live started/completed lifecycle pairs idempotently, handles out-of-order completion->start, and keeps parallel open-ended blocks scrubbable', () => {
    let emit: ((ev: RuntimeEvent) => void) | null = null;
    const requests: RuntimeRunRequest[] = [];
    const customAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(listener) {
        emit = listener;
        return () => {
          emit = null;
        };
      },
      startRun: vi.fn((req: RuntimeRunRequest) => {
        requests.push(req);
        return 'live_run_1';
      }),
      resolveApprovalGate: vi.fn(),
      dispose: vi.fn(),
    };

    const store = createWorkspaceStore({ autoAnimate: false, adapter: customAdapter });
    try {
      const initialArchivedCount = store.getState().archivedOutputCount;
      expect(emit).not.toBeNull();
      const send = emit!;
      const runId = 'live_run_1';

      send({
        runId,
        eventId: 'ev_start',
        ts: '2026-12-06T10:00:00.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:00.000Z',
        event: 'run.started',
        agentId: 'ara',
        title: 'Parallel Run',
        summary: 'Opening parallel run',
      });
      send({
        runId,
        eventId: 'ev_start',
        ts: '2026-12-06T10:00:00.000Z',
        lifecycle: 'completed',
        startedAt: '2026-12-06T10:00:00.000Z',
        endedAt: '2026-12-06T10:00:05.000Z',
        durationMs: 5000,
        event: 'run.started',
        agentId: 'ara',
        title: 'Parallel Run',
      });

      // Parallel overlapping started blocks (kai & zoe) stay pinned as open-ended and scrubbable
      send({
        runId,
        eventId: 'ev_kai',
        ts: '2026-12-06T10:00:10.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:10.000Z',
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        title: 'Build runtime',
      });
      send({
        runId,
        eventId: 'ev_zoe',
        ts: '2026-12-06T10:00:12.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:12.000Z',
        event: 'task.assigned',
        from: 'ara',
        to: 'zoe',
        title: 'Author components',
      });

      // Duplicate started observation is a strict no-op
      const countBeforeDup = store.getState().threadEntries.length;
      send({
        runId,
        eventId: 'ev_kai',
        ts: '2026-12-06T10:00:10.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:10.000Z',
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
      });
      expect(store.getState().threadEntries.length).toBe(countBeforeDup);

      const liveThread = store.getState().threadsById[runId];
      expect(liveThread.dag).toBeDefined();
      const openBlocks = liveThread.dag!.blocks.filter((b) => b.isOpenEnded);
      expect(openBlocks.map((b) => b.trackAgentId).sort()).toEqual(['kai', 'zoe']);

      // Scrubbing live open-ended DAG works without falsely claiming completion or moving Live run status
      store.actions.setPlayheadSimMs(Date.parse('2026-12-06T10:00:12.500Z'));
      expect(store.getState().replaySession?.activeDagBlockIds?.length).toBeGreaterThanOrEqual(2);
      expect(store.getState().workflowRunStatus).toBe('running');

      // Out-of-order completed arriving BEFORE started on ev_miro -> later started enriches bounds idempotently
      send({
        runId,
        eventId: 'ev_miro',
        ts: '2026-12-06T10:00:30.000Z',
        lifecycle: 'completed',
        endedAt: '2026-12-06T10:00:30.000Z',
        event: 'tool.invoked',
        agentId: 'miro',
        tool: 'kb_search',
        title: 'Research constraints',
      });
      const entriesAfterOutOfOrderComplete = store.getState().threadEntries.length;
      send({
        runId,
        eventId: 'ev_miro',
        ts: '2026-12-06T10:00:15.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:15.000Z',
        event: 'tool.invoked',
        agentId: 'miro',
        tool: 'kb_search',
      });
      // ONE stable ThreadEntry and ONE DagTrackBlock with enriched durationMs = 15_000
      expect(store.getState().threadEntries.length).toBe(entriesAfterOutOfOrderComplete);
      const miroEntries = store.getState().threadEntries.filter((e) => e.eventId === 'ev_miro');
      expect(miroEntries).toHaveLength(1);
      expect(miroEntries[0].durationMs).toBe(15_000);
      const miroBlock = store
        .getState()
        .threadsById[runId].dag!.blocks.find((b) => b.blockId === miroEntries[0].id)!;
      expect(miroBlock.durationMs).toBe(15_000);
      expect(miroBlock.isOpenEnded).toBeUndefined();

      // Completing paired started->completed hitl.requested and output.archived does NOT duplicate gate/output
      send({
        runId,
        eventId: 'ev_gate',
        ts: '2026-12-06T10:00:35.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:35.000Z',
        event: 'hitl.requested',
        agentId: 'ara',
        gateId: 'g1',
        gateKind: 'merge_signoff',
        title: 'Approve PR',
      });
      send({
        runId,
        eventId: 'ev_gate',
        ts: '2026-12-06T10:00:36.000Z',
        lifecycle: 'completed',
        endedAt: '2026-12-06T10:00:36.000Z',
        event: 'hitl.requested',
        agentId: 'ara',
        gateId: 'g1',
        gateKind: 'merge_signoff',
        title: 'Approve PR',
      });
      expect(store.getState().pendingApprovalGate?.gateId).toBe('g1');

      send({
        runId,
        eventId: 'ev_out',
        ts: '2026-12-06T10:00:40.000Z',
        lifecycle: 'started',
        startedAt: '2026-12-06T10:00:40.000Z',
        event: 'output.archived',
        agentId: 'ara',
        outputId: 'out_1',
        outputNumber: 1,
        title: 'Final Output',
        outputKind: 'code_pr',
        qaVerified: true,
      });
      send({
        runId,
        eventId: 'ev_out',
        ts: '2026-12-06T10:00:45.000Z',
        lifecycle: 'completed',
        endedAt: '2026-12-06T10:00:45.000Z',
        event: 'output.archived',
        agentId: 'ara',
        outputId: 'out_1',
        outputNumber: 1,
        title: 'Final Output',
        outputKind: 'code_pr',
        qaVerified: true,
      });
      // Wait for Quad-Drone Courier arrival to commit the canonical Output once (started + completed never duplicates)
      expect(store.getState().archivedOutputCount).toBe(initialArchivedCount);
      for (let i = 0; i < 90; i++) {
        store.stepSimulation(1 / 60);
      }
      expect(store.getState().archivedOutputCount).toBe(initialArchivedCount + 1);
      const outBlock = store
        .getState()
        .threadsById[runId].dag!.blocks.find((b) => b.eventType === 'output.archived')!;
      expect(outBlock.isOpenEnded).toBeUndefined();
      expect(outBlock.durationMs).toBe(5000);
    } finally {
      store.dispose();
    }
  });
});
