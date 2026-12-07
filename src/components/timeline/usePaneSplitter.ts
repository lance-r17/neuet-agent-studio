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
  label: string;
  onChange: (next: number) => void;
  onToggleFoldOrReset?: () => void;
}

function clampFinite(value: number, min: number, max: number): number {
  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  if (!Number.isFinite(value)) return safeMin;
  return Math.round(Math.min(safeMax, Math.max(safeMin, value)));
}

export function usePaneSplitter({
  orientation,
  value,
  min,
  max,
  step = 16,
  invertDelta = false,
  label,
  onChange,
  onToggleFoldOrReset,
}: PaneSplitterOptions) {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startCoord: number;
    startValue: number;
    target: HTMLElement | null;
  } | null>(null);

  const clampedValue = clampFinite(value, min, max);

  const endDrag = useCallback((restoreInitial: boolean) => {
    const active = dragRef.current;
    if (!active) return;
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
    if (restoreInitial) {
      onChange(clampFinite(active.startValue, min, max));
    }
  }, [max, min, onChange]);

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
      if (dragRef.current && typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.splitterDragging;
      }
    };
  }, []);

  const onPointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.stopPropagation();
      const coord = orientation === 'vertical' ? ev.clientX : ev.clientY;
      dragRef.current = {
        pointerId: ev.pointerId,
        startCoord: coord,
        startValue: clampedValue,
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
    [clampedValue, orientation],
  );

  const onPointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      const active = dragRef.current;
      if (!active || active.pointerId !== ev.pointerId) return;
      ev.preventDefault();
      ev.stopPropagation();
      const coord = orientation === 'vertical' ? ev.clientX : ev.clientY;
      const rawDelta = coord - active.startCoord;
      const signedDelta = invertDelta ? -rawDelta : rawDelta;
      onChange(clampFinite(active.startValue + signedDelta, min, max));
    },
    [invertDelta, max, min, onChange, orientation],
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
        onChange(clampFinite(clampedValue + signedStep, min, max));
        return;
      }
      if (ev.key === decKey) {
        ev.preventDefault();
        onChange(clampFinite(clampedValue - signedStep, min, max));
        return;
      }
      if (ev.key === 'Home') {
        ev.preventDefault();
        onChange(clampFinite(min, min, max));
        return;
      }
      if (ev.key === 'End') {
        ev.preventDefault();
        onChange(clampFinite(max, min, max));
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
