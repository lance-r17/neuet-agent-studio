import React from 'react';
import { AGENT_ROSTER, ROLE_CLASSES, TEAMS } from '../../engine/catalog';
import { useWorkspaceClock } from '../../hooks/useWorkspaceClock';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';

const PRESET_OPTIONS = [
  ['lshape', 'L-Shape (3)'],
  ['quad', '2×2 Quad (4)'],
  ['tshape', 'T-Shape (5)'],
  ['mega', 'Campus (6)'],
] as const;

export const BuildControlsContent: React.FC<{
  onAfterPreset?: () => void;
}> = ({ onAfterPreset }) => {
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const holoTableMode = useWorkspaceSelector((s) => s.propState.holoTableMode);
  const actions = useWorkspaceActions();

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="mobile-splice-toggle"
          onClick={() => actions.toggleSpliceMode()}
          className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold text-white shadow-sm transition flex items-center justify-center gap-1.5"
          style={{ background: 'var(--accent)' }}
        >
          <VectorIconSvg icon="ui_puzzle" size={15} className="pointer-events-none" />
          <span id="topSpliceBtnText">
            {spliceMode ? 'Done Editing Space' : 'Enter Space Edit Mode'}
          </span>
        </button>

        <button
          id="holoModeBtn"
          type="button"
          onClick={() => actions.toggleHoloTableMode()}
          className="py-2 px-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 shrink-0"
          style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
        >
          <VectorIconSvg icon="ui_blueprint" size={14} className="pointer-events-none" />
          <span id="holoModeLabel">
            {holoTableMode === 'floating' ? 'Table: Magnetic Floating' : 'Table: Central Pillar'}
          </span>
        </button>
      </div>

      <div>
        <div
          className="text-[10px] font-bold tracking-wider uppercase px-1 mb-1"
          style={{ color: 'var(--text-sub)' }}
        >
          FLOORPLAN PRESETS
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESET_OPTIONS.map(([k, label]) => (
            <button
              key={k}
              id={`preset-${k}`}
              type="button"
              onClick={() => {
                actions.applyPresetLayout(k);
                onAfterPreset?.();
              }}
              className="px-2.5 py-2 rounded-xl text-xs font-semibold border transition"
              style={{
                background: presetId === k ? 'var(--accent)' : 'var(--bg-panel)',
                color: presetId === k ? '#ffffff' : 'var(--text-main)',
                borderColor: presetId === k ? 'var(--accent)' : 'var(--border-col)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const QuickDispatchBar: React.FC<{
  alwaysShowArcade?: boolean;
  className?: string;
}> = ({ alwaysShowArcade = false, className }) => {
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const actions = useWorkspaceActions();

  const selMeta = AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara;
  const selLoadout = agentLoadouts[selectedAgentId];
  const selRoleObj = ROLE_CLASSES[selLoadout.roleClass] || ROLE_CLASSES.engineer;

  const baseClass =
    className ??
    'pointer-events-auto max-w-2xl w-full mx-auto px-3 py-2 rounded-full ui-card flex items-center justify-between gap-2 shadow-lg overflow-x-auto';

  return (
    <div data-testid="quick-dispatch-bar" className={baseClass}>
      <button
        type="button"
        data-testid="cycle-selected-agent-btn"
        onClick={() => actions.cycleSelectedAgent()}
        className="pl-1.5 pr-3 py-1 rounded-full text-xs font-semibold bg-slate-900 text-white flex items-center gap-1.5 shrink-0 hover:opacity-90 transition"
        title="Click to cycle selected agent"
      >
        <FrontPortraitSvg
          agentId={selectedAgentId}
          size={22}
          className="pointer-events-none"
        />
        <span
          id="bottomAgentDot"
          className="w-2 h-2 rounded-full pointer-events-none"
          style={{ background: selMeta.dot }}
        />
        <span id="bottomAgentName" className="pointer-events-none">
          @{selMeta.name}
        </span>
        <VectorIconSvg
          icon={selRoleObj.icon}
          size={14}
          className="pointer-events-none"
        />
      </button>
      <div className="flex items-center gap-1.5 text-[11px] shrink-0">
        <span className="hidden sm:inline mr-1" style={{ color: 'var(--text-sub)' }}>
          Dispatch to:
        </span>
        <button
          type="button"
          data-testid="dispatch-coffee"
          onClick={() => actions.dispatchSelectedAgentTo('coffee')}
          className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition inline-flex items-center gap-1"
          style={{ borderColor: 'var(--border-col)' }}
        >
          <VectorIconSvg icon="relic_espresso" size={13} className="pointer-events-none" />
          <span>Coffee</span>
        </button>
        <button
          type="button"
          data-testid="dispatch-board"
          onClick={() => actions.dispatchSelectedAgentTo('board')}
          className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition inline-flex items-center gap-1"
          style={{ borderColor: 'var(--border-col)' }}
        >
          <VectorIconSvg icon="prop_whiteboard" size={13} className="pointer-events-none" />
          <span>Whiteboard</span>
        </button>
        <button
          type="button"
          data-testid="dispatch-desk"
          onClick={() => actions.dispatchSelectedAgentTo('desk')}
          className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition inline-flex items-center gap-1"
          style={{ borderColor: 'var(--border-col)' }}
        >
          <VectorIconSvg icon="prop_collab_desk" size={13} className="pointer-events-none" />
          <span>Workstation</span>
        </button>
        <button
          type="button"
          data-testid="dispatch-sofa"
          onClick={() => actions.dispatchSelectedAgentTo('sofa')}
          className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition inline-flex items-center gap-1"
          style={{ borderColor: 'var(--border-col)' }}
        >
          <VectorIconSvg icon="prop_sofa" size={13} className="pointer-events-none" />
          <span>Sofa</span>
        </button>
        <button
          type="button"
          data-testid="dispatch-arcade"
          onClick={() => actions.dispatchSelectedAgentTo('arcade')}
          className={`px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition ${
            alwaysShowArcade ? 'inline-flex' : 'hidden md:inline-flex'
          } items-center gap-1`}
          style={{ borderColor: 'var(--border-col)' }}
        >
          <VectorIconSvg icon="prop_arcade" size={13} className="pointer-events-none" />
          <span>Arcade</span>
        </button>
      </div>
    </div>
  );
};

export const StageTopHud: React.FC = () => {
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const pinnedClock = useWorkspaceSelector((s) => s.pinnedClock);
  const actions = useWorkspaceActions();

  const clockText = useWorkspaceClock(pinnedClock);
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
            {PRESET_OPTIONS.map(([k, label]) => (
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
          <span className="inline-flex items-center gap-1.5">
            <VectorIconSvg icon="ui_walk" size={14} className="pointer-events-none" />
            <span>Active Squad:</span>
          </span>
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
          <span className="inline-flex items-center gap-1 flex-wrap" style={{ color: 'var(--text-sub)' }}>
            <span>Click any dashed</span>
            <b>[ + Add Room ]</b>
            <span>slot or</span>
            <b className="inline-flex items-center gap-0.5">
              [ <VectorIconSvg icon="ui_swap" size={12} className="pointer-events-none" /> Swap ]
            </b>
            <span>pill to preview &amp; pick a room</span>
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
  const actions = useWorkspaceActions();

  return (
    <div
      className="absolute bottom-0 left-0 right-0 px-6 pt-1 flex flex-col gap-2.5 z-20 pointer-events-none"
      style={{ paddingBottom: 'max(1rem, calc(0.5rem + env(safe-area-inset-bottom, 0px)))' }}
    >
      <div className="flex items-center justify-between">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            data-testid="reset-camera-btn"
            aria-label="Reset View"
            onClick={() => actions.resetCamera()}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-medium flex items-center gap-1.5 hover:scale-105 transition"
          >
            <VectorIconSvg icon="ui_reset_view" size={14} className="pointer-events-none" />
            <span>Reset View</span>
          </button>
          <button
            data-testid="zoom-closeup-btn"
            aria-label="140% Detail View"
            onClick={() => actions.zoomToCloseup()}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-medium hidden sm:flex items-center gap-1.5 hover:scale-105 transition"
          >
            <VectorIconSvg icon="ui_zoom" size={14} className="pointer-events-none" />
            <span>140% Detail View</span>
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            data-testid="zoom-in-btn"
            aria-label="Zoom In"
            onClick={() => actions.stepZoom(0.14)}
            className="w-8 h-8 rounded-full ui-card text-sm font-bold flex items-center justify-center hover:scale-105"
            title="Zoom In"
          >
            +
          </button>
          <button
            data-testid="zoom-out-btn"
            aria-label="Zoom Out"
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
            <VectorIconSvg icon="ui_puzzle" size={14} className="pointer-events-none" />
            <span id="bottomSpliceBtnText">{spliceMode ? 'Done Editing' : 'Edit Space'}</span>
          </button>
          <button
            onClick={() => actions.setManageTeamModalOpen(true)}
            className="px-3.5 py-1.5 rounded-full ui-card text-xs font-semibold flex items-center gap-1.5 hover:scale-105 transition"
          >
            <VectorIconSvg icon="ui_people" size={14} className="pointer-events-none" />
            <span>Manage team</span>
          </button>
        </div>
      </div>

      <QuickDispatchBar alwaysShowArcade={false} />
    </div>
  );
};
