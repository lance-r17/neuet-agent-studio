import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

export type ViewportMode = 'desktop' | 'mobile';
export type ViewportOrientation = 'portrait' | 'landscape';

export interface VisibleAppInnerInput {
  width: number;
  height: number;
  clientWidth?: number;
  probeHeight?: number;
}

export interface VisualViewportLike {
  width?: number;
  height?: number;
  offsetLeft?: number;
  offsetTop?: number;
  scale?: number;
}

export interface VisibleAppBox {
  widthPx: number;
  heightPx: number;
  offsetLeftPx: number;
  offsetTopPx: number;
}

const DESKTOP_MIN_WIDTH_PX = 1024;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function minPositive(values: ReadonlyArray<number | undefined>): number {
  let best = 0;
  for (const val of values) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      best = best > 0 ? Math.min(best, val) : val;
    }
  }
  return best;
}

function isUnscaledVisualViewport(scale: number | undefined): boolean {
  return scale === undefined || !Number.isFinite(scale) || Math.abs(scale - 1) <= 0.02;
}

/**
 * Resolves the live 2D visible browser viewport box (`widthPx`, `heightPx`, `offsetLeftPx`,
 * `offsetTopPx`) so iOS Chrome (`WKWebView`) dual-monitor layout-vs-visual viewport divergence
 * and iOS Safari dynamic toolbars (`100dvh` probe) stay strictly contained inside the visible pane,
 * while preserving layout dimensions during accessibility pinch-zoom (`|scale - 1| > 0.02`).
 */
export function resolveVisibleAppBox(
  inner: VisibleAppInnerInput,
  vv?: VisualViewportLike | null,
): VisibleAppBox | null {
  const unscaled = isUnscaledVisualViewport(vv?.scale);

  if (unscaled) {
    const rawW = minPositive([inner.width, inner.clientWidth, vv?.width]);
    const rawH = minPositive([inner.height, inner.probeHeight, vv?.height]);
    if (rawW <= 0 || rawH <= 0) {
      return null;
    }
    const rawOffsetLeft = vv?.offsetLeft ?? 0;
    const rawOffsetTop = vv?.offsetTop ?? 0;
    const offsetLeftPx =
      Number.isFinite(rawOffsetLeft) && rawOffsetLeft > 0 ? Math.floor(rawOffsetLeft) : 0;
    const offsetTopPx =
      Number.isFinite(rawOffsetTop) && rawOffsetTop > 0 ? Math.floor(rawOffsetTop) : 0;
    return {
      widthPx: Math.max(1, Math.floor(rawW)),
      heightPx: Math.max(1, Math.floor(rawH)),
      offsetLeftPx,
      offsetTopPx,
    };
  }

  const pinchedW = minPositive([inner.width, inner.clientWidth]) || minPositive([vv?.width]);
  const pinchedH = minPositive([inner.height, inner.probeHeight]) || minPositive([vv?.height]);
  if (pinchedW <= 0 || pinchedH <= 0) {
    return null;
  }

  return {
    widthPx: Math.max(1, Math.floor(pinchedW)),
    heightPx: Math.max(1, Math.floor(pinchedH)),
    offsetLeftPx: 0,
    offsetTopPx: 0,
  };
}

function readLiveVisibleAppBox(probeHeight?: number): VisibleAppBox | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const clientWidth =
    typeof document !== 'undefined' && document.documentElement
      ? document.documentElement.clientWidth
      : undefined;
  return resolveVisibleAppBox(
    {
      width: window.innerWidth,
      height: window.innerHeight,
      clientWidth,
      probeHeight,
    },
    window.visualViewport,
  );
}

function subscribeViewportEvents(onChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const vv = window.visualViewport;
  window.addEventListener?.('resize', onChange);
  window.addEventListener?.('orientationchange', onChange);
  vv?.addEventListener?.('resize', onChange);
  vv?.addEventListener?.('scroll', onChange);
  return () => {
    window.removeEventListener?.('resize', onChange);
    window.removeEventListener?.('orientationchange', onChange);
    vv?.removeEventListener?.('resize', onChange);
    vv?.removeEventListener?.('scroll', onChange);
  };
}

function getViewportModeSnapshot(): ViewportMode {
  const box = readLiveVisibleAppBox();
  if (!box) {
    return 'desktop';
  }
  return box.widthPx >= DESKTOP_MIN_WIDTH_PX ? 'desktop' : 'mobile';
}

function getServerViewportModeSnapshot(): ViewportMode {
  return 'desktop';
}

export function useViewportMode(): ViewportMode {
  return useSyncExternalStore(
    subscribeViewportEvents,
    getViewportModeSnapshot,
    getServerViewportModeSnapshot,
  );
}

function getViewportOrientationSnapshot(): ViewportOrientation {
  const box = readLiveVisibleAppBox();
  if (!box) {
    return 'landscape';
  }
  return box.widthPx < box.heightPx ? 'portrait' : 'landscape';
}

function getServerViewportOrientationSnapshot(): ViewportOrientation {
  return 'landscape';
}

export function useViewportOrientation(): ViewportOrientation {
  return useSyncExternalStore(
    subscribeViewportEvents,
    getViewportOrientationSnapshot,
    getServerViewportOrientationSnapshot,
  );
}

export function useVisualViewportCssVars(): void {
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    let dvhProbe: HTMLDivElement | null = null;
    let probeObserver: ResizeObserver | null = null;
    let resettingScroll = false;

    const resetScrollIfUnpinched = () => {
      if (resettingScroll) return;
      if (!isUnscaledVisualViewport(window.visualViewport?.scale)) return;
      const scrollingEl = document.scrollingElement;
      const hasWinScroll = (window.scrollX || 0) !== 0 || (window.scrollY || 0) !== 0;
      const hasDocScroll =
        Boolean(scrollingEl) && (scrollingEl!.scrollLeft !== 0 || scrollingEl!.scrollTop !== 0);
      if (!hasWinScroll && !hasDocScroll) return;
      resettingScroll = true;
      try {
        if (typeof window.scrollTo === 'function') {
          window.scrollTo(0, 0);
        }
        if (scrollingEl) {
          scrollingEl.scrollLeft = 0;
          scrollingEl.scrollTop = 0;
        }
      } finally {
        resettingScroll = false;
      }
    };

    const syncVars = () => {
      const probeHeight = dvhProbe?.clientHeight ?? 0;
      const box = readLiveVisibleAppBox(probeHeight);
      if (!box) return;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--app-width', `${box.widthPx}px`);
      rootStyle.setProperty('--app-height', `${box.heightPx}px`);
      rootStyle.setProperty('--app-offset-left', `${box.offsetLeftPx}px`);
      rootStyle.setProperty('--app-offset-top', `${box.offsetTopPx}px`);
      resetScrollIfUnpinched();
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
    window.addEventListener?.('resize', syncVars);
    window.addEventListener?.('orientationchange', syncVars);
    window.addEventListener?.('scroll', resetScrollIfUnpinched, { passive: true });
    vv?.addEventListener?.('resize', syncVars);
    vv?.addEventListener?.('scroll', syncVars);

    return () => {
      window.removeEventListener?.('resize', syncVars);
      window.removeEventListener?.('orientationchange', syncVars);
      window.removeEventListener?.('scroll', resetScrollIfUnpinched);
      vv?.removeEventListener?.('resize', syncVars);
      vv?.removeEventListener?.('scroll', syncVars);
      probeObserver?.disconnect();
      dvhProbe?.remove();
    };
  }, []);
}
