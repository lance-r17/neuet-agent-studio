import React, {
  type MutableRefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ViewportDebugPill } from './components/debug/ViewportDebugPill';
import { BottomCommandDock } from './components/desktop/BottomCommandDock';
import { BottomStudioDeck } from './components/desktop/BottomStudioDeck';
import { EnvironmentIsland } from './components/desktop/EnvironmentIsland';
import { FloatingInspectorDock } from './components/desktop/FloatingInspectorDock';
import { StudioRightWorkbench } from './components/desktop/StudioRightWorkbench';
import { StudioSquadIsland } from './components/desktop/StudioSquadIsland';
import { StudioRuntimeConnection } from './components/runtime/StudioRuntimeConnection';
import { MobileShell } from './components/mobile/MobileShell';
import { CommandBarComposer } from './components/panels/CommandBarComposer';
import { SquadPanelContent } from './components/panels/LeftSidebar';
import { WorkspaceModals } from './components/panels/Modals';
import {
  ActiveRosterContent,
  ConnectedModulesContent,
  InspectorPanelContent,
} from './components/panels/RightSidebar';
import { OutputsPanelContent, ThreadPanelContent } from './components/panels/WorkflowPanels';
import { IsometricStage } from './components/stage/IsometricStage';
import { BuildControlsContent } from './components/stage/StageHud';
import { SCENARIO_CATALOG } from './engine/agentRuntime';
import { AGENT_ORDER, TEAMS } from './engine/catalog';
import type {
  CommandPopoverKind,
  ThemeId,
  TimelineDockSide,
  TimelineViewId,
} from './engine/types';
import { useTimelineDockPersistence } from './hooks/useTimelineDockPersistence';
import {
  useViewportMode,
  useVisualViewportCssVars,
  type ViewportMode,
} from './hooks/useViewportMode';
import { useWorkspaceClock } from './hooks/useWorkspaceClock';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedArchivedOutputs,
  selectDisplayedLoadouts,
  selectDisplayedPendingApprovalGate,
  selectDisplayedSelectedAgentId,
  selectDisplayedStage,
  selectDisplayedThread,
  selectDisplayedThreadEntries,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
  selectThreadsForDisplayedSquad,
  useWorkspaceActions,
  useWorkspaceSelector,
  WorkspaceProvider,
  type WorkspaceStore,
} from './store/workspaceStore';

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  /* SAFETY: structural duck-typing across DOM Elements and test EventTarget mocks */
  const el = target as { tagName?: string; isContentEditable?: boolean; getAttribute?: (attr: string) => string | null };
  if (el.isContentEditable) return true;
  const contentEditableAttr = el.getAttribute?.('contenteditable');
  if (contentEditableAttr === '' || contentEditableAttr === 'true') return true;
  const tag = (el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select';
}

