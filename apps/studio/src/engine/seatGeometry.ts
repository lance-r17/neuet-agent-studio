import { wPt } from './isometric';
import type { CenterUV, Point2D } from './types';

export type SofaFacing = 'SW' | 'SE';
export type DeskFacing = 'NW' | 'NE';

/**
 * Shared geometric dimensions matching `CalibratedSofa` in furniture-local `(w, f, z)` units.
 * `slotF` equals the seated slot offset along forward axis `f` (`1.22` units from sofa back).
 */
export const SOFA_GEOMETRY = {
  armW: 0.25,
  innerWide: 1.66,
  innerNarrow: 0.8,
  backD: 0.31,
  D: 1.08,
  zLeg: 2.6,
  zBase: 7.4,
  zSeat: 12.8,
  zArm: 16.8,
  zBack: 24.5,
  slotF: 1.22,
} as const;

const ORIGIN: CenterUV = { cu: 0, cv: 0 };

/**
 * Projects a sofa-local `(f, dw, z)` point relative to the seated Slot origin `(u, v, 0)`.
 * Preserves exact reflection `x_SE = -x_SW`, `y_SE = y_SW`.
 */
export function projectSofaLocalOffset(
  f: number,
  dw: number,
  z: number,
  facing: SofaFacing = 'SW',
): Point2D {
  const df = f - SOFA_GEOMETRY.slotF;
  return facing === 'SE' ? wPt(dw, df, z, ORIGIN) : wPt(df, dw, z, ORIGIN);
}

/**
 * Projects a desk-local `(f, w, z)` point relative to the seated chair center `(u, v, 0)`.
 * `+f` advances forward toward the desk surface (`(+32, -16)` in `NE`, `(-32, -16)` in `NW`).
 * Preserves exact reflection `x_NW = -x_NE`, `y_NW = y_NE`.
 */
export function projectDeskLocalOffset(
  f: number,
  w: number,
  z: number,
  facing: DeskFacing = 'NE',
): Point2D {
  return facing === 'NW' ? wPt(w, -f, z, ORIGIN) : wPt(-f, w, z, ORIGIN);
}

interface SofaLegLandmarks {
  hipTop: Point2D;
  kneeTop: Point2D;
  kneeCorner: Point2D;
  shinFrontTop: Point2D;
  shinBackTop: Point2D;
  shinFrontAnkle: Point2D;
  shinBackAnkle: Point2D;
  kneeCrease: Point2D;
  hipBot: Point2D;
  kneeCenter: Point2D;
  cushionLip: Point2D;
  heelSole: Point2D;
  toeSole: Point2D;
  legPath: string;
  shoePath: string;
}

interface SofaSeatGeometry {
  facing: SofaFacing;
  fHip: number;
  fKnee: number;
  fShinBack: number;
  fShinFront: number;
  fToe: number;
  dwFar: number;
  dwNear: number;
  kneeLipClearancePx: number;
  pelvis: Point2D;
  cushionShadow: Point2D;
  floorShadow: Point2D;
  torsoPivot: Point2D;
  headOffset: Point2D;
  hairBehindOffset: Point2D;
  lapPropPoints: [Point2D, Point2D, Point2D, Point2D];
  lapBookTopLeft: Point2D;
  hitTargetOffset: Point2D;
  namePillOffset: Point2D;
  selRingOffset: Point2D;
  floorDotOffset: Point2D;
  bubbleOffset: Point2D;
  farLeg: SofaLegLandmarks;
  nearLeg: SofaLegLandmarks;
  nearSoleHighlight: { x1: number; y1: number; x2: number; y2: number };
}

interface DeskLegLandmarks {
  hipTop: Point2D;
  kneeTop: Point2D;
  kneeCorner: Point2D;
  shinFrontTop: Point2D;
  shinFrontAnkle: Point2D;
  shinBackAnkle: Point2D;
  kneeCrease: Point2D;
  hipBot: Point2D;
  heelSole: Point2D;
  toeSole: Point2D;
  legPath: string;
  shoePath: string;
}

