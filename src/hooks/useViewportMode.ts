import { useSyncExternalStore } from 'react';

export type ViewportMode = 'desktop' | 'mobile';

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function getViewportSnapshot(): ViewportMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'desktop';
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches ? 'desktop' : 'mobile';
}

function subscribeViewportMode(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }
  if (typeof mql.addListener === 'function') {
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }
  return () => {};
}

export function useViewportMode(): ViewportMode {
  return useSyncExternalStore(
    subscribeViewportMode,
    getViewportSnapshot,
    getViewportSnapshot,
  );
}
