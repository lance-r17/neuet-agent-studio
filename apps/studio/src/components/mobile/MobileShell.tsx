import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SCENARIO_CATALOG } from '../../engine/agentRuntime';
import { AGENT_ROSTER, TEAMS } from '../../engine/catalog';
import { THEMES } from '../../engine/themes';
import type { AgentId, CommandPopoverKind, PropKey, ReplaySpeed } from '../../engine/types';
import {
  isShortLandscapeSideSheetBox,
  resolveVisibleAppBox,
  useViewportOrientation,
  useVisibleAppBox,
} from '../../hooks/useViewportMode';
import { useWorkspaceClock } from '../../hooks/useWorkspaceClock';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedArchivedOutputs,
  selectDisplayedLoadouts,
  selectDisplayedPendingApprovalGate,
  selectDisplayedSelectedAgentId,
  selectDisplayedStage,
  selectDisplayedThread,
  selectDisplayedThreadEntries,
  selectHasBackgroundGate,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
  selectThreadsForDisplayedSquad,
  useWorkspaceActions,
  useWorkspaceSelector,
} from '../../store/workspaceStore';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { CommandBarComposer, CommandTargetSegment } from '../panels/CommandBarComposer';
import { SquadPanelContent } from '../panels/LeftSidebar';
import {
  ManageTeamContent,
  RoleCodexContent,
  RoomPickerContent,
} from '../panels/Modals';
import { StudioRuntimeConnection } from '../runtime/StudioRuntimeConnection';
import {
  ActiveRosterContent,
  ConnectedModulesContent,
  InspectorPanelContent,
} from '../panels/RightSidebar';
import {
  MobileAgentSubTabBar,
  OutputsPanelContent,
  ThreadPanelContent,
} from '../panels/WorkflowPanels';
import { IsoCanvas } from '../stage/IsoCanvas';
import { BuildControlsContent } from '../stage/StageHud';
import { StageTimelineDeck } from '../timeline/StageTimelineDeck';
import { MobileDock } from './MobileDock';
import { MobileTopBar } from './MobileTopBar';
import { SnapSheet } from './SnapSheet';

const MOBILE_SPEED_CYCLE: Record<ReplaySpeed, ReplaySpeed> = {
  0.5: 1,
  1: 2,
  2: 3,
  3: 4,
  4: 0.5,
};

const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/**
 * Returns `true` when `doc.activeElement` is a text-entry control (`<input>` non-button types,
 * `<textarea>`, or `contenteditable`) so iOS/Android soft-keyboard height shrinks never reset
 * the user's manual camera pan/zoom in `MobileShell`.
 */
