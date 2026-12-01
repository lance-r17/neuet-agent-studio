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

export const LeftSidebar: React.FC = () => {
  const workspaceActions = useWorkspaceActions();

  return (
    <>
      {/* 1. Leftmost Icon Rail */}
      <aside
        className="w-14 shrink-0 min-h-0 overflow-y-auto flex flex-col items-center py-4 gap-5 border-r z-20"
        style={{ borderColor: 'var(--border-col)' }}
      >
        <div
          onClick={() => workspaceActions.resetCamera()}
          className="w-9 h-9 rounded-xl flex items-center justify-center shadow-sm cursor-pointer hover:scale-105 transition"
          style={{ background: 'rgba(251, 146, 60, 0.15)' }}
          title="Reset Camera View"
        >
          <svg width={24} height={24} viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <ellipse cx={14} cy={23} rx={11} ry={3.2} fill="#4ade80" />
            <path d="M14 4L4.5 22H23.5L14 4Z" fill="#f97316" />
            <path d="M14 4L14 22H23.5L14 4Z" fill="#ea580c" />
            <path d="M14 12L10.5 22H17.5L14 12Z" fill="#fef08a" />
          </svg>
        </div>

        <div className="flex flex-col gap-3 mt-2">
          <button
            onClick={() => workspaceActions.toggleSpliceMode(false)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-md transition"
            style={{ background: 'var(--accent)' }}
            title="2.5D Office Stage"
          >
            <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
              <rect x={3} y={4} width={18} height={16} rx={3} />
              <path d="M3 10h18" />
            </svg>
          </button>
          <button
            onClick={() => workspaceActions.cycleNextTheme()}
            className="w-9 h-9 rounded-xl flex items-center justify-center ui-card hover:scale-105"
            style={{ color: 'var(--text-sub)' }}
            title="Cycle Visual Themes"
          >
            <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <circle cx={13.5} cy={6.5} r={0.5} fill="currentColor" />
              <circle cx={17.5} cy={10.5} r={0.5} fill="currentColor" />
              <circle cx={8.5} cy={7.5} r={0.5} fill="currentColor" />
              <circle cx={6.5} cy={12.5} r={0.5} fill="currentColor" />
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.92 0 1.75-.74 1.75-1.67 0-.43-.17-.83-.44-1.13-.29-.3-.46-.7-.46-1.15 0-.92.75-1.67 1.67-1.67H16.5c3.03 0 5.5-2.47 5.5-5.5C22 6.03 17.52 2 12 2z" />
            </svg>
          </button>
          <button
            onClick={() => workspaceActions.toggleSpliceMode()}
            className="w-9 h-9 rounded-xl flex items-center justify-center ui-card hover:scale-105"
            style={{ color: 'var(--text-sub)' }}
            title="Snap & Edit Rooms"
          >
            <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <rect x={3} y={3} width={8} height={8} rx={1.5} />
              <rect x={13} y={3} width={8} height={8} rx={1.5} />
              <rect x={3} y={13} width={8} height={8} rx={1.5} />
              <path d="M17 14v6M14 17h6" />
            </svg>
          </button>
        </div>
      </aside>

      {/* 2. Left Sidebar: Chat Rooms & Roadmap Progress */}
      <aside
        className="w-60 lg:w-64 shrink-0 min-h-0 p-3.5 flex flex-col gap-3 overflow-y-auto border-r z-20 hidden md:flex"
        style={{ borderColor: 'var(--border-col)' }}
      >
        <div className="flex items-center gap-2.5 px-1 py-0.5">
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs ui-card"
            style={{ color: 'var(--text-sub)' }}
          >
            ‹
          </span>
          <span className="font-semibold text-[15px]">Chat Rooms</span>
        </div>

        <SquadPanelContent />

        {/* Implementation Roadmap Tracker */}
        <div
          className="mt-auto p-3 rounded-2xl text-[11px] leading-relaxed border space-y-1.5"
          style={{ background: 'var(--accent-soft)', borderColor: 'var(--border-col)' }}
        >
          <div className="font-bold flex items-center justify-between" style={{ color: 'var(--accent)' }}>
            <span className="flex items-center gap-1.5">
              <VectorIconSvg icon="ui_roadmap" size={14} className="pointer-events-none" />
              <span>Build Roadmap</span>
            </span>
            <span>Step 2/3</span>
          </div>
          <div className="flex items-center gap-1.5 opacity-80">
            <VectorIconSvg icon="ui_status_done" size={13} className="pointer-events-none" />
            <span>1. Spacious Stage &amp; Visual Snap</span>
          </div>
          <div className="flex items-center gap-1.5 font-semibold">
            <VectorIconSvg icon="ui_status_active" size={13} className="pointer-events-none" />
            <span>2. 10 Agents &amp; A* Pathfinding</span>
          </div>
          <div className="flex items-center gap-1.5 opacity-65">
            <VectorIconSvg icon="ui_status_planned" size={13} className="pointer-events-none" />
            <span>3. Miro Approval &amp; Live Chat</span>
          </div>
        </div>
      </aside>
    </>
  );
};
