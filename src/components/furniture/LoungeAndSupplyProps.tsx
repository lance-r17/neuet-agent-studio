import React from 'react';
import { pStr, wPt } from '../../engine/isometric';
import type { CenterUV, ThemePalette } from '../../engine/types';
import { IsoBox, IsoCoffeeMug } from '../stage/IsoPrimitives';
import type { PropEventHandlers } from './types';

export const CoffeeCart: React.FC<{
  u0: number;
  v0: number;
  T: ThemePalette;
  center: CenterUV;
  coffeeSteaming: boolean;
  roomAttr?: string;
  events: PropEventHandlers;
}> = ({ u0: cu0, v0: cv0, T, center, coffeeSteaming, roomAttr, events }) => {
  const ink = T.ink;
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
      {...events}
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
      <IsoCoffeeMug pt={mugMainPt} bodyCol="#ffffff" T={T} saucer={true} steaming={coffeeSteaming} scale={1.02} />
      <IsoCoffeeMug pt={mugSubPt} bodyCol={T.id === 'cyber' ? '#38bdf8' : T.sofaAlt} T={T} saucer={true} steaming={false} scale={0.92} />
    </g>
  );
};

export const SnackShelf: React.FC<{
  u0: number;
  v0: number;
  T: ThemePalette;
  center: CenterUV;
  roomAttr?: string;
  events: PropEventHandlers;
}> = ({ u0: su0, v0: sv0, T, center, roomAttr, events }) => {
  const ink = T.ink;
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
      {...events}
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

export const ArcadeOrVending: React.FC<{
  u0: number;
  v0: number;
  T: ThemePalette;
  center: CenterUV;
  arcadeScreen: number;
  roomAttr?: string;
  events: PropEventHandlers;
}> = ({ u0: au0, v0: av0, T, center, arcadeScreen, roomAttr, events }) => {
  const ink = T.ink;
  const scrCols = ['#22d3ee', '#f43f8a', '#facc15'];
  const curGlow = scrCols[arcadeScreen % scrCols.length];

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
        {...events}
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
      {...events}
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

export const UnpackingBoxesAndBin: React.FC<{
  u0: number;
  v0: number;
  T: ThemePalette;
  center: CenterUV;
  boxesUnpacked: boolean;
  events: PropEventHandlers;
}> = ({ u0: bu0, v0: bv0, T, center, boxesUnpacked, events }) => {
  const ink = T.ink;
  const binPt = wPt(bu0 + 0.55, bv0 + 1.85, 0, center);
  const boxColL = T.id === 'cyber' ? '#352f54' : '#cfa06b';
  const boxColR = T.id === 'cyber' ? '#241f3d' : '#b0824f';
  const boxTop = boxesUnpacked ? '#f8fafc' : T.id === 'cyber' ? '#4b446e' : '#e0b684';
  return (
    <g className="iso-prop" data-prop="boxes" filter="url(#softDrop)" {...events}>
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
