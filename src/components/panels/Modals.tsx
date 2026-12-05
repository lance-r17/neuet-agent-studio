import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  MODULE_CATALOG,
  TEAMS,
} from '../../engine/catalog';
import {
  getOrderedMcpModulesForRole,
  MCP_MODULES,
  ROLE_ORDER,
  ROLES_SPEC,
} from '../../engine/roles';
import { isFloorplanConnectedAfterRemoval } from '../../engine/spatialLoops';
import { THEMES } from '../../engine/themes';
import type { RoleId } from '../../engine/types';
import type { ViewportMode } from '../../hooks/useViewportMode';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedLoadouts,
  selectDisplayedSelectedAgentId,
  selectDisplayedStage,
  selectIsDisplayedViewLocked,
  useWorkspaceActions,
  useWorkspaceSelector,
} from '../../store/workspaceStore';
import { RoomMiniPreviewSvg } from '../furniture/RoomFurnitureRenderer';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { RoleTabButton } from './loadout/LoadoutPrimitives';

export const RoomPickerContent: React.FC<{
  embedded?: boolean;
}> = ({ embedded = false }) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const rooms = useWorkspaceSelector((s) => selectDisplayedStage(s).rooms);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const propState = useWorkspaceSelector((s) => selectDisplayedStage(s).propState);
  const agentLoadouts = useWorkspaceSelector(selectDisplayedLoadouts);
  const workspaceActions = useWorkspaceActions();

  if (!pickerTarget) return null;

  const T = THEMES[theme];
  const existingPickerRoom = rooms.find(
    (r) => r.ru === pickerTarget.ru && r.rv === pickerTarget.rv,
  );
  const isBridgeLocked =
    pickerTarget.mode === 'replace' && rooms.length > 1
      ? !isFloorplanConnectedAfterRemoval(rooms, pickerTarget.ru, pickerTarget.rv)
      : false;
  const bridgeLockTitle =
    'Bridge Room Module · Removing this module would split the Floorplan into unreachable islands';
  const cardBg = theme === 'cyber' ? 'rgba(18, 16, 36, 0.78)' : 'rgba(255, 255, 255, 0.72)';

  return (
    <div id={embedded ? 'roomPickerPopover' : undefined}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-lg flex items-center justify-center text-xs text-white font-bold shrink-0"
            style={{ background: 'var(--accent)' }}
          >
            +
          </span>
          <div className="min-w-0">
            <h3 id="pickerTitle" className="text-xs font-bold leading-tight truncate">
              {pickerTarget.mode === 'replace'
                ? `Swap Module at (${pickerTarget.ru}, ${pickerTarget.rv})`
                : `Add Room at Slot (${pickerTarget.ru}, ${pickerTarget.rv})`}
            </h3>
            <p id="pickerSub" className="text-[10px] truncate" style={{ color: 'var(--text-sub)' }}>
              {pickerTarget.mode === 'replace'
                ? 'Choose a visual layout below to replace this room'
                : 'Click a visual preview below to snap & auto-merge walls'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {pickerTarget.mode === 'replace' && rooms.length > 1 ? (
            <button
              id="pickerDeleteBtn"
              type="button"
              disabled={isBridgeLocked}
              data-bridge-locked={isBridgeLocked ? 'true' : 'false'}
              title={isBridgeLocked ? bridgeLockTitle : 'Remove this Room Module'}
              onClick={() => {
                if (isBridgeLocked) return;
                const { ru, rv } = pickerTarget;
                workspaceActions.closeRoomPicker();
                workspaceActions.removeRoomAt(ru, rv);
              }}
              className={`px-2 py-1 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 transition ${
                isBridgeLocked
                  ? 'opacity-55 cursor-not-allowed border'
                  : 'bg-rose-500/15 text-rose-500 hover:bg-rose-500/25'
              }`}
              style={
                isBridgeLocked
                  ? { borderColor: 'var(--border-col)', color: 'var(--text-sub)' }
                  : undefined
              }
            >
              {isBridgeLocked ? (
                <>
                  <VectorIconSvg
                    icon="ui_lock"
                    size={12}
                    theme={theme}
                    className="pointer-events-none"
                  />
                  <span>Bridge Locked</span>
                </>
              ) : (
                'Remove Room'
              )}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => workspaceActions.closeRoomPicker()}
            aria-label="Close room picker"
            className="w-6 h-6 rounded-lg flex items-center justify-center text-xs hover:opacity-75 transition"
            style={{ background: 'rgba(148,163,184,0.16)' }}
          >
            <VectorIconSvg icon="ui_close" size={16} className="pointer-events-none" />
          </button>
        </div>
      </div>

      {isBridgeLocked ? (
        <p
          data-testid="picker-bridge-lock-note"
          className="text-[10px] mt-1.5 px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5"
          style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
        >
          <VectorIconSvg
            icon="ui_lock"
            size={12}
            theme={theme}
            className="pointer-events-none shrink-0"
          />
          <span>
            Bridge Room Module: swap its layout freely, or remove a leaf module first to keep the
            Floorplan connected.
          </span>
        </p>
      ) : null}

      <div
        id="pickerGrid"
        className={`grid grid-cols-2 gap-2.5 mt-2.5 ${embedded ? '' : 'max-h-[min(62dvh,calc(var(--app-height,100dvh)-180px))] overflow-y-auto'} pr-0.5`}
      >
        {Object.values(MODULE_CATALOG).map((mod) => {
          const isCurrent = existingPickerRoom && existingPickerRoom.kind === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              data-testid={`picker-room-${mod.id}`}
              onClick={(ev) => {
                ev.stopPropagation();
                workspaceActions.confirmRoomSelection(mod.id);
              }}
              className="picker-card p-2 text-left flex flex-col justify-between cursor-pointer"
              style={{
                background: cardBg,
                ...(isCurrent
                  ? {
                      borderColor: 'var(--accent)',
                      boxShadow: '0 0 0 1.5px var(--accent)',
                    }
                  : {}),
              }}
            >
              <div
                className="w-full rounded-lg overflow-hidden mb-1.5 flex items-center justify-center"
                style={{ background: 'rgba(128,128,128,0.08)' }}
              >
                <RoomMiniPreviewSvg
                  kindId={mod.id}
                  T={T}
                  propState={propState}
                  agentLoadouts={agentLoadouts}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold truncate flex items-center gap-1.5 min-w-0">
                    <VectorIconSvg icon={mod.icon} size={15} className="pointer-events-none" />
                    <span className="truncate">{mod.name}</span>
                  </span>
                  {isCurrent ? (
                    <span
                      className="text-[9px] px-1.5 py-0.5 rounded font-bold text-white shrink-0"
                      style={{ background: 'var(--accent)' }}
                    >
                      Current
                    </span>
                  ) : null}
                </div>
                <div
                  className="text-[10px] truncate mt-0.5"
                  style={{ color: 'var(--text-sub)' }}
                >
                  {mod.desc}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ManageTeamContent: React.FC<{
  embedded?: boolean;
  onClose?: () => void;
}> = ({ embedded = false, onClose }) => {
  const teamId = useWorkspaceSelector((s) => s.displayedSquadId);
  const activeAgentIds = useWorkspaceSelector(selectDisplayedActiveAgentIds);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const workspaceActions = useWorkspaceActions();

  const curTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];
  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      workspaceActions.setManageTeamModalOpen(false);
    }
  };

  return (
    <div id={embedded ? 'manageTeamModal' : undefined}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
              style={{ background: 'var(--accent)' }}
            >
              TEAM ROSTER
            </span>
            <h3 className={`${embedded ? 'text-sm' : 'text-base'} font-bold`}>
              Manage Active Office Agents
            </h3>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-sub)' }}>
            Toggle any of the 10 calibrated Ligne Claire agents in or out of{' '}
            <b id="modalTeamNameLabel">{curTeam.name}</b>.
          </p>
        </div>
        {!embedded ? (
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close roster modal"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-xs hover:opacity-75 transition"
            style={{ background: 'rgba(148,163,184,0.18)' }}
          >
            <VectorIconSvg icon="ui_close" size={16} className="pointer-events-none" />
          </button>
        ) : null}
      </div>

      <div
        id="manageRosterGrid"
        className={`grid ${embedded ? 'grid-cols-1' : 'grid-cols-2 max-h-[min(58dvh,calc(var(--app-height,100dvh)-210px))] overflow-y-auto'} gap-2.5 pr-1`}
      >
        {AGENT_ORDER.map((id) => {
          const meta = AGENT_ROSTER[id];
          const defaultRoleSpec = ROLES_SPEC[meta.defaultRole];
          const active = activeAgentIds.includes(id);
          return (
            <button
              key={id}
              type="button"
              data-testid={`manage-agent-${id}`}
              disabled={isViewLocked}
              onClick={() => workspaceActions.toggleAgentInTeam(id)}
              className={`picker-card p-2.5 text-left flex items-center justify-between gap-2.5 ${
                isViewLocked ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
              }`}
              style={
                active
                  ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                  : undefined
              }
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FrontPortraitSvg agentId={id} size={38} className="pointer-events-none" />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    {meta.num} · {meta.name}
                  </div>
                  <div
                    className="text-[10px] truncate flex items-center gap-1"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    <VectorIconSvg
                      icon={defaultRoleSpec.icon}
                      size={11}
                      className="pointer-events-none"
                    />
                    <span className="truncate">{`${defaultRoleSpec.name} · ${meta.title}`}</span>
                  </div>
                </div>
              </div>
              <span
                className="px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 inline-flex items-center gap-1"
                style={
                  active
                    ? { background: 'var(--accent)', color: '#fff' }
                    : { background: 'rgba(148,163,184,0.18)', color: 'var(--text-sub)' }
                }
              >
                {active ? (
                  <>
                    <VectorIconSvg icon="ui_check" size={12} className="pointer-events-none" />
                    <span>Active</span>
                  </>
                ) : (
                  '+ Add'
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t"
        style={{ borderColor: 'var(--border-col)' }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isViewLocked}
            onClick={() => workspaceActions.deployAllTenAgents()}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
              isViewLocked ? 'opacity-50 cursor-not-allowed' : 'hover:opacity-85'
            }`}
            style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <VectorIconSvg icon="ui_sparkle" size={14} className="pointer-events-none" />
            <span>Deploy All 10 Agents</span>
          </button>
          <button
            type="button"
            disabled={isViewLocked}
            onClick={() => workspaceActions.resetTeamDefaultAgents()}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
              isViewLocked ? 'opacity-50 cursor-not-allowed' : 'hover:opacity-85'
            }`}
            style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
          >
            Reset Default Squad
          </button>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white hover:opacity-90 transition"
          style={{ background: 'var(--accent)' }}
        >
          Done
        </button>
      </div>
    </div>
  );
};

export const RoleCodexContent: React.FC<{
  embedded?: boolean;
  onClose?: () => void;
}> = ({ embedded = false, onClose }) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const selectedAgentRole = useWorkspaceSelector((s) => {
    const sel = selectDisplayedSelectedAgentId(s);
    return selectDisplayedLoadouts(s)[sel]?.role ?? 'orchestrator';
  });
  const workspaceActions = useWorkspaceActions();

  const [activeRole, setActiveRole] = useState<RoleId>(selectedAgentRole);
  const R = ROLES_SPEC[activeRole];

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      workspaceActions.setRoleCodexModalOpen(false);
    }
  };

  const orderedMcpIds = getOrderedMcpModulesForRole(activeRole);
  const allowedMcpIds = orderedMcpIds.filter((mId) => R.mcpAccess[mId].allowed);
  const blockedMcpIds = orderedMcpIds.filter((mId) => !R.mcpAccess[mId].allowed);
  const roleDefaultAgents = AGENT_ORDER.filter((aId) => AGENT_ROSTER[aId].defaultRole === activeRole);

  return (
    <div id={embedded ? 'roleCodexModal' : undefined}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
              style={{ background: R.color }}
            >
              5-ROLE GOVERNANCE
            </span>
            <h3 className={`${embedded ? 'text-sm' : 'text-base'} font-bold`}>Role Loadouts</h3>
            <span
              className="text-[11px] font-mono px-2 py-0.5 rounded-full"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Read-Only Reference
            </span>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-sub)' }}>
            Each governing <b>Role</b> locks Slot 1 to a primary terminal and scopes whitelisted{' '}
            <b>MCP Modules</b> and collaboration <b>Protocols</b>.
          </p>
        </div>
        {!embedded ? (
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close role loadouts"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-xs hover:opacity-75 transition"
            style={{ background: 'rgba(148,163,184,0.18)' }}
          >
            <VectorIconSvg icon="ui_close" size={16} className="pointer-events-none" />
          </button>
        ) : null}
      </div>

      <div
        role="tablist"
        aria-label="Governing Roles"
        className="flex flex-wrap gap-1.5 mb-3"
      >
        {ROLE_ORDER.map((rId) => {
          const spec = ROLES_SPEC[rId];
          const count = AGENT_ORDER.filter((aId) => AGENT_ROSTER[aId].defaultRole === rId).length;
          return (
            <RoleTabButton
              key={rId}
              roleId={rId}
              name={spec.name}
              count={count}
              accentColor={spec.color}
              active={activeRole === rId}
              role="tab"
              theme={theme}
              onClick={setActiveRole}
            />
          );
        })}
      </div>

      <div
        id="roleCodexGrid"
        className={`grid ${
          embedded
            ? 'grid-cols-1 gap-3'
            : 'grid-cols-12 gap-3 max-h-[min(58dvh,calc(var(--app-height,100dvh)-230px))] overflow-y-auto pr-1'
        }`}
      >
        {/* Column 1: Slot 01 Locked Terminal & Station Affinity */}
        <div
          className={`${embedded ? '' : 'col-span-4'} p-3.5 rounded-2xl border flex flex-col justify-between gap-3`}
          style={{ borderColor: 'var(--border-col)', background: 'rgba(128,128,128,0.04)' }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded bg-rose-500/15 text-rose-500">
                SLOT 01 · ROLE-LOCKED PRIMARY
              </span>
            </div>

            <div
              className="p-3 rounded-xl border flex items-start gap-3 mb-2.5"
              style={{ borderColor: R.color, background: 'var(--bg-panel)' }}
            >
              <div
                className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0"
                style={{ borderColor: 'var(--border-col)', background: 'rgba(128,128,128,0.08)' }}
              >
                <VectorIconSvg
                  icon={R.lockedPrimary.icon}
                  size={30}
                  theme={theme}
                  className="pointer-events-none"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">{R.lockedPrimary.name}</div>
                <p
                  className="text-[11px] leading-relaxed mt-0.5"
                  style={{ color: 'var(--text-sub)' }}
                >
                  {R.lockedPrimary.desc}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {roleDefaultAgents.map((aId) => {
                const aMeta = AGENT_ROSTER[aId];
                return (
                  <span
                    key={aId}
                    className="px-2 py-1 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1.5"
                    style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
                  >
                    <FrontPortraitSvg agentId={aId} size={20} theme={theme} />
                    <span>{aMeta.name}</span>
                  </span>
                );
              })}
            </div>
          </div>

          <div
            className="p-2.5 rounded-xl border text-[11px] space-y-1"
            style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
          >
            <div className="font-bold flex items-center justify-between gap-2">
              <span>Station Affinity</span>
              <span className="font-mono text-[9.5px]" style={{ color: 'var(--accent)' }}>
                DOCKABLE
              </span>
            </div>
            <div style={{ color: 'var(--text-sub)' }}>{R.stationAffinity}</div>
            <div
              className="pt-1 border-t font-mono text-[10px]"
              style={{ borderColor: 'var(--border-col)', color: 'var(--accent)' }}
            >
              Runtime: {R.backendMap}
            </div>
          </div>
        </div>

        {/* Column 2: Slot 02 Whitelisted & Blocked MCP Modules */}
        <div
          className={`${embedded ? '' : 'col-span-5'} p-3.5 rounded-2xl border flex flex-col justify-between gap-3`}
          style={{ borderColor: 'var(--border-col)', background: 'rgba(128,128,128,0.04)' }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span
                className="text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                SLOT 02 · WHITELISTED MCP MODULES
              </span>
              <span className="text-[10px] font-mono" style={{ color: 'var(--text-sub)' }}>
                {allowedMcpIds.length} Allowed · {blockedMcpIds.length} Isolated
              </span>
            </div>

            <div className="space-y-2 mb-3">
              {allowedMcpIds.map((modId) => {
                const mod = MCP_MODULES[modId];
                const access = R.mcpAccess[modId];
                if (!access.allowed) return null;
                return (
                  <div
                    key={modId}
                    className="p-2.5 rounded-xl border flex items-start gap-2.5"
                    style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
                  >
                    <div
                      className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                      style={{ borderColor: 'var(--border-col)', background: 'rgba(128,128,128,0.08)' }}
                    >
                      <VectorIconSvg
                        icon={mod.icon}
                        size={22}
                        theme={theme}
                        className="pointer-events-none"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold">{mod.name}</span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[9px] font-bold font-mono shrink-0"
                          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {access.tag}
                        </span>
                      </div>
                      <p
                        className="text-[10.5px] leading-snug mt-0.5"
                        style={{ color: 'var(--text-sub)' }}
                      >
                        {access.effect}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-2.5 border-t" style={{ borderColor: 'var(--border-col)' }}>
            <div
              className="text-[10px] font-bold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-sub)' }}
            >
              Permission-Isolated Cross-Role Modules
            </div>
            <div className={`grid ${embedded ? 'grid-cols-1' : 'grid-cols-2'} gap-1.5`}>
              {blockedMcpIds.map((modId) => {
                const mod = MCP_MODULES[modId];
                const access = R.mcpAccess[modId];
                if (access.allowed) return null;
                return (
                  <div
                    key={modId}
                    className="p-2 rounded-xl border opacity-75 flex items-start gap-2"
                    style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
                  >
                    <VectorIconSvg
                      icon="ui_lock"
                      size={16}
                      theme={theme}
                      className="pointer-events-none shrink-0 mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold line-through">{mod.name}</div>
                      <div
                        className="text-[10px] leading-snug mt-0.5"
                        style={{ color: 'var(--text-sub)' }}
                      >
                        {access.reason}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Column 3: Slot 03 Collaboration & Approval Gate Protocols */}
        <div
          className={`${embedded ? '' : 'col-span-3'} p-3.5 rounded-2xl border flex flex-col justify-between gap-3`}
          style={{ borderColor: 'var(--border-col)', background: 'rgba(128,128,128,0.04)' }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500">
                SLOT 03 · PROTOCOLS
              </span>
            </div>

            <div className="space-y-2">
              {R.protocols.map((proto) => (
                <div
                  key={proto.id}
                  className="p-2.5 rounded-xl border"
                  style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <VectorIconSvg
                      icon={proto.icon}
                      size={20}
                      theme={theme}
                      className="pointer-events-none shrink-0"
                    />
                    <span className="text-xs font-bold">{proto.name}</span>
                  </div>
                  <p
                    className="text-[10.5px] leading-relaxed"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    {proto.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div
            className="p-2.5 rounded-xl border border-dashed text-[10.5px] leading-snug"
            style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
          >
            Protocols govern peer review, <b>Dossier</b> handoffs, multi-Agent consensus, and{' '}
            <b>Approval Gates</b> across connected <b>Room Modules</b>.
          </div>
        </div>
      </div>

      {!embedded ? (
        <div
          className="flex items-center justify-end gap-2 mt-4 pt-3 border-t"
          style={{ borderColor: 'var(--border-col)' }}
        >
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white hover:opacity-90 transition"
            style={{ background: 'var(--accent)' }}
          >
            Back to Office
          </button>
        </div>
      ) : null}
    </div>
  );
};

export const WorkspaceModals: React.FC<{
  viewportMode?: ViewportMode;
}> = ({ viewportMode = 'desktop' }) => {
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const manageTeamModalOpen = useWorkspaceSelector((s) => s.manageTeamModalOpen);
  const roleCodexModalOpen = useWorkspaceSelector((s) => s.roleCodexModalOpen);
  const workspaceActions = useWorkspaceActions();

  const popRef = useRef<HTMLDivElement | null>(null);
  const [popPos, setPopPos] = useState<{ left: number; top: number }>({ left: 120, top: 96 });

  useLayoutEffect(() => {
    if (viewportMode !== 'desktop' || !pickerTarget) return;

    const updatePopoverPosition = () => {
      const popEl = popRef.current;
      const shellEl =
        (popEl?.closest('[data-testid="desktop-shell"]') as HTMLElement | null) ??
        (typeof document !== 'undefined'
          ? (document.querySelector('[data-testid="desktop-shell"]') as HTMLElement | null)
          : null);
      const shellRect = shellEl?.getBoundingClientRect();
      const shellLeft = shellRect?.left ?? 0;
      const shellTop = shellRect?.top ?? 0;
      const shellW = shellEl?.clientWidth || Math.round(shellRect?.width ?? 1280);
      const shellH = shellEl?.clientHeight || Math.round(shellRect?.height ?? 800);

      const margin = 12;
      const popW = Math.min(popEl?.offsetWidth || 392, Math.max(1, shellW - margin * 2));
      const popH = popEl?.offsetHeight || 380;

      const relAnchorX = pickerTarget.anchorX - shellLeft;
      const relAnchorY = pickerTarget.anchorY - shellTop;

      let left = relAnchorX + 18;
      if (left + popW > shellW - margin) {
        left = relAnchorX - popW - 18;
      }
      left = Math.max(margin, Math.min(Math.max(margin, shellW - popW - margin), left));

      const maxTop = Math.max(margin, shellH - popH - margin);
      const minTop = Math.min(66, maxTop);
      let top = relAnchorY - popH * 0.35;
      top = Math.max(minTop, Math.min(maxTop, top));

      setPopPos({ left: Math.round(left), top: Math.round(top) });
    };

    updatePopoverPosition();

    if (typeof window === 'undefined') return undefined;
    const vv = window.visualViewport;
    window.addEventListener?.('resize', updatePopoverPosition);
    vv?.addEventListener?.('resize', updatePopoverPosition);
    vv?.addEventListener?.('scroll', updatePopoverPosition);
    return () => {
      window.removeEventListener?.('resize', updatePopoverPosition);
      vv?.removeEventListener?.('resize', updatePopoverPosition);
      vv?.removeEventListener?.('scroll', updatePopoverPosition);
    };
  }, [pickerTarget, viewportMode]);

  if (viewportMode === 'mobile') {
    return null;
  }

  return (
    <>
      {pickerTarget ? (
        <div
          id="roomPickerPopover"
          ref={popRef}
          className="absolute z-50 w-[392px] max-w-[calc(100%-24px)] ui-card p-3.5 shadow-2xl room-picker-pop"
          style={{
            borderColor: 'var(--accent)',
            left: `${popPos.left}px`,
            top: `${popPos.top}px`,
          }}
        >
          <RoomPickerContent />
        </div>
      ) : null}

      {manageTeamModalOpen ? (
        <div
          id="manageTeamModal"
          className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) workspaceActions.setManageTeamModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-2xl ui-card p-5 shadow-2xl room-picker-pop"
            style={{ borderColor: 'var(--accent)' }}
          >
            <ManageTeamContent />
          </div>
        </div>
      ) : null}

      {roleCodexModalOpen ? (
        <div
          id="roleCodexModal"
          className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) workspaceActions.setRoleCodexModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-5xl ui-card p-5 shadow-2xl room-picker-pop"
            style={{ borderColor: 'var(--accent)' }}
          >
            <RoleCodexContent />
          </div>
        </div>
      ) : null}
    </>
  );
};
