import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeAdapter, ApprovalGateResolution, RuntimeRunRequest } from '../../engine/agentRuntime';
import { getRoomsCenterUV, wPt } from '../../engine/isometric';
import { computeFollowAgentCamera } from '../../engine/portraitFraming';
import { collectStationGroups } from '../../engine/coordination';
import type { AgentId, RuntimeEvent, TimelineDockSide, TimelineViewId } from '../../engine/types';
import { parseHarnessParams } from '../../engine/urlHarness';
import { createWorkspaceStore } from '../createWorkspaceStore';
import { selectDisplayedActiveAgentIds } from '../slices/threadSlice';

const EXPECTED_STORE_KEYS = [
  'actions',
  'dispose',
  'getState',
  'hasActiveSimulation',
  'stepSimulation',
  'subscribe',
] as const;

const EXPECTED_ACTION_KEYS = [
  'applyPresetLayout',
  'applyRuntimeAuthToken',
  'applyRuntimeUrl',
  'approvePendingGate',
  'assignRoleToSelected',
  'cancelSquadSwitch',
  'clearRuntimeMutationConflict',
  'closeAllOverlays',
  'closeRoomPicker',
  'closeRuntimePopover',
  'confirmRoomSelection',
  'confirmSquadSwitch',
  'cycleNextTheme',
  'cycleSelectedAgent',
  'deployAllTenAgents',
  'dispatchSelectedAgentTo',
  'equipMcpModule',
  'equipProtocol',
  'focusLiveThreadEntry',
  'framePortraitStage',
  'handlePropClick',
  'loadLiveReplay',
  'nextReplayTurn',
  'openMobileCommandComposer',
  'openMobilePeek',
  'openMobileRoomPicker',
  'openRoomPicker',
  'pairRuntimeTarget',
  'previousReplayTurn',
  'refreshRuntimeStateAfterConflict',
  'removeRoomAt',
  'removeRuntimeTarget',
  'requestApprovalRevisions',
  'requestOutputRevisions',
  'resetCamera',
  'resetTeamDefaultAgents',
  'restartReplay',
  'retryRuntimeConnection',
  'returnToLive',
  'reviewPendingApprovalDraft',
  'runScenarioPreset',
  'seekReplay',
  'selectAgent',
  'selectArchivedOutput',
  'selectDagBlock',
  'selectMobileTab',
  'selectRuntimeTarget',
  'selectSidebarTeam',
  'selectStudioThread',
  'sendAgentToFloorPoint',
  'setCamera',
  'setCommandMention',
  'setCommandPrompt',
  'setDesktopHelpOpen',
  'setDesktopInspectorTab',
  'setInspectorOpen',
  'setLabelsMode',
  'setLiveEnabled',
  'setManageTeamModalOpen',
  'setMobileAgentSubTab',
  'setPlayheadSimMs',
  'setReplayMode',
  'setReplaySpeed',
  'setRoleCodexModalOpen',
  'setSheetDetent',
  'setSquadDrawerOpen',
  'setStageChromeInsets',
  'setStageViewportSize',
  'setTimelineDockSide',
  'setTimelineOpen',
  'setTimelineView',
  'showToast',
  'spawnAgentFloatingFx',
  'startOutputSealingReplay',
  'startThreadReplay',
  'stepZoom',
  'submitCommandPrompt',
  'switchTheme',
  'toggleAgentInTeam',
  'toggleCommandPopover',
  'toggleDesktopHelpOpen',
  'toggleFollowSelectedAgent',
  'toggleHoloTableMode',
  'toggleInspectorOpen',
  'toggleReplayPlayback',
  'toggleRuntimePopover',
  'toggleSlotDrawer',
  'toggleSpliceMode',
  'toggleSquadDrawer',
  'triggerDossierRelay',
  'triggerInspectedProp',
  'viewOutputRunInThread',
  'zoomToCloseup',
] as const;

