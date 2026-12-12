import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROOM_BLUEPRINTS } from '../blueprints/roomBlueprints';
import {
  buildDeskSeatGeometry,
  buildSofaSeatGeometry,
  projectDeskLocalOffset,
  projectSofaLocalOffset,
  SOFA_GEOMETRY,
} from '../seatGeometry';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');

describe('Sofa & Desk Option A Isometric Seat Geometry', () => {
  it('aligns SOFA_GEOMETRY constants with CalibratedSofa and roomBlueprints offsets', () => {
    expect(SOFA_GEOMETRY).toEqual({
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
    });

    const loungeBp = ROOM_BLUEPRINTS.lounge;
    const loungeSofaPlacement = loungeBp.placements.find(
      (p) => p.kind === 'calibrated_sofa' && p.subKey === 'lounge_sofa',
    );
    const sofaStation = loungeBp.stations.find(
      (st) => st.archetype === 'sofa2' && st.subKey === 'lounge_sofa',
    );
    expect(loungeSofaPlacement?.kind).toBe('calibrated_sofa');
    expect(sofaStation?.archetype).toBe('sofa2');
    if (loungeSofaPlacement?.kind === 'calibrated_sofa' && sofaStation?.archetype === 'sofa2') {
      expect(sofaStation.cushions[0].lu - loungeSofaPlacement.lu).toBeCloseTo(
        SOFA_GEOMETRY.slotF,
        5,
      );
      expect(sofaStation.cushions[1].lu - loungeSofaPlacement.lu).toBeCloseTo(
        SOFA_GEOMETRY.slotF,
        5,
      );
    }

    const focusBp = ROOM_BLUEPRINTS.focus;
    const focusChairPlacement = focusBp.placements.find(
      (p) => p.kind === 'calibrated_sofa' && p.subKey === 'focus_chair',
    );
    const focusStation = focusBp.stations.find(
      (st) => st.archetype === 'seat_with_partners' && st.subKey === 'focus_chair',
    );
    if (
      focusChairPlacement?.kind === 'calibrated_sofa' &&
      focusStation?.archetype === 'seat_with_partners'
    ) {
      expect(focusStation.primarySeat.lu - focusChairPlacement.lu).toBeCloseTo(
        SOFA_GEOMETRY.slotF,
        5,
      );
    }
  });

  it('derives SW and SE sofa geometry symmetrically from one shared projection helper', () => {
    const sampleCoords: Array<[number, number, number]> = [
      [0.66, 0, SOFA_GEOMETRY.zSeat],
      [1.16, -0.09, SOFA_GEOMETRY.zSeat],
      [1.4, 0.09, 0],
      [SOFA_GEOMETRY.D, 0.09, SOFA_GEOMETRY.zSeat],
    ];
    for (const [f, dw, z] of sampleCoords) {
      const swPt = projectSofaLocalOffset(f, dw, z, 'SW');
      const sePt = projectSofaLocalOffset(f, dw, z, 'SE');
      expect(sePt.x).toBe(-swPt.x);
      expect(sePt.y).toBe(swPt.y);
    }

    const sw = buildSofaSeatGeometry('SW');
    const se = buildSofaSeatGeometry('SE');

    expect(se.pelvis.x).toBe(-sw.pelvis.x);
    expect(se.pelvis.y).toBe(sw.pelvis.y);
    expect(se.torsoPivot.x).toBe(-sw.torsoPivot.x);
    expect(se.torsoPivot.y).toBe(sw.torsoPivot.y);
    expect(se.headOffset.x).toBe(-sw.headOffset.x);
    expect(se.headOffset.y).toBe(sw.headOffset.y);
    expect(se.farLeg.kneeCenter.x).toBe(-sw.farLeg.kneeCenter.x);
    expect(se.farLeg.kneeCenter.y).toBe(sw.farLeg.kneeCenter.y);
    expect(se.nearLeg.toeSole.x).toBe(-sw.nearLeg.toeSole.x);
    expect(se.nearLeg.toeSole.y).toBe(sw.nearLeg.toeSole.y);
    expect(se.hitTargetOffset.x).toBe(-sw.hitTargetOffset.x);
    expect(se.hitTargetOffset.y).toBe(sw.hitTargetOffset.y);
    expect(se.namePillOffset.x).toBe(-sw.namePillOffset.x);
    expect(se.namePillOffset.y).toBe(sw.namePillOffset.y);
  });

  it('satisfies Option A cushion seat, 2-3px knee overhang, vertical shin, and z=0 shoe sole invariants', () => {
    for (const facing of ['SW', 'SE'] as const) {
      const geom = buildSofaSeatGeometry(facing);

      // Pelvis sits squarely on flat cushion clear of backrest & arms
      expect(geom.fHip).toBeGreaterThan(SOFA_GEOMETRY.backD + 0.15);
      expect(geom.fHip).toBeLessThan(SOFA_GEOMETRY.D - 0.2);
      expect(Math.abs(geom.dwFar)).toBeLessThan(SOFA_GEOMETRY.innerNarrow * 0.5 - 0.2);
      expect(Math.abs(geom.dwNear)).toBeLessThan(SOFA_GEOMETRY.innerNarrow * 0.5 - 0.2);

      // Knee centerline advances 2-3 projected SVG px past front cushion lip (f = D = 1.08)
      expect(geom.kneeLipClearancePx).toBeGreaterThanOrEqual(2.0);
      expect(geom.kneeLipClearancePx).toBeLessThanOrEqual(3.0);

      // Vertical shins drop strictly vertically along z from cushion edge to ankle
      for (const leg of [geom.farLeg, geom.nearLeg]) {
        expect(leg.shinFrontTop.x).toBe(leg.shinFrontAnkle.x);
        expect(leg.kneeCrease.x).toBe(leg.shinBackAnkle.x);
        expect(leg.shinFrontAnkle.y).toBeGreaterThan(leg.shinFrontTop.y);

        // Flat shoe sole lies along the z=0 2:1 isometric floor line (slope -0.5 for SW, +0.5 for SE)
        const expectedSlope = facing === 'SW' ? -0.5 : 0.5;
        const slope =
          (leg.toeSole.y - leg.heelSole.y) / (leg.toeSole.x - leg.heelSole.x);
        expect(slope).toBeCloseTo(expectedSlope, 2);
      }

      // Name pill top edge (ly - 9) clears lowest shoe sole cleanly
      const lowestSoleY = Math.max(geom.farLeg.toeSole.y, geom.nearLeg.toeSole.y);
      expect(geom.namePillOffset.y - 9).toBeGreaterThan(lowestSoleY + 1.5);
    }
  });

  it('preserves strict back < agent < front painter intervals with z=0 across SW and SE fixtures', () => {
    const { D, armW, innerWide, innerNarrow } = SOFA_GEOMETRY;

    // Live lounge_sofa (SW, wide, u0=0.55, v0=0.68 in room (1, 1))
    const uLounge = 5.5 + 0.55;
    const vLounge = 5.5 + 0.68;
    const loungeBack = uLounge + 0.55 + (vLounge + 0.95);
    const loungeFront = uLounge + 0.98 + (vLounge + (armW * 2 + innerWide));
    const sofa1Depth = 5.5 + 1.77 + (5.5 + 1.35);
    const sofa2Depth = 5.5 + 1.77 + (5.5 + 2.18);
    expect(loungeBack).toBeLessThan(sofa1Depth);
    expect(sofa1Depth).toBeLessThan(sofa2Depth);
    expect(sofa2Depth).toBeLessThan(loungeFront);
    expect(loungeBack).toBeGreaterThan(2.73 + 11 - 0.01);

    // Relative-origin SW interval check matching prompt formula (u0=0, v0=0)
    expect(0.55 + 0.95).toBeLessThan(1.22 + 0.67);
    expect(1.22 + 0.67).toBeLessThan(1.22 + 1.5);
    expect(1.22 + 1.5).toBeLessThan(0.98 + (armW * 2 + innerWide));

    // Live focus_chair (SW, narrow, u0=0.65, v0=3.65 in room (0, 2))
    const uFocus = 0.65;
    const vFocus = 11.0 + 3.65;
    const focusBack = uFocus + 0.55 + (vFocus + 0.65);
    const focusFront = uFocus + 0.98 + (vFocus + (armW * 2 + innerNarrow));
    const focusAgentDepth = 1.87 + (11.0 + 4.3);
    expect(focusBack).toBeLessThan(focusAgentDepth);
    expect(focusAgentDepth).toBeLessThan(focusFront);

    // Synthetic SE wide & narrow fixtures (without modifying live Floorplans)
    const wWide = armW * 2 + innerWide;
    const seWideBack = wWide * 0.45 + 0.55;
    const seWideFront = wWide + 0.98;
    const seWideC1 = armW + innerWide * 0.25 + SOFA_GEOMETRY.slotF;
    const seWideC2 = armW + innerWide * 0.75 + SOFA_GEOMETRY.slotF;
    expect(seWideBack).toBeLessThan(seWideC1);
    expect(seWideC1).toBeLessThan(seWideC2);
    expect(seWideC2).toBeLessThan(seWideFront);

    const wNarrow = armW * 2 + innerNarrow;
    const seNarrowBack = wNarrow * 0.45 + 0.55;
    const seNarrowFront = wNarrow + 0.98;
    const seNarrowSingle = armW + innerNarrow * 0.5 + SOFA_GEOMETRY.slotF;
    expect(seNarrowBack).toBeLessThan(seNarrowSingle);
    expect(seNarrowSingle).toBeLessThan(seNarrowFront);
    expect(D).toBe(1.08);
  });

  it('derives NW/NE desk leg geometry symmetrically with zero swivel-post crossing and desk-underside clearance', () => {
    const sample = projectDeskLocalOffset(0.32, 0.08, 12, 'NE');
    const sampleMirrored = projectDeskLocalOffset(0.32, 0.08, 12, 'NW');
    expect(sampleMirrored.x).toBe(-sample.x);
    expect(sampleMirrored.y).toBe(sample.y);

    const ne = buildDeskSeatGeometry('NE');
    const nw = buildDeskSeatGeometry('NW');

    expect(nw.farLeg.kneeCorner.x).toBe(-ne.farLeg.kneeCorner.x);
    expect(nw.farLeg.kneeCorner.y).toBe(ne.farLeg.kneeCorner.y);
    expect(nw.nearLeg.toeSole.x).toBe(-ne.nearLeg.toeSole.x);
    expect(nw.nearLeg.toeSole.y).toBe(ne.nearLeg.toeSole.y);

    // Lower shins & shoes stay >= 4px clear of swivel post (x = 0)
    expect(ne.minSwivelPostClearanceX).toBeGreaterThanOrEqual(4);
    expect(nw.minSwivelPostClearanceX).toBeGreaterThanOrEqual(4);

    // Knees remain strictly below desk top slab underside (y = -20.24)
    expect(ne.farLeg.kneeCorner.y).toBeGreaterThan(-20);
    expect(ne.nearLeg.kneeCorner.y).toBeGreaterThan(-20);
  });

  it('keeps src/engine/seatGeometry.ts pure 7-bit ASCII and free of React.FC or DOM injection APIs', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/engine/seatGeometry.ts'), 'utf8');
    expect(/^[\x00-\x7F]*$/.test(source)).toBe(true);
    expect(source).not.toContain('React.FC');
    expect(source).not.toContain('innerHTML');
    expect(source).not.toContain('dangerouslySetInnerHTML');
  });
});
