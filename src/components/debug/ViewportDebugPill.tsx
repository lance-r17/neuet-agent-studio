import React, { useEffect, useLayoutEffect, useReducer } from 'react';
import { resolveVisibleAppBox, type ViewportMode } from '../../hooks/useViewportMode';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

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
      `inner: ${fallbackW}x${fallbackH} \u00b7 client: ${fallbackW}x${fallbackH}`,
      `vv: ${fallbackW}x${fallbackH}@1.00 (+0,0)`,
      `app: ${fallbackW}x${fallbackH} (+0,0)`,
    ].join('\n');
  }

  const innerW = Math.round(window.innerWidth || 0);
  const innerH = Math.round(window.innerHeight || 0);
  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  const rawClientW = docEl?.clientWidth ?? 0;
  const rawClientH = docEl?.clientHeight ?? 0;
  const clientW = Math.round(rawClientW > 0 ? rawClientW : innerW);
  const clientH = Math.round(rawClientH > 0 ? rawClientH : innerH);

  const vv = window.visualViewport;
  const box = resolveVisibleAppBox(
    {
      width: window.innerWidth,
      height: window.innerHeight,
      clientWidth: rawClientW > 0 ? rawClientW : undefined,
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
    `inner: ${innerW}x${innerH} \u00b7 client: ${clientW}x${clientH}`,
    `vv: ${vvW}x${vvH}@${scaleStr} ${formatOffsetPair(vvOffX, vvOffY)}`,
    `app: ${appW}x${appH} ${formatOffsetPair(appOffX, appOffY)}`,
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
      docStyle.setProperty('--debug-pill-reserve', '88px');
      rootEl?.style.setProperty('--debug-pill-reserve', '88px');
    } else {
      docStyle.removeProperty('--debug-pill-reserve');
      rootEl?.style.removeProperty('--debug-pill-reserve');
    }

    const onViewportChange = () => {
      forceUpdate();
    };

    const vv = window.visualViewport;
    window.addEventListener?.('resize', onViewportChange);
    window.addEventListener?.('orientationchange', onViewportChange);
    vv?.addEventListener?.('resize', onViewportChange);
    vv?.addEventListener?.('scroll', onViewportChange);

    return () => {
      window.removeEventListener?.('resize', onViewportChange);
      window.removeEventListener?.('orientationchange', onViewportChange);
      vv?.removeEventListener?.('resize', onViewportChange);
      vv?.removeEventListener?.('scroll', onViewportChange);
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
