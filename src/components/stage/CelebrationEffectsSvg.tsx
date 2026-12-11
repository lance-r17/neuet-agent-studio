import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { ThemeId } from '../../engine/types';
import './versionDVisuals.css';

export type CelebrationEffectKind =
  | 'confetti'
  | 'lounge_toast'
  | 'drone_crown'
  | 'harmonic_wave';

export interface CelebrationEffectsSvgProps {
  id: string;
  kind: CelebrationEffectKind;
  x: number;
  y: number;
  theme: ThemeId;
  progress: number;
  reducedMotion?: boolean;
}

interface CelebrationPalette {
  ink: string;
  gold: string;
  coral: string;
  mint: string;
  cyan: string;
  cupFill: string;
  cupRim: string;
}

function sanitizeToken(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function resolveCelebrationPalette(theme: ThemeId): CelebrationPalette {
  const T = THEMES[theme];
  if (theme === 'cyber') {
    return {
      ink: T.ink,
      gold: '#fbbf24',
      coral: '#f43f8a',
      mint: '#34d399',
      cyan: '#22d3ee',
      cupFill: '#312e81',
      cupRim: '#67e8f9',
    };
  }
  if (theme === 'watercolor') {
    return {
      ink: T.ink,
      gold: '#e0a958',
      coral: '#d97757',
      mint: '#5c8566',
      cyan: '#4a8fa8',
      cupFill: '#fcf9f2',
      cupRim: '#d4a373',
    };
  }
  return {
    ink: T.ink,
    gold: '#f59e0b',
    coral: '#ec4899',
    mint: '#10b981',
    cyan: '#0ea5e9',
    cupFill: '#ffffff',
    cupRim: '#fde68a',
  };
}

function renderConfetti(
  c: CelebrationPalette,
  p: number,
  popClass: string | undefined,
): ReactElement {
  const spread = +(0.65 + 0.55 * p).toFixed(3);
  const rise = +(-6 * p).toFixed(2);
  return (
    <g
      data-testid="celebration-confetti"
      transform={`translate(0, ${rise}) scale(${spread})`}
      className={popClass}
    >
      <path
        d="M -14 -16 C -11 -24 -16 -28 -11 -34"
        fill="none"
        stroke={c.coral}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <path
        d="M 14 -15 C 11 -23 16 -27 11 -33"
        fill="none"
        stroke={c.cyan}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <polygon
        points="-19,-22 -14,-25 -12,-19 -17,-16"
        fill={c.gold}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="13,-24 18,-26 20,-20 15,-18"
        fill={c.mint}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="0,-39 2.4,-32.6 8.8,-30.2 2.4,-27.8 0,-21.4 -2.4,-27.8 -8.8,-30.2 -2.4,-32.6"
        fill={c.gold}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <circle cx={-6.5} cy={-26} r={2} fill={c.coral} stroke={c.ink} strokeWidth={1.25} />
      <circle cx={7.2} cy={-24} r={2} fill={c.cyan} stroke={c.ink} strokeWidth={1.25} />
    </g>
  );
}

function renderLoungeToast(
  c: CelebrationPalette,
  p: number,
  popClass: string | undefined,
): ReactElement {
  const tilt = +(15 - 4 * Math.sin(p * Math.PI)).toFixed(2);
  return (
    <g data-testid="celebration-lounge-toast" className={popClass}>
      {/* Left raised cup */}
      <g transform={`translate(-9, -15) rotate(${tilt})`}>
        <path
          d="M -4.5 -6 H 4.5 V 2 C 4.5 5 2.5 6.5 0 6.5 C -2.5 6.5 -4.5 5 -4.5 2 Z"
          fill={c.cupFill}
          stroke={c.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <path
          d="M -4.5 -3.5 H -7 C -8.2 -3.5 -8.5 -1 -7 0 H -4.5"
          fill="none"
          stroke={c.ink}
          strokeWidth={1.55}
        />
        <ellipse cx={0} cy={-5.8} rx={4.2} ry={1.4} fill={c.cupRim} stroke={c.ink} strokeWidth={1.2} />
      </g>

      {/* Right raised cup */}
      <g transform={`translate(9, -15) rotate(${-tilt})`}>
        <path
          d="M -4.5 -6 H 4.5 V 2 C 4.5 5 2.5 6.5 0 6.5 C -2.5 6.5 -4.5 5 -4.5 2 Z"
          fill={c.cupFill}
          stroke={c.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <path
          d="M 4.5 -3.5 H 7 C 8.2 -3.5 8.5 -1 7 0 H 4.5"
          fill="none"
          stroke={c.ink}
          strokeWidth={1.55}
        />
        <ellipse cx={0} cy={-5.8} rx={4.2} ry={1.4} fill={c.cupRim} stroke={c.ink} strokeWidth={1.2} />
      </g>

      {/* Clink chime arcs and starburst crest */}
      <path
        d="M -6.5 -27.5 C -3 -31 3 -31 6.5 -27.5"
        fill="none"
        stroke={c.gold}
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <line x1={0} y1={-34} x2={0} y2={-30} stroke={c.coral} strokeWidth={1.65} strokeLinecap="round" />
      <line x1={-6} y1={-32} x2={-4} y2={-29} stroke={c.cyan} strokeWidth={1.5} strokeLinecap="round" />
      <line x1={6} y1={-32} x2={4} y2={-29} stroke={c.mint} strokeWidth={1.5} strokeLinecap="round" />
    </g>
  );
}

function renderDroneCrown(
  c: CelebrationPalette,
  accentGradId: string,
  p: number,
  popClass: string | undefined,
): ReactElement {
  const hoverY = +(-26 - Math.sin(p * Math.PI) * 3.2).toFixed(2);
  return (
    <g data-testid="celebration-drone-crown" transform={`translate(0, ${hoverY})`} className={popClass}>
      <ellipse cx={0} cy={14} rx={12} ry={4.2} fill={c.gold} fillOpacity={0.22} stroke={c.gold} strokeWidth={1.25} strokeDasharray="3 2" />
      <ellipse
        cx={0}
        cy={3}
        rx={12.5}
        ry={4.6}
        fill={`url(#${accentGradId})`}
        fillOpacity={0.85}
        stroke={c.ink}
        strokeWidth={1.65}
      />
      <polygon
        points="-10.5,2 -12,-8.5 -5,-2.5 0,-11.5 5,-2.5 12,-8.5 10.5,2"
        fill={c.gold}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <circle cx={0} cy={-12.2} r={1.8} fill={c.coral} stroke={c.ink} strokeWidth={1.2} />
      <polyline
        points="-4.5,-15.5 0,-19.5 4.5,-15.5"
        fill="none"
        stroke={c.cyan}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function renderHarmonicWave(
  c: CelebrationPalette,
  waveGradId: string,
  p: number,
): ReactElement {
  const r1 = +(12 + p * 10).toFixed(2);
  const r2 = +(20 + p * 13).toFixed(2);
  const r3 = +(28 + p * 15).toFixed(2);
  return (
    <g data-testid="celebration-harmonic-wave">
      <ellipse cx={0} cy={0} rx={r3} ry={+(r3 * 0.44).toFixed(2)} fill="none" stroke={c.cyan} strokeWidth={1.45} opacity={0.46} />
      <ellipse cx={0} cy={0} rx={r2} ry={+(r2 * 0.44).toFixed(2)} fill="none" stroke={c.mint} strokeWidth={1.65} opacity={0.72} />
      <ellipse
        cx={0}
        cy={0}
        rx={r1}
        ry={+(r1 * 0.44).toFixed(2)}
        fill={`url(#${waveGradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
      />
      <ellipse cx={0} cy={0} rx={5.5} ry={2.4} fill={c.gold} stroke={c.ink} strokeWidth={1.4} />
      <line x1={-r2 - 3} y1={0} x2={-r2 + 2} y2={0} stroke={c.coral} strokeWidth={1.65} strokeLinecap="round" />
      <line x1={r2 - 2} y1={0} x2={r2 + 3} y2={0} stroke={c.coral} strokeWidth={1.65} strokeLinecap="round" />
    </g>
  );
}

export function CelebrationEffectsSvg({
  id,
  kind,
  x,
  y,
  theme,
  progress,
  reducedMotion = false,
}: CelebrationEffectsSvgProps): ReactElement {
  const reactId = useId();
  const safeToken = sanitizeToken(`${id}_${reactId}`);
  const accentGradId = `celebrate-accent-${safeToken}`;
  const waveGradId = `celebrate-wave-${safeToken}`;

  const c = resolveCelebrationPalette(theme);
  const clamped = reducedMotion ? 0.55 : clampProgress(progress);
  const popClass = !reducedMotion ? 'vd-celebrate-pop' : undefined;
  const opacity = reducedMotion
    ? 0.92
    : clamped > 0.85
      ? +Math.max(0.22, 1 - ((clamped - 0.85) / 0.15) * 0.78).toFixed(3)
      : 1;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)})`}
      pointerEvents="none"
      opacity={opacity}
      data-testid="celebration-effect"
      data-celebration-id={id}
      data-celebration-kind={kind}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <defs>
        <linearGradient id={accentGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={c.gold} />
          <stop offset="100%" stopColor={c.coral} />
        </linearGradient>
        <radialGradient id={waveGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={c.mint} stopOpacity={0.38} />
          <stop offset="100%" stopColor={c.cyan} stopOpacity={0.08} />
        </radialGradient>
      </defs>

      {kind === 'confetti' ? renderConfetti(c, clamped, popClass) : null}
      {kind === 'lounge_toast' ? renderLoungeToast(c, clamped, popClass) : null}
      {kind === 'drone_crown' ? renderDroneCrown(c, accentGradId, clamped, popClass) : null}
      {kind === 'harmonic_wave' ? renderHarmonicWave(c, waveGradId, clamped) : null}
    </g>
  );
}
