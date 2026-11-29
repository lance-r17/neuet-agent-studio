import React from 'react';
import {
  AGENT_ROSTER,
  evaluateSynergiesForLoadout,
  ROLE_CLASSES,
} from '../../engine/catalog';
import { wPt } from '../../engine/isometric';
import { SKIN_MAP, SKIN_SHADE_MAP } from '../../engine/themes';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  CenterUV,
  ThemePalette,
} from '../../engine/types';

export interface AgentSpriteProps {
  ag: AgentRuntimeState;
  loadout: AgentLoadout;
  T: ThemePalette;
  center: CenterUV;
  isSelected: boolean;
  onSelect: (id: AgentId, ev: React.MouseEvent) => void;
  onHoverTip: (text: string, ev: React.MouseEvent) => void;
  onHideTip: () => void;
}

export function getAgentDepth(ag: AgentRuntimeState): number {
  const isWalking = !!(ag.path && ag.path.length > 0);
  const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
  if (pose === 'sit_desk') return ag.u + ag.v + 0.05;
  if (pose === 'sit_sofa') return ag.u + ag.v;
  return ag.u + ag.v + 0.04;
}

export const AgentNamePill: React.FC<{
  ag: AgentRuntimeState;
  loadout: AgentLoadout;
  T: ThemePalette;
  center: CenterUV;
  isSelected: boolean;
  onSelect: (id: AgentId, ev: React.MouseEvent) => void;
}> = ({ ag, loadout, T, center, isSelected, onSelect }) => {
  const charId = ag.id;
  const meta = AGENT_ROSTER[charId] || AGENT_ROSTER.ara;
  const syns = evaluateSynergiesForLoadout(loadout);
  const roleObj = ROLE_CLASSES[loadout.roleClass] || ROLE_CLASSES.engineer;
  const pt = wPt(ag.u, ag.v, ag.z || 0, center);
  const isWalking = !!(ag.path && ag.path.length > 0);
  const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
  const facing = ag.facing || 'SE';
  const sofaFlip = facing === 'SE' ? -1 : 1;

  const lx = pose === 'sit_sofa' ? pt.x - 8 * sofaFlip : pt.x;
  const ly = pose === 'sit_desk' || pose === 'sit_sofa' ? pt.y + 15 : pt.y + 14;

  const hasSyn = syns.length > 0;
  const synBadgeCol = hasSyn ? syns[0].color : meta.dot;

  return (
    <g
      transform={`translate(${lx}, ${ly})`}
      className="cursor-pointer"
      data-agent={charId}
      onClick={(ev) => onSelect(charId, ev)}
    >
      <rect
        x={-44}
        y={-8.5}
        width={88}
        height={17}
        rx={8.5}
        fill={
          isSelected
            ? '#0f172a'
            : T.id === 'cyber'
              ? 'rgba(20,17,38,0.92)'
              : 'rgba(255,255,255,0.94)'
        }
        stroke={isSelected ? T.snapDash : hasSyn ? synBadgeCol : T.ink}
        strokeWidth={isSelected || hasSyn ? 1.8 : 1.3}
      />
      <text x={-33} y={3.5} textAnchor="middle" fontSize={9.5}>
        {hasSyn ? syns[0].icon : roleObj.icon}
      </text>
      <text
        x={6}
        y={3.4}
        textAnchor="middle"
        fontSize={9.1}
        fontWeight={700}
        fill={isSelected || T.id === 'cyber' ? '#ffffff' : '#1e293b'}
      >
        {meta.name}{' '}
        <tspan fontWeight={500} opacity={0.68}>
          {hasSyn ? '✦' : meta.num}
        </tspan>
      </text>
    </g>
  );
};

