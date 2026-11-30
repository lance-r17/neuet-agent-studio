import React, { useEffect, useState } from 'react';
import { AGENT_ROSTER, ROLE_CLASSES, TEAMS } from '../../engine/catalog';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';

export const StageTopHud: React.FC = () => {
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const actions = useWorkspaceActions();

  const [clockText, setClockText] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')} : ${String(d.getMinutes()).padStart(2, '0')}`;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const d = new Date();
      setClockText(
        `${String(d.getHours()).padStart(2, '0')} : ${String(d.getMinutes()).padStart(2, '0')}`,
      );
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const curTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];

  return (
    <>
      {/* Stage Top Header & Layout Presets */}
      <div className="absolute top-0 left-0 right-0 px-6 pt-4 pb-2 flex items-start justify-between z-20 pointer-events-none">
        <div className="pointer-events-auto">
          <h1 id="stageTeamTitle" className="text-lg font-bold tracking-tight">
            {curTeam.name}
          </h1>
          <p id="stageSubtitle" className="text-xs" style={{ color: 'var(--text-sub)' }}>
            {activeAgentIds.length} agents active · {rooms.length} spacious modules connected
          </p>
        </div>

        <div className="flex items-center gap-2.5 pointer-events-auto">
          <div className="hidden xl:flex items-center gap-1 p-1 rounded-xl ui-card text-[11px]">
            <span className="px-2 font-semibold" style={{ color: 'var(--text-sub)' }}>
              Presets:
            </span>
            {(
              [
                ['lshape', 'L-Shape (3)'],
                ['quad', '2×2 Quad (4)'],
                ['tshape', 'T-Shape (5)'],
                ['mega', 'Campus (6)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                id={`preset-${k}`}
                onClick={() => actions.applyPresetLayout(k)}
                className="px-2.5 py-1 rounded-lg font-medium transition"
                style={{
                  background: presetId === k ? 'var(--accent)' : 'transparent',
                  color: presetId === k ? '#ffffff' : 'var(--text-main)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="px-3 py-1.5 rounded-full ui-card flex items-center gap-2 text-xs font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-emerald-500 font-semibold">live</span>
            <span id="liveClock">{clockText}</span>
          </div>
        </div>
      </div>

      {/* Mode Banner / Discovery Pill */}
      {!spliceMode ? (
        <div
          id="exploreHintPill"
          className="absolute left-6 top-16 z-10 pointer-events-none flex items-center gap-2 px-3.5 py-1.5 rounded-full ui-card text-[11px]"
        >
          <span>🚶 Active Squad:</span>
          <strong id="activeAgentCountPill" style={{ color: 'var(--accent)' }}>
            {activeAgentIds.length} / 10
          </strong>
          <span className="hidden sm:inline" style={{ color: 'var(--text-sub)' }}>
            Click any floor tile to walk · Click coffee cart, whiteboard, sofa, or desks to dispatch!
          </span>
        </div>
      ) : (
        <div
          id="editModeBanner"
          className="absolute left-6 top-16 z-20 flex items-center gap-2.5 px-4 py-1.5 rounded-full ui-card text-xs shadow-lg"
          style={{ borderColor: 'var(--accent)' }}
        >
          <span className="w-2 h-2 rounded-full animate-ping" style={{ background: 'var(--accent)' }} />
          <span className="font-semibold">Space Edit Mode:</span>
          <span style={{ color: 'var(--text-sub)' }}>
            Click any dashed <b>[ + Add Room ]</b> slot or <b>[ ↻ Swap ]</b> pill to preview &amp;
            pick a room
          </span>
          <button
            onClick={() => actions.toggleSpliceMode(false)}
            className="ml-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-white hover:opacity-90"
            style={{ background: 'var(--accent)' }}
          >
            Done
          </button>
        </div>
      )}
    </>
  );
};

export const StageBottomHud: React.FC = () => {
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const actions = useWorkspaceActions();

  const selMeta = AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara;
  const selLoadout = agentLoadouts[selectedAgentId];
  const selRoleObj = ROLE_CLASSES[selLoadout.roleClass] || ROLE_CLASSES.engineer;

  return (
    <div className="absolute bottom-0 left-0 right-0 px-6 pb-4 pt-1 flex flex-col gap-2.5 z-20 pointer-events-none">
      <div className="flex items-center justify-between">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => actions.resetCamera()}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-medium flex items-center gap-1.5 hover:scale-105 transition"
          >
            <span>←</span> <span>Reset View</span>
          </button>
          <button
            onClick={() => actions.zoomToCloseup()}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-medium hidden sm:flex items-center gap-1.5 hover:scale-105 transition"
          >
            <span>🔍</span> <span>140% Detail View</span>
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => actions.stepZoom(0.14)}
            className="w-8 h-8 rounded-full ui-card text-sm font-bold flex items-center justify-center hover:scale-105"
            title="Zoom In"
          >
            +
          </button>
          <button
            onClick={() => actions.stepZoom(-0.14)}
            className="w-8 h-8 rounded-full ui-card text-sm font-bold flex items-center justify-center hover:scale-105"
            title="Zoom Out"
          >
            −
          </button>
          <button
            onClick={() => actions.toggleSpliceMode()}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-semibold flex items-center gap-1.5 hover:scale-105 transition"
            style={{ color: 'var(--accent)' }}
          >
            <span>🧩</span>{' '}
            <span id="bottomSpliceBtnText">{spliceMode ? 'Done Editing' : 'Edit Space'}</span>
          </button>
          <button
            onClick={() => actions.setManageTeamModalOpen(true)}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-semibold flex items-center gap-1.5 hover:scale-105 transition"
          >
            <span>👥</span> <span>Manage team</span>
          </button>
        </div>
      </div>

      {/* Bottom Quick-Dispatch Agent Action Bar */}
      <div className="pointer-events-auto max-w-2xl w-full mx-auto px-3 py-2 rounded-full ui-card flex items-center justify-between gap-2 shadow-lg overflow-x-auto">
        <button
          type="button"
          onClick={() => actions.cycleSelectedAgent()}
          className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-900 text-white flex items-center gap-1.5 shrink-0 hover:opacity-90 transition"
          title="Click to cycle selected agent"
        >
          <span
            id="bottomAgentDot"
            className="w-2 h-2 rounded-full"
            style={{ background: selMeta.dot }}
          />
          <span id="bottomAgentName">
            @{selMeta.name} {selRoleObj.icon}
          </span>
        </button>
        <div className="flex items-center gap-1.5 text-[11px] shrink-0">
          <span className="hidden sm:inline mr-1" style={{ color: 'var(--text-sub)' }}>
            Dispatch to:
          </span>
          <button
            onClick={() => actions.dispatchSelectedAgentTo('coffee')}
            className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
            style={{ borderColor: 'var(--border-col)' }}
          >
            ☕ Coffee
          </button>
          <button
            onClick={() => actions.dispatchSelectedAgentTo('board')}
            className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
            style={{ borderColor: 'var(--border-col)' }}
          >
            📊 Whiteboard
          </button>
          <button
            onClick={() => actions.dispatchSelectedAgentTo('desk')}
            className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
            style={{ borderColor: 'var(--border-col)' }}
          >
            💻 Workstation
          </button>
          <button
            onClick={() => actions.dispatchSelectedAgentTo('sofa')}
            className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
            style={{ borderColor: 'var(--border-col)' }}
          >
            🛋️ Sofa
          </button>
          <button
            onClick={() => actions.dispatchSelectedAgentTo('arcade')}
            className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition hidden md:inline-block"
            style={{ borderColor: 'var(--border-col)' }}
          >
            🕹️ Arcade
          </button>
        </div>
      </div>
    </div>
  );
};
