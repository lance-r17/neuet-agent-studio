import React from 'react';
import type { SheetDetent, ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export const SHEET_DETENT_ORDER: readonly SheetDetent[] = [
  'collapsed',
  'peek',
  'half',
  'full',
];

export const SHEET_SWIPE_THRESHOLD_PX = 24;

export function stepSheetDetent(detent: SheetDetent, direction: 'up' | 'down'): SheetDetent {
  const idx = SHEET_DETENT_ORDER.indexOf(detent);
  if (idx < 0) return detent;
  const nextIdx =
    direction === 'up'
      ? Math.min(SHEET_DETENT_ORDER.length - 1, idx + 1)
      : Math.max(0, idx - 1);
  return SHEET_DETENT_ORDER[nextIdx];
}

export function resolveSwipeDetent(
  detent: SheetDetent,
  startY: number,
  endY: number,
  thresholdPx: number = SHEET_SWIPE_THRESHOLD_PX,
): SheetDetent {
  const deltaY = endY - startY;
  if (Math.abs(deltaY) < thresholdPx) {
    return detent;
  }
  return stepSheetDetent(detent, deltaY < 0 ? 'up' : 'down');
}

export interface SnapSheetProps {
  theme: ThemeId;
  detent: SheetDetent;
  onDetentChange: (nextDetent: SheetDetent) => void;
  title?: string;
  headerExtra?: React.ReactNode;
  onClose?: () => void;
  dockClearance?: boolean;
  side?: 'bottom' | 'right';
  isTimelineSheet?: boolean;
  className?: string;
  children?: React.ReactNode;
}

interface DragOrigin {
  y: number;
  source: 'pointer' | 'touch';
}

const HANDLE_DRAG_ORIGINS = new WeakMap<object, DragOrigin>();

export const SnapSheet: React.FC<SnapSheetProps> = ({
  theme,
  detent,
  onDetentChange,
  title,
  headerExtra,
  onClose,
  dockClearance = true,
  side = 'bottom',
  isTimelineSheet = false,
  className,
  children,
}) => {
  const fallbackKey = {};
  const isCollapsed = detent === 'collapsed';
  const isFull = detent === 'full';
  const toggleDirection: 'up' | 'down' = isFull ? 'down' : 'up';
  const toggleIcon = isFull ? 'ui_chevron_down' : 'ui_chevron_up';
  const toggleLabel = isFull ? 'Collapse sheet' : 'Expand sheet';

  const baseClass = [
    'snap-sheet',
    dockClearance ? 'snap-sheet--dock-clearance' : '',
    side === 'right' ? 'snap-sheet--landscape-right' : 'safe-area-x',
  ]
    .filter(Boolean)
    .join(' ');
  const rootClassName = className ? `${baseClass} ${className}` : baseClass;

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (side === 'right') return;
    const key = ev.currentTarget ?? fallbackKey;
    HANDLE_DRAG_ORIGINS.set(key, { y: ev.clientY, source: 'pointer' });
    ev.currentTarget?.setPointerCapture?.(ev.pointerId);
  };

  const handlePointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (side === 'right') return;
    const key = ev.currentTarget ?? fallbackKey;
    const start = HANDLE_DRAG_ORIGINS.get(key);
    if (!start || start.source !== 'pointer') return;
    HANDLE_DRAG_ORIGINS.delete(key);
    ev.currentTarget?.releasePointerCapture?.(ev.pointerId);
    const next = resolveSwipeDetent(detent, start.y, ev.clientY);
    if (next !== detent) {
      onDetentChange(next);
    }
  };

  const handlePointerCancel = (ev: React.PointerEvent<HTMLDivElement>) => {
    const key = ev.currentTarget ?? fallbackKey;
    HANDLE_DRAG_ORIGINS.delete(key);
    ev.currentTarget?.releasePointerCapture?.(ev.pointerId);
  };

  const handleTouchStart = (ev: React.TouchEvent<HTMLDivElement>) => {
    if (side === 'right') return;
    const key = ev.currentTarget ?? fallbackKey;
    if (HANDLE_DRAG_ORIGINS.has(key)) return;
    const touch = ev.touches[0];
    if (!touch) return;
    HANDLE_DRAG_ORIGINS.set(key, { y: touch.clientY, source: 'touch' });
  };

  const handleTouchEnd = (ev: React.TouchEvent<HTMLDivElement>) => {
    if (side === 'right') return;
    const key = ev.currentTarget ?? fallbackKey;
    const start = HANDLE_DRAG_ORIGINS.get(key);
    if (!start || start.source !== 'touch') return;
    HANDLE_DRAG_ORIGINS.delete(key);
    const touch = ev.changedTouches[0];
    if (!touch) return;
    const next = resolveSwipeDetent(detent, start.y, touch.clientY);
    if (next !== detent) {
      onDetentChange(next);
    }
  };

  return (
    <section
      data-testid="snap-sheet"
      data-sheet-detent={detent}
      data-sheet-side={side}
      data-timeline-sheet={isTimelineSheet ? 'true' : 'false'}
      data-theme={theme}
      aria-label={title || 'Workspace panel'}
      aria-hidden={isCollapsed}
      className={rootClassName}
    >
      <div
        data-testid="sheet-handle"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="snap-sheet__handle"
      >
        <span className="snap-sheet__pill" aria-hidden="true" />
      </div>

      <div className="snap-sheet__header">
        <div className="snap-sheet__title-wrap">
          {title ? <h2 className="snap-sheet__title">{title}</h2> : null}
          {headerExtra}
        </div>

        <div className="snap-sheet__actions">
          <button
            type="button"
            data-testid="sheet-detent-toggle"
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => onDetentChange(stepSheetDetent(detent, toggleDirection))}
            className="snap-sheet__icon-btn"
          >
            <VectorIconSvg icon={toggleIcon} size={18} theme={theme} className="pointer-events-none" />
          </button>

          {onClose ? (
            <button
              type="button"
              data-testid="sheet-close-btn"
              aria-label="Close sheet"
              title="Close sheet"
              onClick={onClose}
              className="snap-sheet__icon-btn"
            >
              <VectorIconSvg icon="ui_close" size={18} theme={theme} className="pointer-events-none" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="snap-sheet__body">{children}</div>
    </section>
  );
};
