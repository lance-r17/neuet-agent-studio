import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESET_LAYOUTS } from '../../engine/catalog';
import {
  computeReplayWallDurationMs,
  deriveThreadPresentation,
  getChronologicalReplayableEntries,
  normalizeReplayDurationAt3x,
} from '../../engine/choreography';
import type { AgentRuntimeAdapter, ApprovalGateResolution, RuntimeRunRequest } from '../../engine/agentRuntime';
import type { AgentId, RuntimeEvent } from '../../engine/types';
import { parseHarnessParams } from '../../engine/urlHarness';
import { createWorkspaceStore, selectDisplayedStage } from '../createWorkspaceStore';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedLoadouts,
  selectHasBackgroundGate,
  selectIsDisplayedViewLocked,
} from '../slices/threadSlice';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Bound Thread Envelopes, Option 1A Switch Guard, Whole-Thread Cast & Continuous Player (C2-C4)', () => {
  it('C2: enforces Option 1A inline Squad-switch confirmation, Escape order, view isolation, and ongoing background ingestion + Gate return', () => {
    let emit: ((ev: RuntimeEvent) => void) | null = null;
    const adapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(fn) {
        emit = fn;
        return () => {
          emit = null;
        };
      },
      startRun(req: RuntimeRunRequest) {
        const runId = `live_${(req.prompt ?? 'run').slice(0, 6)}`;
        emit?.({
          ts: '2026-12-03T10:00:00Z',
          eventId: `start_${runId}`,
          lifecycle: 'completed',
          runId,
          event: 'run.started',
          from: 'ara',
          agentId: 'ara',
          role: 'orchestrator',
          title: req.prompt ?? 'Live Run',
        });
        return runId;
      },
      resolveApprovalGate(_res: ApprovalGateResolution) {},
      dispose() {},
    };

    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
      adapter,
    });

    try {
      store.actions.setCommandPrompt('Draft Q3 launch');
      store.actions.submitCommandPrompt();
      const liveRunId = store.getState().activeRunId!;
      expect(liveRunId).toBeTruthy();

      // Emit task + Gate request on live run ('mkt')
      emit!({
        ts: '2026-12-03T10:00:05Z',
        eventId: 'ev_1',
        lifecycle: 'started',
        startedAt: '2026-12-03T10:00:05Z',
        runId: liveRunId,
        event: 'task.assigned',
        from: 'ara',
        to: 'miro',
        agentId: 'miro',
        role: 'creator',
        station: 'desk',
        title: 'Write brief',
      });
      emit!({
        ts: '2026-12-03T10:00:15Z',
        eventId: 'ev_gate',
        lifecycle: 'completed',
        endedAt: '2026-12-03T10:00:15Z',
        durationMs: 10_000,
        runId: liveRunId,
        event: 'hitl.requested',
        from: 'miro',
        to: 'owner',
        agentId: 'miro',
        role: 'creator',
        station: 'desk',
        gateId: 'gate_mkt_1',
        gateKind: 'spec_signoff',
        interactiveGate: true,
        title: 'Approve Q3 brief',
      });
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(store.getState().pendingApprovalGate?.gateId).toBe('gate_mkt_1');

      // Stage stale picker & overlay before requesting Squad switch
      store.actions.openRoomPicker(1, 1, 'add', 100, 100, true);
      expect(store.getState().spliceMode).toBe(true);
      expect(store.getState().pickerTarget).not.toBeNull();

      // Request same Squad is no-op
      store.actions.selectSidebarTeam('mkt');
      expect(store.getState().pendingSquadSwitchId).toBeNull();

      // Request different Squad ('factory') sets pendingSquadSwitchId without dropping live view
      store.actions.selectSidebarTeam('factory');
      expect(store.getState().pendingSquadSwitchId).toBe('factory');
      expect(store.getState().displayedSquadId).toBe('mkt');

      // Cancel preserves view & live Gate
      store.actions.cancelSquadSwitch();
      expect(store.getState().pendingSquadSwitchId).toBeNull();
      expect(store.getState().displayedSquadId).toBe('mkt');

      // Escape (closeAllOverlays) prioritizes clearing pendingSquadSwitchId while keeping picker/inspector first
      store.actions.selectSidebarTeam('factory');
      expect(store.getState().pendingSquadSwitchId).toBe('factory');
      store.actions.closeAllOverlays();
      expect(store.getState().pendingSquadSwitchId).toBeNull();
      expect(store.getState().pickerTarget).not.toBeNull();

      // Confirm switches view-only & clears stale overlays once while keeping live 'mkt' running in background
      store.actions.selectSidebarTeam('factory');
      store.actions.confirmSquadSwitch();
      const s = store.getState();
      expect(s.pendingSquadSwitchId).toBeNull();
      expect(s.displayedSquadId).toBe('factory');
      expect(s.displayedThreadId).toBe('factory-14');
      expect(s.pickerTarget).toBeNull();
      expect(s.spliceMode).toBe(false);
      expect(s.teamId).toBe('mkt');
      expect(s.workflowRunStatus).toBe('awaiting_approval');
      expect(s.pendingApprovalGate?.gateId).toBe('gate_mkt_1');
      expect(selectHasBackgroundGate(s)).toBe(true);

      // Background live ingestion continues updating live 'mkt' Thread without stealing displayed view
      const prevFactoryEntries = s.threadsById['factory-14'].entries.length;
      emit!({
        ts: '2026-12-03T10:00:25Z',
        eventId: 'ev_bg_2',
        lifecycle: 'completed',
        endedAt: '2026-12-03T10:00:25Z',
        durationMs: 5_000,
        runId: liveRunId,
        event: 'tool.invoked',
        from: 'kai',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        title: 'Background tool step',
      });
      const afterIngest = store.getState();
      expect(afterIngest.displayedSquadId).toBe('factory');
      expect(afterIngest.displayedThreadId).toBe('factory-14');
      expect(afterIngest.threadsById['factory-14'].entries).toHaveLength(prevFactoryEntries);
      expect(afterIngest.threadEntries.some((e) => e.title.includes('Background tool step'))).toBe(true);

      // 1-click returnToLive({ jumpToGate: true }) restores live Squad + outputs tab cleanly without resolving Gate
      store.actions.returnToLive({ jumpToGate: true });
      const returned = store.getState();
      expect(returned.displayedSquadId).toBe('mkt');
      expect(returned.displayedThreadId).toBe(liveRunId);
      expect(returned.desktopInspectorTab).toBe('outputs');
      expect(returned.mobileAgentSubTab).toBe('outputs');
      expect(returned.pendingApprovalGate?.gateId).toBe('gate_mkt_1');
    } finally {
      store.dispose();
    }
  });

  it('C2: prompts on active replay switch and switches idle playable Squad only on confirm', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?thread=factory-14&replay=1&freeze=1&clock=09:42'),
    });

    try {
      expect(store.getState().replaySession).not.toBeNull();
      expect(store.getState().displayedSquadId).toBe('factory');
      expect(store.getState().teamId).toBe('mkt');

      // Same displayed Squad during replay is a no-op
      store.actions.selectSidebarTeam('factory');
      expect(store.getState().pendingSquadSwitchId).toBeNull();

      // Choosing 'dev' during replay sets confirmation BEFORE exiting replay
      store.actions.selectSidebarTeam('dev');
      expect(store.getState().pendingSquadSwitchId).toBe('dev');
      expect(store.getState().replaySession).not.toBeNull();

      // Confirming exits replay and applies playable 'dev' Squad on idle studio
      store.actions.confirmSquadSwitch();
      const confirmed = store.getState();
      expect(confirmed.pendingSquadSwitchId).toBeNull();
      expect(confirmed.replaySession).toBeNull();
      expect(confirmed.teamId).toBe('dev');
      expect(confirmed.displayedSquadId).toBe('dev');
      expect(confirmed.displayedThreadId).toBeNull();
    } finally {
      store.dispose();
    }
  });

  it('C2/C3: locks Build/Room/Roster/Loadout mutations on bound or replay views while keeping idle studio editable', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
    });

    try {
      expect(selectIsDisplayedViewLocked(store.getState())).toBe(false);

      // Snapshot authoritative live state on idle 'mkt'
      const liveRoomsBefore = store.getState().rooms.map((r) => ({ ...r }));
      const liveRosterBefore = [...store.getState().activeAgentIds];
      const liveKaiRoleBefore = store.getState().agentLoadouts.kai.role;

      // Switch to recorded Thread 'factory-23'
      store.actions.selectStudioThread('factory-23');
      expect(selectIsDisplayedViewLocked(store.getState())).toBe(true);

      // Attempt all Build / Room / Roster / Loadout detours -> all must be no-ops
      store.actions.toggleSpliceMode(true);
      store.actions.openRoomPicker(-1, 0, 'add', 100, 100);
      store.actions.confirmRoomSelection('focus');
      store.actions.removeRoomAt(0, 0);
      store.actions.applyPresetLayout('lshape');
      store.actions.toggleAgentInTeam('remi');
      store.actions.deployAllTenAgents();
      store.actions.resetTeamDefaultAgents();
      store.actions.assignRoleToSelected('strategist');
      store.actions.equipProtocol('proto_consensus');
      store.actions.equipMcpModule('mcp_sandbox');

      const afterLocked = store.getState();
      expect(afterLocked.spliceMode).toBe(false);
      expect(afterLocked.pickerTarget).toBeNull();
      expect(afterLocked.rooms).toEqual(liveRoomsBefore);
      expect(afterLocked.activeAgentIds).toEqual(liveRosterBefore);
      expect(afterLocked.agentLoadouts.kai.role).toBe(liveKaiRoleBefore);
    } finally {
      store.dispose();
    }
  });

  it('C3: computes exact whole-Thread cast, unique slots, Role loadouts, and quiet vs active spotlight without mutating live stage', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
    });

    try {
      const liveAgentPoseBefore = structuredClone(store.getState().agents);

      // Factory-23 is a 4-Agent sprint (ara, miro, kai, leo) without Zoe
      store.actions.selectStudioThread('factory-23');
      const state23 = store.getState();
      expect(selectDisplayedActiveAgentIds(state23)).toEqual(['ara', 'miro', 'kai', 'leo']);
      const stage23 = selectDisplayedStage(state23);
      expect(stage23.rooms).toHaveLength(PRESET_LAYOUTS.mega.length);
      expect(stage23.activeAgentIds).toEqual(['ara', 'miro', 'kai', 'leo']);
      expect(stage23.agents.zoe).toBeUndefined();

      // Factory-14 includes Zoe (5-Agent cast) and Role-specific FACTORY_SPRINT_LOADOUTS
      store.actions.selectStudioThread('factory-14');
      const state14 = store.getState();
      expect(selectDisplayedActiveAgentIds(state14)).toEqual(['ara', 'miro', 'zoe', 'kai', 'leo']);
      expect(selectDisplayedLoadouts(state14).miro.role).toBe('strategist');
      expect(selectDisplayedLoadouts(state14).leo.role).toBe('auditor');
      const stage14 = selectDisplayedStage(state14);
      expect(stage14.agents.zoe).toBeDefined();

      // Unique Station occupancy across active cast in bound stage & replay spotlight contrasts actor vs quiet peers
      const firstReplayable = getChronologicalReplayableEntries(state14.threadsById['factory-14'].entries)[0];
      store.actions.startThreadReplay(firstReplayable.id);
      const replayStage = selectDisplayedStage(store.getState());
      const occupiedKeys = replayStage.activeAgentIds
        .map((id: AgentId) => replayStage.agents[id]?.stationKey)
        .filter(Boolean);
      expect(new Set(occupiedKeys).size).toBe(occupiedKeys.length);
      expect(replayStage.spotlight?.participantAgentIds.length).toBeGreaterThanOrEqual(1);

      // Live idle Squad agents on 'mkt' were never mutated by browsing or seeking recorded Threads
      expect(store.getState().agents).toEqual(liveAgentPoseBefore);
    } finally {
      store.dispose();
    }
  });

  it('C4: drives 1-click continuous Flow, 1-Card pause, Loop same-entry wrap, |</>| stepping, speed continuity, log timing, and ?thread precedence', () => {
    vi.useFakeTimers();
    let rafId = 1;
    const rafQueue = new Map<number, FrameRequestCallback>();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = rafId++;
      rafQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      rafQueue.delete(id);
    });

    const flushRafSteps = (count: number, dtMs = 100) => {
      for (let i = 0; i < count; i++) {
        vi.advanceTimersByTime(dtMs);
        const pending = Array.from(rafQueue.entries());
        rafQueue.clear();
        for (const [, cb] of pending) {
          cb(performance.now());
        }
      }
    };

    // ?thread=factory-14 overrides ?scenario=hitl and leaves bogus ?thread ignored
    const overriddenHarness = parseHarnessParams('?scenario=hitl&thread=factory-14&panel=thread');
    expect(overriddenHarness.thread).toBe('factory-14');
    expect(parseHarnessParams('?thread=not-real').thread).toBeUndefined();

    const store = createWorkspaceStore({
      autoAnimate: true,
      harness: overriddenHarness,
    });

    try {
      const thread14 = store.getState().threadsById['factory-14'];
      const chronological = getChronologicalReplayableEntries(thread14.entries);
      const presentation = deriveThreadPresentation(thread14.entries);

      // Display History is newest-first; chronological queue is strictly oldest-first
      expect(chronological.length).toBe(thread14.entries.length);
      expect(presentation.historyEntries[0].id).toBe(chronological[chronological.length - 1].id);
      expect(presentation.historyEntries[presentation.historyEntries.length - 1].id).toBe(
        chronological[0].id,
      );

      const durationBefore = chronological[0].durationMs;

      // 1-click start on earliest entry begins at progress 0 in default 'flow' mode
      store.actions.startThreadReplay(chronological[0].id);
      const startSession = store.getState().replaySession!;
      expect(startSession.mode).toBe('flow');
      expect(startSession.threadId).toBe('factory-14');
      expect(startSession.entryId).toBe(chronological[0].id);
      expect(startSession.turnIndex).toBe(0);
      expect(startSession.progress).toBe(0);
      expect(startSession.paused).toBe(false);

      // Retain speed during Flow advance across entry completion
      store.actions.setReplaySpeed(4);
      const maxWaitSteps = 60;
      let steps = 0;
      while (store.getState().replaySession?.turnIndex === 0 && steps < maxWaitSteps) {
        flushRafSteps(1, 100);
        steps++;
      }
      const advancedSession = store.getState().replaySession!;
      expect(advancedSession.turnIndex).toBe(1);
      expect(advancedSession.entryId).toBe(chronological[1].id);
      expect(advancedSession.mode).toBe('flow');
      expect(advancedSession.speed).toBe(4);
      expect(advancedSession.paused).toBe(false);

      // Step Previous / Next preserves current play/pause state & enforces endpoint bounds
      store.actions.toggleReplayPlayback(); // pause
      expect(store.getState().replaySession?.paused).toBe(true);
      store.actions.previousReplayTurn();
      expect(store.getState().replaySession?.turnIndex).toBe(0);
      expect(store.getState().replaySession?.paused).toBe(true);
      store.actions.previousReplayTurn(); // at start -> no wrap, unchanged
      expect(store.getState().replaySession?.turnIndex).toBe(0);

      // Jump to second entry in 'single' (1-Card) mode -> pauses at 100% without advancing
      store.actions.setReplayMode('single');
      store.actions.toggleReplayPlayback(); // resume play
      for (let i = 0; i < 80 && !store.getState().replaySession?.paused; i++) {
        flushRafSteps(1, 100);
      }
      const singleDone = store.getState().replaySession!;
      expect(singleDone.mode).toBe('single');
      expect(singleDone.turnIndex).toBe(0);
      expect(singleDone.progress).toBe(1);
      expect(singleDone.paused).toBe(true);

      // Loop wraps the SAME entry back to 0 repeatedly without advancing to next entry
      store.actions.setReplayMode('loop');
      store.actions.startThreadReplay(chronological[2].id);
      store.actions.setReplayMode('loop');
      store.actions.setReplaySpeed(4);
      let sawWrap = false;
      let prevProg = 0;
      for (let i = 0; i < 45; i++) {
        flushRafSteps(1, 80);
        const cur = store.getState().replaySession!;
        expect(cur.entryId).toBe(chronological[2].id);
        if (cur.progress < prevProg) sawWrap = true;
        prevProg = cur.progress;
      }
      expect(sawWrap).toBe(true);

      // End of chronological queue in Flow mode pauses cleanly on final turn without wrapping
      store.actions.setReplayMode('flow');
      const lastEntry = chronological[chronological.length - 1];
      store.actions.startThreadReplay(lastEntry.id);
      store.actions.nextReplayTurn(); // at end -> no wrap
      expect(store.getState().replaySession?.turnIndex).toBe(chronological.length - 1);
      store.actions.setReplaySpeed(4);
      for (let i = 0; i < 80 && !store.getState().replaySession?.paused; i++) {
        flushRafSteps(1, 100);
      }
      expect(store.getState().replaySession?.turnIndex).toBe(chronological.length - 1);
      expect(store.getState().replaySession?.progress).toBe(1);
      expect(store.getState().replaySession?.paused).toBe(true);

      // Invalid seeks & negative deltas leave session intact & original durationMs immutable
      const snapSession = store.getState().replaySession;
      store.actions.seekReplay(Number.NaN);
      store.actions.seekReplay(Number.POSITIVE_INFINITY);
      store.stepSimulation(-50);
      expect(store.getState().replaySession?.progress).toBe(snapSession?.progress);
      expect(chronological[0].durationMs).toBe(durationBefore);

      // Bounded monotone logarithmic timing checks
      expect(normalizeReplayDurationAt3x(undefined)).toBe(3000);
      expect(normalizeReplayDurationAt3x(-100)).toBe(3000);
      expect(normalizeReplayDurationAt3x(0)).toBe(2200);
      expect(normalizeReplayDurationAt3x(3000)).toBe(2200);
      expect(normalizeReplayDurationAt3x(7_920_000)).toBe(5500);
      expect(normalizeReplayDurationAt3x(99_000_000)).toBe(5500);
      expect(normalizeReplayDurationAt3x(30_000)).toBeGreaterThan(2200);
      expect(normalizeReplayDurationAt3x(600_000)).toBeGreaterThan(
        normalizeReplayDurationAt3x(30_000),
      );
      const baseline3x = normalizeReplayDurationAt3x(3000);
      expect(baseline3x).toBe(2200);
      expect(computeReplayWallDurationMs(baseline3x, 3)).toBe(2200);
      expect(computeReplayWallDurationMs(baseline3x, 2)).toBe(3300);
      expect(computeReplayWallDurationMs(baseline3x, 4)).toBe(1650);
    } finally {
      store.dispose();
    }
  });
});
