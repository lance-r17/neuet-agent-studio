import React from 'react';
import type { VectorIconId } from '../../engine/icons';
import { THEMES } from '../../engine/themes';
import type { ThemeId, ThemePalette } from '../../engine/types';
import { useOptionalWorkspaceTheme } from '../../store/workspaceStore';

export interface VectorIconSvgProps {
  icon: VectorIconId;
  size?: number;
  theme?: ThemeId;
  className?: string;
  title?: string;
  'aria-hidden'?: boolean;
}

interface IconPalette {
  ink: string;
  surf: string;
  surfAlt: string;
  screen: string;
  blue: string;
  pink: string;
  green: string;
  amber: string;
  violet: string;
  paper: string;
  metal: string;
  wood: string;
  woodShade: string;
  sofa: string;
}

function useResolvedIconTheme(explicitTheme?: ThemeId): ThemeId {
  return useOptionalWorkspaceTheme(explicitTheme, 'daylight');
}

function deriveIconPalette(T: ThemePalette): IconPalette {
  const isCyber = T.id === 'cyber';
  const isWater = T.id === 'watercolor';
  return {
    ink: T.ink,
    surf: isCyber ? '#2b264d' : isWater ? T.screenBg : '#f8fafc',
    surfAlt: isCyber ? T.deskTop : isWater ? T.chairMain : '#e2e8f0',
    screen: isCyber ? '#120f24' : isWater ? '#2c221d' : '#0f172a',
    blue: isCyber ? '#22d3ee' : isWater ? '#4a8fa8' : '#3b82f6',
    pink: isCyber ? '#f43f8a' : isWater ? T.chart1 : '#ec4899',
    green: isCyber ? '#34d399' : isWater ? T.chart2 : '#10b981',
    amber: isCyber ? '#fbbf24' : isWater ? T.chart3 : '#f59e0b',
    violet: isCyber ? '#a855f7' : isWater ? '#8c6d53' : '#8b5cf6',
    paper: isCyber ? '#353154' : isWater ? '#f6ecda' : '#fef3c7',
    metal: isCyber ? '#475569' : isWater ? '#b8a996' : '#cbd5e1',
    wood: T.woodTop,
    woodShade: T.woodSide,
    sofa: T.sofaMain,
  };
}

