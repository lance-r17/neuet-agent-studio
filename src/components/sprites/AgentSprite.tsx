import React from 'react';
import { AGENT_ROSTER } from '../../engine/catalog';
import { resolveCharacterAppearance } from '../../engine/characters';
import { wPt } from '../../engine/isometric';
import { ROLES_SPEC } from '../../engine/roles';
import {
  buildDeskSeatGeometry,
  buildSofaSeatGeometry,
  type DeskFacing,
  projectDeskLocalOffset,
  projectSofaLocalOffset,
  type SofaFacing,
} from '../../engine/seatGeometry';
import type {
  AgentCarriedAttachment,
  AgentChoreographyPresentation,
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  BubbleKind,
  CenterUV,
  CharacterOutfitPalette,
  ThemeId,
  ThemePalette,
} from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import {
  CarriedDossierFolio,
  CarriedOutputCase,
  type ContextCarrierKind,
  type ContextCarrierPhase,
  ContextDeliveryCarrier,
  type ContextDeliveryCarrierProps,
} from '../stage/ChoreographyGlyphs';
import { CharacterHead, HairBehindBody } from './CharacterHead';
import {
  McpWornLayer,
  TerminalHeldItem,
  TerminalWalkingFolio,
} from './RoleLoadoutAttachments';

export interface AgentSpriteProps {
  ag: AgentRuntimeState;
  loadout: AgentLoadout;
  T: ThemePalette;
  center: CenterUV;
  isSelected: boolean;
  onSelect: (id: AgentId, ev: React.MouseEvent) => void;
  onHoverTip: (text: string, ev: React.MouseEvent) => void;
  onHideTip: () => void;
  showSelectionRing?: boolean;
  showFloorDot?: boolean;
  floorDotColor?: string;
  suppressBubble?: boolean;
  theme?: ThemeId;
  carriedAttachment?: AgentCarriedAttachment | null;
  choreoPresentation?: AgentChoreographyPresentation;
  reducedMotion?: boolean;
  opacity?: number;
  replayDimmed?: boolean;
}

export interface AgentHitTargetProps {
  id?: AgentId;
  ag?: AgentRuntimeState;
  center?: CenterUV;
  x?: number;
  y?: number;
  radius?: number;
  onSelect?: (id: AgentId, ev: React.MouseEvent<SVGCircleElement>) => void;
  onClick?: (ev: React.MouseEvent<SVGCircleElement>) => void;
  onPointerDown?: (ev: React.PointerEvent<SVGCircleElement>) => void;
}

export interface AgentNamePillProps {
  ag: AgentRuntimeState;
  loadout: AgentLoadout;
  T: ThemePalette;
  center: CenterUV;
  isSelected: boolean;
  onSelect: (id: AgentId, ev: React.MouseEvent) => void;
  selectedOnly?: boolean;
}

const StandingCoffeeMug: React.FC<{ T: ThemePalette }> = ({ T }) => (
  <>
    <path
      d="M9.5,-45 C12.5,-45 12.5,-39 9.5,-39"
      fill="none"
      stroke={T.ink}
      strokeWidth={1.7}
    />
    <rect
      x={2}
      y={-47}
      width={8}
      height={9.5}
      rx={1.8}
      fill={T.id === 'cyber' ? '#38bdf8' : '#ffffff'}
      stroke={T.ink}
      strokeWidth={1.8}
    />
  </>
);

