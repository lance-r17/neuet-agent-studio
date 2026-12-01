import React, { useEffect } from 'react';
import { BottomCommandDock } from './components/desktop/BottomCommandDock';
import { EnvironmentIsland } from './components/desktop/EnvironmentIsland';
import { FloatingInspectorDock } from './components/desktop/FloatingInspectorDock';
import { StudioSquadIsland } from './components/desktop/StudioSquadIsland';
import { MobileShell } from './components/mobile/MobileShell';
import { SquadPanelContent } from './components/panels/LeftSidebar';
import { WorkspaceModals } from './components/panels/Modals';
import {
  ActiveRosterContent,
  ConnectedModulesContent,
  InspectorPanelContent,
} from './components/panels/RightSidebar';
import { IsometricStage } from './components/stage/IsometricStage';
import { BuildControlsContent, QuickDispatchBar } from './components/stage/StageHud';
import { AGENT_ORDER, SYNERGY_RECIPES, TEAMS } from './engine/catalog';
import {
  useViewportMode,
  useVisualViewportCssVars,
  type ViewportMode,
} from './hooks/useViewportMode';
import { useWorkspaceClock } from './hooks/useWorkspaceClock';
import {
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
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const agents = useWorkspaceSelector((s) => s.agents);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const unlockedSynergies = useWorkspaceSelector((s) => s.unlockedSynergies);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const squadDrawerOpen = useWorkspaceSelector((s) => s.squadDrawerOpen);
  const desktopHelpOpen = useWorkspaceSelector((s) => s.desktopHelpOpen);
  const inspectorOpen = useWorkspaceSelector((s) => s.inspectorOpen);
  const desktopInspectorTab = useWorkspaceSelector((s) => s.desktopInspectorTab);
  const followSelectedAgent = useWorkspaceSelector((s) => s.followSelectedAgent);
  const camZoom = useWorkspaceSelector((s) => s.camZoom);
  const pinnedClock = useWorkspaceSelector((s) => s.pinnedClock);
  const actions = useWorkspaceActions();

  const clockText = useWorkspaceClock(pinnedClock);
  const curTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];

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
      className="relative flex-1 min-h-0 w-full h-full max-w-full flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-stage)' }}
    >
      <IsometricStage />

      {/* Zones 1 & 2: Top-Left Studio/Squad Island + Top-Right Environment Island */}
      <div
        className="pointer-events-none absolute top-3 inset-x-3 z-30 flex items-start justify-between gap-3 safe-area-x"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <StudioSquadIsland
          theme={theme}
          squadTitle={curTeam.name}
          squadIcon={curTeam.icon}
          activeAgentCount={activeAgentIds.length}
          maxAgentCount={AGENT_ORDER.length}
          activeAgentCountLabel={`${activeAgentIds.length} / ${AGENT_ORDER.length}`}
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

        <EnvironmentIsland
          theme={theme}
          buildOpen={spliceMode}
          helpOpen={desktopHelpOpen}
          onSwitchTheme={(nextTheme) => actions.switchTheme(nextTheme)}
          onToggleBuild={() => actions.toggleSpliceMode()}
          onDoneBuild={() => actions.toggleSpliceMode(false)}
          onOpenDex={() => actions.setSynergyDexModalOpen(true)}
          onToggleHelp={() => actions.toggleDesktopHelpOpen()}
          unlockedSynergyCount={unlockedSynergies.length}
          totalSynergyCount={SYNERGY_RECIPES.length}
          buildControlsSlot={<BuildControlsContent showSpliceToggle={false} />}
          connectedModulesSlot={<ConnectedModulesContent maxHeightClass="max-h-44" />}
        />
      </div>

      {/* Zone 3: Right Collapsible Floating Inspector & Roster Dock */}
      <div
        className="pointer-events-none absolute z-[26] flex flex-col items-end"
        style={{
          top: 'calc(4rem + env(safe-area-inset-top, 0px))',
          right: 'calc(0.75rem + env(safe-area-inset-right, 0px))',
        }}
      >
        <FloatingInspectorDock
          theme={theme}
          open={inspectorOpen}
          activeTab={desktopInspectorTab}
          activeAgentCount={activeAgentIds.length}
          maxAgentCount={AGENT_ORDER.length}
          onOpenChange={(nextOpen) => actions.setInspectorOpen(nextOpen)}
          onTabChange={(nextTab) => actions.setDesktopInspectorTab(nextTab)}
          inspectorSlot={<InspectorPanelContent />}
          rosterSlot={<ActiveRosterContent />}
        />
      </div>

      {/* Zone 4: Unified Bottom-Center Command & Camera Dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[28] flex justify-center px-3 safe-area-x">
        <BottomCommandDock
          theme={theme}
          dispatchSlot={<QuickDispatchBar alwaysShowArcade />}
          onResetCamera={() => actions.resetCamera()}
          followSelected={followSelectedAgent}
          canFollow={Boolean(selectedAgentId && agents[selectedAgentId])}
          onToggleFollow={() => actions.toggleFollowSelectedAgent()}
          onZoomOut={() => actions.stepZoom(-0.14)}
          onZoomIn={() => actions.stepZoom(0.14)}
          onZoomDetail={() => actions.zoomToCloseup()}
          zoomPercent={Math.round(camZoom * 100)}
        />
      </div>

      <WorkspaceModals viewportMode="desktop" />
    </div>
  );
};

const WorkspaceShell: React.FC<{ viewportModeOverride?: ViewportMode }> = ({
  viewportModeOverride,
}) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const actions = useWorkspaceActions();
  useVisualViewportCssVars();
  const detectedMode = useViewportMode();
  const viewportMode = viewportModeOverride ?? detectedMode;

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (freeze) {
      document.body.setAttribute('data-freeze', 'true');
    } else {
      document.body.removeAttribute('data-freeze');
    }
  }, [freeze]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        actions.closeAllOverlays();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions]);

  return viewportMode === 'mobile' ? <MobileShell /> : <DesktopShell />;
};

export const App: React.FC<{
  store?: WorkspaceStore;
  viewportMode?: ViewportMode;
}> = ({ store, viewportMode }) => (
  <WorkspaceProvider store={store}>
    <WorkspaceShell viewportModeOverride={viewportMode} />
  </WorkspaceProvider>
);
