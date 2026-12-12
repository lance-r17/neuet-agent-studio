import {
  getRoomsCenterUV,
  ROOM_S,
  SLAB_H,
  WALL_H,
  WALL_T,
  wPt,
} from './isometric';
import type { Point2D, RoomModuleInstance } from './types';

export const PORTRAIT_MIN_ZOOM = 0.58;
export const PORTRAIT_AUTO_FIT_MAX_ZOOM = 2.4;
export const PORTRAIT_MAX_ZOOM = 4.0;
export const PORTRAIT_TOP_BAR_HEIGHT = 44;
export const PORTRAIT_DOCK_HEIGHT = 64;
export const PORTRAIT_PEEK_SHEET_HEIGHT = 110;
export const PORTRAIT_BREAKPOINT_PX = 768;

const ISO_VIEWBOX_WIDTH = 1520;
const ISO_VIEWBOX_HEIGHT = 760;
const ISO_VIEWBOX_CENTER_X = 0;
const ISO_VIEWBOX_CENTER_Y = 80;

export interface IsoStageBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PortraitFramingOptions {
  topInsetPx?: number;
  bottomInsetPx?: number;
  leftInsetPx?: number;
  rightInsetPx?: number;
  sheetHeightPx?: number;
  horizontalPaddingPx?: number;
  verticalPaddingPx?: number;
  minZoom?: number;
  maxZoom?: number;
}

export interface UsableStageRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  horizontalDeltaPx: number;
  verticalDeltaPx: number;
}

export interface PortraitCameraFrame {
  zoom: number;
  panX: number;
  panY: number;
}

function clampZoom(value: number, minZoom: number, maxZoom: number): number {
  return Math.max(minZoom, Math.min(maxZoom, +value.toFixed(2)));
}

function resolveViewBoxScale(viewportWidth: number, viewportHeight: number): number {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  return Math.min(safeW / ISO_VIEWBOX_WIDTH, safeH / ISO_VIEWBOX_HEIGHT);
}

export function computeRoomsWorldBounds(rooms: RoomModuleInstance[]): IsoStageBounds {
  if (!rooms.length) {
    return { minX: -180, maxX: 180, minY: -120, maxY: 120 };
  }

  const center = getRoomsCenterUV(rooms);
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const { ru, rv } of rooms) {
    const u0 = ru * ROOM_S - WALL_T;
    const u1 = (ru + 1) * ROOM_S;
    const v0 = rv * ROOM_S - WALL_T;
    const v1 = (rv + 1) * ROOM_S;

    const samplePoints: Point2D[] = [
      wPt(u0, v0, WALL_H, center),
      wPt(u0, v1, 0, center),
      wPt(u1, v0, 0, center),
      wPt(u1, v1, -SLAB_H, center),
      wPt(u0, v1, WALL_H, center),
      wPt(u1, v0, WALL_H, center),
    ];

    for (const pt of samplePoints) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  return { minX, maxX, minY, maxY };
}

export function computeUsableStageRect(
  viewportWidth: number,
  viewportHeight: number,
  options: PortraitFramingOptions = {},
): UsableStageRect {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const topInset = Math.max(0, options.topInsetPx ?? PORTRAIT_TOP_BAR_HEIGHT);
  const bottomInset =
    Math.max(0, options.bottomInsetPx ?? PORTRAIT_DOCK_HEIGHT) +
    Math.max(0, options.sheetHeightPx ?? 0);
  const leftInset = Math.max(0, options.leftInsetPx ?? 0);
  const rightInset = Math.max(0, options.rightInsetPx ?? 0);
  const hPad = options.horizontalPaddingPx ?? 16;
  const vPad = options.verticalPaddingPx ?? 16;

  const left = leftInset + hPad;
  const top = topInset + vPad;
  const width = Math.max(48, safeW - leftInset - rightInset - hPad * 2);
  const height = Math.max(48, safeH - topInset - bottomInset - vPad * 2);

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    horizontalDeltaPx: (leftInset - rightInset) * 0.5,
    verticalDeltaPx: (topInset - bottomInset) * 0.5,
  };
}

