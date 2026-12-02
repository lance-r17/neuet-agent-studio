import React from 'react';
import { THEME_ICON_MAP, type VectorIconId } from '../../engine/icons';
import type { ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export interface MobileTopBarProps {
  theme: ThemeId;
  squadLabel: string;
  squadIcon: VectorIconId;
  clockText: string;
  onOpenSquads: () => void;
  onSwitchTheme: (theme: ThemeId) => void;
  followSelected?: boolean;
  canFollow?: boolean;
  onToggleFollow?: () => void;
  className?: string;
}

const MOBILE_THEME_OPTIONS: ReadonlyArray<{
  id: ThemeId;
  icon: VectorIconId;
  label: string;
}> = [
  { id: 'daylight', icon: THEME_ICON_MAP.daylight, label: 'Switch to Warm Daylight theme' },
  { id: 'cyber', icon: THEME_ICON_MAP.cyber, label: 'Switch to Cyber Neon theme' },
  { id: 'watercolor', icon: THEME_ICON_MAP.watercolor, label: 'Switch to Botanical Watercolor theme' },
];

export const MobileTopBar: React.FC<MobileTopBarProps> = ({
  theme,
  squadLabel,
  squadIcon,
  clockText,
  onOpenSquads,
  onSwitchTheme,
  followSelected = false,
  canFollow = true,
  onToggleFollow,
  className,
}) => {
  const rootClassName = className
    ? `mobile-top-bar safe-area-top safe-area-x ${className}`
    : 'mobile-top-bar safe-area-top safe-area-x';

  return (
    <header
      data-testid="mobile-top-bar"
      data-theme={theme}
      className={rootClassName}
    >
      <div className="mobile-top-bar__row">
        <button
          type="button"
          data-testid="mobile-squad-pill"
          onClick={onOpenSquads}
          className="mobile-squad-pill"
          aria-label={`Open Squads (${squadLabel})`}
          title={squadLabel}
        >
          <VectorIconSvg icon={squadIcon} size={15} theme={theme} className="pointer-events-none" />
          <span className="truncate">{squadLabel}</span>
        </button>

        <div className="mobile-top-bar__controls">
          <button
            type="button"
            data-testid="mobile-follow-toggle"
            aria-pressed={followSelected}
            aria-label="Follow selected Agent"
            title="Follow selected Agent"
            disabled={!canFollow}
            onClick={() => {
              if (canFollow && onToggleFollow) {
                onToggleFollow();
              }
            }}
            className="mobile-follow-pill"
            data-active={followSelected ? 'true' : 'false'}
          >
            <VectorIconSvg icon="ui_follow" size={14} theme={theme} className="pointer-events-none" />
          </button>

          <div
            data-testid="mobile-theme-switcher"
            className="mobile-theme-switcher"
            role="group"
            aria-label="Visual theme"
          >
            {MOBILE_THEME_OPTIONS.map((tb) => {
              const active = theme === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  id={`themeBtn-${tb.id}`}
                  aria-pressed={active}
                  aria-label={tb.label}
                  title={tb.label}
                  data-active={active ? 'true' : 'false'}
                  onClick={() => onSwitchTheme(tb.id)}
                  className="mobile-theme-btn"
                >
                  <VectorIconSvg icon={tb.icon} size={14} theme={theme} className="pointer-events-none" />
                </button>
              );
            })}
          </div>

          <div
            data-testid="mobile-clock-pill"
            className="mobile-clock-pill"
            aria-label="Workspace live clock"
          >
            <span className="mobile-live-dot" aria-hidden="true" />
            <span id="liveClock">{clockText}</span>
          </div>
        </div>
      </div>
    </header>
  );
};
