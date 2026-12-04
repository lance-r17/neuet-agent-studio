import React from 'react';
import {
  selectDisplayedStage,
  selectIsDisplayedViewLocked,
  useWorkspaceActions,
  useWorkspaceSelector,
} from '../../store/workspaceStore';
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
  const displayedStage = useWorkspaceSelector(selectDisplayedStage);
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const holoTableMode = displayedStage.propState.holoTableMode;
  const actions = useWorkspaceActions();

  return (
    <div className="space-y-3">
      {isViewLocked ? (
        <div
          data-testid="build-locked-notice"
          className="px-2.5 py-1.5 rounded-xl border text-[10.5px] font-semibold"
          style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
        >
          Floorplan Build controls are locked while viewing a bound Thread.
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        {showSpliceToggle ? (
          <button
            type="button"
            data-testid="mobile-splice-toggle"
            disabled={isViewLocked}
            onClick={() => actions.toggleSpliceMode()}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold text-white shadow-sm transition flex items-center justify-center gap-1.5 ${
              isViewLocked ? 'opacity-50 cursor-not-allowed' : ''
            }`}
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
          disabled={isViewLocked}
          onClick={() => actions.toggleHoloTableMode()}
          className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
            showSpliceToggle ? 'shrink-0' : 'w-full justify-center'
          } ${isViewLocked ? 'opacity-50 cursor-not-allowed' : ''}`}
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
              disabled={isViewLocked}
              onClick={() => {
                actions.applyPresetLayout(k);
                onAfterPreset?.();
              }}
              className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition ${
                isViewLocked ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              style={{
                background: !isViewLocked && presetId === k ? 'var(--accent)' : 'var(--bg-panel)',
                color: !isViewLocked && presetId === k ? '#ffffff' : 'var(--text-main)',
                borderColor: !isViewLocked && presetId === k ? 'var(--accent)' : 'var(--border-col)',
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
