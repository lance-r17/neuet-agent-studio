import type { ReactElement, ReactNode } from 'react';
import type { VectorIconId } from '../../engine/icons';
import type { ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export interface StudioSquadIslandProps {
  theme: ThemeId;
  squadTitle: string;
  squadIcon: VectorIconId;
  activeAgentCount: number;
  maxAgentCount?: number;
  activeAgentCountLabel?: string;
  clockText: string;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  children?: ReactNode;
  className?: string;
}

export function StudioSquadIsland({
  theme,
  squadTitle,
  squadIcon,
  activeAgentCount,
  maxAgentCount = 10,
  activeAgentCountLabel,
  clockText,
  drawerOpen,
  onToggleDrawer,
  children,
  className,
}: StudioSquadIslandProps): ReactElement {
  const rootClassName = className
    ? `desktop-island desktop-studio-island ${className}`
    : 'desktop-island desktop-studio-island';
  const countText = activeAgentCountLabel ?? `${activeAgentCount}/${maxAgentCount}`;
  const chevronIcon: VectorIconId = drawerOpen ? 'ui_chevron_left' : 'ui_chevron_right';

  return (
    <section
      data-testid="desktop-studio-island"
      data-drawer-open={String(drawerOpen)}
      data-theme={theme}
      aria-label="Studio and Squad selector"
      className={rootClassName}
    >
      <div className="desktop-island__bar">
        <div className="desktop-brand-cluster">
          <VectorIconSvg
            icon="brand_neuet_studio"
            theme={theme}
            size={20}
            className="pointer-events-none"
          />
          <span className="desktop-brand-wordmark">Neuet Studio</span>
        </div>

        <span className="desktop-island__divider" aria-hidden="true" />

        <button
          type="button"
          data-testid="desktop-squad-toggle"
          aria-expanded={drawerOpen}
          aria-controls={drawerOpen ? 'desktop-squad-drawer-panel' : undefined}
          onClick={onToggleDrawer}
          className="desktop-squad-toggle"
          title="Toggle Squads ([)"
        >
          <VectorIconSvg
            icon={squadIcon}
            theme={theme}
            size={16}
            className="pointer-events-none"
          />
          <span id="stageTeamTitle" className="desktop-squad-title">
            {squadTitle}
          </span>
          <span id="activeAgentCountPill" className="desktop-island__badge">
            {countText}
          </span>
          <span className="desktop-clock-cluster" aria-label="Workspace live clock">
            <span className="desktop-live-dot" aria-hidden="true" />
            <span id="liveClock" className="desktop-live-clock">
              {clockText}
            </span>
          </span>
          <VectorIconSvg
            icon={chevronIcon}
            theme={theme}
            size={15}
            className="pointer-events-none"
          />
          <kbd className="desktop-kbd-hint" aria-hidden="true">
            [
          </kbd>
        </button>
      </div>

      {drawerOpen ? (
        <div
          id="desktop-squad-drawer-panel"
          data-testid="desktop-squad-drawer"
          role="region"
          aria-label="Active Squads"
          className="desktop-island-drawer desktop-squad-drawer"
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}
