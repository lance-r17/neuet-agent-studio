import type { ReactElement, ReactNode } from 'react';
import { THEME_ICON_MAP, type VectorIconId } from '../../engine/icons';
import type { ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export interface EnvironmentIslandProps {
  theme: ThemeId;
  buildOpen: boolean;
  buildDisabled?: boolean;
  helpOpen: boolean;
  onSwitchTheme: (theme: ThemeId) => void;
  onToggleBuild: () => void;
  onDoneBuild?: () => void;
  onOpenDex: () => void;
  onToggleHelp: () => void;
  spaceEditLabel?: string;
  dexLabel?: string;
  editBannerText?: string;
  buildControlsSlot?: ReactNode;
  connectedModulesSlot?: ReactNode;
  className?: string;
}

const DESKTOP_THEME_OPTIONS: ReadonlyArray<{
  id: ThemeId;
  icon: VectorIconId;
  label: string;
}> = [
  { id: 'daylight', icon: THEME_ICON_MAP.daylight, label: 'Daylight' },
  { id: 'cyber', icon: THEME_ICON_MAP.cyber, label: 'Cyber' },
  { id: 'watercolor', icon: THEME_ICON_MAP.watercolor, label: 'Watercolor' },
];

export function EnvironmentIsland({
  theme,
  buildOpen,
  buildDisabled = false,
  helpOpen,
  onSwitchTheme,
  onToggleBuild,
  onDoneBuild,
  onOpenDex,
  onToggleHelp,
  spaceEditLabel,
  dexLabel,
  editBannerText,
  buildControlsSlot,
  connectedModulesSlot,
  className,
}: EnvironmentIslandProps): ReactElement {
  const rootClassName = className
    ? `desktop-environment-island ${className}`
    : 'desktop-environment-island';
  const resolvedSpaceEditLabel = spaceEditLabel ?? (buildOpen ? 'Done' : 'Edit Space');
  const resolvedDexLabel = dexLabel ?? 'Roles';
  const resolvedBannerText =
    editBannerText ?? 'Space Edit active: click dashed Add Room or Swap pills on the Floorplan';
  const handleDoneBuild = onDoneBuild ?? onToggleBuild;

  return (
    <section
      data-testid="desktop-environment-island"
      data-build-open={String(buildOpen)}
      data-help-open={String(helpOpen)}
      data-theme={theme}
      aria-label="Environment and Floorplan controls"
      className={rootClassName}
    >
      <div data-testid="desktop-environment-bar" className="desktop-island desktop-island__bar">
        <div className="desktop-theme-group" role="group" aria-label="Visual theme">
          {DESKTOP_THEME_OPTIONS.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                id={`themeBtn-${opt.id}`}
                aria-pressed={active}
                aria-label={opt.label}
                title={opt.label}
                data-active={active ? 'true' : 'false'}
                onClick={() => onSwitchTheme(opt.id)}
                className="desktop-theme-btn"
              >
                <VectorIconSvg
                  icon={opt.icon}
                  theme={theme}
                  size={15}
                  className="pointer-events-none"
                />
                <span className="desktop-theme-btn__label">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <span className="desktop-island__divider" aria-hidden="true" />

        <button
          type="button"
          data-testid="desktop-space-edit-toggle"
          disabled={buildDisabled}
          aria-disabled={buildDisabled ? true : undefined}
          aria-pressed={buildOpen}
          aria-label={buildDisabled ? 'Space Edit locked on bound Thread view' : resolvedSpaceEditLabel}
          title={buildDisabled ? 'Space Edit locked on bound Thread view' : resolvedSpaceEditLabel}
          data-active={buildOpen ? 'true' : 'false'}
          onClick={buildDisabled ? undefined : onToggleBuild}
          className={`desktop-action-pill ${buildDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <VectorIconSvg
            icon="ui_puzzle"
            theme={theme}
            size={15}
            className="pointer-events-none"
          />
          <span className="desktop-space-edit-label" id="topSpliceBtnText">
            {resolvedSpaceEditLabel}
          </span>
        </button>

        <button
          type="button"
          data-testid="desktop-dex-btn"
          aria-label={resolvedDexLabel}
          title={resolvedDexLabel}
          onClick={onOpenDex}
          className="desktop-action-pill desktop-action-pill--accent"
        >
          <VectorIconSvg icon="ui_dex" theme={theme} size={15} className="pointer-events-none" />
          <span className="desktop-dex-label" id="synergyDexBtnLabel">
            {resolvedDexLabel}
          </span>
        </button>

        <button
          type="button"
          data-testid="desktop-help-toggle"
          aria-expanded={helpOpen}
          aria-label="Controls and keyboard shortcuts"
          title="Controls and keyboard shortcuts"
          data-active={helpOpen ? 'true' : 'false'}
          onClick={onToggleHelp}
          className="desktop-icon-pill"
        >
          <VectorIconSvg icon="ui_help" theme={theme} size={15} className="pointer-events-none" />
        </button>
      </div>

      {helpOpen || buildOpen ? (
        <div className="desktop-environment-island__drawers">
          {helpOpen ? (
            <div
              data-testid="desktop-help-popover"
              role="region"
              aria-label="Controls and keyboard shortcuts"
              className="desktop-island-drawer desktop-help-popover"
            >
              <div className="desktop-help-popover__title">Controls &amp; Shortcuts</div>
              <ul className="desktop-help-popover__list">
                <li>Click floor or Agent to walk or inspect</li>
                <li>Drag to pan &middot; Scroll wheel to zoom</li>
                <li>
                  <kbd className="desktop-kbd-hint">[</kbd> Toggle Squads &middot;{' '}
                  <kbd className="desktop-kbd-hint">]</kbd> Toggle Inspector &middot;{' '}
                  <kbd className="desktop-kbd-hint">Esc</kbd> Close overlays
                </li>
                <li>
                  <kbd className="desktop-kbd-hint">T</kbd> Timeline &middot;{' '}
                  <kbd className="desktop-kbd-hint">Shift+D</kbd> Dock side &middot;{' '}
                  <kbd className="desktop-kbd-hint">1..4</kbd> Switch view
                </li>
              </ul>
            </div>
          ) : null}

          {buildOpen ? (
            <div
              data-testid="desktop-build-panel"
              role="region"
              aria-label="Build and Room Modules"
              className="desktop-island-drawer desktop-build-panel"
            >
              <div id="editModeBanner" className="desktop-edit-banner">
                <div className="desktop-edit-banner__status">
                  <span className="desktop-edit-banner__dot" aria-hidden="true" />
                  <span>{resolvedBannerText}</span>
                </div>
                <button
                  type="button"
                  data-testid="desktop-space-edit-done"
                  onClick={handleDoneBuild}
                  className="desktop-edit-banner__done"
                >
                  Done
                </button>
              </div>

              <div className="desktop-build-panel__body">
                {buildControlsSlot}
                {connectedModulesSlot}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
