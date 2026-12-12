import { type KeyboardEvent, type ReactElement, useId } from 'react';
import type { ThemeId, ThemePalette } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import type { PropActivationEvent, PropEventHandlers } from './types';
import '../stage/versionDVisuals.css';

export type OutputMonumentLayoutMode = 'standard' | 'compact';

/**
 * Local coordinate origin:
 * - Anchor `(x, y)` at floor center of the Outbox Showcase Monument
 *   (in `Arcade & Supply` standard layout or compact layout beside Pitch & Strategy's Holo Roundtable).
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
  layoutMode?: OutputMonumentLayoutMode;
  arrivalProgress?: number;
}

function sanitizeToken(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampProgress(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return Math.min(1, Math.max(0, value));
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
  layoutMode = 'standard',
  arrivalProgress,
}: OutputOutboxStationProps): ReactElement {
  const reactId = sanitizeToken(useId());
  const prismGradId = `monument-prism-${reactId}`;
  const ringGradId = `monument-ring-${reactId}`;
  const haloGradId = `monument-halo-${reactId}`;

  const resolvedTheme: ThemeId = theme ?? T.id;
  const isCyber = resolvedTheme === 'cyber';
  const isWater = resolvedTheme === 'watercolor';
  const isCompact = layoutMode === 'compact';
  const ink = T.ink;

  const plinthTop = isCyber ? '#27384c' : isWater ? '#e6efe7' : '#ecfdf5';
  const plinthLeft = isCyber ? '#1d2b3a' : isWater ? '#b8d0c0' : '#d1fae5';
  const plinthRight = isCyber ? '#14202e' : isWater ? '#93b5a0' : '#a7f3d0';
  const collarFill = isCyber ? '#312e81' : isWater ? '#c5d8c8' : '#bbf7d0';
  const emeraldStroke = isCyber ? '#34d399' : '#059669';
  const emeraldBright = isCyber ? '#34d399' : '#10b981';
  const prismTop = isCyber ? '#67e8f9' : isWater ? '#a7f3d0' : '#6ee7b7';
  const prismLeft = isCyber ? '#22d3ee' : isWater ? '#5b9e7a' : '#10b981';
  const prismRight = isCyber ? '#0e7490' : isWater ? '#3f7d58' : '#047857';
  const plaqueBg = isCyber ? '#141f2d' : isWater ? '#fcf9f2' : '#ffffff';
  const plaqueSubBg = isCyber ? '#1d2d3e' : isWater ? '#edf3ee' : '#ecfdf5';
  const titleFill = isCyber ? '#6ee7b7' : '#065f46';
  const subFill = isCyber ? '#94a3b8' : '#047857';

  const headerText = `OUTPUT #${outputCount}`;
  const plaqueW = Math.max(92, Math.round(headerText.length * 5.8 + 42));
  const halfPlaqueW = plaqueW * 0.5;
  const clampedArrival = clampProgress(arrivalProgress);
  const arrivalPulse = clampedArrival !== null ? Math.sin(clampedArrival * Math.PI) : 0;

  const hasActivation = Boolean(onClick || events?.onClick);
  const activateOutbox = (ev: PropActivationEvent) => {
    events?.onClick?.(ev);
    onClick?.();
  };

  const handleClick = hasActivation ? activateOutbox : undefined;

  const handleKeyDown = hasActivation
    ? (ev: KeyboardEvent<SVGGElement>) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activateOutbox(ev);
        }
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
      data-layout-mode={layoutMode}
      data-arrival-active={clampedArrival !== null ? 'true' : 'false'}
      data-room={roomAttr}
      data-theme={resolvedTheme}
      filter="url(#softDrop)"
      role={handleClick ? 'button' : undefined}
      tabIndex={handleClick ? 0 : undefined}
      aria-label={
        events?.['aria-label'] ??
        `Verified Output Outbox | ${headerText} | Verified Archive`
      }
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onMouseEnter={events?.onMouseEnter}
      onMouseLeave={events?.onMouseLeave}
    >
      <defs>
        <linearGradient id={prismGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={prismTop} />
          <stop offset="55%" stopColor={prismLeft} />
          <stop offset="100%" stopColor={prismRight} />
        </linearGradient>
        <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={emeraldBright} stopOpacity={0.92} />
          <stop offset="50%" stopColor={prismTop} stopOpacity={0.98} />
          <stop offset="100%" stopColor={emeraldStroke} stopOpacity={0.9} />
        </linearGradient>
        <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={emeraldBright} stopOpacity={0.42} />
          <stop offset="100%" stopColor={emeraldBright} stopOpacity={0} />
        </radialGradient>
      </defs>

      {/* Ground shadow, active reception ring, and optional arrival receipt halo */}
      <ellipse
        cx={0}
        cy={isCompact ? 3 : 4.5}
        rx={isCompact ? 20 : 28.5}
        ry={isCompact ? 9.2 : 13.2}
        fill="rgba(15, 23, 42, 0.18)"
      />
      {active ? (
        <ellipse
          cx={0}
          cy={2}
          rx={isCompact ? 23.5 : 32.5}
          ry={isCompact ? 10.8 : 15.2}
          fill={emeraldBright}
          fillOpacity={isCyber ? 0.24 : 0.16}
          stroke={emeraldStroke}
          strokeWidth={1.65}
          strokeDasharray="5 3"
          className="anim-field-pulse"
        />
      ) : null}
      {clampedArrival !== null ? (
        <g data-testid="monument-arrival-halo" opacity={+(0.28 + 0.72 * arrivalPulse).toFixed(3)}>
          <ellipse
            cx={0}
            cy={isCompact ? -16 : -24}
            rx={(isCompact ? 16 : 22) + clampedArrival * 10}
            ry={(isCompact ? 7 : 9.5) + clampedArrival * 4.5}
            fill={`url(#${haloGradId})`}
            stroke={emeraldBright}
            strokeWidth={1.65}
            strokeDasharray="4 2.5"
          />
        </g>
      ) : null}

      {isCompact ? (
        /* Compact Orbital Showcase Monument for quad/lshape Floorplans */
        <g>
          {/* Low-footprint isometric showcase plinth */}
          <polygon
            points="-18,-2 0,7 0,-5 -18,-14"
            fill={plinthLeft}
            stroke={ink}
            strokeWidth={T.swOuter}
            strokeLinejoin="round"
          />
          <polygon
            points="0,7 18,-2 18,-14 0,-5"
            fill={plinthRight}
            stroke={ink}
            strokeWidth={T.swOuter}
            strokeLinejoin="round"
          />
          <polygon
            points="0,-23 18,-14 0,-5 -18,-14"
            fill={plinthTop}
            stroke={ink}
            strokeWidth={T.swOuter}
            strokeLinejoin="round"
          />
          <ellipse
            cx={0}
            cy={-14}
            rx={9.5}
            ry={4.2}
            fill={collarFill}
            stroke={ink}
            strokeWidth={1.45}
          />
          <ellipse cx={0} cy={-14.2} rx={5.2} ry={2.2} fill={emeraldBright} opacity={0.78} />

          {/* Back orbital ring arc, hovering archive prism, and front orbital ring arc */}
          <g data-testid="monument-orbital-ring">
            <path
              d="M -15 -23.5 A 15 5.4 0 0 1 15 -23.5"
              fill="none"
              stroke={emeraldStroke}
              strokeWidth={1.65}
              strokeLinecap="round"
              transform="rotate(-14 0 -23.5)"
            />
          </g>
          <g data-testid="monument-archive-prism" className="vd-maglev-float">
            <polygon
              points="0,-33 6.5,-24.5 0,-19.5"
              fill={prismLeft}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-33 -6.5,-24.5 0,-19.5"
              fill={prismTop}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-16.5 6.5,-24.5 0,-19.5"
              fill={prismRight}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-16.5 -6.5,-24.5 0,-19.5"
              fill={prismLeft}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
          </g>
          <path
            d="M -15 -23.5 A 15 5.4 0 0 0 15 -23.5"
            fill="none"
            stroke={`url(#${ringGradId})`}
            strokeWidth={1.65}
            strokeLinecap="round"
            transform="rotate(-14 0 -23.5)"
          />
          <circle cx={14.2} cy={-26.6} r={1.8} fill={emeraldBright} stroke={ink} strokeWidth={1.1} />

          {/* Compact OUTPUT #N marker */}
          <g transform="translate(0, -47)">
            <rect
              x={-36}
              y={-9}
              width={72}
              height={18}
              rx={7}
              fill={plaqueBg}
              stroke={active ? emeraldBright : emeraldStroke}
              strokeWidth={1.65}
            />
            <g transform="translate(-31, -6)">
              <VectorIconSvg icon="proto_handoff" size={12} theme={resolvedTheme} />
            </g>
            <text
              x={7}
              y={2.8}
              textAnchor="middle"
              fontSize={7.6}
              fontWeight={800}
              fill={titleFill}
            >
              {headerText}
            </text>
          </g>
        </g>
      ) : (
        /* Standard Architectural Orbital Showcase Monument */
        <g>
          {/* Stepped architectural isometric pedestal plinth */}
          <polygon
            points="-25,-3 0,9.5 0,-8.5 -25,-21"
            fill={plinthLeft}
            stroke={ink}
            strokeWidth={T.swOuter}
            strokeLinejoin="round"
          />
          <polygon
            points="0,9.5 25,-3 25,-21 0,-8.5"
            fill={plinthRight}
            stroke={ink}
            strokeWidth={T.swOuter}
            strokeLinejoin="round"
          />
          <polygon
            points="0,-33.5 25,-21 0,-8.5 -25,-21"
            fill={plinthTop}
            stroke={ink}
            strokeWidth={T.swOuter}
            strokeLinejoin="round"
          />

          {/* Sealed facade archive trim panels */}
          <polygon
            points="-20,-8.5 -4,-0.5 -4,-5.5 -20,-13.5"
            fill={plaqueBg}
            stroke={ink}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          <polygon
            points="4,-0.5 20,-8.5 20,-13.5 4,-5.5"
            fill={plaqueBg}
            stroke={ink}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          <circle
            cx={0}
            cy={0.5}
            r={3.1}
            fill={active ? emeraldBright : emeraldStroke}
            stroke={ink}
            strokeWidth={1.35}
          />

          {/* Top emitter collar bezel */}
          <polygon
            points="0,-29 14,-22 0,-15 -14,-22"
            fill={collarFill}
            stroke={ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <ellipse
            cx={0}
            cy={-22}
            rx={8.4}
            ry={3.7}
            fill={emeraldBright}
            fillOpacity={active ? 0.56 : 0.32}
            stroke={emeraldStroke}
            strokeWidth={1.3}
          />

          {/* Back orbital ring arc */}
          <g data-testid="monument-orbital-ring">
            <path
              d="M -21 -34 A 21 7.6 0 0 1 21 -34"
              fill="none"
              stroke={emeraldStroke}
              strokeWidth={1.9}
              strokeLinecap="round"
              transform="rotate(-15 0 -34)"
            />
            <path
              d="M -16.5 -34 A 16.5 5.8 0 0 1 16.5 -34"
              fill="none"
              stroke={prismTop}
              strokeWidth={1.15}
              strokeDasharray="3 2.5"
              transform="rotate(14 0 -34)"
            />
          </g>

          {/* Levitating holographic crystalline archive prism */}
          <g data-testid="monument-archive-prism" className="vd-maglev-float">
            <polygon
              points="0,-45.5 8.5,-34.5 0,-29"
              fill={prismLeft}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-45.5 -8.5,-34.5 0,-29"
              fill={prismTop}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-24.2 8.5,-34.5 0,-29"
              fill={prismRight}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-24.2 -8.5,-34.5 0,-29"
              fill={prismLeft}
              stroke={ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-39.5 3.6,-34.5 0,-31.4 -3.6,-34.5"
              fill="#ffffff"
              fillOpacity={0.34}
            />
          </g>

          {/* Front orbital ring arc + telemetry beads */}
          <path
            d="M -21 -34 A 21 7.6 0 0 0 21 -34"
            fill="none"
            stroke={`url(#${ringGradId})`}
            strokeWidth={2.05}
            strokeLinecap="round"
            transform="rotate(-15 0 -34)"
          />
          <circle cx={-19.8} cy={-29.4} r={2.1} fill={prismTop} stroke={ink} strokeWidth={1.2} />
          <circle cx={19.8} cy={-38.6} r={2.2} fill={emeraldBright} stroke={ink} strokeWidth={1.2} />

          {/* Architectural Ligne Claire Verified Archive header plaque */}
          <g transform="translate(0, -64)">
            <rect
              x={-halfPlaqueW}
              y={-12}
              width={plaqueW}
              height={27}
              rx={8}
              fill={ink}
              opacity={0.18}
            />
            <rect
              x={-halfPlaqueW}
              y={-14}
              width={plaqueW}
              height={27}
              rx={8}
              fill={plaqueBg}
              stroke={active ? emeraldBright : emeraldStroke}
              strokeWidth={1.85}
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
      )}
    </g>
  );
}
