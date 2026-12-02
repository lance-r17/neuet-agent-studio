import type { ReactElement } from 'react';
import type {
  AgentId,
  McpModuleId,
  PrimaryTerminalId,
  ThemePalette,
} from '../../engine/types';

export type DeskDeploymentFacing = 'nw' | 'ne' | 'sw' | 'se';

export interface RoleDeskDeploymentProps {
  agentId: AgentId;
  terminal: PrimaryTerminalId;
  mcp: McpModuleId;
  T: ThemePalette;
  x?: number;
  y?: number;
  facing?: DeskDeploymentFacing;
}

interface DeskGearPalette {
  ink: string;
  surf: string;
  screen: string;
  metal: string;
  paper: string;
  cable: string;
  blue: string;
  pink: string;
  green: string;
  amber: string;
  violet: string;
}

function deriveDeskGearPalette(T: ThemePalette): DeskGearPalette {
  const isCyber = T.id === 'cyber';
  const isWater = T.id === 'watercolor';
  return {
    ink: T.ink,
    surf: isCyber ? '#2b264d' : isWater ? T.screenBg : '#f8fafc',
    screen: isCyber ? '#120f24' : isWater ? '#2c221d' : '#0f172a',
    metal: isCyber ? '#334155' : isWater ? '#c89b6e' : '#cbd5e1',
    paper: isCyber ? '#353154' : isWater ? '#f6ecda' : '#fef3c7',
    cable: T.cable1,
    blue: isCyber ? '#22d3ee' : isWater ? '#4a8fa8' : '#3b82f6',
    pink: isCyber ? '#f43f8a' : isWater ? T.chart1 : '#ec4899',
    green: isCyber ? '#34d399' : isWater ? T.chart2 : '#10b981',
    amber: isCyber ? '#fbbf24' : isWater ? T.chart3 : '#f59e0b',
    violet: isCyber ? '#a855f7' : isWater ? '#8c6d53' : '#8b5cf6',
  };
}

