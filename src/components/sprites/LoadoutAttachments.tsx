import React from 'react';
import type {
  BubbleKind,
  AgentLoadout,
  AgentPose,
  CharacterOutfitPalette,
  ThemePalette,
} from '../../engine/types';

export const GearBackLayer: React.FC<{
  backView: boolean;
  isSeated: boolean;
  gear: string;
  T: ThemePalette;
}> = ({ backView, isSeated, gear, T }) => {
  const ink = T.ink;
  if (isSeated || gear === 'none') return null;
  if (gear === 'backpack') {
    if (backView) {
      return (
        <g>
          <rect
            x={-8.5}
            y={-53}
            width={15.5}
            height={19}
            rx={4.2}
            fill={T.id === 'cyber' ? '#312e59' : T.woodSide}
            stroke={ink}
            strokeWidth={2}
          />
          <rect
            x={-6.5}
            y={-45}
            width={11.5}
            height={8.5}
            rx={2.2}
            fill={T.chart2}
            stroke={ink}
            strokeWidth={1.5}
          />
          {T.id === 'cyber' ? (
            <line
              x1={-4.5}
              y1={-49}
              x2={3.5}
              y2={-49}
              stroke="#22d3ee"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          ) : null}
        </g>
      );
    }
    return (
      <path
        d="M-11,-53 C-15.5,-52 -16,-37 -10.5,-35 Z"
        fill={T.id === 'cyber' ? '#312e59' : T.woodSide}
        stroke={ink}
        strokeWidth={1.9}
      />
    );
  }
  if (gear === 'sketch_tube') {
    if (backView) {
      return (
        <g transform="translate(-1, -44) rotate(-32)">
          <rect
            x={-3.5}
            y={-13}
            width={7}
            height={25}
            rx={2.6}
            fill={T.chart1}
            stroke={ink}
            strokeWidth={1.9}
          />
          <rect
            x={-3.8}
            y={-13.5}
            width={7.6}
            height={4}
            rx={1.2}
            fill="#1e293b"
            stroke={ink}
            strokeWidth={1.4}
          />
        </g>
      );
    }
    return (
      <g transform="translate(-10.5, -54) rotate(-28)">
        <rect
          x={-3}
          y={-6}
          width={6}
          height={12}
          rx={2}
          fill={T.chart1}
          stroke={ink}
          strokeWidth={1.7}
        />
        <rect
          x={-3.3}
          y={-6.5}
          width={6.6}
          height={3.2}
          rx={1}
          fill="#1e293b"
          stroke={ink}
          strokeWidth={1.3}
        />
      </g>
    );
  }
  return null;
};

export const GearFrontStraps: React.FC<{
  yTop: number;
  yBot: number;
  backView: boolean;
  gear: string;
}> = ({ yTop, yBot, backView, gear }) => {
  if (backView) return null;
  if (gear === 'backpack') {
    return (
      <>
        <path
          d={`M-6.5,${yTop + 1} C-7.5,${yTop + 8} -7,${yTop + 15} -5.5,${yTop + 20}`}
          fill="none"
          stroke="#1e293b"
          strokeWidth={2.3}
          strokeLinecap="round"
        />
        <path
          d={`M6,${yTop + 1} C7,${yTop + 8} 6.5,${yTop + 15} 5,${yTop + 20}`}
          fill="none"
          stroke="#1e293b"
          strokeWidth={2.3}
          strokeLinecap="round"
        />
      </>
    );
  }
  if (gear === 'sketch_tube') {
    return (
      <line
        x1={-7.5}
        y1={yTop + 1}
        x2={7.5}
        y2={yBot - 3}
        stroke="#1e293b"
        strokeWidth={2.4}
        strokeLinecap="round"
      />
    );
  }
  return null;
};

