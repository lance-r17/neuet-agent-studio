import React from 'react';
import { pStr, wPt } from '../../engine/isometric';
import { deriveDeskDockingState } from '../../engine/spatialLoops';
import type {
  AgentLoadout,
  AgentRuntimeState,
  CenterUV,
  PropKey,
  ThemePalette,
} from '../../engine/types';
import { DeskTerritoryTotems, IsoBox, IsoCoffeeMug } from '../stage/IsoPrimitives';
import { DeskScreenOverlay, DeskSideDockRig } from '../stage/SpatialLoopOverlays';
import type { PropEventHandlers } from './types';

export interface CommandDeskProps {
  u0: number;
  v0: number;
  T: ThemePalette;
  center: CenterUV;
  cmdScreenSlide: number;
  occupantAg: AgentRuntimeState | null;
  occupantLoadout: AgentLoadout | null;
  roomAttr?: string;
  events: PropEventHandlers;
}

export const CommandDesk: React.FC<CommandDeskProps> = ({
  u0: du0,
  v0: dv0,
  T,
  center,
  cmdScreenSlide,
  occupantAg,
  occupantLoadout,
  roomAttr,
  events,
}) => {
  const ink = T.ink;
  const pipe = T.id === 'cyber' ? '#22d3ee' : null;
  const cL1 = wPt(du0 + 1.85, dv0 + 0.02, 16, center);
  const cL2 = wPt(du0 + 2.05, dv0 + 0.25, 4, center);
  const cR1 = wPt(du0 + 0.02, dv0 + 1.85, 16, center);
  const cR2 = wPt(du0 + 0.25, dv0 + 2.05, 4, center);
  const chairPt = wPt(du0 + 1.52, dv0 + 1.52, 0, center);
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
  const docking = deriveDeskDockingState(occupantLoadout, cmdScreenSlide, false);

  let screenContent: React.ReactNode;
  if (cmdScreenSlide === 0) {
    screenContent = (
      <>
        <line x1={mc.x - 7} y1={mc.y + 2} x2={mc.x + 7} y2={mc.y - 2} stroke={T.chart1} strokeWidth={2.4} strokeLinecap="round" />
        <line x1={mc.x - 6} y1={mc.y + 6} x2={mc.x + 4} y2={mc.y + 3} stroke={T.chart2} strokeWidth={2.4} strokeLinecap="round" />
        <polyline points={`${mlc.x - 9},${mlc.y + 6} ${mlc.x - 2},${mlc.y - 2} ${mlc.x + 7},${mlc.y - 5}`} fill="none" stroke={T.chart2} strokeWidth={2} />
        <circle cx={mrc.x} cy={mrc.y} r={5.5} fill="none" stroke={T.chart1} strokeWidth={2.2} />
      </>
    );
  } else if (cmdScreenSlide === 1) {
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
      data-screen-mode={docking.screenMode}
      data-side-dock={docking.sideDock}
      data-prop-slide={cmdScreenSlide}
      filter="url(#softDrop)"
      {...events}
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
      {docking.screenMode === 'standby' ? screenContent : null}
      <DeskScreenOverlay
        docking={docking}
        layout="command"
        T={T}
        x={mc.x}
        y={mc.y}
      />
      <polygon points={`${kbPt.x - 11},${kbPt.y} ${kbPt.x},${kbPt.y - 5} ${kbPt.x + 11},${kbPt.y} ${kbPt.x},${kbPt.y + 5}`} fill="#cbd5e1" stroke={ink} strokeWidth={1.6} />
      <DeskSideDockRig
        sideDock={docking.sideDock}
        T={T}
        x={bagFloorPt.x}
        y={bagFloorPt.y}
        cableSide="left"
      />
      {occupantAg ? (
        <DeskTerritoryTotems
          occupantAg={occupantAg}
          loadout={occupantLoadout}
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

export interface StandardDeskProps {
  u0: number;
  v0: number;
  isDouble: boolean;
  propKey: PropKey;
  subKey: string;
  T: ThemePalette;
  center: CenterUV;
  execApprovedSeal: boolean;
  occupantAg: AgentRuntimeState | null;
  occupantLoadout: AgentLoadout | null;
  roomAttr?: string;
  events: PropEventHandlers;
}

export const StandardDesk: React.FC<StandardDeskProps> = ({
  u0: du0,
  v0: dv0,
  isDouble,
  propKey,
  subKey,
  T,
  center,
  execApprovedSeal,
  occupantAg,
  occupantLoadout,
  roomAttr,
  events,
}) => {
  const ink = T.ink;
  const pipe = T.id === 'cyber' ? '#a855f7' : null;
  const chairPt = wPt(du0 + 1.3, dv0 + 1.22, 0, center);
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
  const screenMidPt = wPt(du0 + 0.185, dv0 + 1.19, 24, center);
  const inFocusSuite = propKey === 'exec_desk';
  const docking = deriveDeskDockingState(occupantLoadout, 0, inFocusSuite);
  const docPts = [
    wPt(du0 + 0.44, dv0 + 1.54, 16.9, center),
    wPt(du0 + 0.44, dv0 + 1.84, 16.9, center),
    wPt(du0 + 0.78, dv0 + 1.84, 16.9, center),
    wPt(du0 + 0.78, dv0 + 1.54, 16.9, center),
  ];
  const stampPt = wPt(du0 + 0.62, dv0 + 1.69, 17.2, center);

  return (
    <g
      className="iso-prop"
      data-prop={propKey}
      data-room={roomAttr}
      data-sub={subKey}
      data-screen-mode={docking.screenMode}
      data-side-dock={docking.sideDock}
      filter="url(#softDrop)"
      {...events}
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
      <DeskScreenOverlay
        docking={docking}
        layout={inFocusSuite ? 'focus' : 'standard'}
        isDouble={isDouble}
        T={T}
        x={screenMidPt.x}
        y={screenMidPt.y}
      />
      <DeskSideDockRig
        sideDock={docking.sideDock}
        T={T}
        x={bagFloorPt.x}
        y={bagFloorPt.y}
        cableSide="left"
      />
      {propKey === 'exec_desk' ? (
        <>
          <polygon points={pStr(docPts)} fill="#ffffff" stroke={ink} strokeWidth={1.4} strokeLinejoin="round" />
          {execApprovedSeal ? (
            <circle cx={stampPt.x} cy={stampPt.y} r={3.4} fill="#10b981" stroke={ink} strokeWidth={1.1} />
          ) : null}
        </>
      ) : null}
      {occupantAg ? (
        <DeskTerritoryTotems
          occupantAg={occupantAg}
          loadout={occupantLoadout}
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