interface DeskSeatGeometry {
  facing: DeskFacing;
  fHip: number;
  fKneeFar: number;
  fKneeNear: number;
  fAnkleFar: number;
  fAnkleNear: number;
  fToeFar: number;
  fToeNear: number;
  wFar: number;
  wNear: number;
  seatTopCenter: Point2D;
  minSwivelPostClearanceX: number;
  farLeg: DeskLegLandmarks;
  nearLeg: DeskLegLandmarks;
  nearSoleHighlight: { x1: number; y1: number; x2: number; y2: number };
}

function fmtPt(p: Point2D): string {
  return `${p.x},${p.y}`;
}

function buildSofaLeg(
  fHip: number,
  fKnee: number,
  fShinBack: number,
  fShinFront: number,
  fToe: number,
  dw: number,
  facing: SofaFacing,
): SofaLegLandmarks {
  const zSeat = SOFA_GEOMETRY.zSeat;
  const pt = (f: number, z: number) => projectSofaLocalOffset(f, dw, z, facing);

  const hipTop = pt(fHip, zSeat + 5.4);
  const kneeTop = pt(fShinFront - 0.025, zSeat + 4.6);
  const kneeCorner = pt(fShinFront, zSeat + 4.5);
  const shinFrontTop = pt(fShinFront, zSeat + 2.5);
  const shinBackTop = pt(fShinBack, zSeat);
  const shinFrontAnkle = pt(fShinFront, 2.8);
  const shinBackAnkle = pt(fShinBack, 2.8);
  const kneeCrease = pt(fShinBack, zSeat);
  const hipBot = pt(fHip, zSeat);
  const kneeCenter = pt(fKnee, zSeat);
  const cushionLip = pt(SOFA_GEOMETRY.D, zSeat);

  const ankleBack = pt(fShinBack + 0.008, 2.8);
  const ankleFront = pt(fShinFront, 2.8);
  const toeTop = pt(fToe - 0.02, 1.9);
  const toeCorner = pt(fToe + 0.01, 1.2);
  const toeSole = pt(fToe, 0);
  const heelSole = pt(fShinBack + 0.008, 0);

  const legPath = [
    `M${fmtPt(hipTop)}`,
    `L${fmtPt(kneeTop)}`,
    `Q${fmtPt(kneeCorner)} ${fmtPt(shinFrontTop)}`,
    `L${fmtPt(shinFrontAnkle)}`,
    `L${fmtPt(shinBackAnkle)}`,
    `L${fmtPt(kneeCrease)}`,
    `L${fmtPt(hipBot)}`,
    'Z',
  ].join(' ');

  const shoePath = [
    `M${fmtPt(ankleBack)}`,
    `L${fmtPt(ankleFront)}`,
    `L${fmtPt(toeTop)}`,
    `Q${fmtPt(toeCorner)} ${fmtPt(toeSole)}`,
    `L${fmtPt(heelSole)}`,
    'Z',
  ].join(' ');

  return {
    hipTop,
    kneeTop,
    kneeCorner,
    shinFrontTop,
    shinBackTop,
    shinFrontAnkle,
    shinBackAnkle,
    kneeCrease,
    hipBot,
    kneeCenter,
    cushionLip,
    heelSole,
    toeSole,
    legPath,
    shoePath,
  };
}

/**
 * Option A anatomically calibrated 90-degree isometric sofa pose geometry
 * derived directly from `CalibratedSofa` (`D = 1.08`, `zSeat = 12.8`, `armW = 0.25`).
 */