export const CompanionAndAura: React.FC<{
  relic: string;
  pose: AgentPose;
  hasOverclock: boolean;
  hasSwarmArchitect: boolean;
  T: ThemePalette;
}> = ({ relic, pose, hasOverclock, hasSwarmArchitect, T }) => {
  const ink = T.ink;
  return (
    <>
      {relic === 'mini_drone' && pose !== 'sit_desk' ? (
        <g transform="translate(-22, -72)" className="anim-drone">
          {hasSwarmArchitect ? (
            <line
              x1={4}
              y1={4}
              x2={24}
              y2={28}
              stroke="#22d3ee"
              strokeWidth={1.2}
              strokeDasharray="2.5 2.5"
              opacity={0.8}
            />
          ) : null}
          <ellipse cx={-5.5} cy={-2} rx={3} ry={1.1} fill="none" stroke="#22d3ee" strokeWidth={1.2} />
          <ellipse cx={5.5} cy={-2} rx={3} ry={1.1} fill="none" stroke="#22d3ee" strokeWidth={1.2} />
          <ellipse
            cx={0}
            cy={0}
            rx={5}
            ry={3.2}
            fill={T.id === 'cyber' ? '#1e1b4b' : '#ffffff'}
            stroke={ink}
            strokeWidth={1.5}
          />
          <circle cx={0} cy={0.2} r={1.4} fill="#ec4899" />
        </g>
      ) : null}
      {hasOverclock && pose !== 'sit_desk' ? (
        <g transform="translate(-17, -60)" className="anim-spark">
          <path
            d="M0,-5 L3,-1 L0.5,-1 L2.5,4"
            fill="none"
            stroke="#facc15"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </g>
      ) : null}
    </>
  );
};

export const StandingHeldItem: React.FC<{
  status: string;
  loadout: AgentLoadout;
  T: ThemePalette;
}> = ({ status, loadout: ld, T }) => {
  const ink = T.ink;
  if (status === 'COFFEE BREAK' || status === 'COFFEE CHAT' || status === 'BREWING') {
    if (ld.relic === 'boba') {
      return (
        <>
          <line
            x1={6}
            y1={-48}
            x2={8}
            y2={-54}
            stroke={T.chart1}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
          <path
            d="M2,-47 L3,-38 C4,-36.5 8,-36.5 9,-38 L10,-47 Z"
            fill="#f5d0a9"
            stroke={ink}
            strokeWidth={1.6}
          />
          <circle cx={4.8} cy={-39} r={0.9} fill="#291d12" />
          <circle cx={7.2} cy={-39} r={0.9} fill="#291d12" />
        </>
      );
    }
    return (
      <>
        <path
          d="M9.5,-45 C12.5,-45 12.5,-39 9.5,-39"
          fill="none"
          stroke={ink}
          strokeWidth={1.7}
        />
        <rect
          x={2}
          y={-47}
          width={8}
          height={9.5}
          rx={1.8}
          fill={T.id === 'cyber' ? '#38bdf8' : '#ffffff'}
          stroke={ink}
          strokeWidth={1.8}
        />
      </>
    );
  }

  if (ld.primary === 'laptop') {
    const isCyber = T.id === 'cyber';
    const caseCol = isCyber ? '#334155' : T.id === 'watercolor' ? '#c89b6e' : '#cbd5e1';
    const scrCol = isCyber ? 'url(#holoGrad)' : '#f8fafc';
    return (
      <>
        <polygon
          points="-1,-39 11,-44 19,-40 7,-35"
          fill={caseCol}
          stroke={ink}
          strokeWidth={1.7}
          strokeLinejoin="round"
        />
        <polygon
          points="11,-44 19,-40 21,-52 13,-56"
          fill={scrCol}
          stroke={isCyber ? '#22d3ee' : ink}
          strokeWidth={1.7}
          strokeLinejoin="round"
        />
        {isCyber ? (
          <line
            x1={13.5}
            y1={-49}
            x2={18.5}
            y2={-46.5}
            stroke="#ffffff"
            strokeWidth={1.2}
            opacity={0.85}
          />
        ) : (
          <circle cx={16} cy={-47.5} r={1.6} fill={T.chart1} />
        )}
      </>
    );
  }
  if (ld.primary === 'tablet') {
    return (
      <>
        <polygon
          points="-1,-49 13,-45 10,-33 -4,-37"
          fill={T.id === 'cyber' ? '#22d3ee' : '#f8fafc'}
          stroke={ink}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <line x1={2} y1={-44} x2={9} y2={-42} stroke={T.chart1} strokeWidth={1.6} />
        <line
          x1={8}
          y1={-46}
          x2={14}
          y2={-53}
          stroke={ink}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </>
    );
  }
  if (ld.primary === 'clipboard') {
    return (
      <>
        <polygon
          points="0,-50 12,-47 10,-34 -2,-37"
          fill="#fef3c7"
          stroke={ink}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <rect
          x={3.5}
          y={-50.5}
          width={5}
          height={2.4}
          rx={0.8}
          fill="#64748b"
          stroke={ink}
          strokeWidth={1.2}
        />
        <line x1={2} y1={-44} x2={8.5} y2={-42.5} stroke={T.chart2} strokeWidth={1.4} />
        <line x1={1.5} y1={-40.5} x2={7.5} y2={-39} stroke={T.chart1} strokeWidth={1.4} />
      </>
    );
  }
  if (ld.primary === 'gamepad') {
    return (
      <>
        <rect
          x={1}
          y={-44}
          width={13.5}
          height={7.2}
          rx={3.2}
          fill={T.id === 'cyber' ? '#ec4899' : '#334155'}
          stroke={ink}
          strokeWidth={1.7}
        />
        <circle cx={4.5} cy={-40.4} r={1.2} fill="#fff" />
        <circle cx={10.8} cy={-40.4} r={1.2} fill="#22d3ee" />
      </>
    );
  }
  if (ld.primary === 'scanner') {
    return (
      <>
        <ellipse cx={8} cy={-39} rx={6.5} ry={3} fill="#1e293b" stroke={ink} strokeWidth={1.6} />
        <polygon
          points="8,-52 3,-44 8,-40 13,-44"
          fill="url(#holoGrad)"
          stroke="#22d3ee"
          strokeWidth={1.4}
        />
      </>
    );
  }
  return (
    <>
      <path
        d="M9.5,-45 C12.5,-45 12.5,-39 9.5,-39"
        fill="none"
        stroke={ink}
        strokeWidth={1.7}
      />
      <rect
        x={2}
        y={-47}
        width={8}
        height={9.5}
        rx={1.8}
        fill={T.id === 'cyber' ? '#38bdf8' : '#ffffff'}
        stroke={ink}
        strokeWidth={1.8}
      />
    </>
  );
};

