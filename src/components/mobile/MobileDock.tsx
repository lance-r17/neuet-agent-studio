import React from 'react';
import type { VectorIconId } from '../../engine/icons';
import type { AgentId, ThemeId } from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export type MobileTabId = 'squads' | 'build' | 'stage' | 'agent' | 'dex';

export const MOBILE_TAB_ORDER: readonly MobileTabId[] = [
  'squads',
  'build',
  'stage',
  'agent',
  'dex',
];

export interface MobileDockProps {
  theme: ThemeId;
  activeTab: MobileTabId;
  activeSquadIcon: VectorIconId;
  selectedAgentId: AgentId | null;
  onSelectTab: (tab: MobileTabId) => void;
  onStageTap?: () => void;
  className?: string;
}

const TAB_LABELS: Record<MobileTabId, string> = {
  squads: 'Squads',
  build: 'Build',
  stage: 'Stage',
  agent: 'Agent',
  dex: 'Dex',
};

export const MobileDock: React.FC<MobileDockProps> = ({
  theme,
  activeTab,
  activeSquadIcon,
  selectedAgentId,
  onSelectTab,
  onStageTap,
  className,
}) => {
  const rootClassName = className
    ? `mobile-dock safe-area-bottom safe-area-x ${className}`
    : 'mobile-dock safe-area-bottom safe-area-x';

  const renderSlotVisual = (tabId: MobileTabId) => {
    switch (tabId) {
      case 'squads':
        return (
          <VectorIconSvg
            icon={activeSquadIcon}
            size={20}
            theme={theme}
            className="pointer-events-none"
          />
        );
      case 'build':
        return (
          <VectorIconSvg
            icon="ui_puzzle"
            size={20}
            theme={theme}
            className="pointer-events-none"
          />
        );
      case 'stage':
        return (
          <VectorIconSvg
            icon="ui_stage"
            size={22}
            theme={theme}
            className="pointer-events-none"
          />
        );
      case 'agent':
        return selectedAgentId !== null ? (
          <FrontPortraitSvg
            agentId={selectedAgentId}
            size={22}
            theme={theme}
            className="pointer-events-none"
          />
        ) : (
          <VectorIconSvg
            icon="ui_people"
            size={20}
            theme={theme}
            className="pointer-events-none"
          />
        );
      case 'dex':
        return (
          <VectorIconSvg
            icon="ui_dex"
            size={20}
            theme={theme}
            className="pointer-events-none"
          />
        );
    }
  };

  return (
    <nav
      data-testid="mobile-dock"
      data-theme={theme}
      aria-label="Workspace navigation"
      className={rootClassName}
    >
      <div className="mobile-dock__grid">
        {MOBILE_TAB_ORDER.map((tabId) => {
          const isActive = activeTab === tabId;
          const isHero = tabId === 'stage';
          const btnClassName = isHero
            ? 'mobile-dock__slot mobile-dock-hero'
            : 'mobile-dock__slot';

          return (
            <button
              key={tabId}
              type="button"
              data-testid={`dock-${tabId}`}
              data-active={isActive ? 'true' : 'false'}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                onSelectTab(tabId);
                if (isHero && onStageTap) {
                  onStageTap();
                }
              }}
              className={btnClassName}
            >
              <span className="mobile-dock__emblem">{renderSlotVisual(tabId)}</span>
              <span className="mobile-dock__label">{TAB_LABELS[tabId]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
