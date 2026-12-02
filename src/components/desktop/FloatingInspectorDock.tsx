import type { ReactElement, ReactNode } from 'react';
import type { DesktopInspectorTab, ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

const TAB_BUTTON_ID: Record<DesktopInspectorTab, string> = {
  inspector: 'desktop-tab-btn-inspector',
  thread: 'desktop-tab-btn-thread',
  outputs: 'desktop-tab-btn-outputs',
  roster: 'desktop-tab-btn-roster',
};

export interface FloatingInspectorDockProps {
  theme: ThemeId;
  open: boolean;
  activeTab: DesktopInspectorTab;
  activeAgentCount: number;
  maxAgentCount?: number;
  pendingGateCount?: number;
  outputCount?: number;
  onOpenChange: (open: boolean) => void;
  onTabChange: (tab: DesktopInspectorTab) => void;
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
  onOpenChange,
  onTabChange,
  inspectorSlot,
  threadSlot,
  outputsSlot,
  rosterSlot,
  className,
}: FloatingInspectorDockProps): ReactElement {
  const rootClassName = className
    ? `desktop-inspector-dock ${className}`
    : 'desktop-inspector-dock';

  const activePanelContent =
    activeTab === 'thread'
      ? threadSlot
      : activeTab === 'outputs'
        ? outputsSlot
        : activeTab === 'roster'
          ? rosterSlot
          : inspectorSlot;

  return (
    <aside
      data-testid="desktop-inspector-dock"
      data-inspector-open={String(open)}
      data-inspector-tab={activeTab}
      data-theme={theme}
      aria-label="Agent Inspector, Thread, Outputs, and Roster dock"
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
            <div
              role="tablist"
              aria-label="Inspector views"
              className="desktop-inspector-dock__tabs"
            >
              <button
                type="button"
                role="tab"
                id="desktop-tab-btn-inspector"
                data-testid="desktop-tab-inspector"
                aria-selected={activeTab === 'inspector'}
                aria-controls="desktop-inspector-tabpanel"
                data-active={activeTab === 'inspector' ? 'true' : 'false'}
                onClick={() => onTabChange('inspector')}
                className="desktop-inspector-dock__tab"
              >
                <span>Inspector</span>
              </button>

              <button
                type="button"
                role="tab"
                id="desktop-tab-btn-thread"
                data-testid="desktop-tab-thread"
                aria-selected={activeTab === 'thread'}
                aria-controls="desktop-inspector-tabpanel"
                data-active={activeTab === 'thread' ? 'true' : 'false'}
                onClick={() => onTabChange('thread')}
                className="desktop-inspector-dock__tab"
              >
                <span>Thread</span>
                {pendingGateCount > 0 ? (
                  <span
                    data-testid="desktop-tab-thread-gate-dot"
                    className="desktop-inspector-dock__gate-dot"
                    aria-hidden="true"
                  />
                ) : null}
              </button>

              <button
                type="button"
                role="tab"
                id="desktop-tab-btn-outputs"
                data-testid="desktop-tab-outputs"
                aria-selected={activeTab === 'outputs'}
                aria-controls="desktop-inspector-tabpanel"
                data-active={activeTab === 'outputs' ? 'true' : 'false'}
                onClick={() => onTabChange('outputs')}
                className="desktop-inspector-dock__tab"
              >
                <span>Outputs</span>
                {outputCount > 0 ? (
                  <span
                    data-testid="desktop-tab-outputs-badge"
                    className="desktop-inspector-dock__count-pill"
                  >
                    {outputCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                role="tab"
                id="desktop-tab-btn-roster"
                data-testid="desktop-tab-roster"
                aria-selected={activeTab === 'roster'}
                aria-controls="desktop-inspector-tabpanel"
                data-active={activeTab === 'roster' ? 'true' : 'false'}
                onClick={() => onTabChange('roster')}
                className="desktop-inspector-dock__tab"
              >
                <span>{`Roster (${activeAgentCount}/${maxAgentCount})`}</span>
              </button>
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
            aria-labelledby={TAB_BUTTON_ID[activeTab]}
            className="desktop-inspector-dock__body min-h-0 flex-1 overflow-y-auto"
          >
            {activePanelContent}
          </div>
        </div>
      )}
    </aside>
  );
}
