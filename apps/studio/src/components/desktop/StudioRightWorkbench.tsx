import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  REAL_EPOCH_FLOOR_MS,
  formatElapsedClock,
  formatWallClockHhMmSs,
} from '../../engine/timelineFormatting';
import type {
  ReplayMode,
  ReplaySessionState,
  ReplaySpeed,
  StudioThread,
  ThemeId,
  TimelineViewId,
} from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { StageTimelineDeck } from '../timeline/StageTimelineDeck';
import { usePaneSplitter } from '../timeline/usePaneSplitter';
import '../timeline/timelineLayout.css';
import { ViewSwitcherPopover, type ViewSwitcherOption } from './ViewSwitcherPopover';

export interface StudioRightWorkbenchProps {
  theme: ThemeId;
  open: boolean;
  activeView: TimelineViewId;
  thread: StudioThread | null;
  replaySession: ReplaySessionState | null;
  activeAgentCount: number;
  maxAgentCount?: number;
  pendingGateCount?: number;
  outputCount?: number;
  compact?: boolean;
  reducedMotion?: boolean;
  customWidthPx: number | null;
  maxCustomWidthPx: number;
  upperHeightPx: number;
  maxUpperHeightPx: number;
  logsFolded: boolean;
  threadViewOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectView: (view: TimelineViewId) => void;
  onClickGateBadge?: () => void;
  onDockSideChange: (side: 'bottom' | 'right') => void;
  onCloseTimeline: () => void;
  onCustomWidthChange: (nextPx: number | null) => void;
  onUpperHeightChange: (nextPx: number) => void;
  onToggleLogsFolded: () => void;
  onToggleThreadView: (open: boolean) => void;
  onSelectDagBlock: (blockId: string) => void;
  onSetPlayheadSimMs: (ms: number) => void;
  onSeekLegacyReplay: (progress: number) => void;
  onSetReplayMode: (mode: ReplayMode) => void;
  onSetReplaySpeed: (speed: ReplaySpeed) => void;
  onPrevTurn: () => void;
  onNextTurn: () => void;
  onTogglePlayback: () => void;
  onRestartReplay: () => void;
  onReturnToLive: () => void;
  inspectorSlot: ReactNode;
  outputsSlot: ReactNode;
  rosterSlot: ReactNode;
  threadPanelSlot?: ReactNode;
}

const SPEED_CYCLE: Record<ReplaySpeed, ReplaySpeed> = {
  0.5: 1,
  1: 2,
  2: 3,
  3: 4,
  4: 0.5,
};

