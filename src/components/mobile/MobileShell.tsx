import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { TEAMS } from '../../engine/catalog';
import { THEMES } from '../../engine/themes';
import type { AgentId, PropKey } from '../../engine/types';
import { useWorkspaceClock } from '../../hooks/useWorkspaceClock';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { SquadPanelContent } from '../panels/LeftSidebar';
import {
  ManageTeamContent,
  RoomPickerContent,
  SynergyDexContent,
} from '../panels/Modals';
import {
  ActiveRosterContent,
  ConnectedModulesContent,
  InspectorPanelContent,
} from '../panels/RightSidebar';
import { IsoCanvas } from '../stage/IsoCanvas';
import { BuildControlsContent, QuickDispatchBar } from '../stage/StageHud';
import { MobileDock } from './MobileDock';
import { MobileTopBar } from './MobileTopBar';
import { SnapSheet } from './SnapSheet';

export const MobileShell: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const propState = useWorkspaceSelector((s) => s.propState);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const agents = useWorkspaceSelector((s) => s.agents);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const walkRipple = useWorkspaceSelector((s) => s.walkRipple);
  const floatingFx = useWorkspaceSelector((s) => s.floatingFx);
  const toast = useWorkspaceSelector((s) => s.toast);
  const manageTeamModalOpen = useWorkspaceSelector((s) => s.manageTeamModalOpen);
  const camX = useWorkspaceSelector((s) => s.camX);
  const camY = useWorkspaceSelector((s) => s.camY);
  const camZoom = useWorkspaceSelector((s) => s.camZoom);
  const mobileTab = useWorkspaceSelector((s) => s.mobileTab);
  const sheetDetent = useWorkspaceSelector((s) => s.sheetDetent);
  const followSelectedAgent = useWorkspaceSelector((s) => s.followSelectedAgent);
  const labelsMode = useWorkspaceSelector((s) => s.labelsMode);
  const pinnedClock = useWorkspaceSelector((s) => s.pinnedClock);
  const actions = useWorkspaceActions();

  const clockText = useWorkspaceClock(pinnedClock);
  const curTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const initialFramedKeyRef = useRef<string | null>(null);

  const measureStageDimensions = useCallback(() => {
    const el = stageElRef.current;
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const rawWinW = typeof window !== 'undefined' ? window.innerWidth : 390;
    const rawWinH = typeof window !== 'undefined' ? window.innerHeight : 844;
    const winW = vv && vv.width > 0 ? Math.min(rawWinW, Math.floor(vv.width)) : rawWinW;
    const winH = vv && vv.height > 0 ? Math.min(rawWinH, Math.floor(vv.height)) : rawWinH;
    const w = el?.clientWidth || winW;
    const h = el?.clientHeight || Math.max(180, winH - 108);
    return { width: w, height: h, winW, winH };
  }, []);

  useLayoutEffect(() => {
    const { width, height, winW, winH } = measureStageDimensions();
    actions.setStageViewportSize(width, height);

    const frameKey = `${teamId}:${presetId}`;
    if (winW < winH && initialFramedKeyRef.current !== frameKey && !pickerTarget) {
      initialFramedKeyRef.current = frameKey;
      actions.framePortraitStage({ width, height, detent: sheetDetent });
    }

    const el = stageElRef.current;
    if (el && typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        const next = measureStageDimensions();
        actions.setStageViewportSize(next.width, next.height);
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [actions, measureStageDimensions, pickerTarget, presetId, sheetDetent, teamId]);

  const handleFloorClick = useCallback(
    (u: number, v: number) => {
      actions.sendAgentToFloorPoint(selectedAgentId, u, v);
      if (sheetDetent !== 'collapsed') {
        actions.setSheetDetent('collapsed');
      }
    },
    [actions, selectedAgentId, sheetDetent],
  );

  const handleSelectAgentOnStage = useCallback(
    (id: AgentId) => {
      actions.selectAgent(id);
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
    const { width, height, winW, winH } = measureStageDimensions();
    if (winW < winH) {
      actions.framePortraitStage({ width, height, detent: sheetDetent });
    } else {
      actions.resetCamera();
    }
  }, [actions, measureStageDimensions, sheetDetent]);

  const resolveSheetTitle = (): string => {
    switch (mobileTab) {
      case 'squads':
        return manageTeamModalOpen ? 'Manage Office Agents' : 'Squads & Roster';
      case 'build':
        return pickerTarget ? 'Room Module Picker' : 'Build & Floorplan';
      case 'agent':
        return 'Inspector & Loadout';
      case 'dex':
        return 'Synergy Compendium';
      case 'stage':
        return 'Workspace Stage';
    }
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
              Active Squad: <strong id="activeAgentCountPill">{activeAgentIds.length} / 10</strong>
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
        <SynergyDexContent
          embedded
          onClose={() => {
            actions.setSheetDetent('collapsed');
          }}
        />
      );
    }

    return (
      <InspectorPanelContent
        compactPeek={sheetDetent === 'peek'}
        onExpandFromPeek={() => actions.setSheetDetent('half')}
      />
    );
  };

  return (
    <div
      data-testid="mobile-shell"
      className="relative flex-1 min-h-0 flex flex-col w-full h-full max-w-full overflow-hidden"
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
        canFollow={Boolean(selectedAgentId && agents[selectedAgentId])}
        onToggleFollow={() => actions.toggleFollowSelectedAgent()}
      />

      <main
        className="flex-1 relative flex flex-col overflow-hidden min-h-0 w-full"
        style={{ background: 'var(--bg-stage)' }}
      >
        {spliceMode ? (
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
          activeAgentIds={activeAgentIds}
          agentLoadouts={agentLoadouts}
          agents={agents}
          selectedAgentId={selectedAgentId}
          walkRipple={walkRipple}
          floatingFx={floatingFx}
          toast={toast}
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
        />

        {sheetDetent === 'collapsed' ? (
          <div className="absolute bottom-2 left-2.5 right-2.5 z-20 flex flex-col gap-1.5 pointer-events-none">
            <div className="flex items-center justify-between">
              <button
                type="button"
                data-testid="mobile-reset-camera"
                aria-label="Reset camera view"
                onClick={handleMobileResetCamera}
                className="pointer-events-auto px-2.5 py-1 rounded-full ui-card text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <VectorIconSvg icon="ui_reset_view" size={13} className="pointer-events-none" />
                <span>Fit</span>
              </button>
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="mobile-zoom-in"
                  aria-label="Zoom In"
                  onClick={() => actions.stepZoom(0.14)}
                  className="w-7 h-7 rounded-full ui-card text-xs font-bold flex items-center justify-center"
                >
                  +
                </button>
                <button
                  type="button"
                  data-testid="mobile-zoom-out"
                  aria-label="Zoom Out"
                  onClick={() => actions.stepZoom(-0.14)}
                  className="w-7 h-7 rounded-full ui-card text-xs font-bold flex items-center justify-center"
                >
                  −
                </button>
              </div>
            </div>

            <QuickDispatchBar
              alwaysShowArcade
              className="pointer-events-auto w-full px-2 py-1.5 rounded-full ui-card flex items-center gap-1.5 shadow-md overflow-x-auto"
            />
          </div>
        ) : null}
      </main>

      <SnapSheet
        theme={theme}
        detent={sheetDetent}
        onDetentChange={(next) => actions.setSheetDetent(next)}
        title={resolveSheetTitle()}
        onClose={() => actions.setSheetDetent('collapsed')}
        dockClearance
      >
        {renderSheetBody()}
      </SnapSheet>

      <MobileDock
        theme={theme}
        activeTab={mobileTab}
        activeSquadIcon={curTeam.icon}
        selectedAgentId={selectedAgentId}
        onSelectTab={(tab) => actions.selectMobileTab(tab)}
      />
    </div>
  );
};
