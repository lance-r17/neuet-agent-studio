import { PORTRAIT_MAX_ZOOM, PORTRAIT_MIN_ZOOM } from '../../engine/portraitFraming';

export const TAP_MAX_TRAVEL_PX = 6;

function clampStageZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return 1;
  }
  return Math.max(PORTRAIT_MIN_ZOOM, Math.min(PORTRAIT_MAX_ZOOM, +zoom.toFixed(2)));
}

export function nextPinchZoom(prevZoom: number, startDist: number, curDist: number): number {
  const safePrev = clampStageZoom(prevZoom);
  if (!Number.isFinite(startDist) || startDist <= 0 || !Number.isFinite(curDist) || curDist <= 0) {
    return safePrev;
  }
  return clampStageZoom(safePrev * (curDist / startDist));
}

export function computeMidpointPinchCamera(params: {
  startCamX: number;
  startCamY: number;
  startZoom: number;
  startDist: number;
  curDist: number;
  startMidSvgX: number;
  startMidSvgY: number;
  curMidSvgX: number;
  curMidSvgY: number;
}): { camX: number; camY: number; zoom: number } {
  const safeStartZoom = clampStageZoom(params.startZoom);
  const zoom = nextPinchZoom(safeStartZoom, params.startDist, params.curDist);
  const anchorWorldX = (params.startMidSvgX - params.startCamX) / safeStartZoom;
  const anchorWorldY = (params.startMidSvgY - params.startCamY) / safeStartZoom;
  const camX = +(params.curMidSvgX - anchorWorldX * zoom).toFixed(2);
  const camY = +(params.curMidSvgY - anchorWorldY * zoom).toFixed(2);
  return { camX, camY, zoom };
}
