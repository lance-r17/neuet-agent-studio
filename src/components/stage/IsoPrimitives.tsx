import React from 'react';
import { evaluateSynergiesForLoadout } from '../../engine/catalog';
import { pStr, wPt } from '../../engine/isometric';
import type {
  AgentLoadout,
  AgentRuntimeState,
  CenterUV,
  Point2D,
  ThemePalette,
} from '../../engine/types';

export interface IsoBoxProps {
  u: number;
  v: number;
  z: number;
  du: number;
  dv: number;
  dz: number;
  cols: { top: string; left: string; right: string };
  T: ThemePalette;
  center: CenterUV;
  neonEdge?: string | null;
}

export const IsoBox: React.FC<IsoBoxProps> = ({
  u,
  v,
  z,
  du,
  dv,
  dz,
  cols,
  T,
  center,
  neonEdge = null,
}) => {
  const t00 = wPt(u, v, z + dz, center);
  const t01 = wPt(u, v + dv, z + dz, center);
  const t11 = wPt(u + du, v + dv, z + dz, center);
  const t10 = wPt(u + du, v, z + dz, center);

  const b10 = wPt(u + du, v, z, center);
  const b11 = wPt(u + du, v + dv, z, center);
  const b01 = wPt(u, v + dv, z, center);

  return (
    <g>
      <polygon
        points={pStr([t10, t11, b11, b10])}
        fill={cols.left}
        stroke={T.ink}
        strokeWidth={T.swOuter}
        strokeLinejoin="round"
      />
      <polygon
        points={pStr([t11, t01, b01, b11])}
        fill={cols.right}
        stroke={T.ink}
        strokeWidth={T.swOuter}
        strokeLinejoin="round"
      />
      <polygon
        points={pStr([t00, t01, t11, t10])}
        fill={cols.top}
        stroke={T.ink}
        strokeWidth={T.swOuter}
        strokeLinejoin="round"
      />
      {neonEdge ? (
        <polyline
          points={pStr([t10, t11, t01])}
          fill="none"
          stroke={neonEdge}
          strokeWidth={1.8}
          strokeLinecap="round"
          filter="url(#neonGlow)"
        />
      ) : null}
    </g>
  );
};

export interface IsoCoffeeMugProps {
  pt: Point2D;
  bodyCol: string;
  T: ThemePalette;
  saucer?: boolean;
  steaming?: boolean;
  scale?: number;
}

export const IsoCoffeeMug: React.FC<IsoCoffeeMugProps> = ({
  pt,
  bodyCol,
  T,
  saucer = true,
  steaming = false,
  scale = 1,
}) => {
  const ink = T.ink;
  const liquidCol = T.id === 'cyber' ? '#38bdf8' : '#6f4e37';

  return (
    <g transform={`translate(${pt.x}, ${pt.y}) scale(${scale})`}>
      {saucer ? (
        <ellipse
          cx={0}
          cy={1.6}
          rx={7.6}
          ry={3.6}
          fill="#f8fafc"
          stroke={ink}
          strokeWidth={1.5}
        />
      ) : null}
      <path
        d="M4.2,-6.8 C8.2,-6.8 8.2,-1.2 4.2,-1.4"
        fill="none"
        stroke={ink}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <path
        d="M4.2,-6.8 C7.6,-6.8 7.6,-1.2 4.2,-1.4"
        fill="none"
        stroke={bodyCol}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <path
        d="M-4.8,-8.2 L-4.8,-0.6 C-4.8,2.2 4.8,2.2 4.8,-0.6 L4.8,-8.2 Z"
        fill={bodyCol}
        stroke={ink}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <path
        d="M0.8,-7.8 L0.8,1.3 C3.2,1.1 4.4,0.3 4.4,-0.7 L4.4,-7.8 Z"
        fill="rgba(15,23,42,0.12)"
      />
      <ellipse
        cx={0}
        cy={-8.2}
        rx={4.8}
        ry={2.3}
        fill="#ffffff"
        stroke={ink}
        strokeWidth={1.5}
      />
      <ellipse cx={0} cy={-8.0} rx={3.4} ry={1.4} fill={liquidCol} />
      {steaming ? (
        <g className="anim-steam">
          <path
            d="M-1.8,-11 Q-5.2,-16.5 -0.8,-22"
            fill="none"
            stroke={T.id === 'cyber' ? '#22d3ee' : '#ffffff'}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d="M2.2,-12 Q5.6,-17.5 1.8,-23"
            fill="none"
            stroke={T.id === 'cyber' ? '#ec4899' : '#cbd5e1'}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </g>
      ) : null}
    </g>
  );
};

