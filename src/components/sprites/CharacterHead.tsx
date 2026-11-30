import React from 'react';
import type { AgentId, CharacterOutfitPalette } from '../../engine/types';

export interface CharacterHeadProps {
  hx: number;
  hy: number;
  backView: boolean;
  charId: AgentId;
  C: CharacterOutfitPalette;
  skin: string;
  skinS: string;
  ink: string;
  gear: string;
  hasBugDuck: boolean;
}

const HeadLoadoutExtras: React.FC<{
  hx: number;
  hy: number;
  backView: boolean;
  C: CharacterOutfitPalette;
  ink: string;
  gear: string;
  hasBugDuck: boolean;
}> = ({ hx, hy, backView, C, ink, gear, hasBugDuck }) => (
  <>
    {backView ? (
      <>
        {gear === 'visor_gear' && !C.visor ? (
          <rect
            x={hx + 6}
            y={hy - 5.8}
            width={6}
            height={5.2}
            rx={1.6}
            fill="rgba(34,211,238,0.55)"
            stroke={ink}
            strokeWidth={1.4}
          />
        ) : null}
        {gear === 'headset_mic' ? (
          <>
            <path
              d={`M${hx + 3.8},${hy + 1.2} Q${hx + 9.5},${hy + 3.8} ${hx + 11.2},${hy + 2.2}`}
              fill="none"
              stroke={ink}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            <circle
              cx={hx + 11.5}
              cy={hy + 2.0}
              r={1.6}
              fill="#ec4899"
              stroke={ink}
              strokeWidth={1}
            />
          </>
        ) : null}
      </>
    ) : (
      <>
        {gear === 'visor_gear' && !C.visor ? (
          <>
            <rect
              x={hx - 6.2}
              y={hy - 6.0}
              width={17.5}
              height={6.2}
              rx={2.4}
              fill="rgba(34,211,238,0.42)"
              stroke="#22d3ee"
              strokeWidth={1.5}
            />
            <line
              x1={hx - 3}
              y1={hy - 3.2}
              x2={hx + 7}
              y2={hy - 3.2}
              stroke="#ffffff"
              strokeWidth={1}
              opacity={0.8}
            />
          </>
        ) : null}
        {gear === 'headset_mic' ? (
          <>
            <circle
              cx={hx - 10.5}
              cy={hy - 0.5}
              r={2.6}
              fill="#1e293b"
              stroke={ink}
              strokeWidth={1.3}
            />
            <path
              d={`M${hx - 9.5},${hy + 0.5} Q${hx - 5},${hy + 5.8} ${hx + 1.5},${hy + 4.8}`}
              fill="none"
              stroke={ink}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            <circle
              cx={hx + 2.2}
              cy={hy + 4.8}
              r={1.6}
              fill="#ec4899"
              stroke={ink}
              strokeWidth={1}
            />
          </>
        ) : null}
      </>
    )}
    {hasBugDuck ? (
      <g transform={`translate(${hx}, ${hy - 22})`}>
        <ellipse cx={0} cy={0} rx={4.6} ry={3.2} fill="#facc15" stroke={ink} strokeWidth={1.4} />
        <circle
          cx={backView ? 2 : 2.2}
          cy={-3.6}
          r={2.8}
          fill="#fde047"
          stroke={ink}
          strokeWidth={1.4}
        />
        <polygon
          points={backView ? '4.5,-4 7,-3.2 4.5,-2.5' : '4.6,-4 7.2,-3.2 4.6,-2.4'}
          fill="#f97316"
          stroke={ink}
          strokeWidth={0.9}
        />
      </g>
    ) : null}
  </>
);

