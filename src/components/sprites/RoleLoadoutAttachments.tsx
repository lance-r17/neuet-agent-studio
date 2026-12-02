import type { ReactElement } from 'react';
import type { McpModuleId, PrimaryTerminalId, ThemePalette } from '../../engine/types';

export type McpWornSlotLayer = 'back' | 'front' | 'head' | 'waist';

export interface TerminalHeldItemProps {
  terminal: PrimaryTerminalId;
  backView?: boolean;
  T: ThemePalette;
}

export interface TerminalWalkingFolioProps {
  terminal: PrimaryTerminalId;
  backView?: boolean;
  T: ThemePalette;
}

export interface McpWornLayerProps {
  mcp: McpModuleId;
  layer: McpWornSlotLayer;
  backView: boolean;
  isSeated: boolean;
  T: ThemePalette;
  hx?: number;
  hy?: number;
  yTop?: number;
  yBot?: number;
}

interface AttachmentPalette {
  ink: string;
  surf: string;
  screen: string;
  metal: string;
  paper: string;
  strap: string;
  blue: string;
  pink: string;
  green: string;
  amber: string;
  violet: string;
}

function deriveAttachmentPalette(T: ThemePalette): AttachmentPalette {
  const isCyber = T.id === 'cyber';
  const isWater = T.id === 'watercolor';
  return {
    ink: T.ink,
    surf: isCyber ? '#2b264d' : isWater ? T.screenBg : '#f8fafc',
    screen: isCyber ? '#120f24' : isWater ? '#2c221d' : '#0f172a',
    metal: isCyber ? '#334155' : isWater ? '#c89b6e' : '#cbd5e1',
    paper: isCyber ? '#353154' : isWater ? '#f6ecda' : '#fef3c7',
    strap: isCyber ? '#22d3ee' : isWater ? '#5c4033' : '#1e293b',
    blue: isCyber ? '#22d3ee' : isWater ? '#4a8fa8' : '#3b82f6',
    pink: isCyber ? '#f43f8a' : isWater ? T.chart1 : '#ec4899',
    green: isCyber ? '#34d399' : isWater ? T.chart2 : '#10b981',
    amber: isCyber ? '#fbbf24' : isWater ? T.chart3 : '#f59e0b',
    violet: isCyber ? '#a855f7' : isWater ? '#8c6d53' : '#8b5cf6',
  };
}