const TorsoDetails: React.FC<{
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

const AgentBubble: React.FC<{
  bubble: BubbleKind;
  agentId: AgentId;
  bx: number;
  by: number;
  T: ThemePalette;
}> = ({ bubble, agentId, bx, by, T }) => {
  if (!bubble) return null;
  const ink = T.ink;
  const testId = `agent-bubble-${agentId}`;
  if (bubble === 'bulb') {
    return (
      <g
        transform={`translate(${bx}, ${by})`}
        className="anim-float"
        data-agent-bubble={agentId}
        data-testid={testId}
      >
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
      <g
        transform={`translate(${bx}, ${by})`}
        className="anim-float"
        data-agent-bubble={agentId}
        data-testid={testId}
      >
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
    <g
      transform={`translate(${bx}, ${by})`}
      className="anim-float"
      data-agent-bubble={agentId}
      data-testid={testId}
    >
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

export function getAgentDepth(ag: AgentRuntimeState): number {
  const isWalking = !!(ag.path && ag.path.length > 0);
  const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
  if (pose === 'sit_desk') return ag.u + ag.v + 0.05;
  if (pose === 'sit_sofa') return ag.u + ag.v;
  return ag.u + ag.v + 0.04;
}

export const AgentHitTarget: React.FC<AgentHitTargetProps> = ({
  id,
  ag,
  center,
  x,
  y,
  radius = 22,
  onSelect,
  onClick,
  onPointerDown,
}) => {
  const resolvedId: AgentId = id ?? ag?.id ?? 'ara';
  let cx = x ?? 0;
  let cy = y ?? 0;

  if ((x === undefined || y === undefined) && ag && center) {
    const pt = wPt(ag.u, ag.v, ag.z || 0, center);
    const isWalking = !!(ag.path && ag.path.length > 0);
    const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
    const facing = ag.facing || 'SE';
    const sofaFacing: SofaFacing = facing === 'SE' ? 'SE' : 'SW';
    const sofaGeom = pose === 'sit_sofa' ? buildSofaSeatGeometry(sofaFacing) : null;
    if (x === undefined) {
      cx = sofaGeom ? pt.x + sofaGeom.hitTargetOffset.x : pt.x;
    }
    if (y === undefined) {
      cy = sofaGeom
        ? pt.y + sofaGeom.hitTargetOffset.y
        : pose === 'sit_desk'
          ? pt.y - 22
          : pt.y - 26;
    }
  }

  return (
    <circle
      cx={cx}
      cy={cy}
      r={radius}
      fill="transparent"
      className="cursor-pointer"
      data-agent={resolvedId}
      data-testid={`stage-agent-${resolvedId}`}
      onClick={(ev) => {
        onClick?.(ev);
        if (onSelect) {
          onSelect(resolvedId, ev);
        }
      }}
      onPointerDown={onPointerDown}
    />
  );
};

export const AgentNamePill: React.FC<AgentNamePillProps> = ({
  ag,
  loadout,
  T,
  center,
  isSelected,
  onSelect,
  selectedOnly = false,
}) => {
  if (selectedOnly && !isSelected) {
    return <AgentHitTarget ag={ag} center={center} onSelect={onSelect} />;
  }

  const charId = ag.id;
  const meta = AGENT_ROSTER[charId] || AGENT_ROSTER.ara;
  const roleSpec = ROLES_SPEC[loadout.role];
  const pt = wPt(ag.u, ag.v, ag.z || 0, center);
  const isWalking = !!(ag.path && ag.path.length > 0);
  const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
  const facing = ag.facing || 'SE';
  const sofaFacing: SofaFacing = facing === 'SE' ? 'SE' : 'SW';
  const sofaGeom = pose === 'sit_sofa' ? buildSofaSeatGeometry(sofaFacing) : null;

  const lx = sofaGeom ? pt.x + sofaGeom.namePillOffset.x : pt.x;
  const ly = sofaGeom
    ? pt.y + sofaGeom.namePillOffset.y
    : pose === 'sit_desk'
      ? pt.y + 15
      : pt.y + 14;

  return (
    <g
      transform={`translate(${lx}, ${ly})`}
      className="cursor-pointer"
      data-agent={charId}
      data-testid={`stage-agent-${charId}`}
      onClick={(ev) => onSelect(charId, ev)}
    >
      <rect
        x={-46}
        y={-9}
        width={92}
        height={18}
        rx={9}
        fill={
          isSelected
            ? '#0f172a'
            : T.id === 'cyber'
              ? 'rgba(20,17,38,0.92)'
              : 'rgba(255,255,255,0.94)'
        }
        stroke={isSelected ? T.snapDash : T.ink}
        strokeWidth={isSelected ? 1.8 : 1.3}
      />
      <g transform="translate(-40, -6.5)" className="pointer-events-none">
        <VectorIconSvg icon={roleSpec.icon} size={13} theme={T.id} />
      </g>
      <text
        x={6}
        y={3.4}
        textAnchor="middle"
        fontSize={9.1}
        fontWeight={700}
        fill={isSelected || T.id === 'cyber' ? '#ffffff' : '#1e293b'}
        className="pointer-events-none"
      >
        {meta.name}{' '}
        <tspan fontWeight={500} opacity={0.68}>
          {meta.num}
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
  showSelectionRing,
  showFloorDot = false,
  floorDotColor,
  suppressBubble = false,
  theme,
  carriedAttachment = null,
  choreoPresentation,
  reducedMotion = false,
  opacity,
  replayDimmed = false,
}) => {
  const effectiveBubble = suppressBubble ? null : ag.bubble;
  const resolvedTheme = theme ?? T.id;
  const charId = ag.id;
  const { style: C, skin, skinShade: skinS, armCol, armColS } = resolveCharacterAppearance(
    T,
    charId,
  );
  const meta = AGENT_ROSTER[charId] || AGENT_ROSTER.ara;
  const roleSpec = ROLES_SPEC[ld.role];
  const ink = T.ink;

  const pt = wPt(ag.u, ag.v, ag.z || 0, center);
  const isWalking = !!(ag.path && ag.path.length > 0);
  const pose = isWalking ? 'walk' : ag.pose || 'stand_mug';
  const facing = ag.facing || 'SE';

  const hoverSummary = `${meta.name} (${roleSpec.name}) · ${ag.activity}`;

  const shouldShowRing = showSelectionRing ?? isSelected;
  const resolvedDotColor = floorDotColor ?? roleSpec.color;

  const selRing = (rx: number, ry: number) =>
    shouldShowRing ? (
      <ellipse
        cx={rx}
        cy={ry}
        rx={19}
        ry={8.5}
        fill="none"
        stroke={T.snapDash}
        strokeWidth={2}
        strokeDasharray="4 3"
        data-selection-ring="true"
      />
    ) : null;

  const floorDot = (dx: number, dy: number) =>
    showFloorDot ? (
      <circle
        cx={dx}
        cy={dy}
        r={3}
        fill={resolvedDotColor}
        stroke={ink}
        strokeWidth={1.5}
        data-floor-dot="true"
      />
    ) : null;

  const presEnv = choreoPresentation?.envelope ?? 0;
  const gripYOff =
    presEnv > 0 && choreoPresentation
      ? +(choreoPresentation.localYOffsetPx * presEnv).toFixed(2)
      : 0;
  const strideFreq =
    presEnv > 0 && choreoPresentation
      ? 1 + (choreoPresentation.strideMultiplier - 1) * presEnv
      : 1;
  const effectiveWalkPhase = (ag.walkPhase || 0) * strideFreq;
  const carrierFacing: 1 | -1 = facing === 'SW' || facing === 'NW' ? -1 : 1;

  const renderCarriedProp = (gx: number, gy: number) => {
    if (!carriedAttachment) return null;
    const adjY = +(gy + gripYOff).toFixed(2);
    if (carriedAttachment.carrierKind) {
      const carrierProps: ContextDeliveryCarrierProps = {
        kind: carriedAttachment.carrierKind as ContextCarrierKind,
        phase: (carriedAttachment.carrierPhase ??
          (carriedAttachment.kind === 'output_case' ? 'seal' : 'carry')) as ContextCarrierPhase,
        theme: resolvedTheme,
        T,
        x: gx,
        y: adjY,
        scale: 0.94,
        facing: carrierFacing,
        verdict: carriedAttachment.verdict,
        outputNumber: carriedAttachment.outputNumber,
        reducedMotion,
      };
      return <ContextDeliveryCarrier {...carrierProps} />;
    }
    if (carriedAttachment.kind === 'output_case') {
      return (
        <CarriedOutputCase
          theme={resolvedTheme}
          T={T}
          outputNumber={carriedAttachment.outputNumber}
          x={gx}
          y={adjY}
          scale={0.94}
        />
      );
    }
    return (
      <CarriedDossierFolio
        theme={resolvedTheme}
        T={T}
        variant={carriedAttachment.kind === 'dossier_review' ? 'review' : 'relay'}
        x={gx}
        y={adjY}
        scale={0.94}
      />
    );
  };

  if (pose === 'sit_desk') {
    const deskFacing: DeskFacing = facing === 'NW' ? 'NW' : 'NE';
    const deskFlip = deskFacing === 'NW' ? -1 : 1;
    const deskGeom = buildDeskSeatGeometry('NE');
    const seatOrigin = projectDeskLocalOffset(0, 0, deskGeom.seatTopCenter.y * -1, 'NE');
    const typeAnimCls = 'anim-typing';
    return (
      <g
        className="iso-agent"
        data-agent={charId}
        data-pose="sit_desk"
        data-facing={deskFacing}
        data-spotlight-dimmed={replayDimmed ? 'true' : 'false'}
        data-replay-dimmed={replayDimmed ? 'true' : undefined}
        opacity={opacity}
        onClick={(ev) => onSelect(charId, ev)}
        onMouseEnter={(ev) => onHoverTip(hoverSummary, ev)}
        onMouseLeave={onHideTip}
      >
        <g transform={`translate(${pt.x}, ${pt.y})`}>
          {selRing(0, 3)}
          <ellipse cx={0} cy={3} rx={15} ry={6.8} fill="rgba(15,23,42,0.18)" />
          {floorDot(0, 6.5)}
          <g transform={`scale(${deskFlip}, 1)`}>
            <g data-seat-part="desk-legs">
              <path
                d={deskGeom.farLeg.legPath}
                fill={C.botS}
                stroke={ink}
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              <path
                d={deskGeom.farLeg.shoePath}
                fill={C.shoe}
                stroke={ink}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
              <path
                d={deskGeom.nearLeg.legPath}
                fill={C.bot}
                stroke={ink}
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              <path
                d={deskGeom.nearLeg.shoePath}
                fill={C.shoe}
                stroke={ink}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
              <line
                x1={deskGeom.nearSoleHighlight.x1}
                y1={deskGeom.nearSoleHighlight.y1}
                x2={deskGeom.nearSoleHighlight.x2}
                y2={deskGeom.nearSoleHighlight.y2}
                stroke="#ffffff"
                strokeWidth={1.1}
              />
            </g>

            <g data-seat-part="chair-base">
              <path
                d="M-10,3 L0,-1 L10,3 M0,-1 L0,-11"
                stroke={ink}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            </g>
            <ellipse
              data-seat-part="chair-seat"
              cx={seatOrigin.x}
              cy={seatOrigin.y}
              rx={13.5}
              ry={6.5}
              fill={T.chairShade}
              stroke={ink}
              strokeWidth={2}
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
              <TorsoDetails yTop={-46} yBot={-15} backView={true} C={C} T={T} />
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
              <CharacterHead
                hx={0}
                hy={-56}
                backView={true}
                charId={charId}
                C={C}
                skin={skin}
                skinS={skinS}
                ink={ink}
                gear="none"
                hasBugDuck={false}
              />
              <McpWornLayer
                mcp={ld.mcp}
                layer="head"
                backView={true}
                isSeated={true}
                T={T}
                hx={0}
                hy={-56}
              />
            </g>

            <path
              data-seat-part="chair-backrest"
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
          {renderCarriedProp(11, -40)}
          <AgentBubble bubble={effectiveBubble} agentId={charId} bx={20} by={-76} T={T} />
        </g>
      </g>
    );
  }

  if (pose === 'sit_sofa') {
    const sofaFacing: SofaFacing = facing === 'SE' ? 'SE' : 'SW';
    const sofaFlip = sofaFacing === 'SE' ? -1 : 1;
    const sofaGeom = buildSofaSeatGeometry('SW');
    const orientedGeom = buildSofaSeatGeometry(sofaFacing);
    const lapPropCol =
      ld.primary === 'term_dispatch'
        ? '#fde68a'
        : T.id === 'cyber'
          ? '#38bdf8'
          : '#ffffff';
    const lapHandPt = projectSofaLocalOffset(0.84, 0.04, 12.8 + 15.6, 'SW');
    const lapPtsStr = sofaGeom.lapPropPoints.map((p) => `${p.x},${p.y}`).join(' ');

    return (
      <g
        className="iso-agent"
        data-agent={charId}
        data-pose="sit_sofa"
        data-facing={sofaFacing}
        data-spotlight-dimmed={replayDimmed ? 'true' : 'false'}
        data-replay-dimmed={replayDimmed ? 'true' : undefined}
        opacity={opacity}
        onClick={(ev) => onSelect(charId, ev)}
        onMouseEnter={(ev) => onHoverTip(hoverSummary, ev)}
        onMouseLeave={onHideTip}
      >
        <g transform={`translate(${pt.x}, ${pt.y})`}>
          {selRing(orientedGeom.selRingOffset.x, orientedGeom.selRingOffset.y)}
          {floorDot(orientedGeom.floorDotOffset.x, orientedGeom.floorDotOffset.y)}
          <g transform={`scale(${sofaFlip}, 1)`}>
            <ellipse
              cx={sofaGeom.floorShadow.x}
              cy={sofaGeom.floorShadow.y}
              rx={11.5}
              ry={4.6}
              fill="rgba(15,23,42,0.16)"
            />
            <ellipse
              cx={sofaGeom.cushionShadow.x}
              cy={sofaGeom.cushionShadow.y}
              rx={10}
              ry={4.5}
              fill="rgba(15,23,42,0.16)"
            />

            <g data-seat-part="sofa-legs">
              <path
                d={sofaGeom.farLeg.legPath}
                fill={C.botS}
                stroke={ink}
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              <path
                d={sofaGeom.farLeg.shoePath}
                fill={C.shoe}
                stroke={ink}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
              <path
                d={sofaGeom.nearLeg.legPath}
                fill={C.bot}
                stroke={ink}
                strokeWidth={2.1}
                strokeLinejoin="round"
              />
              <path
                d={sofaGeom.nearLeg.shoePath}
                fill={C.shoe}
                stroke={ink}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
              <line
                x1={sofaGeom.nearSoleHighlight.x1}
                y1={sofaGeom.nearSoleHighlight.y1}
                x2={sofaGeom.nearSoleHighlight.x2}
                y2={sofaGeom.nearSoleHighlight.y2}
                stroke="#ffffff"
                strokeWidth={1.1}
              />
            </g>

            <g className="anim-seat-breathe">
              <g
                transform={`translate(${sofaGeom.hairBehindOffset.x}, ${sofaGeom.hairBehindOffset.y}) scale(-1, 1)`}
              >
                <HairBehindBody hx={0} hy={-11} backView={false} charId={charId} C={C} ink={ink} />
              </g>
              <path
                d="M14,-44.5 Q7.5,-36.5 7,-29"
                fill="none"
                stroke={ink}
                strokeWidth={6.8}
                strokeLinecap="round"
              />
              <path
                d="M14,-44.5 Q7.5,-36.5 7,-29"
                fill="none"
                stroke={armColS}
                strokeWidth={4}
                strokeLinecap="round"
              />
              <circle cx={7} cy={-28} r={2.5} fill={skin} stroke={ink} strokeWidth={1.5} />

              <g
                data-seat-part="sofa-torso"
                transform={`translate(${sofaGeom.torsoPivot.x}, ${sofaGeom.torsoPivot.y}) rotate(6.5) scale(-1, 1)`}
              >
                <path
                  d="M-9,-27 C-10.5,-17 -9.5,-5 -8,0 L8,0 C9,-5 9.5,-17 7.5,-27 Z"
                  fill={C.top}
                  stroke={ink}
                  strokeWidth={2.1}
                  strokeLinejoin="round"
                />
                <TorsoDetails yTop={-27} yBot={0} backView={false} C={C} T={T} />
              </g>

              <path
                d={`M24,-43 Q22.5,-32 ${lapHandPt.x},${lapHandPt.y}`}
                fill="none"
                stroke={ink}
                strokeWidth={7}
                strokeLinecap="round"
              />
              <path
                d={`M24,-43 Q22.5,-32 ${lapHandPt.x},${lapHandPt.y}`}
                fill="none"
                stroke={armCol}
                strokeWidth={4.2}
                strokeLinecap="round"
              />
              {ld.primary === 'term_dev' ||
              ld.primary === 'term_canvas' ||
              ld.primary === 'term_scanner' ? (
                <polygon
                  points={lapPtsStr}
                  fill={lapPropCol}
                  stroke={ink}
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                />
              ) : (
                <rect
                  x={sofaGeom.lapBookTopLeft.x}
                  y={sofaGeom.lapBookTopLeft.y}
                  width={6.5}
                  height={7.5}
                  rx={1.5}
                  fill={lapPropCol}
                  stroke={ink}
                  strokeWidth={1.5}
                />
              )}
              <circle
                cx={lapHandPt.x}
                cy={lapHandPt.y}
                r={2.5}
                fill={skin}
                stroke={ink}
                strokeWidth={1.5}
              />

              <g
                transform={`translate(${sofaGeom.headOffset.x}, ${sofaGeom.headOffset.y}) scale(-1, 1)`}
              >
                <CharacterHead
                  hx={0}
                  hy={0}
                  backView={false}
                  charId={charId}
                  C={C}
                  skin={skin}
                  skinS={skinS}
                  ink={ink}
                  gear="none"
                  hasBugDuck={false}
                />
                <McpWornLayer
                  mcp={ld.mcp}
                  layer="head"
                  backView={false}
                  isSeated={true}
                  T={T}
                  hx={0}
                  hy={0}
                />
              </g>
            </g>
          </g>
          {renderCarriedProp(12, -38)}
          <AgentBubble
            bubble={effectiveBubble}
            agentId={charId}
            bx={orientedGeom.bubbleOffset.x}
            by={orientedGeom.bubbleOffset.y}
            T={T}
          />
        </g>
      </g>
    );
  }

  const isBack = facing === 'NE' || facing === 'NW';
  const flipX = facing === 'SW' || facing === 'NW' ? -1 : 1;
  const stride = isWalking ? Math.sin(effectiveWalkPhase) : 0;
  const walkBounce = isWalking ? -Math.abs(Math.sin(effectiveWalkPhase)) * 2.2 : 0;
  const isPointing = !isWalking && (pose === 'point_back' || pose === 'point_front');
  const isHoldingProp = !isWalking && !isPointing;
  const isOnCoffeeBreak =
    ag.status === 'COFFEE BREAK' || ag.status === 'COFFEE CHAT' || ag.status === 'BREWING';

  let charGraphic: React.ReactNode;
  if (isBack) {
    const rFootX = isWalking ? stride * 6.5 : -2;
    const rFootY = isWalking ? -stride * 2.5 : 1;
    const lFootX = isWalking ? -stride * 6.5 : 2;
    const lFootY = isWalking ? stride * 2.5 : -3.5;

    const rArmEndX = isPointing ? 20 : isWalking ? -stride * 7.5 : 6;
    const rArmEndY = (isPointing ? -58 : isWalking ? -33 + stride * 3 : -32) + gripYOff;
    const lArmEndX = isWalking ? stride * 7.5 : -10.5;
    const lArmEndY = (isWalking ? -35 - stride * 3 : -33) + gripYOff;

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
        <TorsoDetails yTop={-57} yBot={-28} backView={true} C={C} T={T} />
        <McpWornLayer
          mcp={ld.mcp}
          layer="waist"
          backView={true}
          isSeated={false}
          T={T}
          yTop={-57}
          yBot={-28}
        />
        <McpWornLayer
          mcp={ld.mcp}
          layer="back"
          backView={true}
          isSeated={false}
          T={T}
          yTop={-57}
          yBot={-28}
        />

        {isWalking ? <TerminalWalkingFolio terminal={ld.primary} backView={true} T={T} /> : null}
        {isHoldingProp && !isOnCoffeeBreak ? (
          <TerminalHeldItem terminal={ld.primary} backView={true} T={T} />
        ) : null}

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

        <CharacterHead
          hx={0}
          hy={-68}
          backView={true}
          charId={charId}
          C={C}
          skin={skin}
          skinS={skinS}
          ink={ink}
          gear="none"
          hasBugDuck={false}
        />
        <McpWornLayer
          mcp={ld.mcp}
          layer="head"
          backView={true}
          isSeated={false}
          T={T}
          hx={0}
          hy={-68}
        />
      </g>
    );
  } else {
    const nearFootX = isWalking ? stride * 7.2 : isHoldingProp ? -4 : 2;
    const farFootX = isWalking ? -stride * 7.2 : isHoldingProp ? 4.5 : -3.5;
    const farArmX = isPointing ? 21 : isWalking ? stride * 8.5 : isHoldingProp ? 11.5 : 11;
    const farArmY =
      (isPointing ? -58 : isWalking ? -34 : isHoldingProp ? -38 : -32) + gripYOff;
    const nearArmX = isWalking ? -stride * 8.5 : -10.5;
    const nearArmY = (isWalking ? -33 : -32) + gripYOff;

    charGraphic = (
      <g transform={`translate(0, ${walkBounce.toFixed(2)}) scale(${flipX}, 1)`}>
        <HairBehindBody hx={0} hy={-68} backView={false} charId={charId} C={C} ink={ink} />
        <McpWornLayer
          mcp={ld.mcp}
          layer="back"
          backView={false}
          isSeated={false}
          T={T}
          yTop={-57}
          yBot={-28}
        />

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

        {isWalking ? <TerminalWalkingFolio terminal={ld.primary} backView={false} T={T} /> : null}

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
        <TorsoDetails yTop={-57} yBot={-28} backView={false} C={C} T={T} />
        <McpWornLayer
          mcp={ld.mcp}
          layer="front"
          backView={false}
          isSeated={false}
          T={T}
          yTop={-57}
          yBot={-28}
        />
        <McpWornLayer
          mcp={ld.mcp}
          layer="waist"
          backView={false}
          isSeated={false}
          T={T}
          yTop={-57}
          yBot={-28}
        />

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
            {isOnCoffeeBreak ? (
              <StandingCoffeeMug T={T} />
            ) : (
              <TerminalHeldItem terminal={ld.primary} backView={false} T={T} />
            )}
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

        <CharacterHead
          hx={0}
          hy={-68}
          backView={false}
          charId={charId}
          C={C}
          skin={skin}
          skinS={skinS}
          ink={ink}
          gear="none"
          hasBugDuck={false}
        />
        <McpWornLayer
          mcp={ld.mcp}
          layer="head"
          backView={false}
          isSeated={false}
          T={T}
          hx={0}
          hy={-68}
        />
      </g>
    );
  }

  return (
    <g
      className="iso-agent"
      data-agent={charId}
      data-spotlight-dimmed={replayDimmed ? 'true' : 'false'}
      data-replay-dimmed={replayDimmed ? 'true' : undefined}
      opacity={opacity}
      onClick={(ev) => onSelect(charId, ev)}
      onMouseEnter={(ev) => onHoverTip(hoverSummary, ev)}
      onMouseLeave={onHideTip}
    >
      <g transform={`translate(${pt.x}, ${pt.y})`}>
        {selRing(0, 2)}
        <ellipse cx={0} cy={2} rx={15} ry={6.5} fill="rgba(15,23,42,0.16)" />
        {floorDot(0, 6.5)}
        <g className={isWalking ? '' : 'anim-agent-bob'}>{charGraphic}</g>
        {renderCarriedProp(flipX * 14, -34)}
        <AgentBubble bubble={effectiveBubble} agentId={charId} bx={22} by={-84} T={T} />
      </g>
    </g>
  );
};
