import React from 'react';
import { pStr, wPt } from '../../engine/isometric';
import type {
  AgentLoadout,
  AgentRuntimeState,
  CenterUV,
  Point2D,
  ThemePalette,
} from '../../engine/types';
import { type DeskDeploymentFacing, RoleDeskDeployment } from './RoleDeskDeployment';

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

interface DeskTerritoryTotemsProps {
  occupantAg: AgentRuntimeState | null;
  loadout: AgentLoadout | null;
  relicPt: Point2D | null;
  primaryPt: Point2D | null;
  bagFloorPt?: Point2D | null;
  T: ThemePalette;
}

export const DeskTerritoryTotems: React.FC<DeskTerritoryTotemsProps> = ({
  occupantAg,
  loadout,
  relicPt,
  primaryPt,
  T,
}) => {
  if (!occupantAg || !loadout) return null;
  const anchorPt = primaryPt ?? relicPt;
  if (!anchorPt) return null;
  const facingMap: Record<string, DeskDeploymentFacing> = { ne: 'ne', nw: 'nw', se: 'se', sw: 'sw' };
  const facing = facingMap[(occupantAg.facing || 'SE').toLowerCase()] ?? 'se';

  return (
    <RoleDeskDeployment
      agentId={occupantAg.id}
      terminal={loadout.primary}
      mcp={loadout.mcp}
      T={T}
      x={anchorPt.x}
      y={anchorPt.y}
      facing={facing}
    />
  );
};
