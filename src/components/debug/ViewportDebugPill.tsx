import React, { useEffect, useLayoutEffect, useReducer } from 'react';
import { resolveVisibleAppBox, type ViewportMode } from '../../hooks/useViewportMode';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const DESKTOP_PILL_RESERVE = '108px';

function formatOffsetPair(offX: number, offY: number): string {
  const sx = offX >= 0 ? `+${offX}` : String(offX);
  return `(${sx},${offY})`;
}

function readViewportDebugLines(mode: ViewportMode): string {
  if (typeof window === 'undefined') {
    const fallbackW = mode === 'mobile' ? 390 : 1440;
    const fallbackH = mode === 'mobile' ? 844 : 900;
    return [
      `mode: ${mode}`,
      `inner: ${fallbackW}x${fallbackH}`,
      `client: ${fallbackW}x${fallbackH}`,
      `dvh: ${fallbackH}`,
      `vv: ${fallbackW}x${fallbackH}@1.00 (+0,0)`,
      `app: ${fallbackW}x${fallbackH} (+0,0)`,
      `outer: ${fallbackW}x${fallbackH}`,
    ].join('\n');
  }

  const innerW = Math.round(window.innerWidth || 0);
  const innerH = Math.round(window.innerHeight || 0);
  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  const rawClientW = docEl?.clientWidth ?? 0;
  const rawClientH = docEl?.clientHeight ?? 0;
  const clientW = Math.round(rawClientW > 0 ? rawClientW : innerW);
  const clientH = Math.round(rawClientH > 0 ? rawClientH : innerH);

  const rawCssDvh = docEl?.style?.getPropertyValue?.('--app-dvh') ?? '';
  const parsedCssDvh = rawCssDvh ? parseInt(rawCssDvh, 10) : NaN;
  const dvhPx = Number.isFinite(parsedCssDvh) && parsedCssDvh > 0 ? parsedCssDvh : innerH;

  const rawOuterW = window.outerWidth || 0;
  const rawOuterH = window.outerHeight || 0;
  const outerW = Math.round(rawOuterW > 0 ? rawOuterW : innerW);
  const outerH = Math.round(rawOuterH > 0 ? rawOuterH : innerH);

  const vv = window.visualViewport;
  const box = resolveVisibleAppBox(
    {
      width: window.innerWidth,
      height: window.innerHeight,
      clientWidth: rawClientW > 0 ? rawClientW : undefined,
      probeHeight: dvhPx > 0 ? dvhPx : undefined,
      outerWidth: rawOuterW > 0 ? rawOuterW : undefined,
      outerHeight: rawOuterH > 0 ? rawOuterH : undefined,
    },
    vv,
  );

  const vvW = Math.round(vv?.width ?? innerW);
  const vvH = Math.round(vv?.height ?? innerH);
  const rawScale = vv?.scale;
  const scaleStr = (
    typeof rawScale === 'number' && Number.isFinite(rawScale) ? rawScale : 1
  ).toFixed(2);
  const vvOffX = Math.round(vv?.offsetLeft ?? 0);
  const vvOffY = Math.round(vv?.offsetTop ?? 0);

  const appW = box?.widthPx ?? innerW;
  const appH = box?.heightPx ?? innerH;
  const appOffX = box?.offsetLeftPx ?? 0;
  const appOffY = box?.offsetTopPx ?? 0;

  return [
    `mode: ${mode}`,
    `inner: ${innerW}x${innerH}`,
    `client: ${clientW}x${clientH}`,
    `dvh: ${dvhPx}`,
    `vv: ${vvW}x${vvH}@${scaleStr} ${formatOffsetPair(vvOffX, vvOffY)}`,
    `app: ${appW}x${appH} ${formatOffsetPair(appOffX, appOffY)}`,
    `outer: ${outerW}x${outerH}`,
  ].join('\n');
}

export const ViewportDebugPill: React.FC<{
  viewportMode: ViewportMode;
}> = ({ viewportMode }) => {
  const [, forceUpdate] = useReducer((n: number) => n + 1, 0);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const docStyle = document.documentElement.style;
    const rootEl = document.getElementById('root');
    if (viewportMode === 'desktop') {
      docStyle.setProperty('--debug-pill-reserve', DESKTOP_PILL_RESERVE);
      rootEl?.style.setProperty('--debug-pill-reserve', DESKTOP_PILL_RESERVE);
    } else {
      docStyle.removeProperty('--debug-pill-reserve');
      rootEl?.style.removeProperty('--debug-pill-reserve');
    }

    let rafId: number | null = null;
    let settleTimers: Array<ReturnType<typeof setTimeout>> = [];

    const clearSettleTimers = () => {
      for (const timer of settleTimers) {
        clearTimeout(timer);
      }
      settleTimers = [];
    };

    const scheduleRefresh = () => {
      if (rafId !== null) return;
      if (typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          forceUpdate();
        });
      } else {
        forceUpdate();
      }
    };

    const onOrientationChange = () => {
      clearSettleTimers();
      scheduleRefresh();
      settleTimers.push(
        setTimeout(scheduleRefresh, 120),
        setTimeout(scheduleRefresh, 300),
      );
    };

    // Refresh once after ViewportCssVarsSync writes initial --app-dvh on mount
    forceUpdate();

    const vv = window.visualViewport;
    window.addEventListener?.('resize', scheduleRefresh);
    window.addEventListener?.('orientationchange', onOrientationChange);
    vv?.addEventListener?.('resize', scheduleRefresh);
    vv?.addEventListener?.('scroll', scheduleRefresh);

    return () => {
      window.removeEventListener?.('resize', scheduleRefresh);
      window.removeEventListener?.('orientationchange', onOrientationChange);
      vv?.removeEventListener?.('resize', scheduleRefresh);
      vv?.removeEventListener?.('scroll', scheduleRefresh);
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      clearSettleTimers();
      docStyle.removeProperty('--debug-pill-reserve');
      rootEl?.style.removeProperty('--debug-pill-reserve');
    };
  }, [viewportMode]);

  return (
    <div
      data-testid="viewport-debug-pill"
      data-mode={viewportMode}
      aria-hidden="true"
      className="viewport-debug-pill"
    >
      {readViewportDebugLines(viewportMode)}
    </div>
  );
};
