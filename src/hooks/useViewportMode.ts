import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

export type ViewportMode = 'desktop' | 'mobile';
export type ViewportOrientation = 'portrait' | 'landscape';

export interface VisibleAppInnerInput {
  width: number;
  height: number;
  clientWidth?: number;
  probeHeight?: number;
  outerWidth?: number;
  outerHeight?: number;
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
const ORIENTATION_SETTLE_EARLY_MS = 120;
const ORIENTATION_SETTLE_FINAL_MS = 300;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function positiveFinite(val: number | undefined): number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
}

function minPositive(values: ReadonlyArray<number | undefined>): number {
  let best = 0;
  for (const val of values) {
    const pos = positiveFinite(val);
    if (pos > 0) {
      best = best > 0 ? Math.min(best, pos) : pos;
    }
  }
  return best;
}

function isUnscaledVisualViewport(scale: number | undefined): boolean {
  return scale === undefined || !Number.isFinite(scale) || Math.abs(scale - 1) <= 0.02;
}

/**
 * Resolves the live 2D visible browser viewport box (`widthPx`, `heightPx`, `offsetLeftPx`,
 * `offsetTopPx`) so:
 * 1. iOS Chrome (`WKWebView`) dual-monitor portrait & post-rotation states expand to the full
 *    unpinched `visualViewport.height` even when `window.innerHeight` / `100dvh` probe stay stuck
 *    at a shorter landscape/layout height (e.g. `664px` vs `844px`),
 * 2. iOS Safari single-monitor floating address-bar protection (`probeHeight < innerHeight` while
 *    `vv.height` stays stuck at `100lvh`) remains 100% intact, and
 * 3. Accessibility pinch-zoom (`|scale - 1| > 0.02`) preserves layout dimensions and zeroes offsets.
 */