export function isTextEntryElementFocused(doc?: Document): boolean {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  const active = /* SAFETY: activeElement may be HTMLElement or test mock; property guards below */ targetDoc?.activeElement as HTMLElement | null | undefined;
  if (!active || typeof active !== 'object') {
    return false;
  }
  if (active.isContentEditable) {
    return true;
  }
  const contentEditableAttr = active.getAttribute?.('contenteditable');
  if (contentEditableAttr === '' || contentEditableAttr === 'true') {
    return true;
  }
  const tag = (active.tagName || '').toLowerCase();
  if (tag === 'textarea') {
    return true;
  }
  if (tag === 'input') {
    const inputType = (active.getAttribute?.('type') || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }
  return false;
}

export const MobileShell: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const displayedSquadId = useWorkspaceSelector((s) => s.displayedSquadId);
  const displayedThreadId = useWorkspaceSelector((s) => s.displayedThreadId);
  const displayedActiveAgentIds = useWorkspaceSelector(selectDisplayedActiveAgentIds);
  const displayedSelectedAgentId = useWorkspaceSelector(selectDisplayedSelectedAgentId);
  const displayedLoadouts = useWorkspaceSelector(selectDisplayedLoadouts);
  const displayedThreadEntries = useWorkspaceSelector(selectDisplayedThreadEntries);
  const displayedArchivedOutputs = useWorkspaceSelector(selectDisplayedArchivedOutputs);
  const threadsForDisplayedSquad = useWorkspaceSelector(selectThreadsForDisplayedSquad);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const isAuthoritativeLiveRun = useWorkspaceSelector(selectIsViewingAuthoritativeLiveRun);
  const lastReplayFocusEntryId = useWorkspaceSelector((s) => s.lastReplayFocusEntryId);
  const hasBackgroundGate = useWorkspaceSelector(selectHasBackgroundGate);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const propState = useWorkspaceSelector((s) => s.propState);
  const agents = useWorkspaceSelector((s) => s.agents);
  const walkRipple = useWorkspaceSelector((s) => s.walkRipple);
  const floatingFx = useWorkspaceSelector((s) => s.floatingFx);
  const toast = useWorkspaceSelector((s) => s.toast);
  const archivedOutputCount = useWorkspaceSelector((s) => s.archivedOutputCount);
  const activeDossierRelay = useWorkspaceSelector((s) => s.activeDossierRelay);
  const workflowRunStatus = useWorkspaceSelector((s) => s.workflowRunStatus);
  const activeRunTitle = useWorkspaceSelector((s) => s.activeRunTitle);
  const pendingApprovalGate = useWorkspaceSelector((s) => s.pendingApprovalGate);
  const displayedPendingApprovalGate = useWorkspaceSelector(selectDisplayedPendingApprovalGate);
  const displayedThread = useWorkspaceSelector(selectDisplayedThread);
  const commandDispatchLocked =
    !isAuthoritativeLiveRun || displayedThread?.origin === 'recorded';
  const selectedOutputId = useWorkspaceSelector((s) => s.selectedOutputId);
  const commandMention = useWorkspaceSelector((s) => s.commandMention);
  const commandPrompt = useWorkspaceSelector((s) => s.commandPrompt);
  const commandPopoverKind = useWorkspaceSelector((s) => s.commandPopoverKind);
  const mobileAgentSubTab = useWorkspaceSelector((s) => s.mobileAgentSubTab);
  const manageTeamModalOpen = useWorkspaceSelector((s) => s.manageTeamModalOpen);
  const camX = useWorkspaceSelector((s) => s.camX);
  const camY = useWorkspaceSelector((s) => s.camY);
  const camZoom = useWorkspaceSelector((s) => s.camZoom);
  const mobileTab = useWorkspaceSelector((s) => s.mobileTab);
  const sheetDetent = useWorkspaceSelector((s) => s.sheetDetent);
  const followSelectedAgent = useWorkspaceSelector((s) => s.followSelectedAgent);
  const labelsMode = useWorkspaceSelector((s) => s.labelsMode);
  const pinnedClock = useWorkspaceSelector((s) => s.pinnedClock);
  const displayedStage = useWorkspaceSelector(selectDisplayedStage);
  const replaySession = useWorkspaceSelector((s) => s.replaySession);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const activeRunId = useWorkspaceSelector((s) => s.activeRunId);
  const retainedThreadsByRun = useWorkspaceSelector((s) => s.retainedThreadsByRun);
  const viewedThreadRunId = useWorkspaceSelector((s) => s.viewedThreadRunId);
  const highlightedThreadEntryId = useWorkspaceSelector((s) => s.highlightedThreadEntryId);
  const liveEnabled = useWorkspaceSelector((s) => s.liveEnabled);
  const runtimePhase = useWorkspaceSelector((s) => s.runtimePhase);
  const runtimePopoverOpen = useWorkspaceSelector((s) => s.runtimePopoverOpen);
  const runtimeCapabilities = useWorkspaceSelector((s) => s.runtimeCapabilities);
  const runtimeError = useWorkspaceSelector((s) => s.runtimeError);
  const liveReplayDescriptors = useWorkspaceSelector((s) => s.liveReplayDescriptors);
  const liveReplayLoadingId = useWorkspaceSelector((s) => s.liveReplayLoadingId);
  const runtimeMutationConflict = useWorkspaceSelector((s) => s.runtimeMutationConflict);
  const actions = useWorkspaceActions();

  const liveRunLocked =
    liveEnabled && (runtimePhase !== 'connected' || !runtimeCapabilities.canStartRuns);
  const liveRunLockedReason = liveRunLocked
    ? (runtimeCapabilities.readOnlyReason ??
      runtimeError ??
      'Live runtime is disconnected or read-only.')
    : null;
  const liveGateLocked =
    liveEnabled && (runtimePhase !== 'connected' || !runtimeCapabilities.canResolveGates);
  const liveGateLockedReason = liveGateLocked
    ? (runtimeCapabilities.readOnlyReason ??
      runtimeError ??
      'Approval Gate decisions are locked in read-only mode.')
    : null;
  const handleToggleCommandPopover = useCallback(
    (kind: Exclude<CommandPopoverKind, null>, forceVal?: boolean) => {
      actions.toggleCommandPopover(forceVal, kind);
    },
    [actions],
  );

  const clockText = useWorkspaceClock(pinnedClock);
  const orientation = useViewportOrientation();
  const visibleBox = useVisibleAppBox();
  const useRightSideSheet = isShortLandscapeSideSheetBox(visibleBox);
  const isTimelineSheet =
    mobileTab === 'agent' && (Boolean(replaySession) || mobileAgentSubTab === 'thread');
  const shouldUseRightSheet = useRightSideSheet && isTimelineSheet && Boolean(replaySession);
  const [mobileThreadOverlayOpen, setMobileThreadOverlayOpen] = useState(false);

  const curTeam = TEAMS.find((t) => t.id === displayedSquadId) || TEAMS[0];
  const liveTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const shellElRef = useRef<HTMLDivElement | null>(null);
  const insetRafRef = useRef<number | null>(null);
  const lastFramedStateRef = useRef<{
    key: string;
    winW: number;
    winH: number;
  } | null>(null);

  const replayThreadId = replaySession?.threadId;
  const hasReplaySession = replaySession !== null;
  useEffect(() => { setMobileThreadOverlayOpen(false); }, [replayThreadId, hasReplaySession]);

  const visibleWidthPx = visibleBox?.widthPx ?? 390;
  const visibleHeightPx = visibleBox?.heightPx ?? 844;

  useEffect(() => {
    if (runtimePopoverOpen && (visibleHeightPx < 340 || sheetDetent !== 'collapsed')) {
      actions.closeRuntimePopover();
    }
  }, [actions, runtimePopoverOpen, sheetDetent, visibleHeightPx]);

  const measureStageDimensions = useCallback(() => {
    const el = stageElRef.current;
    const rawCssDvh =
      typeof document !== 'undefined' && document.documentElement
        ? document.documentElement.style?.getPropertyValue?.('--app-dvh') ?? ''
        : '';
    const parsedCssDvh = rawCssDvh ? parseInt(rawCssDvh, 10) : NaN;
    const box =
      typeof window !== 'undefined'
        ? resolveVisibleAppBox(
            {
              width: window.innerWidth,
              height: window.innerHeight,
              clientWidth:
                typeof document !== 'undefined' && document.documentElement
                  ? document.documentElement.clientWidth
                  : undefined,
              probeHeight:
                Number.isFinite(parsedCssDvh) && parsedCssDvh > 0 ? parsedCssDvh : undefined,
            },
            window.visualViewport,
          )
        : null;
    const winW = box?.widthPx ?? 390;
    const winH = box?.heightPx ?? 844;

    const rootEl = el?.closest<HTMLElement>('#root') ?? null;
    const rootMatchesBox =
      Boolean(rootEl) &&
      Math.abs(rootEl!.clientWidth - winW) <= 2 &&
      Math.abs(rootEl!.clientHeight - winH) <= 2;

    const w = rootMatchesBox && el && el.clientWidth > 0 ? Math.min(el.clientWidth, winW) : winW;
    const fallbackStageH = Math.max(180, winH - 108);
    const h =
      rootMatchesBox && el && el.clientHeight > 0
        ? Math.min(el.clientHeight, winH)
        : fallbackStageH;
    return { width: w, height: h, winW, winH };
  }, []);

  useLayoutEffect(() => {
    const applyMeasurementAndFrame = () => {
      const { width, height, winW, winH } = measureStageDimensions();
      const textEntryFocused =
        typeof document !== 'undefined' && isTextEntryElementFocused(document);
      actions.setStageViewportSize(width, height);

      if (pickerTarget || replaySession) return;
      const frameKey = `${teamId}:${presetId}:${orientation}`;
      const prev = lastFramedStateRef.current;
      const keyChanged = !prev || prev.key !== frameKey;

      if (textEntryFocused && !keyChanged) {
        return;
      }

      const portraitSizeSettled =
        orientation === 'portrait' &&
        Boolean(prev) &&
        (Math.abs(winW - prev!.winW) >= 24 ||
          (!textEntryFocused && Math.abs(winH - prev!.winH) >= 24));

      if (keyChanged || portraitSizeSettled) {
        lastFramedStateRef.current = { key: frameKey, winW, winH };
        if (orientation === 'portrait') {
          actions.framePortraitStage({ width, height, detent: sheetDetent });
        } else {
          actions.resetCamera();
        }
      }
    };

    applyMeasurementAndFrame();

    const el = stageElRef.current;
    if (el && typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        applyMeasurementAndFrame();
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [
    actions,
    measureStageDimensions,
    orientation,
    pickerTarget,
    presetId,
    replaySession,
    sheetDetent,
    teamId,
  ]);

  // Measure actual SnapSheet / MobileStageCommandBar intrusion inside #stageViewport for dynamic camera insets
  useLayoutEffect(() => {
    const shell = shellElRef.current;
    if (!shell) return undefined;

    const syncMobileInsets = () => {
      const vpEl = stageElRef.current;
      const vpRect = vpEl?.getBoundingClientRect();
      let bottomPx = 0;
      let rightPx = 0;

      if (vpRect && vpRect.width > 0 && vpRect.height > 0) {
        if (sheetDetent !== 'collapsed') {
          const sheetEl = shell.querySelector<HTMLElement>('[data-testid="snap-sheet"]');
          const sheetRect = sheetEl?.getBoundingClientRect();
          if (sheetRect && sheetRect.width > 0 && sheetRect.height > 0) {
            if (shouldUseRightSheet) {
              rightPx = Math.max(0, Math.round(vpRect.right - sheetRect.left));
            } else {
              bottomPx = Math.max(0, Math.round(vpRect.bottom - sheetRect.top));
            }
          }
        } else {
          const cmdBarEl = shell.querySelector<HTMLElement>('[data-testid="mobile-stage-command-bar"]');
          const cmdRect = cmdBarEl?.getBoundingClientRect();
          if (cmdRect && cmdRect.width > 0 && cmdRect.height > 0) {
            bottomPx = Math.max(0, Math.round(vpRect.bottom - cmdRect.top + 4));
          } else {
            bottomPx = 52;
          }
        }
      } else {
        const winH = visibleBox?.heightPx ?? 844;
        const winW = visibleBox?.widthPx ?? 390;
        if (shouldUseRightSheet && sheetDetent !== 'collapsed') {
          rightPx = Math.round(winW * 0.52);
        } else if (sheetDetent === 'half') {
          bottomPx = Math.round(winH * 0.5);
        } else if (sheetDetent === 'full') {
          bottomPx = Math.round(winH * 0.72);
        } else if (sheetDetent === 'peek') {
          bottomPx = 118;
        } else {
          bottomPx = 52;
        }
      }

      actions.setStageChromeInsets({
        topPx: 8,
        bottomPx,
        leftPx: 0,
        rightPx,
      });
    };

    const scheduleSync = () => {
      if (insetRafRef.current !== null) return;
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        insetRafRef.current = window.requestAnimationFrame(() => {
          insetRafRef.current = null;
          syncMobileInsets();
        });
      } else {
        syncMobileInsets();
      }
    };

    syncMobileInsets();

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleSync) : null;
    if (ro) {
      if (stageElRef.current) ro.observe(stageElRef.current);
      const sheetEl = shell.querySelector('[data-testid="snap-sheet"]');
      if (sheetEl) ro.observe(sheetEl);
      const barEl = shell.querySelector('[data-testid="mobile-stage-command-bar"]');
      if (barEl) ro.observe(barEl);
    }

    return () => {
      ro?.disconnect();
      if (insetRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame?.(insetRafRef.current);
        insetRafRef.current = null;
      }
    };
  }, [actions, sheetDetent, shouldUseRightSheet, visibleBox]);

  const handleFloorClick = useCallback(
    (u: number, v: number) => {
      actions.sendAgentToFloorPoint(displayedSelectedAgentId, u, v);
      if (sheetDetent !== 'collapsed') {
        actions.setSheetDetent('collapsed');
      }
    },
    [actions, displayedSelectedAgentId, sheetDetent],
  );

  const handleSelectAgentOnStage = useCallback(
    (id: AgentId) => {
      actions.selectAgent(id);
      actions.setMobileAgentSubTab('inspector');
      actions.openMobilePeek();
    },
    [actions],
  );

  const handlePropClickOnStage = useCallback(
    (
      propKey: PropKey,
      opts: {
        ru?: number | null;
        rv?: number | null;
        subKey?: string;
        clickU?: number;
        clickV?: number;
      },
    ) => {
      actions.handlePropClick(propKey, opts);
      actions.setMobileAgentSubTab('inspector');
      actions.openMobilePeek();
    },
    [actions],
  );

  const handleOpenRoomPicker = useCallback(
    (
      ru: number,
      rv: number,
      mode: 'add' | 'replace',
      anchorX: number,
      anchorY: number,
    ) => {
      actions.openMobileRoomPicker(ru, rv, mode, anchorX, anchorY, true);
    },
    [actions],
  );

  const handleMobileResetCamera = useCallback(() => {
    const { width, height } = measureStageDimensions();
    if (orientation === 'portrait') {
      actions.framePortraitStage({ width, height, detent: sheetDetent });
    } else {
      actions.resetCamera();
    }
  }, [actions, measureStageDimensions, orientation, sheetDetent]);

  const resolveSheetTitle = (): string => {
    switch (mobileTab) {
      case 'squads':
        return manageTeamModalOpen ? 'Manage Office Agents' : 'Squads & Roster';
      case 'build':
        return pickerTarget ? 'Room Module Picker' : 'Build & Floorplan';
      case 'agent':
        if (replaySession) {
          return 'Timeline Replay';
        }
        if (sheetDetent !== 'peek' && mobileAgentSubTab === 'thread') {
          return 'Workflow Thread';
        }
        if (sheetDetent !== 'peek' && mobileAgentSubTab === 'outputs') {
          return 'Verified Outputs';
        }
        return 'Inspector & Loadout';
      case 'dex':
        return 'Role Loadouts';
      case 'stage':
        return 'Workspace Stage';
    }
  };

  const renderMobileThreadPanel = () => (
    <ThreadPanelContent
      runStatus={workflowRunStatus}
      entries={displayedThreadEntries}
      theme={theme}
      activeRunTitle={activeRunTitle ?? undefined}
      activeRunId={activeRunId}
      retainedThreadsByRun={retainedThreadsByRun}
      viewedThreadRunId={viewedThreadRunId}
      highlightedThreadEntryId={highlightedThreadEntryId}
      replaySession={replaySession}
      threads={threadsForDisplayedSquad}
      displayedThreadId={displayedThreadId}
      displayedSquadId={displayedSquadId}
      lastReplayFocusEntryId={lastReplayFocusEntryId}
      scrollHostOpen={
        mobileTab === 'agent' && mobileAgentSubTab === 'thread' && sheetDetent !== 'collapsed'
      }
      freeze={freeze}
      compact
      onSelectStudioThread={(threadId) => actions.selectStudioThread(threadId)}
      onSelectAgent={(agentId) => actions.selectAgent(agentId)}
      onStartReplay={(entryId) => actions.startThreadReplay(entryId)}
      onFocusLiveEntry={(entryId) => actions.focusLiveThreadEntry(entryId)}
      onReturnToActiveRun={() => {
        const latestActiveId =
          displayedThreadEntries[displayedThreadEntries.length - 1]?.id;
        if (latestActiveId) {
          actions.focusLiveThreadEntry(latestActiveId);
        }
      }}
      composerSlot={
        <CommandBarComposer
          compact
          selectedAgentId={displayedSelectedAgentId}
          selectedMention={commandMention}
          activeAgentIds={displayedActiveAgentIds}
          agentLoadouts={displayedLoadouts}
          promptValue={commandPrompt}
          runStatus={commandDispatchLocked ? 'idle' : workflowRunStatus}
          popoverKind={commandPopoverKind}
          scenarios={[...SCENARIO_CATALOG]}
          theme={theme}
          dispatchLocked={commandDispatchLocked}
          runLocked={liveRunLocked}
          runLockedReason={liveRunLockedReason}
          liveReplays={liveReplayDescriptors}
          liveReplayLoadingId={liveReplayLoadingId}
          onPromptChange={(val) => actions.setCommandPrompt(val)}
          onSelectMention={(target) => actions.setCommandMention(target)}
          onTogglePopover={handleToggleCommandPopover}
          onSelectScenario={(scenarioId) => {
            actions.runScenarioPreset(scenarioId);
          }}
          onSelectLiveReplay={(replayId) => {
            void actions.loadLiveReplay(replayId);
          }}
          onSubmitPrompt={() => {
            actions.submitCommandPrompt();
          }}
        />
      }
    />
  );

  const renderMobileReplayHeaderExtra = () => {
    if (!replaySession || sheetDetent === 'collapsed') return null;
    const isComplete = replaySession.progress >= 1 && replaySession.paused;
    return (
      <div className="workbench-transport workbench-transport--tight" role="group" aria-label="Mobile replay transport">
        <button
          type="button"
          data-testid="stage-replay-prev-btn"
          aria-label="Previous turn"
          disabled={replaySession.turnIndex <= 0}
          onClick={() => actions.previousReplayTurn()}
          className="workbench-btn workbench-btn--compact"
        >
          |&lt;
        </button>
        <button
          type="button"
          data-testid="stage-replay-toggle"
          aria-label={replaySession.paused ? 'Play replay' : 'Pause replay'}
          aria-pressed={!replaySession.paused}
          onClick={() => actions.toggleReplayPlayback()}
          className="workbench-btn workbench-btn--accent workbench-btn--compact"
        >
          {replaySession.paused ? 'Play' : 'Pause'}
        </button>
        <button
          type="button"
          data-testid="stage-replay-next-btn"
          aria-label="Next turn"
          disabled={replaySession.turnIndex >= Math.max(1, replaySession.totalTurns) - 1}
          onClick={() => actions.nextReplayTurn()}
          className="workbench-btn workbench-btn--compact"
        >
          &gt;|
        </button>
        {isComplete ? (
          <button
            type="button"
            data-testid="stage-replay-restart"
            onClick={() => actions.restartReplay()}
            className="workbench-btn workbench-btn--compact"
          >
            Again
          </button>
        ) : null}
        <button
          type="button"
          data-testid="workbench-speed-cycle"
          aria-label={`Playback speed ${replaySession.speed}x`}
          onClick={() => actions.setReplaySpeed(MOBILE_SPEED_CYCLE[replaySession.speed])}
          className="workbench-btn workbench-btn--compact"
        >
          {`${replaySession.speed}x`}
        </button>
        <button
          type="button"
          data-testid="stage-replay-return-live"
          aria-label="Return to Live"
          onClick={() => actions.returnToLive()}
          className="workbench-btn workbench-btn--live workbench-btn--compact"
        >
          Live
        </button>
      </div>
    );
  };

  const renderSheetBody = () => {
    if (mobileTab === 'squads') {
      if (manageTeamModalOpen) {
        return (
          <ManageTeamContent
            embedded
            onClose={() => {
              actions.setManageTeamModalOpen(false);
              actions.setSheetDetent('half');
            }}
          />
        );
      }
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs px-1">
            <span className="font-semibold" style={{ color: 'var(--text-sub)' }}>
              Active Squad: <strong id="activeAgentCountPill">{displayedActiveAgentIds.length} / 10</strong>
            </span>
          </div>
          <SquadPanelContent
            onOpenBuildMode={() => {
              actions.toggleSpliceMode(true);
              actions.selectMobileTab('build');
            }}
            onAfterSelectTeam={() => {
              const { width, height, winW, winH } = measureStageDimensions();
              if (winW < winH) {
                actions.framePortraitStage({ width, height, detent: sheetDetent });
              }
            }}
          />
          <ActiveRosterContent
            onManageTeam={() => {
              actions.setManageTeamModalOpen(true);
            }}
          />
        </div>
      );
    }

    if (mobileTab === 'build') {
      if (pickerTarget) {
        return <RoomPickerContent embedded />;
      }
      return (
        <div className="space-y-3">
          <BuildControlsContent
            onAfterPreset={() => {
              const { width, height, winW, winH } = measureStageDimensions();
              if (winW < winH) {
                actions.framePortraitStage({ width, height, detent: sheetDetent });
              }
            }}
          />
          <ConnectedModulesContent
            maxHeightClass="max-h-48"
            onSwapRoom={(ru, rv, ax, ay) => {
              actions.openMobileRoomPicker(ru, rv, 'replace', ax, ay, true);
            }}
          />
        </div>
      );
    }

    if (mobileTab === 'dex') {
      return (
        <RoleCodexContent
          embedded
          onClose={() => {
            actions.setSheetDetent('collapsed');
          }}
        />
      );
    }

    if (sheetDetent === 'peek') {
      if (replaySession && mobileTab === 'agent') {
        return (
          <div
            data-testid="mobile-timeline-peek"
            className="flex items-center justify-between gap-2 px-1 py-0.5"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold truncate">
                {replaySession.actorLabel}
                {replaySession.targetLabel ? ` -> ${replaySession.targetLabel}` : ''}
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>
                {`Turn ${replaySession.turnIndex + 1}/${replaySession.totalTurns}`}
              </div>
            </div>
            <button
              type="button"
              data-testid="mobile-timeline-peek-expand"
              onClick={() => actions.setSheetDetent('half')}
              className="workbench-btn workbench-btn--accent"
            >
              Timeline
            </button>
          </div>
        );
      }
      return (
        <InspectorPanelContent
          compactPeek
          onExpandFromPeek={() => actions.setSheetDetent('half')}
        />
      );
    }

    if (replaySession && mobileTab === 'agent') {
      const mobileLayout = shouldUseRightSheet
        ? 'mobile_landscape_right'
        : sheetDetent === 'full'
          ? 'mobile_full'
          : 'mobile_half';
      return (
        <div className="h-full min-h-0 flex flex-col">
          <StageTimelineDeck
            theme={theme}
            thread={displayedThread}
            replaySession={replaySession}
            railPreset="mobile_sticky"
            interactionMode="mobile_two_tap"
            layoutMode={mobileLayout}
            reducedMotion={freeze}
            threadViewOpen={mobileThreadOverlayOpen}
            onToggleThreadView={setMobileThreadOverlayOpen}
            threadPanelSlot={renderMobileThreadPanel()}
            onSelectDagBlock={(blockId) => actions.selectDagBlock(blockId)}
            onSetPlayheadSimMs={(ms) => actions.setPlayheadSimMs(ms)}
            onSeekLegacyReplay={(p) => actions.seekReplay(p)}
            onSetReplayMode={(mode) => actions.setReplayMode(mode)}
            onOpenMobileFullLogs={() => actions.setSheetDetent('full')}
          />
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        <MobileAgentSubTabBar
          activeSubTab={mobileAgentSubTab}
          onSelectSubTab={(sub) => actions.setMobileAgentSubTab(sub)}
          pendingGateCount={displayedPendingApprovalGate ? 1 : 0}
          outputCount={displayedArchivedOutputs.length}
          theme={theme}
        />

        {mobileAgentSubTab === 'thread' ? (
          renderMobileThreadPanel()
        ) : mobileAgentSubTab === 'outputs' ? (
          <OutputsPanelContent
            outputs={displayedArchivedOutputs}
            pendingApprovalGate={displayedPendingApprovalGate}
            selectedOutputId={selectedOutputId}
            revisionsDisabled={commandDispatchLocked || liveRunLocked || liveGateLocked}
            gateMutationsDisabled={liveGateLocked}
            readOnlyReason={liveGateLockedReason ?? liveRunLockedReason}
            conflictNotice={runtimeMutationConflict}
            preserveDraftOnSubmit={liveEnabled}
            onRefreshConflict={() => {
              void actions.refreshRuntimeStateAfterConflict();
            }}
            theme={theme}
            activeRunId={activeRunId}
            retainedThreadsByRun={retainedThreadsByRun}
            onSelectOutput={(id) => actions.selectArchivedOutput(id)}
            onApprovePendingGate={() => {
              actions.approvePendingGate();
            }}
            onRequestPendingRevisions={(feedback) => {
              actions.requestApprovalRevisions(feedback);
            }}
            onRequestOutputRevisions={(outputId, feedback) => {
              actions.requestOutputRevisions(outputId, feedback);
            }}
            onReplaySealing={(outputId) => actions.startOutputSealingReplay(outputId)}
            onViewRunInThread={(outputId) => actions.viewOutputRunInThread(outputId)}
          />
        ) : (
          <InspectorPanelContent />
        )}
      </div>
    );
  };

  return (
    <div
      ref={shellElRef}
      data-testid="mobile-shell"
      data-mobile-orientation={orientation}
      className="relative flex-1 min-h-0 min-w-0 flex flex-col w-full h-full max-w-full overflow-hidden"
      style={{ background: 'var(--bg-stage)' }}
    >
      <MobileTopBar
        theme={theme}
        squadLabel={curTeam.name}
        squadIcon={curTeam.icon}
        clockText={clockText}
        onOpenSquads={() => actions.selectMobileTab('squads')}
        onSwitchTheme={(nextTheme) => actions.switchTheme(nextTheme)}
        followSelected={followSelectedAgent}
        canFollow={Boolean(
          displayedSelectedAgentId && displayedStage.agents[displayedSelectedAgentId],
        )}
        onToggleFollow={() => actions.toggleFollowSelectedAgent()}
      />

      <main
        className="flex-1 relative flex flex-col overflow-hidden min-h-0 min-w-0 w-full"
        style={{ background: 'var(--bg-stage)' }}
      >
        <div
          className="mobile-runtime-slot"
          data-splice-banner={spliceMode && !isViewLocked ? 'true' : undefined}
          data-open={runtimePopoverOpen ? 'true' : undefined}
        >
          <StudioRuntimeConnection
            variant="mobile"
            maxWidthPx={Math.max(220, Math.min(300, Math.floor(visibleWidthPx - 20)))}
            maxHeightPx={Math.max(180, Math.min(340, Math.floor(visibleHeightPx - 160)))}
            popoverAlign="left"
          />
        </div>

        {spliceMode && !isViewLocked ? (
          <div
            id="editModeBanner"
            className="absolute left-2.5 right-2.5 top-2 z-20 flex items-center justify-between gap-2 px-3 py-1.5 rounded-full ui-card text-[11px] shadow-md"
            style={{ borderColor: 'var(--accent)' }}
          >
            <span className="truncate font-semibold">
              Space Edit: Tap <b>+ Add Room</b> or <b>Swap</b>
            </span>
            <button
              type="button"
              data-testid="mobile-exit-splice-btn"
              onClick={() => actions.toggleSpliceMode(false)}
              className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold text-white shrink-0"
              style={{ background: 'var(--accent)' }}
            >
              Done
            </button>
          </div>
        ) : null}

        <IsoCanvas
          T={THEMES[theme]}
          rooms={rooms}
          spliceMode={spliceMode}
          pickerTarget={pickerTarget}
          propState={propState}
          activeAgentIds={displayedActiveAgentIds}
          agentLoadouts={displayedLoadouts}
          agents={agents}
          selectedAgentId={displayedSelectedAgentId}
          walkRipple={walkRipple}
          floatingFx={floatingFx}
          toast={toast}
          archivedOutputCount={archivedOutputCount}
          activeDossierRelay={activeDossierRelay}
          pendingApprovalGate={sheetDetent === 'collapsed' ? displayedPendingApprovalGate : null}
          hasBackgroundGate={hasBackgroundGate}
          backgroundGateAgentName={
            pendingApprovalGate ? AGENT_ROSTER[pendingApprovalGate.agentId].name : undefined
          }
          liveSquadName={liveTeam.name}
          commandPopoverKind={commandPopoverKind}
          camX={camX}
          camY={camY}
          camZoom={camZoom}
          viewportMode="mobile"
          mobileTab={mobileTab}
          sheetDetent={sheetDetent}
          followSelectedAgent={followSelectedAgent}
          labelsMode={labelsMode}
          onViewportElement={(el) => {
            stageElRef.current = el;
          }}
          onSetCamera={actions.setCamera}
          onStepZoom={actions.stepZoom}
          onFloorClick={handleFloorClick}
          onPropClick={handlePropClickOnStage}
          onSelectAgent={handleSelectAgentOnStage}
          onOpenRoomPicker={handleOpenRoomPicker}
          onCloseRoomPicker={actions.closeRoomPicker}
          onRemoveRoom={actions.removeRoomAt}
          onReviewApprovalDraft={() =>
            actions.reviewPendingApprovalDraft({ openMobileSheet: true })
          }
          onApproveGate={actions.approvePendingGate}
          onRequestGateRevisions={actions.requestApprovalRevisions}
          displayedStage={displayedStage}
          replaySession={replaySession}
          reducedMotion={freeze}
          hideReplayPill={Boolean(replaySession)}
          onReplaySeek={actions.seekReplay}
          onReplaySpeedChange={actions.setReplaySpeed}
          onReplayModeChange={actions.setReplayMode}
          onReplayPrevTurn={actions.previousReplayTurn}
          onReplayNextTurn={actions.nextReplayTurn}
          onReplayTogglePlayback={actions.toggleReplayPlayback}
          onReplayRestart={actions.restartReplay}
          onReplayReturnToLive={() => actions.returnToLive()}
          onReplayJumpToLiveGate={() => actions.returnToLive({ jumpToGate: true })}
          onJumpToBackgroundGate={() => actions.returnToLive({ jumpToGate: true })}
          runtimePopoverOpen={runtimePopoverOpen}
          onYieldRuntimePopoverForGate={() => actions.closeRuntimePopover()}
          gateMutationsDisabled={liveGateLocked}
          gateMutationsDisabledReason={liveGateLockedReason}
          gateConflictNotice={runtimeMutationConflict}
          onRefreshGateConflict={() => {
            void actions.refreshRuntimeStateAfterConflict();
          }}
          preserveGateDraftOnSubmit={liveEnabled}
        />

        {sheetDetent === 'collapsed' ? (
          <div data-testid="mobile-stage-command-bar" className="mobile-stage-command-bar">
            <button
              type="button"
              data-testid="mobile-reset-camera"
              aria-label="Reset camera view"
              onClick={handleMobileResetCamera}
              className="mobile-stage-command-bar__action ui-card shrink-0"
            >
              <VectorIconSvg icon="ui_reset_view" size={13} className="pointer-events-none" />
              <span>Fit</span>
            </button>

            {replaySession ? (
              <div className="mobile-stage-command-bar__middle ui-card">
                <button
                  type="button"
                  data-testid="mobile-reopen-timeline-btn"
                  onClick={() => {
                    actions.selectMobileTab('agent');
                    actions.setSheetDetent('half');
                  }}
                  className="workbench-btn workbench-btn--accent workbench-btn--compact"
                >
                  Timeline
                </button>
                <button
                  type="button"
                  data-testid="stage-replay-toggle"
                  onClick={() => actions.toggleReplayPlayback()}
                  className="workbench-btn workbench-btn--compact"
                >
                  {replaySession.paused ? 'Play' : 'Pause'}
                </button>
                <button
                  type="button"
                  data-testid="stage-replay-return-live"
                  onClick={() => actions.returnToLive()}
                  className="workbench-btn workbench-btn--live workbench-btn--compact"
                >
                  Live
                </button>
              </div>
            ) : (
              <div className="mobile-stage-command-bar__middle ui-card">
                <CommandTargetSegment
                  selectedAgentId={displayedSelectedAgentId}
                  selectedMention={commandMention}
                  theme={theme}
                  compact
                  disabled={commandDispatchLocked}
                  showAgentSwitcher={false}
                  onSelectMention={(target) => actions.setCommandMention(target)}
                />
                <span className="mobile-stage-command-bar__sep" aria-hidden="true" />
                <button
                  type="button"
                  data-testid="mobile-open-command-btn"
                  aria-label="Open workflow command prompt"
                  aria-disabled={commandDispatchLocked ? 'true' : undefined}
                  disabled={commandDispatchLocked}
                  onClick={() => {
                    if (!commandDispatchLocked) actions.openMobileCommandComposer();
                  }}
                  className="mobile-stage-command-bar__prompt"
                >
                  <VectorIconSvg
                    icon="term_dispatch"
                    size={13}
                    theme={theme}
                    className="pointer-events-none shrink-0"
                  />
                  <span>Prompt</span>
                </button>
              </div>
            )}

            <div className="mobile-stage-command-bar__zoom shrink-0">
              <button
                type="button"
                data-testid="mobile-zoom-in"
                aria-label="Zoom In"
                onClick={() => actions.stepZoom(0.14)}
                className="mobile-stage-command-bar__zoom-btn ui-card"
              >
                +
              </button>
              <button
                type="button"
                data-testid="mobile-zoom-out"
                aria-label="Zoom Out"
                onClick={() => actions.stepZoom(-0.14)}
                className="mobile-stage-command-bar__zoom-btn ui-card"
              >
                -
              </button>
            </div>
          </div>
        ) : null}
      </main>

      <SnapSheet
        theme={theme}
        detent={sheetDetent}
        onDetentChange={(next) => actions.setSheetDetent(next)}
        title={resolveSheetTitle()}
        headerExtra={renderMobileReplayHeaderExtra()}
        onClose={() => actions.setSheetDetent('collapsed')}
        dockClearance
        side={shouldUseRightSheet ? 'right' : 'bottom'}
        isTimelineSheet={isTimelineSheet}
      >
        {sheetDetent === 'collapsed' ? null : renderSheetBody()}
      </SnapSheet>

      <MobileDock
        theme={theme}
        activeTab={mobileTab}
        activeSquadIcon={curTeam.icon}
        selectedAgentId={displayedSelectedAgentId}
        onSelectTab={(tab) => actions.selectMobileTab(tab)}
      />
    </div>
  );
};
