import React, { useCallback, useEffect, useLayoutEffect } from 'react';
import { ViewportDebugPill } from './components/debug/ViewportDebugPill';
import { BottomCommandDock } from './components/desktop/BottomCommandDock';
import { EnvironmentIsland } from './components/desktop/EnvironmentIsland';
import { FloatingInspectorDock } from './components/desktop/FloatingInspectorDock';
import { StudioSquadIsland } from './components/desktop/StudioSquadIsland';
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
import type { CommandPopoverKind, ThemeId } from './engine/types';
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
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (attr: string) => string | null;
  };
  if (el.isContentEditable) return true;
  const contentEditableAttr = el.getAttribute?.('contenteditable');
  if (contentEditableAttr === '' || contentEditableAttr === 'true') return true;
  const tag = (el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select';
}

const DesktopShell: React.FC = () => {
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
  const actions = useWorkspaceActions();
  const handleToggleCommandPopover = useCallback(
    (kind: Exclude<CommandPopoverKind, null>, forceVal?: boolean) => {
      actions.toggleCommandPopover(forceVal, kind);
    },
    [actions],
  );

  const clockText = useWorkspaceClock(pinnedClock);
  const curTeam = TEAMS.find((t) => t.id === displayedSquadId) || TEAMS[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableKeyboardTarget(e.target)) return;
      if (e.key === '[') {
        e.preventDefault();
        actions.toggleSquadDrawer();
      } else if (e.key === ']') {
        e.preventDefault();
        actions.toggleInspectorOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions]);

  return (
    <div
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
      </div>

      {/* Zones 2 & 3: Coordinated Right-Hand Column (Environment Island + Auto-Yielding Inspector Dock) */}
      <div data-testid="desktop-right-column" className="desktop-right-column">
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
          <FloatingInspectorDock
            theme={theme}
            open={inspectorOpen}
            activeTab={desktopInspectorTab}
            activeAgentCount={displayedActiveAgentIds.length}
            maxAgentCount={AGENT_ORDER.length}
            pendingGateCount={displayedPendingApprovalGate ? 1 : 0}
            outputCount={displayedArchivedOutputs.length}
            onOpenChange={(nextOpen) => actions.setInspectorOpen(nextOpen)}
            onTabChange={(nextTab) => actions.setDesktopInspectorTab(nextTab)}
            inspectorSlot={<InspectorPanelContent />}
            threadSlot={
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
                scrollHostOpen={inspectorOpen && desktopInspectorTab === 'thread'}
                freeze={freeze}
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
            }
            outputsSlot={
              <OutputsPanelContent
                outputs={displayedArchivedOutputs}
                pendingApprovalGate={displayedPendingApprovalGate}
                selectedOutputId={selectedOutputId}
                revisionsDisabled={commandDispatchLocked}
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
            }
            rosterSlot={<ActiveRosterContent />}
          />
        ) : null}
      </div>

      {/* Zone 4: Unified Bottom-Center Command & Camera Dock */}
      <div className="desktop-bottom-dock-wrap pointer-events-none absolute inset-x-0 bottom-3 z-[28] flex justify-center">
        <BottomCommandDock
          theme={theme}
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
              onPromptChange={(value) => actions.setCommandPrompt(value)}
              onSelectMention={(target) => actions.setCommandMention(target)}
              onTogglePopover={handleToggleCommandPopover}
              onSelectScenario={(scenarioId) => {
                actions.runScenarioPreset(scenarioId);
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
  const existingTags = Array.from(
    doc.querySelectorAll('meta[name="theme-color"]'),
  ) as HTMLMetaElement[];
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
  const actions = useWorkspaceActions();
  const detectedMode = useViewportMode();
  const viewportMode = viewportModeOverride ?? detectedMode;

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
      if (e.key === 'Escape') {
        if (pendingSquadSwitchId !== null) {
          e.preventDefault();
          actions.cancelSquadSwitch();
          return;
        }
        if (replaySession) {
          e.preventDefault();
          actions.returnToLive();
          return;
        }
        actions.closeAllOverlays();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions, pendingSquadSwitchId, replaySession]);

  return viewportMode === 'mobile' ? <MobileShell /> : <DesktopShell />;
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
