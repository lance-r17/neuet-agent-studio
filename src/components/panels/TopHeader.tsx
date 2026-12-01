import React from 'react';
import { SYNERGY_RECIPES } from '../../engine/catalog';
import { THEME_ICON_MAP, type VectorIconId } from '../../engine/icons';
import type { ThemeId } from '../../engine/types';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import { VectorIconSvg } from '../icons/VectorIconSvg';

const THEME_BUTTONS: Array<{ id: ThemeId; icon: VectorIconId; label: string }> = [
  { id: 'daylight', icon: THEME_ICON_MAP.daylight, label: '01 Warm Daylight' },
  { id: 'cyber', icon: THEME_ICON_MAP.cyber, label: '03 Cyber Neon' },
  { id: 'watercolor', icon: THEME_ICON_MAP.watercolor, label: '04 Botanical Watercolor' },
];

export const TopHeader: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const unlockedSynergies = useWorkspaceSelector((s) => s.unlockedSynergies);
  const holoTableMode = useWorkspaceSelector((s) => s.propState.holoTableMode);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const workspaceActions = useWorkspaceActions();

  return (
    <header
      className="px-4 flex items-center justify-between border-b shrink-0 z-30 safe-area-x"
      style={{
        background: 'var(--bg-panel)',
        borderColor: 'var(--border-col)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        minHeight: 'calc(3.5rem + env(safe-area-inset-top, 0px))',
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-white shadow-sm text-xs"
          style={{ background: 'linear-gradient(135deg, #ec4899, #06b6d4)' }}
        >
          2.5D
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight">Ligne Claire Modular Office</span>
            <span
              className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Step 2+ · Roguelike Roles, Synergies &amp; Desk Totems
            </span>
          </div>
          <p className="text-[11px] hidden xl:block" style={{ color: 'var(--text-sub)' }}>
            Assign roles &amp; mix 3-slot gear in Inspector · Unlock Roguelike Synergies · Equipped items appear on desks!
          </p>
        </div>
      </div>

      {/* 3 Art Themes Switcher */}
      <div
        className="flex items-center gap-1.5 p-1 rounded-2xl border"
        style={{ background: 'rgba(128,128,128,0.08)', borderColor: 'var(--border-col)' }}
      >
        {THEME_BUTTONS.map((tb) => {
          const active = theme === tb.id;
          return (
            <button
              key={tb.id}
              id={`themeBtn-${tb.id}`}
              onClick={() => workspaceActions.switchTheme(tb.id)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
              style={{
                background: active ? 'var(--accent)' : 'transparent',
                color: active ? '#ffffff' : 'var(--text-main)',
              }}
            >
              <VectorIconSvg icon={tb.icon} size={15} className="pointer-events-none" />
              <span>{tb.label}</span>
            </button>
          );
        })}
      </div>

      {/* Synergy Dex, Round Table Mode Toggle & Edit Space Button */}
      <div className="hidden md:flex items-center gap-2">
        <button
          onClick={() => workspaceActions.setSynergyDexModalOpen(true)}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold border hover:opacity-85 transition flex items-center gap-1.5"
          style={{
            borderColor: 'var(--accent)',
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          <VectorIconSvg icon="ui_guide" size={15} className="pointer-events-none" />
          <span id="synergyDexBtnLabel">
            Synergy Dex ({unlockedSynergies.length}/{SYNERGY_RECIPES.length})
          </span>
        </button>
        <button
          id="holoModeBtn"
          onClick={() => workspaceActions.toggleHoloTableMode()}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold border hover:opacity-85 transition flex items-center gap-1.5"
          style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
        >
          <VectorIconSvg icon="ui_blueprint" size={15} className="pointer-events-none" />
          <span id="holoModeLabel">
            {holoTableMode === 'floating' ? 'Table: Magnetic Floating' : 'Table: Central Pillar'}
          </span>
        </button>
        <button
          onClick={() => workspaceActions.toggleSpliceMode()}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-90 transition flex items-center gap-1.5"
          style={{ background: 'var(--accent)' }}
        >
          <VectorIconSvg icon="ui_puzzle" size={15} className="pointer-events-none" />
          <span id="topSpliceBtnText">{spliceMode ? 'Done Editing' : 'Edit Space'}</span>
        </button>
      </div>
    </header>
  );
};