export const WalkingUnderarmTuck: React.FC<{
  loadout: AgentLoadout;
  T: ThemePalette;
}> = ({ loadout: ld, T }) => {
  if (ld.gear === 'backpack') return null;
  if (ld.primary === 'laptop' || ld.primary === 'tablet' || ld.primary === 'clipboard') {
    const folioCol =
      ld.primary === 'clipboard' ? '#fde68a' : T.id === 'cyber' ? '#38bdf8' : '#e2e8f0';
    return (
      <polygon
        points="2,-44 11,-41 9,-32 0,-35"
        fill={folioCol}
        stroke={T.ink}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    );
  }
  return null;
};

export const TorsoDetails: React.FC<{
  yTop: number;
  yBot: number;
  backView: boolean;
  C: CharacterOutfitPalette;
  T: ThemePalette;
}> = ({ yTop, yBot, backView, C, T }) => {
  const ink = T.ink;
  if (backView) {
    if (C.outfit === 'overalls') {
      return (
        <>
          <line x1={-5} y1={yTop + 1} x2={-3} y2={yTop + 18} stroke={C.topS} strokeWidth={3} />
          <line x1={4} y1={yTop + 1} x2={2} y2={yTop + 18} stroke={C.topS} strokeWidth={3} />
        </>
      );
    }
    return (
      <path
        d={`M-7,${yTop + 1} Q-0.5,${yTop + 9} 6,${yTop + 1}`}
        fill={C.topS}
        stroke={ink}
        strokeWidth={1.5}
      />
    );
  }
  if (C.outfit === 'overalls') {
    return (
      <>
        <rect
          x={-8.5}
          y={yTop}
          width={16}
          height={10}
          rx={2}
          fill={C.inner}
          stroke={ink}
          strokeWidth={1.3}
        />
        <line x1={-4.5} y1={yTop + 1} x2={-4.5} y2={yTop + 12} stroke={C.top} strokeWidth={3.2} />
        <line x1={4.5} y1={yTop + 1} x2={4.5} y2={yTop + 12} stroke={C.top} strokeWidth={3.2} />
        <circle cx={-4.5} cy={yTop + 11} r={1.3} fill="#fbbf24" stroke={ink} strokeWidth={0.9} />
        <circle cx={4.5} cy={yTop + 11} r={1.3} fill="#fbbf24" stroke={ink} strokeWidth={0.9} />
      </>
    );
  }
  if (C.outfit === 'blazer' || C.outfit === 'coat') {
    return (
      <>
        <polygon
          points={`-3,${yTop} 4,${yTop} 1,${yTop + 13}`}
          fill={C.inner}
          stroke={ink}
          strokeWidth={1.2}
        />
        <line x1={1} y1={yTop + 13} x2={1} y2={yBot} stroke={ink} strokeWidth={1.2} />
      </>
    );
  }
  if (C.outfit === 'varsity') {
    return (
      <>
        <path
          d={`M-3,${yTop} L1,${yTop + 7} L5,${yTop}`}
          fill={C.inner}
          stroke={ink}
          strokeWidth={1.3}
        />
        <line
          x1={1}
          y1={yTop + 7}
          x2={1}
          y2={yBot}
          stroke={C.inner}
          strokeWidth={1.6}
          strokeDasharray="2.4 2.4"
        />
      </>
    );
  }
  if (C.outfit === 'vest') {
    return (
      <>
        <line x1={1} y1={yTop} x2={1} y2={yBot} stroke={ink} strokeWidth={1.5} />
        <line
          x1={-8.5}
          y1={yTop + 9}
          x2={7.5}
          y2={yTop + 9}
          stroke={ink}
          strokeWidth={1.1}
          opacity={0.45}
        />
      </>
    );
  }
  return (
    <>
      <path
        d={`M-3,${yTop} L1,${yTop + 8} L5,${yTop}`}
        fill={C.inner}
        stroke={ink}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
      <line
        x1={-2}
        y1={yTop + 5}
        x2={-2}
        y2={yTop + 13}
        stroke={T.id === 'cyber' ? '#22d3ee' : ink}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
      <line
        x1={4}
        y1={yTop + 5}
        x2={4}
        y2={yTop + 13}
        stroke={T.id === 'cyber' ? '#22d3ee' : ink}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    </>
  );
};

