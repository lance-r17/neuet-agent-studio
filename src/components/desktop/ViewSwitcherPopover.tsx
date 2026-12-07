import React, { type KeyboardEvent, type ReactElement } from 'react';
import type { VectorIconId } from '../../engine/icons';
import type { ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import '../timeline/timelinePresentation.css';

export type WorkbenchViewId = 'timeline' | 'inspector' | 'outputs' | 'roster';

export interface ViewSwitcherOption {
  id: WorkbenchViewId;
  label: string;
  icon: VectorIconId;
  countLabel?: string;
  shortcutHint: string;
  altShortcutHint?: string;
}

export interface ViewSwitcherPopoverProps {
  theme: ThemeId;
  activeView: WorkbenchViewId;
  options: ReadonlyArray<ViewSwitcherOption>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectView: (view: WorkbenchViewId) => void;
  pendingGateCount?: number;
  onClickGateBadge?: () => void;
  compact?: boolean;
  reducedMotion?: boolean;
  popoverLabel?: string;
}

export function ViewSwitcherPopover({
  theme,
  activeView,
  options,
  open,
  onOpenChange,
  onSelectView,
  pendingGateCount = 0,
  onClickGateBadge,
  compact = false,
  reducedMotion = false,
  popoverLabel = 'Switch workbench view',
}: ViewSwitcherPopoverProps): ReactElement {
  const rawReactId = React.useId();
  const safeId = rawReactId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const popoverId = `view-switcher-popover-${safeId}`;
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return;
    }
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
      event.preventDefault();
      onOpenChange(false);
      triggerRef.current?.focus();
    };
    window.addEventListener('keydown', handleWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [open, onOpenChange]);

  const activeOption = options.find((opt) => opt.id === activeView) ?? options[0];
  const activeLabel = activeOption ? activeOption.label : 'View';
  const activeIcon: VectorIconId = activeOption ? activeOption.icon : 'ui_stage';
  const resolvedPendingGates =
    typeof pendingGateCount === 'number' && Number.isFinite(pendingGateCount) && pendingGateCount > 0
      ? Math.floor(pendingGateCount)
      : 0;

  const triggerAriaLabel = activeOption?.countLabel
    ? `${popoverLabel}: ${activeLabel} (${activeOption.countLabel})`
    : `${popoverLabel}: ${activeLabel}`;

  const handleContainerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <div
      data-testid="view-switcher"
      data-theme={theme}
      data-open={open ? 'true' : 'false'}
      data-compact={compact ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      onKeyDown={handleContainerKeyDown}
      className="view-switcher"
    >
      <div className="view-switcher__bar" data-testid="view-switcher-header">
        <button
          ref={triggerRef}
          type="button"
          data-testid="view-switcher-trigger"
          aria-expanded={open}
          aria-controls={popoverId}
          aria-label={triggerAriaLabel}
          onClick={() => onOpenChange(!open)}
          className="view-switcher__trigger"
        >
          <VectorIconSvg
            icon={activeIcon}
            size={14}
            theme={theme}
            className="pointer-events-none"
          />
          <span className="view-switcher__trigger-label">{activeLabel}</span>
          {activeOption?.countLabel ? (
            <span className="view-switcher__count-pill">{activeOption.countLabel}</span>
          ) : null}
          <VectorIconSvg
            icon={open ? 'ui_chevron_up' : 'ui_chevron_down'}
            size={13}
            theme={theme}
            className="pointer-events-none view-switcher__chevron"
          />
        </button>

        {resolvedPendingGates > 0 ? (
          <button
            type="button"
            data-testid="view-switcher-gate-pill"
            aria-label={`Open pending Approval Gate (${resolvedPendingGates} waiting)`}
            onClick={() => onClickGateBadge?.()}
            className="view-switcher__gate-pill"
          >
            <VectorIconSvg
              icon="proto_hitl"
              size={12}
              theme={theme}
              className="pointer-events-none"
            />
            <span>{`Gate · ${resolvedPendingGates}`}</span>
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          id={popoverId}
          role="region"
          aria-label={popoverLabel}
          data-testid="view-switcher-popover"
          className="view-switcher__popover"
        >
          <ul className="view-switcher__list">
            {options.map((opt) => {
              const isActive = opt.id === activeView;
              const optionAriaLabel = opt.countLabel
                ? `${opt.label} (${opt.countLabel}), shortcut ${opt.shortcutHint}`
                : `${opt.label}, shortcut ${opt.shortcutHint}`;
              return (
                <li key={opt.id} className="view-switcher__item">
                  <button
                    type="button"
                    data-testid={`view-switcher-option-${opt.id}`}
                    data-active={isActive ? 'true' : 'false'}
                    aria-current={isActive ? 'true' : undefined}
                    aria-label={optionAriaLabel}
                    onClick={() => {
                      onSelectView(opt.id);
                      onOpenChange(false);
                    }}
                    className="view-switcher__option"
                  >
                    <span className="view-switcher__option-main">
                      <VectorIconSvg
                        icon={opt.icon}
                        size={14}
                        theme={theme}
                        className="pointer-events-none"
                      />
                      <span className="view-switcher__option-label">{opt.label}</span>
                      {opt.countLabel ? (
                        <span className="view-switcher__option-count">{opt.countLabel}</span>
                      ) : null}
                    </span>
                    <span className="view-switcher__option-meta">
                      {isActive ? (
                        <span
                          data-testid={`view-switcher-active-${opt.id}`}
                          className="view-switcher__active-mark"
                        >
                          <VectorIconSvg
                            icon="ui_check"
                            size={12}
                            theme={theme}
                            className="pointer-events-none"
                          />
                        </span>
                      ) : null}
                      <kbd className="view-switcher__kbd">{opt.shortcutHint}</kbd>
                      {opt.altShortcutHint ? (
                        <kbd className="view-switcher__kbd view-switcher__kbd--alt">
                          {opt.altShortcutHint}
                        </kbd>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
