import {
  buildReplayRouteLabels,
  clampUnitProgress,
  computeReplayWallDurationMs,
  deriveThreadParticipantCast,
  evaluateChoreographyAtProgress,
  getChronologicalReplayableEntries,
  isEntryReplayable,
  normalizeReplayDurationAt3x,
  projectCastFilteredSnapshot,
} from '../../engine/choreography';
import { getRoomsCenterUV, wPt } from '../../engine/isometric';
import { computeFollowAgentCamera } from '../../engine/portraitFraming';
import type {
  AgentId,
  ArchivedOutputEntry,
  CameraPose,
  ChoreographyAct,
  MobileAgentSubTab,
  MobileTabId,
  OutputKind,
  PendingApprovalGate,
  PendingLiveGateAlert,
  ReplayMode,
  ReplaySpeed,
  RuntimeEvent,
  SheetDetent,
  StageWorldSnapshot,
  StudioThread,
  ThreadEntry,
} from '../../engine/types';
import {
  resolveOutputSquadId,
  selectDisplayedArchivedOutputs,
  selectDisplayedThread,
  selectDisplayedThreadEntries,
  selectHasBackgroundGate,
  selectIsViewingAuthoritativeLiveRun,
} from './threadSlice';
import type { StateAccess, WorkspaceState } from './types';

export interface ReplaySliceDeps {
  stateAccess: StateAccess;
  ensureAnimationLoop: () => void;
}

interface EnterGlideState {
  active: boolean;
  elapsedMs: number;
  durationMs: number;
  from: CameraPose;
  to: CameraPose;
}

interface ExitGlideState {
  active: boolean;
  elapsedMs: number;
  durationMs: number;
  from: CameraPose;
}

interface MobileNavBookmark {
  tab: MobileTabId;
  subTab: MobileAgentSubTab;
  detent: SheetDetent;
}

function shouldSnapTransitions(state: WorkspaceState): boolean {
  if (state.freeze) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }
  return false;
}

function resolveViewportMode(state: WorkspaceState): 'desktop' | 'mobile' {
  return state.stageViewportSize.width < 768 ? 'mobile' : 'desktop';
}

function computeSourceElapsedMs(
  sourceDurationMs: number | null | undefined,
  progress: number,
): number | null {
  if (
    typeof sourceDurationMs !== 'number' ||
    !Number.isFinite(sourceDurationMs) ||
    sourceDurationMs <= 0
  ) {
    return null;
  }
  return Math.round(sourceDurationMs * clampUnitProgress(progress));
}

function lerpCamera(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const clamped = clampUnitProgress(t);
  return {
    camX: +(from.camX + (to.camX - from.camX) * clamped).toFixed(2),
    camY: +(from.camY + (to.camY - from.camY) * clamped).toFixed(2),
    camZoom: +(from.camZoom + (to.camZoom - from.camZoom) * clamped).toFixed(4),
  };
}

function findThreadEntryRecord(
  state: WorkspaceState,
  entryId: string,
): { entry: ThreadEntry; runId: string | null; thread: StudioThread | null } | null {
  if (!entryId) return null;
  const displayedThread = selectDisplayedThread(state);
  if (displayedThread) {
    const displayedHit = displayedThread.entries.find((item) => item.id === entryId);
    if (displayedHit) {
      return { entry: displayedHit, runId: displayedThread.threadId, thread: displayedThread };
    }
  }
  const activeHit = state.threadEntries.find((item) => item.id === entryId);
  if (activeHit) {
    const runId = state.activeRunId ?? activeHit.runId;
    return {
      entry: activeHit,
      runId,
      thread: runId ? (state.threadsById[runId] ?? null) : null,
    };
  }
  for (const thread of Object.values(state.threadsById)) {
    const hit = thread.entries.find((item) => item.id === entryId);
    if (hit) {
      return { entry: hit, runId: thread.threadId, thread };
    }
  }
  for (const [runId, entries] of Object.entries(state.retainedThreadsByRun)) {
    const hit = entries.find((item) => item.id === entryId);
    if (hit) {
      return { entry: hit, runId, thread: state.threadsById[runId] ?? null };
    }
  }
  return null;
}

function getEntriesAndThreadForReplay(
  state: WorkspaceState,
  threadIdHint?: string,
): { threadId: string; thread: StudioThread | null; entries: ThreadEntry[] } {
  const hintThread = threadIdHint ? state.threadsById[threadIdHint] ?? null : null;
  const displayed = hintThread ?? selectDisplayedThread(state);
  if (displayed) {
    return {
      threadId: displayed.threadId,
      thread: displayed,
      entries: displayed.entries,
    };
  }
  const entries = selectDisplayedThreadEntries(state);
  return {
    threadId: state.displayedThreadId ?? state.activeRunId ?? 'live',
    thread: null,
    entries,
  };
}

