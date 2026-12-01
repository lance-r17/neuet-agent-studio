import type { ReactElement, ReactNode } from 'react';
import type { DesktopInspectorTab, ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export interface FloatingInspectorDockProps {
  theme: ThemeId;
  open: boolean;
  activeTab: DesktopInspectorTab;
  activeAgentCount: number;
  maxAgentCount?: number;
  onOpenChange: (open: boolean) => void;
  onTabChange: (tab: DesktopInspectorTab) => void;
  inspectorSlot: ReactNode;
  rosterSlot: ReactNode;
  className?: string;
}

export function FloatingInspectorDock({
  theme,
  open,
  activeTab,
  activeAgentCount,
  maxAgentCount = 10,
  onOpenChange,
  onTabChange,
  inspectorSlot,
  rosterSlot,
  className,
}: FloatingInspectorDockProps): ReactElement {
  const rootClassName = className
    ? `desktop-inspector-dock ${className}`
    : 'desktop-inspector-dock';

  return (
    <aside
      data-testid="desktop-inspector-dock"
      data-inspector-open={String(open)}
      data-inspector-tab={activeTab}
      data-theme={theme}
      aria-label="Agent Inspector and Roster dock"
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
                Inspector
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
                {`Roster (${activeAgentCount}/${maxAgentCount})`}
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
            aria-labelledby={
              activeTab === 'inspector' ? 'desktop-tab-btn-inspector' : 'desktop-tab-btn-roster'
            }
            className="desktop-inspector-dock__body min-h-0 flex-1 overflow-y-auto"
          >
            {activeTab === 'inspector' ? inspectorSlot : rosterSlot}
          </div>
        </div>
      )}
    </aside>
  );
}
