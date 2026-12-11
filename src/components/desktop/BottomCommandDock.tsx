import type { ReactElement, ReactNode } from 'react';
import type { ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export interface BottomCommandDockProps {
  theme: ThemeId;
  commandSlot?: ReactNode;
  onResetCamera: () => void;
  followSelected: boolean;
  canFollow?: boolean;
  onToggleFollow: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onZoomDetail: () => void;
  zoomPercent?: number;
  detailLabel?: string;
  timelineOpen?: boolean;
  onToggleTimeline?: () => void;
  commandDispatchLocked?: boolean;
  hasActiveReplay?: boolean;
  replayPaused?: boolean;
  onReclaimPrompt?: () => void;
  onReturnToLive?: () => void;
  corridorCompact?: boolean;
  className?: string;
}

export function BottomCommandDock({
  theme,
  commandSlot,
  onResetCamera,
  followSelected,
  canFollow = true,
  onToggleFollow,
  onZoomOut,
  onZoomIn,
  onZoomDetail,
  zoomPercent,
  detailLabel,
  timelineOpen = false,
  onToggleTimeline,
  commandDispatchLocked = false,
  hasActiveReplay = false,
  replayPaused = false,
  onReclaimPrompt,
  onReturnToLive,
  corridorCompact = false,
  className,
}: BottomCommandDockProps): ReactElement {
  const layoutClass = 'desktop-island desktop-bottom-dock';
  const rootClassName = className ? `${layoutClass} ${className}` : layoutClass;
  const resolvedDetailLabel =
    detailLabel ?? (zoomPercent !== undefined ? `${Math.round(zoomPercent)}%` : '140% Detail');

  const cameraCluster = (
    <div role="group" aria-label="Camera controls" className="desktop-bottom-dock__camera">
      <button
        type="button"
        data-testid="desktop-camera-reset"
        aria-label="Reset camera view"
        title="Reset camera view"
        onClick={onResetCamera}
        className="desktop-icon-pill"
      >
        <VectorIconSvg
          icon="ui_reset_view"
          theme={theme}
          size={15}
          className="pointer-events-none"
        />
      </button>

      <button
        type="button"
        data-testid="desktop-follow-toggle"
        aria-pressed={followSelected}
        disabled={!canFollow}
        aria-label="Follow selected agent"
        title="Follow selected agent"
        data-active={followSelected ? 'true' : 'false'}
        onClick={() => {
          if (canFollow) {
            onToggleFollow();
          }
        }}
        className="desktop-icon-pill"
      >
        <VectorIconSvg
          icon="ui_follow"
          theme={theme}
          size={15}
          className="pointer-events-none"
        />
      </button>

      <div className="desktop-zoom-cluster">
        <button
          type="button"
          data-testid="desktop-zoom-out"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={onZoomOut}
          className="desktop-zoom-step"
        >
          -
        </button>

        <button
          type="button"
          data-testid="desktop-zoom-detail"
          aria-label={`Detail zoom (${resolvedDetailLabel})`}
          title="Jump to detail zoom"
          onClick={onZoomDetail}
          className="desktop-zoom-detail"
        >
          <VectorIconSvg
            icon="ui_zoom"
            theme={theme}
            size={13}
            className="pointer-events-none"
          />
          <span className="desktop-bottom-dock__compact-label">{resolvedDetailLabel}</span>
        </button>

        <button
          type="button"
          data-testid="desktop-zoom-in"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={onZoomIn}
          className="desktop-zoom-step"
        >
          +
        </button>
      </div>
    </div>
  );

  const showReclaimedLockedPrompt = Boolean(commandDispatchLocked && onReclaimPrompt);

  return (
    <section
      data-testid="desktop-bottom-dock"
      data-theme={theme}
      data-corridor-compact={corridorCompact ? 'true' : 'false'}
      aria-label="Workflow and camera controls"
      className={rootClassName}
    >
      {showReclaimedLockedPrompt ? (
        <>
          <div className="desktop-bottom-dock__reclaim">
            <button
              type="button"
              data-testid="desktop-reclaim-prompt-btn"
              aria-label="Return to live Squad to compose prompt"
              title="Return to live Squad to compose prompt"
              onClick={onReclaimPrompt}
              className="desktop-action-pill desktop-action-pill--accent desktop-reclaim-prompt-btn"
            >
              <VectorIconSvg
                icon="term_dispatch"
                theme={theme}
                size={13}
                className="pointer-events-none"
              />
              <span>+ Prompt</span>
            </button>
            {hasActiveReplay && onReturnToLive && !corridorCompact ? (
              <button
                type="button"
                data-testid="desktop-replay-return-live-btn"
                aria-label="Return to Live"
                onClick={onReturnToLive}
                className="desktop-action-pill"
              >
                <span>Live</span>
              </button>
            ) : null}
          </div>
          <span className="desktop-island__divider shrink-0" aria-hidden="true" />
        </>
      ) : commandSlot ? (
        <>
          <div className="desktop-bottom-dock__command">{commandSlot}</div>
          <span className="desktop-island__divider shrink-0" aria-hidden="true" />
        </>
      ) : null}

      {onToggleTimeline ? (
        <>
          <button
            type="button"
            data-testid="desktop-timeline-toggle"
            aria-pressed={timelineOpen}
            aria-label={
              hasActiveReplay && replayPaused
                ? 'Reopen Timeline workbench (replay paused)'
                : 'Toggle Timeline workbench (T)'
            }
            title="Toggle Timeline workbench (T)"
            data-active={timelineOpen ? 'true' : 'false'}
            onClick={onToggleTimeline}
            className="desktop-action-pill desktop-timeline-toggle"
          >
            <VectorIconSvg
              icon="ui_roadmap"
              theme={theme}
              size={14}
              className="pointer-events-none"
            />
            <span className="desktop-bottom-dock__compact-label">
              {hasActiveReplay && replayPaused ? 'Paused' : 'Timeline'}
            </span>
            <kbd className="desktop-kbd-hint desktop-bottom-dock__compact-label" aria-hidden="true">
              T
            </kbd>
          </button>
          <span className="desktop-island__divider shrink-0" aria-hidden="true" />
        </>
      ) : null}

      {cameraCluster}
    </section>
  );
}
