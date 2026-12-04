import React from 'react';
import { AGENT_ROSTER, MODULE_CATALOG, PROP_METADATA } from '../../engine/catalog';
import {
  getOrderedMcpModulesForRole,
  MCP_MODULES,
  PROTOCOLS,
  ROLE_ORDER,
  ROLES_SPEC,
} from '../../engine/roles';
import { isFloorplanConnectedAfterRemoval } from '../../engine/spatialLoops';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedArchivedOutputs,
  selectDisplayedLoadouts,
  selectDisplayedSelectedAgentId,
  selectDisplayedStage,
  selectIsDisplayedViewLocked,
  useWorkspaceActions,
  useWorkspaceSelector,
} from '../../store/workspaceStore';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import {
  LoadoutSlotTile,
  McpModuleOption,
  ProtocolOption,
  RoleTabButton,
} from './loadout/LoadoutPrimitives';

export const InspectorPanelContent: React.FC<{
  compactPeek?: boolean;
  onExpandFromPeek?: () => void;
}> = ({ compactPeek = false, onExpandFromPeek }) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const inspectorMode = useWorkspaceSelector((s) => s.inspectorMode);
  const selectedAgentId = useWorkspaceSelector(selectDisplayedSelectedAgentId);
  const displayedStage = useWorkspaceSelector(selectDisplayedStage);
  const agents = displayedStage.agents;
  const agentLoadouts = useWorkspaceSelector(selectDisplayedLoadouts);
  const openLoadoutSlot = useWorkspaceSelector((s) => s.openLoadoutSlot);
  const lastInspectedProp = useWorkspaceSelector((s) => s.lastInspectedProp);
  const inspectedPropBadge = useWorkspaceSelector((s) => s.inspectedPropBadge);
  const inspectedPropDesc = useWorkspaceSelector((s) => s.inspectedPropDesc);
  const displayedOutputs = useWorkspaceSelector(selectDisplayedArchivedOutputs);
  const liveArchivedOutputCount = useWorkspaceSelector((s) => s.archivedOutputCount);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const archivedOutputCount = isViewLocked ? displayedOutputs.length : liveArchivedOutputCount;
  const workspaceActions = useWorkspaceActions();

  const meta = AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara;
  const ag = agents[selectedAgentId];
  const ld = agentLoadouts[selectedAgentId];
  const roleSpec = ROLES_SPEC[ld.role];
  const activeMcp = MCP_MODULES[ld.mcp];
  const activeProto =
    roleSpec.protocols.find((p) => p.id === ld.protocol) ?? roleSpec.protocols[0];

  const propInfo = PROP_METADATA[lastInspectedProp];

  const inspTitle =
    inspectorMode === 'agent' ? `${meta.name} · ${meta.code}` : propInfo.title;
  const inspBadge =
    inspectorMode === 'agent' ? ag?.status || 'READY' : inspectedPropBadge;
  const inspDesc =
    inspectorMode === 'agent'
      ? `${ag?.activity || 'Standing by'}. Seated equipment deploys onto ${meta.name}'s Station.`
      : inspectedPropDesc;

  if (compactPeek) {
    return (
      <div data-testid="inspector-peek-strip" className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="peek-expand-trigger"
          onClick={onExpandFromPeek}
          className="flex items-center gap-2 min-w-0 flex-1 text-left"
        >
          {inspectorMode === 'agent' ? (
            <span id="inspIcon" className="shrink-0 flex items-center justify-center">
              <FrontPortraitSvg
                agentId={selectedAgentId}
                size={32}
                className="pointer-events-none"
              />
            </span>
          ) : (
            <span
              id="inspIcon"
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-soft)' }}
            >
              <VectorIconSvg icon={propInfo.icon} size={18} className="pointer-events-none" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div id="inspTitle" className="text-xs font-bold truncate">
              {inspTitle}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                id="inspStateBadge"
                className="text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0"
                style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#10b981' }}
              >
                {inspBadge}
              </span>
              <span
                id="inspModule"
                className="text-[10px] truncate"
                style={{ color: 'var(--text-sub)' }}
              >
                {inspectorMode === 'agent'
                  ? `${roleSpec.name} · ${meta.title}`
                  : propInfo.mod}
              </span>
            </div>
          </div>
        </button>

        {inspectorMode === 'agent' ? (
          <button
            type="button"
            data-testid="peek-primary-action"
            onClick={() => workspaceActions.dispatchSelectedAgentTo('coffee')}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white shrink-0 inline-flex items-center gap-1"
            style={{ background: 'var(--accent)' }}
          >
            <VectorIconSvg
              icon="prop_coffee_cart"
              size={13}
              className="pointer-events-none"
            />
            <span>Coffee</span>
          </button>
        ) : (
          <button
            id="inspActionBtn"
            type="button"
            data-testid="peek-primary-action"
            onClick={() => workspaceActions.triggerInspectedProp()}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white shrink-0 inline-flex items-center gap-1"
            style={{ background: 'var(--accent)' }}
          >
            <VectorIconSvg icon="ui_sparkle" size={13} className="pointer-events-none" />
            <span>Toggle</span>
          </button>
        )}
      </div>
    );
  }

  const orderedMcpIds = getOrderedMcpModulesForRole(ld.role);

  return (
    <div className="ui-card p-3.5">
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {inspectorMode === 'agent' ? (
            <span id="inspIcon" className="shrink-0 flex items-center justify-center">
              <FrontPortraitSvg
                agentId={selectedAgentId}
                size={40}
                className="pointer-events-none"
              />
            </span>
          ) : (
            <span
              id="inspIcon"
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-soft)' }}
            >
              <VectorIconSvg icon={propInfo.icon} size={22} className="pointer-events-none" />
            </span>
          )}
          <div className="min-w-0">
            <div id="inspTitle" className="text-xs font-bold truncate">
              {inspTitle}
            </div>
            <div
              id="inspModule"
              className="text-[11px] truncate flex items-center gap-1"
              style={{ color: 'var(--text-sub)' }}
            >
              {inspectorMode === 'agent' ? (
                <>
                  <VectorIconSvg
                    icon={roleSpec.icon}
                    size={14}
                    className="pointer-events-none"
                  />
                  <span className="truncate">{`${roleSpec.name} · ${meta.title}`}</span>
                </>
              ) : (
                <span className="truncate">{`${propInfo.mod} · Interactive Asset`}</span>
              )}
            </div>
          </div>
        </div>
        <span
          id="inspStateBadge"
          className="text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0"
          style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#10b981' }}
        >
          {inspBadge}
        </span>
      </div>
      <p
        id="inspDesc"
        className="text-[11px] leading-relaxed mb-2.5"
        style={{ color: 'var(--text-sub)' }}
      >
        {inspDesc}
      </p>

      {inspectorMode === 'agent' ? (
        <div id="inspAgentControls" className="space-y-2.5">
          <div
            className="p-2.5 rounded-xl border"
            style={{ borderColor: 'var(--border-col)', background: 'rgba(128,128,128,0.04)' }}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span
                className="text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-sub)' }}
              >
                Governing Role
              </span>
              <span
                className="text-[9.5px] font-mono font-semibold"
                style={{ color: roleSpec.color }}
              >
                {isViewLocked ? 'Bound Thread · Read-Only' : '5-Role Governance'}
              </span>
            </div>

            <div id="roleSelectorPills" className="flex flex-wrap gap-1.5 mb-2.5">
              {ROLE_ORDER.map((rId) => {
                const rSpec = ROLES_SPEC[rId];
                return (
                  <RoleTabButton
                    key={rId}
                    roleId={rId}
                    name={rSpec.name}
                    accentColor={rSpec.color}
                    active={ld.role === rId}
                    disabled={isViewLocked}
                    role="button"
                    theme={theme}
                    onClick={(nextRole) => workspaceActions.assignRoleToSelected(nextRole)}
                  />
                );
              })}
            </div>

            <div
              className="text-[10px] font-bold uppercase tracking-wider mb-1.5 flex items-center justify-between"
              style={{ color: 'var(--text-sub)' }}
            >
              <span>3-Slot Loadout</span>
              <span className="font-normal opacity-75">
                {isViewLocked ? 'Locked on bound view' : 'Slot 1 locked · Tap 2 or 3'}
              </span>
            </div>

            <div id="loadoutSlotsGrid" className="grid grid-cols-3 gap-1.5">
              <LoadoutSlotTile
                slot="primary"
                icon={roleSpec.lockedPrimary.icon}
                label={roleSpec.lockedPrimary.name}
                locked
                accentColor={roleSpec.color}
                theme={theme}
              />
              <LoadoutSlotTile
                slot="mcp"
                icon={activeMcp.icon}
                label={activeMcp.name}
                locked={isViewLocked}
                active={openLoadoutSlot === 'mcp'}
                accentColor={roleSpec.color}
                theme={theme}
                onClick={() => workspaceActions.toggleSlotDrawer('mcp')}
              />
              <LoadoutSlotTile
                slot="protocol"
                icon={PROTOCOLS[ld.protocol].icon}
                label={activeProto.name}
                locked={isViewLocked}
                active={openLoadoutSlot === 'protocol'}
                accentColor={roleSpec.color}
                theme={theme}
                onClick={() => workspaceActions.toggleSlotDrawer('protocol')}
              />
            </div>

            {openLoadoutSlot === 'mcp' ? (
              <div
                id="slotItemPickerDrawer"
                data-testid="loadout-drawer-mcp"
                className="mt-2.5 pt-2.5 border-t"
                style={{ borderColor: 'var(--border-col)' }}
              >
                <div className="text-[10px] font-bold mb-1.5 flex items-center justify-between">
                  <span>Slot 2 · Role-Whitelisted MCP Modules</span>
                  <button
                    type="button"
                    onClick={() => workspaceActions.toggleSlotDrawer(null)}
                    className="text-[10px] opacity-70 hover:opacity-100 inline-flex items-center gap-1"
                  >
                    <VectorIconSvg icon="ui_close" size={12} className="pointer-events-none" />
                    <span>Close</span>
                  </button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {orderedMcpIds.map((modId) => {
                    const mod = MCP_MODULES[modId];
                    const access = roleSpec.mcpAccess[modId];
                    return (
                      <McpModuleOption
                        key={modId}
                        moduleId={modId}
                        name={mod.name}
                        icon={mod.icon}
                        tag={access.allowed ? access.tag : undefined}
                        effect={access.allowed ? access.effect : undefined}
                        active={ld.mcp === modId}
                        locked={!access.allowed}
                        lockReason={!access.allowed ? access.reason : undefined}
                        theme={theme}
                        onSelect={(nextModId) => workspaceActions.equipMcpModule(nextModId)}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}

            {openLoadoutSlot === 'protocol' ? (
              <div
                id="slotItemPickerDrawer"
                data-testid="loadout-drawer-protocol"
                className="mt-2.5 pt-2.5 border-t"
                style={{ borderColor: 'var(--border-col)' }}
              >
                <div className="text-[10px] font-bold mb-1.5 flex items-center justify-between">
                  <span>Slot 3 · Collaboration &amp; Gate Protocols</span>
                  <button
                    type="button"
                    onClick={() => workspaceActions.toggleSlotDrawer(null)}
                    className="text-[10px] opacity-70 hover:opacity-100 inline-flex items-center gap-1"
                  >
                    <VectorIconSvg icon="ui_close" size={12} className="pointer-events-none" />
                    <span>Close</span>
                  </button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {roleSpec.protocols.map((proto) => (
                    <ProtocolOption
                      key={proto.id}
                      protocolId={proto.id}
                      name={proto.name}
                      description={proto.desc}
                      icon={proto.icon}
                      active={ld.protocol === proto.id}
                      theme={theme}
                      onSelect={(nextProtoId) => workspaceActions.equipProtocol(nextProtoId)}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <div
              data-testid="inspector-station-affinity"
              className="mt-2.5 p-2 rounded-xl border flex items-center justify-between gap-2 text-[10.5px]"
              style={{ background: 'var(--accent-soft)', borderColor: 'var(--border-col)' }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <VectorIconSvg
                  icon="ui_room_focus"
                  size={15}
                  theme={theme}
                  className="pointer-events-none"
                />
                <span className="font-semibold truncate">
                  Station: {roleSpec.stationAffinity}
                </span>
              </div>
              <span
                className="text-[9.5px] font-mono font-bold shrink-0"
                style={{ color: 'var(--accent)' }}
              >
                {ag?.chairSlot ? 'DOCKED' : 'MOBILE'}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div
              className="text-[10px] font-bold uppercase tracking-wide"
              style={{ color: 'var(--text-sub)' }}
            >
              Send Agent to Station
            </div>
            <div data-testid="inspector-dispatch-grid" className="grid grid-cols-5 gap-1">
              <button
                type="button"
                data-testid="inspector-dispatch-desk"
                onClick={() => workspaceActions.dispatchSelectedAgentTo('desk')}
                className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex flex-col items-center justify-center gap-0.5 min-w-0"
                style={{ borderColor: 'var(--border-col)' }}
                title="Work at Desk"
              >
                <VectorIconSvg icon="prop_collab_desk" size={13} className="pointer-events-none" />
                <span className="truncate max-w-full">Desk</span>
              </button>
              <button
                type="button"
                data-testid="inspector-dispatch-coffee"
                onClick={() => workspaceActions.dispatchSelectedAgentTo('coffee')}
                className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex flex-col items-center justify-center gap-0.5 min-w-0"
                style={{ borderColor: 'var(--border-col)' }}
                title="Grab Coffee"
              >
                <VectorIconSvg icon="prop_coffee_cart" size={13} className="pointer-events-none" />
                <span className="truncate max-w-full">Coffee</span>
              </button>
              <button
                type="button"
                data-testid="inspector-dispatch-board"
                onClick={() => workspaceActions.dispatchSelectedAgentTo('board')}
                className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex flex-col items-center justify-center gap-0.5 min-w-0"
                style={{ borderColor: 'var(--border-col)' }}
                title="Present at Board"
              >
                <VectorIconSvg icon="prop_whiteboard" size={13} className="pointer-events-none" />
                <span className="truncate max-w-full">Board</span>
              </button>
              <button
                type="button"
                data-testid="inspector-dispatch-sofa"
                onClick={() => workspaceActions.dispatchSelectedAgentTo('sofa')}
                className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex flex-col items-center justify-center gap-0.5 min-w-0"
                style={{ borderColor: 'var(--border-col)' }}
                title="Lounge Sofa"
              >
                <VectorIconSvg icon="prop_sofa" size={13} className="pointer-events-none" />
                <span className="truncate max-w-full">Sofa</span>
              </button>
              <button
                type="button"
                data-testid="inspector-dispatch-arcade"
                onClick={() => workspaceActions.dispatchSelectedAgentTo('arcade')}
                className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex flex-col items-center justify-center gap-0.5 min-w-0"
                style={{ borderColor: 'var(--border-col)' }}
                title="Play Arcade"
              >
                <VectorIconSvg icon="prop_arcade" size={13} className="pointer-events-none" />
                <span className="truncate max-w-full">Arcade</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="inspector-relay-dossier-btn"
              onClick={() => workspaceActions.triggerDossierRelay({ kind: 'dossier' })}
              className="py-1.5 px-2 rounded-lg text-[10.5px] font-semibold border hover:opacity-85 transition flex items-center justify-center gap-1.5"
              style={{ borderColor: 'var(--border-col)', background: 'var(--accent-soft)' }}
              title="Relay Dossier across Floorplan to downstream Agent"
            >
              <VectorIconSvg
                icon="proto_handoff"
                size={13}
                theme={theme}
                className="pointer-events-none"
              />
              <span>Relay Dossier</span>
            </button>
            <button
              type="button"
              data-testid="inspector-seal-output-btn"
              onClick={() => {
                workspaceActions.dispatchSelectedAgentTo('outbox');
                workspaceActions.triggerDossierRelay({ kind: 'output', silentToast: true });
              }}
              className="py-1.5 px-2 rounded-lg text-[10.5px] font-semibold border hover:opacity-85 transition flex items-center justify-center gap-1.5"
              style={{ borderColor: 'var(--border-col)' }}
              title="Seal verified Output at Outbox Station"
            >
              <VectorIconSvg
                icon="prop_boxes"
                size={13}
                theme={theme}
                className="pointer-events-none"
              />
              <span>{`Outbox (#${archivedOutputCount})`}</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          id="inspActionBtn"
          type="button"
          onClick={() => workspaceActions.triggerInspectedProp()}
          className="w-full py-1.5 rounded-xl text-xs font-semibold text-white transition hover:opacity-90 flex items-center justify-center gap-1.5"
          style={{ background: 'var(--accent)' }}
        >
          <VectorIconSvg icon="ui_sparkle" size={14} className="pointer-events-none" />
          <span>Toggle Prop State</span>
        </button>
      )}
    </div>
  );
};

export const ConnectedModulesContent: React.FC<{
  onSwapRoom?: (ru: number, rv: number, anchorX: number, anchorY: number) => void;
  maxHeightClass?: string;
}> = ({ onSwapRoom, maxHeightClass = 'max-h-32' }) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const rooms = useWorkspaceSelector((s) => selectDisplayedStage(s).rooms);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const workspaceActions = useWorkspaceActions();

  return (
    <div>
      <div
        className="flex items-center justify-between text-[10px] font-bold tracking-wider uppercase px-1 mb-1"
        style={{ color: 'var(--text-sub)' }}
      >
        <span>CONNECTED MODULES</span>
        <span id="activeRoomCountTag">{rooms.length} ROOMS</span>
      </div>
      <div
        id="splicedRoomsList"
        className={`ui-card p-2.5 flex flex-col gap-1.5 ${maxHeightClass} overflow-y-auto`}
      >
        {rooms.map((r) => {
          const mod = MODULE_CATALOG[r.kind];
          const isBridgeLocked = !isFloorplanConnectedAfterRemoval(rooms, r.ru, r.rv);
          const removeDisabled = isViewLocked || isBridgeLocked;
          const removeTitle = isViewLocked
            ? 'Floorplan locked on bound Thread view'
            : isBridgeLocked
              ? 'Bridge Room Module · Removing this module would split the Floorplan into unreachable islands'
              : `Remove ${mod.name}`;
          return (
            <div
              key={`${r.ru}_${r.rv}`}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-xs"
              style={{ borderColor: 'var(--border-col)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <VectorIconSvg icon={mod.icon} size={16} className="pointer-events-none" />
                <span className="font-semibold truncate">{mod.name}</span>
                <span className="text-[10px] font-mono opacity-55">
                  ({r.ru},{r.rv})
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid={`module-swap-${r.ru}-${r.rv}`}
                  disabled={isViewLocked}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (isViewLocked) return;
                    if (onSwapRoom) {
                      onSwapRoom(r.ru, r.rv, ev.clientX, ev.clientY);
                    } else {
                      workspaceActions.openRoomPicker(
                        r.ru,
                        r.rv,
                        'replace',
                        ev.clientX,
                        ev.clientY,
                        true,
                      );
                    }
                  }}
                  className={`text-[11px] font-semibold px-1.5 ${
                    isViewLocked ? 'opacity-45 cursor-not-allowed' : 'hover:opacity-75'
                  }`}
                  style={{ color: 'var(--accent)' }}
                >
                  Swap
                </button>
                {rooms.length > 1 ? (
                  <button
                    type="button"
                    data-testid={`module-remove-${r.ru}-${r.rv}`}
                    data-bridge-locked={isBridgeLocked ? 'true' : 'false'}
                    disabled={removeDisabled}
                    title={removeTitle}
                    aria-label={removeDisabled ? `${mod.name} locked` : `Remove ${mod.name}`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (removeDisabled) return;
                      workspaceActions.removeRoomAt(r.ru, r.rv);
                    }}
                    className={`text-[11px] font-bold px-1 flex items-center justify-center ${
                      removeDisabled
                        ? 'opacity-50 cursor-not-allowed'
                        : 'text-rose-500 hover:opacity-75'
                    }`}
                  >
                    <VectorIconSvg
                      icon={removeDisabled ? 'ui_lock' : 'ui_trash'}
                      size={13}
                      theme={theme}
                      className="pointer-events-none"
                    />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ActiveRosterContent: React.FC<{
  onManageTeam?: () => void;
}> = ({ onManageTeam }) => {
  const activeAgentIds = useWorkspaceSelector(selectDisplayedActiveAgentIds);
  const agents = useWorkspaceSelector((s) => selectDisplayedStage(s).agents);
  const agentLoadouts = useWorkspaceSelector(selectDisplayedLoadouts);
  const selectedAgentId = useWorkspaceSelector(selectDisplayedSelectedAgentId);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const workspaceActions = useWorkspaceActions();

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div
        className="flex items-center justify-between text-[10px] font-bold tracking-wider uppercase px-1 mb-1"
        style={{ color: 'var(--text-sub)' }}
      >
        <span>ACTIVE TEAM ROSTER</span>
        <button
          type="button"
          data-testid="open-manage-team-btn"
          disabled={isViewLocked}
          aria-disabled={isViewLocked ? true : undefined}
          title={isViewLocked ? 'Squad Roster locked on bound Thread view' : 'Manage active roster'}
          onClick={() => {
            if (isViewLocked) return;
            if (onManageTeam) {
              onManageTeam();
            } else {
              workspaceActions.setManageTeamModalOpen(true);
            }
          }}
          className={`font-bold ${isViewLocked ? 'opacity-45 cursor-not-allowed' : 'hover:underline'}`}
          style={{ color: 'var(--accent)' }}
        >
          {isViewLocked ? 'Roster Locked' : '+ Manage (10)'}
        </button>
      </div>
      <div
        id="activeRosterSidebar"
        className="ui-card p-2.5 flex-1 overflow-y-auto flex flex-col gap-1.5"
      >
        {activeAgentIds.map((id) => {
          const agMeta = AGENT_ROSTER[id];
          const agState = agents[id];
          const agLd = agentLoadouts[id];
          const agRole = ROLES_SPEC[agLd.role];
          const isSel = selectedAgentId === id;

          return (
            <div
              key={id}
              data-testid={`roster-agent-${id}`}
              onClick={() => workspaceActions.selectAgent(id)}
              className="px-2.5 py-1.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition hover:scale-[1.01]"
              style={{
                borderColor: isSel ? 'var(--accent)' : 'var(--border-col)',
                background: isSel ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FrontPortraitSvg agentId={id} size={30} className="pointer-events-none" />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate flex items-center gap-1">
                    <span>{agMeta.name}</span>
                    <span className="inline-flex items-center gap-0.5 opacity-85">
                      <VectorIconSvg
                        icon={agRole.lockedPrimary.icon}
                        size={12}
                        className="pointer-events-none"
                      />
                      <VectorIconSvg
                        icon={MCP_MODULES[agLd.mcp].icon}
                        size={12}
                        className="pointer-events-none"
                      />
                      <VectorIconSvg
                        icon={PROTOCOLS[agLd.protocol].icon}
                        size={12}
                        className="pointer-events-none"
                      />
                    </span>
                  </div>
                  <div
                    className="text-[10px] truncate flex items-center gap-1"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    <VectorIconSvg
                      icon={agRole.icon}
                      size={11}
                      className="pointer-events-none"
                    />
                    <span className="truncate">
                      {`${agRole.name} · ${agState ? agState.activity : agMeta.title}`}
                    </span>
                  </div>
                </div>
              </div>
              <span
                className="text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0"
                style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981' }}
              >
                {agState ? agState.status : 'READY'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
