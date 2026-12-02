import React from 'react';
import { pStr, wPt } from '../../engine/isometric';
import type { CenterUV, HoloConsensusState, Point2D, ThemePalette } from '../../engine/types';
import { HoloConsensusOverlay, WhiteboardLiveRagBadge } from '../stage/SpatialLoopOverlays';
import type { PropEventHandlers } from './types';

export interface RoundMeetingTableProps {
  cu: number;
  cv: number;
  T: ThemePalette;
  center: CenterUV;
  holoTableMode: 'floating' | 'pillar';
  holoProjectorMode: number;
  consensus?: HoloConsensusState | null;
  roomAttr?: string;
  events: PropEventHandlers;
}

export const RoundMeetingTable: React.FC<RoundMeetingTableProps> = ({
  cu,
  cv,
  T,
  center,
  holoTableMode,
  holoProjectorMode,
  consensus,
  roomAttr,
  events,
}) => {
  const ink = T.ink;
  const isFloating = holoTableMode === 'floating';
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
      {...events}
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
      {consensus && consensus.memberCount > 0 ? (
        <HoloConsensusOverlay consensus={consensus} T={T} cx={top.x} cy={top.y} />
      ) : T.id === 'cyber' ? (
        holoProjectorMode === 0 ? (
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
          <polygon points={`${top.x - 5},${top.y - 3} ${top.x + 2},${top.y - 9} ${top.x + 7},${top.y - 3} ${top.x},${top.y + 1}`} fill={holoProjectorMode === 0 ? '#ffffff' : T.chart2} stroke={ink} strokeWidth={1.3} />
        </>
      )}
      {drawChair(cFL, true)}
      {drawChair(cFR, true)}
    </g>
  );
};

export interface StandingWhiteboardProps {
  u0: number;
  v0: number;
  T: ThemePalette;
  center: CenterUV;
  whiteboardSlide: number;
  liveRagActive?: boolean;
  roomAttr?: string;
  events: PropEventHandlers;
}

export const StandingWhiteboard: React.FC<StandingWhiteboardProps> = ({
  u0: wu0,
  v0: wv0,
  T,
  center,
  whiteboardSlide,
  liveRagActive = false,
  roomAttr,
  events,
}) => {
  const ink = T.ink;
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
  if (whiteboardSlide === 0) {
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
  } else if (whiteboardSlide === 1) {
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
  const liveRagAnchor = wPt(wu0 + (T.id === 'cyber' ? 0.52 : 1.72), wv0, 66, center);

  return (
    <g
      className="iso-prop"
      data-prop="whiteboard"
      data-room={roomAttr}
      data-sub="board"
      data-live-rag={liveRagActive ? 'true' : 'false'}
      filter="url(#softDrop)"
      {...events}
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
      <WhiteboardLiveRagBadge
        active={liveRagActive}
        T={T}
        x={liveRagAnchor.x}
        y={liveRagAnchor.y}
      />
    </g>
  );
};
