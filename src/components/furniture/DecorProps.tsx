import React from 'react';
import { pStr, wPt } from '../../engine/isometric';
import type { CenterUV, ThemePalette } from '../../engine/types';
import type { PropEventHandlers } from './types';

export const FloorLamp: React.FC<{
  u: number;
  v: number;
  T: ThemePalette;
  center: CenterUV;
  lampOn: boolean;
  events: PropEventHandlers;
}> = ({ u, v, T, center, lampOn, events }) => {
  const p = wPt(u, v, 0, center);
  const ink = T.ink;
  return (
    <g className="iso-prop" data-prop="lamp" {...events}>
      <circle cx={p.x} cy={p.y - 55} r={28} fill="url(#lampAura)" />
      <ellipse cx={p.x} cy={p.y} rx={11} ry={5} fill={T.woodSide} stroke={ink} strokeWidth={2} />
      <line x1={p.x} y1={p.y - 2} x2={p.x} y2={p.y - 47} stroke={ink} strokeWidth={2.6} />
      <path
        d={`M${p.x - 13},${p.y - 43} L${p.x - 9},${p.y - 65} C${p.x - 4},${p.y - 69} ${p.x + 4},${p.y - 69} ${p.x + 9},${p.y - 65} L${p.x + 13},${p.y - 43} C${p.x + 5},${p.y - 39} ${p.x - 5},${p.y - 39} ${p.x - 13},${p.y - 43} Z`}
        fill={lampOn ? T.lampShade : '#94a3b8'}
        stroke={ink}
        strokeWidth={2.1}
        strokeLinejoin="round"
      />
    </g>
  );
};

export const SnakePlant: React.FC<{
  u: number;
  v: number;
  T: ThemePalette;
  center: CenterUV;
  plantBloomed: boolean;
  events: PropEventHandlers;
}> = ({ u, v, T, center, plantBloomed, events }) => {
  const p = wPt(u, v, 0, center);
  const ink = T.ink;
  return (
    <g className="iso-prop" data-prop="plant" transform={`translate(${p.x}, ${p.y})`} {...events}>
      <ellipse cx={0} cy={3} rx={16} ry={7} fill="rgba(15,23,42,0.16)" />
      <path d="M-12,-22 L-9,2 C-4,5 4,5 9,2 L12,-22 Z" fill={T.deskBodyL} stroke={ink} strokeWidth={2} />
      <ellipse cx={0} cy={-22} rx={12} ry={5} fill={T.woodDark} stroke={ink} strokeWidth={1.9} />
      {T.id === 'cyber' ? (
        <ellipse cx={0} cy={-14} rx={11} ry={4} fill="none" stroke="#ec4899" strokeWidth={1.5} />
      ) : null}
      <path d="M0,-23 C-6,-44 -20,-52 -23,-44 C-14,-38 -7,-31 -2,-23 Z" fill="#22c55e" stroke={ink} strokeWidth={1.8} />
      <path d="M0,-23 C-4,-50 -7,-68 0,-73 C5,-62 4,-42 1,-23 Z" fill="#4ade80" stroke={ink} strokeWidth={1.8} />
      <path d="M2,-23 C9,-48 22,-54 24,-46 C16,-40 9,-32 3,-23 Z" fill="#16a34a" stroke={ink} strokeWidth={1.8} />
      {plantBloomed ? (
        <>
          <circle cx={-6} cy={-54} r={4} fill="#f472b6" stroke={ink} strokeWidth={1.3} />
          <circle cx={8} cy={-48} r={3.6} fill="#facc15" stroke={ink} strokeWidth={1.3} />
        </>
      ) : null}
    </g>
  );
};

export const HangingPothos: React.FC<{
  u: number;
  v: number;
  T: ThemePalette;
  center: CenterUV;
  onClick?: (ev: React.MouseEvent) => void;
}> = ({ u, v, T, center, onClick }) => {
  const p = wPt(u, v, 38, center);
  const ink = T.ink;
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
      data-testid={onClick ? 'stage-prop-plant' : undefined}
      aria-label={onClick ? 'Hanging Pothos Plant' : undefined}
      transform={`translate(${p.x}, ${p.y})`}
      onClick={onClick}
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

export const FringedRug: React.FC<{
  u: number;
  v: number;
  T: ThemePalette;
  center: CenterUV;
}> = ({ u, v, T, center }) => {
  const r00 = wPt(u, v, 0.3, center);
  const r01 = wPt(u, v + 1.65, 0.3, center);
  const r11 = wPt(u + 1.25, v + 1.65, 0.3, center);
  const r10 = wPt(u + 1.25, v, 0.3, center);
  return (
    <g>
      <polygon
        points={pStr([r00, r01, r11, r10])}
        fill={T.id === 'cyber' ? '#3b336a' : '#f0b67f'}
        stroke={T.id === 'cyber' ? '#ec4899' : T.ink}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </g>
  );
};
