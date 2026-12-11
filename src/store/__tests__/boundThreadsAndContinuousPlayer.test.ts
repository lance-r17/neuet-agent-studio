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
  selectBoundStageProjection,
  selectDisplayedActiveAgentIds,
  selectDisplayedArchivedOutputs,
  selectDisplayedLoadouts,
  selectDisplayedPendingApprovalGate,
  selectDisplayedSelectedAgentId,
  selectDisplayedThreadEntries,
  selectHasBackgroundGate,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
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

      // Active bound live Thread locks openRoomPicker; stage allowed command popover before requesting Squad switch
      store.actions.openRoomPicker(1, 1, 'add', 100, 100, true);
      expect(store.getState().spliceMode).toBe(false);
      expect(store.getState().pickerTarget).toBeNull();
      store.actions.toggleCommandPopover(true, 'presets');
      expect(store.getState().commandPopoverKind).toBe('presets');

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

      // Escape (closeAllOverlays) prioritizes clearing pendingSquadSwitchId while keeping live overlay first
      store.actions.selectSidebarTeam('factory');
      expect(store.getState().pendingSquadSwitchId).toBe('factory');
      store.actions.closeAllOverlays();
      expect(store.getState().pendingSquadSwitchId).toBeNull();
      expect(store.getState().commandPopoverKind).toBe('presets');

      // Confirm switches view-only & clears stale overlays once while keeping live 'mkt' running in background
      store.actions.selectSidebarTeam('factory');
      store.actions.confirmSquadSwitch();
      const s = store.getState();
      expect(s.pendingSquadSwitchId).toBeNull();
      expect(s.displayedSquadId).toBe('factory');
      expect(s.displayedThreadId).toBe('factory-14');
      expect(s.pickerTarget).toBeNull();
      expect(s.spliceMode).toBe(false);
      expect(s.commandPopoverKind).toBeNull();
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
      for (let i = 0; i < 80; i++) {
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
      expect(computeReplayWallDurationMs(baseline3x, 0.5)).toBe(13200);
      expect(computeReplayWallDurationMs(baseline3x, 1)).toBe(6600);
      expect(computeReplayWallDurationMs(baseline3x, 3)).toBe(2200);
      expect(computeReplayWallDurationMs(baseline3x, 2)).toBe(3300);
      expect(computeReplayWallDurationMs(baseline3x, 4)).toBe(1650);
    } finally {
      store.dispose();
    }
  });
});

