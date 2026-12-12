import { ROOM_BLUEPRINTS } from './blueprints/roomBlueprints';
import { hasRoom, ROOM_S } from './isometric';
import type {
  Facing,
  RoomModuleInstance,
  WorldObstacleRect,
  WorldUV,
} from './types';

const NAV_STEP = 0.5;
const OBSTACLE_TOUCH_EPS = 1e-6;

export function doesRectsOverlap(
  a: WorldObstacleRect,
  b: WorldObstacleRect,
  eps: number = OBSTACLE_TOUCH_EPS,
): boolean {
  return (
    a.minU < b.maxU - eps &&
    a.maxU > b.minU + eps &&
    a.minV < b.maxV - eps &&
    a.maxV > b.minV + eps
  );
}

export function doesSegmentIntersectRect(
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  rect: WorldObstacleRect,
): boolean {
  const du = u2 - u1;
  const dv = v2 - v1;
  if (Math.abs(du) < 1e-12 && Math.abs(dv) < 1e-12) {
    return u1 >= rect.minU && u1 <= rect.maxU && v1 >= rect.minV && v1 <= rect.maxV;
  }

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(du) < 1e-12) {
    if (u1 < rect.minU || u1 > rect.maxU) return false;
  } else {
    const inv = 1 / du;
    const tA = (rect.minU - u1) * inv;
    const tB = (rect.maxU - u1) * inv;
    tMin = Math.max(tMin, Math.min(tA, tB));
    tMax = Math.min(tMax, Math.max(tA, tB));
    if (tMin > tMax + 1e-9) return false;
  }

  if (Math.abs(dv) < 1e-12) {
    if (v1 < rect.minV || v1 > rect.maxV) return false;
  } else {
    const inv = 1 / dv;
    const tA = (rect.minV - v1) * inv;
    const tB = (rect.maxV - v1) * inv;
    tMin = Math.max(tMin, Math.min(tA, tB));
    tMax = Math.min(tMax, Math.max(tA, tB));
    if (tMin > tMax + 1e-9) return false;
  }

  return tMin <= tMax + 1e-9;
}

export function doesPathIntersectObstacles(
  waypoints: readonly WorldUV[],
  origin: WorldUV | null,
  extraObstacles?: readonly WorldObstacleRect[],
): boolean {
  if (!extraObstacles || extraObstacles.length === 0 || waypoints.length === 0) {
    return false;
  }
  let prev = origin;
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    for (let j = 0; j < extraObstacles.length; j++) {
      const obs = extraObstacles[j];
      if (wp.u >= obs.minU && wp.u <= obs.maxU && wp.v >= obs.minV && wp.v <= obs.maxV) {
        return true;
      }
      if (prev && doesSegmentIntersectRect(prev.u, prev.v, wp.u, wp.v, obs)) {
        return true;
      }
    }
    prev = wp;
  }
  return false;
}

function toCell(val: number): number {
  return Math.round((val - 0.25) / NAV_STEP);
}

function toCoord(cell: number): number {
  return cell * NAV_STEP + 0.25;
}

function getRoomObstacleBoxes(
  room: RoomModuleInstance,
): Array<[number, number, number, number]> {
  const u0 = room.ru * ROOM_S;
  const v0 = room.rv * ROOM_S;
  const bp = ROOM_BLUEPRINTS[room.kind];
  if (!bp) return [];
  return bp.obstacles.map(([lu1, lv1, lu2, lv2]) => [
    u0 + lu1,
    v0 + lv1,
    u0 + lu2,
    v0 + lv2,
  ]);
}

export function isPointWalkable(
  rooms: RoomModuleInstance[],
  u: number,
  v: number,
  extraObstacles?: readonly WorldObstacleRect[],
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
  if (extraObstacles && extraObstacles.length > 0) {
    for (let i = 0; i < extraObstacles.length; i++) {
      const obs = extraObstacles[i];
      if (u >= obs.minU && u <= obs.maxU && v >= obs.minV && v <= obs.maxV) {
        return false;
      }
    }
  }
  return true;
}

export function findNearestWalkableUV(
  rooms: RoomModuleInstance[],
  targetU: number,
  targetV: number,
  extraObstacles?: readonly WorldObstacleRect[],
): WorldUV | null {
  if (isPointWalkable(rooms, targetU, targetV, extraObstacles)) {
    return { u: targetU, v: targetV };
  }
  const cu = toCell(targetU);
  const cv = toCell(targetV);
  for (let r = 1; r <= 8; r++) {
    for (let du = -r; du <= r; du++) {
      for (let dv = -r; dv <= r; dv++) {
        const u = toCoord(cu + du);
        const v = toCoord(cv + dv);
        if (isPointWalkable(rooms, u, v, extraObstacles)) return { u, v };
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
  extraObstacles?: readonly WorldObstacleRect[],
): boolean {
  const dist = Math.hypot(u2 - u1, v2 - v1);
  if (dist > 2.1) return false;
  if (extraObstacles && extraObstacles.length > 0) {
    for (let i = 0; i < extraObstacles.length; i++) {
      if (doesSegmentIntersectRect(u1, v1, u2, v2, extraObstacles[i])) {
        return false;
      }
    }
  }
  const steps = Math.max(4, Math.ceil(dist / 0.18));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isPointWalkable(rooms, u1 + (u2 - u1) * t, v1 + (v2 - v1) * t, extraObstacles)) {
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
  extraObstacles?: readonly WorldObstacleRect[],
): WorldUV[] {
  const sPt = findNearestWalkableUV(rooms, startU, startV, extraObstacles);
  const gPt = findNearestWalkableUV(rooms, goalU, goalV, extraObstacles);
  if (!sPt || !gPt) return [];

  if (isSegmentWalkable(rooms, sPt.u, sPt.v, gPt.u, gPt.v, extraObstacles)) {
    return [{ u: gPt.u, v: gPt.v }];
  }

  const su = toCell(sPt.u);
  const sv = toCell(sPt.v);
  const gu = toCell(gPt.u);
  const gv = toCell(gPt.v);
  if (su === gu && sv === gv) {
    if (
      extraObstacles &&
      extraObstacles.length > 0 &&
      !isSegmentWalkable(rooms, sPt.u, sPt.v, gPt.u, gPt.v, extraObstacles)
    ) {
      return [];
    }
    return [{ u: gPt.u, v: gPt.v }];
  }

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
      if (!isPointWalkable(rooms, toCoord(nu), toCoord(nv), extraObstacles)) continue;
      if (du !== 0 && dv !== 0) {
        if (
          !isPointWalkable(rooms, toCoord(cur.u + du), toCoord(cur.v), extraObstacles) ||
          !isPointWalkable(rooms, toCoord(cur.u), toCoord(cur.v + dv), extraObstacles)
        ) {
          continue;
        }
      }
      if (extraObstacles && extraObstacles.length > 0) {
        const fromPt =
          cur.u === su && cur.v === sv && !cameFrom.has(ck)
            ? sPt
            : { u: toCoord(cur.u), v: toCoord(cur.v) };
        const toPt =
          nu === gu && nv === gv ? gPt : { u: toCoord(nu), v: toCoord(nv) };
        if (!isSegmentWalkable(rooms, fromPt.u, fromPt.v, toPt.u, toPt.v, extraObstacles)) {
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