export const CharacterHead: React.FC<CharacterHeadProps> = ({
  hx,
  hy,
  backView,
  charId,
  C,
  skin,
  skinS,
  ink,
  gear,
  hasBugDuck,
}) => {
  if (backView) {
    let backHair: React.ReactNode = null;
    let backHat: React.ReactNode = null;

    if (charId === 'ara') {
      backHair = (
        <>
          <path
            d={`M${hx + 9.2},${hy - 8.5} C${hx + 8},${hy - 21} ${hx - 13.5},${hy - 21} ${hx - 13.8},${hy - 6} C${hx - 15.6},${hy + 6} ${hx - 15.2},${hy + 18} ${hx - 11.5},${hy + 24.5} C${hx - 9.2},${hy + 26.8} ${hx - 6.2},${hy + 26} ${hx - 4.8},${hy + 23.5} C${hx - 3.2},${hy + 26} ${hx + 0.5},${hy + 25} ${hx + 1.8},${hy + 21} C${hx + 2.8},${hy + 15} ${hx + 2.6},${hy + 5} ${hx + 2.8},${hy + 0.5} C${hx + 3.8},${hy - 4.5} ${hx + 6.5},${hy - 7.5} ${hx + 9.2},${hy - 8.5} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={2.1}
            strokeLinejoin="round"
          />
          <path
            d={`M${hx - 8.5},${hy - 12} C${hx - 10},${hy + 2} ${hx - 10.2},${hy + 13} ${hx - 8.5},${hy + 22}`}
            fill="none"
            stroke={ink}
            strokeWidth={1.1}
            opacity={0.38}
            strokeLinecap="round"
          />
          <path
            d={`M${hx - 3.5},${hy - 13} C${hx - 4.5},${hy + 2} ${hx - 4.8},${hy + 12} ${hx - 4.2},${hy + 21}`}
            fill="none"
            stroke={ink}
            strokeWidth={1.1}
            opacity={0.38}
            strokeLinecap="round"
          />
        </>
      );
    } else if (charId === 'miro') {
      backHair = (
        <path
          d={`M${hx + 9.5},${hy - 8.5} C${hx + 12},${hy - 15} ${hx + 7},${hy - 22} ${hx + 1},${hy - 20} C${hx - 4},${hy - 24} ${hx - 12},${hy - 22} ${hx - 12},${hy - 15} C${hx - 17},${hy - 13} ${hx - 17},${hy - 4} ${hx - 13},${hy} C${hx - 15},${hy + 5} ${hx - 9},${hy + 8.5} ${hx - 4},${hy + 7} C${hx - 1},${hy + 8} ${hx + 2},${hy + 6.5} ${hx + 2.4},${hy + 2.5} C${hx + 2.6},${hy - 3} ${hx + 5.8},${hy - 7.5} ${hx + 9.5},${hy - 8.5} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
      );
    } else if (charId === 'remi') {
      backHair = (
        <path
          d={`M${hx + 9.2},${hy - 8} C${hx + 8.5},${hy - 20.5} ${hx - 13},${hy - 20.5} ${hx - 13},${hy - 6} C${hx - 14},${hy + 4} ${hx - 11.5},${hy + 11} ${hx - 4},${hy + 11.5} C${hx + 0.5},${hy + 11.5} ${hx + 2.8},${hy + 9.5} ${hx + 2.8},${hy + 3.5} C${hx + 2.8},${hy - 2.5} ${hx + 5.8},${hy - 7} ${hx + 9.2},${hy - 8} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
      );
    } else if (charId === 'zoe') {
      backHair = (
        <>
          <path
            d={`M${hx + 9},${hy - 8.5} C${hx + 8},${hy - 20} ${hx - 12.5},${hy - 20} ${hx - 12.2},${hy - 6} C${hx - 12.5},${hy + 2} ${hx - 8.5},${hy + 6.8} ${hx - 2},${hy + 6.8} L${hx + 2.2},${hy + 4.5} C${hx + 2.5},${hy - 2} ${hx + 5.5},${hy - 7.5} ${hx + 9},${hy - 8.5} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={2.1}
            strokeLinejoin="round"
          />
          <circle cx={hx - 9.5} cy={hy - 16.5} r={6.3} fill={C.hairS} stroke={ink} strokeWidth={2} />
          <circle cx={hx + 4.5} cy={hy - 18} r={6} fill={C.hair} stroke={ink} strokeWidth={2} />
        </>
      );
    } else if (charId === 'kai') {
      backHair = (
        <path
          d={`M${hx - 11.5},${hy - 5} L${hx - 14},${hy} L${hx - 10.5},${hy + 2} L${hx - 11.5},${hy + 5.8} L${hx - 6.5},${hy + 5.2} L${hx - 4},${hy + 7.2} L${hx + 2},${hy + 4.8} C${hx + 2.5},${hy - 1} ${hx + 5},${hy - 6} ${hx + 8.5},${hy - 8} L${hx - 11.5},${hy - 8} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      );
      backHat = (
        <>
          <path
            d={`M${hx - 11.8},${hy - 8} C${hx - 11.8},${hy - 22.5} ${hx + 11},${hy - 22.5} ${hx + 11},${hy - 8.5} Z`}
            fill={C.beanie}
            stroke={ink}
            strokeWidth={2.1}
          />
          <rect
            x={hx - 12.8}
            y={hy - 11}
            width={24.8}
            height={5.2}
            rx={2.4}
            fill={C.beanie}
            stroke={ink}
            strokeWidth={2}
          />
        </>
      );
    } else if (charId === 'luna') {
      backHair = (
        <>
          <path
            d={`M${hx + 9},${hy - 8.5} C${hx + 8},${hy - 20} ${hx - 12.5},${hy - 20} ${hx - 12.2},${hy - 6} C${hx - 12.5},${hy + 2.5} ${hx - 8.5},${hy + 6.8} ${hx - 1.5},${hy + 6.8} L${hx + 2.4},${hy + 4} C${hx + 2.6},${hy - 2} ${hx + 5.6},${hy - 7.5} ${hx + 9},${hy - 8.5} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={2.1}
            strokeLinejoin="round"
          />
          <path
            d={`M${hx - 10.5},${hy + 2} C${hx - 13.5},${hy + 9} ${hx - 12.5},${hy + 17} ${hx - 9},${hy + 20.5} C${hx - 5.5},${hy + 18} ${hx - 6},${hy + 10} ${hx - 7.5},${hy + 2} Z`}
            fill={C.hairS}
            stroke={ink}
            strokeWidth={1.9}
          />
          <path
            d={`M${hx - 2},${hy + 3} C${hx - 4},${hy + 10} ${hx - 3},${hy + 18} ${hx + 0.5},${hy + 21} C${hx + 3.8},${hy + 18.5} ${hx + 3.5},${hy + 10} ${hx + 1.5},${hy + 3} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={1.9}
          />
          <circle cx={hx - 9} cy={hy + 16} r={2} fill="#f43f5e" stroke={ink} strokeWidth={1.2} />
          <circle cx={hx + 0.5} cy={hy + 16.5} r={2} fill="#f43f5e" stroke={ink} strokeWidth={1.2} />
        </>
      );
    } else if (charId === 'leo') {
      backHair = (
        <path
          d={`M${hx + 9.2},${hy - 9} C${hx + 8},${hy - 21.5} ${hx - 12.5},${hy - 21} ${hx - 11.8},${hy - 6} C${hx - 11.8},${hy + 1} ${hx - 8.8},${hy + 5.8} ${hx - 3},${hy + 6} L${hx + 2.2},${hy + 3.5} C${hx + 2.5},${hy - 2.5} ${hx + 5.2},${hy - 8} ${hx + 9.2},${hy - 9} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
      );
    } else if (charId === 'nia') {
      backHair = (
        <>
          <circle cx={hx - 5.5} cy={hy - 20.5} r={10} fill={C.hairS} stroke={ink} strokeWidth={2.1} />
          <circle cx={hx + 2} cy={hy - 22} r={8.5} fill={C.hair} stroke={ink} strokeWidth={2} />
          <path
            d={`M${hx + 9},${hy - 8.5} C${hx + 8},${hy - 19.5} ${hx - 12.2},${hy - 19.5} ${hx - 12},${hy - 6} C${hx - 12},${hy + 2} ${hx - 8},${hy + 6.5} ${hx - 2},${hy + 6.5} L${hx + 2.3},${hy + 3.8} C${hx + 2.6},${hy - 2} ${hx + 5.5},${hy - 7.5} ${hx + 9},${hy - 8.5} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={2.1}
            strokeLinejoin="round"
          />
        </>
      );
    } else if (charId === 'finn') {
      backHair = (
        <>
          <path
            d={`M${hx - 11.2},${hy - 6} C${hx - 11.8},${hy + 1.5} ${hx - 8.5},${hy + 6} ${hx - 2.5},${hy + 6.2} L${hx + 2.2},${hy + 4} L${hx + 2.8},${hy - 6} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <path
            d={`M${hx + 6.5},${hy - 9.5} C${hx + 11},${hy - 12} ${hx + 13.5},${hy - 8.5} ${hx + 11.2},${hy - 4.8} C${hx + 9},${hy - 5.5} ${hx + 7.5},${hy - 7} ${hx + 6.5},${hy - 9.5} Z`}
            fill={C.hair}
            stroke={ink}
            strokeWidth={1.8}
          />
        </>
      );
      backHat = (
        <>
          <path
            d={`M${hx - 11.5},${hy - 7.5} C${hx - 11.5},${hy - 21.5} ${hx + 11},${hy - 21.5} ${hx + 10.8},${hy - 8} Z`}
            fill={C.cap}
            stroke={ink}
            strokeWidth={2.1}
          />
          <path
            d={`M${hx - 16.5},${hy - 5.5} L${hx - 8.5},${hy - 9.5} L${hx - 7.5},${hy - 5.2} C${hx - 11},${hy - 3.5} ${hx - 15},${hy - 3.8} ${hx - 16.5},${hy - 5.5} Z`}
            fill={C.cap}
            stroke={ink}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
        </>
      );
    } else {
      backHair = (
        <path
          d={`M${hx + 9},${hy - 8.5} C${hx + 8},${hy - 20} ${hx - 13},${hy - 20} ${hx - 12.2},${hy - 6} C${hx - 12.5},${hy + 1.5} ${hx - 8.5},${hy + 6.2} ${hx - 2.5},${hy + 6.4} L${hx + 2.2},${hy + 3.8} C${hx + 2.5},${hy - 2} ${hx + 5.4},${hy - 7.5} ${hx + 9},${hy - 8.5} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
      );
    }

    return (
      <g>
        {C.visor ? (
          <>
            <rect
              x={hx + 5.5}
              y={hy - 6}
              width={6.5}
              height={6}
              rx={2}
              fill="#1e1b2e"
              stroke={ink}
              strokeWidth={1.7}
            />
            <line
              x1={hx + 7}
              y1={hy - 3.3}
              x2={hx + 11.5}
              y2={hy - 3.3}
              stroke="#ec4899"
              strokeWidth={1.2}
            />
          </>
        ) : null}
        {C.scouter ? (
          <rect
            x={hx + 7}
            y={hy - 5.8}
            width={5.5}
            height={5.2}
            rx={1.4}
            fill="rgba(34,211,238,0.45)"
            stroke="#22d3ee"
            strokeWidth={1.4}
          />
        ) : null}
        {C.glasses ? (
          <ellipse
            cx={hx + 10.2}
            cy={hy - 2.6}
            rx={2.1}
            ry={3.5}
            fill="rgba(255,255,255,0.22)"
            stroke={C.glasses}
            strokeWidth={1.5}
          />
        ) : null}

        <path
          d={`M${hx - 4.2},${hy + 5} L${hx - 4.6},${hy + 10.8} Q${hx},${hy + 12.2} ${hx + 4.4},${hy + 10.8} L${hx + 3.8},${hy + 5} Z`}
          fill={skinS}
          stroke={ink}
          strokeWidth={1.9}
          strokeLinejoin="round"
        />
        <path
          d={`M${hx - 10.2},${hy - 6} C${hx - 10.2},${hy - 18} ${hx + 10},${hy - 18} ${hx + 10.5},${hy - 6} C${hx + 11.5},${hy - 1} ${hx + 11},${hy + 4.2} ${hx + 7.6},${hy + 8} C${hx + 4.6},${hy + 9.6} ${hx - 3},${hy + 9.2} ${hx - 7.5},${hy + 6.5} C${hx - 9.8},${hy + 4} ${hx - 10.2},${hy} ${hx - 10.2},${hy - 6} Z`}
          fill={skin}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
        <path
          d={`M${hx + 4.2},${hy + 8.2} Q${hx + 8},${hy + 7.4} ${hx + 9.8},${hy + 3.8}`}
          fill="none"
          stroke={skinS}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
        {C.beard ? (
          <path
            d={`M${hx + 4.2},${hy + 1.2} C${hx + 4.5},${hy + 6} ${hx + 7},${hy + 7.4} ${hx + 10.3},${hy + 4} C${hx + 9.5},${hy + 7.5} ${hx + 6.8},${hy + 9.1} ${hx + 3.4},${hy + 8.7} Z`}
            fill={C.hair}
            opacity={0.88}
          />
        ) : null}

        {backHair}
        {backHat}

        <circle cx={hx + 3.5} cy={hy + 0.5} r={3.2} fill={skin} stroke={ink} strokeWidth={1.8} />
        <path
          d={`M${hx + 3},${hy - 0.6} Q${hx + 4.3},${hy + 0.5} ${hx + 3},${hy + 1.6}`}
          fill="none"
          stroke={skinS}
          strokeWidth={1.1}
          strokeLinecap="round"
        />
        {charId === 'nia' ? (
          <circle cx={hx + 3.6} cy={hy + 4.2} r={2.1} fill="none" stroke="#fbbf24" strokeWidth={1.4} />
        ) : null}
        {C.glasses ? (
          <line
            x1={hx + 4.2}
            y1={hy - 1.2}
            x2={hx + 10}
            y2={hy - 2.6}
            stroke={C.glasses}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        ) : null}
        {C.beret ? (
          <path
            d={`M${hx - 13},${hy - 11} C${hx - 10},${hy - 23.5} ${hx + 11.5},${hy - 22} ${hx + 12},${hy - 11} Z`}
            fill={C.beret}
            stroke={ink}
            strokeWidth={1.9}
          />
        ) : null}
        {C.headphones ? (
          <>
            <path
              d={`M${hx - 7.5},${hy - 15.5} C${hx - 1},${hy - 21} ${hx + 5.5},${hy - 13} ${hx + 4},${hy - 2}`}
              fill="none"
              stroke="#2d2a4a"
              strokeWidth={3.2}
              strokeLinecap="round"
            />
            <ellipse
              cx={hx + 3.6}
              cy={hy + 0.2}
              rx={3.8}
              ry={5.4}
              fill="#2d2a4a"
              stroke={ink}
              strokeWidth={1.8}
            />
            <ellipse cx={hx + 3.6} cy={hy + 0.2} rx={1.8} ry={2.9} fill={C.headphones} />
          </>
        ) : null}
        <HeadLoadoutExtras
          hx={hx}
          hy={hy}
          backView={true}
          C={C}
          ink={ink}
          gear={gear}
          hasBugDuck={hasBugDuck}
        />
      </g>
    );
  }

  let hairBack: React.ReactNode = null;
  let hairFront: React.ReactNode = null;
  let hatOrExtra: React.ReactNode = null;

  if (charId === 'ara') {
    hairFront = (
      <>
        <path
          d={`M${hx - 10.6},${hy - 2.8} C${hx - 13.2},${hy - 8.5} ${hx - 12.2},${hy - 20.5} ${hx + 0.2},${hy - 20.5} C${hx + 9.6},${hy - 20.5} ${hx + 12.4},${hy - 13} ${hx + 11.6},${hy - 5.2} C${hx + 8.2},${hy - 8.8} ${hx + 2.2},${hy - 11.8} ${hx - 3.8},${hy - 9.0} C${hx - 6.2},${hy - 11.2} ${hx - 8.6},${hy - 8.8} ${hx - 9.2},${hy - 4.2} C${hx - 9.4},${hy - 1.2} ${hx - 9.0},${hy + 1.2} ${hx - 9.8},${hy + 2.2} C${hx - 10.6},${hy + 1.2} ${hx - 10.8},${hy - 0.8} ${hx - 10.6},${hy - 2.8} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <path
          d={`M${hx - 5.2},${hy - 15.8} Q${hx - 4.5},${hy - 12.2} ${hx - 3.8},${hy - 9.0}`}
          fill="none"
          stroke={ink}
          strokeWidth={1.2}
          strokeLinecap="round"
          opacity={0.55}
        />
      </>
    );
  } else if (charId === 'miro') {
    const puff = `M${hx - 13},${hy - 4} C${hx - 18},${hy - 9} ${hx - 16},${hy - 17} ${hx - 9},${hy - 18} C${hx - 7},${hy - 24} ${hx + 4},${hy - 24} ${hx + 7},${hy - 19} C${hx + 15},${hy - 18} ${hx + 18},${hy - 10} ${hx + 13},${hy - 4} C${hx + 15},${hy + 2} ${hx + 11},${hy + 6} ${hx + 7},${hy + 4}`;
    hairFront = (
      <path
        d={`${puff} C${hx + 5},${hy - 9} ${hx - 4},${hy - 10} ${hx - 9},${hy - 5} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2.1}
      />
    );
  } else if (charId === 'remi') {
    hairFront = (
      <path
        d={`M${hx - 12},${hy - 4} C${hx - 14},${hy - 20} ${hx + 13},${hy - 20} ${hx + 13},${hy - 3} C${hx + 13},${hy + 5} ${hx + 10},${hy + 9} ${hx + 8},${hy + 9} C${hx + 8},${hy - 6} ${hx + 2},${hy - 11} ${hx - 4},${hy - 9} C${hx - 9},${hy - 8} ${hx - 10},${hy + 4} ${hx - 11},${hy + 8} C${hx - 13},${hy + 5} ${hx - 13},${hy} ${hx - 12},${hy - 4} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    );
  } else if (charId === 'zoe') {
    hairBack = (
      <>
        <circle cx={hx - 10} cy={hy - 17} r={6.5} fill={C.hairS} stroke={ink} strokeWidth={2} />
        <circle cx={hx + 9} cy={hy - 17} r={6.5} fill={C.hair} stroke={ink} strokeWidth={2} />
      </>
    );
    hairFront = (
      <path
        d={`M${hx - 11},${hy - 5} C${hx - 13},${hy - 19} ${hx + 12},${hy - 19} ${hx + 12},${hy - 5} C${hx + 9},${hy - 11} ${hx + 3},${hy - 12} ${hx},${hy - 7} C${hx - 4},${hy - 12} ${hx - 9},${hy - 10} ${hx - 11},${hy - 5} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    );
  } else if (charId === 'kai') {
    hairFront = (
      <path
        d={`M${hx - 11},${hy - 6} L${hx - 14},${hy - 2} L${hx - 9},${hy - 2} L${hx - 5},${hy - 8} L${hx + 1},${hy - 5} L${hx + 5},${hy - 9} L${hx + 11},${hy - 5} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={1.8}
      />
    );
    hatOrExtra = (
      <>
        <path
          d={`M${hx - 12},${hy - 8} C${hx - 12},${hy - 23} ${hx + 12},${hy - 23} ${hx + 12},${hy - 8} Z`}
          fill={C.beanie}
          stroke={ink}
          strokeWidth={2.1}
        />
        <rect
          x={hx - 13}
          y={hy - 11}
          width={26}
          height={5.5}
          rx={2.5}
          fill={C.beanie}
          stroke={ink}
          strokeWidth={2}
        />
      </>
    );
  } else if (charId === 'luna') {
    hairBack = (
      <>
        <path
          d={`M${hx - 12},${hy + 1} C${hx - 15},${hy + 8} ${hx - 14},${hy + 17} ${hx - 10},${hy + 21} C${hx - 6},${hy + 18} ${hx - 7},${hy + 9} ${hx - 9},${hy + 1} Z`}
          fill={C.hairS}
          stroke={ink}
          strokeWidth={1.9}
        />
        <path
          d={`M${hx + 9},${hy + 1} C${hx + 13},${hy + 8} ${hx + 14},${hy + 17} ${hx + 10},${hy + 21} C${hx + 6},${hy + 18} ${hx + 6},${hy + 9} ${hx + 8},${hy + 1} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={1.9}
        />
        <circle cx={hx - 10} cy={hy + 16} r={2} fill="#f43f5e" stroke={ink} strokeWidth={1.2} />
        <circle cx={hx + 10} cy={hy + 16} r={2} fill="#f43f5e" stroke={ink} strokeWidth={1.2} />
      </>
    );
    hairFront = (
      <path
        d={`M${hx - 12},${hy - 5} C${hx - 13},${hy - 20} ${hx + 13},${hy - 20} ${hx + 12},${hy - 5} C${hx + 9},${hy - 10} ${hx + 4},${hy - 12} ${hx - 1},${hy - 8} C${hx - 5},${hy - 12} ${hx - 9},${hy - 9} ${hx - 12},${hy - 5} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    );
  } else if (charId === 'leo') {
    hairFront = (
      <path
        d={`M${hx - 11},${hy - 4} C${hx - 13},${hy - 21} ${hx + 11},${hy - 22} ${hx + 11},${hy - 8} C${hx + 7},${hy - 14} ${hx - 5},${hy - 14} ${hx - 9},${hy - 6} L${hx - 10},${hy + 1} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    );
  } else if (charId === 'nia') {
    hairBack = (
      <>
        <circle cx={hx - 5} cy={hy - 20} r={10.5} fill={C.hairS} stroke={ink} strokeWidth={2.1} />
        <circle cx={hx + 3} cy={hy - 22} r={9} fill={C.hair} stroke={ink} strokeWidth={2} />
      </>
    );
    hairFront = (
      <path
        d={`M${hx - 11},${hy - 5} C${hx - 12},${hy - 19} ${hx + 12},${hy - 19} ${hx + 11},${hy - 6} C${hx + 7},${hy - 12} ${hx - 5},${hy - 12} ${hx - 10},${hy - 5} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    );
  } else if (charId === 'finn') {
    hatOrExtra = (
      <>
        <path
          d={`M${hx - 12},${hy - 8} C${hx - 12},${hy - 22} ${hx + 12},${hy - 22} ${hx + 12},${hy - 8} Z`}
          fill={C.cap}
          stroke={ink}
          strokeWidth={2.1}
        />
        <path
          d={`M${hx - 16},${hy - 7} L${hx - 9},${hy - 10} L${hx - 9},${hy - 6} L${hx - 15},${hy - 4} Z`}
          fill={C.cap}
          stroke={ink}
          strokeWidth={1.9}
        />
        <rect
          x={hx - 2}
          y={hy - 11}
          width={8}
          height={3}
          rx={1.2}
          fill="#fff"
          stroke={ink}
          strokeWidth={1.3}
        />
      </>
    );
    hairFront = (
      <path
        d={`M${hx + 2},${hy - 9} C${hx + 6},${hy - 13} ${hx + 14},${hy - 10} ${hx + 12},${hy - 4} C${hx + 9},${hy - 5} ${hx + 5},${hy - 6} ${hx + 2},${hy - 9} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={1.8}
      />
    );
  } else {
    hairFront = (
      <path
        d={`M${hx - 11},${hy - 4} C${hx - 14},${hy - 19} ${hx + 13},${hy - 20} ${hx + 12},${hy - 5} C${hx + 8},${hy - 11} ${hx - 4},${hy - 12} ${hx - 9},${hy - 5} Z`}
        fill={C.hair}
        stroke={ink}
        strokeWidth={2.1}
      />
    );
  }

  return (
    <g>
      {hairBack}
      <path
        d={`M${hx - 3.8},${hy + 6.5} L${hx - 4.2},${hy + 11} Q${hx},${hy + 12.2} ${hx + 4.2},${hy + 11} L${hx + 3.8},${hy + 6.5} Z`}
        fill={skinS}
        stroke={ink}
        strokeWidth={1.8}
      />
      <circle cx={hx - 10.5} cy={hy - 1} r={3.4} fill={skinS} stroke={ink} strokeWidth={1.8} />
      {charId === 'nia' ? (
        <circle cx={hx - 11} cy={hy + 3} r={2.2} fill="none" stroke="#fbbf24" strokeWidth={1.4} />
      ) : null}
      <path
        d={`M${hx - 10},${hy - 8} C${hx - 10},${hy - 18} ${hx + 11},${hy - 18} ${hx + 11},${hy - 6} C${hx + 11},${hy + 4} ${hx + 6},${hy + 9} ${hx + 1},${hy + 9} C${hx - 6},${hy + 9} ${hx - 10},${hy + 3} ${hx - 10},${hy - 8} Z`}
        fill={skin}
        stroke={ink}
        strokeWidth={2.1}
      />
      {C.beard ? (
        <>
          <path
            d={`M${hx - 9.2},${hy + 1} C${hx - 8},${hy + 8.5} ${hx + 9},${hy + 8.5} ${hx + 10.5},${hy + 1} C${hx + 8},${hy + 4.5} ${hx + 5},${hy + 5.2} ${hx + 2},${hy + 5.2} C${hx - 2},${hy + 5.2} ${hx - 6},${hy + 4} ${hx - 9.2},${hy + 1} Z`}
            fill={C.hair}
            opacity={0.88}
          />
          <path
            d={`M${hx - 0.5},${hy + 2.5} Q${hx + 2.5},${hy + 1.2} ${hx + 5.5},${hy + 2.5}`}
            fill="none"
            stroke={C.hair}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </>
      ) : null}
      {C.visor ? (
        <>
          <rect
            x={hx - 7}
            y={hy - 6.5}
            width={18.5}
            height={7.5}
            rx={3}
            fill="#1e1b2e"
            stroke={ink}
            strokeWidth={1.9}
          />
          <line
            x1={hx - 4}
            y1={hy - 4}
            x2={hx + 8}
            y2={hy - 4}
            stroke="#ec4899"
            strokeWidth={1.4}
          />
        </>
      ) : (
        <>
          <path
            d={`M${hx - 4.5},${hy - 6.5} Q${hx - 2.5},${hy - 8} ${hx - 0.5},${hy - 6.5}`}
            fill="none"
            stroke={ink}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          <path
            d={`M${hx + 4.5},${hy - 6.5} Q${hx + 6.5},${hy - 8} ${hx + 8.5},${hy - 6.5}`}
            fill="none"
            stroke={ink}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          <ellipse cx={hx - 2} cy={hy - 3} rx={1.5} ry={2.1} fill={ink} />
          <ellipse cx={hx + 6.2} cy={hy - 3} rx={1.5} ry={2.1} fill={ink} />
          <circle cx={hx - 2.4} cy={hy - 3.7} r={0.6} fill="#fff" />
          <circle cx={hx + 5.8} cy={hy - 3.7} r={0.6} fill="#fff" />
          <path
            d={`M${hx + 2.2},${hy - 2} L${hx + 3.2},${hy + 0.5} L${hx + 1.6},${hy + 0.8}`}
            fill="none"
            stroke={skinS}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          {!C.beard ? (
            <path
              d={`M${hx + 0.2},${hy + 3.4} Q${hx + 2.8},${hy + 5.2} ${hx + 5.2},${hy + 3.2}`}
              fill="none"
              stroke={ink}
              strokeWidth={1.4}
              strokeLinecap="round"
            />
          ) : null}
        </>
      )}
      {C.glasses ? (
        <>
          <circle
            cx={hx - 2}
            cy={hy - 2.8}
            r={4.1}
            fill="rgba(255,255,255,0.18)"
            stroke={C.glasses}
            strokeWidth={1.6}
          />
          <circle
            cx={hx + 6.4}
            cy={hy - 2.8}
            r={4.1}
            fill="rgba(255,255,255,0.18)"
            stroke={C.glasses}
            strokeWidth={1.6}
          />
          <line
            x1={hx + 2.1}
            y1={hy - 3}
            x2={hx + 2.4}
            y2={hy - 3}
            stroke={C.glasses}
            strokeWidth={1.6}
          />
        </>
      ) : null}
      {C.scouter ? (
        <rect
          x={hx + 3}
          y={hy - 6}
          width={7.5}
          height={6}
          rx={1.5}
          fill="rgba(34,211,238,0.45)"
          stroke="#22d3ee"
          strokeWidth={1.4}
        />
      ) : null}
      {hairFront}
      {hatOrExtra}
      {C.beret ? (
        <path
          d={`M${hx - 13},${hy - 12} C${hx - 10},${hy - 24} ${hx + 13},${hy - 22} ${hx + 14},${hy - 11} Z`}
          fill={C.beret}
          stroke={ink}
          strokeWidth={1.9}
        />
      ) : null}
      {C.headphones ? (
        <>
          <path
            d={`M${hx - 10},${hy - 5} C${hx - 11},${hy - 21} ${hx + 10},${hy - 21} ${hx + 10},${hy - 6}`}
            fill="none"
            stroke="#2d2a4a"
            strokeWidth={3.2}
            strokeLinecap="round"
          />
          <ellipse
            cx={hx - 10.5}
            cy={hy - 2}
            rx={3.8}
            ry={5.5}
            fill="#2d2a4a"
            stroke={ink}
            strokeWidth={1.8}
          />
          <ellipse cx={hx - 10.5} cy={hy - 2} rx={1.8} ry={3} fill={C.headphones} />
        </>
      ) : null}
      <HeadLoadoutExtras
        hx={hx}
        hy={hy}
        backView={false}
        C={C}
        ink={ink}
        gear={gear}
        hasBugDuck={hasBugDuck}
      />
    </g>
  );
};

export const HairBehindBody: React.FC<{
  hx: number;
  hy: number;
  backView: boolean;
  charId: AgentId;
  C: CharacterOutfitPalette;
  ink: string;
}> = ({ hx, hy, backView, charId, C, ink }) => {
  if (backView) return null;
  if (charId === 'ara') {
    return (
      <g>
        <path
          d={`M${hx + 1},${hy - 10} L${hx + 11.6},${hy - 5.2} C${hx + 12.1},${hy + 0.8} ${hx + 11.2},${hy + 8.5} ${hx + 8.6},${hy + 15.5} L${hx + 1},${hy + 14} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <path
          d={`M${hx - 8},${hy + 2} L${hx + 9.2},${hy + 2.5} L${hx + 7.8},${hy + 13.5} L${hx - 8},${hy + 14} Z`}
          fill={C.hairS}
        />
        <path
          d={`M${hx - 6},${hy - 19.5} C${hx - 13.8},${hy - 17} ${hx - 16.6},${hy - 6} ${hx - 17.0},${hy + 5} C${hx - 17.4},${hy + 15} ${hx - 15.8},${hy + 23} ${hx - 12.2},${hy + 27.8} C${hx - 10.2},${hy + 29.6} ${hx - 7.2},${hy + 28.5} ${hx - 5.8},${hy + 25.5} C${hx - 4.2},${hy + 28} ${hx - 1.2},${hy + 26.8} ${hx + 0.4},${hy + 23} L${hx + 1},${hy + 11} L${hx + 1},${hy - 12} Z`}
          fill={C.hair}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
        <path
          d={`M${hx - 13.5},${hy + 1} C${hx - 14.6},${hy + 10} ${hx - 14.0},${hy + 19} ${hx - 11.2},${hy + 25.5}`}
          fill="none"
          stroke={ink}
          strokeWidth={1.1}
          opacity={0.38}
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (charId === 'remi') {
    return (
      <path
        d={`M${hx - 12.2},${hy - 6} C${hx - 14.5},${hy + 4} ${hx - 13.2},${hy + 15} ${hx - 7},${hy + 16} L${hx + 7.5},${hy + 15} C${hx + 12.2},${hy + 13} ${hx + 12.8},${hy + 3} ${hx + 11.5},${hy - 5} Z`}
        fill={C.hairS}
        stroke={ink}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    );
  }
  return null;
};
