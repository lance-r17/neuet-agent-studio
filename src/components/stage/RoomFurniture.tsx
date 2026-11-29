import React from 'react';
import { hasRoom, pStr, ROOM_S, SLAB_H, WALL_H, WALL_T, wPt } from '../../engine/isometric';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  CenterUV,
  Point2D,
  PropInteractionState,
  PropKey,
  RoomKind,
  RoomModuleInstance,
  ThemePalette,
} from '../../engine/types';
import { DeskTerritoryTotems, IsoBox, IsoCoffeeMug } from './IsoPrimitives';

export interface DepthItem {
  key: string;
  depth: number;
  node: React.ReactNode;
}

export type PropClickCallback = (
  propKey: PropKey,
  ev: React.MouseEvent,
  ru?: number | null,
  rv?: number | null,
  subKey?: string,
) => void;

export type HoverTipCallback = (text: string, ev: React.MouseEvent) => void;

function buildCalibratedSofaItems(
  keyPrefix: string,
  u0: number,
  v0: number,
  T: ThemePalette,
  center: CenterUV,
  propState: PropInteractionState,
  opts: {
    facing?: 'SW' | 'SE';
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

  const armW = 0.25;
  const innerW = isWide ? 1.66 : 0.8;
  const W = armW * 2 + innerW;
  const backD = 0.31;
  const D = 1.08;

  const zLeg = 2.6;
  const zBase = 7.4;
  const zSeat = 12.8;
  const zArm = 16.8;
  const zBack = 24.5;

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

  const interactiveProps = onPropClick
    ? {
        onClick: (ev: React.MouseEvent) =>
          onPropClick('sofa', ev, opts.roomRu ?? null, opts.roomRv ?? null, subKey),
        onMouseEnter: (ev: React.MouseEvent) =>
          onHoverTip?.('🛋️ Calibrated Lounge Sofa · Click to sit (occupants auto-adjust!)', ev),
        onMouseLeave: onHideTip,
      }
    : {};

  if (opts.splitForeground) {
    const backDepth =
      facing === 'SE'
        ? u0 + W * 0.45 + (v0 + 0.55)
        : u0 + 0.55 + (v0 + (isWide ? 0.95 : 0.65));
    const frontDepth =
      facing === 'SE' ? u0 + W + (v0 + 0.98) : u0 + 0.98 + (v0 + W);

    return [
      {
        key: `${keyPrefix}_sofa_back`,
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
        key: `${keyPrefix}_sofa_front`,
        depth: frontDepth,
        node: (
          <g
            className="iso-prop"
            data-prop="sofa"
            data-room={roomAttr}
            data-sub={subKey}
            filter="url(#softDrop)"
            {...interactiveProps}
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
      key: `${keyPrefix}_sofa_full`,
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

export function buildRoomFurnitureEntries(
  room: RoomModuleInstance,
  allRooms: RoomModuleInstance[],
  T: ThemePalette,
  center: CenterUV,
  propState: PropInteractionState,
  seatedByChairSlot: Map<string, AgentRuntimeState>,
  agentLoadouts: Record<AgentId, AgentLoadout>,
  isMiniPreview: boolean,
  onPropClick?: PropClickCallback,
  onHoverTip?: HoverTipCallback,
  onHideTip?: () => void,
): DepthItem[] {
  const { ru, rv, kind } = room;
  const u0 = ru * ROOM_S;
  const v0 = rv * ROOM_S;
  const rk = isMiniPreview ? `mini_${kind}` : `${ru}_${rv}`;
  const rU = isMiniPreview ? null : ru;
  const rV = isMiniPreview ? null : rv;
  const roomAttr = !isMiniPreview ? `${ru},${rv}` : undefined;
  const items: DepthItem[] = [];
  const ink = T.ink;

  const makeEvents = (propKey: PropKey, tip: string, subKey?: string) =>
    onPropClick
      ? {
          onClick: (ev: React.MouseEvent) => onPropClick(propKey, ev, rU, rV, subKey),
          onMouseEnter: (ev: React.MouseEvent) => onHoverTip?.(tip, ev),
          onMouseLeave: onHideTip,
        }
      : {};

  const renderCommandDesk = (du0: number, dv0: number, chairSlotKey: string) => {
    const pipe = T.id === 'cyber' ? '#22d3ee' : null;
    const cL1 = wPt(du0 + 1.85, dv0 + 0.02, 16, center);
    const cL2 = wPt(du0 + 2.05, dv0 + 0.25, 4, center);
    const cR1 = wPt(du0 + 0.02, dv0 + 1.85, 16, center);
    const cR2 = wPt(du0 + 0.25, dv0 + 2.05, 4, center);
    const chairPt = wPt(du0 + 1.52, dv0 + 1.52, 0, center);
    const occupantAg = !isMiniPreview ? seatedByChairSlot.get(chairSlotKey) || null : null;
    const hideEmptyChair = !!occupantAg;

    const mLeft = [
      wPt(du0 + 1.52, dv0 + 0.16, 19, center),
      wPt(du0 + 0.72, dv0 + 0.16, 19, center),
      wPt(du0 + 0.72, dv0 + 0.16, 36, center),
      wPt(du0 + 1.52, dv0 + 0.16, 36, center),
    ];
    const mMid = [
      wPt(du0 + 0.65, dv0 + 0.22, 20, center),
      wPt(du0 + 0.22, dv0 + 0.65, 20, center),
      wPt(du0 + 0.22, dv0 + 0.65, 37, center),
      wPt(du0 + 0.65, dv0 + 0.22, 37, center),
    ];
    const mRight = [
      wPt(du0 + 0.16, dv0 + 0.72, 19, center),
      wPt(du0 + 0.16, dv0 + 1.52, 19, center),
      wPt(du0 + 0.16, dv0 + 1.52, 36, center),
      wPt(du0 + 0.16, dv0 + 0.72, 36, center),
    ];
    const mc = wPt(du0 + 0.44, dv0 + 0.44, 28, center);
    const mlc = wPt(du0 + 1.12, dv0 + 0.16, 27, center);
    const mrc = wPt(du0 + 0.16, dv0 + 1.12, 27, center);
    const kbPt = wPt(du0 + 0.85, dv0 + 0.85, 17.5, center);
    const mugPt = wPt(du0 + 1.55, dv0 + 0.58, 18, center);
    const primaryTotemPt = wPt(du0 + 0.58, dv0 + 1.46, 18, center);
    const bagFloorPt = wPt(du0 + 2.25, dv0 + 0.92, 0, center);

    let screenContent: React.ReactNode;
    if (propState.cmdScreenSlide === 0) {
      screenContent = (
        <>
          <line x1={mc.x - 7} y1={mc.y + 2} x2={mc.x + 7} y2={mc.y - 2} stroke={T.chart1} strokeWidth={2.4} strokeLinecap="round" />
          <line x1={mc.x - 6} y1={mc.y + 6} x2={mc.x + 4} y2={mc.y + 3} stroke={T.chart2} strokeWidth={2.4} strokeLinecap="round" />
          <polyline points={`${mlc.x - 9},${mlc.y + 6} ${mlc.x - 2},${mlc.y - 2} ${mlc.x + 7},${mlc.y - 5}`} fill="none" stroke={T.chart2} strokeWidth={2} />
          <circle cx={mrc.x} cy={mrc.y} r={5.5} fill="none" stroke={T.chart1} strokeWidth={2.2} />
        </>
      );
    } else if (propState.cmdScreenSlide === 1) {
      screenContent = (
        <>
          <rect x={mc.x - 8} y={mc.y - 5} width={16} height={4} rx={1} fill={T.chart2} />
          <rect x={mc.x - 8} y={mc.y + 1} width={11} height={4} rx={1} fill={T.chart3} />
          <line x1={mlc.x - 8} y1={mlc.y} x2={mlc.x + 8} y2={mlc.y - 6} stroke="#22c55e" strokeWidth={2.2} />
          <line x1={mrc.x - 6} y1={mrc.y - 4} x2={mrc.x + 6} y2={mrc.y + 4} stroke={T.chart2} strokeWidth={2.2} />
        </>
      );
    } else {
      screenContent = (
        <>
          <circle cx={mc.x} cy={mc.y} r={6} fill={T.chart1} opacity={0.8} />
          <polyline points={`${mlc.x - 8},${mlc.y + 4} ${mlc.x},${mlc.y - 5} ${mlc.x + 8},${mlc.y + 2}`} fill="none" stroke="#facc15" strokeWidth={2.2} />
          <rect x={mrc.x - 6} y={mrc.y - 5} width={12} height={9} rx={1.5} fill={T.chart3} opacity={0.75} />
        </>
      );
    }

    return (
      <g
        className="iso-prop"
        data-prop="cmd_desk"
        data-room={roomAttr}
        data-sub="cmd"
        filter="url(#softDrop)"
        {...makeEvents('cmd_desk', '🖥️ Triple-Monitor Command Desk · Click to switch views & collaborate', 'cmd')}
      >
        <IsoBox u={du0 + 1.25} v={dv0 + 0.06} z={0} du={0.86} dv={0.82} dz={14.5} cols={{ top: T.deskTop, left: T.deskBodyL, right: T.deskBodyR }} T={T} center={center} />
        <IsoBox u={du0 + 0.06} v={dv0 + 1.25} z={0} du={0.82} dv={0.86} dz={14.5} cols={{ top: T.deskTop, left: T.deskBodyL, right: T.deskBodyR }} T={T} center={center} />
        <IsoBox u={du0 + 0.06} v={dv0 + 0.06} z={0} du={0.75} dv={0.75} dz={14.5} cols={{ top: T.deskTop, left: T.deskBodyL, right: T.deskBodyR }} T={T} center={center} />
        <IsoBox u={du0} v={dv0} z={14.5} du={2.16} dv={0.94} dz={2.8} cols={{ top: T.deskTop, left: T.deskTopShade, right: T.deskBodyR }} T={T} center={center} neonEdge={pipe} />
        <IsoBox u={du0} v={dv0 + 0.9} z={14.5} du={0.94} dv={1.26} dz={2.8} cols={{ top: T.deskTop, left: T.deskTopShade, right: T.deskBodyR }} T={T} center={center} neonEdge={pipe} />
        <IsoBox u={du0 + 1.65} v={dv0 + 0.12} z={17.3} du={0.42} dv={0.42} dz={7.5} cols={{ top: '#f8fafc', left: T.chart2, right: T.deskBodyR }} T={T} center={center} />
        <IsoBox u={du0 + 0.12} v={dv0 + 1.65} z={17.3} du={0.42} dv={0.42} dz={7.5} cols={{ top: '#f8fafc', left: T.deskBodyL, right: T.chart1 }} T={T} center={center} />
        <path d={`M${cL1.x},${cL1.y} C${cL1.x - 14},${cL1.y + 8} ${cL2.x - 10},${cL2.y + 8} ${cL2.x},${cL2.y}`} fill="none" stroke={T.cable1} strokeWidth={1.8} />
        <path d={`M${cR1.x},${cR1.y} C${cR1.x + 14},${cR1.y + 8} ${cR2.x + 10},${cR2.y + 8} ${cR2.x},${cR2.y}`} fill="none" stroke={T.cable2} strokeWidth={1.8} />
        <polygon points={pStr(mLeft)} fill={T.screenBg} stroke={ink} strokeWidth={2.2} strokeLinejoin="round" />
        <polygon points={pStr(mMid)} fill={T.screenBg} stroke={ink} strokeWidth={2.2} strokeLinejoin="round" />
        <polygon points={pStr(mRight)} fill={T.screenBg} stroke={ink} strokeWidth={2.2} strokeLinejoin="round" />
        {screenContent}
        <polygon points={`${kbPt.x - 11},${kbPt.y} ${kbPt.x},${kbPt.y - 5} ${kbPt.x + 11},${kbPt.y} ${kbPt.x},${kbPt.y + 5}`} fill="#cbd5e1" stroke={ink} strokeWidth={1.6} />
        {occupantAg ? (
          <DeskTerritoryTotems
            occupantAg={occupantAg}
            loadout={agentLoadouts[occupantAg.id]}
            relicPt={mugPt}
            primaryPt={primaryTotemPt}
            bagFloorPt={bagFloorPt}
            T={T}
          />
        ) : (
          <IsoCoffeeMug pt={mugPt} bodyCol={T.chart1} T={T} saucer={false} scale={0.88} />
        )}
        {hideEmptyChair ? null : (
          <g transform={`translate(${chairPt.x}, ${chairPt.y})`}>
            <ellipse cx={0} cy={4} rx={16} ry={7} fill="rgba(15,23,42,0.16)" />
            <path d="M-12,3 L0,-1 L12,3 M0,-1 L0,-11" stroke={ink} strokeWidth={2.3} strokeLinecap="round" />
            <ellipse cx={0} cy={-13} rx={15} ry={7.5} fill={T.chairShade} stroke={ink} strokeWidth={2} />
            <path d="M-11,-14 C-13,-38 -7,-45 0,-45 C7,-45 13,-38 11,-14 Z" fill={T.chairMain} stroke={ink} strokeWidth={2.2} />
            {T.id === 'cyber' ? (
              <path d="M-8,-16 C-9,-34 -5,-40 0,-40 C5,-40 9,-34 8,-16" fill="none" stroke={T.chairPiping} strokeWidth={1.5} />
            ) : null}
          </g>
        )}
      </g>
    );
  };

  const renderStandardDesk = (
    du0: number,
    dv0: number,
    isDouble: boolean,
    propKey: PropKey,
    chairSlotKey: string,
    subKey: string,
  ) => {
    const pipe = T.id === 'cyber' ? '#a855f7' : null;
    const chairPt = wPt(du0 + 1.3, dv0 + 1.22, 0, center);
    const occupantAg = !isMiniPreview ? seatedByChairSlot.get(chairSlotKey) || null : null;
    const hideEmptyChair = !!occupantAg;
    const scrPts = [
      wPt(du0 + 0.22, dv0 + 0.92, 18, center),
      wPt(du0 + 0.22, dv0 + 1.46, 18, center),
      wPt(du0 + 0.15, dv0 + 1.46, 30, center),
      wPt(du0 + 0.15, dv0 + 0.92, 30, center),
    ];
    const mugPt = wPt(du0 + 0.66, dv0 + 0.36, 17.4, center);
    const primaryTotemPt = wPt(du0 + 0.62, dv0 + 1.62, 17.4, center);
    const bagFloorPt = wPt(du0 + 0.85, dv0 + 2.08, 0, center);
    const docPts = [
      wPt(du0 + 0.44, dv0 + 1.54, 16.9, center),
      wPt(du0 + 0.44, dv0 + 1.84, 16.9, center),
      wPt(du0 + 0.78, dv0 + 1.84, 16.9, center),
      wPt(du0 + 0.78, dv0 + 1.54, 16.9, center),
    ];
    const stampPt = wPt(du0 + 0.62, dv0 + 1.69, 17.2, center);
    const tipText =
      propKey === 'exec_desk'
        ? '🔒 Executive Focus Desk · Click to stamp approval seal on document'
        : '💻 Studio Workstation · Click to wake laptop & pair-program';

    return (
      <g
        className="iso-prop"
        data-prop={propKey}
        data-room={roomAttr}
        data-sub={subKey}
        filter="url(#softDrop)"
        {...makeEvents(propKey, tipText, subKey)}
      >
        <IsoBox u={du0} v={dv0 + 0.08} z={0} du={0.85} dv={0.44} dz={14} cols={{ top: T.deskTop, left: T.deskBodyL, right: T.deskBodyR }} T={T} center={center} />
        <IsoBox u={du0} v={dv0 + 1.32} z={0} du={0.85} dv={0.54} dz={14} cols={{ top: T.deskTop, left: T.deskBodyL, right: T.deskBodyR }} T={T} center={center} />
        <IsoBox u={du0 - 0.05} v={dv0} z={14} du={0.96} dv={1.94} dz={2.6} cols={{ top: T.deskTop, left: T.deskTopShade, right: T.deskBodyR }} T={T} center={center} neonEdge={pipe} />
        <IsoBox u={du0 + 0.24} v={dv0 + 0.92} z={16.6} du={0.42} dv={0.54} dz={1.2} cols={{ top: '#e2e8f0', left: '#94a3b8', right: '#64748b' }} T={T} center={center} />
        <polygon points={pStr(scrPts)} fill={T.screenBg} stroke={ink} strokeWidth={2} strokeLinejoin="round" />
        {isDouble ? (
          <IsoBox u={du0 + 0.18} v={dv0 + 0.22} z={16.6} du={0.4} dv={0.44} dz={5.2} cols={{ top: '#f8fafc', left: T.chart2, right: T.chart3 }} T={T} center={center} />
        ) : occupantAg ? null : (
          <IsoCoffeeMug pt={mugPt} bodyCol={T.chart2} T={T} saucer={false} scale={0.82} />
        )}
        {propKey === 'exec_desk' ? (
          <>
            <polygon points={pStr(docPts)} fill="#ffffff" stroke={ink} strokeWidth={1.4} strokeLinejoin="round" />
            {propState.execApprovedSeal ? (
              <circle cx={stampPt.x} cy={stampPt.y} r={3.4} fill="#10b981" stroke={ink} strokeWidth={1.1} />
            ) : null}
          </>
        ) : null}
        {occupantAg ? (
          <DeskTerritoryTotems
            occupantAg={occupantAg}
            loadout={agentLoadouts[occupantAg.id]}
            relicPt={isDouble ? primaryTotemPt : mugPt}
            primaryPt={isDouble ? null : primaryTotemPt}
            bagFloorPt={bagFloorPt}
            T={T}
          />
        ) : null}
        {hideEmptyChair ? null : (
          <g transform={`translate(${chairPt.x}, ${chairPt.y})`}>
            <ellipse cx={0} cy={3} rx={13} ry={6} fill="rgba(15,23,42,0.15)" />
            <path d="M-10,3 L0,-1 L10,3 M0,-1 L0,-11" stroke={ink} strokeWidth={2.1} strokeLinecap="round" />
            <ellipse cx={0} cy={-12} rx={12.5} ry={6.2} fill={T.chairShade} stroke={ink} strokeWidth={1.9} />
            <path d="M-4,-12 C4,-12 12.5,-18 11.5,-36 C6,-40 -4,-36 -6,-14 Z" fill={T.chairMain} stroke={ink} strokeWidth={2} strokeLinejoin="round" />
          </g>
        )}
      </g>
    );
  };

  const renderRoundMeetingTable = (cu: number, cv: number) => {
    const isFloating = propState.holoTableMode === 'floating';
    const tableZ = isFloating ? 35 : 30;
    const top = wPt(cu, cv, tableZ, center);
    const base = wPt(cu, cv, 0, center);

    const cBL = wPt(cu + 0.1, cv - 1.12, 0, center);
    const cBR = wPt(cu - 1.12, cv + 0.1, 0, center);
    const cFL = wPt(cu + 1.18, cv + 0.1, 0, center);
    const cFR = wPt(cu + 0.1, cv + 1.18, 0, center);

    const drawChair = (pt: Point2D, isFront: boolean) => (
      <g transform={`translate(${pt.x}, ${pt.y})`}>
        <ellipse cx={0} cy={2.5} rx={11.5} ry={5.2} fill="rgba(15,23,42,0.16)" />
        <path d="M-8.5,2 L0,-1.5 L8.5,2 M0,-1.5 L0,-10.5" stroke={ink} strokeWidth={2} strokeLinecap="round" />
        <ellipse cx={0} cy={-11.5} rx={11} ry={5.5} fill={T.chairShade} stroke={ink} strokeWidth={1.9} />
        {isFront ? (
          <path d="M-9,-11.5 C-10,-30 -5,-35 0,-35 C5,-35 10,-30 9,-11.5 Z" fill={T.chairMain} stroke={ink} strokeWidth={2} strokeLinejoin="round" />
        ) : (
          <rect x={-9} y={-32} width={18} height={19} rx={6} fill={T.chairMain} stroke={ink} strokeWidth={2} />
        )}
      </g>
    );

    return (
      <g
        className="iso-prop"
        data-prop="holo_table"
        data-room={roomAttr}
        data-sub="holo"
        filter="url(#softDrop)"
        {...makeEvents('holo_table', '🛸 Round Conference Table · Click to gather & switch center hologram', 'holo')}
      >
        {drawChair(cBL, false)}
        {drawChair(cBR, false)}
        {!isFloating ? (
          <>
            <ellipse cx={base.x} cy={base.y + 1} rx={25} ry={11.5} fill="rgba(15,23,42,0.20)" />
            <ellipse cx={base.x} cy={base.y} rx={20} ry={9} fill={T.deskBodyL} stroke={ink} strokeWidth={2} />
            <path
              d={`M${base.x - 16},${top.y + 6} L${base.x - 16},${base.y - 1} A16,7.5 0 0,0 ${base.x + 16},${base.y - 1} L${base.x + 16},${top.y + 6} Z`}
              fill={T.deskBodyR}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            {T.id === 'cyber' ? (
              <>
                <path d={`M${base.x - 8},${base.y + 4} L${base.x - 8},${base.y - 7} L${base.x - 3},${base.y - 10}`} fill="none" stroke="#22d3ee" strokeWidth={1.6} strokeLinecap="round" />
                <path d={`M${base.x + 8},${base.y + 4} L${base.x + 8},${base.y - 8}`} fill="none" stroke="#ec4899" strokeWidth={1.6} strokeLinecap="round" />
              </>
            ) : (
              <>
                <line x1={base.x - 5} y1={base.y + 5} x2={base.x - 5} y2={base.y - 8} stroke={ink} strokeWidth={1.1} opacity={0.35} />
                <line x1={base.x + 5} y1={base.y + 5} x2={base.x + 5} y2={base.y - 8} stroke={ink} strokeWidth={1.1} opacity={0.35} />
              </>
            )}
          </>
        ) : (
          <>
            <ellipse cx={base.x} cy={base.y + 1} rx={27} ry={12.5} fill="rgba(15,23,42,0.22)" />
            <ellipse cx={base.x} cy={base.y} rx={22} ry={10} fill={T.deskBodyR} stroke={ink} strokeWidth={2} />
            <ellipse cx={base.x} cy={base.y - 1.5} rx={13.5} ry={6} fill={T.id === 'cyber' ? '#22d3ee' : T.chart2} stroke={ink} strokeWidth={1.5} filter={T.id === 'cyber' ? 'url(#neonGlow)' : undefined} />
            <polygon points={`${base.x - 12},${base.y - 2} ${base.x + 12},${base.y - 2} ${base.x + 16},${top.y + 20} ${base.x - 16},${top.y + 20}`} fill="url(#holoGrad)" opacity={0.24} />
            <ellipse cx={base.x} cy={base.y - 9} rx={14.5} ry={6.2} fill="none" stroke={T.id === 'cyber' ? '#22d3ee' : T.chart2} strokeWidth={1.4} strokeDasharray="4 3" opacity={0.85} />
            <ellipse cx={top.x} cy={top.y + 20.5} rx={16} ry={7} fill={T.deskBodyR} stroke={ink} strokeWidth={1.8} />
          </>
        )}
        <ellipse cx={top.x} cy={top.y + 4} rx={45} ry={19.5} fill={T.deskBodyL} stroke={ink} strokeWidth={2.1} />
        {isFloating ? (
          <ellipse cx={top.x} cy={top.y + 2.2} rx={45} ry={19.5} fill="none" stroke={T.id === 'cyber' ? '#22d3ee' : T.chart2} strokeWidth={1.6} />
        ) : null}
        <ellipse cx={top.x} cy={top.y} rx={45} ry={19.5} fill={T.deskTop} stroke={ink} strokeWidth={2.2} />
        <polygon points={`${top.x - 30},${top.y + 2} ${top.x - 16},${top.y - 5} ${top.x - 9},${top.y - 1} ${top.x - 23},${top.y + 6}`} fill="#cbd5e1" stroke={ink} strokeWidth={1.6} />
        <polygon points={`${top.x - 30},${top.y + 2} ${top.x - 16},${top.y - 5} ${top.x - 18},${top.y - 14} ${top.x - 32},${top.y - 7}`} fill={T.screenBg} stroke={ink} strokeWidth={1.6} />
        <polygon points={`${top.x + 11},${top.y - 1} ${top.x + 25},${top.y - 7} ${top.x + 32},${top.y - 2} ${top.x + 18},${top.y + 4}`} fill="#cbd5e1" stroke={ink} strokeWidth={1.6} />
        <polygon points={`${top.x + 25},${top.y - 7} ${top.x + 32},${top.y - 2} ${top.x + 34},${top.y - 11} ${top.x + 27},${top.y - 16}`} fill={T.screenBg} stroke={ink} strokeWidth={1.6} />
        {T.id === 'cyber' ? (
          propState.holoProjectorMode === 0 ? (
            <>
              <ellipse cx={top.x} cy={top.y - 1} rx={11} ry={5} fill="#22d3ee" opacity={0.4} filter="url(#neonGlow)" />
              <polygon points={`${top.x},${top.y - 24} ${top.x - 11},${top.y - 10} ${top.x},${top.y - 2} ${top.x + 11},${top.y - 10}`} fill="url(#holoGrad)" stroke="#67e8f9" strokeWidth={1.4} />
              <line x1={top.x} y1={top.y - 24} x2={top.x} y2={top.y - 2} stroke="#ffffff" strokeWidth={1} opacity={0.75} />
            </>
          ) : (
            <>
              <ellipse cx={top.x} cy={top.y - 11} rx={14} ry={6} fill="none" stroke="#ec4899" strokeWidth={1.8} filter="url(#neonGlow)" />
              <circle cx={top.x} cy={top.y - 11} r={5.5} fill="#22d3ee" opacity={0.85} filter="url(#neonGlow)" />
            </>
          )
        ) : (
          <>
            <ellipse cx={top.x} cy={top.y - 1.5} rx={8.5} ry={4} fill={T.woodSide} stroke={ink} strokeWidth={1.5} />
            <polygon points={`${top.x - 5},${top.y - 3} ${top.x + 2},${top.y - 9} ${top.x + 7},${top.y - 3} ${top.x},${top.y + 1}`} fill={propState.holoProjectorMode === 0 ? '#ffffff' : T.chart2} stroke={ink} strokeWidth={1.3} />
          </>
        )}
        {drawChair(cFL, true)}
        {drawChair(cFR, true)}
      </g>
    );
  };

  const renderStandingWhiteboard = (wu0: number, wv0: number) => {
    const bp = (uRel: number, zRel: number, vOff: number = 0) =>
      wPt(wu0 + uRel, wv0 + vOff, zRel, center);

    const b0 = bp(2.15, 16);
    const b1 = bp(0.1, 16);
    const t1 = bp(0.1, 56);
    const t0 = bp(2.15, 56);
    const l0 = bp(1.96, 0);
    const l1 = bp(0.28, 0);
    const l0Back = bp(1.96, 0, -0.24);
    const l0Front = bp(1.96, 0, 0.28);
    const l1Back = bp(0.28, 0, -0.24);
    const l1Front = bp(0.28, 0, 0.28);

    const inB0 = bp(2.03, 19.5);
    const inB1 = bp(0.22, 19.5);
    const inT1 = bp(0.22, 52.5);
    const inT0 = bp(2.03, 52.5);

    const trayPts = [bp(1.72, 15.8, 0), bp(0.52, 15.8, 0), bp(0.52, 15.2, 0.1), bp(1.72, 15.2, 0.1)];
    const pen1A = bp(1.52, 16.3, 0.05);
    const pen1B = bp(1.32, 16.3, 0.05);
    const pen2A = bp(1.18, 16.3, 0.05);
    const pen2B = bp(0.98, 16.3, 0.05);

    const boardRectPoly = (
      uA: number,
      uB: number,
      zBot: number,
      zTop: number,
      fillCol: string,
      strokeCol = 'none',
      sw = 1,
    ) => (
      <polygon
        points={pStr([bp(uA, zBot), bp(uB, zBot), bp(uB, zTop), bp(uA, zTop)])}
        fill={fillCol}
        stroke={strokeCol}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
    );

    let chartNode: React.ReactNode;
    if (propState.whiteboardSlide === 0) {
      const pieC = bp(0.62, 41.5);
      const hdrA = bp(1.92, 48.5);
      const hdrB = bp(1.26, 48.5);
      const axisA = bp(1.94, 22.5);
      const axisB = bp(1.12, 22.5);
      const trPts = [bp(0.98, 25), bp(0.78, 30.5), bp(0.58, 28), bp(0.36, 34.5)];
      chartNode = (
        <>
          <line x1={hdrA.x} y1={hdrA.y} x2={hdrB.x} y2={hdrB.y} stroke={ink} strokeWidth={2.2} strokeLinecap="round" opacity={0.45} />
          <line x1={axisA.x} y1={axisA.y} x2={axisB.x} y2={axisB.y} stroke={ink} strokeWidth={1.5} opacity={0.35} />
          {boardRectPoly(1.88, 1.72, 22.5, 34.5, T.chart1, ink, 1.1)}
          {boardRectPoly(1.63, 1.47, 22.5, 41.0, T.chart2, ink, 1.1)}
          {boardRectPoly(1.38, 1.22, 22.5, 45.5, T.chart1, ink, 1.1)}
          <g transform={`translate(${pieC.x}, ${pieC.y}) skewY(-26.565)`}>
            <circle cx={0} cy={0} r={7.5} fill={T.chart2} stroke={ink} strokeWidth={1.4} />
            <path d="M0,0 L0,-7.5 A7.5,7.5 0 0,1 6.8,3.2 Z" fill={T.chart1} stroke={ink} strokeWidth={1.1} />
          </g>
          <polyline points={pStr(trPts)} fill="none" stroke={T.chart3} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    } else if (propState.whiteboardSlide === 1) {
      const g1A = bp(1.92, 24);
      const g1B = bp(0.34, 24);
      const g2A = bp(1.92, 35);
      const g2B = bp(0.34, 35);
      const cPts = [bp(1.88, 27.5), bp(1.42, 36.5), bp(0.95, 33.5), bp(0.4, 47.0)];
      const areaPts = [bp(1.88, 24), ...cPts, bp(0.4, 24)];
      chartNode = (
        <>
          <line x1={g1A.x} y1={g1A.y} x2={g1B.x} y2={g1B.y} stroke={ink} strokeWidth={1.3} opacity={0.28} />
          <line x1={g2A.x} y1={g2A.y} x2={g2B.x} y2={g2B.y} stroke={ink} strokeWidth={1.1} strokeDasharray="3 3" opacity={0.24} />
          <polygon points={pStr(areaPts)} fill={T.chart2} opacity={0.22} />
          <polyline points={pStr(cPts)} fill="none" stroke={T.chart1} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          {cPts.map((p, idx) => (
            <circle key={idx} cx={p.x} cy={p.y} r={2.8} fill={idx % 2 ? T.chart2 : T.chart1} stroke={ink} strokeWidth={1.2} />
          ))}
        </>
      );
    } else {
      const ms = bp(0.42, 26.5);
      chartNode = (
        <>
          {[1.88, 1.38, 0.88, 0.38].map((uCol) => {
            const topP = bp(uCol, 49.5);
            const botP = bp(uCol, 22.5);
            return (
              <line key={uCol} x1={topP.x} y1={topP.y} x2={botP.x} y2={botP.y} stroke={ink} strokeWidth={1.1} strokeDasharray="2.5 2.5" opacity={0.25} />
            );
          })}
          {boardRectPoly(1.88, 1.18, 42.0, 47.2, T.chart2, ink, 1.2)}
          {boardRectPoly(1.5, 0.65, 33.0, 38.2, T.chart1, ink, 1.2)}
          {boardRectPoly(1.06, 0.46, 24.0, 29.2, T.chart3, ink, 1.2)}
          <circle cx={ms.x} cy={ms.y} r={3.2} fill="#10b981" stroke={ink} strokeWidth={1.2} />
        </>
      );
    }

    const signPts = [bp(2.12, 57.5), bp(1.18, 57.5), bp(1.18, 69.0), bp(2.12, 69.0)];
    const signCenter = bp(1.65, 63.2);

    return (
      <g
        className="iso-prop"
        data-prop="whiteboard"
        data-room={roomAttr}
        data-sub="board"
        filter="url(#softDrop)"
        {...makeEvents('whiteboard', '📊 Standing Pitch Whiteboard · Click to cycle slides & co-present', 'board')}
      >
        <line x1={l0Back.x} y1={l0Back.y} x2={l0Front.x} y2={l0Front.y} stroke={ink} strokeWidth={2.8} strokeLinecap="round" />
        <line x1={l1Back.x} y1={l1Back.y} x2={l1Front.x} y2={l1Front.y} stroke={ink} strokeWidth={2.8} strokeLinecap="round" />
        <line x1={l0.x} y1={l0.y} x2={bp(1.96, 16).x} y2={bp(1.96, 16).y} stroke={ink} strokeWidth={3} />
        <line x1={l1.x} y1={l1.y} x2={bp(0.28, 16).x} y2={bp(0.28, 16).y} stroke={ink} strokeWidth={3} />
        <polygon points={pStr([b0, b1, t1, t0])} fill={T.deskBodyL} stroke={ink} strokeWidth={2.6} strokeLinejoin="round" />
        <polygon points={pStr([inB0, inB1, inT1, inT0])} fill={T.screenBg} stroke={ink} strokeWidth={1.8} strokeLinejoin="round" />
        {chartNode}
        <polygon points={pStr(trayPts)} fill={T.deskTop} stroke={ink} strokeWidth={1.6} strokeLinejoin="round" />
        <line x1={pen1A.x} y1={pen1A.y} x2={pen1B.x} y2={pen1B.y} stroke={T.chart1} strokeWidth={2.2} strokeLinecap="round" />
        <line x1={pen2A.x} y1={pen2A.y} x2={pen2B.x} y2={pen2B.y} stroke={T.chart2} strokeWidth={2.2} strokeLinecap="round" />
        {T.id === 'cyber' ? (
          <>
            <polygon points={pStr(signPts)} fill="#241e42" stroke="#f43f8a" strokeWidth={2} strokeLinejoin="round" filter="url(#neonGlow)" />
            <g transform={`translate(${signCenter.x}, ${signCenter.y}) skewY(-26.565)`}>
              <text x={0} y={3.2} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#f43f8a">
                NEUET
              </text>
            </g>
          </>
        ) : null}
      </g>
    );
  };

  const renderCoffeeCart = (cu0: number, cv0: number) => {
    const wheelPt = wPt(cu0 + 1.02, cv0 + 1.15, 3, center);
    const brewHeadPt = wPt(cu0 + 0.63, cv0 + 0.46, 27.5, center);
    const shotCupPt = wPt(cu0 + 0.68, cv0 + 0.48, 20.0, center);
    const pastry1Pt = wPt(cu0 + 0.44, cv0 + 1.24, 22.0, center);
    const pastry2Pt = wPt(cu0 + 0.44, cv0 + 1.48, 22.0, center);
    const mugMainPt = wPt(cu0 + 0.85, cv0 + 0.86, 19.8, center);
    const mugSubPt = wPt(cu0 + 0.85, cv0 + 1.3, 19.8, center);

    return (
      <g
        className="iso-prop"
        data-prop="coffee_cart"
        data-room={roomAttr}
        data-sub="coffee"
        filter="url(#softDrop)"
        {...makeEvents('coffee_cart', '☕ Rolling Espresso Cart · Click to brew & gather for coffee', 'coffee')}
      >
        <IsoBox u={cu0} v={cv0} z={2} du={0.98} dv={1.45} dz={15} cols={{ top: T.woodTop, left: T.deskBodyL, right: T.woodSide }} T={T} center={center} />
        <circle cx={wheelPt.x} cy={wheelPt.y} r={9.5} fill="#334155" stroke={ink} strokeWidth={2.2} />
        <circle cx={wheelPt.x} cy={wheelPt.y} r={3.2} fill="#cbd5e1" stroke={ink} strokeWidth={1.4} />
        <IsoBox u={cu0 - 0.06} v={cv0 - 0.06} z={17} du={1.12} dv={1.82} dz={2.5} cols={{ top: T.woodTop, left: T.woodSide, right: T.woodDark }} T={T} center={center} />
        <IsoBox u={cu0 + 0.06} v={cv0 + 0.1} z={19.5} du={0.56} dv={0.78} dz={13.5} cols={{ top: '#64748b', left: '#475569', right: '#334155' }} T={T} center={center} neonEdge={T.id === 'cyber' ? '#a855f7' : null} />
        <circle cx={brewHeadPt.x - 4} cy={brewHeadPt.y - 2} r={2.3} fill="#e2e8f0" stroke={ink} strokeWidth={1.2} />
        <line x1={brewHeadPt.x + 1} y1={brewHeadPt.y} x2={brewHeadPt.x + 6} y2={brewHeadPt.y + 2} stroke={ink} strokeWidth={2} strokeLinecap="round" />
        <IsoCoffeeMug pt={shotCupPt} bodyCol="#ffffff" T={T} saucer={false} scale={0.72} />
        <IsoBox
          u={cu0 + 0.14}
          v={cv0 + 1.06}
          z={19.5}
          du={0.54}
          dv={0.6}
          dz={11}
          cols={{
            top: 'rgba(226,232,240,0.68)',
            left: 'rgba(203,213,225,0.52)',
            right: 'rgba(148,163,184,0.55)',
          }}
          T={T}
          center={center}
        />
        <ellipse cx={pastry1Pt.x} cy={pastry1Pt.y} rx={4.2} ry={2.6} fill="#f59e0b" stroke={ink} strokeWidth={1.2} />
        <ellipse cx={pastry2Pt.x} cy={pastry2Pt.y} rx={4.0} ry={2.5} fill={T.chart1} stroke={ink} strokeWidth={1.2} />
        <IsoCoffeeMug pt={mugMainPt} bodyCol="#ffffff" T={T} saucer={true} steaming={propState.coffeeSteaming} scale={1.02} />
        <IsoCoffeeMug pt={mugSubPt} bodyCol={T.id === 'cyber' ? '#38bdf8' : T.sofaAlt} T={T} saucer={true} steaming={false} scale={0.92} />
      </g>
    );
  };

  const renderSnackShelf = (su0: number, sv0: number) => {
    const s1 = wPt(su0 + 0.45, sv0 + 0.35, 28, center);
    const s2 = wPt(su0 + 0.45, sv0 + 0.65, 19, center);
    const s3 = wPt(su0 + 0.45, sv0 + 0.45, 10, center);
    return (
      <g
        className="iso-prop"
        data-prop="snack_shelf"
        data-room={roomAttr}
        data-sub="snack"
        filter="url(#softDrop)"
        {...makeEvents('snack_shelf', '🍿 Office Snack Rack · Click to grab treats', 'snack')}
      >
        <IsoBox u={su0} v={sv0} z={0} du={0.68} dv={1.15} dz={38} cols={{ top: T.woodTop, left: T.woodSide, right: T.woodDark }} T={T} center={center} />
        <rect x={s1.x - 8} y={s1.y - 6} width={7} height={8} rx={1.5} fill={T.chart2} stroke={ink} strokeWidth={1.3} />
        <rect x={s1.x + 2} y={s1.y - 4} width={7} height={8} rx={1.5} fill={T.chart3} stroke={ink} strokeWidth={1.3} />
        <rect x={s2.x - 9} y={s2.y - 5} width={8} height={8} rx={1.5} fill="#facc15" stroke={ink} strokeWidth={1.3} />
        <rect x={s2.x + 2} y={s2.y - 3} width={7} height={8} rx={1.5} fill={T.chart1} stroke={ink} strokeWidth={1.3} />
        <rect x={s3.x - 7} y={s3.y - 5} width={14} height={7} rx={1.5} fill="#93c5fd" stroke={ink} strokeWidth={1.3} />
      </g>
    );
  };

  const renderArcadeOrVending = (au0: number, av0: number) => {
    const scrCols = ['#22d3ee', '#f43f8a', '#facc15'];
    const curGlow = scrCols[propState.arcadeScreen % scrCols.length];

    if (T.id === 'cyber') {
      const scr = wPt(au0 + 0.65, av0 + 0.55, 25, center);
      const marquee = wPt(au0 + 0.62, av0 + 0.55, 39.5, center);
      return (
        <g
          className="iso-prop"
          data-prop="arcade"
          data-room={roomAttr}
          data-sub="arcade"
          filter="url(#softDrop)"
          {...makeEvents('arcade', '🕹️ NEUET Retro Arcade · Click to play co-op & switch stage', 'arcade')}
        >
          <IsoBox u={au0} v={av0} z={0} du={0.9} dv={1.1} dz={20} cols={{ top: '#352f5c', left: '#262145', right: '#1b1733' }} T={T} center={center} neonEdge="#22d3ee" />
          <IsoBox u={au0} v={av0} z={20} du={0.62} dv={1.1} dz={23} cols={{ top: '#463885', left: '#2e2654', right: '#1e1938' }} T={T} center={center} neonEdge="#ec4899" />
          <ellipse cx={scr.x} cy={scr.y} rx={9.5} ry={6.2} fill={curGlow} opacity={0.8} filter="url(#neonGlow)" />
          <circle cx={scr.x + 6} cy={scr.y + 10} r={2.2} fill="#f43f8a" />
          <circle cx={scr.x + 11} cy={scr.y + 12} r={2.2} fill="#22d3ee" />
          <g transform={`translate(${marquee.x}, ${marquee.y}) skewY(26.565)`}>
            <text x={0} y={2.5} textAnchor="middle" fontSize={7.5} fontWeight={800} fill="#f43f8a">
              NEUET
            </text>
          </g>
        </g>
      );
    }

    const win = wPt(au0 + 0.85, av0 + 0.52, 25, center);
    return (
      <g
        className="iso-prop"
        data-prop="arcade"
        data-room={roomAttr}
        data-sub="arcade"
        filter="url(#softDrop)"
        {...makeEvents('arcade', '🥤 Drink Vending Machine · Click to dispense chilled soda', 'arcade')}
      >
        <IsoBox u={au0} v={av0} z={0} du={0.88} dv={1.18} dz={43} cols={{ top: T.deskBodyL, left: T.deskBodyL, right: T.deskBodyR }} T={T} center={center} />
        <polygon
          points={pStr([
            wPt(au0 + 0.89, av0 + 0.14, 15, center),
            wPt(au0 + 0.89, av0 + 0.84, 15, center),
            wPt(au0 + 0.89, av0 + 0.84, 38, center),
            wPt(au0 + 0.89, av0 + 0.14, 38, center),
          ])}
          fill="#fef9c3"
          stroke={ink}
          strokeWidth={1.8}
        />
        <circle cx={win.x - 3} cy={win.y - 5} r={3.2} fill={T.chart1} />
        <circle cx={win.x + 4} cy={win.y - 2} r={3.2} fill={T.chart2} />
        <circle cx={win.x - 2} cy={win.y + 4} r={3.2} fill={curGlow} />
      </g>
    );
  };

  const renderFloorLamp = (lu: number, lv: number) => {
    const p = wPt(lu, lv, 0, center);
    return (
      <g
        className="iso-prop"
        data-prop="lamp"
        {...makeEvents('lamp', '💡 Ambient Floor Lamp · Click to toggle warm/neon glow')}
      >
        <circle cx={p.x} cy={p.y - 55} r={28} fill="url(#lampAura)" />
        <ellipse cx={p.x} cy={p.y} rx={11} ry={5} fill={T.woodSide} stroke={ink} strokeWidth={2} />
        <line x1={p.x} y1={p.y - 2} x2={p.x} y2={p.y - 47} stroke={ink} strokeWidth={2.6} />
        <path
          d={`M${p.x - 13},${p.y - 43} L${p.x - 9},${p.y - 65} C${p.x - 4},${p.y - 69} ${p.x + 4},${p.y - 69} ${p.x + 9},${p.y - 65} L${p.x + 13},${p.y - 43} C${p.x + 5},${p.y - 39} ${p.x - 5},${p.y - 39} ${p.x - 13},${p.y - 43} Z`}
          fill={propState.lampOn ? T.lampShade : '#94a3b8'}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
      </g>
    );
  };

  const renderSnakePlant = (pu: number, pv: number) => {
    const p = wPt(pu, pv, 0, center);
    return (
      <g
        className="iso-prop"
        data-prop="plant"
        transform={`translate(${p.x}, ${p.y})`}
        {...makeEvents('plant', '🌿 Potted Snake Plant · Click to water & bloom')}
      >
        <ellipse cx={0} cy={3} rx={16} ry={7} fill="rgba(15,23,42,0.16)" />
        <path d="M-12,-22 L-9,2 C-4,5 4,5 9,2 L12,-22 Z" fill={T.deskBodyL} stroke={ink} strokeWidth={2} />
        <ellipse cx={0} cy={-22} rx={12} ry={5} fill={T.woodDark} stroke={ink} strokeWidth={1.9} />
        {T.id === 'cyber' ? (
          <ellipse cx={0} cy={-14} rx={11} ry={4} fill="none" stroke="#ec4899" strokeWidth={1.5} />
        ) : null}
        <path d="M0,-23 C-6,-44 -20,-52 -23,-44 C-14,-38 -7,-31 -2,-23 Z" fill="#22c55e" stroke={ink} strokeWidth={1.8} />
        <path d="M0,-23 C-4,-50 -7,-68 0,-73 C5,-62 4,-42 1,-23 Z" fill="#4ade80" stroke={ink} strokeWidth={1.8} />
        <path d="M2,-23 C9,-48 22,-54 24,-46 C16,-40 9,-32 3,-23 Z" fill="#16a34a" stroke={ink} strokeWidth={1.8} />
        {propState.plantBloomed ? (
          <>
            <circle cx={-6} cy={-54} r={4} fill="#f472b6" stroke={ink} strokeWidth={1.3} />
            <circle cx={8} cy={-48} r={3.6} fill="#facc15" stroke={ink} strokeWidth={1.3} />
          </>
        ) : null}
      </g>
    );
  };

  const renderHangingPothos = (hu: number, hv: number) => {
    const p = wPt(hu, hv, 38, center);
    const leaves: Array<[number, number]> = [
      [-9, 26],
      [-3, 34],
      [5, 30],
      [10, 38],
      [-6, 44],
      [2, 48],
    ];
    return (
      <g
        className="iso-prop"
        data-prop="plant"
        transform={`translate(${p.x}, ${p.y})`}
        onClick={onPropClick ? (ev) => onPropClick('plant', ev) : undefined}
      >
        <line x1={-7} y1={18} x2={0} y2={0} stroke={ink} strokeWidth={1.5} />
        <line x1={7} y1={18} x2={0} y2={0} stroke={ink} strokeWidth={1.5} />
        <ellipse cx={0} cy={21} rx={10.5} ry={7} fill={T.woodSide} stroke={ink} strokeWidth={1.9} />
        {leaves.map(([lx, ly], idx) => (
          <ellipse
            key={idx}
            cx={lx}
            cy={ly}
            rx={4.8}
            ry={3.2}
            transform={`rotate(${idx % 2 ? 24 : -24} ${lx} ${ly})`}
            fill={idx % 2 ? '#4ade80' : '#22c55e'}
            stroke={ink}
            strokeWidth={1.4}
          />
        ))}
      </g>
    );
  };

  const renderUnpackingBoxesAndBin = (bu0: number, bv0: number) => {
    const binPt = wPt(bu0 + 0.55, bv0 + 1.85, 0, center);
    const boxColL = T.id === 'cyber' ? '#352f54' : '#cfa06b';
    const boxColR = T.id === 'cyber' ? '#241f3d' : '#b0824f';
    const boxTop = propState.boxesUnpacked
      ? '#f8fafc'
      : T.id === 'cyber'
        ? '#4b446e'
        : '#e0b684';
    return (
      <g
        className="iso-prop"
        data-prop="boxes"
        filter="url(#softDrop)"
        {...makeEvents('boxes', '📦 Supply Parcels & Paper Bin · Click to unpack / seal hardware boxes')}
      >
        <IsoBox
          u={bu0}
          v={bv0}
          z={0}
          du={0.85}
          dv={0.85}
          dz={16}
          cols={{ top: T.id === 'cyber' ? '#4b446e' : '#e0b684', left: boxColL, right: boxColR }}
          T={T}
          center={center}
        />
        <IsoBox
          u={bu0 + 0.92}
          v={bv0 + 0.25}
          z={0}
          du={0.82}
          dv={0.82}
          dz={14}
          cols={{ top: boxTop, left: boxColL, right: boxColR }}
          T={T}
          center={center}
        />
        <g transform={`translate(${binPt.x}, ${binPt.y})`}>
          <path d="M-10,-20 L-7,2 C-3,5 3,5 7,2 L10,-20 Z" fill={T.deskBodyL} stroke={ink} strokeWidth={1.9} />
          <ellipse cx={0} cy={-20} rx={10} ry={4.5} fill={T.deskBodyR} stroke={ink} strokeWidth={1.8} />
          <circle cx={-3} cy={-21} r={3.2} fill="#f8fafc" stroke={ink} strokeWidth={1.1} />
          <circle cx={3} cy={-20} r={3} fill="#e2e8f0" stroke={ink} strokeWidth={1.1} />
        </g>
      </g>
    );
  };

  const renderFringedRug = (ruU: number, ruV: number) => {
    const r00 = wPt(ruU, ruV, 0.3, center);
    const r01 = wPt(ruU, ruV + 1.65, 0.3, center);
    const r11 = wPt(ruU + 1.25, ruV + 1.65, 0.3, center);
    const r10 = wPt(ruU + 1.25, ruV, 0.3, center);
    return (
      <g>
        <polygon
          points={pStr([r00, r01, r11, r10])}
          fill={T.id === 'cyber' ? '#3b336a' : '#f0b67f'}
          stroke={T.id === 'cyber' ? '#ec4899' : ink}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </g>
    );
  };

  if (kind === 'cmd') {
    items.push({
      key: `${rk}_cmd_desk`,
      depth: u0 + 1.1 + (v0 + 1.1),
      node: renderCommandDesk(u0 + 0.58, v0 + 0.58, `${rk}_cmd`),
    });
    items.push({
      key: `${rk}_plant`,
      depth: u0 + 4.55 + (v0 + 0.72),
      node: renderSnakePlant(u0 + 4.55, v0 + 0.72),
    });
  } else if (kind === 'collab') {
    items.push({
      key: `${rk}_col1`,
      depth: u0 + 1.0 + (v0 + 1.2),
      node: renderStandardDesk(u0 + 0.62, v0 + 0.68, true, 'collab_desk', `${rk}_col1`, 'col1'),
    });
    items.push({
      key: `${rk}_col2`,
      depth: u0 + 3.55 + (v0 + 1.2),
      node: renderStandardDesk(u0 + 3.18, v0 + 0.68, false, 'collab_desk', `${rk}_col2`, 'col2'),
    });
    items.push({
      key: `${rk}_plant`,
      depth: u0 + 0.72 + (v0 + 4.6),
      node: renderSnakePlant(u0 + 0.72, v0 + 4.6),
    });
  } else if (kind === 'pitch') {
    items.push({
      key: `${rk}_board`,
      depth: u0 + 1.75 + (v0 + 0.68),
      node: renderStandingWhiteboard(u0 + 0.68, v0 + 0.68),
    });
    if (isMiniPreview || !hasRoom(allRooms, ru - 1, rv)) {
      items.push({
        key: `${rk}_pothos`,
        depth: u0 + 0.25 + (v0 + 4.4),
        node: renderHangingPothos(u0 + 0.24, v0 + 4.4),
      });
    }
    items.push({
      key: `${rk}_holo`,
      depth: u0 + 3.35 + (v0 + 3.35),
      node: renderRoundMeetingTable(u0 + 3.35, v0 + 3.35),
    });
  } else if (kind === 'lounge') {
    items.push(
      ...buildCalibratedSofaItems(
        rk,
        u0 + 0.55,
        v0 + 0.68,
        T,
        center,
        propState,
        {
          facing: 'SW',
          isWide: true,
          useAlt: false,
          splitForeground: !isMiniPreview,
          roomRu: !isMiniPreview ? ru : undefined,
          roomRv: !isMiniPreview ? rv : undefined,
          subKey: 'lounge_sofa',
        },
        onPropClick,
        onHoverTip,
        onHideTip,
      ),
    );
    items.push({
      key: `${rk}_coffee`,
      depth: u0 + 1.05 + (v0 + 4.25),
      node: renderCoffeeCart(u0 + 0.62, v0 + 3.55),
    });
    items.push({
      key: `${rk}_lamp`,
      depth: u0 + 4.65 + (v0 + 0.78),
      node: renderFloorLamp(u0 + 4.65, v0 + 0.78),
    });
  } else if (kind === 'maker') {
    items.push({
      key: `${rk}_snack`,
      depth: u0 + 0.85 + (v0 + 1.25),
      node: renderSnackShelf(u0 + 0.52, v0 + 0.78),
    });
    items.push({
      key: `${rk}_arcade`,
      depth: u0 + 0.95 + (v0 + 3.05),
      node: renderArcadeOrVending(u0 + 0.52, v0 + 2.45),
    });
    items.push({
      key: `${rk}_boxes`,
      depth: u0 + 3.85 + (v0 + 3.55),
      node: renderUnpackingBoxesAndBin(u0 + 3.35, v0 + 2.95),
    });
    items.push({
      key: `${rk}_plant`,
      depth: u0 + 0.72 + (v0 + 4.65),
      node: renderSnakePlant(u0 + 0.72, v0 + 4.65),
    });
  } else if (kind === 'focus') {
    items.push({
      key: `${rk}_rug`,
      depth: (ru + rv) * ROOM_S + 0.05,
      node: renderFringedRug(u0 + 2.85, v0 + 2.55),
    });
    items.push({
      key: `${rk}_exec_desk`,
      depth: u0 + 1.15 + (v0 + 1.45),
      node: renderStandardDesk(u0 + 0.68, v0 + 0.75, false, 'exec_desk', `${rk}_exec`, 'exec'),
    });
    items.push(
      ...buildCalibratedSofaItems(
        `${rk}_chair`,
        u0 + 0.65,
        v0 + 3.65,
        T,
        center,
        propState,
        {
          facing: 'SW',
          isWide: false,
          useAlt: true,
          splitForeground: !isMiniPreview,
          roomRu: !isMiniPreview ? ru : undefined,
          roomRv: !isMiniPreview ? rv : undefined,
          subKey: 'focus_chair',
        },
        onPropClick,
        onHoverTip,
        onHideTip,
      ),
    );
    items.push({
      key: `${rk}_lamp`,
      depth: u0 + 4.55 + (v0 + 0.78),
      node: renderFloorLamp(u0 + 4.55, v0 + 0.78),
    });
  }

  return items;
}

export const RoomMiniPreviewSvg: React.FC<{
  kindId: RoomKind;
  T: ThemePalette;
  propState: PropInteractionState;
  agentLoadouts: Record<AgentId, AgentLoadout>;
}> = ({ kindId, T, propState, agentLoadouts }) => {
  const miniCenter: CenterUV = { cu: ROOM_S * 0.5, cv: ROOM_S * 0.5 };
  const f00 = wPt(0, 0, 0, miniCenter);
  const f01 = wPt(0, ROOM_S, 0, miniCenter);
  const f11 = wPt(ROOM_S, ROOM_S, 0, miniCenter);
  const f10 = wPt(ROOM_S, 0, 0, miniCenter);
  const b10 = wPt(ROOM_S, 0, -SLAB_H, miniCenter);
  const b11 = wPt(ROOM_S, ROOM_S, -SLAB_H, miniCenter);
  const b01 = wPt(0, ROOM_S, -SLAB_H, miniCenter);

  const nwIn = [
    wPt(0, 0, 0, miniCenter),
    wPt(ROOM_S, 0, 0, miniCenter),
    wPt(ROOM_S, 0, WALL_H, miniCenter),
    wPt(0, 0, WALL_H, miniCenter),
  ];
  const neIn = [
    wPt(0, 0, 0, miniCenter),
    wPt(0, ROOM_S, 0, miniCenter),
    wPt(0, ROOM_S, WALL_H, miniCenter),
    wPt(0, 0, WALL_H, miniCenter),
  ];
  const capL = [
    wPt(-WALL_T, -WALL_T, WALL_H, miniCenter),
    wPt(-WALL_T, 0, WALL_H, miniCenter),
    wPt(ROOM_S, 0, WALL_H, miniCenter),
    wPt(ROOM_S, -WALL_T, WALL_H, miniCenter),
  ];
  const capR = [
    wPt(-WALL_T, -WALL_T, WALL_H, miniCenter),
    wPt(0, -WALL_T, WALL_H, miniCenter),
    wPt(0, ROOM_S, WALL_H, miniCenter),
    wPt(-WALL_T, ROOM_S, WALL_H, miniCenter),
  ];
  const sL1 = wPt(ROOM_S - 0.12, 0.02, WALL_H - 6, miniCenter);
  const sL2 = wPt(0.12, 0.02, WALL_H - 6, miniCenter);
  const sR1 = wPt(0.02, 0.12, WALL_H - 6, miniCenter);
  const sR2 = wPt(0.02, ROOM_S - 0.12, WALL_H - 6, miniCenter);

  const roomObj: RoomModuleInstance = { ru: 0, rv: 0, kind: kindId };
  const miniQueue = buildRoomFurnitureEntries(
    roomObj,
    [roomObj],
    T,
    miniCenter,
    propState,
    new Map(),
    agentLoadouts,
    true,
  );
  miniQueue.sort((a, b) => a.depth - b.depth);

  return (
    <svg viewBox="-200 -142 400 250" className="w-full h-24 pointer-events-none">
      <polygon points={pStr([f10, f11, b11, b10])} fill={T.wallOuter} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr([f11, f01, b01, b11])} fill={T.wallNE} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr([f00, f01, f11, f10])} fill={T.floorMain} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      {[1, 2, 3, 4].map((g) => {
        const step = (ROOM_S / 5) * g;
        const a1 = wPt(step, 0, 0, miniCenter);
        const a2 = wPt(step, ROOM_S, 0, miniCenter);
        const b1 = wPt(0, step, 0, miniCenter);
        const b2 = wPt(ROOM_S, step, 0, miniCenter);
        return (
          <React.Fragment key={g}>
            <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke={T.floorGrid} strokeWidth={1} />
            <line x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke={T.floorGrid} strokeWidth={1} />
          </React.Fragment>
        );
      })}
      <polygon points={pStr(nwIn)} fill={T.wallNW} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr(neIn)} fill={T.wallNE} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <line x1={sL1.x} y1={sL1.y} x2={sL2.x} y2={sL2.y} stroke={T.trimStrip} strokeWidth={2.6} strokeLinecap="round" />
      <line x1={sR1.x} y1={sR1.y} x2={sR2.x} y2={sR2.y} stroke={T.trimStrip} strokeWidth={2.6} strokeLinecap="round" />
      <polygon points={pStr(capL)} fill={T.wallCap} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr(capR)} fill={T.wallCap} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      {miniQueue.map((it) => (
        <React.Fragment key={it.key}>{it.node}</React.Fragment>
      ))}
    </svg>
  );
};
