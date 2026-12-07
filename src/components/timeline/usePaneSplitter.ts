import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface PaneSplitterOptions {
  orientation: 'horizontal' | 'vertical';
  value: number;
  min: number;
  max: number;
  step?: number;
  invertDelta?: boolean;
  unitMode?: 'px' | 'percent';
  measureContainerPx?: () => number;
  label: string;
  onChange: (next: number) => void;
  onDragFrame?: (next: number, containerPx: number) => void;
  onDragCommit?: (next: number) => void;
  onToggleFoldOrReset?: () => void;
}

function clampFloat(value: number, min: number, max: number): number {
  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  if (!Number.isFinite(value)) return safeMin;
  return Math.min(safeMax, Math.max(safeMin, value));
}

function clampRounded(value: number, min: number, max: number): number {
  return Math.round(clampFloat(value, min, max));
}

export function usePaneSplitter({
  orientation,
  value,
  min,
  max,
  step = 16,
  invertDelta = false,
  unitMode = 'px',
  measureContainerPx,
  label,
  onChange,
  onDragFrame,
  onDragCommit,
  onToggleFoldOrReset,
}: PaneSplitterOptions) {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startCoord: number;
    startValue: number;
    latestValue: number;
    containerPx: number;
    target: HTMLElement | null;
  } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingFrameRef = useRef<{ next: number; containerPx: number } | null>(null);
  const onDragFrameRef = useRef(onDragFrame);
  onDragFrameRef.current = onDragFrame;

  const clampedValue = clampRounded(value, min, max);
  const currentFloatValue = clampFloat(value, min, max);

  const cancelPendingRaf = useCallback(() => {
    pendingFrameRef.current = null;
    if (rafIdRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame?.(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const endDrag = useCallback(
    (restoreInitial: boolean) => {
      const active = dragRef.current;
      if (!active) return;
      cancelPendingRaf();
      const finalValue = restoreInitial ? active.startValue : active.latestValue;
      dragRef.current = null;
      setIsDragging(false);
      if (typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.splitterDragging;
      }
      try {
        active.target?.releasePointerCapture?.(active.pointerId);
      } catch {
        // Ignore already released capture
      }
      if (unitMode === 'percent') {
        onDragFrameRef.current?.(finalValue, active.containerPx);
        onDragCommit?.(finalValue);
        onChange(finalValue);
      } else if (restoreInitial) {
        onChange(clampRounded(active.startValue, min, max));
      }
    },
    [cancelPendingRaf, max, min, onChange, onDragCommit, unitMode],
  );

  useEffect(() => {
    if (!isDragging || typeof window === 'undefined') {
      return undefined;
    }
    const handleWindowKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        endDrag(true);
      }
    };
    window.addEventListener('keydown', handleWindowKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown, true);
    };
  }, [endDrag, isDragging]);

  useEffect(() => {
    return () => {
      cancelPendingRaf();
      if (dragRef.current && typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.splitterDragging;
      }
    };
  }, [cancelPendingRaf]);

  const onPointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.stopPropagation();
      const coord = orientation === 'vertical' ? ev.clientX : ev.clientY;
      const measuredPx =
        unitMode === 'percent'
          ? (measureContainerPx?.() ||
              (orientation === 'vertical'
                ? ev.currentTarget.parentElement?.getBoundingClientRect().width
                : ev.currentTarget.parentElement?.getBoundingClientRect().height) ||
              0)
          : 0;
      const startValue = unitMode === 'percent' ? currentFloatValue : clampedValue;
      dragRef.current = {
        pointerId: ev.pointerId,
        startCoord: coord,
        startValue,
        latestValue: startValue,
        containerPx: measuredPx,
        target: ev.currentTarget,
      };
      setIsDragging(true);
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.splitterDragging = 'true';
      }
      try {
        ev.currentTarget.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore synthetic environments without pointer capture
      }
    },
    [clampedValue, currentFloatValue, measureContainerPx, orientation, unitMode],
  );

  const onPointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      const active = dragRef.current;
      if (!active || active.pointerId !== ev.pointerId) return;
      ev.preventDefault();
      ev.stopPropagation();
      const coord = orientation === 'vertical' ? ev.clientX : ev.clientY;
      const rawDeltaPx = coord - active.startCoord;
      const signedDeltaPx = invertDelta ? -rawDeltaPx : rawDeltaPx;
      if (unitMode === 'percent') {
        const denom = Math.max(
          1,
          active.containerPx > 0 ? active.containerPx : (measureContainerPx?.() ?? 1),
        );
        const nextVal = clampFloat(active.startValue + (signedDeltaPx / denom) * 100, min, max);
        active.latestValue = nextVal;
        if (onDragFrameRef.current) {
          pendingFrameRef.current = { next: nextVal, containerPx: denom };
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            if (rafIdRef.current === null) {
              rafIdRef.current = window.requestAnimationFrame(() => {
                rafIdRef.current = null;
                const frame = pendingFrameRef.current;
                pendingFrameRef.current = null;
                if (frame) {
                  onDragFrameRef.current?.(frame.next, frame.containerPx);
                }
              });
            }
          } else {
            pendingFrameRef.current = null;
            onDragFrameRef.current(nextVal, denom);
          }
        } else {
          onChange(nextVal);
        }
        return;
      }
      const nextRounded = clampRounded(active.startValue + signedDeltaPx, min, max);
      active.latestValue = nextRounded;
      onChange(nextRounded);
    },
    [invertDelta, max, measureContainerPx, min, onChange, orientation, unitMode],
  );

  const onPointerUp = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      const active = dragRef.current;
      if (!active || active.pointerId !== ev.pointerId) return;
      ev.stopPropagation();
      endDrag(false);
    },
    [endDrag],
  );

  const onPointerCancel = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      const active = dragRef.current;
      if (!active || active.pointerId !== ev.pointerId) return;
      ev.stopPropagation();
      endDrag(true);
    },
    [endDrag],
  );

  const onKeyDown = useCallback(
    (ev: ReactKeyboardEvent<HTMLDivElement>) => {
      const incKey = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
      const decKey = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
      const signedStep = invertDelta ? -step : step;

      if (ev.key === incKey) {
        ev.preventDefault();
        onChange(clampRounded(clampedValue + signedStep, min, max));
        return;
      }
      if (ev.key === decKey) {
        ev.preventDefault();
        onChange(clampRounded(clampedValue - signedStep, min, max));
        return;
      }
      if (ev.key === 'Home') {
        ev.preventDefault();
        onChange(clampRounded(min, min, max));
        return;
      }
      if (ev.key === 'End') {
        ev.preventDefault();
        onChange(clampRounded(max, min, max));
        return;
      }
      if (ev.key === 'Enter' && onToggleFoldOrReset) {
        ev.preventDefault();
        onToggleFoldOrReset();
      }
    },
    [clampedValue, invertDelta, max, min, onChange, onToggleFoldOrReset, orientation, step],
  );

  const onDoubleClick = useCallback(() => {
    onToggleFoldOrReset?.();
  }, [onToggleFoldOrReset]);

  return {
    isDragging,
    separatorProps: {
      role: 'separator' as const,
      tabIndex: 0,
      'aria-orientation': orientation,
      'aria-label': label,
      'aria-valuemin': Math.min(min, max),
      'aria-valuemax': Math.max(min, max),
      'aria-valuenow': clampedValue,
      'data-dragging': isDragging ? 'true' : 'false',
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onKeyDown,
      onDoubleClick,
    },
  };
}