export function computePortraitCamera(
  bounds: IsoStageBounds,
  viewportWidth: number,
  viewportHeight: number,
  options: PortraitFramingOptions = {},
): PortraitCameraFrame {
  const minZoom = options.minZoom ?? PORTRAIT_MIN_ZOOM;
  const maxZoom = options.maxZoom ?? PORTRAIT_AUTO_FIT_MAX_ZOOM;
  const topInset = options.topInsetPx ?? PORTRAIT_TOP_BAR_HEIGHT;
  const bottomInset =
    (options.bottomInsetPx ?? PORTRAIT_DOCK_HEIGHT) + (options.sheetHeightPx ?? 0);
  const leftInset = Math.max(0, options.leftInsetPx ?? 0);
  const rightInset = Math.max(0, options.rightInsetPx ?? 0);
  const hPad = options.horizontalPaddingPx ?? 16;
  const vPad = options.verticalPaddingPx ?? 16;

  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const vbScale = resolveViewBoxScale(safeW, safeH);

  const usableW = Math.max(48, safeW - leftInset - rightInset - hPad * 2);
  const usableH = Math.max(48, safeH - topInset - bottomInset - vPad * 2);

  const boundsW = Math.max(1, bounds.maxX - bounds.minX);
  const boundsH = Math.max(1, bounds.maxY - bounds.minY);

  const zoomW = usableW / (boundsW * vbScale);
  const zoomH = usableH / (boundsH * vbScale);
  const zoom = clampZoom(Math.min(zoomW, zoomH), minZoom, maxZoom);

  const boundsCx = (bounds.minX + bounds.maxX) * 0.5;
  const boundsCy = (bounds.minY + bounds.maxY) * 0.5;
  const horizontalInsetDeltaSvg = (leftInset - rightInset) / (2 * vbScale);
  const verticalInsetDeltaSvg = (topInset - bottomInset) / (2 * vbScale);

  const panX = +(ISO_VIEWBOX_CENTER_X - boundsCx * zoom + horizontalInsetDeltaSvg).toFixed(2);
  const panY = +(ISO_VIEWBOX_CENTER_Y - boundsCy * zoom + verticalInsetDeltaSvg).toFixed(2);

  return { zoom, panX, panY };
}

export function computeFollowAgentCamera(
  agentWorldPoint: Point2D,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number,
  options: PortraitFramingOptions = {},
): PortraitCameraFrame {
  const minZoom = options.minZoom ?? PORTRAIT_MIN_ZOOM;
  const maxZoom = options.maxZoom ?? PORTRAIT_MAX_ZOOM;
  const topInset = options.topInsetPx ?? PORTRAIT_TOP_BAR_HEIGHT;
  const bottomInset =
    (options.bottomInsetPx ?? PORTRAIT_DOCK_HEIGHT) + (options.sheetHeightPx ?? 0);
  const leftInset = Math.max(0, options.leftInsetPx ?? 0);
  const rightInset = Math.max(0, options.rightInsetPx ?? 0);

  const clampedZoom = clampZoom(zoom, minZoom, maxZoom);
  const vbScale = resolveViewBoxScale(viewportWidth, viewportHeight);
  const horizontalInsetDeltaSvg = (leftInset - rightInset) / (2 * vbScale);
  const verticalInsetDeltaSvg = (topInset - bottomInset) / (2 * vbScale);

  const focusY = agentWorldPoint.y - 24;
  const panX = +(
    ISO_VIEWBOX_CENTER_X -
    agentWorldPoint.x * clampedZoom +
    horizontalInsetDeltaSvg
  ).toFixed(2);
  const panY = +(ISO_VIEWBOX_CENTER_Y - focusY * clampedZoom + verticalInsetDeltaSvg).toFixed(2);

  return { zoom: clampedZoom, panX, panY };
}