function renderDeskTerminal(terminal: PrimaryTerminalId, p: DeskGearPalette): ReactElement {
  switch (terminal) {
    case 'term_dispatch':
      return (
        <g data-desk-slot="terminal" transform="translate(-8, 0)">
          <polygon
            points="-7,0 2,-4.5 9,-0.5 0,4"
            fill={p.paper}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <rect
            x={-0.8}
            y={-4.6}
            width={3.6}
            height={1.8}
            rx={0.6}
            fill={p.metal}
            stroke={p.ink}
            strokeWidth={1.1}
          />
          <line x1={-3.5} y1={-0.6} x2={3.5} y2={-2.2} stroke={p.blue} strokeWidth={1.5} />
          <line x1={-2.2} y1={1.2} x2={3.2} y2={0} stroke={p.pink} strokeWidth={1.3} />
        </g>
      );

    case 'term_dev':
      return (
        <g data-desk-slot="terminal" transform="translate(-8, 0)">
          <polygon
            points="-7,0.5 2,-4 9,-0.5 0,4"
            fill={p.metal}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <polygon
            points="-7,0.5 2,-4 1,-12.5 -8,-8"
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <polyline
            points="-5.2,-6.5 -3.6,-5.8 -5,-4.4"
            fill="none"
            stroke={p.green}
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1={-2.8} y1={-5.8} x2={-0.4} y2={-6.8} stroke={p.blue} strokeWidth={1.3} />
        </g>
      );

    case 'term_scanner':
      return (
        <g data-desk-slot="terminal" transform="translate(-8, 0)">
          <polygon
            points="-7,0.5 2,-4 8.5,-0.5 -0.5,4"
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <polygon
            points="-5.5,-1 1.5,-4.5 1,-10.5 -6,-7"
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <line x1={-4.4} y1={-4.2} x2={-4.4} y2={-6.4} stroke={p.blue} strokeWidth={1.5} />
          <line x1={-2.4} y1={-4.8} x2={-2.4} y2={-7.8} stroke={p.pink} strokeWidth={1.5} />
          <line x1={-0.4} y1={-5.5} x2={-0.4} y2={-8.8} stroke={p.green} strokeWidth={1.5} />
        </g>
      );

    case 'term_canvas':
      return (
        <g data-desk-slot="terminal" transform="translate(-8, 0)">
          <polygon
            points="-8,0.5 2,-4.5 9.5,-0.5 -0.5,4.5"
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <polygon
            points="-5.8,0.2 1.6,-3.2 6.8,-0.6 -0.6,2.8"
            fill={p.pink}
            fillOpacity={0.28}
            stroke={p.ink}
            strokeWidth={1.1}
          />
          <line
            x1={4}
            y1={-4.5}
            x2={8.8}
            y2={-10.8}
            stroke={p.amber}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
        </g>
      );

    case 'term_probe':
      return (
        <g data-desk-slot="terminal" transform="translate(-8, 0)">
          <ellipse
            cx={0}
            cy={0.8}
            rx={6.4}
            ry={3}
            fill={p.metal}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <line
            x1={-2.5}
            y1={0}
            x2={0.5}
            y2={-4.2}
            stroke={p.ink}
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          <circle
            cx={2.2}
            cy={-7.2}
            r={4.2}
            fill={p.green}
            fillOpacity={0.26}
            stroke={p.ink}
            strokeWidth={1.6}
          />
          <polyline
            points="0.6,-7.2 1.8,-6 4,-8.4"
            fill="none"
            stroke={p.green}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
  }
}

function renderDeskMcp(mcp: McpModuleId, p: DeskGearPalette): ReactElement {
  switch (mcp) {
    case 'mcp_sandbox':
      return (
        <g data-desk-slot="mcp">
          <path
            d="M14,11 C8,10 5,4 1,1"
            fill="none"
            stroke={p.green}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <g transform="translate(20, 17)">
            <ellipse cx={0} cy={2.6} rx={7.8} ry={3.6} fill="rgba(15,23,42,0.18)" />
            <path
              d="M-2.6,-12.5 C-2.6,-15.2 2.6,-15.2 2.6,-12.5"
              fill="none"
              stroke={p.ink}
              strokeWidth={1.6}
            />
            <rect
              x={-6}
              y={-12.5}
              width={12}
              height={14}
              rx={3.4}
              fill={p.metal}
              stroke={p.ink}
              strokeWidth={1.7}
            />
            <rect
              x={-4.2}
              y={-9.5}
              width={8.4}
              height={4.4}
              rx={1.2}
              fill={p.screen}
              stroke={p.ink}
              strokeWidth={1.2}
            />
            <circle cx={-1.8} cy={-7.3} r={1} fill={p.green} />
            <circle cx={1.6} cy={-7.3} r={1} fill={p.blue} />
            <rect
              x={-4}
              y={-3.6}
              width={8}
              height={3.2}
              rx={1}
              fill={p.green}
              stroke={p.ink}
              strokeWidth={1.1}
            />
          </g>
        </g>
      );

    case 'mcp_brand':
      return (
        <g data-desk-slot="mcp">
          <g transform="translate(8, -2)">
            <rect
              x={-3.5}
              y={-5.5}
              width={3.6}
              height={7.5}
              rx={1}
              fill={p.pink}
              stroke={p.ink}
              strokeWidth={1.2}
              transform="rotate(-18 -1.5 1)"
            />
            <rect
              x={-1.2}
              y={-5.5}
              width={3.6}
              height={7.5}
              rx={1}
              fill={p.amber}
              stroke={p.ink}
              strokeWidth={1.2}
              transform="rotate(4 0.5 1)"
            />
            <rect
              x={1.2}
              y={-5.5}
              width={3.6}
              height={7.5}
              rx={1}
              fill={p.blue}
              stroke={p.ink}
              strokeWidth={1.2}
              transform="rotate(26 2.5 1)"
            />
          </g>
          <g transform="translate(20, 17) rotate(-12)">
            <ellipse cx={0} cy={2} rx={6} ry={2.8} fill="rgba(15,23,42,0.16)" />
            <rect
              x={-3.2}
              y={-16.5}
              width={6.4}
              height={17.5}
              rx={2.4}
              fill={p.pink}
              stroke={p.ink}
              strokeWidth={1.6}
            />
            <rect
              x={-3.5}
              y={-17}
              width={7}
              height={3.4}
              rx={1}
              fill={p.screen}
              stroke={p.ink}
              strokeWidth={1.3}
            />
          </g>
        </g>
      );

    case 'mcp_stylus_bridge':
      return (
        <g data-desk-slot="mcp" transform="translate(9, -2)">
          <polygon
            points="-5,0 1.5,-3.2 7,-0.4 0.5,2.8"
            fill={p.violet}
            fillOpacity={0.34}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <polyline
            points="-1.5,-0.8 -2.8,0 -1.5,0.8"
            fill="none"
            stroke={p.ink}
            strokeWidth={1.2}
            strokeLinecap="round"
          />
          <line
            x1={3.5}
            y1={-1.5}
            x2={6.8}
            y2={-8.8}
            stroke={p.pink}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </g>
      );

    case 'mcp_api':
      return (
        <g data-desk-slot="mcp" transform="translate(9, -2)">
          <path d="M-4,1 C-6,2 -7,1 -8,0" fill="none" stroke={p.cable} strokeWidth={1.5} />
          <rect
            x={-4.8}
            y={-4.5}
            width={4.6}
            height={6}
            rx={1.3}
            fill={p.blue}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <rect
            x={1.8}
            y={-4.5}
            width={4.4}
            height={6}
            rx={1.3}
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <line x1={-0.2} y1={-2.4} x2={1.8} y2={-2.4} stroke={p.ink} strokeWidth={1.6} />
          <line x1={-0.2} y1={-0.4} x2={1.8} y2={-0.4} stroke={p.green} strokeWidth={1.6} />
        </g>
      );

    case 'mcp_redteam':
      return (
        <g data-desk-slot="mcp" transform="translate(9, -2)">
          <rect
            x={-5.2}
            y={-5.2}
            width={10.8}
            height={6.6}
            rx={1.8}
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.5}
          />
          <rect x={-3.6} y={-3.6} width={3.6} height={3.2} rx={0.6} fill="#ef4444" />
          <rect x={0.6} y={-3.6} width={3.6} height={3.2} rx={0.6} fill={p.blue} />
          <line
            x1={3.8}
            y1={-5.2}
            x2={5.2}
            y2={-9.2}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </g>
      );

    case 'mcp_memory':
      return (
        <g data-desk-slot="mcp" transform="translate(9, -2)">
          <ellipse
            cx={0}
            cy={1}
            rx={5.2}
            ry={2.4}
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <rect
            x={-2.8}
            y={-11.5}
            width={5.6}
            height={12}
            rx={2.2}
            fill={p.violet}
            fillOpacity={0.42}
            stroke={p.ink}
            strokeWidth={1.5}
          />
          <rect
            x={-3.1}
            y={-12}
            width={6.2}
            height={2.8}
            rx={1}
            fill={p.screen}
            stroke={p.ink}
            strokeWidth={1.2}
          />
          <line x1={-1.4} y1={-6.4} x2={1.4} y2={-6.4} stroke={p.blue} strokeWidth={1.4} />
          <line x1={-1.4} y1={-3.8} x2={1.4} y2={-3.8} stroke={p.surf} strokeWidth={1.3} />
        </g>
      );

    case 'mcp_comms':
      return (
        <g data-desk-slot="mcp" transform="translate(9, -2)">
          <polygon
            points="-4.8,0.5 0,-2.2 4.8,0.5 0,3.2"
            fill={p.blue}
            stroke={p.ink}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <line
            x1={0}
            y1={-1.2}
            x2={0}
            y2={-8.4}
            stroke={p.ink}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <circle cx={0} cy={-9} r={1.6} fill={p.pink} stroke={p.ink} strokeWidth={1.1} />
          <path
            d="M-3.4,-7.5 C-5.2,-9 -5.2,-11 -3.4,-12.5M3.4,-7.5 C5.2,-9 5.2,-11 3.4,-12.5"
            fill="none"
            stroke={p.blue}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        </g>
      );

    case 'mcp_search':
      return (
        <g data-desk-slot="mcp" transform="translate(9, -2)">
          <ellipse
            cx={0}
            cy={1}
            rx={5.4}
            ry={2.5}
            fill={p.surf}
            stroke={p.ink}
            strokeWidth={1.4}
          />
          <polygon
            points="0,-10.5 4.4,-4.5 0,-0.5 -4.4,-4.5"
            fill={p.blue}
            fillOpacity={0.48}
            stroke={p.ink}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <circle cx={0} cy={-4.8} r={1.3} fill={p.surf} />
        </g>
      );
  }
}

export function RoleDeskDeployment({
  agentId,
  terminal,
  mcp,
  T,
  x = 0,
  y = 0,
  facing = 'se',
}: RoleDeskDeploymentProps): ReactElement {
  const palette = deriveDeskGearPalette(T);
  const flipX = facing === 'nw' || facing === 'sw' ? -1 : 1;
  const depthOffsetY = facing === 'nw' || facing === 'ne' ? -1.5 : 0;

  return (
    <g
      transform={`translate(${x}, ${y})`}
      data-testid={`desk-deployment-${agentId}`}
      data-terminal={terminal}
      data-mcp={mcp}
      data-facing={facing}
    >
      <g transform={`scale(${flipX}, 1) translate(0, ${depthOffsetY})`}>
        {renderDeskTerminal(terminal, palette)}
        {renderDeskMcp(mcp, palette)}
      </g>
    </g>
  );
}