function computeAgentFocusPatch(
  agentId: AgentId,
  state: WorkspaceState,
): Partial<WorkspaceState> {
  const ag = state.agents[agentId];
  if (!ag) {
    return {};
  }
  const center = getRoomsCenterUV(state.rooms);
  const pt = wPt(ag.u, ag.v, ag.z || 0, center);
  const frame = computeFollowAgentCamera(
    pt,
    state.camZoom,
    state.stageViewportSize.width,
    state.stageViewportSize.height,
    resolveViewportMode(state) === 'mobile'
      ? { topInsetPx: 8, bottomInsetPx: 52 }
      : { topInsetPx: 68, bottomInsetPx: 64 },
  );
  return {
    camX: frame.panX,
    camY: frame.panY,
    camZoom: frame.zoom,
  };
}

export function createReplaySlice({
  stateAccess,
  ensureAnimationLoop,
}: ReplaySliceDeps) {
  let sourceSnapshot: StageWorldSnapshot | null = null;
  let sourceActs: readonly ChoreographyAct[] = [];
  let base3xDurationMs = 3000;
  let elapsedWallMs = 0;
  let enterGlide: EnterGlideState | null = null;
  let exitGlide: ExitGlideState | null = null;
  let mobileNavBookmark: MobileNavBookmark | null = null;

  function beginReplaySession(opts: {
    entryId: string;
    threadId: string;
    turnIndex: number;
    totalTurns: number;
    mode?: ReplayMode;
    speed?: ReplaySpeed;
    initialProgress?: number;
    initialElapsedCarryMs?: number;
    snapshot: StageWorldSnapshot;
    castIds: readonly AgentId[];
    acts: readonly ChoreographyAct[];
    sourceDurationMs?: number;
    sourceOutputKind?: OutputKind;
    actorLabel: string;
    targetLabel?: string;
    preserveMobileNav?: boolean;
    paused?: boolean;
  }) {
    const state = stateAccess.getState();
    const filteredSnapshot = projectCastFilteredSnapshot(opts.snapshot, opts.castIds);
    sourceSnapshot = filteredSnapshot;
    sourceActs = opts.acts;
    base3xDurationMs = normalizeReplayDurationAt3x(opts.sourceDurationMs);
    const speed: ReplaySpeed = opts.speed ?? state.replaySession?.speed ?? 3;
    const mode: ReplayMode = opts.mode ?? state.replaySession?.mode ?? 'flow';
    const wallDur = computeReplayWallDurationMs(base3xDurationMs, speed);
    const initProgress = clampUnitProgress(opts.initialProgress ?? 0);
    elapsedWallMs =
      opts.initialElapsedCarryMs !== undefined
        ? Math.min(wallDur * 0.15, Math.max(0, opts.initialElapsedCarryMs))
        : initProgress * wallDur;
    exitGlide = null;

    const evaluated = evaluateChoreographyAtProgress(sourceSnapshot, sourceActs, initProgress, {
      isReplay: true,
      viewportSize: state.stageViewportSize,
      viewportMode: resolveViewportMode(state),
    });
    const projectedWorkingStage = projectCastFilteredSnapshot(evaluated.workingStage, opts.castIds);

    const liveBookmark: CameraPose = state.replaySession
      ? { ...state.replaySession.liveCameraBookmark }
      : { camX: state.camX, camY: state.camY, camZoom: state.camZoom };

    const startCamera: CameraPose = state.replaySession
      ? { ...state.replaySession.workingStage.camera }
      : state.displayedCamera
        ? { ...state.displayedCamera }
        : state.exitDisplayCamera
          ? { ...state.exitDisplayCamera }
          : { ...liveBookmark };

    const snapTransitions = shouldSnapTransitions(state);
    let sessionEnterGlide: {
      from: CameraPose;
      to: CameraPose;
      elapsedMs: number;
      durationMs: number;
    } | null = null;
    if (!snapTransitions) {
      enterGlide = {
        active: true,
        elapsedMs: 0,
        durationMs: state.replaySession ? 280 : 420,
        from: startCamera,
        to: { ...evaluated.focusCamera },
      };
      sessionEnterGlide = {
        from: { ...startCamera },
        to: { ...evaluated.focusCamera },
        elapsedMs: 0,
        durationMs: enterGlide.durationMs,
      };
      projectedWorkingStage.camera = startCamera;
    } else {
      enterGlide = null;
      projectedWorkingStage.camera = { ...evaluated.focusCamera };
    }

    if (
      !state.replaySession &&
      !mobileNavBookmark &&
      (state.sheetDetent !== 'collapsed' || state.mobileTab !== 'stage')
    ) {
      mobileNavBookmark = {
        tab: state.mobileTab,
        subTab: state.mobileAgentSubTab,
        detent: state.sheetDetent,
      };
    }

    const pendingLiveGateAlert: PendingLiveGateAlert | null = state.pendingApprovalGate
      ? {
          runId: state.pendingApprovalGate.runId,
          gateId: state.pendingApprovalGate.gateId,
          label: 'Needs Approval',
        }
      : null;

    const validatedSourceDuration =
      typeof opts.sourceDurationMs === 'number' &&
      Number.isFinite(opts.sourceDurationMs) &&
      opts.sourceDurationMs >= 0
        ? opts.sourceDurationMs
        : undefined;

    const effectiveProgress = clampUnitProgress(elapsedWallMs / Math.max(1, wallDur));
    const isPaused = opts.paused ?? false;

    stateAccess.commit({
      replaySession: {
        entryId: opts.entryId,
        threadId: opts.threadId,
        mode,
        turnIndex: opts.turnIndex,
        totalTurns: opts.totalTurns,
        speed,
        progress: effectiveProgress,
        paused: isPaused,
        workingStage: projectedWorkingStage,
        liveCameraBookmark: liveBookmark,
        enterGlide: sessionEnterGlide,
        pendingHoldMs: 0,
        unseenLiveEvents: state.replaySession?.unseenLiveEvents ?? 0,
        pendingLiveGateAlert,
        actorLabel: opts.actorLabel,
        targetLabel: opts.targetLabel,
        sourceElapsedMs: computeSourceElapsedMs(validatedSourceDuration ?? null, effectiveProgress),
        sourceDurationMs: validatedSourceDuration ?? null,
        sourceOutputKind: opts.sourceOutputKind,
      },
      displayedThreadId: opts.threadId,
      lastReplayFocusEntryId: opts.entryId,
      exitDisplayCamera: null,
      ...(opts.preserveMobileNav
        ? {}
        : {
            mobileTab: 'stage' as const,
            sheetDetent: 'collapsed' as const,
          }),
      commandPopoverKind: null,
      pickerTarget: null,
    });
    if (!isPaused || Boolean(enterGlide?.active)) {
      ensureAnimationLoop();
    }
  }

  function clearReplaySources() {
    sourceSnapshot = null;
    sourceActs = [];
    enterGlide = null;
  }

  function findThreadEntryForArchivedOutput(
    state: WorkspaceState,
    output: ArchivedOutputEntry,
  ): ThreadEntry | null {
    const targetThreadId = output.threadId ?? output.sourceRunId;
    if (!targetThreadId) {
      return null;
    }
    const threadEntries =
      state.threadsById[targetThreadId]?.entries ??
      (targetThreadId === state.activeRunId
        ? state.threadEntries
        : state.retainedThreadsByRun[targetThreadId]);
    if (!threadEntries || threadEntries.length === 0) {
      return null;
    }

    if (output.sourceThreadEntryId) {
      const exactEntry = threadEntries.find((e) => e.id === output.sourceThreadEntryId);
      if (exactEntry) return exactEntry;
    }
    if (output.sourceEventId) {
      const eventMatch = threadEntries.find(
        (e) => e.eventId === output.sourceEventId,
      );
      if (eventMatch) return eventMatch;
    }

    const revEntries = [...threadEntries].reverse();
    const titleMatched = revEntries.find(
      (e) =>
        e.eventType === 'output.archived' &&
        (e.title.includes(`#${output.number}`) || e.title === output.title),
    );
    return (
      titleMatched ??
      revEntries.find((e) => e.eventType === 'output.archived') ??
      revEntries[0] ??
      null
    );
  }

  function startReplayForEntryInThread(
    entry: ThreadEntry,
    threadId: string,
    chronological: readonly ThreadEntry[],
    castIds: readonly AgentId[],
    extra?: {
      mode?: ReplayMode;
      speed?: ReplaySpeed;
      carryMs?: number;
      preserveMobileNav?: boolean;
      paused?: boolean;
    },
  ) {
    if (!isEntryReplayable(entry) || !entry.snapshotBefore) return;
    const acts = entry.actScript ?? [];
    const labels = buildReplayRouteLabels(acts, {
      fromAgentId: entry.fromAgentId,
      toAgentId: entry.toAgentId,
      title: entry.title,
    });
    const turnIdx = Math.max(0, chronological.findIndex((e) => e.id === entry.id));
    beginReplaySession({
      entryId: entry.id,
      threadId,
      turnIndex: turnIdx,
      totalTurns: Math.max(1, chronological.length),
      mode: extra?.mode,
      speed: extra?.speed,
      initialElapsedCarryMs: extra?.carryMs,
      snapshot: entry.snapshotBefore,
      castIds: castIds.length > 0 ? castIds : entry.snapshotBefore.activeAgentIds,
      acts,
      sourceDurationMs: entry.durationMs,
      sourceOutputKind: entry.outputKind,
      actorLabel: labels.actorLabel,
      targetLabel: labels.targetLabel,
      preserveMobileNav: extra?.preserveMobileNav,
      paused: extra?.paused,
    });
  }

  const actions = {
    startThreadReplay(entryId: string) {
      const state = stateAccess.getState();
      const found = findThreadEntryRecord(state, entryId);
      if (!found) return;
      const { entry, runId, thread } = found;
      if (!isEntryReplayable(entry) || !entry.snapshotBefore) {
        return;
      }

      const entries =
        thread?.entries ??
        (runId ? state.retainedThreadsByRun[runId] : undefined) ??
        state.threadEntries;
      const chronological = getChronologicalReplayableEntries(entries);
      const derivedCast = deriveThreadParticipantCast(entries);
      const castIds =
        thread && thread.participantAgentIds.length > 0
          ? thread.participantAgentIds
          : derivedCast.length > 0
            ? derivedCast
            : entry.snapshotBefore.activeAgentIds;

      startReplayForEntryInThread(entry, thread?.threadId ?? runId ?? 'live', chronological, castIds);
    },

    startOutputSealingReplay(outputId: string) {
      const state = stateAccess.getState();
      const displayedOutputs = selectDisplayedArchivedOutputs(state);
      const output =
        displayedOutputs.find((o) => o.id === outputId) ??
        state.archivedOutputs.find((o) => o.id === outputId) ??
        Object.values(state.threadsById)
          .flatMap((t) => t.archivedOutputs)
          .find((o) => o.id === outputId);
      if (
        !output ||
        !output.snapshotBeforeSeal ||
        !output.sealingActScript ||
        output.sealingActScript.length === 0
      ) {
        return;
      }

      const sourceEntry = findThreadEntryForArchivedOutput(state, output);
      const threadId = output.threadId ?? output.sourceRunId ?? state.displayedThreadId ?? 'live';
      const { entries, thread } = getEntriesAndThreadForReplay(state, threadId);
      const chronological = getChronologicalReplayableEntries(entries);
      const turnIndex = sourceEntry
        ? Math.max(0, chronological.findIndex((e) => e.id === sourceEntry.id))
        : Math.max(0, chronological.length - 1);
      const derivedCast = deriveThreadParticipantCast(entries);
      const castIds =
        thread && thread.participantAgentIds.length > 0
          ? thread.participantAgentIds
          : derivedCast.length > 0
            ? derivedCast
            : output.snapshotBeforeSeal.activeAgentIds;

      const labels = buildReplayRouteLabels(output.sealingActScript, {
        fromAgentId: output.authorId,
        outputNumber: output.number,
        destinationLabel: output.destinationLabel,
        title: output.title,
      });

      beginReplaySession({
        entryId: sourceEntry?.id ?? `output_seal:${output.id}`,
        threadId,
        turnIndex,
        totalTurns: Math.max(1, chronological.length),
        mode: 'single',
        snapshot: output.snapshotBeforeSeal,
        castIds,
        acts: output.sealingActScript,
        sourceDurationMs: sourceEntry?.durationMs,
        sourceOutputKind: output.outputKind ?? sourceEntry?.outputKind,
        actorLabel: labels.actorLabel,
        targetLabel: labels.targetLabel,
      });
    },

    setReplayMode(mode: ReplayMode) {
      if (mode !== 'flow' && mode !== 'single' && mode !== 'loop') return;
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs || rs.mode === mode) return;
      stateAccess.commit({
        replaySession: {
          ...rs,
          mode,
        },
      });
    },

    previousReplayTurn() {
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs) return;
      const { thread, entries } = getEntriesAndThreadForReplay(state, rs.threadId);
      const chronological = getChronologicalReplayableEntries(entries);
      if (chronological.length === 0) return;
      const currentIdx = chronological.findIndex((e) => e.id === rs.entryId);
      const resolvedIdx = currentIdx >= 0 ? currentIdx : rs.turnIndex;
      if (resolvedIdx <= 0) return;
      const prevEntry = chronological[resolvedIdx - 1];
      const derivedCast = deriveThreadParticipantCast(entries);
      const castIds =
        thread && thread.participantAgentIds.length > 0
          ? thread.participantAgentIds
          : derivedCast.length > 0
            ? derivedCast
            : rs.workingStage.activeAgentIds;
      startReplayForEntryInThread(prevEntry, rs.threadId, chronological, castIds, {
        mode: rs.mode,
        speed: rs.speed,
        preserveMobileNav: true,
        paused: rs.paused,
      });
    },

    nextReplayTurn() {
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs) return;
      const { thread, entries } = getEntriesAndThreadForReplay(state, rs.threadId);
      const chronological = getChronologicalReplayableEntries(entries);
      if (chronological.length === 0) return;
      const currentIdx = chronological.findIndex((e) => e.id === rs.entryId);
      const resolvedIdx = currentIdx >= 0 ? currentIdx : rs.turnIndex;
      if (resolvedIdx >= chronological.length - 1) return;
      const nextEntry = chronological[resolvedIdx + 1];
      const derivedCast = deriveThreadParticipantCast(entries);
      const castIds =
        thread && thread.participantAgentIds.length > 0
          ? thread.participantAgentIds
          : derivedCast.length > 0
            ? derivedCast
            : rs.workingStage.activeAgentIds;
      startReplayForEntryInThread(nextEntry, rs.threadId, chronological, castIds, {
        mode: rs.mode,
        speed: rs.speed,
        preserveMobileNav: true,
        paused: rs.paused,
      });
    },

    seekReplay(progress: number) {
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs || !sourceSnapshot || typeof progress !== 'number' || !Number.isFinite(progress)) {
        return;
      }

      const clamped = clampUnitProgress(progress);
      const wallDur = computeReplayWallDurationMs(base3xDurationMs, rs.speed);
      elapsedWallMs = clamped * wallDur;

      const evaluated = evaluateChoreographyAtProgress(sourceSnapshot, sourceActs, clamped, {
        isReplay: true,
        viewportSize: state.stageViewportSize,
        viewportMode: resolveViewportMode(state),
      });

      if (enterGlide?.active) {
        enterGlide.to = { ...evaluated.focusCamera };
        const gT = clampUnitProgress(enterGlide.elapsedMs / enterGlide.durationMs);
        evaluated.workingStage.camera = lerpCamera(
          enterGlide.from,
          enterGlide.to,
          1 - Math.pow(1 - gT, 3),
        );
      }

      stateAccess.commit({
        replaySession: {
          ...rs,
          progress: clamped,
          paused: clamped >= 1 ? true : rs.paused,
          sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, clamped),
          workingStage: evaluated.workingStage,
        },
      });
    },

    setReplaySpeed(speed: ReplaySpeed) {
      if (speed !== 2 && speed !== 3 && speed !== 4) {
        return;
      }
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs || rs.speed === speed) {
        return;
      }

      const nextWallDur = computeReplayWallDurationMs(base3xDurationMs, speed);
      elapsedWallMs = rs.progress * nextWallDur;

      stateAccess.commit({
        replaySession: {
          ...rs,
          speed,
        },
      });
    },

    toggleReplayPlayback() {
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs || !sourceSnapshot) {
        return;
      }

      if (rs.progress >= 1) {
        elapsedWallMs = 0;
        const evaluated = evaluateChoreographyAtProgress(sourceSnapshot, sourceActs, 0, {
          isReplay: true,
          viewportSize: state.stageViewportSize,
          viewportMode: resolveViewportMode(state),
        });
        stateAccess.commit({
          replaySession: {
            ...rs,
            progress: 0,
            paused: false,
            sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, 0),
            workingStage: evaluated.workingStage,
          },
        });
        ensureAnimationLoop();
        return;
      }

      const nextPaused = !rs.paused;
      stateAccess.commit({
        replaySession: {
          ...rs,
          paused: nextPaused,
        },
      });
      if (!nextPaused) {
        ensureAnimationLoop();
      }
    },

    restartReplay() {
      const state = stateAccess.getState();
      const rs = state.replaySession;
      if (!rs || !sourceSnapshot) {
        return;
      }

      elapsedWallMs = 0;
      const evaluated = evaluateChoreographyAtProgress(sourceSnapshot, sourceActs, 0, {
        isReplay: true,
        viewportSize: state.stageViewportSize,
        viewportMode: resolveViewportMode(state),
      });

      stateAccess.commit({
        replaySession: {
          ...rs,
          progress: 0,
          paused: false,
          sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, 0),
          workingStage: evaluated.workingStage,
        },
      });
      ensureAnimationLoop();
    },

    returnToLive(opts?: { jumpToGate?: boolean }) {
      const state = stateAccess.getState();
      const rs = state.replaySession;
      const isAuthoritativeLive = selectIsViewingAuthoritativeLiveRun(state);
      const hasBackgroundGate = selectHasBackgroundGate(state);
      if (!rs && isAuthoritativeLive && !(opts?.jumpToGate && hasBackgroundGate)) {
        return;
      }

      const lastReplayCam = rs ? { ...rs.workingStage.camera } : null;
      clearReplaySources();

      const validLiveOutputId =
        state.selectedOutputId &&
        state.archivedOutputs.some(
          (o) =>
            o.id === state.selectedOutputId && resolveOutputSquadId(state, o) === state.teamId,
        )
          ? state.selectedOutputId
          : (state.archivedOutputs.find((o) => resolveOutputSquadId(state, o) === state.teamId)
              ?.id ?? null);

      const jumpGate = Boolean(opts?.jumpToGate && state.pendingApprovalGate);
      if (jumpGate && state.pendingApprovalGate) {
        const gateAgent = state.pendingApprovalGate.agentId;
        exitGlide = null;
        mobileNavBookmark = null;
        const focusPatch = state.agents[gateAgent]
          ? computeAgentFocusPatch(gateAgent, state)
          : {};
        const nextSheetDetent: SheetDetent =
          state.sheetDetent === 'full' ? 'full' : 'half';

        stateAccess.commit({
          replaySession: null,
          displayedSquadId: state.teamId,
          displayedThreadId: state.activeLiveThreadId,
          viewedThreadRunId: null,
          pendingSquadSwitchId: null,
          displayedCamera: null,
          lastReplayFocusEntryId: null,
          exitDisplayCamera: null,
          selectedAgentId: gateAgent,
          displayedSelectedAgentId: gateAgent,
          inspectorMode: 'agent',
          spliceMode: false,
          inspectorOpen: true,
          desktopInspectorTab: 'outputs',
          mobileTab: 'agent',
          mobileAgentSubTab: 'outputs',
          sheetDetent: nextSheetDetent,
          commandPopoverKind: null,
          selectedOutputId: validLiveOutputId,
          ...focusPatch,
        });
        return;
      }

      if (!rs && !isAuthoritativeLive) {
        stateAccess.commit({
          displayedSquadId: state.teamId,
          displayedThreadId: state.activeLiveThreadId,
          viewedThreadRunId: null,
          pendingSquadSwitchId: null,
          displayedCamera: null,
          lastReplayFocusEntryId: null,
          commandPopoverKind: null,
          selectedOutputId: validLiveOutputId,
        });
        return;
      }

      const restoreNav =
        mobileNavBookmark && state.sheetDetent === 'collapsed'
          ? mobileNavBookmark
          : null;
      mobileNavBookmark = null;

      const snapTransitions = shouldSnapTransitions(state);
      let initialExitCam: CameraPose | null = null;
      if (!snapTransitions && lastReplayCam) {
        exitGlide = {
          active: true,
          elapsedMs: 0,
          durationMs: 360,
          from: lastReplayCam,
        };
        initialExitCam = lastReplayCam;
      } else {
        exitGlide = null;
      }

      stateAccess.commit({
        replaySession: null,
        lastReplayFocusEntryId: null,
        exitDisplayCamera: initialExitCam,
        ...(restoreNav
          ? {
              mobileTab: restoreNav.tab,
              mobileAgentSubTab: restoreNav.subTab,
              sheetDetent: restoreNav.detent,
            }
          : {}),
      });

      if (exitGlide) {
        ensureAnimationLoop();
      }
    },

    focusLiveThreadEntry(entryId: string) {
      const state = stateAccess.getState();
      const found = findThreadEntryRecord(state, entryId);
      if (!found) {
        return;
      }

      const { entry, runId } = found;
      let targetAgent: AgentId = state.selectedAgentId;
      if (entry.toAgentId && state.agents[entry.toAgentId]) {
        targetAgent = entry.toAgentId;
      } else if (entry.fromAgentId && state.agents[entry.fromAgentId]) {
        targetAgent = entry.fromAgentId;
      }

      const hasAgent = Boolean(state.agents[targetAgent]);
      if (!hasAgent && !state.replaySession && entry.id === state.highlightedThreadEntryId) {
        return;
      }

      if (state.replaySession) {
        clearReplaySources();
      }
      exitGlide = null;
      mobileNavBookmark = null;

      const camPatch = hasAgent ? computeAgentFocusPatch(targetAgent, state) : {};
      stateAccess.commit({
        replaySession: null,
        exitDisplayCamera: null,
        selectedAgentId: targetAgent,
        inspectorMode: 'agent',
        highlightedThreadEntryId: entry.id,
        viewedThreadRunId:
          runId && state.activeRunId && runId !== state.activeRunId ? runId : null,
        ...camPatch,
      });
    },

    viewOutputRunInThread(outputId: string) {
      const state = stateAccess.getState();
      const output =
        selectDisplayedArchivedOutputs(state).find((o) => o.id === outputId) ??
        state.archivedOutputs.find((o) => o.id === outputId) ??
        Object.values(state.threadsById)
          .flatMap((t) => t.archivedOutputs)
          .find((o) => o.id === outputId);
      if (!output || (!output.sourceRunId && !output.threadId)) {
        return;
      }

      const targetThreadId = output.threadId ?? output.sourceRunId!;
      const targetThread = state.threadsById[targetThreadId] ?? null;
      const matchedEntry = findThreadEntryForArchivedOutput(state, output);
      if (!matchedEntry) {
        return;
      }

      if (state.replaySession) {
        clearReplaySources();
      }
      exitGlide = null;
      mobileNavBookmark = null;

      stateAccess.commit({
        replaySession: null,
        exitDisplayCamera: null,
        viewedThreadRunId: targetThreadId,
        ...(targetThread
          ? {
              displayedSquadId: targetThread.squadId,
              displayedThreadId: targetThread.threadId,
              lastViewedThreadBySquad: {
                ...state.lastViewedThreadBySquad,
                [targetThread.squadId]: targetThread.threadId,
              },
            }
          : {}),
        highlightedThreadEntryId: matchedEntry.id,
        lastReplayFocusEntryId: matchedEntry.id,
        inspectorOpen: true,
        desktopInspectorTab: 'thread',
        mobileTab: 'agent',
        mobileAgentSubTab: 'thread',
        sheetDetent: state.sheetDetent === 'full' ? 'full' : 'half',
        commandPopoverKind: null,
      });
    },
  };

  function onLiveEventAccepted(_event: RuntimeEvent) {
    const state = stateAccess.getState();
    const rs = state.replaySession;
    if (!rs) return;
    stateAccess.commit({
      replaySession: {
        ...rs,
        unseenLiveEvents: rs.unseenLiveEvents + 1,
      },
    });
  }

  function onLiveGateUpdated(gate: PendingApprovalGate | null) {
    const state = stateAccess.getState();
    const rs = state.replaySession;
    if (!rs) return;
    const nextAlert = gate
      ? {
          runId: gate.runId,
          gateId: gate.gateId,
          label: 'Needs Approval',
        }
      : null;
    if (
      rs.pendingLiveGateAlert?.runId === nextAlert?.runId &&
      rs.pendingLiveGateAlert?.gateId === nextAlert?.gateId
    ) {
      return;
    }
    stateAccess.commit({
      replaySession: {
        ...rs,
        pendingLiveGateAlert: nextAlert,
      },
    });
  }

  function onLiveCameraManualMove() {
    exitGlide = null;
    if (stateAccess.getState().exitDisplayCamera !== null) {
      stateAccess.commit({ exitDisplayCamera: null });
    }
  }

  function forceReplayFrozenProgress(progress: number) {
    const state = stateAccess.getState();
    const rs = state.replaySession;
    if (!rs || !sourceSnapshot) return;
    enterGlide = null;
    exitGlide = null;
    const clamped = clampUnitProgress(progress);
    const wallDur = computeReplayWallDurationMs(base3xDurationMs, rs.speed);
    elapsedWallMs = clamped * wallDur;
    const evaluated = evaluateChoreographyAtProgress(sourceSnapshot, sourceActs, clamped, {
      isReplay: true,
      viewportSize: state.stageViewportSize,
      viewportMode: resolveViewportMode(state),
    });
    stateAccess.commit({
      replaySession: {
        ...rs,
        progress: clamped,
        paused: true,
        enterGlide: null,
        sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, clamped),
        workingStage: projectCastFilteredSnapshot(
          evaluated.workingStage,
          rs.workingStage.activeAgentIds,
        ),
      },
      exitDisplayCamera: null,
    });
  }

  function stepReplayFrame(dtSec: number): {
    patch: Partial<WorkspaceState>;
    anyReplayActive: boolean;
  } {
    const state = stateAccess.getState();
    const dtMs = Math.max(0, dtSec * 1000);

    if (exitGlide?.active) {
      exitGlide.elapsedMs += dtMs;
      const t = clampUnitProgress(exitGlide.elapsedMs / exitGlide.durationMs);
      if (t >= 1) {
        exitGlide = null;
        return {
          patch: { exitDisplayCamera: null },
          anyReplayActive: false,
        };
      }
      const spring = 1 - Math.exp(-6.8 * t) * Math.cos(t * Math.PI * 0.9);
      const liveCam: CameraPose = {
        camX: state.camX,
        camY: state.camY,
        camZoom: state.camZoom,
      };
      return {
        patch: {
          exitDisplayCamera: lerpCamera(exitGlide.from, liveCam, Math.min(1, spring)),
        },
        anyReplayActive: true,
      };
    }

    const rs = state.replaySession;
    if (!rs || !sourceSnapshot) {
      return { patch: {}, anyReplayActive: false };
    }

    let nextProgress = rs.progress;
    let nextPaused = rs.paused;
    let nextWorkingStage = rs.workingStage;
    let nextSessionEnterGlide = rs.enterGlide ?? null;
    let mutated = false;

    if (!rs.paused && rs.progress < 1) {
      const wallDur = computeReplayWallDurationMs(base3xDurationMs, rs.speed);
      const nextWallMs = elapsedWallMs + dtMs;

      if (nextWallMs >= wallDur) {
        const overshootMs = Math.max(0, nextWallMs - wallDur);
        if (rs.mode === 'loop') {
          elapsedWallMs = Math.min(wallDur * 0.15, overshootMs);
          nextProgress = clampUnitProgress(elapsedWallMs / wallDur);
          const evaluated = evaluateChoreographyAtProgress(
            sourceSnapshot,
            sourceActs,
            nextProgress,
            {
              isReplay: true,
              viewportSize: state.stageViewportSize,
              viewportMode: resolveViewportMode(state),
            },
          );
          nextWorkingStage = projectCastFilteredSnapshot(
            evaluated.workingStage,
            rs.workingStage.activeAgentIds,
          );
          mutated = true;
        } else if (rs.mode === 'flow') {
          const { thread, entries } = getEntriesAndThreadForReplay(state, rs.threadId);
          const chronological = getChronologicalReplayableEntries(entries);
          const curIdx = chronological.findIndex((e) => e.id === rs.entryId);
          const resolvedIdx = curIdx >= 0 ? curIdx : rs.turnIndex;
          if (resolvedIdx >= 0 && resolvedIdx < chronological.length - 1) {
            const nextEntry = chronological[resolvedIdx + 1];
            const nextActs = nextEntry.actScript ?? [];
            if (nextEntry.snapshotBefore) {
              const derivedCast = deriveThreadParticipantCast(entries);
              const castIds =
                thread && thread.participantAgentIds.length > 0
                  ? thread.participantAgentIds
                  : derivedCast.length > 0
                    ? derivedCast
                    : rs.workingStage.activeAgentIds;
              const prevCamera = { ...rs.workingStage.camera };
              const filteredNext = projectCastFilteredSnapshot(nextEntry.snapshotBefore, castIds);
              sourceSnapshot = filteredNext;
              sourceActs = nextActs;
              base3xDurationMs = normalizeReplayDurationAt3x(nextEntry.durationMs);
              const nextTurnWallDur = computeReplayWallDurationMs(base3xDurationMs, rs.speed);
              elapsedWallMs = Math.min(nextTurnWallDur * 0.15, overshootMs);
              nextProgress = clampUnitProgress(elapsedWallMs / Math.max(1, nextTurnWallDur));

              const evaluated = evaluateChoreographyAtProgress(
                sourceSnapshot,
                sourceActs,
                nextProgress,
                {
                  isReplay: true,
                  viewportSize: state.stageViewportSize,
                  viewportMode: resolveViewportMode(state),
                },
              );
              nextWorkingStage = projectCastFilteredSnapshot(evaluated.workingStage, castIds);
              if (!shouldSnapTransitions(state)) {
                enterGlide = {
                  active: true,
                  elapsedMs: 0,
                  durationMs: 280,
                  from: prevCamera,
                  to: { ...evaluated.focusCamera },
                };
                nextSessionEnterGlide = {
                  from: { ...prevCamera },
                  to: { ...evaluated.focusCamera },
                  elapsedMs: 0,
                  durationMs: 280,
                };
                nextWorkingStage = {
                  ...nextWorkingStage,
                  camera: prevCamera,
                };
              } else {
                enterGlide = null;
                nextSessionEnterGlide = null;
              }
              const labels = buildReplayRouteLabels(nextActs, {
                fromAgentId: nextEntry.fromAgentId,
                toAgentId: nextEntry.toAgentId,
                title: nextEntry.title,
              });
              const validatedDuration =
                typeof nextEntry.durationMs === 'number' &&
                Number.isFinite(nextEntry.durationMs) &&
                nextEntry.durationMs >= 0
                  ? nextEntry.durationMs
                  : null;
              return {
                patch: {
                  lastReplayFocusEntryId: nextEntry.id,
                  replaySession: {
                    ...rs,
                    entryId: nextEntry.id,
                    turnIndex: resolvedIdx + 1,
                    totalTurns: chronological.length,
                    progress: nextProgress,
                    paused: false,
                    enterGlide: nextSessionEnterGlide,
                    pendingHoldMs: 0,
                    actorLabel: labels.actorLabel,
                    targetLabel: labels.targetLabel,
                    sourceDurationMs: validatedDuration,
                    sourceElapsedMs: computeSourceElapsedMs(validatedDuration, nextProgress),
                    sourceOutputKind: nextEntry.outputKind,
                    workingStage: nextWorkingStage,
                  },
                },
                anyReplayActive: true,
              };
            }
          }
          // End of final turn in flow mode: hold final frame paused with banner open
          elapsedWallMs = wallDur;
          nextProgress = 1;
          nextPaused = true;
        } else {
          // 1-Card ('single') mode: pause cleanly at 100%
          elapsedWallMs = wallDur;
          nextProgress = 1;
          nextPaused = true;
        }
      } else {
        elapsedWallMs = nextWallMs;
        nextProgress = clampUnitProgress(elapsedWallMs / wallDur);
      }

      if (!mutated) {
        const evaluated = evaluateChoreographyAtProgress(
          sourceSnapshot,
          sourceActs,
          nextProgress,
          {
            isReplay: true,
            viewportSize: state.stageViewportSize,
            viewportMode: resolveViewportMode(state),
          },
        );
        nextWorkingStage = projectCastFilteredSnapshot(
          evaluated.workingStage,
          rs.workingStage.activeAgentIds,
        );
        if (enterGlide?.active) {
          enterGlide.to = { ...evaluated.focusCamera };
        }
        mutated = true;
      }
    }

    if (enterGlide?.active) {
      enterGlide.elapsedMs += dtMs;
      const gT = clampUnitProgress(enterGlide.elapsedMs / enterGlide.durationMs);
      const easeOut = 1 - Math.pow(1 - gT, 3);
      nextWorkingStage = {
        ...nextWorkingStage,
        camera: lerpCamera(enterGlide.from, enterGlide.to, easeOut),
      };
      nextSessionEnterGlide = {
        from: { ...enterGlide.from },
        to: { ...enterGlide.to },
        elapsedMs: enterGlide.elapsedMs,
        durationMs: enterGlide.durationMs,
      };
      if (gT >= 1) {
        enterGlide = null;
        nextSessionEnterGlide = null;
      }
      mutated = true;
    }

    const stillActive =
      (!nextPaused && (nextProgress < 1 || rs.mode === 'loop' || rs.mode === 'flow')) ||
      Boolean(enterGlide?.active);
    if (!mutated) {
      return { patch: {}, anyReplayActive: stillActive };
    }

    return {
      patch: {
        replaySession: {
          ...rs,
          progress: nextProgress,
          paused: nextPaused,
          enterGlide: nextSessionEnterGlide,
          sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, nextProgress),
          workingStage: nextWorkingStage,
        },
      },
      anyReplayActive: stillActive,
    };
  }

  function forceExitReplayForSwitch() {
    clearReplaySources();
    exitGlide = null;
    mobileNavBookmark = null;
    if (stateAccess.getState().replaySession) {
      stateAccess.commit({
        replaySession: null,
        exitDisplayCamera: null,
        lastReplayFocusEntryId: null,
      });
    }
  }

  function hasActiveReplayWork(): boolean {
    const state = stateAccess.getState();
    const rs = state.replaySession;
    return Boolean(
      exitGlide?.active ||
        enterGlide?.active ||
        (rs && !rs.paused && rs.progress < 1),
    );
  }

  function disposeReplay() {
    clearReplaySources();
    exitGlide = null;
    mobileNavBookmark = null;
  }

  return {
    actions,
    onLiveEventAccepted,
    onLiveGateUpdated,
    onLiveCameraManualMove,
    forceReplayFrozenProgress,
    forceExitReplayForSwitch,
    stepReplayFrame,
    hasActiveReplayWork,
    disposeReplay,
  };
}