export function buildSofaSeatGeometry(facing: SofaFacing = 'SW'): SofaSeatGeometry {
  // Candidate B coordinates: knee centerline 2.86 SVG px past front cushion lip (D = 1.08)
  const fHip = 0.66;
  const fKnee = 1.16;
  const fShinBack = 1.0725;
  const fShinFront = 1.2475;
  const fToe = 1.4;
  const dwFar = -0.09;
  const dwNear = 0.09;

  const farLeg = buildSofaLeg(fHip, fKnee, fShinBack, fShinFront, fToe, dwFar, facing);
  const nearLeg = buildSofaLeg(fHip, fKnee, fShinBack, fShinFront, fToe, dwNear, facing);
  const kneeLipClearancePx = +Math.hypot(
    farLeg.kneeCenter.x - farLeg.cushionLip.x,
    farLeg.kneeCenter.y - farLeg.cushionLip.y,
  ).toFixed(2);

  const pelvis = projectSofaLocalOffset(fHip, 0, SOFA_GEOMETRY.zSeat, facing);
  const cushionShadow = projectSofaLocalOffset(fHip, 0, SOFA_GEOMETRY.zSeat, facing);
  const floorShadow = projectSofaLocalOffset(fKnee + 0.08, 0, 0, facing);
  const torsoPivot = projectSofaLocalOffset(fHip, 0, SOFA_GEOMETRY.zSeat + 1.4, facing);
  const headCenter = projectSofaLocalOffset(fHip - 0.09, 0, SOFA_GEOMETRY.zSeat + 36.3, facing);
  const headOffset: Point2D = {
    x: headCenter.x,
    y: -59.5,
  };
  const hairBehindOffset: Point2D = {
    x: headOffset.x,
    y: -48.5,
  };

  const lapPropPoints: [Point2D, Point2D, Point2D, Point2D] = [
    projectSofaLocalOffset(1.06, -0.04, SOFA_GEOMETRY.zSeat + 12.0, facing),
    projectSofaLocalOffset(0.84, 0.04, SOFA_GEOMETRY.zSeat + 13.5, facing),
    projectSofaLocalOffset(0.75, 0.12, SOFA_GEOMETRY.zSeat + 11.2, facing),
    projectSofaLocalOffset(0.97, 0.04, SOFA_GEOMETRY.zSeat + 9.7, facing),
  ];
  const lapBookTopLeft = projectSofaLocalOffset(0.92, -0.02, SOFA_GEOMETRY.zSeat + 14.5, facing);

  const soleStart = projectSofaLocalOffset(fShinBack + 0.025, dwNear, 0.6, facing);
  const soleEnd = projectSofaLocalOffset(fToe - 0.02, dwNear, 0.6, facing);

  const mirrorSign = facing === 'SE' ? -1 : 1;

  return {
    facing,
    fHip,
    fKnee,
    fShinBack,
    fShinFront,
    fToe,
    dwFar,
    dwNear,
    kneeLipClearancePx,
    pelvis,
    cushionShadow,
    floorShadow,
    torsoPivot,
    headOffset,
    hairBehindOffset,
    lapPropPoints,
    lapBookTopLeft,
    hitTargetOffset: { x: 9 * mirrorSign, y: -28 },
    namePillOffset: { x: 3 * mirrorSign, y: 16 },
    selRingOffset: { x: floorShadow.x, y: +(floorShadow.y + 1.2).toFixed(2) },
    floorDotOffset: { x: floorShadow.x, y: +(floorShadow.y + 6.4).toFixed(2) },
    bubbleOffset: { x: 23 * mirrorSign, y: -83 },
    farLeg,
    nearLeg,
    nearSoleHighlight: {
      x1: soleStart.x,
      y1: soleStart.y,
      x2: soleEnd.x,
      y2: soleEnd.y,
    },
  };
}

