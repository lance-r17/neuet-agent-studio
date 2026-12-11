import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { ThemeId, ThemePalette } from '../../engine/types';
import '../choreography.css';
import './versionDVisuals.css';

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
  chassisTop: string;
  chassisSide: string;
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
      chassisTop: '#2c2752',
      chassisSide: palette.deskBodyL,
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
      chassisTop: '#e8dec9',
      chassisSide: palette.woodSide,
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
    chassisTop: '#dbeafe',
    chassisSide: palette.deskBodyL,
    cardFill: '#ffffff',
    neutralFill: '#e2e8f0',
  };
}

function renderMagLevEmitterDisc(
  c: HoloRigColors,
  glowGradId: string,
  reducedMotion: boolean,
): ReactElement {
  return (
    <g
      data-maglev-disc="true"
      data-testid="holo-rig-maglev-disc"
      transform="translate(0, -6.5)"
    >
      <ellipse
        cx={0}
        cy={3.2}
        rx={15.5}
        ry={5.3}
        fill="none"
        stroke={c.planeStroke}
        strokeWidth={1.15}
        strokeDasharray="3.5 2.5"
        opacity={0.78}
        className={!reducedMotion ? 'vd-maglev-ring' : undefined}
      />
      <path
        d="M -14.5 0 A 14.5 5.2 0 0 0 14.5 0 L 14.5 2.8 A 14.5 5.2 0 0 1 -14.5 2.8 Z"
        fill={c.chassisSide}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <ellipse
        cx={0}
        cy={0}
        rx={14.5}
        ry={5.2}
        fill={c.chassisTop}
        stroke={c.ink}
        strokeWidth={1.65}
      />
      <ellipse
        cx={0}
        cy={-0.1}
        rx={9.8}
        ry={3.4}
        fill={`url(#${glowGradId})`}
        stroke={c.planeStroke}
        strokeWidth={1.1}
      />
      <ellipse cx={0} cy={-0.2} rx={4.6} ry={1.6} fill={c.accent} opacity={0.85} />
      <circle cx={-10.5} cy={0.3} r={0.95} fill={c.planeStroke} />
      <circle cx={0} cy={3.4} r={0.95} fill={c.accent} />
      <circle cx={10.5} cy={0.3} r={0.95} fill={c.planeStroke} />
    </g>
  );
}

function renderEmitterBeamCone(c: HoloRigColors, beamGradId: string): ReactElement {
  return (
    <g data-holo-beam="true">
      <polygon
        points="-7.2,0 7.2,0 16,-15 -16,-15"
        fill={`url(#${beamGradId})`}
        opacity={0.72}
      />
      <line
        x1={-5.8}
        y1={-0.5}
        x2={-15.2}
        y2={-13.5}
        stroke={c.planeStroke}
        strokeWidth={0.95}
        strokeDasharray="2.5 2"
        opacity={0.68}
      />
      <line
        x1={5.8}
        y1={-0.5}
        x2={15.2}
        y2={-16.5}
        stroke={c.planeStroke}
        strokeWidth={0.95}
        strokeDasharray="2.5 2"
        opacity={0.68}
      />
    </g>
  );
}