const DesktopShell: React.FC<{
  foldFocusedLogsRef: MutableRefObject<(() => void) | null>;
}> = ({ foldFocusedLogsRef }) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const displayedSquadId = useWorkspaceSelector((s) => s.displayedSquadId);
  const displayedThreadId = useWorkspaceSelector((s) => s.displayedThreadId);
  const displayedActiveAgentIds = useWorkspaceSelector(selectDisplayedActiveAgentIds);
  const displayedSelectedAgentId = useWorkspaceSelector(selectDisplayedSelectedAgentId);
  const displayedLoadouts = useWorkspaceSelector(selectDisplayedLoadouts);
  const displayedStage = useWorkspaceSelector(selectDisplayedStage);
  const displayedThreadEntries = useWorkspaceSelector(selectDisplayedThreadEntries);
  const displayedArchivedOutputs = useWorkspaceSelector(selectDisplayedArchivedOutputs);
  const threadsForDisplayedSquad = useWorkspaceSelector(selectThreadsForDisplayedSquad);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const isAuthoritativeLiveRun = useWorkspaceSelector(selectIsViewingAuthoritativeLiveRun);
  const lastReplayFocusEntryId = useWorkspaceSelector((s) => s.lastReplayFocusEntryId);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const squadDrawerOpen = useWorkspaceSelector((s) => s.squadDrawerOpen);
  const desktopHelpOpen = useWorkspaceSelector((s) => s.desktopHelpOpen);
  const inspectorOpen = useWorkspaceSelector((s) => s.inspectorOpen);
  const desktopInspectorTab = useWorkspaceSelector((s) => s.desktopInspectorTab);
  const timelineOpen = useWorkspaceSelector((s) => s.timelineOpen);
  const timelineDockSide = useWorkspaceSelector((s) => s.timelineDockSide);
  const timelineView = useWorkspaceSelector((s) => s.timelineView);
  const followSelectedAgent = useWorkspaceSelector((s) => s.followSelectedAgent);
  const pinnedClock = useWorkspaceSelector((s) => s.pinnedClock);
  const workflowRunStatus = useWorkspaceSelector((s) => s.workflowRunStatus);
  const activeRunTitle = useWorkspaceSelector((s) => s.activeRunTitle);
  const displayedPendingApprovalGate = useWorkspaceSelector(selectDisplayedPendingApprovalGate);
  const displayedThread = useWorkspaceSelector(selectDisplayedThread);
  const commandDispatchLocked =
    !isAuthoritativeLiveRun || displayedThread?.origin === 'recorded';
  const selectedOutputId = useWorkspaceSelector((s) => s.selectedOutputId);
  const commandMention = useWorkspaceSelector((s) => s.commandMention);
  const commandPrompt = useWorkspaceSelector((s) => s.commandPrompt);
  const commandPopoverKind = useWorkspaceSelector((s) => s.commandPopoverKind);
  const replaySession = useWorkspaceSelector((s) => s.replaySession);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const activeRunId = useWorkspaceSelector((s) => s.activeRunId);
  const retainedThreadsByRun = useWorkspaceSelector((s) => s.retainedThreadsByRun);
  const viewedThreadRunId = useWorkspaceSelector((s) => s.viewedThreadRunId);
  const highlightedThreadEntryId = useWorkspaceSelector((s) => s.highlightedThreadEntryId);
  const liveEnabled = useWorkspaceSelector((s) => s.liveEnabled);
  const runtimePhase = useWorkspaceSelector((s) => s.runtimePhase);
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

  const [bottomDeckHeightPx, setBottomDeckHeightPx] = useState(288);
  const [bottomSplitPct, setBottomSplitPct] = useState(62);
  const [rightUpperHeightPx, setRightUpperHeightPx] = useState(276);
  const [rightCustomWidthPx, setRightCustomWidthPx] = useState<number | null>(null);
  const [logsFolded, setLogsFolded] = useState(false);
  const [threadViewOpen, setThreadViewOpen] = useState(
    () => desktopInspectorTab === 'thread',
  );
  const [shellSize, setShellSize] = useState<{
    width: number;
    height: number;
    safeLeftPx: number;
    safeRightPx: number;
  }>({
    width: 1440,
    height: 900,
    safeLeftPx: 0,
    safeRightPx: 0,
  });
  const [corridorCompact, setCorridorCompact] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const measureRafRef = useRef<number | null>(null);
  const prevThreadTriggerRef = useRef<{
    tab: string;
    viewedRun: string | null;
    highlighted: string | null;
  }>({
    tab: desktopInspectorTab,
    viewedRun: viewedThreadRunId,
    highlighted: highlightedThreadEntryId,
  });

  const handleHydrateDockSide = useCallback(
    (side: TimelineDockSide) => {
      actions.setTimelineDockSide(side);
    },
    [actions],
  );
  const { persistDockSide } = useTimelineDockPersistence(handleHydrateDockSide);

  const handleChangeDockSide = useCallback(
    (side: TimelineDockSide) => {
      actions.setTimelineDockSide(side);
      persistDockSide(side);
    },
    [actions, persistDockSide],
  );

  const handleToggleCommandPopover = useCallback(
    (kind: Exclude<CommandPopoverKind, null>, forceVal?: boolean) => {
      actions.toggleCommandPopover(forceVal, kind);
    },
    [actions],
  );

  const handleReclaimPrompt = useCallback(() => {
    actions.returnToLive();
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>('[data-testid="command-prompt-input"]')?.focus();
      });
    }
  }, [actions]);

  useEffect(() => {
    foldFocusedLogsRef.current = () => {
      setLogsFolded((prev) => (prev ? prev : true));
    };
    return () => {
      foldFocusedLogsRef.current = null;
    };
  }, [foldFocusedLogsRef]);

  useEffect(() => {
    const prev = prevThreadTriggerRef.current;
    const enteredThreadTab = desktopInspectorTab === 'thread' && prev.tab !== 'thread';
    const jumpedToRun =
      (viewedThreadRunId !== null && viewedThreadRunId !== prev.viewedRun) ||
      (highlightedThreadEntryId !== null && highlightedThreadEntryId !== prev.highlighted);
    if (enteredThreadTab || jumpedToRun) {
      setThreadViewOpen(true);
    }
    prevThreadTriggerRef.current = {
      tab: desktopInspectorTab,
      viewedRun: viewedThreadRunId,
      highlighted: highlightedThreadEntryId,
    };
  }, [desktopInspectorTab, highlightedThreadEntryId, viewedThreadRunId]);

  const showRightWorkbench = timelineOpen && timelineDockSide === 'right' && !spliceMode;
  const showBottomDeck = timelineOpen && timelineDockSide === 'bottom';

  useIsomorphicLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return undefined;

    const measureAndSync = () => {
      const rect = shell.getBoundingClientRect();
      const shellW = Math.round(
        rect.width ||
          shell.clientWidth ||
          (typeof window !== 'undefined' ? window.innerWidth : 1440),
      );
      const shellH = Math.round(
        rect.height ||
          shell.clientHeight ||
          (typeof window !== 'undefined' ? window.innerHeight : 900),
      );
      const rootStyle =
        typeof window !== 'undefined'
          ? window.getComputedStyle(document.documentElement)
          : null;
      const safeLeftPx = rootStyle
        ? parseFloat(rootStyle.getPropertyValue('--safe-area-left')) || 0
        : 0;
      const safeRightPx = rootStyle
        ? parseFloat(rootStyle.getPropertyValue('--safe-area-right')) || 0
        : 0;

      setShellSize((prev) =>
        prev.width === shellW &&
        prev.height === shellH &&
        prev.safeLeftPx === safeLeftPx &&
        prev.safeRightPx === safeRightPx
          ? prev
          : { width: shellW, height: shellH, safeLeftPx, safeRightPx },
      );

      let bottomReserve = 0;
      if (showBottomDeck) {
        const deckEl = shell.querySelector<HTMLElement>('[data-testid="bottom-studio-deck"]');
        const deckRect = deckEl?.getBoundingClientRect();
        const measuredDeckIntrusion =
          deckRect && deckRect.height > 0 && rect.bottom > 0
            ? Math.round(rect.bottom - deckRect.top)
            : bottomDeckHeightPx + 12;
        const nominalReserve = shellW >= 1280 ? 248 : 236;
        bottomReserve = Math.max(nominalReserve, measuredDeckIntrusion + 12);
        shell.style.setProperty('--bottom-deck-reserve', `${bottomReserve}px`);
        document.documentElement.style.setProperty('--bottom-deck-reserve', `${bottomReserve}px`);
      } else {
        shell.style.removeProperty('--bottom-deck-reserve');
        document.documentElement.style.removeProperty('--bottom-deck-reserve');
      }

      let rightStageInsetPx = 0;
      let rightDockWrapReserve = 0;
      if (showRightWorkbench && inspectorOpen) {
        const rwCard = shell.querySelector<HTMLElement>('.studio-right-workbench__card');
        const rwRect = rwCard?.getBoundingClientRect();
        const rwWidthPx =
          rwRect && rwRect.width > 0
            ? Math.round(rwRect.width)
            : (rightCustomWidthPx ?? (shellW < 1280 ? 379 : 475));
        const rwRightEdgeDist =
          rwRect && rwRect.width > 0 && rect.right > 0
            ? Math.round(rect.right - rwRect.left)
            : rwWidthPx + 12 + Math.round(safeRightPx);
        rightStageInsetPx = Math.max(0, rwRightEdgeDist + 12);
        // `.desktop-bottom-dock-wrap` padding-right already includes `12px + --safe-area-right`.
        rightDockWrapReserve = rwWidthPx + 12;
        shell.style.setProperty('--right-workbench-reserve', `${rightDockWrapReserve}px`);
      } else {
        shell.style.removeProperty('--right-workbench-reserve');
        if (!spliceMode && inspectorOpen) {
          const inspCard = shell.querySelector<HTMLElement>('.desktop-inspector-dock__card');
          const inspRect = inspCard?.getBoundingClientRect();
          rightStageInsetPx =
            inspRect && inspRect.width > 0 && rect.right > 0
              ? Math.round(rect.right - inspRect.left + 12)
              : 364;
        }
      }

      let leftDockWrapReserve = 0;
      let leftStageInsetPx = 0;
      if (squadDrawerOpen) {
        const drawerEl = shell.querySelector<HTMLElement>('[data-testid="desktop-squad-drawer"]');
        const drawerRect = drawerEl?.getBoundingClientRect();
        const drawerWidthPx = drawerRect && drawerRect.width > 0 ? Math.round(drawerRect.width) : 288;
        const drawerRightDist =
          drawerRect && drawerRect.width > 0
            ? Math.round(drawerRect.right - rect.left)
            : drawerWidthPx + 12 + Math.round(safeLeftPx);
        leftStageInsetPx = Math.max(0, drawerRightDist + 12);
        const dockBandTop = rect.bottom - 68;
        if (drawerRect && drawerRect.width > 0 && !showBottomDeck && drawerRect.bottom >= dockBandTop) {
          // `.desktop-bottom-dock-wrap` padding-left already includes `12px + --safe-area-left`.
          leftDockWrapReserve = drawerWidthPx + 12;
        }
      }
      if (leftDockWrapReserve > 0) {
        shell.style.setProperty('--bottom-dock-left-reserve', `${leftDockWrapReserve}px`);
      } else {
        shell.style.removeProperty('--bottom-dock-left-reserve');
      }

      const effectiveLeftPad = 12 + safeLeftPx + leftDockWrapReserve;
      const effectiveRightPad = 12 + safeRightPx + rightDockWrapReserve;
      const corridorWidthPx = Math.max(0, shellW - effectiveLeftPad - effectiveRightPad);

      setCorridorCompact(
        Boolean(
          (showRightWorkbench && inspectorOpen && (corridorWidthPx < 520 || shellW < 1200 || squadDrawerOpen)) ||
            corridorWidthPx < 420,
        ),
      );

      actions.setStageChromeInsets({
        topPx: 76,
        bottomPx: showBottomDeck ? bottomReserve : 70,
        leftPx: leftStageInsetPx,
        rightPx: rightStageInsetPx,
      });
    };

    const scheduleSync = () => {
      if (measureRafRef.current !== null) return;
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        measureRafRef.current = window.requestAnimationFrame(() => {
          measureRafRef.current = null;
          measureAndSync();
        });
      } else {
        measureAndSync();
      }
    };

    measureAndSync();

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleSync) : null;
    if (ro) {
      ro.observe(shell);
      for (const sel of [
        '[data-testid="bottom-studio-deck"]',
        '.studio-right-workbench__card',
        '[data-testid="desktop-squad-drawer"]',
        '[data-testid="desktop-bottom-dock"]',
        '.desktop-inspector-dock__card',
      ]) {
        const node = shell.querySelector(sel);
        if (node) ro.observe(node);
      }
    }

    return () => {
      ro?.disconnect();
      document.documentElement.style.removeProperty('--bottom-deck-reserve');
      if (measureRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame?.(measureRafRef.current);
        measureRafRef.current = null;
      }
    };
  }, [
    actions,
    bottomDeckHeightPx,
    inspectorOpen,
    rightCustomWidthPx,
    showBottomDeck,
    showRightWorkbench,
    spliceMode,
    squadDrawerOpen,
  ]);

  const clockText = useWorkspaceClock(pinnedClock);
  const curTeam = TEAMS.find((t) => t.id === displayedSquadId) || TEAMS[0];
  const shortcutStateRef = useRef({
    actions,
    handleChangeDockSide,
    timelineDockSide,
    timelineOpen,
  });
  shortcutStateRef.current = {
    actions,
    handleChangeDockSide,
    timelineDockSide,
    timelineOpen,
  };

  useIsomorphicLayoutEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.metaKey || e.ctrlKey) return;
      if (isEditableKeyboardTarget(e.target)) return;

      const cur = shortcutStateRef.current;

      if (!e.altKey && (e.key === 't' || e.key === 'T')) {
        if (e.repeat) return;
        e.preventDefault();
        cur.actions.setTimelineOpen(!cur.timelineOpen);
        return;
      }

      if (e.shiftKey && !e.altKey && (e.key === 'D' || e.key === 'd')) {
        if (e.repeat) return;
        e.preventDefault();
        const nextSide: TimelineDockSide = cur.timelineDockSide === 'bottom' ? 'right' : 'bottom';
        cur.handleChangeDockSide(nextSide);
        return;
      }

      const digitMatch =
        ['1', '2', '3', '4'].includes(e.key)
          ? e.key
          : e.altKey
            ? (/^Digit([1-4])$/.exec(e.code)?.[1] ?? null)
            : null;
      if (digitMatch) {
        e.preventDefault();
        if (digitMatch === '1') {
          if (!cur.timelineOpen) {
            cur.actions.setTimelineOpen(true);
          }
          if (cur.timelineDockSide === 'right') {
            cur.actions.setTimelineView('timeline');
          } else {
            document
              .querySelector<HTMLElement>('[data-testid="bottom-studio-deck"] [data-testid="timeline-ruler"]')
              ?.focus();
          }
          return;
        }
        const mapView: Record<string, Exclude<TimelineViewId, 'timeline'>> = {
          '2': 'inspector',
          '3': 'outputs',
          '4': 'roster',
        };
        const nextView = mapView[digitMatch];
        if (nextView) {
          cur.actions.setTimelineView(nextView);
          if (cur.timelineDockSide === 'bottom' || !cur.timelineOpen) {
            cur.actions.setInspectorOpen(true);
          }
        }
        return;
      }

      if (e.altKey) return;
      if (e.key === '[') {
        e.preventDefault();
        cur.actions.toggleSquadDrawer();
      } else if (e.key === ']') {
        e.preventDefault();
        cur.actions.toggleInspectorOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isCompactShell = shellSize.width < 1280;
  const maxBottomDeckHeightPx = Math.max(180, Math.min(320, Math.round(shellSize.height * 0.45)));
  const maxSafeRightWidthPx = Math.max(
    320,
    Math.round(
      shellSize.width -
        shellSize.safeLeftPx -
        shellSize.safeRightPx -
        (squadDrawerOpen ? 304 : 24) -
        210,
    ),
  );
  const maxRightWorkbenchWidthPx = Math.max(
    isCompactShell ? 376 : 440,
    Math.min(
      Math.round(shellSize.width * 0.44),
      maxSafeRightWidthPx,
    ),
  );
  const maxRightUpperHeightPx = Math.max(180, Math.min(420, shellSize.height - 230));

  const threadPanelElement = (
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
        (showBottomDeck || (showRightWorkbench && inspectorOpen && timelineView === 'timeline')) &&
        threadViewOpen
      }
      freeze={freeze}
      compact={showRightWorkbench}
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
    />
  );

  const outputsPanelElement = (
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
  );

  return (
    <div
      ref={shellRef}
      data-testid="desktop-shell"
      className="desktop-shell relative flex-1 min-h-0 min-w-0 w-full h-full max-w-full flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-stage)' }}
    >
      <IsometricStage />

      {/* Zone 1: Top-Left Studio & Squad Island */}
      <div className="desktop-left-column">
        <StudioSquadIsland
          theme={theme}
          squadTitle={curTeam.name}
          squadIcon={curTeam.icon}
          activeAgentCount={displayedActiveAgentIds.length}
          maxAgentCount={AGENT_ORDER.length}
          activeAgentCountLabel={`${displayedActiveAgentIds.length} / ${AGENT_ORDER.length}`}
          clockText={clockText}
          drawerOpen={squadDrawerOpen}
          onToggleDrawer={() => actions.toggleSquadDrawer()}
        >
          <SquadPanelContent
            onOpenBuildMode={() => {
              actions.toggleSpliceMode(true);
              actions.setSquadDrawerOpen(false);
            }}
          />
        </StudioSquadIsland>

        <div className="desktop-runtime-slot">
          <StudioRuntimeConnection variant="desktop" maxWidthPx={300} popoverAlign="left" />
        </div>
      </div>

      {/* Zones 2 & 3: Coordinated Right-Hand Column (Environment Island + Workbench/Inspector Dock) */}
      <div
        data-testid="desktop-right-column"
        data-timeline-bottom-open={showBottomDeck ? 'true' : 'false'}
        data-timeline-right-open={showRightWorkbench ? 'true' : 'false'}
        className="desktop-right-column"
      >
        <EnvironmentIsland
          theme={theme}
          buildOpen={spliceMode}
          buildDisabled={isViewLocked}
          helpOpen={desktopHelpOpen}
          onSwitchTheme={(nextTheme) => actions.switchTheme(nextTheme)}
          onToggleBuild={() => actions.toggleSpliceMode()}
          onDoneBuild={() => actions.toggleSpliceMode(false)}
          onOpenDex={() => actions.setRoleCodexModalOpen(true)}
          onToggleHelp={() => actions.toggleDesktopHelpOpen()}
          buildControlsSlot={<BuildControlsContent showSpliceToggle={false} />}
          connectedModulesSlot={<ConnectedModulesContent maxHeightClass="max-h-44" />}
        />

        {!spliceMode ? (
          showRightWorkbench ? (
            <StudioRightWorkbench
              theme={theme}
              open={inspectorOpen}
              activeView={timelineView}
              thread={displayedThread}
              replaySession={replaySession}
              activeAgentCount={displayedActiveAgentIds.length}
              maxAgentCount={AGENT_ORDER.length}
              pendingGateCount={displayedPendingApprovalGate ? 1 : 0}
              outputCount={displayedArchivedOutputs.length}
              compact={isCompactShell}
              reducedMotion={freeze}
              customWidthPx={rightCustomWidthPx}
              maxCustomWidthPx={maxRightWorkbenchWidthPx}
              upperHeightPx={rightUpperHeightPx}
              maxUpperHeightPx={maxRightUpperHeightPx}
              logsFolded={logsFolded}
              threadViewOpen={threadViewOpen}
              onOpenChange={(nextOpen) => actions.setInspectorOpen(nextOpen)}
              onSelectView={(nextView) => actions.setTimelineView(nextView)}
              onClickGateBadge={() => actions.setTimelineView('outputs')}
              onDockSideChange={handleChangeDockSide}
              onCloseTimeline={() => actions.setTimelineOpen(false)}
              onCustomWidthChange={setRightCustomWidthPx}
              onUpperHeightChange={setRightUpperHeightPx}
              onToggleLogsFolded={() => setLogsFolded((prev) => !prev)}
              onToggleThreadView={setThreadViewOpen}
              onSelectDagBlock={(blockId) => actions.selectDagBlock(blockId)}
              onSetPlayheadSimMs={(ms) => actions.setPlayheadSimMs(ms)}
              onSeekLegacyReplay={(p) => actions.seekReplay(p)}
              onSetReplayMode={(mode) => actions.setReplayMode(mode)}
              onSetReplaySpeed={(sp) => actions.setReplaySpeed(sp)}
              onPrevTurn={() => actions.previousReplayTurn()}
              onNextTurn={() => actions.nextReplayTurn()}
              onTogglePlayback={() => actions.toggleReplayPlayback()}
              onRestartReplay={() => actions.restartReplay()}
              onReturnToLive={() => actions.returnToLive()}
              inspectorSlot={<InspectorPanelContent />}
              outputsSlot={outputsPanelElement}
              rosterSlot={<ActiveRosterContent />}
              threadPanelSlot={threadPanelElement}
            />
          ) : (
            <FloatingInspectorDock
              theme={theme}
              open={inspectorOpen}
              activeTab={desktopInspectorTab}
              activeAgentCount={displayedActiveAgentIds.length}
              maxAgentCount={AGENT_ORDER.length}
              pendingGateCount={displayedPendingApprovalGate ? 1 : 0}
              outputCount={displayedArchivedOutputs.length}
              compact={isCompactShell}
              reducedMotion={freeze}
              onOpenChange={(nextOpen) => actions.setInspectorOpen(nextOpen)}
              onTabChange={(nextTab) => {
                if (nextTab === 'inspector' || nextTab === 'outputs' || nextTab === 'roster') {
                  actions.setTimelineView(nextTab);
                } else {
                  actions.setDesktopInspectorTab(nextTab);
                }
              }}
              onClickGateBadge={() => actions.setTimelineView('outputs')}
              inspectorSlot={<InspectorPanelContent />}
              outputsSlot={outputsPanelElement}
              rosterSlot={<ActiveRosterContent />}
            />
          )
        ) : null}
      </div>

      {/* Zone 4: Full-Width BottomStudioDeck OR 48px BottomCommandDock */}
      {showBottomDeck ? (
        <BottomStudioDeck
          theme={theme}
          thread={displayedThread}
          replaySession={replaySession}
          heightPx={bottomDeckHeightPx}
          maxHeightPx={maxBottomDeckHeightPx}
          splitRatioPct={bottomSplitPct}
          logsFolded={logsFolded}
          threadViewOpen={threadViewOpen}
          commandDispatchLocked={commandDispatchLocked}
          reducedMotion={freeze}
          onHeightChange={setBottomDeckHeightPx}
          onSplitRatioChange={setBottomSplitPct}
          onToggleLogsFolded={() => setLogsFolded((prev) => !prev)}
          onToggleThreadView={setThreadViewOpen}
          onDockSideChange={handleChangeDockSide}
          onCloseTimeline={() => actions.setTimelineOpen(false)}
          onSelectDagBlock={(blockId) => actions.selectDagBlock(blockId)}
          onSetPlayheadSimMs={(ms) => actions.setPlayheadSimMs(ms)}
          onSeekLegacyReplay={(p) => actions.seekReplay(p)}
          onSetReplayMode={(mode) => actions.setReplayMode(mode)}
          onSetReplaySpeed={(sp) => actions.setReplaySpeed(sp)}
          onPrevTurn={() => actions.previousReplayTurn()}
          onNextTurn={() => actions.nextReplayTurn()}
          onTogglePlayback={() => actions.toggleReplayPlayback()}
          onRestartReplay={() => actions.restartReplay()}
          onReturnToLive={() => actions.returnToLive()}
          onReclaimPrompt={handleReclaimPrompt}
          onResetCamera={() => actions.resetCamera()}
          onZoomOut={() => actions.stepZoom(-0.14)}
          onZoomIn={() => actions.stepZoom(0.14)}
          threadPanelSlot={threadPanelElement}
        />
      ) : (
        <div className="desktop-bottom-dock-wrap pointer-events-none absolute inset-x-0 bottom-3 z-[28] flex justify-center">
          <BottomCommandDock
            theme={theme}
            timelineOpen={timelineOpen}
            onToggleTimeline={() => actions.setTimelineOpen(!timelineOpen)}
            commandDispatchLocked={commandDispatchLocked}
            hasActiveReplay={Boolean(replaySession)}
            replayPaused={Boolean(replaySession?.paused)}
            onReclaimPrompt={handleReclaimPrompt}
            onReturnToLive={() => actions.returnToLive()}
            corridorCompact={corridorCompact}
            commandSlot={
              <CommandBarComposer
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
                onPromptChange={(value) => actions.setCommandPrompt(value)}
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
            onResetCamera={() => actions.resetCamera()}
            followSelected={followSelectedAgent}
            canFollow={Boolean(
              displayedSelectedAgentId && displayedStage.agents[displayedSelectedAgentId],
            )}
            onToggleFollow={() => actions.toggleFollowSelectedAgent()}
            onZoomOut={() => actions.stepZoom(-0.14)}
            onZoomIn={() => actions.stepZoom(0.14)}
            onZoomDetail={() => actions.zoomToCloseup()}
            zoomPercent={Math.round(displayedStage.camera.camZoom * 100)}
          />
        </div>
      )}

      <WorkspaceModals viewportMode="desktop" />
    </div>
  );
};

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export const THEME_CHROME_SURFACE_SOLID: Readonly<Record<ThemeId, string>> = {
  daylight: '#ffffff',
  cyber: '#141126',
  watercolor: '#fffcf6',
};