const ICON_RENDERERS: Record<VectorIconId, (p: IconPalette) => React.ReactNode> = {
  // 1. Role class emblems (6)
  class_engineer: (p) => (
    <>
      <rect x={3.5} y={5} width={25} height={21} rx={4.5} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <path d="M3.5 10.5H28.5" stroke={p.ink} strokeWidth={1.6} />
      <circle cx={7.2} cy={7.8} r={1.1} fill={p.pink} />
      <circle cx={10.4} cy={7.8} r={1.1} fill={p.amber} />
      <circle cx={13.6} cy={7.8} r={1.1} fill={p.green} />
      <path
        d="M11.5 15.2L8.2 18.2L11.5 21.2M20.5 15.2L23.8 18.2L20.5 21.2M17.2 14.2L14.8 22.2"
        fill="none"
        stroke={p.green}
        strokeWidth={2}
      />
    </>
  ),

  class_designer: (p) => (
    <>
      <rect x={4.5} y={6} width={21} height={19} rx={4} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <rect x={8} y={9.5} width={8} height={6} rx={1.5} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <line x1={8} y1={19} x2={18} y2={19} stroke={p.blue} strokeWidth={2} />
      <path
        d="M21 5L27.5 11.5L19.5 19.5L15 20.5L16 16L21 5Z"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.7}
      />
    </>
  ),

  class_pm: (p) => (
    <>
      <rect
        x={4}
        y={4}
        width={24}
        height={24}
        rx={6}
        fill={p.blue}
        fillOpacity={0.16}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <circle cx={16} cy={9.5} r={2.8} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={9.5} cy={21.5} r={2.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={22.5} cy={21.5} r={2.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
      <path d="M16 12.5V16M16 16L10.5 19M16 16L21.5 19" fill="none" stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  class_qa: (p) => (
    <>
      <path
        d="M16 3.8L26.5 7.8V15.5C26.5 21.8 21.8 26.4 16 28.5C10.2 26.4 5.5 21.8 5.5 15.5V7.8L16 3.8Z"
        fill={p.amber}
        fillOpacity={0.22}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path d="M11.5 16.2L14.6 19.4L21 12.6" fill="none" stroke={p.green} strokeWidth={2.2} />
    </>
  ),

  class_researcher: (p) => (
    <>
      <circle cx={16} cy={16} r={12} fill={p.blue} fillOpacity={0.14} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={16} r={7} fill="none" stroke={p.blue} strokeWidth={1.6} strokeDasharray="3 2" />
      <polygon points="16,7.5 19.2,16 16,24.5 12.8,16" fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={16} cy={16} r={2} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  class_debugger: (p) => (
    <>
      <rect
        x={4}
        y={4}
        width={24}
        height={24}
        rx={6}
        fill={p.amber}
        fillOpacity={0.16}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <path
        d="M9.5 20C9.5 23.2 13 24.5 17 24.5C21 24.5 23.2 22.4 22.8 19.2C22.5 17.5 20.8 17 19 17.4C17.8 17.7 16.5 17.5 15.8 16.4"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <circle cx={13.5} cy={13} r={4.2} fill={p.amber} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="9.5,12.2 6.5,13.4 9.5,14.5" fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={12.4} cy={12.3} r={0.95} fill={p.ink} />
      <path d="M15.2 20.4C17 19.5 19.5 19.8 20.2 21.2" fill="none" stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  // 2. Primary terminals (5)
  term_laptop: (p) => (
    <>
      <polygon points="6,21 26,21 29,26.5 3,26.5" fill={p.metal} stroke={p.ink} strokeWidth={1.8} />
      <rect x={6.5} y={6} width={19} height={15} rx={2.4} fill={p.screen} stroke={p.ink} strokeWidth={1.9} />
      <path d="M10.5 11.5L13.5 13.8L10.5 16.2M15.5 16.2H20.5" fill="none" stroke={p.green} strokeWidth={1.9} />
    </>
  ),

  term_tablet: (p) => (
    <>
      <polygon points="4.5,23.5 8,7.5 26.5,7.5 23,23.5" fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <polygon
        points="7.5,20.5 10,10.5 23.5,10.5 21,20.5"
        fill={p.pink}
        fillOpacity={0.22}
        stroke={p.ink}
        strokeWidth={1.6}
      />
      <circle cx={13} cy={15.5} r={2.4} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <line x1={20} y1={5} x2={27.5} y2={15.5} stroke={p.amber} strokeWidth={2.2} />
    </>
  ),

  term_clipboard: (p) => (
    <>
      <rect x={6.5} y={5.5} width={19} height={23} rx={3.2} fill={p.paper} stroke={p.ink} strokeWidth={1.9} />
      <rect x={11.5} y={3.2} width={9} height={4.5} rx={1.5} fill={p.metal} stroke={p.ink} strokeWidth={1.6} />
      <rect x={10} y={10.5} width={12} height={4} rx={1} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <line x1={10} y1={18} x2={21} y2={18} stroke={p.ink} strokeWidth={1.6} />
      <line x1={10} y1={22} x2={17.5} y2={22} stroke={p.pink} strokeWidth={1.8} />
    </>
  ),

  term_scanner: (p) => (
    <>
      <rect x={6} y={4.5} width={20} height={23} rx={3.5} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <rect x={9} y={8} width={14} height={11} rx={2} fill={p.screen} stroke={p.ink} strokeWidth={1.4} />
      <rect x={11} y={13} width={2.5} height={4.5} fill={p.blue} />
      <rect x={14.8} y={10.5} width={2.5} height={7} fill={p.pink} />
      <rect x={18.6} y={9.2} width={2.5} height={8.3} fill={p.green} />
      <line x1={9.8} y1={20.8} x2={22.2} y2={20.8} stroke={p.surfAlt} strokeWidth={1.3} strokeLinecap="round" />
      <circle cx={16} cy={23.6} r={1.8} fill={p.blue} stroke={p.ink} strokeWidth={1.3} />
    </>
  ),

  term_gamepad: (p) => (
    <>
      <path
        d="M6.2 11.5C6.2 8.8 8.5 7.5 11.4 7.5H20.6C23.5 7.5 25.8 8.8 25.8 11.5L27.4 20.5C27.9 23.4 25.4 25.4 22.9 24.3L19.6 21.2H12.4L9.1 24.3C6.6 25.4 4.1 23.4 4.6 20.5L6.2 11.5Z"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path d="M9.5 14.5H13.5M11.5 12.5V16.5" stroke={p.ink} strokeWidth={1.9} />
      <rect x={14.6} y={10.5} width={2.8} height={2} rx={0.8} fill={p.green} />
      <circle cx={20} cy={13.5} r={1.6} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={22.6} cy={16} r={1.6} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  // 2b. Role-locked loadouts and governance kit (21)
  role_orchestrator: (p) => (
    <>
      <rect
        x={4}
        y={4}
        width={24}
        height={24}
        rx={6}
        fill={p.blue}
        fillOpacity={0.16}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <circle cx={16} cy={9.5} r={2.8} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={9.5} cy={21.5} r={2.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={22.5} cy={21.5} r={2.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
      <path
        d="M16 12.5V16M16 16L10.5 19M16 16L21.5 19"
        fill="none"
        stroke={p.ink}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={16} cy={16} r={1.5} fill={p.amber} stroke={p.ink} strokeWidth={1.3} />
    </>
  ),

  role_builder: (p) => (
    <>
      <rect x={3.5} y={5} width={25} height={21} rx={4.5} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <path d="M3.5 10.5H28.5" stroke={p.ink} strokeWidth={1.6} />
      <circle cx={7.2} cy={7.8} r={1} fill={p.pink} />
      <circle cx={10.4} cy={7.8} r={1} fill={p.amber} />
      <circle cx={13.6} cy={7.8} r={1} fill={p.green} />
      <path
        d="M11.5 15.2L8.2 18.2L11.5 21.2M20.5 15.2L23.8 18.2L20.5 21.2M17.2 14.2L14.8 22.2"
        fill="none"
        stroke={p.green}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  role_strategist: (p) => (
    <>
      <circle cx={16} cy={16} r={12} fill={p.blue} fillOpacity={0.14} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={16} r={7} fill="none" stroke={p.blue} strokeWidth={1.5} strokeDasharray="3 2" />
      <polygon
        points="16,7.5 19.2,16 16,24.5 12.8,16"
        fill={p.blue}
        stroke={p.ink}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <circle cx={16} cy={16} r={2} fill={p.surf} stroke={p.ink} strokeWidth={1.3} />
    </>
  ),

  role_creator: (p) => (
    <>
      <rect x={4.5} y={6} width={21} height={19} rx={4} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <rect x={8} y={9.5} width={8} height={6} rx={1.5} fill={p.pink} stroke={p.ink} strokeWidth={1.3} />
      <line x1={8} y1={19} x2={18} y2={19} stroke={p.blue} strokeWidth={2} strokeLinecap="round" />
      <path
        d="M21 5L27.5 11.5L19.5 19.5L15 20.5L16 16L21 5Z"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </>
  ),

  role_auditor: (p) => (
    <>
      <path
        d="M16 3.8L26.5 7.8V15.5C26.5 21.8 21.8 26.4 16 28.5C10.2 26.4 5.5 21.8 5.5 15.5V7.8L16 3.8Z"
        fill={p.amber}
        fillOpacity={0.2}
        stroke={p.ink}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <path
        d="M11.5 16.2L14.6 19.4L21 12.6"
        fill="none"
        stroke={p.green}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  term_dispatch: (p) => (
    <>
      <rect x={6.5} y={5.5} width={19} height={23} rx={3.2} fill={p.paper} stroke={p.ink} strokeWidth={1.9} />
      <rect x={11.5} y={3.2} width={9} height={4.5} rx={1.5} fill={p.metal} stroke={p.ink} strokeWidth={1.6} />
      <rect x={10} y={10.5} width={12} height={4} rx={1} fill={p.blue} stroke={p.ink} strokeWidth={1.2} />
      <line x1={10} y1={18} x2={21} y2={18} stroke={p.ink} strokeWidth={1.6} strokeLinecap="round" />
      <line x1={10} y1={22} x2={17.5} y2={22} stroke={p.pink} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),

  term_dev: (p) => (
    <>
      <polygon
        points="6,21 26,21 29,26.5 3,26.5"
        fill={p.metal}
        stroke={p.ink}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <rect x={6.5} y={6} width={19} height={15} rx={2.4} fill={p.screen} stroke={p.ink} strokeWidth={1.9} />
      <path
        d="M10.5 11.5L13.5 13.8L10.5 16.2M15.5 16.2H20.5"
        fill="none"
        stroke={p.green}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  term_canvas: (p) => (
    <>
      <polygon
        points="4.5,23.5 8,7.5 26.5,7.5 23,23.5"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <polygon
        points="7.5,20.5 10,10.5 23.5,10.5 21,20.5"
        fill={p.pink}
        fillOpacity={0.22}
        stroke={p.ink}
        strokeWidth={1.3}
      />
      <line x1={20} y1={5} x2={27.5} y2={15.5} stroke={p.amber} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={13} cy={15.5} r={2.4} fill={p.blue} stroke={p.ink} strokeWidth={1.2} />
    </>
  ),

  term_probe: (p) => (
    <>
      <circle cx={14.5} cy={14.5} r={8.5} fill={p.green} fillOpacity={0.18} stroke={p.ink} strokeWidth={2} />
      <path
        d="M11.5 14.5L13.8 16.8L18 12.2"
        fill="none"
        stroke={p.green}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1={20.8} y1={20.8} x2={27} y2={27} stroke={p.ink} strokeWidth={3.2} strokeLinecap="round" />
    </>
  ),

  mcp_comms: (p) => (
    <>
      <path
        d="M7.5 17V14.5C7.5 9.8 11.3 6 16 6C20.7 6 24.5 9.8 24.5 14.5V17"
        fill="none"
        stroke={p.ink}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <rect x={5} y={14} width={4.5} height={7.5} rx={2} fill={p.blue} stroke={p.ink} strokeWidth={1.7} />
      <rect x={22.5} y={14} width={4.5} height={7.5} rx={2} fill={p.blue} stroke={p.ink} strokeWidth={1.7} />
      <path d="M9.5 20.5C10.5 24.5 14 25.5 17.5 25.2" fill="none" stroke={p.ink} strokeWidth={1.9} strokeLinecap="round" />
      <circle cx={18.5} cy={25.2} r={2} fill={p.pink} stroke={p.ink} strokeWidth={1.3} />
    </>
  ),

  mcp_memory: (p) => (
    <>
      <g transform="rotate(-24 16 16)">
        <rect
          x={10.5}
          y={4.5}
          width={11}
          height={23}
          rx={3.5}
          fill={p.violet}
          fillOpacity={0.28}
          stroke={p.ink}
          strokeWidth={1.9}
        />
        <rect x={10} y={4.5} width={12} height={4.8} rx={1.6} fill={p.screen} stroke={p.ink} strokeWidth={1.6} />
        <line x1={13} y1={13.5} x2={19} y2={13.5} stroke={p.ink} strokeWidth={1.6} strokeLinecap="round" />
        <line x1={13} y1={17.5} x2={19} y2={17.5} stroke={p.blue} strokeWidth={1.8} strokeLinecap="round" />
      </g>
    </>
  ),

  mcp_sandbox: (p) => (
    <>
      <path d="M12 6.5C12 4.2 20 4.2 20 6.5" fill="none" stroke={p.ink} strokeWidth={2} />
      <rect x={7} y={6.5} width={18} height={20.5} rx={4.5} fill={p.metal} stroke={p.ink} strokeWidth={1.9} />
      <rect x={10} y={11} width={12} height={6} rx={1.5} fill={p.screen} stroke={p.ink} strokeWidth={1.3} />
      <circle cx={12.8} cy={14} r={1.4} fill={p.green} />
      <circle cx={16.4} cy={14} r={1.4} fill={p.blue} />
      <rect
        x={10.5}
        y={19.5}
        width={11}
        height={4.2}
        rx={1.2}
        fill={p.green}
        fillOpacity={0.85}
        stroke={p.ink}
        strokeWidth={1.2}
      />
    </>
  ),

  mcp_api: (p) => (
    <>
      <rect x={5} y={10} width={9.5} height={12} rx={2.5} fill={p.blue} stroke={p.ink} strokeWidth={1.8} />
      <rect x={18.5} y={10} width={8.5} height={12} rx={2.5} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <line x1={14.5} y1={13.5} x2={18.5} y2={13.5} stroke={p.ink} strokeWidth={2.2} />
      <line x1={14.5} y1={18.5} x2={18.5} y2={18.5} stroke={p.ink} strokeWidth={2.2} />
    </>
  ),

  mcp_search: (p) => (
    <>
      <rect
        x={4}
        y={11}
        width={24}
        height={9.5}
        rx={4.2}
        fill={p.blue}
        fillOpacity={0.32}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <line x1={8} y1={15.8} x2={15} y2={15.8} stroke={p.surf} strokeWidth={1.8} strokeLinecap="round" />
      <circle cx={21} cy={15.8} r={2.4} fill={p.blue} stroke={p.ink} strokeWidth={1.4} />
    </>
  ),

  mcp_brand: (p) => (
    <>
      <rect x={6} y={7} width={8.5} height={19} rx={2} fill={p.pink} stroke={p.ink} strokeWidth={1.8} />
      <rect
        x={11.5}
        y={7}
        width={8.5}
        height={19}
        rx={2}
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.8}
        transform="rotate(12 11.5 26)"
      />
      <rect
        x={15.5}
        y={7}
        width={8.5}
        height={19}
        rx={2}
        fill={p.blue}
        stroke={p.ink}
        strokeWidth={1.8}
        transform="rotate(24 15.5 26)"
      />
      <circle cx={10.2} cy={22.5} r={1.4} fill={p.surf} />
    </>
  ),

  mcp_redteam: (p) => (
    <>
      <rect x={4} y={11} width={24} height={10} rx={4} fill={p.screen} stroke={p.ink} strokeWidth={1.9} />
      <path d="M6.5 13.5H15V18.5H6.5Z" fill="#ef4444" />
      <path d="M17 13.5H25.5V18.5H17Z" fill={p.blue} />
    </>
  ),

  mcp_stylus_bridge: (p) => (
    <>
      <rect
        x={4.5}
        y={8}
        width={15}
        height={16}
        rx={3}
        fill={p.violet}
        fillOpacity={0.22}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <path
        d="M9.5 13.5L7.2 16L9.5 18.5M14.5 13.5L16.8 16L14.5 18.5"
        fill="none"
        stroke={p.ink}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <path
        d="M21.5 6.5L27.5 12.5L19.5 24.5L15.5 25.5L16.5 21.5L21.5 6.5Z"
        fill={p.pink}
        stroke={p.ink}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </>
  ),

  proto_hitl: (p) => (
    <>
      <rect x={6} y={13.5} width={20} height={13.5} rx={3.2} fill={p.amber} stroke={p.ink} strokeWidth={1.9} />
      <path
        d="M10.5 13.5V9.5C10.5 6.5 13 4.5 16 4.5C19 4.5 21.5 6.5 21.5 9.5V13.5"
        fill="none"
        stroke={p.ink}
        strokeWidth={2.1}
        strokeLinecap="round"
      />
      <circle cx={16} cy={20} r={2.2} fill={p.surf} stroke={p.ink} strokeWidth={1.5} />
    </>
  ),

  proto_consensus: (p) => (
    <>
      <polygon
        points="16,4.5 26.5,11 26.5,21 16,27.5 5.5,21 5.5,11"
        fill={p.blue}
        fillOpacity={0.18}
        stroke={p.ink}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <line x1={16} y1={4.5} x2={16} y2={16} stroke={p.ink} strokeWidth={1.5} />
      <line x1={26.5} y1={21} x2={16} y2={16} stroke={p.ink} strokeWidth={1.5} />
      <line x1={5.5} y1={21} x2={16} y2={16} stroke={p.ink} strokeWidth={1.5} />
      <circle cx={16} cy={16} r={3} fill={p.pink} stroke={p.ink} strokeWidth={1.5} />
    </>
  ),

  proto_pair: (p) => (
    <>
      <circle cx={11.5} cy={16} r={6.5} fill={p.blue} fillOpacity={0.22} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={20.5} cy={16} r={6.5} fill={p.green} fillOpacity={0.22} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={16} r={2.2} fill={p.amber} stroke={p.ink} strokeWidth={1.3} />
    </>
  ),

  proto_handoff: (p) => (
    <>
      <path
        d="M4.5 9.5H13L15.5 12H27.5V25H4.5V9.5Z"
        fill={p.paper}
        stroke={p.ink}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <path
        d="M11.5 17.5H20.5M17.5 14.5L20.8 17.5L17.5 20.5"
        fill="none"
        stroke={p.blue}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  // 3. Secondary gear (5)
  gear_none: (p) => (
    <>
      <path
        d="M16 4.5L18.8 13.2L27.5 16L18.8 18.8L16 27.5L13.2 18.8L4.5 16L13.2 13.2L16 4.5Z"
        fill={p.blue}
        fillOpacity={0.22}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <circle cx={16} cy={16} r={2.6} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <line x1={7} y1={7.5} x2={9.2} y2={9.7} stroke={p.pink} strokeWidth={1.8} />
      <line x1={25} y1={24.5} x2={22.8} y2={22.3} stroke={p.green} strokeWidth={1.8} />
    </>
  ),

  gear_backpack: (p) => (
    <>
      <path d="M12 6.5C12 4.2 20 4.2 20 6.5" fill="none" stroke={p.ink} strokeWidth={2} />
      <rect x={7} y={6.5} width={18} height={20.5} rx={4.5} fill={p.woodShade} stroke={p.ink} strokeWidth={1.9} />
      <rect x={10} y={11} width={12} height={6} rx={1.5} fill={p.screen} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={12.8} cy={14} r={1.4} fill={p.green} />
      <circle cx={16.4} cy={14} r={1.4} fill={p.blue} />
      <rect x={10.5} y={19.5} width={11} height={4.2} rx={1.2} fill={p.green} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  gear_sketch_tube: (p) => (
    <>
      <path d="M9.5 11C5.5 14.5 6 21.5 11.5 23.5" fill="none" stroke={p.ink} strokeWidth={1.8} />
      <g transform="rotate(-24 16 16)">
        <rect x={10.5} y={5} width={11} height={22} rx={3.2} fill={p.pink} stroke={p.ink} strokeWidth={1.9} />
        <rect x={9.8} y={4.5} width={12.4} height={4.8} rx={1.6} fill={p.screen} stroke={p.ink} strokeWidth={1.6} />
        <rect x={12.5} y={13} width={7} height={5} rx={1} fill={p.paper} stroke={p.ink} strokeWidth={1.6} />
      </g>
    </>
  ),

  gear_headset_mic: (p) => (
    <>
      <path d="M7.5 17V14.5C7.5 9.8 11.3 6 16 6C20.7 6 24.5 9.8 24.5 14.5V17" fill="none" stroke={p.ink} strokeWidth={2.1} />
      <rect x={5} y={14} width={4.5} height={7.5} rx={2} fill={p.blue} stroke={p.ink} strokeWidth={1.7} />
      <rect x={22.5} y={14} width={4.5} height={7.5} rx={2} fill={p.blue} stroke={p.ink} strokeWidth={1.7} />
      <path d="M9.5 20.5C10.5 24.5 14 25.5 17.5 25.2" fill="none" stroke={p.ink} strokeWidth={1.9} />
      <circle cx={18.5} cy={25.2} r={2} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  gear_visor: (p) => (
    <>
      <path
        d="M4.5 12C4.5 9.8 6.5 8.5 9 8.5H23C25.5 8.5 27.5 9.8 27.5 12V17.5C27.5 20 25.2 21.5 22.5 21.5H19L16 18.5L13 21.5H9.5C6.8 21.5 4.5 20 4.5 17.5V12Z"
        fill={p.blue}
        fillOpacity={0.34}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <line x1={8.5} y1={14} x2={15.5} y2={14} stroke={p.surf} strokeWidth={1.8} />
      <circle cx={21} cy={14.5} r={2.3} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  // 4. Desk relics (6)
  relic_espresso: (p) => (
    <>
      <ellipse cx={14.5} cy={26.2} rx={10.2} ry={2.2} fill={p.metal} stroke={p.ink} strokeWidth={1.7} />
      <path
        d="M7.5 12.5H21.5V20.2C21.5 23.6 18.5 25.2 14.5 25.2C10.5 25.2 7.5 23.6 7.5 20.2V12.5Z"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <rect x={8.5} y={13.5} width={12} height={3.2} fill={p.amber} />
      <path
        d="M21.5 14.8H24.2C25.8 14.8 26.8 16 26.8 17.4C26.8 18.8 25.8 20 24.2 20H21.5"
        fill="none"
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path d="M11.5 5.8C10.5 7.2 12.5 8 11.5 9.5M17 5C16 6.6 18 7.6 17 9.5" fill="none" stroke={p.pink} strokeWidth={1.8} />
    </>
  ),

  relic_rubber_duck: (p) => (
    <>
      <ellipse cx={16.5} cy={26.5} rx={9.5} ry={2} fill={p.blue} fillOpacity={0.25} />
      <path
        d="M7.2 19.5C7.2 24.2 11.8 26.2 17.2 26.2C22.8 26.2 25.8 23.2 25.2 18.8C24.9 16.8 22.8 16.2 20.8 16.8C19.2 17.2 17.4 17 16.4 15.6"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <circle cx={13.4} cy={11.8} r={5} fill={p.amber} stroke={p.ink} strokeWidth={1.9} />
      <polygon points="8.6,11 4.4,12.4 8.6,13.8" fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={12} cy={11} r={1.1} fill={p.ink} />
      <path d="M14.5 20C17 18.8 20.4 19.4 21.4 21.4" fill="none" stroke={p.ink} strokeWidth={1.7} />
    </>
  ),

  relic_boba: (p) => (
    <>
      <line x1={18} y1={4.2} x2={15.2} y2={14} stroke={p.pink} strokeWidth={2.2} />
      <polygon points="9,10.5 23,10.5 20.8,27 11.2,27" fill={p.paper} stroke={p.ink} strokeWidth={1.9} />
      <line x1={7.8} y1={10.5} x2={24.2} y2={10.5} stroke={p.ink} strokeWidth={2} />
      <path d="M10.2 16Q16 17.8 21.8 16" fill="none" stroke={p.amber} strokeWidth={1.8} />
      <circle cx={13.5} cy={23.8} r={1.3} fill={p.ink} />
      <circle cx={16} cy={24.4} r={1.3} fill={p.ink} />
      <circle cx={18.5} cy={23.8} r={1.3} fill={p.ink} />
    </>
  ),

  relic_energy_soda: (p) => (
    <>
      <rect x={9.5} y={5.5} width={13} height={21.5} rx={2.8} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <rect x={10.5} y={8.5} width={11} height={15.5} fill={p.blue} fillOpacity={0.26} />
      <line x1={10.5} y1={8.5} x2={21.5} y2={8.5} stroke={p.ink} strokeWidth={1.6} />
      <line x1={10.5} y1={24} x2={21.5} y2={24} stroke={p.ink} strokeWidth={1.6} />
      <polygon
        points="17.2,10.5 12.8,16.5 16.2,16.5 14.8,22.2 19.2,16.2 15.8,16.2"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.6}
      />
    </>
  ),

  relic_mini_drone: (p) => (
    <>
      <ellipse cx={7.5} cy={10.5} rx={4.2} ry={1.6} fill={p.blue} fillOpacity={0.35} stroke={p.ink} strokeWidth={1.6} />
      <ellipse cx={24.5} cy={10.5} rx={4.2} ry={1.6} fill={p.blue} fillOpacity={0.35} stroke={p.ink} strokeWidth={1.6} />
      <path d="M9.5 12L13 15M22.5 12L19 15M11.5 21.5L9.5 25M20.5 21.5L22.5 25" stroke={p.ink} strokeWidth={1.8} />
      <ellipse cx={16} cy={17.5} rx={6.8} ry={4.5} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={17.8} r={2} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  relic_succulent: (p) => (
    <>
      <path d="M12.5 17.5V11.5C12.5 8.8 19.5 8.8 19.5 11.5V17.5Z" fill={p.green} stroke={p.ink} strokeWidth={1.8} />
      <path d="M19.5 14H22C23.2 14 23.8 13.2 23.8 12V10.5" fill="none" stroke={p.ink} strokeWidth={2} />
      <circle cx={16} cy={7.2} r={2} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <polygon points="9.8,19.5 22.2,19.5 20.4,27.2 11.6,27.2" fill={p.pink} stroke={p.ink} strokeWidth={1.8} />
      <rect x={8.8} y={17} width={14.4} height={2.8} rx={1.1} fill={p.wood} stroke={p.ink} strokeWidth={1.7} />
    </>
  ),

  // 5. Synergy emblems (9)
  syn_overclocked_hacker: (p) => (
    <>
      <path
        d="M11 4.5V8M16 4.5V8M21 4.5V8M11 24V27.5M16 24V27.5M21 24V27.5M4.5 11H8M4.5 16H8M4.5 21H8M24 11H27.5M24 16H27.5M24 21H27.5"
        stroke={p.ink}
        strokeWidth={1.7}
      />
      <rect x={8} y={8} width={16} height={16} rx={3.4} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <polygon
        points="17.4,9.5 12,16.4 16,16.4 14.6,22.5 20,15.6 16,15.6"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.6}
      />
    </>
  ),

  syn_bug_whisperer: (p) => (
    <>
      <circle
        cx={16}
        cy={17}
        r={11.2}
        fill={p.amber}
        fillOpacity={0.18}
        stroke={p.ink}
        strokeWidth={1.6}
        strokeDasharray="3 2.5"
      />
      <path
        d="M9.5 20.5C9.5 24 13.2 25.5 17.5 25.5C21.8 25.5 24.2 23.2 23.8 19.8C23.5 18.2 21.8 17.8 20 18.2C18.5 18.5 17.2 18.2 16.4 17"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <circle cx={14} cy={14} r={4.2} fill={p.amber} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="10,13.2 7,14.4 10,15.5" fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <polygon points="10.8,10.2 12,6.2 14.2,8.5 16.5,6.2 17.6,10.2" fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  syn_lead_visionary: (p) => (
    <>
      <path d="M5.5 21.5A10.5 10.5 0 0 1 26.5 21.5" fill="none" stroke={p.pink} strokeWidth={2.2} />
      <path d="M9 21.5A7 7 0 0 1 23 21.5" fill="none" stroke={p.amber} strokeWidth={2.2} />
      <path d="M12.5 21.5A3.5 3.5 0 0 1 19.5 21.5" fill="none" stroke={p.blue} strokeWidth={2.2} />
      <rect x={4.5} y={21.5} width={23} height={4.5} rx={2} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="16,4.5 17.6,7.8 21,8.5 17.6,9.5 16,12.5 14.4,9.5 11,8.5 14.4,7.8" fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  syn_hype_producer: (p) => (
    <>
      <polygon points="7,13.5 19.5,8.2 19.5,22.8 7,17.5" fill={p.blue} stroke={p.ink} strokeWidth={1.9} />
      <rect x={4.5} y={13} width={3} height={5} rx={1.2} fill={p.surf} stroke={p.ink} strokeWidth={1.7} />
      <polygon points="9.5,18 11.2,24.8 14.4,24.8 13,19.2" fill={p.amber} stroke={p.ink} strokeWidth={1.7} />
      <path d="M22.8 11.8C24.8 13.8 24.8 17.2 22.8 19.2M25.8 9.2C28.5 12.6 28.5 18.4 25.8 21.8" fill="none" stroke={p.pink} strokeWidth={1.9} />
    </>
  ),

  syn_chaos_qa: (p) => (
    <>
      <path
        d="M8.5 11H11.5V8H14.5V11H17.5V8H20.5V11H23.5V18H26V22H23V19H20V24.5H17V20.5H15V24.5H12V19H9V22H6V18H8.5V11Z"
        fill={p.green}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <rect x={11.5} y={13.5} width={2.8} height={2.8} rx={0.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
      <rect x={17.7} y={13.5} width={2.8} height={2.8} rx={0.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  syn_swarm_architect: (p) => (
    <>
      <ellipse
        cx={16}
        cy={16}
        rx={12}
        ry={5.4}
        transform="rotate(-24 16 16)"
        fill="none"
        stroke={p.pink}
        strokeWidth={1.8}
      />
      <polygon points="16,6 22.2,16 16,26 9.8,16" fill={p.blue} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={6} cy={20.2} r={2.3} fill={p.green} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={26} cy={11.8} r={2.3} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  syn_full_stack_nomad: (p) => (
    <>
      <polygon points="11.5,16.5 6.8,22.2 11.5,21.5" fill={p.pink} stroke={p.ink} strokeWidth={1.7} />
      <polygon points="20.5,16.5 25.2,22.2 20.5,21.5" fill={p.pink} stroke={p.ink} strokeWidth={1.7} />
      <polygon points="13.5,21.5 16,27.5 18.5,21.5" fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <path
        d="M16 4.5C20.5 9 21.5 15.5 20.5 21.5H11.5C10.5 15.5 11.5 9 16 4.5Z"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <circle cx={16} cy={13.5} r={2.6} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  syn_cozy_artisan: (p) => (
    <>
      <line x1={14.5} y1={6.5} x2={13} y2={13} stroke={p.blue} strokeWidth={2} />
      <polygon points="7,12.5 18,12.5 16.5,26 8.5,26" fill={p.paper} stroke={p.ink} strokeWidth={1.8} />
      <circle cx={11} cy={23.2} r={1.1} fill={p.ink} />
      <circle cx={14} cy={23.2} r={1.1} fill={p.ink} />
      <path
        d="M21.5 7L27 12.5L21.2 22.2L18 23L18.8 19.8L21.5 7Z"
        fill={p.pink}
        stroke={p.ink}
        strokeWidth={1.7}
      />
      <circle cx={23.5} cy={24.5} r={1.8} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  syn_zen_pm: (p) => (
    <>
      <path
        d="M16 26C9.2 24 6.5 17.5 9.2 9.8C15 10.8 18.2 15.5 16 26Z"
        fill={p.green}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <path
        d="M16 26C22.8 24 25.5 17.5 22.8 9.8C17 10.8 13.8 15.5 16 26Z"
        fill={p.green}
        fillOpacity={0.72}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <polygon points="16,5.2 18.8,10.5 16,15 13.2,10.5" fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <line x1={16} y1={21.5} x2={16} y2={28} stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  // 6. Room modules (6)
  room_cmd: (p) => (
    <>
      <polygon points="4,9.5 10.5,8 10.5,19 4,20.5" fill={p.blue} stroke={p.ink} strokeWidth={1.8} />
      <rect x={10.5} y={8} width={11} height={11} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="21.5,8 28,9.5 28,20.5 21.5,19" fill={p.pink} stroke={p.ink} strokeWidth={1.8} />
      <polyline points="12.5,15.5 15,12.5 17.2,14.2 19.5,11" fill="none" stroke={p.green} strokeWidth={1.8} />
      <path d="M16 19V24.5M11 24.5H21" stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  room_collab: (p) => (
    <>
      <rect x={4} y={8.5} width={10.5} height={8.5} rx={1.8} fill={p.blue} stroke={p.ink} strokeWidth={1.8} />
      <rect x={17.5} y={8.5} width={10.5} height={8.5} rx={1.8} fill={p.green} stroke={p.ink} strokeWidth={1.8} />
      <path d="M11.5 6.2C14 4.2 18 4.2 20.5 6.2" fill="none" stroke={p.pink} strokeWidth={1.8} />
      <rect x={3.5} y={20} width={25} height={4.5} rx={1.5} fill={p.wood} stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  room_pitch: (p) => (
    <>
      <rect x={5.5} y={6} width={21} height={14.5} rx={2.2} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <rect x={9} y={13.5} width={2.8} height={4} fill={p.blue} />
      <rect x={13.5} y={11} width={2.8} height={6.5} fill={p.pink} />
      <rect x={18} y={9} width={2.8} height={8.5} fill={p.green} />
      <path d="M10.5 20.5L8 27M21.5 20.5L24 27M16 20.5V26.5" stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  room_lounge: (p) => (
    <>
      <circle cx={23.5} cy={9.5} r={3.8} fill={p.amber} stroke={p.ink} strokeWidth={1.7} />
      <path
        d="M6.5 13H19.5V21.2C19.5 24.6 16.8 26.5 13 26.5C9.2 26.5 6.5 24.6 6.5 21.2V13Z"
        fill={p.sofa}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path
        d="M19.5 15.2H22C23.5 15.2 24.5 16.4 24.5 17.8C24.5 19.2 23.5 20.2 22 20.2H19.5"
        fill="none"
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <path d="M10.5 7.5V10M15 6.8V10" stroke={p.pink} strokeWidth={1.8} />
    </>
  ),

  room_maker: (p) => (
    <>
      <path
        d="M8.5 5.5H21.5L23.5 10.5L21.5 16.8L23 26.5H9V5.5Z"
        fill={p.surfAlt}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <polygon points="11.2,10 19.8,10 18.8,15.5 11.2,15.5" fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <line x1={14.5} y1={17} x2={14.5} y2={19.5} stroke={p.ink} strokeWidth={1.8} />
      <circle cx={14.5} cy={16.5} r={1.6} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  room_focus: (p) => (
    <>
      <path
        d="M7 26.5V14C7 8.5 11 5 16 5C21 5 25 8.5 25 14V26.5H7Z"
        fill={p.amber}
        fillOpacity={0.22}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <circle cx={16} cy={13.5} r={3.4} fill={p.amber} stroke={p.ink} strokeWidth={1.7} />
      <rect x={10.5} y={20.2} width={11} height={3.5} rx={1.1} fill={p.wood} stroke={p.ink} strokeWidth={1.7} />
    </>
  ),

  // 7. Props and stations (12)
  prop_cmd_desk: (p) => (
    <>
      <rect x={5.5} y={7.5} width={6.2} height={5.2} rx={1} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <rect x={12.8} y={6.8} width={6.4} height={5.8} rx={1} fill={p.green} stroke={p.ink} strokeWidth={1.6} />
      <rect x={20.3} y={7.5} width={6.2} height={5.2} rx={1} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <path
        d="M4.5 18L9.5 14H22.5L27.5 18V23.5H22V19.8H10V23.5H4.5V18Z"
        fill={p.wood}
        stroke={p.ink}
        strokeWidth={1.9}
      />
    </>
  ),

  prop_whiteboard: (p) => (
    <>
      <rect x={6} y={6} width={20} height={13.5} rx={1.8} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={11.8} cy={12.8} r={3} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <line x1={17} y1={10.5} x2={22.5} y2={10.5} stroke={p.blue} strokeWidth={1.9} />
      <line x1={17} y1={14.5} x2={21} y2={14.5} stroke={p.green} strokeWidth={1.9} />
      <path d="M8.5 19.5V26M23.5 19.5V26M6 26H11M21 26H26" stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  prop_holo_table: (p) => (
    <>
      <polygon points="16,5 21.2,11.8 16,17 10.8,11.8" fill={p.blue} fillOpacity={0.68} stroke={p.ink} strokeWidth={1.7} />
      <path d="M11 18.5L13.5 14M21 18.5L18.5 14" stroke={p.pink} strokeWidth={1.6} />
      <ellipse cx={16} cy={21.5} rx={11.2} ry={4.5} fill={p.wood} stroke={p.ink} strokeWidth={1.9} />
      <rect x={13.5} y={24.5} width={5} height={3} rx={1} fill={p.woodShade} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  prop_coffee_cart: (p) => (
    <>
      <rect x={7.5} y={8} width={8.5} height={6.5} rx={1.2} fill={p.metal} stroke={p.ink} strokeWidth={1.7} />
      <rect x={18.2} y={10.5} width={4.5} height={4} rx={0.9} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
      <rect x={5.5} y={14.5} width={19.5} height={8} rx={1.8} fill={p.wood} stroke={p.ink} strokeWidth={1.9} />
      <path d="M25 15.5H27.8V19" fill="none" stroke={p.ink} strokeWidth={1.8} />
      <circle cx={10.5} cy={25} r={2.8} fill={p.surfAlt} stroke={p.ink} strokeWidth={1.8} />
      <circle cx={21.5} cy={25.2} r={2.2} fill={p.surfAlt} stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  prop_arcade: (p) => (
    <>
      <rect x={7.5} y={4.5} width={17} height={23} rx={2.5} fill={p.surfAlt} stroke={p.ink} strokeWidth={1.9} />
      <rect x={9.8} y={6.8} width={12.4} height={3} rx={0.9} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <rect x={9.8} y={11.5} width={12.4} height={7} rx={1.2} fill={p.screen} stroke={p.ink} strokeWidth={1.6} />
      <polyline points="11.5,16 14.2,13.5 16.8,15.5 20.2,13" fill="none" stroke={p.blue} strokeWidth={1.7} />
      <rect x={13.5} y={21.5} width={5} height={3.6} rx={0.8} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  prop_snack_shelf: (p) => (
    <>
      <rect x={6.5} y={5} width={19} height={22.5} rx={2} fill={p.wood} stroke={p.ink} strokeWidth={1.9} />
      <path d="M6.5 12.5H25.5M6.5 20H25.5" stroke={p.ink} strokeWidth={1.8} />
      <rect x={9.2} y={7.5} width={4.5} height={5} rx={0.8} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <rect x={16.5} y={7.5} width={5.5} height={5} rx={0.8} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <rect x={10} y={15} width={5.5} height={5} rx={0.8} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <rect x={17.5} y={15} width={4.5} height={5} rx={0.8} fill={p.green} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  prop_sofa: (p) => (
    <>
      <rect x={6} y={9.5} width={20} height={9.5} rx={3.5} fill={p.sofa} stroke={p.ink} strokeWidth={1.9} />
      <line x1={16} y1={10} x2={16} y2={22.5} stroke={p.ink} strokeWidth={1.6} />
      <rect x={6.5} y={17.5} width={19} height={5.2} rx={1.6} fill={p.surfAlt} stroke={p.ink} strokeWidth={1.8} />
      <rect x={3.8} y={13.5} width={4.2} height={9.2} rx={2} fill={p.sofa} stroke={p.ink} strokeWidth={1.8} />
      <rect x={24} y={13.5} width={4.2} height={9.2} rx={2} fill={p.sofa} stroke={p.ink} strokeWidth={1.8} />
      <path d="M7.5 22.8L6.5 26.5M24.5 22.8L25.5 26.5" stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  prop_lamp: (p) => (
    <>
      <polygon points="10.5,6 21.5,6 24,14.5 8,14.5" fill={p.amber} stroke={p.ink} strokeWidth={1.9} />
      <path d="M7.2 17.2L5.5 19.2M24.8 17.2L26.5 19.2" stroke={p.amber} strokeWidth={1.8} />
      <line x1={16} y1={14.5} x2={16} y2={25.5} stroke={p.ink} strokeWidth={2} />
      <ellipse cx={16} cy={26} rx={6.2} ry={1.9} fill={p.metal} stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  prop_boxes: (p) => (
    <>
      <rect x={5} y={15.5} width={12.5} height={11} rx={1.6} fill={p.wood} stroke={p.ink} strokeWidth={1.8} />
      <rect x={9.8} y={15.5} width={3} height={4.5} fill={p.amber} />
      <rect x={14.5} y={9.5} width={12.5} height={11} rx={1.6} fill={p.paper} stroke={p.ink} strokeWidth={1.8} />
      <path d="M14.5 9.5L12 6.5H18L20.5 9.5M27 9.5L29 6.8H23.5" fill="none" stroke={p.ink} strokeWidth={1.7} />
    </>
  ),

  prop_plant: (p) => (
    <>
      <path d="M13.5 19.8C10.2 15.2 9.8 10.5 11.5 7.5C13.8 10.5 14.5 14.8 13.5 19.8Z" fill={p.green} stroke={p.ink} strokeWidth={1.7} />
      <path d="M18.5 19.8C21.8 15.2 22.2 10.5 20.5 7.5C18.2 10.5 17.5 14.8 18.5 19.8Z" fill={p.green} stroke={p.ink} strokeWidth={1.7} />
      <path d="M16 19.8C14.8 13.2 14.8 8.5 16 4.5C17.2 8.5 17.2 13.2 16 19.8Z" fill={p.green} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="10,19.5 22,19.5 20.2,27.2 11.8,27.2" fill={p.surfAlt} stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  prop_collab_desk: (p) => (
    <>
      <rect x={6.8} y={10.5} width={11} height={8.5} rx={1.5} fill={p.screen} stroke={p.ink} strokeWidth={1.8} />
      <line x1={9.5} y1={14.8} x2={15} y2={14.8} stroke={p.blue} strokeWidth={1.8} />
      <rect x={20.2} y={14} width={4.2} height={5} rx={1} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <rect x={4} y={19} width={24} height={3.5} rx={1.2} fill={p.wood} stroke={p.ink} strokeWidth={1.9} />
      <path d="M7 22.5V27M25 22.5V27" stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  prop_exec_desk: (p) => (
    <>
      <polygon points="8,17.5 10.2,10.5 19,10.5 17.5,17.5" fill={p.paper} stroke={p.ink} strokeWidth={1.7} />
      <circle cx={22} cy={12} r={3.6} fill={p.green} stroke={p.ink} strokeWidth={1.7} />
      <path d="M20.5 12L21.6 13.1L23.6 11" fill="none" stroke="#ffffff" strokeWidth={1.7} />
      <rect x={4.5} y={17.5} width={23} height={8.5} rx={2} fill={p.woodShade} stroke={p.ink} strokeWidth={1.9} />
      <line x1={4.5} y1={20.5} x2={27.5} y2={20.5} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  // 8. Squad presets (5)
  team_mkt: (p) => (
    <>
      <polygon points="6,13.5 17.8,7.8 17.8,22.2 6,16.5" fill={p.pink} stroke={p.ink} strokeWidth={1.9} />
      <polygon points="8.5,17 10,23.5 12.8,23.5 11.8,18" fill={p.surf} stroke={p.ink} strokeWidth={1.7} />
      <polyline points="20.8,19.5 23.5,15.5 25.5,17 28,11.5" fill="none" stroke={p.green} strokeWidth={2} />
      <circle cx={28} cy={11.5} r={1.6} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  team_lead: (p) => (
    <>
      <line x1={8} y1={5} x2={8} y2={27} stroke={p.ink} strokeWidth={2.1} />
      <polygon
        points="8,6.5 25.5,10 21.5,13.5 25.5,17.5 8,17.5"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <circle cx={14.8} cy={12.2} r={2} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  team_dev: (p) => (
    <>
      <path
        d="M13 5.5H19M14 5.5V11L7 24C6.2 25.5 7.3 27 9 27H23C24.7 27 25.8 25.5 25 24L18 11V5.5"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path
        d="M9.6 19.2H22.4L25 24C25.6 25.3 24.6 26.8 23 26.8H9C7.4 26.8 6.4 25.3 7 24L9.6 19.2Z"
        fill={p.green}
        stroke={p.ink}
        strokeWidth={1.7}
      />
      <circle cx={14.5} cy={22.8} r={1.3} fill={p.surf} />
      <circle cx={17.2} cy={16} r={1.2} fill={p.blue} />
    </>
  ),

  team_design: (p) => (
    <>
      <path
        d="M16 5.5C9.5 5.5 4.5 10.2 4.5 16C4.5 21.8 9.5 26.5 15.5 26.5C17.8 26.5 19.2 25 19.2 23.2C19.2 21.6 18.2 20.6 18.2 19.4C18.2 18 19.5 17 21.2 17H23C25.8 17 27.5 14.8 27.5 12C27.5 8.2 22.3 5.5 16 5.5Z"
        fill={p.paper}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <circle cx={10.5} cy={14} r={2} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={15} cy={10.5} r={2} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={20.5} cy={11.8} r={2} fill={p.green} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={12.5} cy={20.5} r={1.8} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  team_ops: (p) => (
    <>
      <path
        d="M14 4.5H18L18.8 7.6L21.4 8.8L24.2 7L26.8 9.6L25 12.4L26.2 15L29.2 15.8V19.2L26.2 20L25 22.6L26.8 25.4L24.2 28L21.4 26.2L18.8 27.4L18 30H14L13.2 27.4L10.6 26.2L7.8 28L5.2 25.4L7 22.6L5.8 20L2.8 19.2V15.8L5.8 15L7 12.4L5.2 9.6L7.8 7L10.6 8.8L13.2 7.6L14 4.5Z"
        transform="translate(0 -1.2) scale(1 0.96)"
        fill={p.metal}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <circle cx={16} cy={16} r={4.4} fill={p.amber} stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  // 9. Theme switcher (3)
  theme_daylight: (p) => (
    <>
      <circle cx={16} cy={16} r={6.2} fill={p.amber} stroke={p.ink} strokeWidth={1.9} />
      <path
        d="M16 4.5V7.2M16 24.8V27.5M4.5 16H7.2M24.8 16H27.5M7.9 7.9L9.9 9.9M22.1 22.1L24.1 24.1M24.1 7.9L22.1 9.9M9.9 22.1L7.9 24.1"
        stroke={p.ink}
        strokeWidth={2}
      />
    </>
  ),

  theme_cyber: (p) => (
    <>
      <polygon points="16,4 26,9.8 26,22.2 16,28 6,22.2 6,9.8" fill={p.screen} stroke={p.ink} strokeWidth={1.9} />
      <polygon
        points="17.5,7.8 11.8,16.2 16.2,16.2 14.5,24.2 20.2,15.8 15.8,15.8"
        fill={p.blue}
        stroke={p.pink}
        strokeWidth={1.6}
      />
    </>
  ),

  theme_watercolor: (p) => (
    <>
      <path
        d="M8.5 24.5C8.5 13.5 15.2 6.8 25 6.8C25 16.2 18.2 24.5 8.5 24.5Z"
        fill={p.green}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path d="M8.5 24.5Q16 17 22.2 9.5" fill="none" stroke={p.ink} strokeWidth={1.6} />
      <path
        d="M9.5 6.5C9.5 6.5 6.5 10.2 6.5 12.2A3 3 0 0 0 12.5 12.2C12.5 10.2 9.5 6.5 9.5 6.5Z"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.6}
      />
    </>
  ),

  // 10. UI utility icons (28)
  ui_lock: (p) => (
    <>
      <rect x={8} y={14} width={16} height={12} rx={2.8} fill={p.metal} stroke={p.ink} strokeWidth={1.8} />
      <path d="M11.5 14V10.5C11.5 8 13.5 6.2 16 6.2C18.5 6.2 20.5 8 20.5 10.5V14" fill="none" stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={20} r={1.6} fill={p.surf} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_check: (p) => (
    <>
      <circle cx={16} cy={16} r={11} fill={p.green} stroke={p.ink} strokeWidth={1.8} />
      <path d="M11 16.2L14.3 19.5L21.2 12.5" fill="none" stroke="#ffffff" strokeWidth={2.2} />
    </>
  ),

  ui_room_focus: (p) => (
    <>
      <circle cx={16} cy={16} r={11.5} fill={p.amber} fillOpacity={0.2} stroke={p.ink} strokeWidth={1.8} />
      <circle cx={16} cy={16} r={5.5} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_room_standby: (p) => (
    <>
      <path
        d="M7 12H21V21C21 24.5 18 26.5 14 26.5C10 26.5 7 24.5 7 21V12Z"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path
        d="M21 14.5H24C25.6 14.5 26.5 15.8 26.5 17.2C26.5 18.6 25.6 19.8 24 19.8H21"
        fill="none"
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <path d="M11.5 6.5V9M16.5 5.5V9" stroke={p.blue} strokeWidth={1.8} />
    </>
  ),

  ui_dice: (p) => (
    <>
      <rect x={5.5} y={5.5} width={21} height={21} rx={4.5} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={10.8} cy={10.8} r={1.7} fill={p.ink} />
      <circle cx={21.2} cy={10.8} r={1.7} fill={p.ink} />
      <circle cx={16} cy={16} r={2} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={10.8} cy={21.2} r={1.7} fill={p.ink} />
      <circle cx={21.2} cy={21.2} r={1.7} fill={p.ink} />
    </>
  ),

  ui_zoom: (p) => (
    <>
      <circle cx={14} cy={14} r={7.8} fill={p.blue} fillOpacity={0.22} stroke={p.ink} strokeWidth={1.9} />
      <path d="M10.5 11.5A4.2 4.2 0 0 1 14.5 9.6" fill="none" stroke={p.surf} strokeWidth={1.7} />
      <line x1={19.8} y1={19.8} x2={26.5} y2={26.5} stroke={p.ink} strokeWidth={2.2} />
    </>
  ),

  ui_reset_view: (p) => (
    <>
      <path d="M6 10V6H10M26 10V6H22M6 22V26H10M26 22V26H22" fill="none" stroke={p.blue} strokeWidth={1.8} />
      <path d="M22.5 16H10M14.2 11.5L9.5 16L14.2 20.5" fill="none" stroke={p.ink} strokeWidth={2} />
    </>
  ),

  ui_guide: (p) => (
    <>
      <path
        d="M16 8.5C13 6.8 8.5 6.8 5 8V24.5C8.5 23.3 13 23.3 16 25V8.5Z"
        fill={p.paper}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <path
        d="M16 8.5C19 6.8 23.5 6.8 27 8V24.5C23.5 23.3 19 23.3 16 25V8.5Z"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <polygon points="20,7.5 23,7.8 23,15.2 21.5,13.6 20,15.2" fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_blueprint: (p) => (
    <>
      <rect x={5} y={6} width={22} height={20} rx={2.5} fill={p.blue} fillOpacity={0.22} stroke={p.ink} strokeWidth={1.9} />
      <path d="M5 14.5H18M18 6V19M18 22.5V26" stroke={p.ink} strokeWidth={1.7} />
      <rect x={8} y={9} width={4} height={3} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_puzzle: (p) => (
    <>
      <path
        d="M8 8.5H13.5C13.5 5.8 18.5 5.8 18.5 8.5H24V13.8C26.7 13.8 26.7 18.8 24 18.8V24.5H18.5C18.5 21.8 13.5 21.8 13.5 24.5H8V18.8C10.7 18.8 10.7 13.8 8 13.8V8.5Z"
        fill={p.blue}
        fillOpacity={0.28}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <circle cx={16} cy={15.8} r={2} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_people: (p) => (
    <>
      <circle cx={20.8} cy={11.2} r={3.2} fill={p.surfAlt} stroke={p.ink} strokeWidth={1.7} />
      <path d="M15.8 24.5C16.2 20 18.2 18 21 18C23.8 18 25.8 20 26.4 24.5H15.8Z" fill={p.surfAlt} stroke={p.ink} strokeWidth={1.7} />
      <circle cx={12.5} cy={10.5} r={3.8} fill={p.amber} stroke={p.ink} strokeWidth={1.8} />
      <path d="M5.8 25.5C6.5 19.8 9 17.5 12.5 17.5C16 17.5 18.5 19.8 19.2 25.5H5.8Z" fill={p.blue} stroke={p.ink} strokeWidth={1.9} />
    </>
  ),

  ui_close: (p) => (
    <>
      <rect x={5.5} y={5.5} width={21} height={21} rx={6} fill={p.surfAlt} stroke={p.ink} strokeWidth={1.8} />
      <path d="M11.5 11.5L20.5 20.5M20.5 11.5L11.5 20.5" stroke={p.ink} strokeWidth={2.1} />
    </>
  ),

  ui_alert: (p) => (
    <>
      <polygon points="16,5 27.5,25.5 4.5,25.5" fill={p.amber} stroke={p.ink} strokeWidth={1.9} />
      <line x1={16} y1={12.5} x2={16} y2={18.5} stroke={p.ink} strokeWidth={2.1} />
      <circle cx={16} cy={22} r={1.3} fill={p.ink} />
    </>
  ),

  ui_arrow_right: (p) => (
    <>
      <circle cx={16} cy={16} r={11} fill={p.blue} fillOpacity={0.16} stroke={p.ink} strokeWidth={1.8} />
      <path d="M9.8 16H21.8M17.2 11.4L22 16L17.2 20.6" fill="none" stroke={p.ink} strokeWidth={2.1} />
    </>
  ),

  ui_walk: (p) => (
    <>
      <circle cx={17.2} cy={7.5} r={3} fill={p.amber} stroke={p.ink} strokeWidth={1.8} />
      <path
        d="M16.4 11L14.5 18M14.5 18L10 26M14.5 18L19.5 22L21.5 26.5M16 12.8L11.2 15.8M16 12.8L21 15.2"
        fill="none"
        stroke={p.ink}
        strokeWidth={2}
      />
      <line x1={5.5} y1={26.5} x2={9} y2={26.5} stroke={p.blue} strokeWidth={1.9} />
    </>
  ),

  ui_sparkle: (p) => (
    <>
      <path
        d="M14 6L16.4 12.6L23 15L16.4 17.4L14 24L11.6 17.4L5 15L11.6 12.6L14 6Z"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <path
        d="M24 5.5L25 8.5L28 9.5L25 10.5L24 13.5L23 10.5L20 9.5L23 8.5L24 5.5Z"
        fill={p.pink}
        stroke={p.ink}
        strokeWidth={1.6}
      />
      <circle cx={23.5} cy={23.5} r={2} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_trash: (p) => (
    <>
      <path d="M7 9.5H25M12.5 9.5V7C12.5 6.2 13.2 5.5 14 5.5H18C18.8 5.5 19.5 6.2 19.5 7V9.5" fill="none" stroke={p.ink} strokeWidth={1.9} />
      <polygon points="9.2,9.5 22.8,9.5 21.4,26.5 10.6,26.5" fill={p.surfAlt} stroke={p.ink} strokeWidth={1.9} />
      <path d="M14 13.5V22.5M18 13.5V22.5" stroke={p.pink} strokeWidth={1.8} />
    </>
  ),

  ui_roadmap: (p) => (
    <>
      <polygon points="4.5,8.5 12,6 12,23.5 4.5,26" fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="12,6 20,9 20,26.5 12,23.5" fill={p.paper} stroke={p.ink} strokeWidth={1.8} />
      <polygon points="20,9 27.5,6.5 27.5,24 20,26.5" fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <circle cx={16} cy={14.5} r={2.4} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_status_done: (p) => (
    <>
      <circle cx={16} cy={16} r={9.5} fill={p.green} fillOpacity={0.22} stroke={p.ink} strokeWidth={1.8} />
      <path d="M11.8 16.2L14.7 19.1L20.5 13" fill="none" stroke={p.green} strokeWidth={2.2} />
    </>
  ),

  ui_status_active: (p) => (
    <>
      <circle
        cx={16}
        cy={16}
        r={10}
        fill={p.green}
        fillOpacity={0.2}
        stroke={p.ink}
        strokeWidth={1.7}
        strokeDasharray="3.5 2.5"
      />
      <circle cx={16} cy={16} r={5.2} fill={p.green} stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  ui_status_planned: (p) => (
    <>
      <circle cx={16} cy={16} r={9.2} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={16} r={2.2} fill={p.metal} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_clock: (p) => (
    <>
      <path d="M6.5 9.5C8 6.5 10.5 6 12.5 7.5M25.5 9.5C24 6.5 21.5 6 19.5 7.5" fill="none" stroke={p.pink} strokeWidth={2} />
      <circle cx={16} cy={17} r={9.2} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <polyline points="16,12 16,17 19.8,19.2" fill="none" stroke={p.blue} strokeWidth={2} />
      <path d="M10.5 25L8.8 27.2M21.5 25L23.2 27.2" stroke={p.ink} strokeWidth={1.8} />
    </>
  ),

  ui_swap: (p) => (
    <>
      <path d="M7.5 13.5A9 9 0 0 1 23.5 11" fill="none" stroke={p.blue} strokeWidth={2} />
      <polyline points="20.2,7.6 23.8,11.2 19.6,12.5" fill="none" stroke={p.ink} strokeWidth={1.8} />
      <path d="M24.5 18.5A9 9 0 0 1 8.5 21" fill="none" stroke={p.green} strokeWidth={2} />
      <polyline points="11.8,24.4 8.2,20.8 12.4,19.5" fill="none" stroke={p.ink} strokeWidth={1.8} />
      <circle cx={16} cy={16} r={1.8} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_stage: (p) => (
    <>
      <polygon
        points="4.5,15.5 16,21.5 27.5,15.5 27.5,19.5 16,25.5 4.5,19.5"
        fill={p.surfAlt}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <polygon
        points="16,7.5 27.5,13.5 16,19.5 4.5,13.5"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <polygon
        points="16,10.2 21.8,13.5 16,16.8 10.2,13.5"
        fill={p.blue}
        stroke={p.ink}
        strokeWidth={1.6}
      />
      <line x1={16} y1={19.5} x2={16} y2={25.5} stroke={p.ink} strokeWidth={1.6} />
      <circle cx={16} cy={4.8} r={1.6} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_dex: (p) => (
    <>
      <rect x={5.5} y={4.5} width={21} height={23} rx={3.5} fill={p.paper} stroke={p.ink} strokeWidth={1.9} />
      <line x1={10} y1={4.5} x2={10} y2={27.5} stroke={p.ink} strokeWidth={1.7} />
      <rect x={13} y={8.5} width={4.4} height={4.4} rx={1} fill={p.blue} stroke={p.ink} strokeWidth={1.6} />
      <rect x={19.2} y={8.5} width={4.4} height={4.4} rx={1} fill={p.pink} stroke={p.ink} strokeWidth={1.6} />
      <rect x={13} y={14.8} width={4.4} height={4.4} rx={1} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
      <rect x={19.2} y={14.8} width={4.4} height={4.4} rx={1} fill={p.green} stroke={p.ink} strokeWidth={1.6} />
      <line x1={13} y1={22.8} x2={23.6} y2={22.8} stroke={p.ink} strokeWidth={1.7} />
    </>
  ),

  ui_follow: (p) => (
    <>
      <circle cx={16} cy={16} r={9.5} fill={p.blue} fillOpacity={0.18} stroke={p.ink} strokeWidth={1.9} />
      <path d="M16 3.8V8.5M16 23.5V28.2M3.8 16H8.5M23.5 16H28.2" stroke={p.ink} strokeWidth={2} />
      <circle cx={16} cy={16} r={3} fill={p.amber} stroke={p.ink} strokeWidth={1.7} />
    </>
  ),

  ui_chevron_up: (p) => (
    <>
      <rect x={5.5} y={5.5} width={21} height={21} rx={6.5} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polyline points="10.2,18.5 16,12.5 21.8,18.5" fill="none" stroke={p.ink} strokeWidth={2.2} />
      <line x1={12.5} y1={21.5} x2={19.5} y2={21.5} stroke={p.blue} strokeWidth={1.8} />
    </>
  ),

  ui_chevron_down: (p) => (
    <>
      <rect x={5.5} y={5.5} width={21} height={21} rx={6.5} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polyline points="10.2,13.5 16,19.5 21.8,13.5" fill="none" stroke={p.ink} strokeWidth={2.2} />
      <line x1={12.5} y1={10.5} x2={19.5} y2={10.5} stroke={p.blue} strokeWidth={1.8} />
    </>
  ),

  // 11. Desktop floating islands kit (4)
  brand_neuet_studio: (p) => (
    <>
      <rect
        x={3.5}
        y={3.5}
        width={25}
        height={25}
        rx={7}
        fill={p.paper}
        stroke={p.ink}
        strokeWidth={1.9}
      />
      <polygon
        points="16,6.8 25.2,12 16,17.2 6.8,12"
        fill={p.amber}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <polygon
        points="6.8,12 16,17.2 16,25.2 6.8,20"
        fill={p.surf}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <polygon
        points="25.2,12 16,17.2 16,25.2 25.2,20"
        fill={p.blue}
        stroke={p.ink}
        strokeWidth={1.8}
      />
      <polygon
        points="16,9.8 20.4,12.2 16,14.6 11.6,12.2"
        fill={p.pink}
        stroke={p.ink}
        strokeWidth={1.6}
      />
    </>
  ),

  ui_help: (p) => (
    <>
      <circle cx={16} cy={16} r={11.2} fill={p.surf} stroke={p.ink} strokeWidth={1.9} />
      <circle cx={16} cy={16} r={8.4} fill={p.blue} fillOpacity={0.16} />
      <path
        d="M12.6 12.2C12.6 10.1 14.2 8.8 16.3 8.8C18.3 8.8 19.8 10 19.8 11.8C19.8 13.3 18.9 14.1 17.5 14.9C16.5 15.5 16 16.2 16 17.6"
        fill="none"
        stroke={p.ink}
        strokeWidth={2.1}
      />
      <circle cx={16} cy={21.8} r={1.5} fill={p.amber} stroke={p.ink} strokeWidth={1.6} />
    </>
  ),

  ui_chevron_left: (p) => (
    <>
      <rect x={5.5} y={5.5} width={21} height={21} rx={6.5} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polyline points="18.5,10.2 12.5,16 18.5,21.8" fill="none" stroke={p.ink} strokeWidth={2.2} />
      <line x1={21.5} y1={12.5} x2={21.5} y2={19.5} stroke={p.blue} strokeWidth={1.8} />
    </>
  ),

  ui_chevron_right: (p) => (
    <>
      <rect x={5.5} y={5.5} width={21} height={21} rx={6.5} fill={p.surf} stroke={p.ink} strokeWidth={1.8} />
      <polyline points="13.5,10.2 19.5,16 13.5,21.8" fill="none" stroke={p.ink} strokeWidth={2.2} />
      <line x1={10.5} y1={12.5} x2={10.5} y2={19.5} stroke={p.blue} strokeWidth={1.8} />
    </>
  ),
};

export const VectorIconSvg: React.FC<VectorIconSvgProps> = ({
  icon,
  size = 24,
  theme,
  className,
  title,
  'aria-hidden': ariaHiddenProp,
}) => {
  const resolvedTheme = useResolvedIconTheme(theme);
  const T = THEMES[resolvedTheme];
  const palette = deriveIconPalette(T);
  const renderGlyph = ICON_RENDERERS[icon];

  const hasTitle = Boolean(title && title.trim().length > 0);
  const ariaHidden = ariaHiddenProp ?? !hasTitle;
  const mergedClassName = className ? `shrink-0 inline-block ${className}` : 'shrink-0 inline-block';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={mergedClassName}
      data-vector-icon={icon}
      data-theme={resolvedTheme}
      role={hasTitle ? 'img' : undefined}
      aria-label={hasTitle ? title : undefined}
      aria-hidden={ariaHidden}
      focusable="false"
    >
      {hasTitle ? <title>{title}</title> : null}
      {renderGlyph(palette)}
    </svg>
  );
};
