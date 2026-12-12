import React from 'react';
import { pStr, wPt } from '../../engine/isometric';
import { SOFA_GEOMETRY, type SofaFacing } from '../../engine/seatGeometry';
import type { CenterUV, Point2D, PropInteractionState, ThemePalette } from '../../engine/types';
import {
  bindPropEvents,
  type DepthItem,
  type HoverTipCallback,
  type PropClickCallback,
} from './types';

export function buildCalibratedSofaItems(
  keyPrefix: string,
  u0: number,
  v0: number,
  T: ThemePalette,
  center: CenterUV,
  propState: PropInteractionState,
  opts: {
    facing?: SofaFacing;
    isWide?: boolean;
    useAlt?: boolean;
    splitForeground?: boolean;
    roomRu?: number;
    roomRv?: number;
    subKey?: string;
  },
  onPropClick?: PropClickCallback,
  onHoverTip?: HoverTipCallback,
  onHideTip?: () => void,
): DepthItem[] {
  const isWide = !!opts.isWide;
  const useAlt = !!opts.useAlt;
  const facing = opts.facing || 'SW';
  const ink = T.ink;
  const main = useAlt ? T.sofaAlt : T.sofaMain;
  const shade = useAlt ? T.deskTopShade : T.sofaShade;
  const pipe = T.id === 'cyber' ? T.sofaPiping : null;

  const colFront = facing === 'SW' ? main : shade;
  const colSide = facing === 'SW' ? shade : main;

  const { armW, backD, D, zLeg, zBase, zSeat, zArm, zBack } = SOFA_GEOMETRY;
  const innerW = isWide ? SOFA_GEOMETRY.innerWide : SOFA_GEOMETRY.innerNarrow;
  const W = armW * 2 + innerW;

  const sp = (w: number, f: number, z: number): Point2D =>
    facing === 'SE' ? wPt(u0 + w, v0 + f, z, center) : wPt(u0 + f, v0 + w, z, center);

  const renderRoundedPart = (
    partKey: string,
    w0: number,
    w1: number,
    f0: number,
    f1: number,
    zb: number,
    zt: number,
    rF: number,
    colTop: string,
    cFront: string,
    cSide: string,
    showPipe: boolean,
  ) => {
    const prof: Array<[number, number]> = [
      [f0, zb],
      [f0, zt - rF * 3.5],
      [f0 + rF * 0.45, zt - rF * 0.8],
      [f0 + rF, zt],
      [f1 - rF, zt],
      [f1 - rF * 0.45, zt - rF * 0.8],
      [f1, zt - rF * 3.8],
      [f1, zb],
    ];
    const sideNearPts = prof.map(([f, z]) => sp(w1, f, z));
    const bands: React.ReactNode[] = [];
    for (let i = 1; i < prof.length - 1; i++) {
      const [fa, za] = prof[i];
      const [fb, zbSeg] = prof[i + 1];
      const segCol = i >= 5 ? cFront : colTop;
      bands.push(
        <polygon
          key={`${partKey}_b_${i}`}
          points={pStr([sp(w0, fa, za), sp(w1, fa, za), sp(w1, fb, zbSeg), sp(w0, fb, zbSeg)])}
          fill={segCol}
          stroke={segCol}
          strokeWidth={0.6}
          strokeLinejoin="round"
        />,
      );
    }
    const backTop0 = sp(w0, prof[2][0], prof[2][1]);
    const backTop1 = sp(w1, prof[2][0], prof[2][1]);
    const frontBot1 = sp(w1, f1, zb);
    const farCurve = prof.slice(2).map(([f, z]) => sp(w0, f, z));
    const nearArch = prof.slice(1, prof.length - 1).map(([f, z]) => sp(w1, f, z));

    return (
      <g key={partKey}>
        {bands}
        <polyline
          points={pStr([backTop1, backTop0, ...farCurve, frontBot1])}
          fill="none"
          stroke={ink}
          strokeWidth={T.swOuter}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <polygon
          points={pStr(sideNearPts)}
          fill={cSide}
          stroke={ink}
          strokeWidth={T.swOuter}
          strokeLinejoin="round"
        />
        {showPipe && pipe ? (
          <polyline
            points={pStr(nearArch)}
            fill="none"
            stroke={pipe}
            strokeWidth={1.8}
            strokeLinecap="round"
            filter="url(#neonGlow)"
          />
        ) : null}
      </g>
    );
  };

  const renderLegLine = (legKey: string, lw: number, lf: number) => {
    const b = sp(lw, lf, 0);
    const t = sp(lw, lf, zLeg + 1);
    return (
      <line
        key={legKey}
        x1={t.x}
        y1={t.y}
        x2={b.x}
        y2={b.y}
        stroke={ink}
        strokeWidth={3.4}
        strokeLinecap="round"
      />
    );
  };

  const backLegs = [
    [0.08, 0.08],
    [W - 0.08, 0.08],
    [0.08, D - 0.08],
  ].map(([lw, lf], idx) => renderLegLine(`leg_${idx}`, lw, lf));
  const frontNearLeg = renderLegLine('leg_near', W - 0.08, D - 0.08);

  const hw = innerW * 0.5;
  const cushions = isWide ? (
    <>
      {renderRoundedPart('cush1', armW, armW + hw, backD - 0.02, D, zBase, zSeat, 0.11, main, colFront, colSide, false)}
      {renderRoundedPart('cush2', armW + hw, W - armW, backD - 0.02, D, zBase, zSeat, 0.11, main, colFront, colSide, false)}
    </>
  ) : (
    renderRoundedPart('cush_single', armW, W - armW, backD - 0.02, D, zBase, zSeat, 0.11, main, colFront, colSide, false)
  );

  const pp = sp(armW + 0.17, backD + 0.14, zSeat + 4.8);
  const pillow = propState.sofaPillowAlt ? (
    <ellipse
      cx={pp.x}
      cy={pp.y}
      rx={7.2}
      ry={5.2}
      transform={`rotate(-18 ${pp.x} ${pp.y})`}
      fill={T.chart1}
      stroke={ink}
      strokeWidth={1.6}
    />
  ) : null;

  const nearArmPart = renderRoundedPart(
    'near_arm',
    W - armW,
    W,
    0,
    D,
    zLeg,
    zArm,
    0.14,
    main,
    colFront,
    colSide,
    true,
  );
  const subKey = opts.subKey || (isWide ? 'lounge_sofa' : 'focus_chair');
  const roomAttr =
    opts.roomRu !== undefined && opts.roomRv !== undefined
      ? `${opts.roomRu},${opts.roomRv}`
      : undefined;

  const interactiveProps = bindPropEvents(
    'sofa',
    'Calibrated Lounge Sofa · Click to sit (occupants auto-adjust!)',
    opts.roomRu ?? null,
    opts.roomRv ?? null,
    subKey,
    onPropClick,
    onHoverTip,
    onHideTip,
  );

  if (opts.splitForeground) {
    const { 'data-testid': _omitDuplicateTestId, ...frontInteractiveProps } = interactiveProps;
    const backDepth =
      facing === 'SE'
        ? u0 + W * 0.45 + (v0 + 0.55)
        : u0 + 0.55 + (v0 + (isWide ? 0.95 : 0.65));
    const frontDepth =
      facing === 'SE' ? u0 + W + (v0 + 0.98) : u0 + 0.98 + (v0 + W);

    return [
      {
        key: `${keyPrefix}_back`,
        depth: backDepth,
        node: (
          <g
            className="iso-prop"
            data-prop="sofa"
            data-room={roomAttr}
            data-sub={subKey}
            filter="url(#softDrop)"
            {...interactiveProps}
          >
            {backLegs}
            {renderRoundedPart('far_arm', 0, armW, 0, D, zLeg, zArm, 0.14, main, colFront, colSide, true)}
            {renderRoundedPart('backrest', armW, W - armW, 0, backD, zLeg, zBack, 0.09, main, colFront, colSide, true)}
            {renderRoundedPart('base', armW, W - armW, backD - 0.02, D, zLeg, zBase, 0.04, shade, colFront, colSide, false)}
            {cushions}
            {pillow}
          </g>
        ),
      },
      {
        key: `${keyPrefix}_front`,
        depth: frontDepth,
        node: (
          <g
            className="iso-prop"
            data-prop="sofa"
            data-room={roomAttr}
            data-sub={subKey}
            filter="url(#softDrop)"
            {...frontInteractiveProps}
          >
            {frontNearLeg}
            {nearArmPart}
          </g>
        ),
      },
    ];
  }

  return [
    {
      key: `${keyPrefix}_full`,
      depth: u0 + 0.95 + (v0 + (isWide ? 1.55 : 4.25)),
      node: (
        <g
          className="iso-prop"
          data-prop="sofa"
          data-room={roomAttr}
          data-sub={subKey}
          filter="url(#softDrop)"
          {...interactiveProps}
        >
          {backLegs}
          {frontNearLeg}
          {renderRoundedPart('far_arm', 0, armW, 0, D, zLeg, zArm, 0.14, main, colFront, colSide, true)}
          {renderRoundedPart('backrest', armW, W - armW, 0, backD, zLeg, zBack, 0.09, main, colFront, colSide, true)}
          {renderRoundedPart('base', armW, W - armW, backD - 0.02, D, zLeg, zBase, 0.04, shade, colFront, colSide, false)}
          {cushions}
          {pillow}
          {nearArmPart}
        </g>
      ),
    },
  ];
}
