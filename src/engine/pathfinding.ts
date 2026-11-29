import { hasRoom, ROOM_S } from './isometric';
import type { Facing, RoomModuleInstance, WorldUV } from './types';

export const NAV_STEP = 0.5;

export function toCell(val: number): number {
  return Math.round((val - 0.25) / NAV_STEP);
}

export function toCoord(cell: number): number {
  return cell * NAV_STEP + 0.25;
}

export function getRoomObstacleBoxes(
  room: RoomModuleInstance,
): Array<[number, number, number, number]> {
  const u0 = room.ru * ROOM_S;
  const v0 = room.rv * ROOM_S;
  const k = room.kind;
  if (k === 'cmd') {
    return [
      [u0 + 0.45, v0 + 0.45, u0 + 2.80, v0 + 1.65],
      [u0 + 0.45, v0 + 0.45, u0 + 1.65, v0 + 2.80],
      [u0 + 4.20, v0 + 0.40, u0 + 4.95, v0 + 1.10],
    ];
  }
  if (k === 'collab') {
    return [
      [u0 + 0.45, v0 + 0.55, u0 + 1.65, v0 + 2.70],
      [u0 + 3.00, v0 + 0.55, u0 + 4.20, v0 + 2.70],
      [u0 + 0.40, v0 + 4.25, u0 + 1.10, v0 + 4.95],
    ];
  }
  if (k === 'pitch') {
    return [
      [u0 + 0.55, v0 + 0.35, u0 + 2.90, v0 + 1.05],
      [u0 + 2.35, v0 + 2.35, u0 + 4.35, v0 + 4.35],
    ];
  }
  if (k === 'lounge') {
    return [
      [u0 + 0.45, v0 + 0.55, u0 + 1.72, v0 + 2.95],
      [u0 + 0.45, v0 + 3.40, u0 + 1.75, v0 + 5.25],
      [u0 + 4.30, v0 + 0.45, u0 + 5.00, v0 + 1.15],
    ];
  }
  if (k === 'maker') {
    return [
      [u0 + 0.40, v0 + 0.65, u0 + 1.35, v0 + 2.05],
      [u0 + 0.40, v0 + 2.35, u0 + 1.55, v0 + 3.75],
      [u0 + 3.20, v0 + 2.85, u0 + 5.10, v0 + 4.95],
      [u0 + 0.40, v0 + 4.30, u0 + 1.10, v0 + 5.00],
    ];
  }
  if (k === 'focus') {
    return [
      [u0 + 0.50, v0 + 0.65, u0 + 1.75, v0 + 2.75],
      [u0 + 0.50, v0 + 3.55, u0 + 1.82, v0 + 5.00],
      [u0 + 4.20, v0 + 0.45, u0 + 4.95, v0 + 1.15],
    ];
  }
  return [];
}

export function isPointWalkable(
  rooms: RoomModuleInstance[],
  u: number,
  v: number,
): boolean {
  const ru = Math.floor(u / ROOM_S);
  const rv = Math.floor(v / ROOM_S);
  const room = rooms.find((r) => r.ru === ru && r.rv === rv);
  if (!room) return false;

  const lu = u - ru * ROOM_S;
  const lv = v - rv * ROOM_S;
  const margin = 0.34;
  if (lu < margin && !hasRoom(rooms, ru - 1, rv)) return false;
  if (lv < margin && !hasRoom(rooms, ru, rv - 1)) return false;
  if (lu > ROOM_S - margin && !hasRoom(rooms, ru + 1, rv)) return false;
  if (lv > ROOM_S - margin && !hasRoom(rooms, ru, rv + 1)) return false;

  const boxes = getRoomObstacleBoxes(room);
  for (let i = 0; i < boxes.length; i++) {
    const [u1, v1, u2, v2] = boxes[i];
    if (u >= u1 && u <= u2 && v >= v1 && v <= v2) return false;
  }
  return true;
}