function buildDeskLeg(
  fHip: number,
  fKnee: number,
  fAnkle: number,
  fToe: number,
  w: number,
  facing: DeskFacing,
): DeskLegLandmarks {
  const pt = (f: number, z: number) => projectDeskLocalOffset(f, w, z, facing);

  const hipTop = pt(fHip, 12.2);
  const kneeTop = pt(fKnee - 0.02, 12.0);
  const kneeCorner = pt(fKnee + 0.015, 11.9);
  const shinFrontTop = pt(fKnee + 0.015, 9.6);
  const shinFrontAnkle = pt(fAnkle + 0.075, 2.4);
  const shinBackAnkle = pt(fAnkle - 0.06, 2.4);
  const kneeCrease = pt(fKnee - 0.10, 7.4);
  const hipBot = pt(fHip, 8.2);

  const ankleBack = pt(fAnkle - 0.055, 2.4);
  const ankleFront = pt(fAnkle + 0.075, 2.4);
  const toeTop = pt(fToe - 0.02, 1.8);
  const toeCorner = pt(fToe + 0.01, 1.1);
  const toeSole = pt(fToe, 0);
  const heelSole = pt(fAnkle - 0.055, 0);

  const legPath = [
    `M${fmtPt(hipTop)}`,
    `L${fmtPt(kneeTop)}`,
    `Q${fmtPt(kneeCorner)} ${fmtPt(shinFrontTop)}`,
    `L${fmtPt(shinFrontAnkle)}`,
    `L${fmtPt(shinBackAnkle)}`,
    `L${fmtPt(kneeCrease)}`,
    `L${fmtPt(hipBot)}`,
    'Z',
  ].join(' ');

  const shoePath = [
    `M${fmtPt(ankleBack)}`,
    `L${fmtPt(ankleFront)}`,
    `L${fmtPt(toeTop)}`,
    `Q${fmtPt(toeCorner)} ${fmtPt(toeSole)}`,
    `L${fmtPt(heelSole)}`,
    'Z',
  ].join(' ');

  return {
    hipTop,
    kneeTop,
    kneeCorner,
    shinFrontTop,
    shinFrontAnkle,
    shinBackAnkle,
    kneeCrease,
    hipBot,
    heelSole,
    toeSole,
    legPath,
    shoePath,
  };
}

/**
 * Option A desk-seated leg and shoe geometry tucked cleanly forward toward the desk
 * beneath the chair seat ellipse (`cy = -12.5`) and strictly clear of the swivel post (`x = 0`).
 */
export function buildDeskSeatGeometry(facing: DeskFacing = 'NE'): DeskSeatGeometry {
  // Candidate B coordinates
  const wFar = -0.04;
  const wNear = 0.08;
  const fHip = 0.0;
  const fKneeFar = 0.34;
  const fKneeNear = 0.36;
  const fAnkleFar = 0.29;
  const fAnkleNear = 0.31;
  const fToeFar = 0.43;
  const fToeNear = 0.45;

  const farLeg = buildDeskLeg(fHip, fKneeFar, fAnkleFar, fToeFar, wFar, facing);
  const nearLeg = buildDeskLeg(fHip, fKneeNear, fAnkleNear, fToeNear, wNear, facing);

  const minSwivelPostClearanceX = +Math.min(
    Math.abs(farLeg.shinBackAnkle.x),
    Math.abs(farLeg.heelSole.x),
    Math.abs(nearLeg.shinBackAnkle.x),
    Math.abs(nearLeg.heelSole.x),
  ).toFixed(2);

  const soleStart = projectDeskLocalOffset(fAnkleNear - 0.04, wNear, 0.55, facing);
  const soleEnd = projectDeskLocalOffset(fToeNear - 0.02, wNear, 0.55, facing);

  return {
    facing,
    fHip,
    fKneeFar,
    fKneeNear,
    fAnkleFar,
    fAnkleNear,
    fToeFar,
    fToeNear,
    wFar,
    wNear,
    seatTopCenter: projectDeskLocalOffset(0, 0, 12.5, facing),
    minSwivelPostClearanceX,
    farLeg,
    nearLeg,
    nearSoleHighlight: {
      x1: soleStart.x,
      y1: soleStart.y,
      x2: soleEnd.x,
      y2: soleEnd.y,
    },
  };
}