export const AgentBubble: React.FC<{
  bubble: BubbleKind;
  bx: number;
  by: number;
  T: ThemePalette;
}> = ({ bubble, bx, by, T }) => {
  if (!bubble) return null;
  const ink = T.ink;
  if (bubble === 'bulb') {
    return (
      <g transform={`translate(${bx}, ${by})`} className="anim-float">
        <circle
          cx={0}
          cy={-2}
          r={6.2}
          fill={T.id === 'cyber' ? '#67e8f9' : '#fde047'}
          stroke={ink}
          strokeWidth={1.6}
          filter={T.id === 'cyber' ? 'url(#neonGlow)' : undefined}
        />
        <rect
          x={-2.2}
          y={4}
          width={4.4}
          height={2.6}
          rx={1}
          fill="#94a3b8"
          stroke={ink}
          strokeWidth={1.2}
        />
        <line
          x1={0}
          y1={-11}
          x2={0}
          y2={-14}
          stroke={T.id === 'cyber' ? '#22d3ee' : '#f59e0b'}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (bubble === 'coffee') {
    return (
      <g transform={`translate(${bx}, ${by})`} className="anim-float">
        <ellipse
          cx={0}
          cy={0}
          rx={10.5}
          ry={8}
          fill={T.id === 'cyber' ? '#2d2654' : '#ffffff'}
          stroke={ink}
          strokeWidth={1.6}
        />
        <rect
          x={-3.5}
          y={-3.5}
          width={6.5}
          height={6.8}
          rx={1.3}
          fill={T.chart1}
          stroke={ink}
          strokeWidth={1.2}
        />
        <path d="M3,-2.5 C5,-2.5 5,1.5 3,1.5" fill="none" stroke={ink} strokeWidth={1.2} />
      </g>
    );
  }
  return (
    <g transform={`translate(${bx}, ${by})`} className="anim-float">
      <ellipse
        cx={0}
        cy={0}
        rx={10.5}
        ry={7.8}
        fill={T.id === 'cyber' ? '#3b336a' : '#ffffff'}
        stroke={ink}
        strokeWidth={1.6}
      />
      <polygon
        points="-4,6 -9,10 -1,7"
        fill={T.id === 'cyber' ? '#3b336a' : '#ffffff'}
        stroke={ink}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
      <circle cx={-3.8} cy={0} r={1.2} fill={T.chart2} />
      <circle cx={0} cy={0} r={1.2} fill={T.chart2} />
      <circle cx={3.8} cy={0} r={1.2} fill={T.chart2} />
    </g>
  );
};
