import React from 'react';
import {
  AGENT_ROSTER,
  evaluateSynergiesForLoadout,
  LOADOUT_ITEMS,
  MODULE_CATALOG,
  PROP_METADATA,
  ROLE_CLASSES,
} from '../../engine/catalog';
import type { LoadoutItemId, RoleClassId, SlotType } from '../../engine/types';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export const InspectorPanelContent: React.FC<{
  compactPeek?: boolean;
  onExpandFromPeek?: () => void;
}> = ({ compactPeek = false, onExpandFromPeek }) => {
  const inspectorMode = useWorkspaceSelector((s) => s.inspectorMode);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const agents = useWorkspaceSelector((s) => s.agents);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const openLoadoutSlot = useWorkspaceSelector((s) => s.openLoadoutSlot);
  const lastInspectedProp = useWorkspaceSelector((s) => s.lastInspectedProp);
  const inspectedPropBadge = useWorkspaceSelector((s) => s.inspectedPropBadge);
  const inspectedPropDesc = useWorkspaceSelector((s) => s.inspectedPropDesc);
  const workspaceActions = useWorkspaceActions();

  const meta = AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara;
  const ag = agents[selectedAgentId];
  const ld = agentLoadouts[selectedAgentId];
  const roleObj = ROLE_CLASSES[ld.roleClass] || ROLE_CLASSES.engineer;
  const syns = evaluateSynergiesForLoadout(ld);

  const propInfo = PROP_METADATA[lastInspectedProp];

  const inspTitle =
    inspectorMode === 'agent' ? `${meta.name} · ${meta.code}` : propInfo.title;
  const inspBadge =
    inspectorMode === 'agent' ? ag?.status || 'READY' : inspectedPropBadge;
  const inspDesc =
    inspectorMode === 'agent'
      ? `${ag?.activity || 'Standing by'}. Seated items automatically deploy onto ${meta.name}'s desk!`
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
                  ? syns.length
                    ? syns[0].name
                    : roleObj.name
                  : propInfo.mod}
              </span>
            </div>
          </div>
        </button>

        {inspectorMode === 'agent' ? (
          <button
            type="button"
            data-testid="peek-primary-action"
            onClick={() => {
              if (syns.length > 0) {
                workspaceActions.triggerActiveSynergyPerk(syns[0].id);
              } else {
                workspaceActions.dispatchSelectedAgentTo('coffee');
              }
            }}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white shrink-0 inline-flex items-center gap-1"
            style={{ background: syns.length > 0 ? syns[0].color : 'var(--accent)' }}
          >
            <VectorIconSvg
              icon={syns.length > 0 ? syns[0].icon : 'relic_espresso'}
              size={13}
              className="pointer-events-none"
            />
            <span>{syns.length > 0 ? 'Perk' : 'Coffee'}</span>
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

  const slotsMeta: Array<{ key: SlotType; label: string; itemId: LoadoutItemId }> = [
    { key: 'primary', label: 'Main Tool', itemId: ld.primary },
    { key: 'gear', label: 'Gear/Pack', itemId: ld.gear },
    { key: 'relic', label: 'Relic/Desk', itemId: ld.relic },
  ];

  const slotChoices = openLoadoutSlot
    ? Object.values(LOADOUT_ITEMS).filter((i) => i.slot === openLoadoutSlot)
    : [];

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
                    icon={syns.length ? syns[0].icon : roleObj.icon}
                    size={14}
                    className="pointer-events-none"
                  />
                  <span className="truncate">
                    {syns.length
                      ? `${syns[0].name} (${roleObj.name})`
                      : `${roleObj.name} · ${meta.role}`}
                  </span>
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
                Role Class &amp; Build
              </span>
              <button
                type="button"
                onClick={() => workspaceActions.rerollAgentLoadout()}
                className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white hover:opacity-90 transition flex items-center gap-1"
                style={{ background: 'linear-gradient(135deg, #ec4899, #8b5cf6)' }}
              >
                <VectorIconSvg icon="ui_dice" size={13} className="pointer-events-none" />
                <span>Roll Build</span>
              </button>
            </div>

            <div id="roleClassPills" className="grid grid-cols-3 gap-1 mb-2">
              {Object.values(ROLE_CLASSES).map((rc) => {
                const active = ld.roleClass === rc.id;
                return (
                  <button
                    key={rc.id}
                    type="button"
                    onClick={() => workspaceActions.assignRoleClassToSelected(rc.id as RoleClassId)}
                    className="px-1.5 py-1 rounded-lg text-[10px] font-semibold border truncate transition flex items-center justify-center gap-1"
                    style={
                      active
                        ? {
                            background: 'var(--accent)',
                            color: '#ffffff',
                            borderColor: 'var(--accent)',
                          }
                        : {
                            borderColor: 'var(--border-col)',
                            color: 'var(--text-main)',
                          }
                    }
                  >
                    <VectorIconSvg icon={rc.icon} size={13} className="pointer-events-none" />
                    <span className="truncate">{rc.name}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="text-[10px] font-bold uppercase tracking-wider mb-1 flex items-center justify-between"
              style={{ color: 'var(--text-sub)' }}
            >
              <span>3-Slot Loadout</span>
              <span className="font-normal opacity-75">Click slot to customize</span>
            </div>

            <div id="loadoutSlotsGrid" className="grid grid-cols-3 gap-1.5">
              {slotsMeta.map((s) => {
                const item = LOADOUT_ITEMS[s.itemId];
                const isOpen = openLoadoutSlot === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    data-testid={`loadout-slot-${s.key}`}
                    onClick={() => workspaceActions.toggleSlotDrawer(s.key)}
                    className="p-1.5 rounded-xl border text-left flex flex-col items-center justify-center gap-0.5 transition hover:scale-[1.02]"
                    style={{
                      borderColor: isOpen ? 'var(--accent)' : 'var(--border-col)',
                      background: isOpen ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    }}
                  >
                    <VectorIconSvg icon={item.icon} size={20} className="pointer-events-none" />
                    <span className="text-[9.5px] font-bold truncate w-full text-center">
                      {item.name}
                    </span>
                    <span className="text-[8.5px] uppercase tracking-wider opacity-60">
                      {s.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {openLoadoutSlot ? (
              <div
                id="slotItemPickerDrawer"
                className="mt-2 pt-2 border-t"
                style={{ borderColor: 'var(--border-col)' }}
              >
                <div className="text-[10px] font-bold mb-1.5 flex items-center justify-between">
                  <span>Select {openLoadoutSlot.toUpperCase()} Item:</span>
                  <button
                    type="button"
                    onClick={() => workspaceActions.toggleSlotDrawer(null)}
                    className="text-[10px] opacity-65 hover:opacity-100 inline-flex items-center gap-1"
                  >
                    <VectorIconSvg icon="ui_close" size={12} className="pointer-events-none" />
                    <span>Close</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {slotChoices.map((ch) => {
                    const eq = ld[openLoadoutSlot] === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => workspaceActions.equipItemInSlot(openLoadoutSlot, ch.id)}
                        className="p-1.5 rounded-lg border text-left flex items-center gap-1.5 transition hover:opacity-90"
                        style={
                          eq
                            ? {
                                borderColor: 'var(--accent)',
                                background: 'var(--accent-soft)',
                              }
                            : { borderColor: 'var(--border-col)' }
                        }
                      >
                        <VectorIconSvg icon={ch.icon} size={18} className="pointer-events-none" />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold truncate">{ch.name}</div>
                          <div
                            className="text-[9px] truncate"
                            style={{ color: 'var(--text-sub)' }}
                          >
                            {ch.tag}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div id="activeSynergyBox" className="mt-2">
              {syns.length > 0 ? (
                <div
                  className="p-2 rounded-xl border"
                  style={{
                    borderColor: syns[0].color,
                    background: 'rgba(16, 185, 129, 0.08)',
                  }}
                >
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <div className="text-[11px] font-bold flex items-center gap-1.5">
                      <VectorIconSvg
                        icon={syns[0].icon}
                        size={15}
                        className="pointer-events-none"
                      />
                      <span>{syns[0].name}</span>
                    </div>
                    {syns.length > 1 ? (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-400">
                        +{syns.length - 1} Combo
                      </span>
                    ) : null}
                  </div>
                  <div
                    className="text-[10px] leading-snug mb-1.5"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    {syns[0].perk}
                  </div>
                  <button
                    type="button"
                    onClick={() => workspaceActions.triggerActiveSynergyPerk(syns[0].id)}
                    className="w-full py-1 rounded-lg text-[10px] font-bold text-white transition hover:opacity-90 flex items-center justify-center gap-1.5"
                    style={{ background: syns[0].color }}
                  >
                    <VectorIconSvg
                      icon={syns[0].icon}
                      size={13}
                      className="pointer-events-none"
                    />
                    <span>{syns[0].actionLabel}</span>
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => workspaceActions.setSynergyDexModalOpen(true)}
                  className="p-2 rounded-xl border border-dashed text-[10px] cursor-pointer hover:opacity-85 transition flex items-center justify-between gap-1.5"
                  style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <VectorIconSvg
                      icon="team_dev"
                      size={14}
                      className="pointer-events-none"
                    />
                    <span className="truncate">
                      No combo active — mix items or check recipes!
                    </span>
                  </span>
                  <span className="font-bold shrink-0" style={{ color: 'var(--accent)' }}>
                    Dex ›
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => workspaceActions.dispatchSelectedAgentTo('desk')}
              className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex items-center justify-center gap-1"
              style={{ borderColor: 'var(--border-col)' }}
              title="Work at Desk"
            >
              <VectorIconSvg icon="prop_collab_desk" size={13} className="pointer-events-none" />
              <span>Desk</span>
            </button>
            <button
              type="button"
              onClick={() => workspaceActions.dispatchSelectedAgentTo('coffee')}
              className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex items-center justify-center gap-1"
              style={{ borderColor: 'var(--border-col)' }}
              title="Grab Coffee"
            >
              <VectorIconSvg icon="relic_espresso" size={13} className="pointer-events-none" />
              <span>Coffee</span>
            </button>
            <button
              type="button"
              onClick={() => workspaceActions.dispatchSelectedAgentTo('board')}
              className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex items-center justify-center gap-1"
              style={{ borderColor: 'var(--border-col)' }}
              title="Present at Board"
            >
              <VectorIconSvg icon="prop_whiteboard" size={13} className="pointer-events-none" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => workspaceActions.dispatchSelectedAgentTo('sofa')}
              className="py-1.5 px-1 rounded-lg text-[10px] font-semibold border hover:opacity-85 transition flex items-center justify-center gap-1"
              style={{ borderColor: 'var(--border-col)' }}
              title="Lounge Sofa"
            >
              <VectorIconSvg icon="prop_sofa" size={13} className="pointer-events-none" />
              <span>Sofa</span>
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
  const rooms = useWorkspaceSelector((s) => s.rooms);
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
                  onClick={(ev) => {
                    ev.stopPropagation();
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
                  className="text-[11px] font-semibold px-1.5 hover:opacity-75"
                  style={{ color: 'var(--accent)' }}
                >
                  Swap
                </button>
                {rooms.length > 1 ? (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      workspaceActions.removeRoomAt(r.ru, r.rv);
                    }}
                    aria-label={`Remove ${mod.name}`}
                    className="text-[11px] text-rose-500 font-bold px-1 hover:opacity-75 flex items-center justify-center"
                  >
                    <VectorIconSvg icon="ui_trash" size={13} className="pointer-events-none" />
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
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const agents = useWorkspaceSelector((s) => s.agents);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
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
          onClick={() => {
            if (onManageTeam) {
              onManageTeam();
            } else {
              workspaceActions.setManageTeamModalOpen(true);
            }
          }}
          className="font-bold hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          + Manage (10)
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
          const agRole = ROLE_CLASSES[agLd.roleClass] || ROLE_CLASSES.engineer;
          const agSyns = evaluateSynergiesForLoadout(agLd);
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
                        icon={LOADOUT_ITEMS[agLd.primary].icon}
                        size={12}
                        className="pointer-events-none"
                      />
                      {agLd.gear !== 'none' ? (
                        <VectorIconSvg
                          icon={LOADOUT_ITEMS[agLd.gear].icon}
                          size={12}
                          className="pointer-events-none"
                        />
                      ) : null}
                      <VectorIconSvg
                        icon={LOADOUT_ITEMS[agLd.relic].icon}
                        size={12}
                        className="pointer-events-none"
                      />
                    </span>
                  </div>
                  <div
                    className="text-[10px] truncate flex items-center gap-1"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    {agSyns.length ? (
                      <>
                        <VectorIconSvg
                          icon={agSyns[0].icon}
                          size={11}
                          className="pointer-events-none"
                        />
                        <span className="truncate">{agSyns[0].name}</span>
                      </>
                    ) : (
                      <span className="truncate">{agState ? agState.activity : agRole.name}</span>
                    )}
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

export const RightSidebar: React.FC = () => {
  const workspaceActions = useWorkspaceActions();

  return (
    <aside
      className="w-72 lg:w-80 shrink-0 min-h-0 p-3.5 flex flex-col gap-3 overflow-y-auto border-l z-20 hidden lg:flex"
      style={{ borderColor: 'var(--border-col)' }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 p-1 rounded-full ui-card text-xs">
          <button className="px-3 py-1.5 rounded-full font-semibold bg-slate-900 text-white">
            Inspector
          </button>
          <button
            onClick={() => workspaceActions.setSynergyDexModalOpen(true)}
            className="px-3 py-1.5 rounded-full font-medium"
            style={{ color: 'var(--text-sub)' }}
          >
            Synergies
          </button>
          <button
            onClick={() => workspaceActions.setManageTeamModalOpen(true)}
            className="px-3 py-1.5 rounded-full font-medium"
            style={{ color: 'var(--text-sub)' }}
          >
            Roster
          </button>
        </div>
        <span
          className="w-7 h-7 rounded-full ui-card flex items-center justify-center text-xs"
          style={{ color: 'var(--text-sub)' }}
        >
          ›
        </span>
      </div>

      <InspectorPanelContent />
      <ConnectedModulesContent />
      <ActiveRosterContent />
    </aside>
  );
};