describe('WorkspaceStore Regression Fixtures (Issue #38 93-Action Surface)', () => {
  it('preserves exact public store surface, 93 action names, FIFO subscription order, no-op identity, and snapshot immutability', () => {
    const store = createWorkspaceStore({ autoAnimate: false, initialPreset: 'quad' });

    try {
      expect(Object.keys(store).sort()).toEqual([...EXPECTED_STORE_KEYS]);
      expect(Object.keys(store.actions).sort()).toEqual([...EXPECTED_ACTION_KEYS]);

      const callLog: string[] = [];
      const snapshots: Array<ReturnType<typeof store.getState>> = [];
      const unsub1 = store.subscribe(() => {
        callLog.push('l1');
        snapshots.push(store.getState());
      });
      const unsub2 = store.subscribe(() => {
        callLog.push('l2');
      });

      const initialSnapshot = store.getState();
      const initialRoomCount = initialSnapshot.rooms.length;
      const initialTheme = initialSnapshot.theme;

      // Strict no-ops must emit zero listener calls and preserve exact state object identity
      const noopCalls: Array<() => void> = [
        () => store.actions.closeRoomPicker(),
        () => store.actions.setStageViewportSize(1440, 900),
        () => store.actions.setInspectorOpen(true),
        () => store.actions.setDesktopInspectorTab('inspector'),
        () => store.actions.setSquadDrawerOpen(false),
        () => store.actions.setTimelineOpen(false),
        () => store.actions.setTimelineDockSide('bottom'),
        () => store.actions.setTimelineDockSide('left' as TimelineDockSide),
        () => store.actions.setTimelineView('timeline'),
        () => store.actions.setTimelineView('bogus' as TimelineViewId),
        () =>
          store.actions.setStageChromeInsets({
            topPx: 0,
            bottomPx: 0,
            leftPx: 0,
            rightPx: 0,
          }),
        () =>
          store.actions.setStageChromeInsets({
            topPx: -10,
            bottomPx: Number.NaN,
            leftPx: Number.POSITIVE_INFINITY,
            rightPx: -1,
          }),
        () => store.actions.setDesktopHelpOpen(false),
        () => store.actions.setMobileAgentSubTab('inspector'),
        () => store.actions.toggleSlotDrawer('primary'),
        () => store.actions.closeAllOverlays(),
        () => store.actions.approvePendingGate(),
        () => store.actions.requestApprovalRevisions('Should be ignored'),
        () => store.actions.requestOutputRevisions('missing_output', 'Should be ignored'),
        () => store.actions.confirmRoomSelection('cmd'),
        () => store.actions.removeRoomAt(9, 9),
        () => store.actions.cancelSquadSwitch(),
        () => store.actions.confirmSquadSwitch(),
        () => store.actions.selectStudioThread('missing_thread'),
        () => store.actions.selectDagBlock(''),
        () => store.actions.selectDagBlock('nonexistent'),
        () => store.actions.setPlayheadSimMs(Number.NaN),
        () => store.actions.setReplayMode('flow'),
        () => store.actions.previousReplayTurn(),
        () => store.actions.nextReplayTurn(),
      ];

      for (const fn of noopCalls) {
        const before = store.getState();
        fn();
        expect(Object.is(before, store.getState())).toBe(true);
      }
      expect(callLog).toEqual([]);

      // FIFO subscription order + unsubscribe isolation
      store.actions.setLabelsMode('all');
      expect(callLog).toEqual(['l1', 'l2']);
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].labelsMode).toBe('all');

      // Snapshot immutability: earlier snapshot stays untouched by later commits
      expect(initialSnapshot.labelsMode).toBe('selected');
      expect(initialSnapshot.theme).toBe(initialTheme);
      expect(initialSnapshot.rooms).toHaveLength(initialRoomCount);

      unsub1();
      callLog.length = 0;
      store.actions.setLabelsMode('selected');
      expect(callLog).toEqual(['l2']);

      // handlePropClick emits one atomic inspector+prop+agent commit before toast commit
      const propSnapshots: Array<{
        mode: string;
        prop: string;
        toastText: string;
        araHasPath: boolean;
      }> = [];
      const unsubProp = store.subscribe(() => {
        const s = store.getState();
        propSnapshots.push({
          mode: s.inspectorMode,
          prop: s.lastInspectedProp,
          toastText: s.toast.text,
          araHasPath: (s.agents.ara?.path.length ?? 0) > 0,
        });
      });

      store.actions.selectAgent('ara');
      propSnapshots.length = 0;
      store.actions.handlePropClick('coffee_cart');

      expect(propSnapshots).toHaveLength(2);
      expect(propSnapshots[0]).toMatchObject({
        mode: 'prop',
        prop: 'coffee_cart',
        toastText: 'Selected Ara · Orchestrator',
        araHasPath: true,
      });
      expect(propSnapshots[1].toastText).not.toBe('Selected Ara · Orchestrator');

      unsubProp();
      unsub2();
    } finally {
      store.dispose();
    }
  });

  it('handles Room Module placement/replacement/removal, Slot assignment, Prop trigger, and Squad switch during replay', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'quad',
      harness: { freeze: true },
    });

    try {
      // Add a new Focus Suite Room Module at (-1, 0)
      store.actions.openRoomPicker(-1, 0, 'add', 120, 140, true);
      expect(store.getState().spliceMode).toBe(true);
      expect(store.getState().pickerTarget).toEqual({
        ru: -1,
        rv: 0,
        mode: 'add',
        anchorX: 120,
        anchorY: 140,
      });

      store.actions.confirmRoomSelection('focus');
      expect(store.getState().presetId).toBe('custom');
      expect(store.getState().pickerTarget).toBeNull();
      expect(store.getState().rooms.some((r) => r.ru === -1 && r.rv === 0 && r.kind === 'focus')).toBe(true);

      // Replace (-1, 0) with Coffee Lounge
      store.actions.openRoomPicker(-1, 0, 'replace', 120, 140);
      store.actions.confirmRoomSelection('lounge');
      expect(store.getState().rooms.find((r) => r.ru === -1 && r.rv === 0)?.kind).toBe('lounge');

      // Every active Agent holds a valid Station Slot from the current Floorplan
      const slotKeys = new Set<string>();
      for (const grp of collectStationGroups(store.getState().rooms)) {
        if (grp.archetype === 'formation') {
          slotKeys.add(grp.soloSlot.key);
          grp.multiSlots.forEach((s) => slotKeys.add(s.key));
        } else if (grp.archetype === 'sofa2') {
          grp.cushions.forEach((s) => slotKeys.add(s.key));
          slotKeys.add(grp.sideSlot.key);
        } else {
          slotKeys.add(grp.primarySeat.key);
          grp.partnerSlots.forEach((s) => slotKeys.add(s.key));
        }
      }
      for (const agentId of store.getState().activeAgentIds) {
        const stKey = store.getState().agents[agentId]?.stationKey;
        if (stKey) {
          expect(slotKeys.has(stKey)).toBe(true);
        }
      }

      // Removing leaf (-1, 0) clears matching pickerTarget and relocates Agents cleanly
      store.actions.openRoomPicker(-1, 0, 'replace', 120, 140);
      store.actions.removeRoomAt(-1, 0);
      expect(store.getState().pickerTarget).toBeNull();
      expect(store.getState().rooms).toHaveLength(4);

      // Trigger last inspected Prop updates Prop state without throwing
      const prevLamp = store.getState().propState.lampOn;
      store.actions.handlePropClick('lamp');
      expect(store.getState().propState.lampOn).toBe(!prevLamp);
      store.actions.triggerInspectedProp();
      expect(store.getState().propState.lampOn).toBe(prevLamp);

      // Switching Squad during active Gate requires confirmation (Option 1A view-only); after settling, Squad switch restores pre-replay Loadouts atomically
      const preReplayMiroRole = store.getState().agentLoadouts.miro.role;
      store.actions.runScenarioPreset('factory_issue_4');
      expect(store.getState().factoryReplayActive).toBe(true);
      expect(store.getState().agentLoadouts.miro.role).toBe('strategist');

      store.actions.selectSidebarTeam('dev');
      expect(store.getState().pendingSquadSwitchId).toBe('dev');
      store.actions.confirmSquadSwitch();
      expect(store.getState().displayedSquadId).toBe('dev');
      expect(store.getState().teamId).toBe('mkt');
      expect(store.getState().pendingApprovalGate).not.toBeNull();

      // Cross-context approval MUST refuse until operator explicitly returns to the live Gate
      store.actions.approvePendingGate();
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(store.getState().displayedSquadId).toBe('dev');

      store.actions.returnToLive({ jumpToGate: true });
      expect(store.getState().displayedSquadId).toBe('mkt');
      store.actions.approvePendingGate();
      expect(store.getState().workflowRunStatus).toBe('completed');

      const teamCommits: Array<{
        teamId: string;
        factoryReplayActive: boolean;
        miroRole: string;
        toastVisible: boolean;
      }> = [];
      const unsub = store.subscribe(() => {
        const s = store.getState();
        teamCommits.push({
          teamId: s.teamId,
          factoryReplayActive: s.factoryReplayActive,
          miroRole: s.agentLoadouts.miro.role,
          toastVisible: s.toast.visible,
        });
      });

      store.actions.selectSidebarTeam('dev');
      unsub();

      expect(teamCommits[0]).toMatchObject({
        teamId: 'dev',
        factoryReplayActive: false,
        miroRole: preReplayMiroRole,
      });
      expect(store.getState().activeAgentIds).toContain('kai');
      expect(store.getState().camX).toBe(0);
      expect(store.getState().camY).toBe(18);
    } finally {
      store.dispose();
    }
  });

  it('frames portrait stage with splice preview bounds without mutating rooms and tracks post-movement follow camera', () => {
    const store = createWorkspaceStore({ autoAnimate: false, initialPreset: 'lshape' });

    try {
      const roomsBefore = store.getState().rooms.map((r) => ({ ...r }));
      store.actions.framePortraitStage({ width: 390, height: 736, detent: 'collapsed' });
      const normalZoom = store.getState().camZoom;
      const normalPanX = store.getState().camX;
      const normalPanY = store.getState().camY;

      store.actions.toggleSpliceMode(true);
      store.actions.framePortraitStage({ width: 390, height: 736, detent: 'collapsed' });
      const spliceZoom = store.getState().camZoom;

      // Snap candidates widen world bounds so splice zoom is strictly tighter than normal zoom, while rooms stay identical
      expect(spliceZoom).toBeLessThan(normalZoom);
      expect(
        spliceZoom !== normalZoom ||
          store.getState().camX !== normalPanX ||
          store.getState().camY !== normalPanY,
      ).toBe(true);
      expect(store.getState().rooms).toEqual(roomsBefore);

      // Follow camera reads post-movement Agent coordinates within the same stepSimulation tick
      store.actions.toggleSpliceMode(false);
      store.actions.selectAgent('ara');
      store.actions.toggleFollowSelectedAgent(true);
      store.actions.dispatchSelectedAgentTo('coffee');

      const preStepAra = store.getState().agents.ara;
      const preStepCamX = store.getState().camX;
      const preStepCamY = store.getState().camY;
      const dt = 0.2;
      const stillActive = store.stepSimulation(dt);
      expect(stillActive).toBe(true);

      const postStepAra = store.getState().agents.ara;
      expect(postStepAra.u !== preStepAra.u || postStepAra.v !== preStepAra.v).toBe(true);

      const center = getRoomsCenterUV(store.getState().rooms);
      const postPt = wPt(postStepAra.u, postStepAra.v, postStepAra.z || 0, center);
      const target = computeFollowAgentCamera(
        postPt,
        store.getState().camZoom,
        store.getState().stageViewportSize.width,
        store.getState().stageViewportSize.height,
        { topInsetPx: 8, bottomInsetPx: 52 },
      );
      const alpha = Math.min(1, Math.max(0.2, dt * 12));
      const expectedCamX = +(preStepCamX + (target.panX - preStepCamX) * alpha).toFixed(2);
      const expectedCamY = +(preStepCamY + (target.panY - preStepCamY) * alpha).toFixed(2);
      expect(store.getState().camX).toBe(expectedCamX);
      expect(store.getState().camY).toBe(expectedCamY);
    } finally {
      store.dispose();
    }
  });

  it('isolates two independent store instances including sequence IDs, timers, and RAF lifecycle on disposal', () => {
    vi.useFakeTimers();
    let rafSeq = 1;
    const activeRafs = new Map<number, FrameRequestCallback>();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = rafSeq++;
      activeRafs.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      activeRafs.delete(id);
    });

    let clockA = 10_000;
    let clockB = 50_000;
    const storeA = createWorkspaceStore({
      autoAnimate: true,
      now: () => clockA,
      initialPreset: 'quad',
    });
    const storeB = createWorkspaceStore({
      autoAnimate: true,
      now: () => clockB,
      initialPreset: 'lshape',
    });

    try {
      const aNotifications: number[] = [];
      const bNotifications: number[] = [];
      storeA.subscribe(() => aNotifications.push(storeA.getState().floatingFx.length));
      storeB.subscribe(() => bNotifications.push(storeB.getState().floatingFx.length));

      // Trigger FX, toast, relay, and walk in storeA and storeB independently
      storeA.actions.spawnAgentFloatingFx('ara', { icon: 'ui_sparkle', text: 'STORE A FX' });
      storeA.actions.triggerDossierRelay({ fromAgentId: 'ara', toAgentId: 'miro' });
      storeA.actions.dispatchSelectedAgentTo('coffee');

      storeB.actions.spawnAgentFloatingFx('ara', { icon: 'ui_sparkle', text: 'STORE B FX' });
      storeB.actions.triggerDossierRelay({ fromAgentId: 'ara', toAgentId: 'miro' });
      storeB.actions.dispatchSelectedAgentTo('coffee');

      // Per-instance sequence counters start identically at 1 without shared module state
      expect(storeA.getState().floatingFx[0].id).toBe(storeB.getState().floatingFx[0].id);
      expect(storeA.getState().activeDossierRelay?.id).toBe(storeB.getState().activeDossierRelay?.id);
      expect(storeA.getState().threadEntries[0].id).toBe(storeB.getState().threadEntries[0].id);
      expect(activeRafs.size).toBe(2);

      // Dispose storeA: cancels its RAF, timers, and listeners while leaving storeB intact
      aNotifications.length = 0;
      bNotifications.length = 0;
      storeA.dispose();
      expect(activeRafs.size).toBe(1);

      vi.advanceTimersByTime(3_000);
      expect(aNotifications).toEqual([]);
      expect(bNotifications.length).toBeGreaterThan(0);
      expect(storeB.getState().floatingFx).toHaveLength(0);
      expect(storeB.getState().toast.visible).toBe(false);

      clockB += 100;
      expect(storeB.stepSimulation(0.1, clockB)).toBe(true);
    } finally {
      storeA.dispose();
      storeB.dispose();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('routes injected fake AgentRuntimeAdapter requests, synchronous advanceByMs emissions, and ordered unsubscribe-before-dispose cleanup', () => {
    vi.useFakeTimers();
    let rafSeq = 1;
    const cancelledRafs: number[] = [];
    const scheduledRafs = new Map<number, FrameRequestCallback>();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = rafSeq++;
      scheduledRafs.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      cancelledRafs.push(id);
      scheduledRafs.delete(id);
    });

    const lifecycle: string[] = [];
    const startedRequests: RuntimeRunRequest[] = [];
    const resolvedGates: ApprovalGateResolution[] = [];
    const advanceCalls: number[] = [];
    let listener: ((ev: RuntimeEvent) => void) | null = null;
    let capturedListener: ((ev: RuntimeEvent) => void) | null = null;
    let shouldEmitGateOnAdvance = false;

    const fakeAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(fn) {
        lifecycle.push('subscribe');
        listener = fn;
        capturedListener = fn;
        return () => {
          lifecycle.push('unsubscribe');
          listener = null;
        };
      },
      startRun(req) {
        startedRequests.push(req);
        const runId = `fake_run_${startedRequests.length}`;
        listener?.({
          ts: '2026-12-03T10:00:00Z',
          runId,
          event: 'run.started',
          scenarioId: req.scenarioId,
          prompt: req.prompt,
          target: req.target,
          from: 'ara',
          agentId: 'ara',
          role: 'orchestrator',
          station: 'command',
          title: 'Fake Run Started',
          summary: 'Injected fake adapter started cleanly.',
        });
        return runId;
      },
      resolveApprovalGate(res) {
        resolvedGates.push(res);
      },
      advanceByMs(dtMs) {
        advanceCalls.push(dtMs);
        if (shouldEmitGateOnAdvance) {
          shouldEmitGateOnAdvance = false;
          listener?.({
            ts: '2026-12-03T10:00:02Z',
            runId: 'fake_run_1',
            event: 'hitl.requested',
            from: 'miro',
            to: 'owner',
            agentId: 'miro',
            role: 'creator',
            station: 'workstation',
            gateId: 'fake_gate_1',
            gateKind: 'pre_publish',
            qaVerified: true,
            interactiveGate: true,
            title: 'Fake Gate',
            summary: 'Paused at fake Approval Gate.',
            draftMarkdown: '### Fake Draft',
          });
        }
        return false;
      },
      flushNextStep() {
        return false;
      },
      dispose() {
        lifecycle.push('dispose');
      },
    };

    const store = createWorkspaceStore({
      autoAnimate: true,
      initialPreset: 'mega',
      adapter: fakeAdapter,
    });

    try {
      expect(lifecycle).toEqual(['subscribe']);

      // 1. submitCommandPrompt forwards prompt, mention, squad, loadouts, output number, outbox mode
      store.actions.setCommandMention('miro');
      store.actions.setCommandPrompt('Ship fake runtime check');
      store.actions.submitCommandPrompt();

      expect(startedRequests[0]).toMatchObject({
        prompt: 'Ship fake runtime check',
        target: 'miro',
        nextOutputNumber: 9,
        degradedOutboxFallback: false,
      });
      expect(startedRequests[0].activeAgentIds).toEqual(store.getState().activeAgentIds);

      // 2. Synchronous emission inside advanceByMs updates state immediately within the same stepSimulation tick
      shouldEmitGateOnAdvance = true;
      store.stepSimulation(0.2);
      expect(advanceCalls).toEqual([200]);
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(store.getState().pendingApprovalGate?.gateId).toBe('fake_gate_1');
      expect(store.getState().agents.miro.status).toBe('NEEDS YOU');

      // 3. Revision request + approve forward runId, gateId, decision, and feedback
      store.actions.requestApprovalRevisions('Tighten copy');
      store.actions.approvePendingGate();
      expect(resolvedGates).toEqual([
        {
          gateId: 'fake_gate_1',
          runId: 'fake_run_1',
          decision: 'revisions_requested',
          feedback: 'Tighten copy',
        },
        {
          gateId: 'fake_gate_1',
          runId: 'fake_run_1',
          decision: 'approved',
        },
      ]);

      // 4. Archived output revision forwards target author and prompt
      store.actions.requestOutputRevisions('output_8', 'Update August notes');
      expect(startedRequests[1]).toMatchObject({
        prompt: 'Update August notes',
        target: 'miro',
        nextOutputNumber: 9,
      });

      // 5. runScenarioPreset forwards scenarioId
      store.actions.runScenarioPreset('factory_issue_4');
      expect(startedRequests[2].scenarioId).toBe('factory_issue_4');

      // 6. Disposal detaches subscriber strictly before adapter.dispose and prevents post-disposal notifications
      const postDisposeCalls: number[] = [];
      store.subscribe(() => postDisposeCalls.push(1));
      store.actions.showToast({ kind: 'icon', icon: 'ui_sparkle' }, 'Pending toast');
      store.actions.spawnAgentFloatingFx('ara', { icon: 'ui_sparkle', text: 'PENDING FX' });

      store.dispose();
      postDisposeCalls.length = 0;
      expect(lifecycle).toEqual(['subscribe', 'unsubscribe', 'dispose']);
      expect(cancelledRafs.length).toBeGreaterThan(0);

      // Simulate external straggler event & timer ticks after dispose -> zero subscriber calls
      if (capturedListener) {
        (capturedListener as (ev: RuntimeEvent) => void)({
          ts: '2026-12-03T10:01:00Z',
          runId: 'straggler',
          event: 'run.started',
          title: 'Straggler',
        });
      }
      vi.advanceTimersByTime(5_000);
      expect(postDisposeCalls).toEqual([]);
    } finally {
      store.dispose();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('guarantees single archive increment on animated 60fps output relay, #23 27-entry fidelity, revisions, and Loadout restoration', () => {
    const store = createWorkspaceStore({
      autoAnimate: true,
      initialPreset: 'mega',
    });

    try {
      // 1. launch_campaign at 60fps: NEEDS YOU stays intact across in-flight Dossier relay; approval seals OUTPUT #9 ONCE
      store.actions.runScenarioPreset('launch_campaign');
      let awaitingFrames = 0;
      for (let i = 0; i < 400; i++) {
        store.stepSimulation(1 / 60);
        const st = store.getState();
        if (st.workflowRunStatus === 'awaiting_approval') {
          awaitingFrames += 1;
          expect(st.agents.miro.status).toBe('NEEDS YOU');
          expect(st.agents.miro.bubble).toBeNull();
          expect(
            st.floatingFx.some((fx) => fx.agentId === 'miro' && fx.text === 'DOSSIER RECEIVED'),
          ).toBe(false);
        }
      }
      expect(awaitingFrames).toBeGreaterThan(100);
      expect(store.getState().archivedOutputCount).toBe(8);

      store.actions.approvePendingGate();
      for (let i = 0; i < 250; i++) {
        store.stepSimulation(1 / 60);
        if (!store.getState().activeDossierRelay && store.getState().workflowRunStatus === 'completed') {
          break;
        }
      }
      // Runtime output.archived + animated output relay increments count ONCE (8 -> 9)
      expect(store.getState().archivedOutputCount).toBe(9);
      expect(store.getState().archivedOutputs[0].number).toBe(9);

      // Subsequent manual output relay increments once on landing (9 -> 10)
      store.actions.triggerDossierRelay({ fromAgentId: 'miro', kind: 'output' });
      expect(store.getState().archivedOutputCount).toBe(9);
      for (let i = 0; i < 200; i++) {
        store.stepSimulation(1 / 60);
        if (!store.getState().activeDossierRelay) break;
      }
      expect(store.getState().archivedOutputCount).toBe(10);

      // 2. #23 replay: exact 27 Thread entries + revision loop + pre-replay Loadout restoration via submitCommandPrompt
      const customLoadoutsBeforeReplay = store.getState().agentLoadouts.miro;
      store.actions.runScenarioPreset('factory_issue_23');
      expect(store.getState().factoryReplayActive).toBe(true);
      expect(store.getState().agentLoadouts.miro.role).toBe('strategist');

      for (let i = 0; i < 60; i++) {
        store.stepSimulation(0.2);
        if (store.getState().pendingApprovalGate) break;
      }
      expect(store.getState().pendingApprovalGate).not.toBeNull();
      store.actions.approvePendingGate();
      for (let i = 0; i < 80; i++) {
        store.stepSimulation(0.2);
        if (store.getState().workflowRunStatus === 'completed' && !store.getState().activeDossierRelay) {
          break;
        }
      }
      expect(store.getState().threadEntries).toHaveLength(27);

      // Under whole-Thread cast filtering, #23 excludes Zoe so selecting @Zoe during #23 is rejected.
      store.actions.setCommandMention('zoe');
      expect(store.getState().commandMention).not.toBe('zoe');

      // On #4 (where Zoe actually participates), targeting @Zoe and submitting a studio prompt
      // restores pre-replay Squad/Loadouts and pauses cleanly since @Zoe left on restore.
      store.actions.runScenarioPreset('factory_issue_4');
      for (let i = 0; i < 60; i++) {
        store.stepSimulation(0.2);
        if (selectDisplayedActiveAgentIds(store.getState()).includes('zoe')) break;
      }
      store.actions.setCommandMention('zoe');
      expect(store.getState().commandMention).toBe('zoe');
      store.actions.setCommandPrompt('Check replay-only Agent safety');
      store.actions.submitCommandPrompt();
      expect(store.getState().factoryReplayActive).toBe(false);
      expect(store.getState().agentLoadouts.miro).toEqual(customLoadoutsBeforeReplay);
      expect(store.getState().commandPrompt).toBe('Check replay-only Agent safety');
      expect(store.getState().toast.visible).toBe(true);
      expect(store.getState().toast.text).toContain('Zoe left after replay');

      // Re-run replay, target active non-replay-only Agent (@Ara), and submit -> preserves @Ara
      store.actions.runScenarioPreset('factory_issue_4');
      store.actions.setCommandMention('ara');
      store.actions.setCommandPrompt('Dispatch to @Ara after replay');
      store.actions.submitCommandPrompt();
      expect(store.getState().factoryReplayActive).toBe(false);
      expect(store.getState().selectedAgentId).toBe('ara');
      expect(store.getState().commandMention).toBe('ara');
      expect(store.getState().commandPrompt).toBe('');

      // Bi-directional selectAgent <-> setCommandMention sync + invalid rejection on idle unbound studio
      const idleStore = createWorkspaceStore({
        autoAnimate: false,
        initialPreset: 'mega',
      });
      try {
        idleStore.actions.toggleCommandPopover(true, 'agent');
        expect(idleStore.getState().commandPopoverKind).toBe('agent');
        idleStore.actions.setCommandMention('leo'); // rejected pre-mutation when inactive
        expect(idleStore.getState().commandPopoverKind).toBe('agent');
        expect(idleStore.getState().commandMention).toBe('squad');

        idleStore.actions.setCommandMention('miro');
        expect(idleStore.getState().selectedAgentId).toBe('miro');
        expect(idleStore.getState().commandMention).toBe('miro');
        expect(idleStore.getState().commandPopoverKind).toBeNull();

        idleStore.actions.selectAgent('luna');
        expect(idleStore.getState().selectedAgentId).toBe('luna');
        expect(idleStore.getState().commandMention).toBe('luna');

        idleStore.actions.setCommandMention('squad');
        expect(idleStore.getState().commandMention).toBe('squad');
        expect(idleStore.getState().selectedAgentId).toBe('luna');
        idleStore.actions.selectAgent('ara');
        expect(idleStore.getState().selectedAgentId).toBe('ara');
        expect(idleStore.getState().commandMention).toBe('squad');
      } finally {
        idleStore.dispose();
      }
    } finally {
      store.dispose();
    }
  });

  it('initializes frozen URL harness scenarios (?scenario=hitl|completed|factory4|factory2) cleanly', () => {
    const expected: Array<{ query: string; status: string; minOutputs: number; gateOwner: AgentId | null }> = [
      { query: '?freeze=1&scenario=hitl', status: 'awaiting_approval', minOutputs: 1, gateOwner: 'miro' },
      { query: '?freeze=1&preset=mega&scenario=completed', status: 'completed', minOutputs: 2, gateOwner: null },
      { query: '?freeze=1&preset=mega&scenario=factory4', status: 'awaiting_approval', minOutputs: 1, gateOwner: 'ara' },
      { query: '?freeze=1&preset=mega&scenario=factory2', status: 'awaiting_approval', minOutputs: 1, gateOwner: 'ara' },
    ];

    for (const tc of expected) {
      const s = createWorkspaceStore({ autoAnimate: false, harness: parseHarnessParams(tc.query) });
      try {
        expect(s.getState().workflowRunStatus).toBe(tc.status);
        expect(s.getState().archivedOutputs.length).toBeGreaterThanOrEqual(tc.minOutputs);
        expect(s.getState().pendingApprovalGate?.agentId ?? null).toBe(tc.gateOwner);
      } finally {
        s.dispose();
      }
    }
  });

  it('handles binary timeline close pause, ?dock initialization, thread tab opening, and zero adapter execution on chrome setters', () => {
    const startRun = vi.fn(() => 'run_spy_1');
    const resolveApprovalGate = vi.fn();
    const dispose = vi.fn();
    const spyAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe: () => () => {},
      startRun,
      resolveApprovalGate,
      dispose,
    };

    const dockRightStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?dock=right&thread=factory-14&freeze=1'),
      adapter: spyAdapter,
    });

    try {
      expect(dockRightStore.getState().timelineDockSide).toBe('right');
      expect(dockRightStore.getState().timelineOpen).toBe(false);

      dockRightStore.actions.setTimelineDockSide('bottom');
      dockRightStore.actions.setTimelineOpen(true);
      dockRightStore.actions.setTimelineView('outputs');
      dockRightStore.actions.setStageChromeInsets({
        topPx: 76,
        bottomPx: 248,
        leftPx: 0,
        rightPx: 12,
      });
      dockRightStore.actions.setTimelineOpen(false);

      expect(startRun).not.toHaveBeenCalled();
      expect(resolveApprovalGate).not.toHaveBeenCalled();

      dockRightStore.actions.setTimelineDockSide('right');
      const threadEntries =
        dockRightStore.getState().threadsById['factory-14']?.entries ?? [];
      expect(threadEntries.length).toBeGreaterThan(0);
      dockRightStore.actions.startThreadReplay(threadEntries[0].id);
      expect(dockRightStore.getState().timelineOpen).toBe(true);
      expect(dockRightStore.getState().timelineDockSide).toBe('right');
      expect(dockRightStore.getState().timelineView).toBe('timeline');

      const activeCursor = dockRightStore.getState().replaySession?.progress ?? 0;
      const activePlayhead = dockRightStore.getState().replaySession?.playheadSimMs ?? 0;
      dockRightStore.actions.setTimelineOpen(false);
      expect(dockRightStore.getState().timelineOpen).toBe(false);
      expect(dockRightStore.getState().replaySession?.paused).toBe(true);
      expect(dockRightStore.getState().replaySession?.progress).toBe(activeCursor);
      expect(dockRightStore.getState().replaySession?.playheadSimMs).toBe(activePlayhead);

      dockRightStore.actions.setDesktopInspectorTab('thread');
      expect(dockRightStore.getState().timelineOpen).toBe(true);
      expect(dockRightStore.getState().timelineView).toBe('timeline');
      expect(dockRightStore.getState().desktopInspectorTab).toBe('thread');
    } finally {
      dockRightStore.dispose();
    }
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('forbids invalid pod_cmd tokens and raw RoomKind type assertions across non-test src/', () => {
    const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(abs);
          continue;
        }
        if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
          files.push(abs);
        }
      }
    };
    walk(srcRoot);

    for (const absPath of files) {
      const content = fs.readFileSync(absPath, 'utf8');
      expect(content, `${absPath} must not reference pod_cmd`).not.toContain('pod_cmd');
      expect(content, `${absPath} must not cast as RoomKind`).not.toMatch(/\bas\s+RoomKind\b/);
    }
  });
});