export const AgentSprite: React.FC<AgentSpriteProps> = ({
  ag,
  loadout: ld,
  T,
  center,
  isSelected,
  onSelect,
  onHoverTip,
  onHideTip,
}) => {
  const charId = ag.id;
  const C = T[charId] || T.ara;
  const meta = AGENT_ROSTER[charId] || AGENT_ROSTER.ara;
  const syns = evaluateSynergiesForLoadout(ld);
  const roleObj = ROLE_CLASSES[ld.roleClass] || ROLE_CLASSES.engineer;
  const hasOverclock = syns.some((s) => s.id === 'overclocked_hacker');
  const hasBugDuck = syns.some((s) => s.id === 'bug_whisperer');
  const ink = T.ink;

  const skin = SKIN_MAP[charId] || '#fbd3b6';
  const skinS = SKIN_SHADE_MAP[charId] || '#e6b493';
  const armCol = C.sleeve || C.top;
  const armColS = C.sleeve ? C.inner : C.topS;

  const pt = wPt(ag.u, ag.v, ag.z || 0, center);
  const isWalking = !!(ag.path && ag.path.length > 0);
  const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
  const facing = ag.facing || 'SE';

  const hoverSummary = syns.length
    ? `${meta.emoji} ${meta.name} · [${syns[0].icon} ${syns[0].name}] · ${ag.activity}`
    : `${meta.emoji} ${meta.name} (${roleObj.name}) · ${ag.activity}`;

  const renderHeadLoadoutExtras = (hx: number, hy: number, backView: boolean) => (
    <>
      {backView ? (
        <>
          {ld.gear === 'visor_gear' && !C.visor ? (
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
          {ld.gear === 'headset_mic' ? (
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
          {ld.gear === 'visor_gear' && !C.visor ? (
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
          {ld.gear === 'headset_mic' ? (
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

  const renderGearBackLayer = (backView: boolean, isSeated: boolean) => {
    if (isSeated || ld.gear === 'none') return null;
    if (ld.gear === 'backpack') {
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
    if (ld.gear === 'sketch_tube') {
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

  const renderGearFrontStraps = (yTop: number, yBot: number, backView: boolean) => {
    if (backView) return null;
    if (ld.gear === 'backpack') {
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
    if (ld.gear === 'sketch_tube') {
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

  const renderCompanionAndAura = () => (
    <>
      {ld.relic === 'mini_drone' && pose !== 'sit_desk' ? (
        <g transform="translate(-22, -72)" className="anim-drone">
          {syns.some((s) => s.id === 'swarm_architect') ? (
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

  const renderStandingHeldItem = () => {
    if (ag.status === 'COFFEE BREAK' || ag.status === 'COFFEE CHAT' || ag.status === 'BREWING') {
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

  const renderWalkingUnderarmTuck = () => {
    if (ld.gear === 'backpack') return null;
    if (ld.primary === 'laptop' || ld.primary === 'tablet' || ld.primary === 'clipboard') {
      const folioCol =
        ld.primary === 'clipboard' ? '#fde68a' : T.id === 'cyber' ? '#38bdf8' : '#e2e8f0';
      return (
        <polygon
          points="2,-44 11,-41 9,-32 0,-35"
          fill={folioCol}
          stroke={ink}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      );
    }
    return null;
  };

  const renderHead = (hx: number, hy: number, backView: boolean) => {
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
          {renderHeadLoadoutExtras(hx, hy, true)}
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
        {renderHeadLoadoutExtras(hx, hy, false)}
      </g>
    );
  };

  const renderHairBehindBody = (hx: number, hy: number, backView: boolean) => {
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

  const renderTorsoDetails = (yTop: number, yBot: number, backView: boolean) => {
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

  const renderBubble = (bx: number, by: number) => {
    if (!ag.bubble) return null;
    if (ag.bubble === 'bulb') {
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
    if (ag.bubble === 'coffee') {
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

  const selRing = (rx: number, ry: number) =>
    isSelected ? (
      <ellipse
        cx={rx}
        cy={ry}
        rx={19}
        ry={8.5}
        fill="none"
        stroke={T.snapDash}
        strokeWidth={2}
        strokeDasharray="4 3"
      />
    ) : null;

  if (pose === 'sit_desk') {
    const deskFlip = facing === 'NW' ? -1 : 1;
    const typeAnimCls =
      hasOverclock || ld.relic === 'energy_soda' ? 'anim-typing-fast' : 'anim-typing';
    return (
      <g
        className="iso-agent"
        data-agent={charId}
        onClick={(ev) => onSelect(charId, ev)}
        onMouseEnter={(ev) => onHoverTip(hoverSummary, ev)}
        onMouseLeave={onHideTip}
      >
        <g transform={`translate(${pt.x}, ${pt.y})`}>
          {selRing(0, 3)}
          <ellipse cx={0} cy={3} rx={15} ry={6.8} fill="rgba(15,23,42,0.18)" />
          <g transform={`scale(${deskFlip}, 1)`}>
            <path
              d="M-10,3 L0,-1 L10,3 M0,-1 L0,-11"
              stroke={ink}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <ellipse
              cx={0}
              cy={-12.5}
              rx={13.5}
              ry={6.5}
              fill={T.chairShade}
              stroke={ink}
              strokeWidth={2}
            />

            <path
              d="M2,-16 L11,-11 L11,-2 L5,-2 L5,-9 L-2,-13 Z"
              fill={C.botS}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <path
              d="M-3,-15 L6,-10 L6,-1 L0,-1 L0,-8 L-7,-12 Z"
              fill={C.bot}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />

            <g className="anim-seat-breathe">
              <g className={typeAnimCls}>
                <path
                  d="M-6,-41 Q-2,-34 7,-33"
                  fill="none"
                  stroke={ink}
                  strokeWidth={6.8}
                  strokeLinecap="round"
                />
                <path
                  d="M-6,-41 Q-2,-34 7,-33"
                  fill="none"
                  stroke={armColS}
                  strokeWidth={4}
                  strokeLinecap="round"
                />
              </g>
              <path
                d="M-8.5,-46 C-10.5,-36 -9.5,-22 -8,-15 L7.5,-15 C8.5,-22 9,-36 7.5,-46 Z"
                fill={C.top}
                stroke={ink}
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              {renderTorsoDetails(-46, -15, true)}
              <g className={typeAnimCls}>
                <path d="M6.5,-40 L16,-33" stroke={ink} strokeWidth={7} strokeLinecap="round" />
                <path
                  d="M6.5,-40 L16,-33"
                  stroke={armCol}
                  strokeWidth={4.2}
                  strokeLinecap="round"
                />
                <circle cx={17} cy={-32.5} r={2.5} fill={skin} stroke={ink} strokeWidth={1.5} />
              </g>
              {renderHead(0, -56, true)}
            </g>

            <path
              d="M-13,-13 C-14,-35 -7,-41 1,-39 C7,-37 9,-29 7,-13 Z"
              fill={T.chairMain}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            {T.id === 'cyber' ? (
              <path
                d="M-10,-15 C-11,-31 -5,-36 1,-35"
                fill="none"
                stroke={T.chairPiping}
                strokeWidth={1.4}
                strokeLinecap="round"
              />
            ) : null}
          </g>
          {renderBubble(20, -76)}
        </g>
      </g>
    );
  }

  if (pose === 'sit_sofa') {
    const sofaFlip = facing === 'SE' ? -1 : 1;
    const lapPropCol =
      ld.primary === 'clipboard'
        ? '#fde68a'
        : ld.relic === 'boba'
          ? '#f5d0a9'
          : T.id === 'cyber'
            ? '#38bdf8'
            : '#ffffff';
    return (
      <g
        className="iso-agent"
        data-agent={charId}
        onClick={(ev) => onSelect(charId, ev)}
        onMouseEnter={(ev) => onHoverTip(hoverSummary, ev)}
        onMouseLeave={onHideTip}
      >
        <g transform={`translate(${pt.x}, ${pt.y})`}>
          {selRing(-2 * sofaFlip, 2)}
          <g transform={`scale(${sofaFlip}, 1)`}>
            <ellipse cx={-2} cy={2.2} rx={12} ry={4.8} fill="rgba(15,23,42,0.16)" />
            <ellipse cx={16.5} cy={-19.5} rx={10.5} ry={4.8} fill="rgba(15,23,42,0.16)" />

            <path
              d="M13,-24 L1,-17 L0,-3 L6,-3 L7,-14 L18,-20 Z"
              fill={C.botS}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <path
              d="M6,-3 L-5,-1 C-6.5,1.8 -1,2.8 6,1.2 Z"
              fill={C.shoe}
              stroke={ink}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />

            <path
              d="M17,-22 L5,-15 L4,-1 L10,-1 L11,-12 L22,-18 Z"
              fill={C.bot}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <path
              d="M10,-1 L-1,1 C-2.5,3.8 3,4.8 10,3.2 Z"
              fill={C.shoe}
              stroke={ink}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
            <line x1={-0.5} y1={3} x2={9} y2={2} stroke="#ffffff" strokeWidth={1.1} />

            <g className="anim-seat-breathe">
              <g transform="translate(18, -48) scale(-1, 1)">
                {renderHairBehindBody(0, -11, false)}
              </g>
              <path
                d="M13,-44 Q6,-36 6,-28"
                fill="none"
                stroke={ink}
                strokeWidth={6.8}
                strokeLinecap="round"
              />
              <path
                d="M13,-44 Q6,-36 6,-28"
                fill="none"
                stroke={armColS}
                strokeWidth={4}
                strokeLinecap="round"
              />
              <circle cx={6} cy={-27} r={2.5} fill={skin} stroke={ink} strokeWidth={1.5} />

              <g transform="translate(18, -21) rotate(7) translate(0, 27) scale(-1, 1)">
                <path
                  d="M-9,-28 C-10.5,-18 -9.5,-5 -8,0 L8,0 C9,-5 9.5,-18 7.5,-28 Z"
                  fill={C.top}
                  stroke={ink}
                  strokeWidth={2.1}
                  strokeLinejoin="round"
                />
                {renderTorsoDetails(-28, 0, false)}
                {renderGearFrontStraps(-28, 0, false)}
              </g>

              <path
                d="M23,-42 Q22,-31 12,-29"
                fill="none"
                stroke={ink}
                strokeWidth={7}
                strokeLinecap="round"
              />
              <path
                d="M23,-42 Q22,-31 12,-29"
                fill="none"
                stroke={armCol}
                strokeWidth={4.2}
                strokeLinecap="round"
              />
              {ld.primary === 'laptop' || ld.primary === 'tablet' ? (
                <polygon
                  points="3,-30 12,-34 17,-31 8,-27"
                  fill={lapPropCol}
                  stroke={ink}
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                />
              ) : (
                <rect
                  x={6.5}
                  y={-34.5}
                  width={6.5}
                  height={7.5}
                  rx={1.5}
                  fill={lapPropCol}
                  stroke={ink}
                  strokeWidth={1.5}
                />
              )}
              <circle cx={12} cy={-29} r={2.5} fill={skin} stroke={ink} strokeWidth={1.5} />

              <g transform="translate(19, -59) scale(-1, 1)">{renderHead(0, 0, false)}</g>
            </g>
          </g>
          {renderCompanionAndAura()}
          {renderBubble(22 * sofaFlip, -82)}
        </g>
      </g>
    );
  }

  const isBack = facing === 'NE' || facing === 'NW';
  const flipX = facing === 'SW' || facing === 'NW' ? -1 : 1;
  const stride = isWalking ? Math.sin(ag.walkPhase || 0) : 0;
  const walkBounce = isWalking ? -Math.abs(Math.sin(ag.walkPhase || 0)) * 2.2 : 0;
  const isPointing = !isWalking && (pose === 'point_back' || pose === 'point_front');
  const isHoldingProp = !isWalking && !isPointing;

  let charGraphic: React.ReactNode;
  if (isBack) {
    const rFootX = isWalking ? stride * 6.5 : -2;
    const rFootY = isWalking ? -stride * 2.5 : 1;
    const lFootX = isWalking ? -stride * 6.5 : 2;
    const lFootY = isWalking ? stride * 2.5 : -3.5;

    const rArmEndX = isPointing ? 20 : isWalking ? -stride * 7.5 : 6;
    const rArmEndY = isPointing ? -58 : isWalking ? -33 + stride * 3 : -32;
    const lArmEndX = isWalking ? stride * 7.5 : -10.5;
    const lArmEndY = isWalking ? -35 - stride * 3 : -33;

    charGraphic = (
      <g transform={`translate(0, ${walkBounce.toFixed(2)}) scale(${flipX}, 1)`}>
        <path
          d={`M-8,-51 Q${(-9 + lArmEndX * 0.35).toFixed(1)},-42 ${lArmEndX.toFixed(1)},${lArmEndY.toFixed(1)}`}
          fill="none"
          stroke={ink}
          strokeWidth={7}
          strokeLinecap="round"
        />
        <path
          d={`M-8,-51 Q${(-9 + lArmEndX * 0.35).toFixed(1)},-42 ${lArmEndX.toFixed(1)},${lArmEndY.toFixed(1)}`}
          fill="none"
          stroke={armColS}
          strokeWidth={4.1}
          strokeLinecap="round"
        />
        <circle
          cx={+lArmEndX.toFixed(1)}
          cy={+lArmEndY.toFixed(1)}
          r={2.5}
          fill={skin}
          stroke={ink}
          strokeWidth={1.5}
        />

        <path
          d={`M-4,-28 L${(lFootX - 3).toFixed(1)},${lFootY.toFixed(1)} L${(lFootX + 4.5).toFixed(1)},${lFootY.toFixed(1)} L3,-28 Z`}
          fill={C.botS}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
        <path
          d={`M${(lFootX - 3).toFixed(1)},${lFootY.toFixed(1)} L${(lFootX + 8).toFixed(1)},${(lFootY - 1).toFixed(1)} C${(lFootX + 9).toFixed(1)},${(lFootY + 2).toFixed(1)} ${(lFootX + 4).toFixed(1)},${(lFootY + 3.5).toFixed(1)} ${(lFootX - 3).toFixed(1)},${(lFootY + 2.5).toFixed(1)} Z`}
          fill={C.shoe}
          stroke={ink}
          strokeWidth={1.8}
        />

        <path
          d={`M1.5,-28 L${(rFootX - 3.5).toFixed(1)},${rFootY.toFixed(1)} L${(rFootX + 4).toFixed(1)},${rFootY.toFixed(1)} L7.5,-28 Z`}
          fill={C.bot}
          stroke={ink}
          strokeWidth={2.1}
          strokeLinejoin="round"
        />
        <path
          d={`M${(rFootX - 4).toFixed(1)},${rFootY.toFixed(1)} L${(rFootX + 7).toFixed(1)},${rFootY.toFixed(1)} C${(rFootX + 8).toFixed(1)},${(rFootY + 3).toFixed(1)} ${(rFootX + 2).toFixed(1)},${(rFootY + 4).toFixed(1)} ${(rFootX - 4).toFixed(1)},${(rFootY + 3).toFixed(1)} Z`}
          fill={C.shoe}
          stroke={ink}
          strokeWidth={1.8}
        />

        <path
          d={`M-9.5,-57 C-11.5,-45 -10.5,-32 ${C.outfit === 'coat' ? '-10.5,-22 L9.5,-22' : '-9.5,-28 L8.5,-28'} C9.5,-33 10,-46 8,-57 Z`}
          fill={C.top}
          stroke={ink}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        {renderTorsoDetails(-57, -28, true)}
        {renderGearBackLayer(true, false)}

        <path
          d={`M6.5,-50 Q${((6.5 + rArmEndX) * 0.5).toFixed(1)},${isPointing ? -54 : -41} ${rArmEndX.toFixed(1)},${rArmEndY.toFixed(1)}`}
          fill="none"
          stroke={ink}
          strokeWidth={7.4}
          strokeLinecap="round"
        />
        <path
          d={`M6.5,-50 Q${((6.5 + rArmEndX) * 0.5).toFixed(1)},${isPointing ? -54 : -41} ${rArmEndX.toFixed(1)},${rArmEndY.toFixed(1)}`}
          fill="none"
          stroke={armCol}
          strokeWidth={4.3}
          strokeLinecap="round"
        />
        <circle
          cx={+rArmEndX.toFixed(1)}
          cy={+rArmEndY.toFixed(1)}
          r={2.7}
          fill={skin}
          stroke={ink}
          strokeWidth={1.6}
        />

        {renderHead(0, -68, true)}
      </g>
    );
  } else {
    const nearFootX = isWalking ? stride * 7.2 : isHoldingProp ? -4 : 2;
    const farFootX = isWalking ? -stride * 7.2 : isHoldingProp ? 4.5 : -3.5;
    const farArmX = isPointing ? 21 : isWalking ? stride * 8.5 : isHoldingProp ? 11.5 : 11;
    const farArmY = isPointing ? -58 : isWalking ? -34 : isHoldingProp ? -38 : -32;
    const nearArmX = isWalking ? -stride * 8.5 : -10.5;
    const nearArmY = isWalking ? -33 : -32;

    charGraphic = (
      <g transform={`translate(0, ${walkBounce.toFixed(2)}) scale(${flipX}, 1)`}>
        {renderHairBehindBody(0, -68, false)}
        {renderGearBackLayer(false, false)}

        <path
          d={`M6.5,-52 Q${((6.5 + farArmX) * 0.52).toFixed(1)},${isPointing ? -55 : -42} ${farArmX.toFixed(1)},${farArmY}`}
          fill="none"
          stroke={ink}
          strokeWidth={7.2}
          strokeLinecap="round"
        />
        <path
          d={`M6.5,-52 Q${((6.5 + farArmX) * 0.52).toFixed(1)},${isPointing ? -55 : -42} ${farArmX.toFixed(1)},${farArmY}`}
          fill="none"
          stroke={armColS}
          strokeWidth={4.2}
          strokeLinecap="round"
        />
        <circle
          cx={+farArmX.toFixed(1)}
          cy={farArmY + 0.8}
          r={2.6}
          fill={skin}
          stroke={ink}
          strokeWidth={1.5}
        />

        {isWalking ? renderWalkingUnderarmTuck() : null}

        <path
          d={`M0.5,-29 L${(farFootX - 3).toFixed(1)},-2.5 L${(farFootX + 4.5).toFixed(1)},-2.5 L7.5,-29 Z`}
          fill={C.botS}
          stroke={ink}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        <path
          d={`M${(farFootX - 3).toFixed(1)},-2.5 L${(farFootX + 8).toFixed(1)},-1.5 C${(farFootX + 9).toFixed(1)},1.5 ${(farFootX + 4).toFixed(1)},2.5 ${(farFootX - 3).toFixed(1)},1.5 Z`}
          fill={C.shoe}
          stroke={ink}
          strokeWidth={1.8}
        />

        <path
          d={`M-6,-28 L${(nearFootX - 3.5).toFixed(1)},0 L${(nearFootX + 4).toFixed(1)},0 L1.5,-28 Z`}
          fill={C.bot}
          stroke={ink}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        <path
          d={`M${(nearFootX - 3.5).toFixed(1)},0 L${(nearFootX + 7.5).toFixed(1)},1 C${(nearFootX + 8.5).toFixed(1)},4 ${(nearFootX + 3).toFixed(1)},5 ${(nearFootX - 3.5).toFixed(1)},4 Z`}
          fill={C.shoe}
          stroke={ink}
          strokeWidth={1.8}
        />
        <line
          x1={+(nearFootX - 3).toFixed(1)}
          y1={3.4}
          x2={+(nearFootX + 7).toFixed(1)}
          y2={3.8}
          stroke="#ffffff"
          strokeWidth={1.2}
        />

        <path
          d={`M-10,-57 C-12,-45 -11,-32 ${C.outfit === 'coat' ? '-11,-22 L10,-22' : '-10,-28 L9,-28'} C10,-33 10,-46 8,-57 Z`}
          fill={C.top}
          stroke={ink}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        {renderTorsoDetails(-57, -28, false)}
        {renderGearFrontStraps(-57, -28, false)}

        {isHoldingProp ? (
          <>
            <path
              d="M-7,-51 Q-6,-39 3,-40"
              fill="none"
              stroke={ink}
              strokeWidth={7.4}
              strokeLinecap="round"
            />
            <path
              d="M-7,-51 Q-6,-39 3,-40"
              fill="none"
              stroke={armCol}
              strokeWidth={4.4}
              strokeLinecap="round"
            />
            {renderStandingHeldItem()}
            <circle cx={3} cy={-39.5} r={2.7} fill={skin} stroke={ink} strokeWidth={1.6} />
          </>
        ) : (
          <>
            <path
              d={`M-7,-51 Q${((-7 + nearArmX) * 0.52).toFixed(1)},-41 ${nearArmX.toFixed(1)},${nearArmY}`}
              fill="none"
              stroke={ink}
              strokeWidth={7.4}
              strokeLinecap="round"
            />
            <path
              d={`M-7,-51 Q${((-7 + nearArmX) * 0.52).toFixed(1)},-41 ${nearArmX.toFixed(1)},${nearArmY}`}
              fill="none"
              stroke={armCol}
              strokeWidth={4.4}
              strokeLinecap="round"
            />
            {C.holoArm ? (
              <ellipse
                cx={+(nearArmX * 0.88).toFixed(1)}
                cy={-37}
                rx={3.8}
                ry={2.2}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={1.5}
              />
            ) : null}
            <circle
              cx={+nearArmX.toFixed(1)}
              cy={nearArmY + 0.8}
              r={2.7}
              fill={skin}
              stroke={ink}
              strokeWidth={1.6}
            />
          </>
        )}

        {renderHead(0, -68, false)}
      </g>
    );
  }

  return (
    <g
      className="iso-agent"
      data-agent={charId}
      onClick={(ev) => onSelect(charId, ev)}
      onMouseEnter={(ev) => onHoverTip(hoverSummary, ev)}
      onMouseLeave={onHideTip}
    >
      <g transform={`translate(${pt.x}, ${pt.y})`}>
        {selRing(0, 2)}
        <ellipse cx={0} cy={2} rx={15} ry={6.5} fill="rgba(15,23,42,0.16)" />
        <g className={isWalking ? '' : 'anim-agent-bob'}>{charGraphic}</g>
        {renderCompanionAndAura()}
        {renderBubble(22, -84)}
      </g>
    </g>
  );
};