describe('Revision 1 Audit Regressions (Findings 1-4)', () => {
  it('Finding 1: suppresses unrelated live Gate UI/actions across factory-14, replay, and historical runs, restoring via Jump to Gate', () => {
    let emit: ((ev: RuntimeEvent) => void) | null = null;
    const emitEvent = (ev: RuntimeEvent) => {
      emit?.(ev);
    };
    const resolutions: ApprovalGateResolution[] = [];
    let runSeq = 0;
    const adapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(fn) {
        emit = fn;
        return () => {
          emit = null;
        };
      },
      startRun() {
        runSeq += 1;
        return `run_${runSeq}`;
      },
      resolveApprovalGate(res) {
        resolutions.push(res);
        emitEvent({
          ts: '2026-12-04T10:01:00Z',
          eventId: `res_${res.gateId}`,
          lifecycle: 'completed',
          runId: res.runId,
          event: 'hitl.resolved',
          from: 'owner',
          to: 'ara',
          role: 'orchestrator',
          gateId: res.gateId,
          decision: res.decision,
          title: 'Approved Gate',
        });
        emitEvent({
          ts: '2026-12-04T10:01:05Z',
          eventId: `arch_${res.gateId}`,
          lifecycle: 'completed',
          runId: res.runId,
          event: 'output.archived',
          from: 'ara',
          to: 'archive',
          agentId: 'ara',
          role: 'orchestrator',
          outputId: `out_hist_${runSeq}`,
          outputNumber: 8 + runSeq,
          outputTitle: `Output ${runSeq}`,
          markdownBody: '# Output\nDone.',
          title: `Sealed Output ${runSeq}`,
        });
      },
      dispose() {
        emit = null;
      },
    };

    const store = createWorkspaceStore({ autoAnimate: false, adapter, initialPreset: 'mega' });
    try {
      // Run 1 completes and seals out_hist_1 so a retained historical run exists
      store.actions.submitCommandPrompt();
      emitEvent({
        ts: '2026-12-04T10:00:00Z',
        eventId: 'r1_s',
        lifecycle: 'completed',
        runId: 'run_1',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        title: 'Run 1',
      });
      emitEvent({
        ts: '2026-12-04T10:00:05Z',
        eventId: 'r1_g',
        lifecycle: 'completed',
        runId: 'run_1',
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        agentId: 'ara',
        gateId: 'gate_1',
        gateKind: 'merge_signoff',
        interactiveGate: true,
        title: 'Gate 1',
      });
      store.actions.approvePendingGate();
      for (let i = 0; i < 60; i++) {
        store.stepSimulation(0.2);
        if (store.getState().workflowRunStatus === 'completed') break;
      }
      expect(store.getState().workflowRunStatus).toBe('completed');

      // Run 2 pauses on an active live Gate
      store.actions.setCommandPrompt('Run 2 Gate');
      store.actions.submitCommandPrompt();
      emitEvent({
        ts: '2026-12-04T10:02:00Z',
        eventId: 'r2_s',
        lifecycle: 'completed',
        runId: 'run_2',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        title: 'Run 2',
      });
      emitEvent({
        ts: '2026-12-04T10:02:05Z',
        eventId: 'r2_g',
        lifecycle: 'completed',
        runId: 'run_2',
        event: 'hitl.requested',
        from: 'miro',
        to: 'owner',
        agentId: 'miro',
        gateId: 'gate_2',
        gateKind: 'pre_publish',
        interactiveGate: true,
        title: 'Gate 2',
      });
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(selectDisplayedPendingApprovalGate(store.getState())?.gateId).toBe('gate_2');

      // Switch to factory-14 -> Gate suppressed in displayed selector, all 3 Gate actions refuse
      store.actions.selectSidebarTeam('factory');
      store.actions.confirmSquadSwitch();
      const sFactory = store.getState();
      expect(sFactory.displayedSquadId).toBe('factory');
      expect(selectIsViewingAuthoritativeLiveRun(sFactory)).toBe(false);
      expect(selectDisplayedPendingApprovalGate(sFactory)).toBeNull();
      expect(selectHasBackgroundGate(sFactory)).toBe(true);

      store.actions.setInspectorOpen(false);
      store.actions.approvePendingGate();
      store.actions.requestApprovalRevisions('Should not send');
      store.actions.reviewPendingApprovalDraft();
      expect(resolutions).toHaveLength(1);
      expect(store.getState().pendingApprovalGate?.gateId).toBe('gate_2');
      expect(store.getState().inspectorOpen).toBe(false);

      // Jump back to live Gate -> inspect Run 1's historical retained run -> Gate again suppressed & guarded
      store.actions.returnToLive({ jumpToGate: true });
      expect(selectIsViewingAuthoritativeLiveRun(store.getState())).toBe(true);
      store.actions.viewOutputRunInThread('out_hist_1');
      expect(store.getState().viewedThreadRunId).toBe('run_1');
      expect(selectIsViewingAuthoritativeLiveRun(store.getState())).toBe(false);
      expect(selectDisplayedPendingApprovalGate(store.getState())).toBeNull();
      expect(selectHasBackgroundGate(store.getState())).toBe(true);
      store.actions.approvePendingGate();
      expect(resolutions).toHaveLength(1);

      // Return to live Run 2 -> start replay -> Gate again suppressed & guarded
      store.actions.returnToLive({ jumpToGate: true });
      const r2ReplayId = store
        .getState()
        .threadEntries.find((e) => e.actScript && e.actScript.length > 0)!.id;
      store.actions.startThreadReplay(r2ReplayId);
      expect(store.getState().replaySession).not.toBeNull();
      expect(selectIsViewingAuthoritativeLiveRun(store.getState())).toBe(false);
      expect(selectDisplayedPendingApprovalGate(store.getState())).toBeNull();
      store.actions.approvePendingGate();
      store.actions.requestApprovalRevisions('Blocked in replay');
      expect(resolutions).toHaveLength(1);

      // Explicit returnToLive({ jumpToGate: true }) restores live Gate -> approval succeeds
      store.actions.returnToLive({ jumpToGate: true });
      expect(selectDisplayedPendingApprovalGate(store.getState())?.gateId).toBe('gate_2');
      store.actions.approvePendingGate();
      for (let i = 0; i < 60; i++) {
        store.stepSimulation(0.2);
        if (store.getState().workflowRunStatus === 'completed') break;
      }
      expect(resolutions).toHaveLength(2);
      expect(store.getState().workflowRunStatus).toBe('completed');
      expect(store.getState().pendingApprovalGate).toBeNull();
    } finally {
      store.dispose();
    }
  });

  it('Finding 2: refuses cross-context command dispatch, presets, mentions, popovers, output revisions, and manual relays until returning to live Squad', () => {
    const startCalls: RuntimeRunRequest[] = [];
    const spyAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe: () => () => {},
      startRun(req) {
        startCalls.push(req);
        return `spy_run_${startCalls.length}`;
      },
      resolveApprovalGate: () => {},
      dispose: () => {},
    };

    const store = createWorkspaceStore({
      autoAnimate: false,
      harness: { thread: 'factory-14' },
      adapter: spyAdapter,
    });
    try {
      // Viewing recorded factory-14 on boot -> all dispatch/mention/popover/relay mutations refuse
      expect(store.getState().displayedSquadId).toBe('factory');
      expect(store.getState().displayedThreadId).toBe('factory-14');
      expect(selectIsViewingAuthoritativeLiveRun(store.getState())).toBe(false);

      const prevMention = store.getState().commandMention;
      store.actions.setCommandMention('zoe');
      store.actions.toggleCommandPopover(true, 'presets');
      store.actions.openMobileCommandComposer();
      store.actions.submitCommandPrompt();
      store.actions.runScenarioPreset('launch_campaign');
      store.actions.runScenarioPreset('factory_issue_2');
      store.actions.requestOutputRevisions('factory_output_14', 'Unauthorized revise');
      store.actions.triggerDossierRelay({ fromAgentId: 'ara', kind: 'dossier' });

      expect(startCalls).toHaveLength(0);
      expect(store.getState().displayedSquadId).toBe('factory');
      expect(store.getState().displayedThreadId).toBe('factory-14');
      expect(store.getState().commandMention).toBe(prevMention);
      expect(store.getState().commandPopoverKind).toBeNull();
      expect(store.getState().activeDossierRelay).toBeNull();

      // Switch to idle playable live Squad 'mkt' -> preset flow & prompt dispatch work normally
      store.actions.selectSidebarTeam('mkt');
      expect(store.getState().displayedSquadId).toBe('mkt');
      expect(store.getState().displayedThreadId).toBeNull();
      expect(selectIsViewingAuthoritativeLiveRun(store.getState())).toBe(true);
      store.actions.runScenarioPreset('factory_issue_2');
      expect(startCalls).toHaveLength(1);
      expect(startCalls[0].scenarioId).toBe('factory_issue_2');

      // During active replay of recorded Thread -> dispatch & presets are again refused
      store.actions.selectSidebarTeam('factory');
      store.actions.confirmSquadSwitch();
      const f14ReplayId = store
        .getState()
        .threadsById['factory-14'].entries.find((e) => e.actScript && e.actScript.length > 0)!.id;
      store.actions.startThreadReplay(f14ReplayId);
      expect(store.getState().replaySession).not.toBeNull();
      store.actions.submitCommandPrompt();
      store.actions.runScenarioPreset('factory_issue_4');
      store.actions.toggleCommandPopover(true, 'agent');
      expect(startCalls).toHaveLength(1);
      expect(store.getState().replaySession).not.toBeNull();
      expect(store.getState().commandPopoverKind).toBeNull();

      // First returnToLive() exits replay back to recorded factory-14; second returnToLive() returns to live 'mkt'
      store.actions.returnToLive();
      expect(store.getState().replaySession).toBeNull();
      expect(store.getState().displayedSquadId).toBe('factory');
      store.actions.returnToLive();
      expect(store.getState().displayedSquadId).toBe('mkt');
      store.actions.runScenarioPreset('factory_issue_4');
      expect(startCalls).toHaveLength(2);
    } finally {
      store.dispose();
    }
  });

  it('Finding 3: locks Build/Space Edit, rooms, presets, roster, and Loadouts across active AND completed live bound Threads while keeping idle studio editable', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true },
    });
    try {
      // Idle unbound studio -> opening Build works, and starting a run automatically clears stale splice/picker state
      store.actions.openRoomPicker(1, 1, 'add', 100, 100, true);
      expect(store.getState().spliceMode).toBe(true);
      store.actions.runScenarioPreset('launch_campaign');

      // Active live bound Thread (awaiting_approval) -> strictly locked
      expect(store.getState().spliceMode).toBe(false);
      expect(store.getState().pickerTarget).toBeNull();
      expect(selectIsDisplayedViewLocked(store.getState())).toBe(true);

      const snapshotBefore = {
        rooms: store.getState().rooms,
        activeAgentIds: store.getState().activeAgentIds,
        agentLoadouts: store.getState().agentLoadouts,
      };

      const attemptAllMutations = () => {
        store.actions.toggleSpliceMode(true);
        store.actions.applyPresetLayout('quad');
        store.actions.removeRoomAt(-1, 0);
        store.actions.openRoomPicker(1, 1, 'add', 100, 100, true);
        store.actions.openMobileRoomPicker(1, 1, 'add', 100, 100, true);
        store.actions.confirmRoomSelection('lounge');
        store.actions.toggleAgentInTeam('zoe');
        store.actions.deployAllTenAgents();
        store.actions.resetTeamDefaultAgents();
        store.actions.assignRoleToSelected('auditor');
        store.actions.equipMcpModule('mcp_memory');
        store.actions.equipProtocol('proto_consensus');
      };

      attemptAllMutations();
      expect(store.getState().spliceMode).toBe(false);
      expect(store.getState().rooms).toEqual(snapshotBefore.rooms);
      expect(store.getState().activeAgentIds).toEqual(snapshotBefore.activeAgentIds);
      expect(store.getState().agentLoadouts).toEqual(snapshotBefore.agentLoadouts);

      // Settle to 'completed' -> completed bound Thread STILL remains locked
      store.actions.approvePendingGate();
      for (let i = 0; i < 60; i++) {
        store.stepSimulation(0.2);
        if (store.getState().workflowRunStatus === 'completed') break;
      }
      expect(store.getState().workflowRunStatus).toBe('completed');
      expect(selectIsDisplayedViewLocked(store.getState())).toBe(true);

      attemptAllMutations();
      expect(store.getState().spliceMode).toBe(false);
      expect(store.getState().rooms).toEqual(snapshotBefore.rooms);
      expect(store.getState().activeAgentIds).toEqual(snapshotBefore.activeAgentIds);
      expect(store.getState().agentLoadouts).toEqual(snapshotBefore.agentLoadouts);

      // Switching to idle Squad 'dev' leaves no dangling bound Thread -> editable again
      store.actions.selectSidebarTeam('dev');
      expect(store.getState().displayedSquadId).toBe('dev');
      expect(store.getState().displayedThreadId).toBeNull();
      expect(store.getState().activeLiveThreadId).toBeNull();
      expect(selectIsDisplayedViewLocked(store.getState())).toBe(false);
      store.actions.toggleSpliceMode(true);
      expect(store.getState().spliceMode).toBe(true);
    } finally {
      store.dispose();
    }
  });

  it('Finding 4: filters active live subset Thread stage & Slots to explicit participants with zero bystanders or fallback cast', () => {
    let emit: ((ev: RuntimeEvent) => void) | null = null;
    const emitEvent = (ev: RuntimeEvent) => {
      emit?.(ev);
    };
    const adapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(fn) {
        emit = fn;
        return () => {
          emit = null;
        };
      },
      startRun: () => 'sub_run_1',
      resolveApprovalGate: () => {},
      dispose: () => {
        emit = null;
      },
    };

    const store = createWorkspaceStore({ autoAnimate: false, adapter, initialPreset: 'mega' });
    try {
      // Explicit zero-participant bound Thread projects empty cast [] (never AGENT_ORDER.slice(0, 4))
      const baseState = store.getState();
      const baseFactory14 = baseState.threadsById['factory-14'];
      const emptyBoundState = {
        ...baseState,
        displayedSquadId: 'factory' as const,
        displayedThreadId: 'empty_bound_test',
        threadsById: {
          ...baseState.threadsById,
          empty_bound_test: {
            ...baseFactory14,
            threadId: 'empty_bound_test',
            participantAgentIds: [],
            entries: [],
          },
        },
      };
      expect(selectDisplayedActiveAgentIds(emptyBoundState)).toEqual([]);
      expect(selectBoundStageProjection(emptyBoundState)?.activeAgentIds).toEqual([]);
      expect(Object.keys(selectBoundStageProjection(emptyBoundState)?.agents ?? {})).toEqual([]);

      store.actions.setCommandPrompt('Subset task for Ara and Miro only');
      store.actions.submitCommandPrompt();

      // Only 'ara' and 'miro' participate; 'remi', 'kai', 'luna' remain bystanders
      emitEvent({
        ts: '2026-12-04T11:00:00Z',
        eventId: 'sub_0',
        lifecycle: 'completed',
        runId: 'sub_run_1',
        event: 'run.started',
        from: 'ara',
        agentId: 'ara',
        title: 'Subset start',
      });
      emitEvent({
        ts: '2026-12-04T11:00:02Z',
        eventId: 'sub_1',
        lifecycle: 'completed',
        runId: 'sub_run_1',
        event: 'task.assigned',
        from: 'ara',
        to: 'miro',
        agentId: 'miro',
        role: 'creator',
        station: 'workstation',
        title: 'Miro task',
      });

      const activeState = store.getState();
      expect(activeState.activeAgentIds).toEqual(['ara', 'miro', 'remi', 'luna']);
      expect(selectDisplayedActiveAgentIds(activeState)).toEqual(['ara', 'miro']);
      const displayedAgents = selectDisplayedStage(activeState).agents;
      expect(Object.keys(displayedAgents).sort()).toEqual(['ara', 'miro']);
      expect(displayedAgents.luna).toBeUndefined();
      expect(displayedAgents.remi).toBeUndefined();
      expect(displayedAgents.kai).toBeUndefined();

      // Selecting bystander 'luna' refuses while displayed participant 'miro' succeeds
      store.actions.selectAgent('luna');
      expect(selectDisplayedSelectedAgentId(store.getState())).not.toBe('luna');
      store.actions.selectAgent('miro');
      expect(selectDisplayedSelectedAgentId(store.getState())).toBe('miro');

      // Switching away to factory-14 and back preserves exact subset cast with zero bystanders
      store.actions.selectSidebarTeam('factory');
      store.actions.confirmSquadSwitch();
      expect(selectDisplayedActiveAgentIds(store.getState())).toContain('zoe');
      store.actions.selectStudioThread('sub_run_1');
      expect(selectDisplayedActiveAgentIds(store.getState())).toEqual(['ara', 'miro']);
      expect(Object.keys(selectDisplayedStage(store.getState()).agents).sort()).toEqual([
        'ara',
        'miro',
      ]);
    } finally {
      store.dispose();
    }
  });
});

