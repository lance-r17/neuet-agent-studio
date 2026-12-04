import {
  buildReplayRouteLabels,
  clampUnitProgress,
  computeReplayWallDurationMs,
  evaluateChoreographyAtProgress,
  normalizeReplayDurationAt3x,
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
  PendingApprovalGate,
  PendingLiveGateAlert,
  ReplaySpeed,
  RuntimeEvent,
  SheetDetent,
  StageWorldSnapshot,
  ThreadEntry,
} from '../../engine/types';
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
): { entry: ThreadEntry; runId: string | null } | null {
  if (!entryId) return null;
  const activeHit = state.threadEntries.find((item) => item.id === entryId);
  if (activeHit) {
    return { entry: activeHit, runId: state.activeRunId ?? activeHit.runId };
  }
  for (const [runId, entries] of Object.entries(state.retainedThreadsByRun)) {
    const hit = entries.find((item) => item.id === entryId);
    if (hit) {
      return { entry: hit, runId };
    }
  }
  return null;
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
    snapshot: StageWorldSnapshot;
    acts: readonly ChoreographyAct[];
    sourceDurationMs?: number;
    actorLabel: string;
    targetLabel?: string;
  }) {
    const state = stateAccess.getState();
    sourceSnapshot = opts.snapshot;
    sourceActs = opts.acts;
    base3xDurationMs = normalizeReplayDurationAt3x(opts.sourceDurationMs);
    elapsedWallMs = 0;
    exitGlide = null;

    const evaluated = evaluateChoreographyAtProgress(sourceSnapshot, sourceActs, 0, {
      isReplay: true,
      viewportSize: state.stageViewportSize,
      viewportMode: resolveViewportMode(state),
    });

    const liveBookmark: CameraPose = state.replaySession
      ? { ...state.replaySession.liveCameraBookmark }
      : { camX: state.camX, camY: state.camY, camZoom: state.camZoom };

    const startCamera: CameraPose = state.replaySession
      ? { ...state.replaySession.workingStage.camera }
      : state.exitDisplayCamera
        ? { ...state.exitDisplayCamera }
        : { ...liveBookmark };

    const snapTransitions = shouldSnapTransitions(state);
    if (!snapTransitions) {
      enterGlide = {
        active: true,
        elapsedMs: 0,
        durationMs: 420,
        from: startCamera,
        to: { ...evaluated.focusCamera },
      };
      evaluated.workingStage.camera = startCamera;
    } else {
      enterGlide = null;
      evaluated.workingStage.camera = { ...evaluated.focusCamera };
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

    stateAccess.commit({
      replaySession: {
        entryId: opts.entryId,
        speed: 3,
        progress: 0,
        paused: false,
        workingStage: evaluated.workingStage,
        liveCameraBookmark: liveBookmark,
        unseenLiveEvents: state.replaySession?.unseenLiveEvents ?? 0,
        pendingLiveGateAlert,
        actorLabel: opts.actorLabel,
        targetLabel: opts.targetLabel,
        sourceElapsedMs: computeSourceElapsedMs(validatedSourceDuration ?? null, 0),
        sourceDurationMs: validatedSourceDuration ?? null,
      },
      exitDisplayCamera: null,
      mobileTab: 'stage',
      sheetDetent: 'collapsed',
      commandPopoverKind: null,
      pickerTarget: null,
    });
    ensureAnimationLoop();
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
    const targetRunId = output.sourceRunId;
    if (!targetRunId) {
      return null;
    }
    const runEntries =
      targetRunId === state.activeRunId
        ? state.threadEntries
        : state.retainedThreadsByRun[targetRunId];
    if (!runEntries || runEntries.length === 0) {
      return null;
    }

    if (output.sourceThreadEntryId) {
      const exactEntry = runEntries.find((e) => e.id === output.sourceThreadEntryId);
      if (exactEntry) return exactEntry;
    }
    if (output.sourceEventId) {
      const eventMatch = runEntries.find(
        (e) => e.eventId === output.sourceEventId && e.runId === targetRunId,
      );
      if (eventMatch) return eventMatch;
    }

    const revEntries = [...runEntries].reverse();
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

  const actions = {
    startThreadReplay(entryId: string) {
      const state = stateAccess.getState();
      const found = findThreadEntryRecord(state, entryId);
      if (!found) return;
      const { entry } = found;
      if (
        entry.lifecycle !== 'completed' ||
        !entry.snapshotBefore ||
        !entry.actScript ||
        entry.actScript.length === 0
      ) {
        return;
      }

      const labels = buildReplayRouteLabels(entry.actScript, {
        fromAgentId: entry.fromAgentId,
        toAgentId: entry.toAgentId,
        title: entry.title,
      });

      beginReplaySession({
        entryId: entry.id,
        snapshot: entry.snapshotBefore,
        acts: entry.actScript,
        sourceDurationMs: entry.durationMs,
        actorLabel: labels.actorLabel,
        targetLabel: labels.targetLabel,
      });
    },

    startOutputSealingReplay(outputId: string) {
      const state = stateAccess.getState();
      const output = state.archivedOutputs.find((o) => o.id === outputId);
      if (
        !output ||
        !output.snapshotBeforeSeal ||
        !output.sealingActScript ||
        output.sealingActScript.length === 0
      ) {
        return;
      }

      const sourceEntry = findThreadEntryForArchivedOutput(state, output);
      const labels = buildReplayRouteLabels(output.sealingActScript, {
        fromAgentId: output.authorId,
        outputNumber: output.number,
        destinationLabel: output.destinationLabel,
        title: output.title,
      });

      beginReplaySession({
        entryId: `output_seal:${output.id}`,
        snapshot: output.snapshotBeforeSeal,
        acts: output.sealingActScript,
        sourceDurationMs: sourceEntry?.durationMs,
        actorLabel: labels.actorLabel,
        targetLabel: labels.targetLabel,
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
      if (!rs) {
        return;
      }

      const lastReplayCam = { ...rs.workingStage.camera };
      clearReplaySources();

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
          exitDisplayCamera: null,
          selectedAgentId: gateAgent,
          inspectorMode: 'agent',
          spliceMode: false,
          inspectorOpen: true,
          desktopInspectorTab: 'outputs',
          mobileTab: 'agent',
          mobileAgentSubTab: 'outputs',
          sheetDetent: nextSheetDetent,
          commandPopoverKind: null,
          ...focusPatch,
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
      if (!snapTransitions) {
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
      const output = state.archivedOutputs.find((o) => o.id === outputId);
      if (!output || !output.sourceRunId) {
        return;
      }

      const targetRunId = output.sourceRunId;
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
        viewedThreadRunId: targetRunId,
        highlightedThreadEntryId: matchedEntry.id,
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
        sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, clamped),
        workingStage: evaluated.workingStage,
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
    let mutated = false;

    if (!rs.paused && rs.progress < 1) {
      const wallDur = computeReplayWallDurationMs(base3xDurationMs, rs.speed);
      elapsedWallMs = Math.min(wallDur, elapsedWallMs + dtMs);
      nextProgress = clampUnitProgress(elapsedWallMs / wallDur);
      if (nextProgress >= 1) {
        nextProgress = 1;
        nextPaused = true;
      }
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
      nextWorkingStage = evaluated.workingStage;
      if (enterGlide?.active) {
        enterGlide.to = { ...evaluated.focusCamera };
      }
      mutated = true;
    }

    if (enterGlide?.active) {
      enterGlide.elapsedMs += dtMs;
      const gT = clampUnitProgress(enterGlide.elapsedMs / enterGlide.durationMs);
      const easeOut = 1 - Math.pow(1 - gT, 3);
      nextWorkingStage = {
        ...nextWorkingStage,
        camera: lerpCamera(enterGlide.from, enterGlide.to, easeOut),
      };
      if (gT >= 1) {
        enterGlide = null;
      }
      mutated = true;
    }

    const stillActive =
      (!nextPaused && nextProgress < 1) || Boolean(enterGlide?.active);
    if (!mutated) {
      return { patch: {}, anyReplayActive: stillActive };
    }

    return {
      patch: {
        replaySession: {
          ...rs,
          progress: nextProgress,
          paused: nextPaused,
          sourceElapsedMs: computeSourceElapsedMs(rs.sourceDurationMs, nextProgress),
          workingStage: nextWorkingStage,
        },
      },
      anyReplayActive: stillActive,
    };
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
    stepReplayFrame,
    hasActiveReplayWork,
    disposeReplay,
  };
}
