import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { ThemeId, ThemePalette } from '../../engine/types';
import '../choreography.css';

export type EphemeralHoloRigKind =
  | 'holo_easel'
  | 'fold_diff_rig'
  | 'audit_spec_grid'
  | 'citation_pinboard';

export type HoloRigPhase = 'materialize' | 'active' | 'dissolve';

export type HoloRigVerdict = 'PASS' | 'REVISE';

export interface EphemeralHoloRigSvgProps {
  x: number;
  y: number;
  kind: EphemeralHoloRigKind;
  phase: HoloRigPhase;
  phaseProgress: number;
  facing?: 1 | -1;
  scale?: number;
  verdict?: HoloRigVerdict;
  rigId?: string;
  theme: ThemeId;
  T?: ThemePalette;
  reducedMotion?: boolean;
}

interface HoloRigColors {
  ink: string;
  planeTop: string;
  planeBot: string;
  planeStroke: string;
  planeOpacity: number;
  accent: string;
  accentSoft: string;
  emerald: string;
  emeraldLight: string;
  emeraldText: string;
  amber: string;
  amberLight: string;
  amberText: string;
  crimson: string;
  crimsonLight: string;
  standFill: string;
  cardFill: string;
  neutralFill: string;
}

interface PhaseCurveState {
  scaleY: number;
  opacity: number;
}

