import type { CenterUV, Point2D, RoomModuleInstance, WorldUV } from './types';

export const UW = 32;
export const UH = 16;
export const ROOM_S = 5.5;
export const WALL_H = 42;
export const WALL_T = 0.26;
export const SLAB_H = 9;

export function pStr(pts: Point2D[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(' ');
}

export function getRoomsCenterUV(rooms: RoomModuleInstance[]): CenterUV {
  if (!rooms.length) return { cu: ROOM_S * 0.5, cv: ROOM_S * 0.5 };
  let su = 0;
  let sv = 0;
  for (const r of rooms) {
    su += (r.ru + 0.5) * ROOM_S;
    sv += (r.rv + 0.5) * ROOM_S;
  }
  return { cu: su / rooms.length, cv: sv / rooms.length };
}

export function wPt(u: number, v: number, z: number = 0, center: CenterUV): Point2D {
  const du = u - center.cu;
  const dv = v - center.cv;
  return {
    x: +((dv - du) * UW).toFixed(2),
    y: +((dv + du) * UH - z).toFixed(2),
  };
}

export function screenSvgToWorldUV(svgX: number, svgY: number, center: CenterUV): WorldUV {
  const dv = 0.5 * (svgY / UH + svgX / UW);
  const du = 0.5 * (svgY / UH - svgX / UW);
  return {
    u: center.cu + du,
    v: center.cv + dv,
  };
}

export function hasRoom(rooms: RoomModuleInstance[], ru: number, rv: number): boolean {
  return rooms.some((r) => r.ru === ru && r.rv === rv);
}

export function computeSnapCandidates(rooms: RoomModuleInstance[]): Array<{ ru: number; rv: number }> {
  const candidates = new Map<string, { ru: number; rv: number }>();
  const dirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const r of rooms) {
    for (const [du, dv] of dirs) {
      const nu = r.ru + du;
      const nv = r.rv + dv;
      if (nu >= -1 && nu <= 3 && nv >= -1 && nv <= 3 && !hasRoom(rooms, nu, nv)) {
        candidates.set(`${nu},${nv}`, { ru: nu, rv: nv });
      }
    }
  }
  return Array.from(candidates.values());
}
