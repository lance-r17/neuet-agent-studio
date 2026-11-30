import React, { useCallback } from 'react';
import { THEMES } from '../../engine/themes';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { IsoCanvas } from './IsoCanvas';
import { StageBottomHud, StageTopHud } from './StageHud';

export const IsometricStage: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);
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
  const camX = useWorkspaceSelector((s) => s.camX);
  const camY = useWorkspaceSelector((s) => s.camY);
  const camZoom = useWorkspaceSelector((s) => s.camZoom);
  const actions = useWorkspaceActions();

  const handleFloorClick = useCallback(
    (u: number, v: number) => {
      actions.sendAgentToFloorPoint(selectedAgentId, u, v);
    },
    [actions, selectedAgentId],
  );

  return (
    <main
      className="flex-1 relative flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-stage)' }}
    >
      <StageTopHud />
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
        onSetCamera={actions.setCamera}
        onStepZoom={actions.stepZoom}
        onFloorClick={handleFloorClick}
        onPropClick={actions.handlePropClick}
        onSelectAgent={actions.selectAgent}
        onOpenRoomPicker={actions.openRoomPicker}
        onCloseRoomPicker={actions.closeRoomPicker}
        onRemoveRoom={actions.removeRoomAt}
      />
      <StageBottomHud />
    </main>
  );
};