export function findNearestWalkableUV(
  rooms: RoomModuleInstance[],
  targetU: number,
  targetV: number,
): WorldUV | null {
  if (isPointWalkable(rooms, targetU, targetV)) {
    return { u: targetU, v: targetV };
  }
  const cu = toCell(targetU);
  const cv = toCell(targetV);
  for (let r = 1; r <= 8; r++) {
    for (let du = -r; du <= r; du++) {
      for (let dv = -r; dv <= r; dv++) {
        const u = toCoord(cu + du);
        const v = toCoord(cv + dv);
        if (isPointWalkable(rooms, u, v)) return { u, v };
      }
    }
  }
  return null;
}

export function isSegmentWalkable(
  rooms: RoomModuleInstance[],
  u1: number,
  v1: number,
  u2: number,
  v2: number,
): boolean {
  const dist = Math.hypot(u2 - u1, v2 - v1);
  if (dist > 2.1) return false;
  const steps = Math.max(4, Math.ceil(dist / 0.18));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isPointWalkable(rooms, u1 + (u2 - u1) * t, v1 + (v2 - v1) * t)) {
      return false;
    }
  }
  return true;
}

export function computeAStarPath(
  rooms: RoomModuleInstance[],
  startU: number,
  startV: number,
  goalU: number,
  goalV: number,
): WorldUV[] {
  const sPt = findNearestWalkableUV(rooms, startU, startV);
  const gPt = findNearestWalkableUV(rooms, goalU, goalV);
  if (!sPt || !gPt) return [];

  if (isSegmentWalkable(rooms, sPt.u, sPt.v, gPt.u, gPt.v)) {
    return [{ u: gPt.u, v: gPt.v }];
  }

  const su = toCell(sPt.u);
  const sv = toCell(sPt.v);
  const gu = toCell(gPt.u);
  const gv = toCell(gPt.v);
  if (su === gu && sv === gv) return [{ u: gPt.u, v: gPt.v }];

  const key = (u: number, v: number) => `${u},${v}`;
  const open: Array<{ u: number; v: number; g: number; f: number }> = [
    { u: su, v: sv, g: 0, f: Math.hypot(gu - su, gv - sv) },
  ];
  const gScore = new Map<string, number>([[key(su, sv), 0]]);
  const cameFrom = new Map<string, string>();
  const closed = new Set<string>();
  const dirs: Array<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [1, -1, 1.414],
    [-1, 1, 1.414],
    [-1, -1, 1.414],
  ];

  let safety = 0;
  while (open.length > 0 && safety++ < 1800) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.u, cur.v);
    if (closed.has(ck)) continue;
    if (cur.u === gu && cur.v === gv) {
      const path: WorldUV[] = [];
      let k: string | undefined = ck;
      while (k && cameFrom.has(k)) {
        const [pu, pv] = k.split(',').map(Number);
        path.unshift({ u: toCoord(pu), v: toCoord(pv) });
        k = cameFrom.get(k);
      }
      if (path.length > 0) {
        path[path.length - 1] = { u: gPt.u, v: gPt.v };
      } else {
        path.push({ u: gPt.u, v: gPt.v });
      }
      return path;
    }
    closed.add(ck);

    for (const [du, dv, cost] of dirs) {
      const nu = cur.u + du;
      const nv = cur.v + dv;
      const nk = key(nu, nv);
      if (closed.has(nk)) continue;
      if (!isPointWalkable(rooms, toCoord(nu), toCoord(nv))) continue;
      if (du !== 0 && dv !== 0) {
        if (
          !isPointWalkable(rooms, toCoord(cur.u + du), toCoord(cur.v)) ||
          !isPointWalkable(rooms, toCoord(cur.u), toCoord(cur.v + dv))
        ) {
          continue;
        }
      }
      const tentativeG = cur.g + cost;
      if (tentativeG < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, ck);
        gScore.set(nk, tentativeG);
        open.push({
          u: nu,
          v: nv,
          g: tentativeG,
          f: tentativeG + Math.hypot(gu - nu, gv - nv),
        });
      }
    }
  }
  return [];
}

export function facingFromDelta(du: number, dv: number): Facing {
  if (Math.abs(du) > Math.abs(dv)) {
    return du > 0 ? 'SW' : 'NE';
  }
  return dv > 0 ? 'SE' : 'NW';
}
