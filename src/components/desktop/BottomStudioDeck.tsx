import type { CSSProperties, ReactElement, ReactNode } from 'react';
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
} from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { StageTimelineDeck } from '../timeline/StageTimelineDeck';
import { usePaneSplitter } from '../timeline/usePaneSplitter';
import '../timeline/timelineLayout.css';

export interface BottomStudioDeckProps {
  theme: ThemeId;
  thread: StudioThread | null;
  replaySession: ReplaySessionState | null;
  heightPx: number;
  maxHeightPx: number;
  splitRatioPct: number;
  logsFolded: boolean;
  threadViewOpen: boolean;
  commandDispatchLocked?: boolean;
  reducedMotion?: boolean;
  onHeightChange: (nextPx: number) => void;
  onSplitRatioChange: (nextPct: number) => void;
  onToggleLogsFolded: () => void;
  onToggleThreadView: (open: boolean) => void;
  onDockSideChange: (side: 'bottom' | 'right') => void;
  onCloseTimeline: () => void;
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
  onReclaimPrompt?: () => void;
  onResetCamera?: () => void;
  onZoomOut?: () => void;
  onZoomIn?: () => void;
  threadPanelSlot?: ReactNode;
}

const SPEED_OPTIONS: readonly ReplaySpeed[] = [0.5, 1, 2, 3, 4];

