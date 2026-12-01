import React from 'react';
import { TEAMS } from '../../engine/catalog';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export const SquadPanelContent: React.FC<{
  onOpenBuildMode?: () => void;
  onAfterSelectTeam?: () => void;
}> = ({ onOpenBuildMode, onAfterSelectTeam }) => {
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const workspaceActions = useWorkspaceActions();
  const teamIdx = Math.max(
    0,
    TEAMS.findIndex((t) => t.id === teamId),
  );

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-1 gap-2">
        <button
          type="button"
          onClick={() => workspaceActions.handlePropClick('coffee_cart')}
          className="ui-card p-3 cursor-pointer hover:scale-[1.01] flex items-center gap-3 text-left"
        >
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(180, 130, 90, 0.16)' }}
          >
            <VectorIconSvg icon="room_lounge" size={18} className="pointer-events-none" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold">Lounge</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-sub)' }}>
              5 active teams · Brew espresso
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => workspaceActions.handlePropClick('whiteboard')}
          className="ui-card p-3 cursor-pointer hover:scale-[1.01] flex items-center gap-3 text-left"
        >
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(239, 68, 68, 0.14)' }}
          >
            <VectorIconSvg icon="ui_clock" size={18} className="pointer-events-none" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold">Schedule room</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-sub)' }}>
              5 running · Cycle pitch slides
            </div>
          </div>
        </button>
      </div>

      <div
        className="flex items-center justify-between px-1 mt-1 text-[10px] font-bold tracking-wider uppercase"
        style={{ color: 'var(--text-sub)' }}
      >
        <span>ROOM LIST</span>
        <span id="teamIndexLabel">
          {teamIdx + 1} / {TEAMS.length}
        </span>
      </div>

      <button
        type="button"
        onClick={() => {
          if (onOpenBuildMode) {
            onOpenBuildMode();
          } else {
            workspaceActions.toggleSpliceMode(true);
          }
        }}
        className="w-full py-2 rounded-xl text-xs font-semibold border border-dashed hover:opacity-85 transition"
        style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
      >
        + Add / Snap Room Module
      </button>

      <div id="teamRoomsList" className="flex flex-col gap-2">
        {TEAMS.map((t) => {
          const active = teamId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`squad-card-${t.id}`}
              onClick={() => {
                workspaceActions.selectSidebarTeam(t.id);
                onAfterSelectTeam?.();
              }}
              className="ui-card p-3 cursor-pointer flex items-center justify-between relative hover:scale-[1.01] text-left"
              style={active ? { outline: '2px solid var(--accent)' } : undefined}
            >
              {t.dot ? (
                <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-2 left-2" />
              ) : null}
              <div className="flex items-center gap-2.5 min-w-0">
                <VectorIconSvg icon={t.icon} size={18} className="pointer-events-none" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{t.name}</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>
                    {t.sub}
                  </div>
                </div>
              </div>
              <span className="text-xs opacity-45">⋮</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