function sanitizeRigToken(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampPhaseProgress(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function computeRigPhaseCurve(
  phase: HoloRigPhase,
  progress: number,
  reducedMotion: boolean,
): PhaseCurveState {
  if (reducedMotion) {
    if (phase === 'materialize') {
      return { scaleY: 0.62, opacity: 0.78 };
    }
    if (phase === 'dissolve') {
      return { scaleY: 0.48, opacity: 0.52 };
    }
    return { scaleY: 1, opacity: 1 };
  }

  if (phase === 'materialize') {
    return {
      scaleY: 0.25 + 0.75 * progress,
      opacity: 0.3 + 0.7 * progress,
    };
  }
  if (phase === 'dissolve') {
    return {
      scaleY: 1 - 0.8 * progress,
      opacity: 1 - 0.8 * progress,
    };
  }
  return { scaleY: 1, opacity: 1 };
}

function resolveHoloRigColors(theme: ThemeId, palette: ThemePalette): HoloRigColors {
  if (theme === 'cyber') {
    return {
      ink: palette.ink,
      planeTop: '#164e63',
      planeBot: '#1e1b4b',
      planeStroke: '#22d3ee',
      planeOpacity: 0.86,
      accent: '#22d3ee',
      accentSoft: '#083344',
      emerald: '#34d399',
      emeraldLight: '#064e3b',
      emeraldText: '#6ee7b7',
      amber: '#fbbf24',
      amberLight: '#451a03',
      amberText: '#fde68a',
      crimson: '#fb7185',
      crimsonLight: '#4c0519',
      standFill: palette.deskBodyL,
      cardFill: '#1e1b3a',
      neutralFill: '#312e81',
    };
  }

  if (theme === 'watercolor') {
    return {
      ink: palette.ink,
      planeTop: '#e4f1ec',
      planeBot: '#fcf9f2',
      planeStroke: '#4c7c64',
      planeOpacity: 0.84,
      accent: '#4c7c64',
      accentSoft: '#e6f4f1',
      emerald: '#3f7d58',
      emeraldLight: '#eaf5ee',
      emeraldText: '#28593d',
      amber: '#b45309',
      amberLight: '#fef3c7',
      amberText: '#78350f',
      crimson: '#be4b3b',
      crimsonLight: '#fde8e4',
      standFill: palette.woodSide,
      cardFill: '#fcf9f2',
      neutralFill: '#ebe2d0',
    };
  }

  return {
    ink: palette.ink,
    planeTop: '#e0f2fe',
    planeBot: '#f8fafc',
    planeStroke: '#0284c7',
    planeOpacity: 0.8,
    accent: '#0891b2',
    accentSoft: '#cffafe',
    emerald: '#059669',
    emeraldLight: '#ecfdf5',
    emeraldText: '#065f46',
    amber: '#d97706',
    amberLight: '#fef3c7',
    amberText: '#92400e',
    crimson: '#dc2626',
    crimsonLight: '#fee2e2',
    standFill: palette.deskBodyL,
    cardFill: '#ffffff',
    neutralFill: '#e2e8f0',
  };
}

function renderHoloEasel(
  c: HoloRigColors,
  planeGradId: string,
  activePlaneClass: string | undefined,
): ReactElement {
  return (
    <g>
      <line
        x1={-12}
        y1={-1}
        x2={-2}
        y2={-22}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line
        x1={12}
        y1={-1}
        x2={2}
        y2={-22}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line
        x1={0}
        y1={-4}
        x2={0}
        y2={-50}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line
        x1={-8.5}
        y1={-10.5}
        x2={8.5}
        y2={-10.5}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <g className={activePlaneClass}>
        <polygon
          points="-16,-47 16,-51 14,-21 -14,-19"
          fill={`url(#${planeGradId})`}
          fillOpacity={c.planeOpacity}
          stroke={c.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <polygon
          points="-13.5,-44.5 13.5,-48 11.8,-23.5 -11.8,-21.8"
          fill="none"
          stroke={c.planeStroke}
          strokeWidth={1}
          strokeDasharray="3 2"
          opacity={0.82}
        />
        <polygon
          points="-10.5,-41.5 10,-44 9.5,-38 -10,-35.8"
          fill={c.accentSoft}
          fillOpacity={0.72}
          stroke={c.planeStroke}
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
        <polygon
          points="-9.5,-33 -1,-34 -1,-26.5 -9.5,-25.5"
          fill={c.cardFill}
          fillOpacity={0.78}
          stroke={c.planeStroke}
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
        <polygon
          points="1.5,-34.4 9.5,-35.4 9.2,-27.8 1.5,-26.8"
          fill={c.cardFill}
          fillOpacity={0.78}
          stroke={c.planeStroke}
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
        <line
          x1={-7}
          y1={-29.5}
          x2={-3.5}
          y2={-30}
          stroke={c.accent}
          strokeWidth={1.25}
          strokeLinecap="round"
        />
        <line
          x1={4.5}
          y1={-32.5}
          x2={4.5}
          y2={-29.5}
          stroke={c.accent}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
        <line
          x1={3}
          y1={-31}
          x2={6}
          y2={-31.3}
          stroke={c.accent}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
      </g>
      <polygon
        points="-15.5,-20 15.5,-22 16,-18.8 -15,-16.8"
        fill={c.standFill}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
    </g>
  );
}

function renderFoldDiffRig(
  c: HoloRigColors,
  planeGradId: string,
  activePlaneClass: string | undefined,
): ReactElement {
  return (
    <g>
      <polyline
        points="-11,-1 0,-5 11,-1"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1={0}
        y1={-5}
        x2={0}
        y2={-49}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <g className={activePlaneClass}>
        <polygon
          points="-18,-45 0,-48 0,-18 -18,-15"
          fill={`url(#${planeGradId})`}
          fillOpacity={c.planeOpacity}
          stroke={c.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <polygon
          points="0,-48 18,-45 18,-15 0,-18"
          fill={`url(#${planeGradId})`}
          fillOpacity={c.planeOpacity}
          stroke={c.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <polygon
          points="-17.2,-44.2 0,-47 0,-42.5 -17.2,-39.8"
          fill={c.standFill}
          fillOpacity={0.88}
          stroke={c.ink}
          strokeWidth={1.1}
        />
        <polygon
          points="0,-47 17.2,-44.2 17.2,-39.8 0,-42.5"
          fill={c.standFill}
          fillOpacity={0.88}
          stroke={c.ink}
          strokeWidth={1.1}
        />
        <line
          x1={-14.5}
          y1={-36}
          x2={-11.8}
          y2={-36.4}
          stroke={c.crimson}
          strokeWidth={1.45}
          strokeLinecap="round"
        />
        <line
          x1={-10}
          y1={-36.6}
          x2={-3}
          y2={-37.6}
          stroke={c.crimson}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <line
          x1={-14.5}
          y1={-30}
          x2={-4}
          y2={-31.5}
          stroke={c.planeStroke}
          strokeWidth={1.5}
          strokeLinecap="round"
          opacity={0.78}
        />
        <line
          x1={-14.5}
          y1={-24}
          x2={-5.5}
          y2={-25.2}
          stroke={c.crimson}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <line
          x1={3.5}
          y1={-37.6}
          x2={6.3}
          y2={-37.2}
          stroke={c.emerald}
          strokeWidth={1.45}
          strokeLinecap="round"
        />
        <line
          x1={4.9}
          y1={-38.9}
          x2={4.9}
          y2={-36}
          stroke={c.emerald}
          strokeWidth={1.45}
          strokeLinecap="round"
        />
        <line
          x1={8}
          y1={-37}
          x2={15}
          y2={-35.8}
          stroke={c.emerald}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <line
          x1={3.5}
          y1={-31.5}
          x2={14}
          y2={-29.8}
          stroke={c.emerald}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <rect
          x={4.5}
          y={-25}
          width={10}
          height={4}
          rx={1.5}
          transform="skewY(9)"
          fill={c.emeraldLight}
          stroke={c.emerald}
          strokeWidth={1.1}
        />
      </g>
      <circle
        cx={0}
        cy={-18}
        r={2.2}
        fill={c.standFill}
        stroke={c.ink}
        strokeWidth={1.65}
      />
    </g>
  );
}

function renderAuditSpecGrid(
  c: HoloRigColors,
  planeGradId: string,
  activePlaneClass: string | undefined,
  facing: 1 | -1,
  verdict: HoloRigVerdict | undefined,
  showScanLine: boolean,
): ReactElement {
  return (
    <g>
      <line
        x1={-11}
        y1={-1}
        x2={-1.5}
        y2={-16}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line
        x1={11}
        y1={-1}
        x2={1.5}
        y2={-16}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line
        x1={0}
        y1={-4}
        x2={0}
        y2={-16}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <rect
        x={-5}
        y={-19.5}
        width={10}
        height={4.2}
        rx={1.5}
        fill={c.standFill}
        stroke={c.ink}
        strokeWidth={1.65}
      />
      <g className={activePlaneClass}>
        <rect
          x={-16.5}
          y={-51}
          width={33}
          height={31}
          rx={2.5}
          fill={`url(#${planeGradId})`}
          fillOpacity={c.planeOpacity}
          stroke={c.ink}
          strokeWidth={1.65}
        />
        <line
          x1={-13.5}
          y1={-44}
          x2={13.5}
          y2={-44}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.62}
        />
        <line
          x1={-13.5}
          y1={-31}
          x2={13.5}
          y2={-31}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.62}
        />
        <line
          x1={-6}
          y1={-48.5}
          x2={-6}
          y2={-22.5}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.48}
        />
        <line
          x1={6}
          y1={-48.5}
          x2={6}
          y2={-22.5}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.48}
        />
        {showScanLine ? (
          <line
            x1={-14}
            y1={-36}
            x2={14}
            y2={-36}
            stroke={c.accent}
            strokeWidth={1.35}
            className="holo-rig-scan"
          />
        ) : null}
      </g>

      <g transform={`translate(0, -34) scale(${facing}, 1)`}>
        {verdict === 'PASS' ? (
          <g data-testid="holo-rig-verdict-pass">
            <polygon
              points="-9.5,-12.5 0,-15.5 9.5,-12.5 10.5,-3.2 0,3.5 -10.5,-3.2"
              fill={c.emeraldLight}
              stroke={c.ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polygon
              points="-7.2,-10.5 0,-13 7.2,-10.5 8,-4 0,1.2 -8,-4"
              fill="none"
              stroke={c.emerald}
              strokeWidth={1.15}
              strokeLinejoin="round"
            />
            <polyline
              points="-3.8,-5.8 -0.8,-2.8 4.4,-8.6"
              fill="none"
              stroke={c.emerald}
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect
              x={-13}
              y={5}
              width={26}
              height={9}
              rx={4.5}
              fill={c.emeraldLight}
              stroke={c.emerald}
              strokeWidth={1.25}
            />
            <text
              x={0}
              y={11.8}
              textAnchor="middle"
              fontSize={6.8}
              fontWeight={800}
              fill={c.emeraldText}
            >
              PASS
            </text>
          </g>
        ) : verdict === 'REVISE' ? (
          <g data-testid="holo-rig-verdict-revise">
            <polygon
              points="0,-15.5 11.5,-3 0,3.8 -11.5,-3"
              fill={c.amberLight}
              stroke={c.ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <line
              x1={0}
              y1={-10.2}
              x2={0}
              y2={-4.6}
              stroke={c.amber}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <circle cx={0} cy={-1.6} r={1.15} fill={c.amber} />
            <rect
              x={-15.5}
              y={5}
              width={31}
              height={9}
              rx={4.5}
              fill={c.amberLight}
              stroke={c.amber}
              strokeWidth={1.25}
            />
            <text
              x={0}
              y={11.8}
              textAnchor="middle"
              fontSize={6.5}
              fontWeight={800}
              fill={c.amberText}
            >
              REVISE
            </text>
          </g>
        ) : (
          <g data-testid="holo-rig-verdict-neutral">
            <circle
              cx={0}
              cy={-5.8}
              r={7.6}
              fill={c.neutralFill}
              fillOpacity={0.85}
              stroke={c.ink}
              strokeWidth={1.65}
            />
            <line
              x1={-10}
              y1={-5.8}
              x2={-5.5}
              y2={-5.8}
              stroke={c.planeStroke}
              strokeWidth={1.35}
              strokeLinecap="round"
            />
            <line
              x1={5.5}
              y1={-5.8}
              x2={10}
              y2={-5.8}
              stroke={c.planeStroke}
              strokeWidth={1.35}
              strokeLinecap="round"
            />
            <line
              x1={0}
              y1={-15.5}
              x2={0}
              y2={-11.2}
              stroke={c.planeStroke}
              strokeWidth={1.35}
              strokeLinecap="round"
            />
            <circle cx={0} cy={-5.8} r={2.2} fill={c.planeStroke} />
            <rect
              x={-14}
              y={5}
              width={28}
              height={9}
              rx={4.5}
              fill={c.cardFill}
              stroke={c.ink}
              strokeWidth={1.25}
            />
            <text
              x={0}
              y={11.8}
              textAnchor="middle"
              fontSize={6.6}
              fontWeight={800}
              fill={c.ink}
            >
              AUDIT
            </text>
          </g>
        )}
      </g>
    </g>
  );
}

function renderCitationPinboard(
  c: HoloRigColors,
  planeGradId: string,
  activePlaneClass: string | undefined,
): ReactElement {
  return (
    <g>
      <polyline
        points="-14,-1 -10.5,-20"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <polyline
        points="14,-1 10.5,-20"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line
        x1={-12}
        y1={-9.5}
        x2={12}
        y2={-9.5}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <g className={activePlaneClass}>
        <rect
          x={-17.5}
          y={-51}
          width={35}
          height={31}
          rx={2.5}
          fill={`url(#${planeGradId})`}
          fillOpacity={c.planeOpacity}
          stroke={c.ink}
          strokeWidth={1.65}
        />
        <path
          d="M -6 -41.5 C -1 -41.5, 1 -43, 5 -43"
          fill="none"
          stroke={c.planeStroke}
          strokeWidth={1.35}
          strokeLinecap="round"
        />
        <polygon points="5,-44.8 8,-43 5,-41.2" fill={c.planeStroke} />
        <path
          d="M -9 -37 C -6 -32, -2 -30, 3.5 -29.5"
          fill="none"
          stroke={c.accent}
          strokeWidth={1.35}
          strokeLinecap="round"
        />
        <polygon points="3.2,-31.3 6.2,-29.3 3.1,-27.7" fill={c.accent} />

        <rect
          x={-14.5}
          y={-47}
          width={9.5}
          height={10.5}
          rx={1.5}
          fill={c.cardFill}
          stroke={c.ink}
          strokeWidth={1.3}
        />
        <circle cx={-9.8} cy={-45.5} r={1.3} fill={c.amber} stroke={c.ink} strokeWidth={0.8} />
        <line
          x1={-12.6}
          y1={-41.5}
          x2={-6.8}
          y2={-41.5}
          stroke={c.planeStroke}
          strokeWidth={1.1}
          strokeLinecap="round"
        />
        <line
          x1={-12.6}
          y1={-39}
          x2={-8}
          y2={-39}
          stroke={c.ink}
          strokeWidth={1}
          strokeLinecap="round"
          opacity={0.55}
        />

        <rect
          x={7.5}
          y={-48}
          width={7.5}
          height={9.5}
          rx={1.5}
          fill={c.cardFill}
          stroke={c.ink}
          strokeWidth={1.3}
        />
        <circle cx={11.2} cy={-46.5} r={1.3} fill={c.emerald} stroke={c.ink} strokeWidth={0.8} />
        <line
          x1={9}
          y1={-42.5}
          x2={13.5}
          y2={-42.5}
          stroke={c.emerald}
          strokeWidth={1.1}
          strokeLinecap="round"
        />

        <rect
          x={5.8}
          y={-34}
          width={9.2}
          height={10.5}
          rx={1.5}
          fill={c.cardFill}
          stroke={c.ink}
          strokeWidth={1.3}
        />
        <circle cx={10.4} cy={-32.5} r={1.3} fill={c.accent} stroke={c.ink} strokeWidth={0.8} />
        <line
          x1={7.6}
          y1={-28.5}
          x2={13.2}
          y2={-28.5}
          stroke={c.planeStroke}
          strokeWidth={1.1}
          strokeLinecap="round"
        />
        <line
          x1={7.6}
          y1={-26}
          x2={11.8}
          y2={-26}
          stroke={c.ink}
          strokeWidth={1}
          strokeLinecap="round"
          opacity={0.55}
        />
      </g>
    </g>
  );
}

export function EphemeralHoloRigSvg({
  x,
  y,
  kind,
  phase,
  phaseProgress,
  facing = 1,
  scale = 1,
  verdict,
  rigId,
  theme,
  T,
  reducedMotion = false,
}: EphemeralHoloRigSvgProps): ReactElement {
  const reactId = useId();
  const safeToken = sanitizeRigToken(rigId ? `${rigId}_${reactId}` : reactId);
  const planeGradId = `holo-rig-plane-${safeToken}`;
  const glowGradId = `holo-rig-glow-${safeToken}`;

  const palette = T ?? THEMES[theme];
  const c = resolveHoloRigColors(theme, palette);
  const clampedProgress = clampPhaseProgress(phaseProgress);
  const curve = computeRigPhaseCurve(phase, clampedProgress, reducedMotion);
  const activePlaneClass =
    !reducedMotion && phase === 'active' ? 'holo-rig-active-plane' : undefined;
  const showScanLine = !reducedMotion && phase !== 'dissolve';

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)}) scale(${+scale.toFixed(3)})`}
      pointerEvents="none"
      opacity={+curve.opacity.toFixed(3)}
      data-testid="ephemeral-holo-rig"
      data-rig-kind={kind}
      data-rig-phase={phase}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-rig-verdict={verdict ?? 'neutral'}
      data-rig-id={rigId}
      className="ephemeral-holo-rig"
    >
      <defs>
        <linearGradient id={planeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={c.planeTop} />
          <stop offset="100%" stopColor={c.planeBot} />
        </linearGradient>
        <radialGradient id={glowGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={c.planeStroke} stopOpacity={0.34} />
          <stop offset="100%" stopColor={c.planeStroke} stopOpacity={0} />
        </radialGradient>
      </defs>

      <g transform={`scale(${facing}, ${+curve.scaleY.toFixed(3)})`}>
        <ellipse cx={0} cy={0} rx={18} ry={6.5} fill={c.ink} opacity={0.14} />
        <ellipse cx={0} cy={-1} rx={15} ry={5} fill={`url(#${glowGradId})`} />

        {kind === 'holo_easel' ? renderHoloEasel(c, planeGradId, activePlaneClass) : null}
        {kind === 'fold_diff_rig' ? renderFoldDiffRig(c, planeGradId, activePlaneClass) : null}
        {kind === 'audit_spec_grid'
          ? renderAuditSpecGrid(c, planeGradId, activePlaneClass, facing, verdict, showScanLine)
          : null}
        {kind === 'citation_pinboard'
          ? renderCitationPinboard(c, planeGradId, activePlaneClass)
          : null}
      </g>
    </g>
  );
}