/** Synchronizes the single `<meta name="theme-color">` tag with `--chrome-surface-solid`. */
export function syncThemeColorMeta(
  theme: ThemeId,
  doc: Document = document,
): HTMLMetaElement | null {
  if (!doc || !doc.head) return null;
  const color = THEME_CHROME_SURFACE_SOLID[theme];
  const existingTags = Array.from(doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  let primaryTag: HTMLMetaElement | null = existingTags[0] ?? null;
  if (!primaryTag) {
    primaryTag = doc.createElement('meta');
    primaryTag.setAttribute('name', 'theme-color');
    doc.head.appendChild(primaryTag);
  } else {
    for (let i = 1; i < existingTags.length; i++) {
      existingTags[i].remove?.();
    }
  }
  primaryTag.setAttribute('content', color);
  return primaryTag;
}

/** Synchronizes `body[data-viewport-mode]` to the resolved shell mode and cleans up on unmount. */
export function syncBodyViewportMode(
  viewportMode: ViewportMode,
  doc: Document = document,
): () => void {
  if (!doc || !doc.body) {
    return () => {};
  }
  doc.body.setAttribute('data-viewport-mode', viewportMode);
  return () => {
    if (doc.body?.getAttribute?.('data-viewport-mode') === viewportMode) {
      doc.body.removeAttribute('data-viewport-mode');
    }
  };
}

const ViewportCssVarsSync: React.FC = () => {
  useVisualViewportCssVars();
  return null;
};

const WorkspaceShell: React.FC<{ viewportModeOverride?: ViewportMode }> = ({
  viewportModeOverride,
}) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const replaySession = useWorkspaceSelector((s) => s.replaySession);
  const pendingSquadSwitchId = useWorkspaceSelector((s) => s.pendingSquadSwitchId);
  const manageTeamModalOpen = useWorkspaceSelector((s) => s.manageTeamModalOpen);
  const roleCodexModalOpen = useWorkspaceSelector((s) => s.roleCodexModalOpen);
  const desktopHelpOpen = useWorkspaceSelector((s) => s.desktopHelpOpen);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const actions = useWorkspaceActions();
  const detectedMode = useViewportMode();
  const viewportMode = viewportModeOverride ?? detectedMode;
  const foldFocusedLogsRef = useRef<(() => void) | null>(null);

  useIsomorphicLayoutEffect(() => {
    document.body.setAttribute('data-theme', theme);
    syncThemeColorMeta(theme);
  }, [theme]);

  useIsomorphicLayoutEffect(() => syncBodyViewportMode(viewportMode), [viewportMode]);

  useEffect(() => {
    actions.toggleCommandPopover(false);
  }, [actions, viewportMode]);

  useEffect(() => {
    if (freeze) {
      document.body.setAttribute('data-freeze', 'true');
    } else {
      document.body.removeAttribute('data-freeze');
    }
  }, [freeze]);

  useEffect(() => {
    document.body.setAttribute('data-stage-replay', replaySession ? 'true' : 'false');
    return () => {
      document.body.removeAttribute('data-stage-replay');
    };
  }, [replaySession]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (typeof document !== 'undefined') {
        if (document.querySelector('[data-testid="view-switcher-popover"]')) {
          return;
        }
        if (document.body?.dataset?.splitterDragging === 'true') {
          return;
        }
        const activeEl = document.activeElement;
        if (
          activeEl &&
          (activeEl.closest('[data-testid="block-log-panel"]') ||
            activeEl.closest('[data-testid="timeline-detail-pane"]') ||
            activeEl.closest('[data-splitter-folds-logs="true"]'))
        ) {
          const detailPane = document.querySelector('[data-testid="timeline-detail-pane"]');
          if (detailPane) {
            e.preventDefault();
            foldFocusedLogsRef.current?.();
            return;
          }
        }
      }
      if (pendingSquadSwitchId !== null) {
        e.preventDefault();
        actions.cancelSquadSwitch();
        return;
      }
      if (isEditableKeyboardTarget(e.target)) {
        return;
      }
      if (manageTeamModalOpen || roleCodexModalOpen || desktopHelpOpen || pickerTarget) {
        e.preventDefault();
        actions.closeAllOverlays();
        return;
      }
      if (replaySession) {
        e.preventDefault();
        actions.returnToLive();
        return;
      }
      actions.closeAllOverlays();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    actions,
    desktopHelpOpen,
    manageTeamModalOpen,
    pendingSquadSwitchId,
    pickerTarget,
    replaySession,
    roleCodexModalOpen,
  ]);

  return viewportMode === 'mobile' ? (
    <MobileShell />
  ) : (
    <DesktopShell foldFocusedLogsRef={foldFocusedLogsRef} />
  );
};

const ViewportDebugOverlay: React.FC<{ viewportModeOverride?: ViewportMode }> = ({
  viewportModeOverride,
}) => {
  const debugViewport = useWorkspaceSelector((s) => s.debugViewport);
  const detectedMode = useViewportMode();
  if (!debugViewport) {
    return null;
  }
  const viewportMode = viewportModeOverride ?? detectedMode;
  return <ViewportDebugPill viewportMode={viewportMode} />;
};

export const App: React.FC<{
  store?: WorkspaceStore;
  viewportMode?: ViewportMode;
}> = ({ store, viewportMode }) => (
  <WorkspaceProvider store={store}>
    <ViewportCssVarsSync />
    <WorkspaceShell viewportModeOverride={viewportMode} />
    <ViewportDebugOverlay viewportModeOverride={viewportMode} />
  </WorkspaceProvider>
);
