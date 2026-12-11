import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { ThemeId } from '../../engine/types';
import './versionDVisuals.css';

export type SmartTransferKind = 'portal' | 'drone';

export type SmartTransferPhase = 'depart' | 'transit' | 'arrive';

export interface SmartTransferSvgProps {
  id: string;
  kind: SmartTransferKind;
  phase: SmartTransferPhase;
  x: number;
  y: number;
  headingDeg?: number;
  theme: ThemeId;
  progress: number;
  outputNumber?: number;
  reducedMotion?: boolean;
}

interface TransferPalette {
  ink: string;
  primary: string;
  secondary: string;
  coreLight: string;
  hullTop: string;
  hullSide: string;
  badgeFill: string;
  badgeText: string;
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

function resolveTransferPalette(theme: ThemeId): TransferPalette {
  const T = THEMES[theme];
  if (theme === 'cyber') {
    return {
      ink: T.ink,
      primary: '#22d3ee',
      secondary: '#a855f7',
      coreLight: '#cffafe',
      hullTop: '#312e81',
      hullSide: '#1e1b4b',
      badgeFill: '#083344',
      badgeText: '#67e8f9',
    };
  }
  if (theme === 'watercolor') {
    return {
      ink: T.ink,
      primary: '#4c7c64',
      secondary: '#d97757',
      coreLight: '#ecfdf5',
      hullTop: '#f3ead8',
      hullSide: '#c8b69d',
      badgeFill: '#edf5ef',
      badgeText: '#28593d',
    };
  }
  return {
    ink: T.ink,
    primary: '#0284c7',
    secondary: '#10b981',
    coreLight: '#e0f2fe',
    hullTop: '#f8fafc',
    hullSide: '#cbd5e1',
    badgeFill: '#ecfeff',
    badgeText: '#0e7490',
  };
}

function computePhaseEnvelope(
  phase: SmartTransferPhase,
  progress: number,
  reducedMotion: boolean,
): { scale: number; liftY: number; opacity: number } {
  if (reducedMotion) {
    if (phase === 'depart') {
      return { scale: 0.84, liftY: -15, opacity: 0.84 };
    }
    if (phase === 'arrive') {
      return { scale: 0.8, liftY: -13, opacity: 0.8 };
    }
    return { scale: 1, liftY: -22, opacity: 1 };
  }

  if (phase === 'depart') {
    return {
      scale: +(0.58 + 0.42 * progress).toFixed(3),
      liftY: +(-8 - 14 * progress).toFixed(2),
      opacity: +(0.38 + 0.62 * progress).toFixed(3),
    };
  }
  if (phase === 'arrive') {
    return {
      scale: +(1 - 0.48 * progress).toFixed(3),
      liftY: +(-22 + 12 * progress).toFixed(2),
      opacity: +(1 - 0.72 * progress).toFixed(3),
    };
  }
  return {
    scale: 1,
    liftY: +(-22 - Math.sin(progress * Math.PI * 2) * 1.8).toFixed(2),
    opacity: 1,
  };
}

function renderPortalTransfer(
  p: TransferPalette,
  coreGradId: string,
  podGradId: string,
  phase: SmartTransferPhase,
  clamped: number,
  outputNumber: number | undefined,
  reducedMotion: boolean,
): ReactElement {
  const apertureScale = reducedMotion
    ? 0.92
    : phase === 'depart'
      ? 0.62 + 0.38 * clamped
      : phase === 'arrive'
        ? 1 - 0.45 * clamped
        : 1;

  return (
    <g data-testid="smart-transfer-portal">
      <ellipse cx={0} cy={2} rx={19} ry={7.4} fill={p.ink} opacity={0.16} />
      <g transform={`scale(${+apertureScale.toFixed(3)})`}>
        <ellipse
          cx={0}
          cy={-1}
          rx={18}
          ry={7.2}
          fill={`url(#${coreGradId})`}
          stroke={p.ink}
          strokeWidth={1.65}
        />
        <ellipse
          cx={0}
          cy={-1}
          rx={12.5}
          ry={4.8}
          fill={p.coreLight}
          fillOpacity={0.78}
          stroke={p.primary}
          strokeWidth={1.35}
          className={!reducedMotion ? 'vd-portal-shimmer' : undefined}
        />
        <polygon
          points="-13,-2 13,-2 10.5,-21 -10.5,-21"
          fill={`url(#${podGradId})`}
          opacity={0.72}
        />
        <ellipse
          cx={0}
          cy={-18}
          rx={14.5}
          ry={5.6}
          fill="none"
          stroke={p.ink}
          strokeWidth={1.65}
        />
        <ellipse
          cx={0}
          cy={-18}
          rx={12.4}
          ry={4.6}
          fill="none"
          stroke={p.secondary}
          strokeWidth={1.3}
          strokeDasharray="4 2.5"
        />
        <circle cx={-13.5} cy={-9.5} r={1.6} fill={p.primary} stroke={p.ink} strokeWidth={1.1} />
        <circle cx={13.5} cy={-12} r={1.6} fill={p.secondary} stroke={p.ink} strokeWidth={1.1} />
      </g>
      {outputNumber !== undefined ? (
        <g data-testid="smart-transfer-output-badge" transform="translate(0, -31)">
          <rect
            x={-16}
            y={-6.5}
            width={32}
            height={12}
            rx={6}
            fill={p.badgeFill}
            stroke={p.primary}
            strokeWidth={1.3}
          />
          <text x={0} y={2} textAnchor="middle" fontSize={7.2} fontWeight={800} fill={p.badgeText}>
            {`#${outputNumber}`}
          </text>
        </g>
      ) : null}
    </g>
  );
}

function renderDroneTransfer(
  p: TransferPalette,
  podGradId: string,
  liftY: number,
  headingDeg: number,
  outputNumber: number | undefined,
  reducedMotion: boolean,
): ReactElement {
  const rad = (headingDeg * Math.PI) / 180;
  const armOffsets = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const rotors = armOffsets.map((offset, idx) => {
    const angle = rad + offset;
    return {
      key: idx,
      rx: +(Math.cos(angle) * 14.5).toFixed(2),
      ry: +(Math.sin(angle) * 7.2).toFixed(2),
    };
  });
  const noseX = +(Math.cos(rad) * 8.4).toFixed(2);
  const noseY = +(Math.sin(rad) * 4.2).toFixed(2);
  const shadowScale = +(1 - (Math.abs(liftY) - 8) * 0.015).toFixed(3);

  return (
    <g data-testid="smart-transfer-drone">
      <ellipse
        cx={0}
        cy={2.5}
        rx={+(15 * shadowScale).toFixed(2)}
        ry={+(5.8 * shadowScale).toFixed(2)}
        fill={p.ink}
        opacity={0.16}
      />

      <g transform={`translate(0, ${liftY})`}>
        {/* Slung holographic Output payload pod */}
        <g data-testid="smart-transfer-output-pod" transform="translate(0, 10.5)">
          <line x1={-4.5} y1={-9.5} x2={-4} y2={-4.2} stroke={p.ink} strokeWidth={1.65} />
          <line x1={4.5} y1={-9.5} x2={4} y2={-4.2} stroke={p.ink} strokeWidth={1.65} />
          <polygon
            points="0,-5.5 7.2,-1.8 0,2 -7.2,-1.8"
            fill={p.coreLight}
            stroke={p.ink}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <polygon
            points="-7.2,-1.8 0,2 0,8.2 -7.2,4.4"
            fill={`url(#${podGradId})`}
            stroke={p.ink}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <polygon
            points="0,2 7.2,-1.8 7.2,4.4 0,8.2"
            fill={p.primary}
            fillOpacity={0.78}
            stroke={p.ink}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
        </g>

        {/* Quad-rotor boom arms and rotor discs oriented with headingDeg */}
        {rotors.map((rotor) => (
          <g key={rotor.key}>
            <line
              x1={0}
              y1={0}
              x2={rotor.rx}
              y2={rotor.ry}
              stroke={p.ink}
              strokeWidth={1.65}
              strokeLinecap="round"
            />
            <g data-testid="smart-transfer-rotor" transform={`translate(${rotor.rx}, ${rotor.ry})`}>
              <ellipse
                cx={0}
                cy={0}
                rx={5.6}
                ry={2.4}
                fill={p.coreLight}
                fillOpacity={0.72}
                stroke={p.ink}
                strokeWidth={1.65}
              />
              <ellipse
                cx={0}
                cy={0}
                rx={4.1}
                ry={1.6}
                fill="none"
                stroke={p.primary}
                strokeWidth={1.1}
                strokeDasharray="3 2"
                className={!reducedMotion ? 'vd-rotor-spin' : undefined}
              />
              <circle cx={0} cy={0} r={1.25} fill={p.ink} />
            </g>
          </g>
        ))}

        {/* Beveled quad-drone fuselage and directional nose sensor */}
        <ellipse
          cx={0}
          cy={1.4}
          rx={7.6}
          ry={4}
          fill={p.hullSide}
          stroke={p.ink}
          strokeWidth={1.65}
        />
        <ellipse
          cx={0}
          cy={-0.4}
          rx={7.6}
          ry={4}
          fill={p.hullTop}
          stroke={p.ink}
          strokeWidth={1.65}
        />
        <circle cx={noseX} cy={noseY} r={1.9} fill={p.secondary} stroke={p.ink} strokeWidth={1.3} />

        {outputNumber !== undefined ? (
          <g data-testid="smart-transfer-output-badge" transform="translate(0, -12.5)">
            <rect
              x={-16}
              y={-6}
              width={32}
              height={11.5}
              rx={5.5}
              fill={p.badgeFill}
              stroke={p.primary}
              strokeWidth={1.3}
            />
            <text x={0} y={2} textAnchor="middle" fontSize={7.1} fontWeight={800} fill={p.badgeText}>
              {`#${outputNumber}`}
            </text>
          </g>
        ) : null}
      </g>
    </g>
  );
}

export function SmartTransferSvg({
  id,
  kind,
  phase,
  x,
  y,
  headingDeg = 0,
  theme,
  progress,
  outputNumber,
  reducedMotion = false,
}: SmartTransferSvgProps): ReactElement {
  const reactId = useId();
  const safeToken = sanitizeToken(`${id}_${reactId}`);
  const coreGradId = `transfer-core-${safeToken}`;
  const podGradId = `transfer-pod-${safeToken}`;

  const p = resolveTransferPalette(theme);
  const clamped = clampProgress(progress);
  const env = computePhaseEnvelope(phase, clamped, reducedMotion);

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)})`}
      pointerEvents="none"
      opacity={env.opacity}
      data-testid="smart-transfer"
      data-transfer-id={id}
      data-transfer-kind={kind}
      data-transfer-phase={phase}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-output-number={outputNumber}
    >
      <defs>
        <radialGradient id={coreGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={p.coreLight} stopOpacity={0.95} />
          <stop offset="65%" stopColor={p.primary} stopOpacity={0.62} />
          <stop offset="100%" stopColor={p.secondary} stopOpacity={0.22} />
        </radialGradient>
        <linearGradient id={podGradId} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor={p.primary} stopOpacity={0.66} />
          <stop offset="100%" stopColor={p.coreLight} stopOpacity={0.14} />
        </linearGradient>
      </defs>

      {kind === 'portal'
        ? renderPortalTransfer(p, coreGradId, podGradId, phase, clamped, outputNumber, reducedMotion)
        : renderDroneTransfer(p, podGradId, env.liftY, headingDeg, outputNumber, reducedMotion)}
    </g>
  );
}
