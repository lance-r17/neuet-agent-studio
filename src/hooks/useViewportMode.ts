import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

export type ViewportMode = 'desktop' | 'mobile';

interface VisualViewportLike {
  height: number;
  offsetTop?: number;
  scale?: number;
}

interface VisibleAppBox {
  heightPx: number;
  offsetTopPx: number;
}

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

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

/**
 * Resolves the live visible browser viewport height so iOS Safari / dual-screen
 * chrome (`100vh` == `100lvh` traps, floating address/tab bars, or split-screen bars)
 * never clip bottom docks or HUD controls.
 */
export function resolveVisibleAppHeight(
  innerHeight: number,
  visualViewport?: VisualViewportLike | null,
): VisibleAppBox | null {
  const validInner = Number.isFinite(innerHeight) && innerHeight > 0 ? innerHeight : 0;
  const vvHeight =
    visualViewport && Number.isFinite(visualViewport.height) && visualViewport.height > 0
      ? visualViewport.height
      : 0;

  if (validInner <= 0 && vvHeight <= 0) {
    return null;
  }

  const scale = visualViewport?.scale ?? 1;
  const isUnscaledLayout = !Number.isFinite(scale) || Math.abs(scale - 1) <= 0.02;

  if (vvHeight > 0 && isUnscaledLayout) {
    const clampedHeight = validInner > 0 ? Math.min(validInner, vvHeight) : vvHeight;
    const rawOffsetTop = visualViewport?.offsetTop ?? 0;
    const offsetTopPx =
      Number.isFinite(rawOffsetTop) && rawOffsetTop > 0 ? Math.floor(rawOffsetTop) : 0;
    return {
      heightPx: Math.max(1, Math.floor(clampedHeight)),
      offsetTopPx,
    };
  }

  return {
    heightPx: Math.max(1, Math.floor(validInner || vvHeight)),
    offsetTopPx: 0,
  };
}

export function useVisualViewportCssVars(): void {
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    let dvhProbe: HTMLDivElement | null = null;
    let probeObserver: ResizeObserver | null = null;

    const syncVars = () => {
      const probeHeight = dvhProbe?.clientHeight ?? 0;
      const effectiveInnerH =
        probeHeight > 0 && window.innerHeight > 0
          ? Math.min(window.innerHeight, probeHeight)
          : window.innerHeight || probeHeight;
      const box = resolveVisibleAppHeight(effectiveInnerH, window.visualViewport);
      if (!box) return;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--app-height', `${box.heightPx}px`);
      rootStyle.setProperty('--app-offset-top', `${box.offsetTopPx}px`);
    };

    if (typeof ResizeObserver === 'function' && document.body) {
      dvhProbe = document.createElement('div');
      dvhProbe.setAttribute('aria-hidden', 'true');
      dvhProbe.style.cssText =
        'position:fixed;top:0;left:0;width:0;height:100vh;height:100dvh;pointer-events:none;visibility:hidden;z-index:-1;';
      document.body.appendChild(dvhProbe);
      probeObserver = new ResizeObserver(syncVars);
      probeObserver.observe(dvhProbe);
    }

    syncVars();

    const vv = window.visualViewport;
    window.addEventListener('resize', syncVars);
    window.addEventListener('orientationchange', syncVars);
    vv?.addEventListener('resize', syncVars);
    vv?.addEventListener('scroll', syncVars);

    return () => {
      window.removeEventListener('resize', syncVars);
      window.removeEventListener('orientationchange', syncVars);
      vv?.removeEventListener('resize', syncVars);
      vv?.removeEventListener('scroll', syncVars);
      probeObserver?.disconnect();
      dvhProbe?.remove();
    };
  }, []);
}
