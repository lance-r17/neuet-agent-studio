import React from 'react';
import { AGENT_ROSTER } from '../../engine/catalog';
import { ROLES_SPEC } from '../../engine/roles';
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
  showSpliceToggle?: boolean;
}> = ({ onAfterPreset, showSpliceToggle = true }) => {
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const holoTableMode = useWorkspaceSelector((s) => s.propState.holoTableMode);
  const actions = useWorkspaceActions();

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {showSpliceToggle ? (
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
        ) : null}

        <button
          id="holoModeBtn"
          type="button"
          onClick={() => actions.toggleHoloTableMode()}
          className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
            showSpliceToggle ? 'shrink-0' : 'w-full justify-center'
          }`}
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
  showDispatchLabel?: boolean;
  className?: string;
}> = ({ alwaysShowArcade = false, showDispatchLabel = false, className }) => {
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const actions = useWorkspaceActions();

  const selMeta = AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara;
  const selLoadout = agentLoadouts[selectedAgentId];
  const selRoleSpec = ROLES_SPEC[selLoadout.role];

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
          icon={selRoleSpec.icon}
          size={14}
          className="pointer-events-none"
        />
      </button>
      <div className="flex items-center gap-1.5 text-[11px] shrink-0">
        {showDispatchLabel ? (
          <span className="quick-dispatch-label mr-1" style={{ color: 'var(--text-sub)' }}>
            Dispatch to:
          </span>
        ) : null}
        <button
          type="button"
          data-testid="dispatch-coffee"
          onClick={() => actions.dispatchSelectedAgentTo('coffee')}
          className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition inline-flex items-center gap-1"
          style={{ borderColor: 'var(--border-col)' }}
        >
          <VectorIconSvg icon="prop_coffee_cart" size={13} className="pointer-events-none" />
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
            alwaysShowArcade ? 'inline-flex' : 'hidden'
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