describe('Revision 2 Audit Regressions: Empty-Squad Thread & Output Isolation', () => {
  it('view-only switch from active mkt into empty ops/dev yields empty stable Thread/Outputs, null selectedOutputId, and 0 stage Outbox while preserving live mkt state', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true, scenario: 'hitl' },
    });
    try {
      const mktActive = store.getState();
      expect(mktActive.workflowRunStatus).toBe('awaiting_approval');
      expect(selectDisplayedThreadEntries(mktActive).length).toBeGreaterThan(0);
      expect(selectDisplayedArchivedOutputs(mktActive).map((o) => o.id)).toEqual(['output_8']);

      // View-only switch into empty 'ops' (confirm Option 1A)
      store.actions.selectSidebarTeam('ops');
      expect(store.getState().pendingSquadSwitchId).toBe('ops');
      store.actions.confirmSquadSwitch();

      const opsView = store.getState();
      expect(opsView.displayedSquadId).toBe('ops');
      expect(opsView.displayedThreadId).toBeNull();
      expect(opsView.selectedOutputId).toBeNull();
      expect(selectDisplayedThreadEntries(opsView)).toEqual([]);
      expect(selectDisplayedArchivedOutputs(opsView)).toEqual([]);
      // Repeated selector calls preserve array reference identity
      expect(selectDisplayedThreadEntries(opsView)).toBe(selectDisplayedThreadEntries(opsView));
      expect(selectDisplayedArchivedOutputs(opsView)).toBe(selectDisplayedArchivedOutputs(opsView));
      expect(selectDisplayedStage(opsView).archivedOutputCount).toBe(0);

      // Source live arrays on 'mkt' remain completely intact (not wiped)
      expect(opsView.teamId).toBe('mkt');
      expect(opsView.threadEntries.length).toBeGreaterThan(0);
      expect(opsView.archivedOutputs.map((o) => o.id)).toEqual(['output_8']);

      // Explicit returnToLive({ jumpToGate: true }) restores mkt entries, outputs, and valid selectedOutputId
      store.actions.returnToLive({ jumpToGate: true });
      const restored = store.getState();
      expect(restored.displayedSquadId).toBe('mkt');
      expect(restored.selectedOutputId).toBe('output_8');
      expect(selectDisplayedThreadEntries(restored).length).toBeGreaterThan(0);
      expect(selectDisplayedArchivedOutputs(restored).map((o) => o.id)).toEqual(['output_8']);
    } finally {
      store.dispose();
    }
  });

  it('idle playable switch after completed mkt run isolates empty dev/ops from Output #9/#8 and Thread entries, then restores mkt cleanly on return', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true, scenario: 'completed' },
    });
    try {
      const mktDone = store.getState();
      expect(mktDone.workflowRunStatus).toBe('completed');
      const mktThreadId = mktDone.activeLiveThreadId!;
      expect(mktThreadId).toBeTruthy();
      expect(selectDisplayedThreadEntries(mktDone).length).toBeGreaterThan(0);
      expect(selectDisplayedArchivedOutputs(mktDone).map((o) => o.id)).toEqual([
        'output_9',
        'output_8',
      ]);
      expect(selectDisplayedStage(mktDone).archivedOutputCount).toBe(9);

      // Direct idle switch into empty 'dev' (via applyIdlePlayableSquadSwitch)
      store.actions.selectSidebarTeam('dev');
      const devIdle = store.getState();
      expect(devIdle.teamId).toBe('dev');
      expect(devIdle.displayedSquadId).toBe('dev');
      expect(devIdle.displayedThreadId).toBeNull();
      expect(devIdle.selectedOutputId).toBeNull();
      expect(selectDisplayedThreadEntries(devIdle)).toEqual([]);
      expect(selectDisplayedArchivedOutputs(devIdle)).toEqual([]);
      expect(selectDisplayedThreadEntries(devIdle)).toBe(selectDisplayedThreadEntries(devIdle));
      expect(selectDisplayedArchivedOutputs(devIdle)).toBe(selectDisplayedArchivedOutputs(devIdle));
      expect(selectDisplayedStage(devIdle).archivedOutputCount).toBe(0);

      // Global monotonic counter & historical data stay intact under the hood
      expect(devIdle.archivedOutputCount).toBe(9);
      expect(devIdle.archivedOutputs.map((o) => o.id)).toEqual(['output_9', 'output_8']);
      expect(devIdle.threadsById[mktThreadId].archivedOutputs.map((o) => o.id)).toEqual([
        'output_9',
      ]);

      // Idle switch back to 'mkt' (or selecting mkt's completed Thread) recovers mkt's Thread & Outputs
      store.actions.selectSidebarTeam('mkt');
      const backMkt = store.getState();
      expect(backMkt.teamId).toBe('mkt');
      expect(backMkt.displayedSquadId).toBe('mkt');
      expect(backMkt.selectedOutputId).toBe('output_9');
      expect(selectDisplayedThreadEntries(backMkt).length).toBeGreaterThan(0);
      expect(selectDisplayedArchivedOutputs(backMkt).map((o) => o.id)).toEqual([
        'output_9',
        'output_8',
      ]);
      expect(selectDisplayedStage(backMkt).archivedOutputCount).toBe(9);

      // Selecting mkt's bound Thread directly preserves its entries & archived output
      store.actions.selectStudioThread(mktThreadId);
      expect(selectDisplayedThreadEntries(store.getState()).length).toBeGreaterThan(0);
      expect(selectDisplayedArchivedOutputs(store.getState()).map((o) => o.id)).toEqual([
        'output_9',
      ]);
    } finally {
      store.dispose();
    }
  });

  it('factory-14 -> empty ops and initial boot mkt -> empty ops leak zero Thread entries or seeded Output #8', () => {
    const storeFactory = createWorkspaceStore({
      autoAnimate: false,
      harness: { thread: 'factory-14' },
    });
    try {
      expect(storeFactory.getState().displayedSquadId).toBe('factory');
      expect(selectDisplayedThreadEntries(storeFactory.getState()).length).toBeGreaterThan(0);
      expect(selectDisplayedArchivedOutputs(storeFactory.getState())).toHaveLength(1);

      storeFactory.actions.selectSidebarTeam('ops');
      const opsState = storeFactory.getState();
      expect(opsState.displayedSquadId).toBe('ops');
      expect(opsState.selectedOutputId).toBeNull();
      expect(selectDisplayedThreadEntries(opsState)).toEqual([]);
      expect(selectDisplayedArchivedOutputs(opsState)).toEqual([]);
      expect(selectDisplayedStage(opsState).archivedOutputCount).toBe(0);
    } finally {
      storeFactory.dispose();
    }

    const storeBoot = createWorkspaceStore({ autoAnimate: false });
    try {
      expect(selectDisplayedArchivedOutputs(storeBoot.getState()).map((o) => o.id)).toEqual([
        'output_8',
      ]);
      storeBoot.actions.selectSidebarTeam('ops');
      const opsBoot = storeBoot.getState();
      expect(opsBoot.displayedSquadId).toBe('ops');
      expect(opsBoot.selectedOutputId).toBeNull();
      expect(selectDisplayedThreadEntries(opsBoot)).toEqual([]);
      expect(selectDisplayedArchivedOutputs(opsBoot)).toEqual([]);
      expect(selectDisplayedStage(opsBoot).archivedOutputCount).toBe(0);
    } finally {
      storeBoot.dispose();
    }
  });
});