export function TerminalHeldItem({
  terminal,
  backView = false,
  T,
}: TerminalHeldItemProps): ReactElement {
  const p = deriveAttachmentPalette(T);

  if (backView) {
    switch (terminal) {
      case 'term_dispatch':
        return (
          <g data-held-terminal={terminal} data-view="back">
            <polygon
              points="5,-41 14,-38 12,-29 3,-32"
              fill={p.paper}
              stroke={p.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <rect
              x={7.5}
              y={-41.5}
              width={4.2}
              height={2}
              rx={0.7}
              fill={p.metal}
              stroke={p.ink}
              strokeWidth={1.1}
            />
          </g>
        );
      case 'term_dev':
        return (
          <g data-held-terminal={terminal} data-view="back">
            <polygon
              points="4,-38 14,-42 18,-39 8,-35"
              fill={p.metal}
              stroke={p.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <polygon
              points="10,-41 17,-38 18,-47 11,-50"
              fill={p.screen}
              stroke={p.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <circle cx={14.2} cy={-44} r={1.1} fill={p.green} />
          </g>
        );
      case 'term_scanner':
        return (
          <g data-held-terminal={terminal} data-view="back">
            <polygon
              points="5,-42 14,-39 12,-29 3,-32"
              fill={p.surf}
              stroke={p.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <line x1={7} y1={-37} x2={11} y2={-36} stroke={p.blue} strokeWidth={1.5} />
          </g>
        );
      case 'term_canvas':
        return (
          <g data-held-terminal={terminal} data-view="back">
            <polygon
              points="4,-42 15,-38 12,-28 1,-32"
              fill={p.surf}
              stroke={p.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <line
              x1={11}
              y1={-39}
              x2={16}
              y2={-45}
              stroke={p.amber}
              strokeWidth={1.9}
              strokeLinecap="round"
            />
          </g>
        );
      case 'term_probe':
        return (
          <g data-held-terminal={terminal} data-view="back">
            <line
              x1={6}
              y1={-33}
              x2={10.5}
              y2={-38.5}
              stroke={p.ink}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <circle
              cx={13}
              cy={-41.5}
              r={4}
              fill={p.green}
              fillOpacity={0.28}
              stroke={p.ink}
              strokeWidth={1.5}
            />
          </g>
        );
    }
  }

  switch (terminal) {
    case 'term_dispatch':
      return (
        <g data-held-terminal={terminal} data-view="front">
          <polygon
            points="0,-50 12.5,-46.8 10.2,-33.8 -2.2,-37"
            fill={p.paper}
            stroke={p.ink}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <rect
            x={3.6}
            y={-50.6}
            width={5.2}
            height={2.4}
            rx={0.8}
            fill={p.metal}
            stroke={p.ink}
            strokeWidth={1.2}
          />
          <polygon
            points="2,-45.8 9.6,-43.8 9,-41.2 1.4,-43.2"
            fill={p.blue}
            stroke={p.ink}
            strokeWidth={1.1}
          />
          <line x1={1.6} y1={-40.2} x2={8.2} y2={-38.5} stroke={p.ink} strokeWidth={1.3} />
          <line x1={1.1} y1={-37.6} x2={6.8} y2={-36.2} stroke={p.pink} strokeWidth={1.4} />
        </g>
      );

    case 'term_dev':
      return (
        <g data-held-terminal={terminal} data-view="front">
          <polygon
            points="-1,-39 11,-44 19,-40 7,-35"
            fill={p.metal}
            stroke={p.ink}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <polygon
            points="11,-44 19,-40 21,-52 13,-56"
            fill={p.screen}
            stroke={T.id === 'cyber' ? p.blue : p.ink}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <polyline
            points="14.2,-50.5 16,-48.8 14,-47.2"
            fill="none"
            stroke={p.green}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1={16.5}
            y1={-46.2}
            x2={19}
            y2={-45}
            stroke={p.blue}
            strokeWidth={1.4}
            strokeLinecap="round"
          />
        </g>
      );

    case 'term_scanner':
      return (
        <g data-held-terminal={terminal} data-view="front">
          <polygon
            points="0,-50 12.6,-46.6 10.2,-33.6 -2.4,-37"
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <polygon
            points="1.8,-47.2 10.6,-44.8 9.2,-38.2 0.4,-40.6"
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.2}
          />
          <line x1={2.6} y1={-41.2} x2={3.2} y2={-43.6} stroke={p.blue} strokeWidth={1.8} />
          <line x1={5.1} y1={-40.5} x2={5.9} y2={-44.2} stroke={p.pink} strokeWidth={1.8} />
          <line x1={7.6} y1={-39.8} x2={8.6} y2={-44.8} stroke={p.green} strokeWidth={1.8} />
          <circle cx={4.2} cy={-36.5} r={1.2} fill={p.blue} stroke={p.ink} strokeWidth={1} />
        </g>
      );

    case 'term_canvas':
      return (
        <g data-held-terminal={terminal} data-view="front">
          <polygon
            points="-1.2,-49 13.2,-45 10.2,-33 -4.2,-37"
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <polygon
            points="0.8,-46.4 10.8,-43.6 8.6,-35.6 -1.4,-38.4"
            fill={p.pink}
            fillOpacity={0.24}
            stroke={p.ink}
            strokeWidth={1.2}
          />
          <circle cx={3.6} cy={-41.2} r={1.8} fill={p.blue} stroke={p.ink} strokeWidth={1.1} />
          <line
            x1={8.2}
            y1={-45.8}
            x2={14.5}
            y2={-53.2}
            stroke={p.amber}
            strokeWidth={2.1}
            strokeLinecap="round"
          />
        </g>
      );

    case 'term_probe':
      return (
        <g data-held-terminal={terminal} data-view="front">
          <line
            x1={3.5}
            y1={-37.5}
            x2={8.2}
            y2={-42.8}
            stroke={p.ink}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <circle
            cx={11.8}
            cy={-46.8}
            r={5.4}
            fill={p.green}
            fillOpacity={0.24}
            stroke={p.ink}
            strokeWidth={1.8}
          />
          <polyline
            points="9.6,-46.8 11.2,-45.2 14.2,-48.4"
            fill="none"
            stroke={p.green}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
  }
}

export function TerminalWalkingFolio({
  terminal,
  backView = false,
  T,
}: TerminalWalkingFolioProps): ReactElement {
  const p = deriveAttachmentPalette(T);
  const offsetX = backView ? 1.5 : 0;

  switch (terminal) {
    case 'term_dispatch':
      return (
        <g transform={`translate(${offsetX}, 0)`} data-walking-folio={terminal}>
          <polygon
            points="2,-44 11,-41 9,-32 0,-35"
            fill={p.paper}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <line x1={4.5} y1={-43.2} x2={8.5} y2={-41.8} stroke={p.blue} strokeWidth={1.8} />
          <circle cx={5.5} cy={-37.5} r={1.1} fill={p.amber} />
        </g>
      );

    case 'term_dev':
      return (
        <g transform={`translate(${offsetX}, 0)`} data-walking-folio={terminal}>
          <polygon
            points="2,-44.5 11.5,-41.5 9.5,-32 0,-35"
            fill={p.metal}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <line
            x1={3.4}
            y1={-39.8}
            x2={8.4}
            y2={-38.2}
            stroke={p.green}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </g>
      );

    case 'term_scanner':
      return (
        <g transform={`translate(${offsetX}, 0)`} data-walking-folio={terminal}>
          <polygon
            points="2,-44 11,-41 9,-32.2 0,-35.2"
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <rect
            x={3.8}
            y={-40.5}
            width={4.8}
            height={3.6}
            rx={0.8}
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.1}
          />
          <circle cx={8.2} cy={-35.2} r={1.1} fill={p.blue} />
        </g>
      );

    case 'term_canvas':
      return (
        <g transform={`translate(${offsetX}, 0)`} data-walking-folio={terminal}>
          <polygon
            points="1.8,-44.2 11.4,-41.2 9.2,-32 -0.2,-35"
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <line x1={2.8} y1={-39.5} x2={9.6} y2={-37.2} stroke={p.pink} strokeWidth={1.7} />
          <line
            x1={8.5}
            y1={-42}
            x2={11.8}
            y2={-45.5}
            stroke={p.amber}
            strokeWidth={1.7}
            strokeLinecap="round"
          />
        </g>
      );

    case 'term_probe':
      return (
        <g transform={`translate(${offsetX}, 0)`} data-walking-folio={terminal}>
          <polygon
            points="2.5,-43.5 10.5,-40.8 8.8,-32.5 0.8,-35.2"
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <circle
            cx={6}
            cy={-38}
            r={2.1}
            fill={p.green}
            stroke={p.ink}
            strokeWidth={1.1}
          />
        </g>
      );
  }
}

export function McpWornLayer({
  mcp,
  layer,
  backView,
  isSeated,
  T,
  hx = 0,
  hy,
  yTop,
  yBot,
}: McpWornLayerProps): ReactElement | null {
  const p = deriveAttachmentPalette(T);
  const resolvedHy = hy ?? (isSeated ? -56 : -68);
  const resolvedYTop = yTop ?? (isSeated ? -46 : -57);
  const resolvedYBot = yBot ?? (isSeated ? -15 : -28);

  switch (mcp) {
    case 'mcp_sandbox': {
      if (isSeated) return null;
      if (layer === 'back') {
        if (backView) {
          return (
            <g data-mcp-worn={mcp} data-layer={layer}>
              <path
                d="M-3.5,-53 C-3.5,-56 2.5,-56 2.5,-53"
                fill="none"
                stroke={p.ink}
                strokeWidth={1.8}
              />
              <rect
                x={-8.5}
                y={-53}
                width={15.5}
                height={19.5}
                rx={4.2}
                fill={p.metal}
                stroke={p.ink}
                strokeWidth={2}
              />
              <rect
                x={-6.2}
                y={-49.2}
                width={10.8}
                height={5.6}
                rx={1.4}
                fill={p.screen}
                stroke={p.ink}
                strokeWidth={1.3}
              />
              <circle cx={-3.4} cy={-46.4} r={1.2} fill={p.green} />
              <circle cx={0.4} cy={-46.4} r={1.2} fill={p.blue} />
              <rect
                x={-6}
                y={-41.2}
                width={10.4}
                height={4.8}
                rx={1.3}
                fill={p.green}
                fillOpacity={0.85}
                stroke={p.ink}
                strokeWidth={1.3}
              />
            </g>
          );
        }
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <path
              d="M-11,-53 C-15.8,-52 -16.2,-37 -10.5,-35 Z"
              fill={p.metal}
              stroke={p.ink}
              strokeWidth={1.9}
            />
            <circle cx={-13.2} cy={-45} r={1.2} fill={p.green} />
          </g>
        );
      }
      if (layer === 'front' && !backView) {
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <path
              d={`M-6.5,${resolvedYTop + 1} C-7.5,${resolvedYTop + 8} -7,${resolvedYTop + 15} -5.5,${resolvedYTop + 20}`}
              fill="none"
              stroke={p.strap}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
            <path
              d={`M6,${resolvedYTop + 1} C7,${resolvedYTop + 8} 6.5,${resolvedYTop + 15} 5,${resolvedYTop + 20}`}
              fill="none"
              stroke={p.strap}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
            <line
              x1={-6.2}
              y1={resolvedYTop + 11}
              x2={5.8}
              y2={resolvedYTop + 11}
              stroke={p.ink}
              strokeWidth={1.5}
            />
          </g>
        );
      }
      return null;
    }

    case 'mcp_memory': {
      if (isSeated) return null;
      if (layer === 'back') {
        if (backView) {
          return (
            <g transform="translate(-1, -44) rotate(-30)" data-mcp-worn={mcp} data-layer={layer}>
              <rect
                x={-3.6}
                y={-13}
                width={7.2}
                height={25}
                rx={2.8}
                fill={p.violet}
                stroke={p.ink}
                strokeWidth={1.9}
              />
              <rect
                x={-4}
                y={-13.5}
                width={8}
                height={4.2}
                rx={1.3}
                fill={p.screen}
                stroke={p.ink}
                strokeWidth={1.4}
              />
              <line x1={-1.8} y1={-4.5} x2={1.8} y2={-4.5} stroke={p.surf} strokeWidth={1.4} />
              <line x1={-1.8} y1={0.5} x2={1.8} y2={0.5} stroke={p.blue} strokeWidth={1.5} />
            </g>
          );
        }
        return (
          <g transform="translate(-10.5, -54) rotate(-28)" data-mcp-worn={mcp} data-layer={layer}>
            <rect
              x={-3.1}
              y={-6.2}
              width={6.2}
              height={12.4}
              rx={2.2}
              fill={p.violet}
              stroke={p.ink}
              strokeWidth={1.7}
            />
            <rect
              x={-3.4}
              y={-6.6}
              width={6.8}
              height={3.2}
              rx={1}
              fill={p.screen}
              stroke={p.ink}
              strokeWidth={1.3}
            />
          </g>
        );
      }
      if (layer === 'front' && !backView) {
        const midY = (resolvedYTop + resolvedYBot) * 0.5;
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <line
              x1={-7.5}
              y1={resolvedYTop + 1}
              x2={7.5}
              y2={resolvedYBot - 3}
              stroke={p.strap}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
            <circle
              cx={0}
              cy={midY - 1}
              r={2.3}
              fill={p.violet}
              stroke={p.ink}
              strokeWidth={1.3}
            />
          </g>
        );
      }
      return null;
    }

    case 'mcp_brand': {
      if (isSeated) return null;
      if (layer === 'back') {
        if (backView) {
          return (
            <g transform="translate(-1, -44) rotate(-32)" data-mcp-worn={mcp} data-layer={layer}>
              <rect
                x={-3.6}
                y={-13}
                width={7.2}
                height={25}
                rx={2.6}
                fill={p.pink}
                stroke={p.ink}
                strokeWidth={1.9}
              />
              <rect
                x={-3.6}
                y={-3}
                width={7.2}
                height={6}
                fill={p.amber}
                stroke={p.ink}
                strokeWidth={1.2}
              />
              <rect
                x={-3.9}
                y={-13.5}
                width={7.8}
                height={4}
                rx={1.2}
                fill={p.screen}
                stroke={p.ink}
                strokeWidth={1.4}
              />
            </g>
          );
        }
        return (
          <g transform="translate(-10.5, -54) rotate(-28)" data-mcp-worn={mcp} data-layer={layer}>
            <rect
              x={-3}
              y={-6}
              width={6}
              height={12}
              rx={2}
              fill={p.pink}
              stroke={p.ink}
              strokeWidth={1.7}
            />
            <rect
              x={-3.3}
              y={-6.5}
              width={6.6}
              height={3.2}
              rx={1}
              fill={p.screen}
              stroke={p.ink}
              strokeWidth={1.3}
            />
          </g>
        );
      }
      if (layer === 'front' && !backView) {
        const fanY = resolvedYTop + 10;
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <line
              x1={-7.5}
              y1={resolvedYTop + 1}
              x2={7.5}
              y2={resolvedYBot - 3}
              stroke={p.strap}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
            <g transform={`translate(-1.5, ${fanY})`}>
              <rect
                x={-2.2}
                y={-4}
                width={3.2}
                height={7}
                rx={0.9}
                fill={p.pink}
                stroke={p.ink}
                strokeWidth={1.1}
              />
              <rect
                x={-0.6}
                y={-4}
                width={3.2}
                height={7}
                rx={0.9}
                fill={p.amber}
                stroke={p.ink}
                strokeWidth={1.1}
                transform="rotate(15 0 3)"
              />
              <rect
                x={0.8}
                y={-4}
                width={3.2}
                height={7}
                rx={0.9}
                fill={p.blue}
                stroke={p.ink}
                strokeWidth={1.1}
                transform="rotate(30 1.5 3)"
              />
            </g>
          </g>
        );
      }
      return null;
    }

    case 'mcp_api': {
      if (isSeated || layer !== 'waist') return null;
      const beltY = resolvedYBot - 2.5;
      return (
        <g data-mcp-worn={mcp} data-layer={layer}>
          <line
            x1={-8.8}
            y1={beltY}
            x2={8.2}
            y2={beltY}
            stroke={p.ink}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <rect
            x={-7.5}
            y={beltY - 2.8}
            width={5.8}
            height={6.2}
            rx={1.5}
            fill={p.blue}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <rect
            x={1.2}
            y={beltY - 2.8}
            width={5.4}
            height={6.2}
            rx={1.5}
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <line x1={-1.7} y1={beltY - 0.8} x2={1.2} y2={beltY - 0.8} stroke={p.ink} strokeWidth={1.5} />
          <line x1={-1.7} y1={beltY + 1.4} x2={1.2} y2={beltY + 1.4} stroke={p.green} strokeWidth={1.5} />
        </g>
      );
    }

    case 'mcp_stylus_bridge': {
      if (isSeated) return null;
      if (layer === 'waist') {
        const hipY = resolvedYBot - 3.5;
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <rect
              x={backView ? 2.4 : 3.2}
              y={hipY}
              width={6.8}
              height={7.8}
              rx={1.7}
              fill={p.violet}
              stroke={p.ink}
              strokeWidth={1.5}
            />
            <line
              x1={backView ? 7.8 : 8.8}
              y1={hipY - 1.6}
              x2={backView ? 10.6 : 11.4}
              y2={hipY + 5.8}
              stroke={p.pink}
              strokeWidth={2}
              strokeLinecap="round"
            />
          </g>
        );
      }
      if (layer === 'front' && !backView) {
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <line
              x1={-5.5}
              y1={resolvedYTop + 2}
              x2={5.5}
              y2={resolvedYBot - 3}
              stroke={p.strap}
              strokeWidth={1.9}
              strokeLinecap="round"
            />
            <rect
              x={-1.8}
              y={resolvedYTop + 9.5}
              width={4.6}
              height={3.6}
              rx={1}
              fill={p.surf}
              stroke={p.ink}
              strokeWidth={1.2}
            />
          </g>
        );
      }
      return null;
    }

    case 'mcp_comms': {
      if (layer !== 'head') return null;
      if (backView) {
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <path
              d={`M${hx - 7.5},${resolvedHy - 15.2} C${hx - 1},${resolvedHy - 20.8} ${hx + 5.5},${resolvedHy - 13} ${hx + 4},${resolvedHy - 2}`}
              fill="none"
              stroke={p.ink}
              strokeWidth={2.4}
              strokeLinecap="round"
            />
            <rect
              x={hx + 1.4}
              y={resolvedHy - 3.2}
              width={4.4}
              height={6.8}
              rx={1.8}
              fill={p.blue}
              stroke={p.ink}
              strokeWidth={1.5}
            />
            <path
              d={`M${hx + 4.4},${resolvedHy + 1.4} Q${hx + 9.6},${resolvedHy + 3.8} ${hx + 11.4},${resolvedHy + 2.2}`}
              fill="none"
              stroke={p.ink}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            <circle
              cx={hx + 11.8}
              cy={resolvedHy + 2}
              r={1.7}
              fill={p.pink}
              stroke={p.ink}
              strokeWidth={1.1}
            />
          </g>
        );
      }
      return (
        <g data-mcp-worn={mcp} data-layer={layer}>
          <path
            d={`M${hx - 10.2},${resolvedHy - 4.8} C${hx - 11},${resolvedHy - 20.8} ${hx + 10},${resolvedHy - 20.8} ${hx + 10},${resolvedHy - 5.8}`}
            fill="none"
            stroke={p.ink}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <rect
            x={hx - 12.6}
            y={resolvedHy - 4.4}
            width={4.4}
            height={7.2}
            rx={1.9}
            fill={p.blue}
            stroke={p.ink}
            strokeWidth={1.6}
          />
          <path
            d={`M${hx - 9.6},${resolvedHy + 0.8} Q${hx - 4.8},${resolvedHy + 5.8} ${hx + 1.6},${resolvedHy + 4.8}`}
            fill="none"
            stroke={p.ink}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <circle
            cx={hx + 2.4}
            cy={resolvedHy + 4.8}
            r={1.7}
            fill={p.pink}
            stroke={p.ink}
            strokeWidth={1.1}
          />
        </g>
      );
    }

    case 'mcp_search': {
      if (layer !== 'head') return null;
      if (backView) {
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <rect
              x={hx + 5.8}
              y={resolvedHy - 5.8}
              width={6.2}
              height={5.2}
              rx={1.6}
              fill={p.blue}
              fillOpacity={0.5}
              stroke={p.ink}
              strokeWidth={1.5}
            />
            <line
              x1={hx + 3.6}
              y1={resolvedHy - 1.6}
              x2={hx + 6}
              y2={resolvedHy - 3}
              stroke={p.ink}
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          </g>
        );
      }
      return (
        <g data-mcp-worn={mcp} data-layer={layer}>
          <rect
            x={hx - 6.4}
            y={resolvedHy - 6.2}
            width={17.8}
            height={6}
            rx={2.5}
            fill={p.blue}
            fillOpacity={0.38}
            stroke={p.ink}
            strokeWidth={1.6}
          />
          <line
            x1={hx - 3.6}
            y1={resolvedHy - 3.2}
            x2={hx + 4.2}
            y2={resolvedHy - 3.2}
            stroke={p.surf}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          <circle
            cx={hx + 7.8}
            cy={resolvedHy - 3.2}
            r={1.5}
            fill={p.blue}
            stroke={p.ink}
            strokeWidth={1.1}
          />
        </g>
      );
    }

    case 'mcp_redteam': {
      if (layer !== 'head') return null;
      if (backView) {
        return (
          <g data-mcp-worn={mcp} data-layer={layer}>
            <rect
              x={hx + 5.6}
              y={resolvedHy - 6}
              width={6.6}
              height={5.6}
              rx={1.6}
              fill={p.screen}
              stroke={p.ink}
              strokeWidth={1.6}
            />
            <rect x={hx + 6.6} y={resolvedHy - 4.6} width={2.2} height={2.8} fill="#ef4444" />
            <rect x={hx + 9.2} y={resolvedHy - 4.6} width={2.2} height={2.8} fill={p.blue} />
          </g>
        );
      }
      return (
        <g data-mcp-worn={mcp} data-layer={layer}>
          <rect
            x={hx - 6.6}
            y={resolvedHy - 6.4}
            width={18.2}
            height={6.4}
            rx={2.4}
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.7}
          />
          <rect x={hx - 4.8} y={resolvedHy - 4.8} width={6.4} height={3.2} rx={0.8} fill="#ef4444" />
          <rect x={hx + 3.2} y={resolvedHy - 4.8} width={6.4} height={3.2} rx={0.8} fill={p.blue} />
        </g>
      );
    }
  }
}
