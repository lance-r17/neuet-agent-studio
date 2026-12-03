import type { ReactElement, ReactNode } from 'react';
import type { ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export interface BottomCommandDockProps {
  theme: ThemeId;
  commandSlot?: ReactNode;
  dispatchSlot: ReactNode;
  onResetCamera: () => void;
  followSelected: boolean;
  canFollow?: boolean;
  onToggleFollow: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onZoomDetail: () => void;
  zoomPercent?: number;
  detailLabel?: string;
  className?: string;
}

export function BottomCommandDock({
  theme,
  commandSlot,
  dispatchSlot,
  onResetCamera,
  followSelected,
  canFollow = true,
  onToggleFollow,
  onZoomOut,
  onZoomIn,
  onZoomDetail,
  zoomPercent,
  detailLabel,
  className,
}: BottomCommandDockProps): ReactElement {
  const layoutClass = commandSlot
    ? 'desktop-island desktop-bottom-dock desktop-bottom-dock--two-row'
    : 'desktop-island desktop-bottom-dock';
  const rootClassName = className ? `${layoutClass} ${className}` : layoutClass;
  const resolvedDetailLabel =
    detailLabel ?? (zoomPercent !== undefined ? `${Math.round(zoomPercent)}%` : '140% Detail');

  const controlsContent = (
    <>
      <div className="desktop-bottom-dock__dispatch">{dispatchSlot}</div>

      <span className="desktop-island__divider" aria-hidden="true" />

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
            <span>{resolvedDetailLabel}</span>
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
    </>
  );

  return (
    <section
      data-testid="desktop-bottom-dock"
      data-theme={theme}
      aria-label="Quick dispatch and camera controls"
      className={rootClassName}
    >
      {commandSlot ? (
        <>
          <div className="desktop-bottom-dock__command">{commandSlot}</div>
          <div className="desktop-bottom-dock__controls">{controlsContent}</div>
        </>
      ) : (
        controlsContent
      )}
    </section>
  );
}