export interface DeskTerritoryTotemsProps {
  occupantAg: AgentRuntimeState | null;
  loadout: AgentLoadout | null;
  relicPt: Point2D | null;
  primaryPt: Point2D | null;
  bagFloorPt: Point2D | null;
  T: ThemePalette;
}

export const DeskTerritoryTotems: React.FC<DeskTerritoryTotemsProps> = ({
  occupantAg,
  loadout,
  relicPt,
  primaryPt,
  bagFloorPt,
  T,
}) => {
  if (!occupantAg || !loadout) return null;
  const syns = evaluateSynergiesForLoadout(loadout);
  const ink = T.ink;

  return (
    <g>
      {loadout.gear === 'backpack' && bagFloorPt ? (
        <g transform={`translate(${bagFloorPt.x}, ${bagFloorPt.y})`}>
          <ellipse cx={0} cy={2.5} rx={7.5} ry={3.5} fill="rgba(15,23,42,0.18)" />
          <rect
            x={-5.5}
            y={-12}
            width={11}
            height={13}
            rx={3.5}
            fill={T.id === 'cyber' ? '#312e59' : T.woodSide}
            stroke={ink}
            strokeWidth={1.7}
          />
          <rect
            x={-4}
            y={-7.5}
            width={8}
            height={5.5}
            rx={1.5}
            fill={T.chart2}
            stroke={ink}
            strokeWidth={1.2}
          />
          <path
            d="M-2.5,-12 C-2.5,-15 2.5,-15 2.5,-12"
            fill="none"
            stroke={ink}
            strokeWidth={1.5}
          />
        </g>
      ) : null}

      {loadout.gear === 'sketch_tube' && bagFloorPt ? (
        <g transform={`translate(${bagFloorPt.x}, ${bagFloorPt.y}) rotate(-14)`}>
          <ellipse cx={0} cy={2} rx={6} ry={2.8} fill="rgba(15,23,42,0.16)" />
          <rect
            x={-3.2}
            y={-17}
            width={6.4}
            height={18}
            rx={2.4}
            fill={T.chart1}
            stroke={ink}
            strokeWidth={1.6}
          />
          <rect
            x={-3.5}
            y={-17.5}
            width={7}
            height={3.5}
            rx={1}
            fill="#1e293b"
            stroke={ink}
            strokeWidth={1.3}
          />
        </g>
      ) : null}

      {primaryPt && loadout.primary === 'tablet' ? (
        <g transform={`translate(${primaryPt.x}, ${primaryPt.y})`}>
          <polygon
            points="-8,0 2,-5 10,-1 0,4"
            fill={T.id === 'cyber' ? '#22d3ee' : '#f8fafc'}
            stroke={ink}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <line
            x1={4}
            y1={-6}
            x2={9}
            y2={-12}
            stroke={T.chart1}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </g>
      ) : null}

      {primaryPt && loadout.primary === 'clipboard' ? (
        <g transform={`translate(${primaryPt.x}, ${primaryPt.y})`}>
          <polygon
            points="-7,0 2,-4.5 9,-0.5 0,4"
            fill="#fef3c7"
            stroke={ink}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <line x1={-2} y1={-0.5} x2={4} y2={-2.2} stroke={T.chart1} strokeWidth={1.3} />
        </g>
      ) : null}

      {primaryPt && loadout.primary === 'gamepad' ? (
        <g transform={`translate(${primaryPt.x}, ${primaryPt.y})`}>
          <rect
            x={-6}
            y={-4}
            width={11}
            height={6}
            rx={2.5}
            fill={T.id === 'cyber' ? '#ec4899' : '#334155'}
            stroke={ink}
            strokeWidth={1.4}
          />
          <circle cx={-2.5} cy={-1} r={1} fill="#fff" />
          <circle cx={2} cy={-1} r={1} fill="#22d3ee" />
        </g>
      ) : null}

      {primaryPt && loadout.primary === 'scanner' ? (
        <g transform={`translate(${primaryPt.x}, ${primaryPt.y})`}>
          <polygon
            points="0,-10 -5,-3 0,1 5,-3"
            fill="url(#holoGrad)"
            stroke="#22d3ee"
            strokeWidth={1.3}
          />
        </g>
      ) : null}

      {relicPt && loadout.relic === 'rubber_duck' ? (
        <g transform={`translate(${relicPt.x}, ${relicPt.y})`}>
          <ellipse cx={0} cy={1.2} rx={5.5} ry={2.6} fill="rgba(15,23,42,0.14)" />
          <ellipse
            cx={0}
            cy={-1.8}
            rx={5.2}
            ry={3.8}
            fill="#facc15"
            stroke={ink}
            strokeWidth={1.5}
          />
          <circle
            cx={-1.8}
            cy={-6.2}
            r={3.4}
            fill="#fde047"
            stroke={ink}
            strokeWidth={1.5}
          />
          <polygon
            points="-5,-6.5 -7.8,-5.5 -5,-4.5"
            fill="#f97316"
            stroke={ink}
            strokeWidth={1}
          />
          <circle cx={-2.6} cy={-6.8} r={0.8} fill={ink} />
        </g>
      ) : null}

      {relicPt && loadout.relic === 'boba' ? (
        <g transform={`translate(${relicPt.x}, ${relicPt.y})`}>
          <line
            x1={1}
            y1={-9}
            x2={3.2}
            y2={-15}
            stroke={T.chart1}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d="M-4,-9 L-3.2,0.5 C-2,2 2,2 3.2,0.5 L4,-9 Z"
            fill="#f5d0a9"
            stroke={ink}
            strokeWidth={1.5}
          />
          <ellipse
            cx={0}
            cy={-9}
            rx={4.2}
            ry={1.8}
            fill="#ffffff"
            stroke={ink}
            strokeWidth={1.3}
          />
          <circle cx={-1.5} cy={-1} r={1} fill="#291d12" />
          <circle cx={0.6} cy={-0.6} r={1} fill="#291d12" />
          <circle cx={1.8} cy={-1.8} r={1} fill="#291d12" />
        </g>
      ) : null}

      {relicPt && loadout.relic === 'energy_soda' ? (
        <g transform={`translate(${relicPt.x}, ${relicPt.y})`}>
          <rect
            x={-3.4}
            y={-9.5}
            width={6.8}
            height={10}
            rx={1.8}
            fill="#10b981"
            stroke={ink}
            strokeWidth={1.5}
          />
          <path
            d="M-1,-7.5 L1.2,-4.8 L-0.4,-4.8 L0.8,-2"
            fill="none"
            stroke="#fef08a"
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          <ellipse
            cx={0}
            cy={-9.5}
            rx={3.2}
            ry={1.3}
            fill="#e2e8f0"
            stroke={ink}
            strokeWidth={1.1}
          />
        </g>
      ) : null}

      {relicPt && loadout.relic === 'succulent' ? (
        <g transform={`translate(${relicPt.x}, ${relicPt.y})`}>
          <path
            d="M-4,-4.5 L-3,1 L3,1 L4,-4.5 Z"
            fill="#d97757"
            stroke={ink}
            strokeWidth={1.4}
          />
          <circle
            cx={0}
            cy={-7.2}
            r={4}
            fill="#22c55e"
            stroke={ink}
            strokeWidth={1.4}
          />
          <circle
            cx={0}
            cy={-11.2}
            r={1.8}
            fill="#f472b6"
            stroke={ink}
            strokeWidth={1}
          />
        </g>
      ) : null}

      {relicPt && loadout.relic === 'mini_drone' ? (
        <g transform={`translate(${relicPt.x}, ${relicPt.y - 12})`} className="anim-drone">
          <ellipse
            cx={-6}
            cy={-2}
            rx={3.2}
            ry={1.2}
            fill="none"
            stroke="#22d3ee"
            strokeWidth={1.2}
          />
          <ellipse
            cx={6}
            cy={-2}
            rx={3.2}
            ry={1.2}
            fill="none"
            stroke="#22d3ee"
            strokeWidth={1.2}
          />
          <ellipse
            cx={0}
            cy={0}
            rx={5.2}
            ry={3.4}
            fill={T.id === 'cyber' ? '#1e1b4b' : '#f8fafc'}
            stroke={ink}
            strokeWidth={1.5}
          />
          <circle cx={0} cy={0.3} r={1.5} fill="#ec4899" />
        </g>
      ) : null}

      {relicPt && loadout.relic === 'espresso' ? (
        <IsoCoffeeMug
          pt={relicPt}
          bodyCol="#f59e0b"
          T={T}
          saucer={true}
          steaming={true}
          scale={0.78}
        />
      ) : null}

      {syns.some((s) => s.id === 'overclocked_hacker') && primaryPt ? (
        <g transform={`translate(${primaryPt.x}, ${primaryPt.y - 18})`} className="anim-spark">
          <path
            d="M-2,-6 L2,-1 L-1,-1 L2,5"
            fill="none"
            stroke="#facc15"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </g>
  );
};
