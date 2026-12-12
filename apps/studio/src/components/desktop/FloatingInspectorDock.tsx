import type { ReactElement, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { DesktopInspectorTab, ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { ViewSwitcherPopover, type ViewSwitcherOption, type WorkbenchViewId } from './ViewSwitcherPopover';

export interface FloatingInspectorDockProps {
  theme: ThemeId;
  open: boolean;
  activeTab: DesktopInspectorTab;
  activeAgentCount: number;
  maxAgentCount?: number;
  pendingGateCount?: number;
  outputCount?: number;
  compact?: boolean;
  reducedMotion?: boolean;
  onOpenChange: (open: boolean) => void;
  onTabChange: (tab: DesktopInspectorTab) => void;
  onClickGateBadge?: () => void;
  inspectorSlot: ReactNode;
  threadSlot?: ReactNode;
  outputsSlot?: ReactNode;
  rosterSlot: ReactNode;
  className?: string;
}

export function FloatingInspectorDock({
  theme,
  open,
  activeTab,
  activeAgentCount,
  maxAgentCount = 10,
  pendingGateCount = 0,
  outputCount = 0,
  compact = false,
  reducedMotion = false,
  onOpenChange,
  onTabChange,
  onClickGateBadge,
  inspectorSlot,
  outputsSlot,
  rosterSlot,
  className,
}: FloatingInspectorDockProps): ReactElement {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const switcherWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen || typeof document === 'undefined') {
      return undefined;
    }
    const onPointerDown = (ev: PointerEvent) => {
      // SAFETY: DOM PointerEvent.target in pointerdown is a Node when non-null.
      const target = ev.target as Node | null;
      if (target && switcherWrapRef.current?.contains(target)) {
        return;
      }
      setPopoverOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [popoverOpen]);

  const rootClassName = className
    ? `desktop-inspector-dock ${className}`
    : 'desktop-inspector-dock';

  const resolvedView: Exclude<WorkbenchViewId, 'timeline'> =
    activeTab === 'outputs' || activeTab === 'roster' ? activeTab : 'inspector';

  const switcherOptions: ViewSwitcherOption[] = [
    {
      id: 'inspector',
      label: 'Inspector',
      icon: 'term_dev',
      shortcutHint: '2',
      altShortcutHint: 'Alt+2',
    },
    {
      id: 'outputs',
      label: 'Outputs',
      icon: 'prop_boxes',
      countLabel: outputCount > 0 ? String(outputCount) : undefined,
      shortcutHint: '3',
      altShortcutHint: 'Alt+3',
    },
    {
      id: 'roster',
      label: 'Roster',
      icon: 'ui_people',
      countLabel: `${activeAgentCount}/${maxAgentCount}`,
      shortcutHint: '4',
      altShortcutHint: 'Alt+4',
    },
  ];

  const activePanelContent =
    resolvedView === 'outputs'
      ? outputsSlot
      : resolvedView === 'roster'
        ? rosterSlot
        : inspectorSlot;

  return (
    <aside
      data-testid="desktop-inspector-dock"
      data-inspector-open={String(open)}
      data-inspector-tab={resolvedView}
      data-theme={theme}
      aria-label="Agent Inspector, Outputs, and Roster dock"
      className={rootClassName}
    >
      {!open ? (
        <button
          type="button"
          data-testid="desktop-inspector-expand"
          aria-label="Open inspector dock"
          title="Open inspector dock (])"
          onClick={() => onOpenChange(true)}
          className="desktop-island desktop-inspector-dock__expand"
        >
          <VectorIconSvg
            icon="ui_chevron_left"
            theme={theme}
            size={16}
            className="pointer-events-none"
          />
          <span>Inspector</span>
          {pendingGateCount > 0 ? (
            <span className="desktop-inspector-dock__gate-dot" aria-hidden="true" />
          ) : null}
          <kbd className="desktop-kbd-hint" aria-hidden="true">
            ]
          </kbd>
        </button>
      ) : (
        <div className="desktop-island desktop-inspector-dock__card">
          <div className="desktop-inspector-dock__header">
            <div ref={switcherWrapRef} className="desktop-inspector-dock__switcher">
              <ViewSwitcherPopover
                theme={theme}
                activeView={resolvedView}
                options={switcherOptions}
                open={popoverOpen}
                onOpenChange={setPopoverOpen}
                onSelectView={(nextView) => {
                  if (nextView === 'inspector' || nextView === 'outputs' || nextView === 'roster') {
                    onTabChange(nextView);
                  }
                }}
                pendingGateCount={resolvedView === 'outputs' ? 0 : pendingGateCount}
                onClickGateBadge={onClickGateBadge ?? (() => onTabChange('outputs'))}
                compact={compact}
                reducedMotion={reducedMotion}
                popoverLabel="Switch studio view"
              />
            </div>

            <button
              type="button"
              data-testid="desktop-inspector-collapse"
              aria-label="Collapse inspector dock"
              title="Collapse inspector dock (])"
              onClick={() => onOpenChange(false)}
              className="desktop-icon-pill"
            >
              <VectorIconSvg
                icon="ui_chevron_right"
                theme={theme}
                size={15}
                className="pointer-events-none"
              />
            </button>
          </div>

          <div
            id="desktop-inspector-tabpanel"
            role="tabpanel"
            aria-label={`${resolvedView} panel`}
            className="desktop-inspector-dock__body min-h-0 flex-1 overflow-y-auto"
          >
            {activePanelContent}
          </div>
        </div>
      )}
    </aside>
  );
}