export function resolveVisibleAppBox(
  inner: VisibleAppInnerInput,
  vv?: VisualViewportLike | null,
): VisibleAppBox | null {
  const unscaled = isUnscaledVisualViewport(vv?.scale);

  if (unscaled) {
    const rawW = minPositive([inner.width, vv?.width]) || positiveFinite(inner.clientWidth);
    const validInnerH = positiveFinite(inner.height);
    const validProbeH = positiveFinite(inner.probeHeight);
    const vvH = positiveFinite(vv?.height);

    let rawH = 0;
    if (vvH > 0) {
      const isSafariToolbarShrink =
        validProbeH > 0 &&
        validInnerH > 0 &&
        validProbeH < validInnerH &&
        vvH <= validInnerH + 1;
      rawH = isSafariToolbarShrink ? Math.min(validProbeH, vvH) : vvH;
    } else {
      rawH = minPositive([validInnerH, validProbeH]);
    }

    const validClientW = positiveFinite(inner.clientWidth);
    const validOuterW = positiveFinite(inner.outerWidth);
    const validOuterH = positiveFinite(inner.outerHeight);
    if (
      validOuterW > 0 &&
      validOuterH > validOuterW + 40 &&
      rawW <= validOuterW + 4 &&
      validClientW > rawW + 40 &&
      rawH > 0 &&
      rawH < rawW
    ) {
      const chromeInset = validOuterW - rawH;
      if (chromeInset >= 0 && chromeInset <= 260) {
        rawH = Math.max(rawH, Math.floor(validOuterH - chromeInset));
      }
    }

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

  const pinchedW = minPositive([inner.width, inner.clientWidth]) || positiveFinite(vv?.width);
  const pinchedH = minPositive([inner.height, inner.probeHeight]) || positiveFinite(vv?.height);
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

function readCssDvhProbeFallback(): number | undefined {
  if (typeof document === 'undefined' || !document.documentElement) {
    return undefined;
  }
  const raw = document.documentElement.style?.getPropertyValue?.('--app-dvh') ?? '';
  if (!raw) return undefined;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function readLiveVisibleAppBox(probeHeight?: number): VisibleAppBox | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const clientWidth =
    typeof document !== 'undefined' && document.documentElement
      ? document.documentElement.clientWidth
      : undefined;
  const resolvedProbeH =
    probeHeight !== undefined && probeHeight > 0 ? probeHeight : readCssDvhProbeFallback();
  return resolveVisibleAppBox(
    {
      width: window.innerWidth,
      height: window.innerHeight,
      clientWidth,
      probeHeight: resolvedProbeH,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
    },
    window.visualViewport,
  );
}

function subscribeViewportEvents(onChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let rafId: number | null = null;
  let settleTimers: Array<ReturnType<typeof setTimeout>> = [];

  const clearSettleTimers = () => {
    for (const timer of settleTimers) {
      clearTimeout(timer);
    }
    settleTimers = [];
  };

  const scheduleNotify = () => {
    if (rafId !== null) return;
    if (typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        onChange();
      });
    } else {
      onChange();
    }
  };

  const onOrientationChange = () => {
    clearSettleTimers();
    scheduleNotify();
    settleTimers.push(
      setTimeout(scheduleNotify, ORIENTATION_SETTLE_EARLY_MS),
      setTimeout(scheduleNotify, ORIENTATION_SETTLE_FINAL_MS),
    );
  };

  const vv = window.visualViewport;
  window.addEventListener?.('resize', scheduleNotify);
  window.addEventListener?.('orientationchange', onOrientationChange);
  vv?.addEventListener?.('resize', scheduleNotify);
  vv?.addEventListener?.('scroll', scheduleNotify);

  return () => {
    window.removeEventListener?.('resize', scheduleNotify);
    window.removeEventListener?.('orientationchange', onOrientationChange);
    vv?.removeEventListener?.('resize', scheduleNotify);
    vv?.removeEventListener?.('scroll', scheduleNotify);
    if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    clearSettleTimers();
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

export function attachVisualViewportCssVarsSync(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let dvhProbe: HTMLDivElement | null = null;
  let probeObserver: ResizeObserver | null = null;
  let rafId: number | null = null;
  let settleTimers: Array<ReturnType<typeof setTimeout>> = [];
  let rotationActive = false;
  let resettingScroll = false;
  let lastBox: VisibleAppBox | null = null;
  let lastDvhPx = -1;

  const clearSettleTimers = () => {
    for (const timer of settleTimers) {
      clearTimeout(timer);
    }
    settleTimers = [];
  };

  const setRotatingAttr = (rotating: boolean) => {
    if (!document.body) return;
    if (rotating) {
      document.body.setAttribute?.('data-rotating', 'true');
    } else {
      document.body.removeAttribute?.('data-rotating');
    }
  };

  const resetScrollIfUnpinched = () => {
    if (resettingScroll || rotationActive) return;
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

  const applySync = (allowScrollReset: boolean) => {
    const probeHeight = dvhProbe?.clientHeight ?? 0;
    const box = readLiveVisibleAppBox(probeHeight);
    if (!box) return;

    const resolvedDvhPx =
      probeHeight > 0
        ? Math.round(probeHeight)
        : Math.max(1, Math.round(window.innerHeight || box.heightPx));

    const boxChanged =
      !lastBox ||
      lastBox.widthPx !== box.widthPx ||
      lastBox.heightPx !== box.heightPx ||
      lastBox.offsetLeftPx !== box.offsetLeftPx ||
      lastBox.offsetTopPx !== box.offsetTopPx;
    const dvhChanged = lastDvhPx !== resolvedDvhPx;

    const rootStyle = document.documentElement.style;
    if (dvhChanged) {
      lastDvhPx = resolvedDvhPx;
      rootStyle.setProperty('--app-dvh', `${resolvedDvhPx}px`);
    }
    if (boxChanged) {
      lastBox = box;
      rootStyle.setProperty('--app-width', `${box.widthPx}px`);
      rootStyle.setProperty('--app-height', `${box.heightPx}px`);
      rootStyle.setProperty('--app-offset-left', `${box.offsetLeftPx}px`);
      rootStyle.setProperty('--app-offset-top', `${box.offsetTopPx}px`);
    }

    if (allowScrollReset && !rotationActive) {
      resetScrollIfUnpinched();
    }
  };

  const scheduleSync = () => {
    if (rafId !== null) return;
    if (typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applySync(!rotationActive);
      });
    } else {
      applySync(!rotationActive);
    }
  };

  const onOrientationChange = () => {
    rotationActive = true;
    setRotatingAttr(true);
    clearSettleTimers();
    scheduleSync();

    const tEarly = setTimeout(() => {
      scheduleSync();
    }, ORIENTATION_SETTLE_EARLY_MS);
    const tFinal = setTimeout(() => {
      rotationActive = false;
      setRotatingAttr(false);
      applySync(true);
    }, ORIENTATION_SETTLE_FINAL_MS);
    settleTimers.push(tEarly, tFinal);
  };

  const onWindowScroll = () => {
    if (!rotationActive) {
      resetScrollIfUnpinched();
    }
  };

  if (typeof ResizeObserver === 'function' && document.body) {
    dvhProbe = document.createElement('div');
    dvhProbe.setAttribute('aria-hidden', 'true');
    dvhProbe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:100vh;height:100dvh;pointer-events:none;visibility:hidden;z-index:-1;';
    document.body.appendChild(dvhProbe);
    probeObserver = new ResizeObserver(scheduleSync);
    probeObserver.observe(dvhProbe);
  }

  // Immediate synchronous pre-paint sync on initial mount so first frame never uses stale height
  applySync(true);

  const vv = window.visualViewport;
  window.addEventListener?.('resize', scheduleSync);
  window.addEventListener?.('orientationchange', onOrientationChange);
  window.addEventListener?.('scroll', onWindowScroll, { passive: true });
  vv?.addEventListener?.('resize', scheduleSync);
  vv?.addEventListener?.('scroll', scheduleSync);

  return () => {
    window.removeEventListener?.('resize', scheduleSync);
    window.removeEventListener?.('orientationchange', onOrientationChange);
    window.removeEventListener?.('scroll', onWindowScroll);
    vv?.removeEventListener?.('resize', scheduleSync);
    vv?.removeEventListener?.('scroll', scheduleSync);
    if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    clearSettleTimers();
    setRotatingAttr(false);
    probeObserver?.disconnect();
    dvhProbe?.remove();
  };
}

export function useVisualViewportCssVars(): void {
  useIsomorphicLayoutEffect(() => attachVisualViewportCssVarsSync(), []);
}
