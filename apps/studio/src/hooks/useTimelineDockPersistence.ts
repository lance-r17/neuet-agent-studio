import { useCallback, useEffect, useState } from 'react';
import type { TimelineDockSide } from '../engine/types';
import { parseHarnessParams } from '../engine/urlHarness';

export const TIMELINE_DOCK_STORAGE_KEY = 'nas.ui.timelineDockSide';

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

export function resolveInitialDockOverrideFromSearch(
  search: string,
): TimelineDockSide | undefined {
  return parseHarnessParams(search).dock;
}

export function readPersistedTimelineDockSide(
  storage?: StorageReader | null,
): TimelineDockSide | null {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target || typeof target.getItem !== 'function') {
      return null;
    }
    const raw = target.getItem(TIMELINE_DOCK_STORAGE_KEY);
    if (raw === 'bottom' || raw === 'right') {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function writePersistedTimelineDockSide(
  side: TimelineDockSide,
  hasUrlDockOverride: boolean,
  storage?: StorageWriter | null,
): boolean {
  if (hasUrlDockOverride) {
    return false;
  }
  if (side !== 'bottom' && side !== 'right') {
    return false;
  }
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target || typeof target.setItem !== 'function') {
      return false;
    }
    target.setItem(TIMELINE_DOCK_STORAGE_KEY, side);
    return true;
  } catch {
    return false;
  }
}

export function useTimelineDockPersistence(
  onHydrateDockSide: (side: TimelineDockSide) => void,
): {
  hasUrlDockOverride: boolean;
  persistDockSide: (side: TimelineDockSide) => boolean;
} {
  const [hasUrlDockOverride] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.location) {
      return false;
    }
    return resolveInitialDockOverrideFromSearch(window.location.search) !== undefined;
  });

  useEffect(() => {
    if (hasUrlDockOverride) {
      return;
    }
    const stored = readPersistedTimelineDockSide();
    if (stored) {
      onHydrateDockSide(stored);
    }
  }, [hasUrlDockOverride, onHydrateDockSide]);

  const persistDockSide = useCallback(
    (side: TimelineDockSide) => writePersistedTimelineDockSide(side, hasUrlDockOverride),
    [hasUrlDockOverride],
  );

  return { hasUrlDockOverride, persistDockSide };
}