export function StudioRightWorkbench({
  theme,
  open,
  activeView,
  thread,
  replaySession,
  activeAgentCount,
  maxAgentCount = 10,
  pendingGateCount = 0,
  outputCount = 0,
  compact = false,
  reducedMotion = false,
  customWidthPx,
  maxCustomWidthPx,
  upperHeightPx,
  maxUpperHeightPx,
  logsFolded,
  threadViewOpen,
  onOpenChange,
  onSelectView,
  onClickGateBadge,
  onDockSideChange,
  onCloseTimeline,
  onCustomWidthChange,
  onUpperHeightChange,
  onToggleLogsFolded,
  onToggleThreadView,
  onSelectDagBlock,
  onSetPlayheadSimMs,
  onSeekLegacyReplay,
  onSetReplayMode,
  onSetReplaySpeed,
  onPrevTurn,
  onNextTurn,
  onTogglePlayback,
  onRestartReplay,
  onReturnToLive,
  inspectorSlot,
  outputsSlot,
  rosterSlot,
  threadPanelSlot,
}: StudioRightWorkbenchProps): ReactElement {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const switcherWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen || typeof document === 'undefined') return undefined;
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

  const defaultWidthPx = compact ? 379 : 475;
  const resolvedWidthPx = customWidthPx ?? defaultWidthPx;
  const minW = compact ? 376 : 440;
  const maxW = Math.max(minW, maxCustomWidthPx);

  const widthSplitter = usePaneSplitter({
    orientation: 'vertical',
    value: resolvedWidthPx,
    min: minW,
    max: maxW,
    step: 16,
    invertDelta: true,
    label: 'Resize right workbench width',
    onChange: (next) => onCustomWidthChange(next),
    onToggleFoldOrReset: () => onCustomWidthChange(null),
  });

  const trackCount = thread?.participantAgentIds.length ?? 0;
  const switcherOptions: ViewSwitcherOption[] = [
    {
      id: 'timeline',
      label: 'Timeline',
      icon: 'ui_roadmap',
      countLabel: trackCount > 0 ? `${trackCount}t` : undefined,
      shortcutHint: '1',
      altShortcutHint: 'Alt+1',
    },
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

  const activeDag = thread?.dag ?? null;
  const hasRealEpoch = Boolean(activeDag && activeDag.timeMap.simStartMs >= REAL_EPOCH_FLOOR_MS);
  const playheadMs =
    activeDag &&
    typeof replaySession?.playheadSimMs === 'number' &&
    Number.isFinite(replaySession.playheadSimMs)
      ? replaySession.playheadSimMs
      : (activeDag ? activeDag.timeMap.simStartMs : 0);
  const simElapsedMs =
    activeDag && replaySession?.playheadSimMs !== undefined
      ? Math.max(0, replaySession.playheadSimMs - activeDag.timeMap.simStartMs)
      : (replaySession?.sourceElapsedMs ?? 0);
  const timecodeLabel = hasRealEpoch
    ? formatWallClockHhMmSs(playheadMs)
    : formatElapsedClock(simElapsedMs);
  const currentSpeed: ReplaySpeed = replaySession?.speed ?? 1;
  const isComplete = Boolean(replaySession && replaySession.progress >= 1 && replaySession.paused);

  const cardStyle: (CSSProperties & { '--right-workbench-custom-width': string }) | undefined =
    customWidthPx !== null
      ? { '--right-workbench-custom-width': `${Math.max(minW, Math.min(maxW, customWidthPx))}px` }
      : undefined;

  return (
    <aside
      data-testid="studio-right-workbench"
      data-inspector-open={String(open)}
      data-timeline-view={activeView}
      data-compact={compact ? 'true' : 'false'}
      data-has-replay={replaySession ? 'true' : 'false'}
      data-has-gate={activeView !== 'outputs' && pendingGateCount > 0 ? 'true' : 'false'}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-label="Studio Right Workbench"
      className="studio-right-workbench"
    >
      {!open ? (
        <button
          type="button"
          data-testid="desktop-inspector-expand"
          aria-label="Open studio right workbench"
          title="Open right workbench (])"
          onClick={() => onOpenChange(true)}
          className="desktop-island desktop-inspector-dock__expand"
        >
          <VectorIconSvg
            icon="ui_chevron_left"
            theme={theme}
            size={16}
            className="pointer-events-none"
          />
          <span>{activeView === 'timeline' ? 'Timeline' : 'Inspector'}</span>
          {pendingGateCount > 0 ? (
            <span className="desktop-inspector-dock__gate-dot" aria-hidden="true" />
          ) : null}
          <kbd className="desktop-kbd-hint" aria-hidden="true">
            ]
          </kbd>
        </button>
      ) : (
        <div
          className="desktop-island-drawer studio-right-workbench__card"
          style={cardStyle}
        >
          <div
            {...widthSplitter.separatorProps}
            data-testid="right-workbench-width-splitter"
            className="studio-right-workbench__width-splitter"
          />

          <header
            data-testid="studio-right-workbench-header"
            className="studio-right-workbench__header"
          >
            <div ref={switcherWrapRef} className="studio-right-workbench__switcher">
              <ViewSwitcherPopover
                theme={theme}
                activeView={activeView}
                options={switcherOptions}
                open={popoverOpen}
                onOpenChange={setPopoverOpen}
                onSelectView={(nextView) => onSelectView(nextView)}
                pendingGateCount={activeView === 'outputs' ? 0 : pendingGateCount}
                onClickGateBadge={onClickGateBadge}
                compact={compact}
                reducedMotion={reducedMotion}
                popoverLabel="Switch workbench view"
              />
            </div>

            <div className="studio-right-workbench__controls">
              {replaySession ? (
                <div className="workbench-transport workbench-transport--tight" role="group" aria-label="Replay controls">
                  <button
                    type="button"
                    data-testid="stage-replay-prev-btn"
                    aria-label="Previous turn"
                    disabled={replaySession.turnIndex <= 0}
                    onClick={onPrevTurn}
                    className="workbench-btn workbench-btn--compact"
                  >
                    |&lt;
                  </button>
                  <button
                    type="button"
                    data-testid="stage-replay-toggle"
                    aria-label={replaySession.paused ? 'Play replay' : 'Pause replay'}
                    aria-pressed={!replaySession.paused}
                    onClick={onTogglePlayback}
                    className="workbench-btn workbench-btn--accent workbench-btn--compact"
                  >
                    {replaySession.paused ? 'Play' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    data-testid="stage-replay-next-btn"
                    aria-label="Next turn"
                    disabled={replaySession.turnIndex >= Math.max(1, replaySession.totalTurns) - 1}
                    onClick={onNextTurn}
                    className="workbench-btn workbench-btn--compact"
                  >
                    &gt;|
                  </button>
                  {isComplete ? (
                    <button
                      type="button"
                      data-testid="stage-replay-restart"
                      aria-label="Play Again"
                      onClick={onRestartReplay}
                      className="workbench-btn workbench-btn--compact"
                    >
                      Again
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="workbench-speed-cycle"
                    aria-label={`Playback speed ${currentSpeed}x`}
                    title="Cycle playback speed"
                    onClick={() => onSetReplaySpeed(SPEED_CYCLE[currentSpeed])}
                    className="workbench-btn workbench-btn--compact"
                  >
                    {`${currentSpeed}x`}
                  </button>
                  {!compact ? (
                    <span data-testid="workbench-timecode" className="workbench-timecode">
                      {timecodeLabel}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    data-testid="stage-replay-return-live"
                    aria-label="Return to Live"
                    onClick={onReturnToLive}
                    className="workbench-btn workbench-btn--live workbench-btn--compact"
                  >
                    Live
                  </button>
                </div>
              ) : null}

              <div className="workbench-dock-switch" role="group" aria-label="Dock placement">
                <button
                  type="button"
                  data-testid="dock-switch-bottom"
                  aria-label="Dock to Bottom"
                  title="Dock to Bottom (Shift+D)"
                  aria-pressed="false"
                  data-active="false"
                  onClick={() => onDockSideChange('bottom')}
                  className="workbench-icon-btn workbench-icon-btn--sm"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" />
                    <rect x="3.5" y="9" width="9" height="3" rx="1" fill="currentColor" />
                  </svg>
                </button>
                <button
                  type="button"
                  data-testid="dock-switch-right"
                  aria-label="Dock to Right"
                  title="Dock to Right (Shift+D)"
                  aria-pressed="true"
                  data-active="true"
                  onClick={() => onDockSideChange('right')}
                  className="workbench-icon-btn workbench-icon-btn--sm"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" />
                    <rect x="9.5" y="4" width="3" height="8" rx="1" fill="currentColor" />
                  </svg>
                </button>
              </div>

              <button
                type="button"
                data-testid="desktop-inspector-collapse"
                aria-label="Collapse right workbench"
                title="Collapse right workbench (])"
                onClick={() => onOpenChange(false)}
                className="workbench-icon-btn workbench-icon-btn--sm"
              >
                <VectorIconSvg icon="ui_chevron_right" theme={theme} size={13} className="pointer-events-none" />
              </button>

              <button
                type="button"
                data-testid="timeline-close-btn"
                aria-label="Close Timeline workbench (T)"
                title="Close Timeline (T)"
                onClick={onCloseTimeline}
                className="workbench-icon-btn workbench-icon-btn--sm"
              >
                <VectorIconSvg icon="ui_close" theme={theme} size={13} className="pointer-events-none" />
              </button>
            </div>
          </header>

          <div
            data-testid="studio-right-workbench-body"
            className="studio-right-workbench__body"
          >
            {activeView === 'timeline' ? (
              <StageTimelineDeck
                theme={theme}
                thread={thread}
                replaySession={replaySession}
                railPreset="desktop_right"
                interactionMode="desktop"
                layoutMode="vertical_split"
                reducedMotion={reducedMotion}
                logsFolded={logsFolded}
                onToggleLogsFolded={onToggleLogsFolded}
                threadViewOpen={threadViewOpen}
                onToggleThreadView={onToggleThreadView}
                threadPanelSlot={threadPanelSlot}
                onSelectDagBlock={onSelectDagBlock}
                onSetPlayheadSimMs={onSetPlayheadSimMs}
                onSeekLegacyReplay={onSeekLegacyReplay}
                onSetReplayMode={onSetReplayMode}
                upperHeightPx={upperHeightPx}
                onUpperHeightChange={onUpperHeightChange}
                maxUpperHeightPx={maxUpperHeightPx}
              />
            ) : (
              <div
                id="desktop-inspector-tabpanel"
                role="tabpanel"
                aria-label={`${activeView} view`}
                className="studio-right-workbench__panel-scroll"
              >
                {activeView === 'outputs'
                  ? outputsSlot
                  : activeView === 'roster'
                    ? rosterSlot
                    : inspectorSlot}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
