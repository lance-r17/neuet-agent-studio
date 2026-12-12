import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { AGENT_ROSTER, TEAMS } from '../../engine/catalog';
import { THEMES } from '../../engine/themes';
import {
  selectDisplayedPendingApprovalGate,
  selectDisplayedSelectedAgentId,
  selectDisplayedStage,
  selectHasBackgroundGate,
  useWorkspaceActions,
  useWorkspaceSelector,
} from '../../store/workspaceStore';
import { IsoCanvas } from './IsoCanvas';

export const IsometricStage: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const propState = useWorkspaceSelector((s) => s.propState);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const agents = useWorkspaceSelector((s) => s.agents);
  const selectedAgentId = useWorkspaceSelector(selectDisplayedSelectedAgentId);
  const walkRipple = useWorkspaceSelector((s) => s.walkRipple);
  const floatingFx = useWorkspaceSelector((s) => s.floatingFx);
  const toast = useWorkspaceSelector((s) => s.toast);
  const archivedOutputCount = useWorkspaceSelector((s) => s.archivedOutputCount);
  const activeDossierRelay = useWorkspaceSelector((s) => s.activeDossierRelay);
  const pendingApprovalGate = useWorkspaceSelector((s) => s.pendingApprovalGate);
  const displayedPendingApprovalGate = useWorkspaceSelector(selectDisplayedPendingApprovalGate);
  const hasBackgroundGate = useWorkspaceSelector(selectHasBackgroundGate);
  const inspectorOpen = useWorkspaceSelector((s) => s.inspectorOpen);
  const squadDrawerOpen = useWorkspaceSelector((s) => s.squadDrawerOpen);
  const desktopHelpOpen = useWorkspaceSelector((s) => s.desktopHelpOpen);
  const commandPopoverKind = useWorkspaceSelector((s) => s.commandPopoverKind);
  const camX = useWorkspaceSelector((s) => s.camX);
  const camY = useWorkspaceSelector((s) => s.camY);
  const camZoom = useWorkspaceSelector((s) => s.camZoom);
  const mobileTab = useWorkspaceSelector((s) => s.mobileTab);
  const sheetDetent = useWorkspaceSelector((s) => s.sheetDetent);
  const followSelectedAgent = useWorkspaceSelector((s) => s.followSelectedAgent);
  const labelsMode = useWorkspaceSelector((s) => s.labelsMode);
  const displayedStage = useWorkspaceSelector(selectDisplayedStage);
  const replaySession = useWorkspaceSelector((s) => s.replaySession);
  const timelineOpen = useWorkspaceSelector((s) => s.timelineOpen);
  const timelineDockSide = useWorkspaceSelector((s) => s.timelineDockSide);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const liveEnabled = useWorkspaceSelector((s) => s.liveEnabled);
  const runtimePhase = useWorkspaceSelector((s) => s.runtimePhase);
  const runtimePopoverOpen = useWorkspaceSelector((s) => s.runtimePopoverOpen);
  const runtimeCapabilities = useWorkspaceSelector((s) => s.runtimeCapabilities);
  const runtimeError = useWorkspaceSelector((s) => s.runtimeError);
  const runtimeMutationConflict = useWorkspaceSelector((s) => s.runtimeMutationConflict);
  const actions = useWorkspaceActions();
  const liveTeam = TEAMS.find((t) => t.id === teamId);
  const gateMutationsDisabled =
    liveEnabled && (runtimePhase !== 'connected' || !runtimeCapabilities.canResolveGates);
  const gateMutationsDisabledReason = gateMutationsDisabled
    ? (runtimeCapabilities.readOnlyReason ??
      runtimeError ??
      'Approval Gate actions are locked in read-only mode.')
    : null;

  const stageElRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = stageElRef.current;
    if (!el) return;
    const syncSize = () => {
      const w = el.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1440);
      const h = el.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 900);
      actions.setStageViewportSize(w, h);
    };
    syncSize();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [actions]);

  const handleFloorClick = useCallback(
    (u: number, v: number) => {
      actions.sendAgentToFloorPoint(selectedAgentId, u, v);
    },
    [actions, selectedAgentId],
  );

  return (
    <main
      className="flex-1 min-w-0 min-h-0 w-full h-full relative flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-stage)' }}
    >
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
        archivedOutputCount={archivedOutputCount}
        activeDossierRelay={activeDossierRelay}
        pendingApprovalGate={displayedPendingApprovalGate}
        hasBackgroundGate={hasBackgroundGate}
        backgroundGateAgentName={
          pendingApprovalGate ? AGENT_ROSTER[pendingApprovalGate.agentId].name : undefined
        }
        liveSquadName={liveTeam?.name}
        inspectorOpen={inspectorOpen}
        squadDrawerOpen={squadDrawerOpen}
        desktopHelpOpen={desktopHelpOpen}
        commandPopoverKind={commandPopoverKind}
        camX={camX}
        camY={camY}
        camZoom={camZoom}
        viewportMode="desktop"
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
        onPropClick={actions.handlePropClick}
        onSelectAgent={actions.selectAgent}
        onOpenRoomPicker={actions.openRoomPicker}
        onCloseRoomPicker={actions.closeRoomPicker}
        onRemoveRoom={actions.removeRoomAt}
        onReviewApprovalDraft={() => actions.reviewPendingApprovalDraft()}
        onApproveGate={actions.approvePendingGate}
        onRequestGateRevisions={actions.requestApprovalRevisions}
        displayedStage={displayedStage}
        replaySession={replaySession}
        reducedMotion={freeze}
        hideReplayPill={Boolean(replaySession)}
        timelineOpen={timelineOpen}
        timelineDockSide={timelineDockSide}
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
        gateMutationsDisabled={gateMutationsDisabled}
        gateMutationsDisabledReason={gateMutationsDisabledReason}
        gateConflictNotice={runtimeMutationConflict}
        onRefreshGateConflict={() => {
          void actions.refreshRuntimeStateAfterConflict();
        }}
        preserveGateDraftOnSubmit={liveEnabled}
      />
    </main>
  );
};