export function BottomStudioDeck({
  theme,
  thread,
  replaySession,
  heightPx,
  maxHeightPx,
  splitRatioPct,
  logsFolded,
  threadViewOpen,
  commandDispatchLocked = false,
  reducedMotion = false,
  onHeightChange,
  onSplitRatioChange,
  onToggleLogsFolded,
  onToggleThreadView,
  onDockSideChange,
  onCloseTimeline,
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
  onReclaimPrompt,
  onResetCamera,
  onZoomOut,
  onZoomIn,
  threadPanelSlot,
}: BottomStudioDeckProps): ReactElement {
  const clampedMaxH = Math.max(180, Math.min(320, maxHeightPx));
  const clampedH = Math.max(180, Math.min(clampedMaxH, heightPx));

  const heightSplitter = usePaneSplitter({
    orientation: 'horizontal',
    value: clampedH,
    min: 180,
    max: clampedMaxH,
    step: 16,
    invertDelta: true,
    label: 'Resize bottom timeline workbench height',
    onChange: onHeightChange,
    onToggleFoldOrReset: () => onHeightChange(288),
  });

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
  const simTotalMs = activeDag
    ? activeDag.timeMap.totalSimMs
    : (replaySession?.sourceDurationMs ?? 0);
  const timecodeLabel =
    hasRealEpoch && activeDag
      ? `${formatWallClockHhMmSs(playheadMs)} / ${formatWallClockHhMmSs(activeDag.timeMap.simEndMs)}`
      : `${formatElapsedClock(simElapsedMs)} / ${formatElapsedClock(simTotalMs)}`;
  const currentSpeed: ReplaySpeed = replaySession?.speed ?? 1;
  const isComplete = Boolean(replaySession && replaySession.progress >= 1 && replaySession.paused);

  const deckStyle: CSSProperties = {
    height: `${clampedH}px`,
  };

  return (
    <section
      data-testid="bottom-studio-deck"
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-label="Timeline and Block Logs workbench"
      className="desktop-island-drawer bottom-studio-deck"
      style={deckStyle}
    >
      <div
        {...heightSplitter.separatorProps}
        data-testid="bottom-deck-height-splitter"
        className="bottom-studio-deck__top-splitter"
      />

      <header
        data-testid="bottom-studio-deck-header"
        className="workbench-header"
      >
        <div className="workbench-header__left">
          <span className="workbench-header__title-badge">
            <VectorIconSvg
              icon="ui_roadmap"
              size={13}
              theme={theme}
              className="pointer-events-none"
            />
            <span>Timeline</span>
          </span>
          {thread ? (
            <span className="workbench-header__thread-title">{thread.title}</span>
          ) : null}
        </div>

        <div className="workbench-header__right">
          {replaySession ? (
            <div className="workbench-transport" role="group" aria-label="Replay playback controls">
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
                className="workbench-btn workbench-btn--accent"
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
                  onClick={onRestartReplay}
                  className="workbench-btn"
                >
                  Play Again
                </button>
              ) : null}

              <div className="workbench-speeds" role="group" aria-label="Playback speed">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    data-testid={`stage-replay-speed-${sp}`}
                    aria-pressed={currentSpeed === sp}
                    data-active={currentSpeed === sp ? 'true' : 'false'}
                    onClick={() => onSetReplaySpeed(sp)}
                    className="workbench-btn workbench-btn--compact"
                  >
                    {`${sp}x`}
                  </button>
                ))}
              </div>

              <span data-testid="workbench-timecode" className="workbench-timecode">
                {timecodeLabel}
              </span>

              <button
                type="button"
                data-testid="stage-replay-return-live"
                onClick={onReturnToLive}
                className="workbench-btn workbench-btn--live"
              >
                Return to Live
              </button>
            </div>
          ) : commandDispatchLocked && onReclaimPrompt ? (
            <button
              type="button"
              data-testid="desktop-reclaim-prompt-btn"
              onClick={onReclaimPrompt}
              className="workbench-btn workbench-btn--accent"
            >
              + Prompt
            </button>
          ) : null}

          {onResetCamera && onZoomOut && onZoomIn ? (
            <div className="workbench-camera-group" role="group" aria-label="Stage camera controls">
              <button
                type="button"
                data-testid="desktop-camera-reset"
                aria-label="Reset camera view"
                title="Reset camera view"
                onClick={onResetCamera}
                className="workbench-icon-btn"
              >
                <VectorIconSvg icon="ui_reset_view" size={13} theme={theme} className="pointer-events-none" />
              </button>
              <button
                type="button"
                data-testid="desktop-zoom-out"
                aria-label="Zoom out"
                onClick={onZoomOut}
                className="workbench-btn workbench-btn--compact"
              >
                -
              </button>
              <button
                type="button"
                data-testid="desktop-zoom-in"
                aria-label="Zoom in"
                onClick={onZoomIn}
                className="workbench-btn workbench-btn--compact"
              >
                +
              </button>
            </div>
          ) : null}

          <div className="workbench-dock-switch" role="group" aria-label="Dock placement">
            <button
              type="button"
              data-testid="dock-switch-bottom"
              aria-label="Dock to Bottom"
              title="Dock to Bottom (Shift+D)"
              aria-pressed="true"
              data-active="true"
              onClick={() => onDockSideChange('bottom')}
              className="workbench-icon-btn"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" />
                <rect x="3.5" y="9" width="9" height="3" rx="1" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              data-testid="dock-switch-right"
              aria-label="Dock to Right"
              title="Dock to Right (Shift+D)"
              aria-pressed="false"
              data-active="false"
              onClick={() => onDockSideChange('right')}
              className="workbench-icon-btn"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" />
                <rect x="9.5" y="4" width="3" height="8" rx="1" fill="currentColor" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            data-testid="timeline-close-btn"
            aria-label="Close Timeline workbench (T)"
            title="Close Timeline (T)"
            onClick={onCloseTimeline}
            className="workbench-icon-btn"
          >
            <VectorIconSvg icon="ui_close" size={14} theme={theme} className="pointer-events-none" />
          </button>
        </div>
      </header>

      <div className="bottom-studio-deck__body">
        <StageTimelineDeck
          theme={theme}
          thread={thread}
          replaySession={replaySession}
          railPreset="desktop_bottom"
          interactionMode="desktop"
          layoutMode="horizontal_split"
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
          splitRatioPct={splitRatioPct}
          onSplitRatioChange={onSplitRatioChange}
        />
      </div>
    </section>
  );
}
