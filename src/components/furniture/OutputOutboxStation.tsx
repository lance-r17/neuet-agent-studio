import type { MouseEvent, ReactElement } from 'react';
import type { ThemeId, ThemePalette } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import type { PropEventHandlers } from './types';

/**
 * Local coordinate origin:
 * - Anchor `(x, y)` at floor center of the Outbox Station in `Arcade & Supply`
 *   (e.g. `wPt(u0 + 4.15, v0 + 3.8, 0, center)` inside the `boxes_bin` footprint).
 */
export interface OutputOutboxStationProps {
  x: number;
  y: number;
  T: ThemePalette;
  theme?: ThemeId;
  outputCount: number;
  active?: boolean;
  onClick?: () => void;
  roomAttr?: string;
  events?: PropEventHandlers;
}

export function OutputOutboxStation({
  x,
  y,
  T,
  theme,
  outputCount,
  active = false,
  onClick,
  roomAttr,
  events,
}: OutputOutboxStationProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const isCyber = resolvedTheme === 'cyber';
  const isWater = resolvedTheme === 'watercolor';
  const ink = T.ink;

  const plinthTop = isCyber ? '#27384c' : isWater ? '#e6efe7' : '#ecfdf5';
  const plinthLeft = isCyber ? '#1d2b3a' : isWater ? '#b8d0c0' : '#d1fae5';
  const plinthRight = isCyber ? '#14202e' : isWater ? '#93b5a0' : '#a7f3d0';
  const emeraldStroke = isCyber ? '#34d399' : '#059669';
  const emeraldBright = isCyber ? '#34d399' : '#10b981';
  const plaqueBg = isCyber ? '#141f2d' : isWater ? '#fcf9f2' : '#ffffff';
  const plaqueSubBg = isCyber ? '#1d2d3e' : isWater ? '#edf3ee' : '#ecfdf5';
  const titleFill = isCyber ? '#6ee7b7' : '#065f46';
  const subFill = isCyber ? '#94a3b8' : '#047857';

  const headerText = `OUTPUT #${outputCount}`;
  const plaqueW = Math.max(92, Math.round(headerText.length * 5.8 + 42));
  const halfPlaqueW = plaqueW * 0.5;

  const handleClick =
    onClick || events?.onClick
      ? (ev: MouseEvent<SVGGElement>) => {
          events?.onClick?.(ev);
          onClick?.();
        }
      : undefined;

  return (
    <g
      transform={`translate(${x}, ${y})`}
      className="iso-prop"
      data-prop="boxes"
      data-testid="output-outbox-station"
      data-output-count={outputCount}
      data-active={active ? 'true' : 'false'}
      data-room={roomAttr}
      data-theme={resolvedTheme}
      filter="url(#softDrop)"
      aria-label={
        events?.['aria-label'] ??
        `Verified Output Outbox · ${headerText} · Verified Archive`
      }
      onClick={handleClick}
      onMouseEnter={events?.onMouseEnter}
      onMouseLeave={events?.onMouseLeave}
    >
      {/* Floor shadow & active reception ring */}
      <ellipse cx={0} cy={4} rx={29} ry={13.5} fill="rgba(15, 23, 42, 0.18)" />
      {active ? (
        <ellipse
          cx={0}
          cy={2}
          rx={32}
          ry={15}
          fill={emeraldBright}
          fillOpacity={isCyber ? 0.24 : 0.16}
          stroke={emeraldStroke}
          strokeWidth={1.6}
          strokeDasharray="5 3"
          className="anim-field-pulse"
        />
      ) : null}

      {/* Isometric Ligne Claire archive plinth (left face, right face, top face) */}
      <polygon
        points="-26,-4 0,9 0,-9 -26,-22"
        fill={plinthLeft}
        stroke={ink}
        strokeWidth={T.swOuter}
        strokeLinejoin="round"
      />
      <polygon
        points="0,9 26,-4 26,-22 0,-9"
        fill={plinthRight}
        stroke={ink}
        strokeWidth={T.swOuter}
        strokeLinejoin="round"
      />
      <polygon
        points="0,-35 26,-22 0,-9 -26,-22"
        fill={plinthTop}
        stroke={ink}
        strokeWidth={T.swOuter}
        strokeLinejoin="round"
      />

      {/* Recessed Output intake slot on top deck */}
      <polygon
        points="0,-29 15,-21.5 0,-14 -15,-21.5"
        fill={isCyber ? '#0f172a' : '#064e3b'}
        fillOpacity={active ? 0.92 : 0.72}
        stroke={emeraldStroke}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
      <line
        x1={-8}
        y1={-21.5}
        x2={8}
        y2={-21.5}
        stroke={active ? emeraldBright : '#94a3b8'}
        strokeWidth={2}
        strokeLinecap="round"
      />

      {/* Sealed verified Output cassette drawers on front faces */}
      <polygon
        points="-21,-9 -4,-0.5 -4,-5.5 -21,-14"
        fill={plaqueBg}
        stroke={ink}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      <polygon
        points="4,-0.5 21,-9 21,-14 4,-5.5"
        fill={plaqueBg}
        stroke={ink}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      <circle
        cx={0}
        cy={0}
        r={3.2}
        fill={active ? emeraldBright : emeraldStroke}
        stroke={ink}
        strokeWidth={1.3}
      />

      {/* Architectural Ligne Claire Verified Archive header plaque */}
      <line x1={-12} y1={-28} x2={-12} y2={-38} stroke={ink} strokeWidth={1.8} />
      <line x1={12} y1={-28} x2={12} y2={-38} stroke={ink} strokeWidth={1.8} />

      <g transform="translate(0, -50)">
        <rect
          x={-halfPlaqueW}
          y={-12}
          width={plaqueW}
          height={27}
          rx={8}
          fill={ink}
          opacity={0.2}
        />
        <rect
          x={-halfPlaqueW}
          y={-14}
          width={plaqueW}
          height={27}
          rx={8}
          fill={plaqueBg}
          stroke={active ? emeraldBright : emeraldStroke}
          strokeWidth={1.9}
        />
        <rect
          x={-halfPlaqueW + 4}
          y={-9.5}
          width={18}
          height={18}
          rx={5}
          fill={plaqueSubBg}
          stroke={ink}
          strokeWidth={1.1}
        />
        <g transform={`translate(${-halfPlaqueW + 5}, -8.5)`}>
          <VectorIconSvg icon="proto_handoff" size={16} theme={resolvedTheme} />
        </g>
        <text
          x={9}
          y={-2}
          textAnchor="middle"
          fontSize={8.8}
          fontWeight={800}
          fill={titleFill}
        >
          {headerText}
        </text>
        <text
          x={9}
          y={7.6}
          textAnchor="middle"
          fontSize={7.2}
          fontWeight={700}
          fill={subFill}
        >
          Verified Archive
        </text>
      </g>
    </g>
  );
}
