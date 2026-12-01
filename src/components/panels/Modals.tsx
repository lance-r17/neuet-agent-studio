import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  LOADOUT_ITEMS,
  MODULE_CATALOG,
  SYNERGY_RECIPES,
  TEAMS,
} from '../../engine/catalog';
import { THEMES } from '../../engine/themes';
import type { ViewportMode } from '../../hooks/useViewportMode';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { RoomMiniPreviewSvg } from '../furniture/RoomFurnitureRenderer';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export const RoomPickerContent: React.FC<{
  embedded?: boolean;
}> = ({ embedded = false }) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const propState = useWorkspaceSelector((s) => s.propState);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const workspaceActions = useWorkspaceActions();

  if (!pickerTarget) return null;

  const T = THEMES[theme];
  const existingPickerRoom = rooms.find(
    (r) => r.ru === pickerTarget.ru && r.rv === pickerTarget.rv,
  );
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
              onClick={() => {
                const { ru, rv } = pickerTarget;
                workspaceActions.closeRoomPicker();
                workspaceActions.removeRoomAt(ru, rv);
              }}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 transition"
            >
              Remove Room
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
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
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
            <h3 className="text-sm sm:text-base font-bold">Manage Active Office Agents</h3>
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
        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${embedded ? '' : 'max-h-[min(58dvh,calc(var(--app-height,100dvh)-210px))] overflow-y-auto'} pr-1`}
      >
        {AGENT_ORDER.map((id) => {
          const meta = AGENT_ROSTER[id];
          const active = activeAgentIds.includes(id);
          return (
            <button
              key={id}
              type="button"
              data-testid={`manage-agent-${id}`}
              onClick={() => workspaceActions.toggleAgentInTeam(id)}
              className="picker-card p-2.5 text-left flex items-center justify-between gap-2.5 cursor-pointer"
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
                    className="text-[10px] truncate"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    {meta.role}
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
            onClick={() => workspaceActions.deployAllTenAgents()}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border hover:opacity-85 transition inline-flex items-center gap-1.5"
            style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
          >
            <VectorIconSvg icon="ui_sparkle" size={14} className="pointer-events-none" />
            <span>Deploy All 10 Agents</span>
          </button>
          <button
            type="button"
            onClick={() => workspaceActions.resetTeamDefaultAgents()}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border hover:opacity-85 transition"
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

export const SynergyDexContent: React.FC<{
  embedded?: boolean;
  onClose?: () => void;
}> = ({ embedded = false, onClose }) => {
  const unlockedSynergies = useWorkspaceSelector((s) => s.unlockedSynergies);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const workspaceActions = useWorkspaceActions();

  const targetAgentName = (AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara).name;
  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      workspaceActions.setSynergyDexModalOpen(false);
    }
  };

  return (
    <div id={embedded ? 'synergyDexModal' : undefined}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
              style={{ background: 'linear-gradient(135deg, #ec4899, #06b6d4)' }}
            >
              ROGUELIKE ALCHEMY
            </span>
            <h3 className="text-sm sm:text-base font-bold">Office Synergy Compendium</h3>
            <span
              id="dexProgressBadge"
              className="text-xs font-mono px-2 py-0.5 rounded-full"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {unlockedSynergies.length} / {SYNERGY_RECIPES.length} Discovered
            </span>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-sub)' }}>
            Combine specific <b>Primary Tools + Gear / Relics</b> on any agent to evolve hidden
            classes, visual desk totems, and office perks. Click any card to equip it onto{' '}
            <b id="dexTargetAgentName">{targetAgentName}</b>!
          </p>
        </div>
        {!embedded ? (
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close synergy compendium"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-xs hover:opacity-75 transition"
            style={{ background: 'rgba(148,163,184,0.18)' }}
          >
            <VectorIconSvg icon="ui_close" size={16} className="pointer-events-none" />
          </button>
        ) : null}
      </div>

      <div
        id="synergyDexGrid"
        className={`grid grid-cols-1 sm:grid-cols-2 ${embedded ? '' : 'lg:grid-cols-3 max-h-[min(58dvh,calc(var(--app-height,100dvh)-210px))] overflow-y-auto'} gap-2.5 pr-1`}
      >
        {SYNERGY_RECIPES.map((syn) => {
          const unlocked = unlockedSynergies.includes(syn.id);
          const itemA = LOADOUT_ITEMS[syn.needs[0]];
          const itemB = LOADOUT_ITEMS[syn.needs[1]];
          return (
            <div
              key={syn.id}
              data-testid={`synergy-card-${syn.id}`}
              onClick={() => workspaceActions.equipSynergyRecipeFromDex(syn.id)}
              className="picker-card p-3 flex flex-col justify-between cursor-pointer"
              style={
                unlocked
                  ? { borderColor: syn.color, background: 'rgba(128,128,128,0.05)' }
                  : { opacity: 0.88 }
              }
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <VectorIconSvg icon={syn.icon} size={18} className="pointer-events-none" />
                    <span>{syn.name}</span>
                  </span>
                  <span
                    className="text-[9px] px-1.5 py-0.5 rounded font-bold"
                    style={
                      unlocked
                        ? { background: syn.color, color: '#fff' }
                        : {
                            background: 'rgba(148,163,184,0.2)',
                            color: 'var(--text-sub)',
                          }
                    }
                  >
                    {unlocked ? 'UNLOCKED' : 'RECIPE'}
                  </span>
                </div>
                <div
                  className="flex items-center gap-1.5 text-[11px] font-semibold mb-1.5 px-2 py-1 rounded-lg flex-wrap"
                  style={{ background: 'rgba(128,128,128,0.09)' }}
                >
                  <span className="inline-flex items-center gap-1">
                    <VectorIconSvg
                      icon={itemA.icon}
                      size={14}
                      className="pointer-events-none"
                    />
                    <span>{itemA.name}</span>
                  </span>
                  <span className="opacity-50">+</span>
                  <span className="inline-flex items-center gap-1">
                    <VectorIconSvg
                      icon={itemB.icon}
                      size={14}
                      className="pointer-events-none"
                    />
                    <span>{itemB.name}</span>
                  </span>
                </div>
                <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-sub)' }}>
                  {syn.perk}
                </p>
              </div>
              <div
                className="mt-2.5 pt-1.5 border-t text-[10px] font-bold flex items-center justify-between"
                style={{ borderColor: 'var(--border-col)', color: 'var(--accent)' }}
              >
                <span>Equip on {targetAgentName}</span>
                <VectorIconSvg
                  icon="ui_arrow_right"
                  size={14}
                  className="pointer-events-none"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t"
        style={{ borderColor: 'var(--border-col)' }}
      >
        <button
          type="button"
          onClick={() => workspaceActions.rerollEntireSquadLoadouts()}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white hover:opacity-90 transition flex items-center gap-1.5"
          style={{ background: 'linear-gradient(135deg, #ec4899, #8b5cf6)' }}
        >
          <VectorIconSvg icon="ui_dice" size={15} className="pointer-events-none" />
          <span>Chaos Reroll Entire Squad</span>
        </button>
        {!embedded ? (
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white hover:opacity-90 transition"
            style={{ background: 'var(--accent)' }}
          >
            Back to Office
          </button>
        ) : null}
      </div>
    </div>
  );
};

export const WorkspaceModals: React.FC<{
  viewportMode?: ViewportMode;
}> = ({ viewportMode = 'desktop' }) => {
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const manageTeamModalOpen = useWorkspaceSelector((s) => s.manageTeamModalOpen);
  const synergyDexModalOpen = useWorkspaceSelector((s) => s.synergyDexModalOpen);
  const workspaceActions = useWorkspaceActions();

  const popRef = useRef<HTMLDivElement | null>(null);
  const [popPos, setPopPos] = useState<{ left: number; top: number }>({ left: 120, top: 96 });

  useLayoutEffect(() => {
    if (viewportMode !== 'desktop' || !pickerTarget) return;
    const popEl = popRef.current;
    const popW = popEl?.offsetWidth || 392;
    const popH = popEl?.offsetHeight || 380;
    const margin = 16;
    const winW =
      typeof window !== 'undefined'
        ? Math.floor(window.visualViewport?.width ?? window.innerWidth)
        : 1280;
    const winH =
      typeof window !== 'undefined'
        ? Math.floor(window.visualViewport?.height ?? window.innerHeight)
        : 800;

    let left = pickerTarget.anchorX + 18;
    if (left + popW > winW - margin) {
      left = pickerTarget.anchorX - popW - 18;
    }
    left = Math.max(margin, Math.min(winW - popW - margin, left));

    let top = pickerTarget.anchorY - popH * 0.35;
    top = Math.max(66, Math.min(winH - popH - margin, top));

    setPopPos({ left: Math.round(left), top: Math.round(top) });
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
          className="fixed z-50 w-[392px] max-w-[calc(100vw-24px)] ui-card p-3.5 shadow-2xl room-picker-pop"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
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

      {synergyDexModalOpen ? (
        <div
          id="synergyDexModal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) workspaceActions.setSynergyDexModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-3xl ui-card p-5 shadow-2xl room-picker-pop"
            style={{ borderColor: 'var(--accent)' }}
          >
            <SynergyDexContent />
          </div>
        </div>
      ) : null}
    </>
  );
};