function renderHoloEasel(
  c: HoloRigColors,
  planeGradId: string,
  activePlaneClass: string | undefined,
): ReactElement {
  return (
    <g className={activePlaneClass}>
      <polygon
        points="-17,-40 17,-48.5 17,-16.5 -17,-8"
        fill={`url(#${planeGradId})`}
        fillOpacity={c.planeOpacity}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-14.4,-37.4 14.4,-44.6 14.4,-18.8 -14.4,-11.6"
        fill="none"
        stroke={c.planeStroke}
        strokeWidth={1}
        strokeDasharray="3 2"
        opacity={0.82}
      />
      <polygon
        points="-11.5,-34.8 11.2,-40.5 11.2,-34.5 -11.5,-28.8"
        fill={c.accentSoft}
        fillOpacity={0.76}
        stroke={c.planeStroke}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <polygon
        points="-11.5,-25.8 -1,-28.4 -1,-18.2 -11.5,-15.6"
        fill={c.cardFill}
        fillOpacity={0.82}
        stroke={c.planeStroke}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <polygon
        points="1.4,-29 11.4,-31.5 11.4,-21.3 1.4,-18.8"
        fill={c.cardFill}
        fillOpacity={0.82}
        stroke={c.planeStroke}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <path
        d="M -9.2 -20.2 C -6.8 -24.2, -5.2 -20, -3.2 -22.5"
        fill="none"
        stroke={c.accent}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <line
        x1={4.2}
        y1={-25.2}
        x2={8.8}
        y2={-26.4}
        stroke={c.accent}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <line
        x1={6.5}
        y1={-28.4}
        x2={6.5}
        y2={-23.2}
        stroke={c.accent}
        strokeWidth={1.25}
        strokeLinecap="round"
      />
      <polygon
        points="-15.5,-9.5 15.5,-17.3 16,-14.8 -15,-7"
        fill={c.chassisSide}
        stroke={c.ink}
        strokeWidth={1.45}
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
    <g className={activePlaneClass}>
      <polygon
        points="-19,-40.5 0,-45.2 0,-14.8 -19,-10.1"
        fill={`url(#${planeGradId})`}
        fillOpacity={c.planeOpacity}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="0,-45.2 19,-40.5 19,-10.1 0,-14.8"
        fill={`url(#${planeGradId})`}
        fillOpacity={c.planeOpacity}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-18.2,-39.7 0,-44.2 0,-39.8 -18.2,-35.3"
        fill={c.chassisSide}
        fillOpacity={0.9}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <polygon
        points="0,-44.2 18.2,-39.7 18.2,-35.3 0,-39.8"
        fill={c.chassisSide}
        fillOpacity={0.9}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <line
        x1={-15.2}
        y1={-32.5}
        x2={-12.5}
        y2={-33.2}
        stroke={c.crimson}
        strokeWidth={1.45}
        strokeLinecap="round"
      />
      <line
        x1={-10.5}
        y1={-33.6}
        x2={-3}
        y2={-35.5}
        stroke={c.crimson}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <line
        x1={-15.2}
        y1={-26.2}
        x2={-4}
        y2={-29}
        stroke={c.planeStroke}
        strokeWidth={1.5}
        strokeLinecap="round"
        opacity={0.78}
      />
      <line
        x1={-15.2}
        y1={-20.2}
        x2={-5.5}
        y2={-22.6}
        stroke={c.crimson}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <line
        x1={3.4}
        y1={-35.2}
        x2={6.2}
        y2={-34.5}
        stroke={c.emerald}
        strokeWidth={1.45}
        strokeLinecap="round"
      />
      <line
        x1={4.8}
        y1={-36.4}
        x2={4.8}
        y2={-33.4}
        stroke={c.emerald}
        strokeWidth={1.45}
        strokeLinecap="round"
      />
      <line
        x1={8.2}
        y1={-34}
        x2={15.2}
        y2={-32.2}
        stroke={c.emerald}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <line
        x1={3.4}
        y1={-28.6}
        x2={14.2}
        y2={-26}
        stroke={c.emerald}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <polygon
        points="4.2,-23.2 14.8,-20.6 14.8,-16.8 4.2,-19.4"
        fill={c.emeraldLight}
        stroke={c.emerald}
        strokeWidth={1.15}
        strokeLinejoin="round"
      />
      <line
        x1={0}
        y1={-45.2}
        x2={0}
        y2={-13.8}
        stroke={c.planeStroke}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <circle
        cx={0}
        cy={-14.8}
        r={2.1}
        fill={c.chassisTop}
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
): ReactElement {
  return (
    <g>
      <g className={activePlaneClass}>
        <polygon
          points="-18,-41 18,-50 18,-18 -18,-9"
          fill={`url(#${planeGradId})`}
          fillOpacity={c.planeOpacity}
          stroke={c.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <line
          x1={-15}
          y1={-34.5}
          x2={15}
          y2={-42}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.62}
        />
        <line
          x1={-15}
          y1={-21.5}
          x2={15}
          y2={-29}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.62}
        />
        <line
          x1={-6}
          y1={-41}
          x2={-6}
          y2={-14.5}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.48}
        />
        <line
          x1={6}
          y1={-44}
          x2={6}
          y2={-17.5}
          stroke={c.planeStroke}
          strokeWidth={0.95}
          strokeDasharray="2.5 2"
          opacity={0.48}
        />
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
    <g className={activePlaneClass}>
      <polygon
        points="-18.5,-40.5 18.5,-49.5 18.5,-17.5 -18.5,-8.5"
        fill={`url(#${planeGradId})`}
        fillOpacity={c.planeOpacity}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <path
        d="M -6 -35.5 C -1 -36.8, 1 -38.8, 5.2 -39.8"
        fill="none"
        stroke={c.planeStroke}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <polygon points="5,-41.5 8,-40.4 5,-38" fill={c.planeStroke} />
      <path
        d="M -9 -30.8 C -6 -26, -2 -25.2, 3.5 -26"
        fill="none"
        stroke={c.accent}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <polygon points="3.2,-27.8 6.2,-26.5 3.1,-24.2" fill={c.accent} />

      <polygon
        points="-15,-38.2 -5.2,-40.6 -5.2,-29.8 -15,-27.4"
        fill={c.cardFill}
        stroke={c.ink}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      <circle cx={-10.1} cy={-37.6} r={1.3} fill={c.amber} stroke={c.ink} strokeWidth={0.8} />
      <line
        x1={-13.2}
        y1={-33.8}
        x2={-7}
        y2={-35.3}
        stroke={c.planeStroke}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <line
        x1={-13.2}
        y1={-31.2}
        x2={-8.4}
        y2={-32.4}
        stroke={c.ink}
        strokeWidth={1}
        strokeLinecap="round"
        opacity={0.55}
      />

      <polygon
        points="7.2,-44.4 15.2,-46.4 15.2,-36.4 7.2,-34.4"
        fill={c.cardFill}
        stroke={c.ink}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      <circle cx={11.2} cy={-43.6} r={1.3} fill={c.emerald} stroke={c.ink} strokeWidth={0.8} />
      <line
        x1={9}
        y1={-39.6}
        x2={13.5}
        y2={-40.8}
        stroke={c.emerald}
        strokeWidth={1.1}
        strokeLinecap="round"
      />

      <polygon
        points="5.8,-31.4 15.4,-33.8 15.4,-22.8 5.8,-20.4"
        fill={c.cardFill}
        stroke={c.ink}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      <circle cx={10.6} cy={-30.8} r={1.3} fill={c.accent} stroke={c.ink} strokeWidth={0.8} />
      <line
        x1={7.8}
        y1={-26.6}
        x2={13.4}
        y2={-28}
        stroke={c.planeStroke}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <line
        x1={7.8}
        y1={-24.2}
        x2={12}
        y2={-25.2}
        stroke={c.ink}
        strokeWidth={1}
        strokeLinecap="round"
        opacity={0.55}
      />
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
  const beamGradId = `holo-rig-beam-${safeToken}`;

  const palette = T ?? THEMES[theme];
  const c = resolveHoloRigColors(theme, palette);
  const clampedProgress = clampPhaseProgress(phaseProgress);
  const curve = computeRigPhaseCurve(phase, clampedProgress, reducedMotion);
  const activePlaneClass =
    !reducedMotion && phase === 'active'
      ? 'holo-rig-active-plane vd-maglev-float'
      : undefined;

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
        <linearGradient id={beamGradId} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor={c.planeStroke} stopOpacity={0.44} />
          <stop offset="100%" stopColor={c.planeStroke} stopOpacity={0.04} />
        </linearGradient>
      </defs>

      {/* Detached floor shadow, ground glow, and unsquashed legless Mag-Lev disc */}
      <ellipse cx={0} cy={1.5} rx={18.5} ry={6.8} fill={c.ink} opacity={0.14} />
      <ellipse cx={0} cy={0.5} rx={15.5} ry={5.4} fill={`url(#${glowGradId})`} />
      {renderMagLevEmitterDisc(c, glowGradId, reducedMotion)}

      {/* Unfolding isometric holographic projection planes anchored above the emitter lens */}
      <g transform="translate(0, -7)">
        <g transform={`scale(${facing}, ${+curve.scaleY.toFixed(3)})`}>
          {renderEmitterBeamCone(c, beamGradId)}
          {kind === 'holo_easel' ? renderHoloEasel(c, planeGradId, activePlaneClass) : null}
          {kind === 'fold_diff_rig'
            ? renderFoldDiffRig(c, planeGradId, activePlaneClass)
            : null}
          {kind === 'audit_spec_grid'
            ? renderAuditSpecGrid(c, planeGradId, activePlaneClass, facing, verdict)
            : null}
          {kind === 'citation_pinboard'
            ? renderCitationPinboard(c, planeGradId, activePlaneClass)
            : null}
        </g>
      </g>
    </g>
  );
}
