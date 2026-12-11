import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { AuditVerdict, ThemeId } from '../../engine/types';
import './versionDVisuals.css';

export interface AeroProbeOrbSvgProps {
  id: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  theme: ThemeId;
  progress: number;
  verdict?: AuditVerdict;
  compact?: boolean;
  reducedMotion?: boolean;
}

interface ProbePalette {
  ink: string;
  shellTop: string;
  shellBot: string;
  ringStroke: string;
  beamColor: string;
  badgeFill: string;
  badgeStroke: string;
  badgeText: string;
  accentMark: string;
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

function resolveProbePalette(theme: ThemeId, verdict: AuditVerdict | undefined): ProbePalette {
  const ink = THEMES[theme].ink;
  const isCyber = theme === 'cyber';
  const isWater = theme === 'watercolor';

  if (verdict === 'PASS') {
    return {
      ink,
      shellTop: isCyber ? '#1e293b' : isWater ? '#f4efe4' : '#f8fafc',
      shellBot: isCyber ? '#064e3b' : isWater ? '#cbe3d3' : '#d1fae5',
      ringStroke: isCyber ? '#34d399' : '#059669',
      beamColor: isCyber ? '#34d399' : '#10b981',
      badgeFill: isCyber ? '#064e3b' : isWater ? '#eaf5ee' : '#ecfdf5',
      badgeStroke: isCyber ? '#34d399' : '#059669',
      badgeText: isCyber ? '#6ee7b7' : '#065f46',
      accentMark: isCyber ? '#34d399' : '#059669',
    };
  }

  if (verdict === 'REVISE') {
    return {
      ink,
      shellTop: isCyber ? '#2b192e' : isWater ? '#fbf2e6' : '#fffbeb',
      shellBot: isCyber ? '#4c0519' : isWater ? '#f6d5c9' : '#fde68a',
      ringStroke: isCyber ? '#fbbf24' : '#d97706',
      beamColor: isCyber ? '#fb7185' : '#dc2626',
      badgeFill: isCyber ? '#451a03' : isWater ? '#fef3c7' : '#fef3c7',
      badgeStroke: isCyber ? '#fb7185' : '#dc2626',
      badgeText: isCyber ? '#fde68a' : '#991b1b',
      accentMark: isCyber ? '#fb7185' : '#dc2626',
    };
  }

  return {
    ink,
    shellTop: isCyber ? '#1e293b' : isWater ? '#f2ece1' : '#f1f5f9',
    shellBot: isCyber ? '#0f172a' : isWater ? '#cfdbe2' : '#cbd5e1',
    ringStroke: isCyber ? '#38bdf8' : '#0284c7',
    beamColor: isCyber ? '#38bdf8' : '#0284c7',
    badgeFill: isCyber ? '#0f172a' : isWater ? '#edf4f7' : '#f1f5f9',
    badgeStroke: isCyber ? '#94a3b8' : '#475569',
    badgeText: isCyber ? '#e2e8f0' : '#334155',
    accentMark: isCyber ? '#38bdf8' : '#0284c7',
  };
}

export function AeroProbeOrbSvg({
  id,
  x,
  y,
  targetX,
  targetY,
  theme,
  progress,
  verdict,
  compact = false,
  reducedMotion = false,
}: AeroProbeOrbSvgProps): ReactElement {
  const reactId = useId();
  const safeToken = sanitizeToken(`${id}_${reactId}`);
  const beamGradId = `aero-probe-beam-${safeToken}`;
  const orbGradId = `aero-probe-orb-${safeToken}`;

  const p = resolveProbePalette(theme, verdict);
  const clamped = clampProgress(progress);
  const hoverOffsetY = reducedMotion ? 0 : +(Math.sin(clamped * Math.PI * 2) * 1.8).toFixed(2);
  const orbY = +(y + hoverOffsetY).toFixed(2);

  const dx = targetX - x;
  const dy = targetY - orbY;
  const dist = Math.hypot(dx, dy);
  const ux = dist > 0.001 ? dx / dist : 1;
  const uy = dist > 0.001 ? dy / dist : 0;
  const px = -uy;
  const py = ux;

  const lensX = +(ux * 3.1).toFixed(2);
  const lensY = +(uy * 3.1).toFixed(2);
  const beamStartX = +(x + ux * 5.2).toFixed(2);
  const beamStartY = +(orbY + uy * 5.2).toFixed(2);
  const spread = compact ? 7.5 : 10.5;
  const conePts = [
    `${beamStartX},${beamStartY}`,
    `${+(targetX + px * spread).toFixed(2)},${+(targetY + py * spread).toFixed(2)}`,
    `${+(targetX - px * spread).toFixed(2)},${+(targetY - py * spread).toFixed(2)}`,
  ].join(' ');

  const accessibleTitle =
    verdict === 'PASS'
      ? 'QA PASS'
      : verdict === 'REVISE'
        ? 'QA REVISE'
        : 'QA Diagnostic Scan';

  return (
    <g
      pointerEvents="none"
      data-testid="aero-probe-orb"
      data-probe-id={id}
      data-verdict={verdict ?? 'neutral'}
      data-compact={compact ? 'true' : 'false'}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-label={accessibleTitle}
    >
      <title>{accessibleTitle}</title>
      <defs>
        <linearGradient
          id={beamGradId}
          gradientUnits="userSpaceOnUse"
          x1={beamStartX}
          y1={beamStartY}
          x2={+targetX.toFixed(2)}
          y2={+targetY.toFixed(2)}
        >
          <stop offset="0%" stopColor={p.beamColor} stopOpacity={0.44} />
          <stop offset="100%" stopColor={p.beamColor} stopOpacity={0.08} />
        </linearGradient>
        <radialGradient id={orbGradId} cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor={p.shellTop} />
          <stop offset="100%" stopColor={p.shellBot} />
        </radialGradient>
      </defs>

      {/* Directional scan beam and target reticle */}
      <g data-testid="aero-probe-beam">
        <polygon points={conePts} fill={`url(#${beamGradId})`} />
        <line
          x1={beamStartX}
          y1={beamStartY}
          x2={+targetX.toFixed(2)}
          y2={+targetY.toFixed(2)}
          stroke={p.beamColor}
          strokeWidth={1.35}
          strokeDasharray="3.5 2.5"
        />
        <ellipse
          cx={+targetX.toFixed(2)}
          cy={+targetY.toFixed(2)}
          rx={compact ? 5.5 : 7.5}
          ry={compact ? 2.6 : 3.4}
          fill={p.beamColor}
          fillOpacity={0.18}
          stroke={p.beamColor}
          strokeWidth={1.3}
        />
      </g>

      {/* Detached hover shadow and 2.5D Ligne Claire Aero-Probe Orb chassis */}
      <ellipse cx={+x.toFixed(2)} cy={+(y + 11.5).toFixed(2)} rx={9.2} ry={3.6} fill={p.ink} opacity={0.14} />

      <g transform={`translate(${+x.toFixed(2)}, ${orbY})`}>
        <ellipse
          cx={0}
          cy={1.2}
          rx={12.8}
          ry={4.6}
          fill="none"
          stroke={p.ringStroke}
          strokeWidth={1.55}
          transform="rotate(-14)"
          className={!reducedMotion ? 'vd-probe-orbit-pulse' : undefined}
        />
        <line x1={0} y1={-8} x2={0} y2={-12.5} stroke={p.ink} strokeWidth={1.65} strokeLinecap="round" />
        <circle cx={0} cy={-13} r={1.8} fill={p.beamColor} stroke={p.ink} strokeWidth={1.2} />
        <circle
          cx={0}
          cy={0}
          r={8.2}
          fill={`url(#${orbGradId})`}
          stroke={p.ink}
          strokeWidth={1.65}
        />
        <circle
          cx={lensX}
          cy={lensY}
          r={3.2}
          fill={p.badgeFill}
          stroke={p.ink}
          strokeWidth={1.3}
        />
        <circle cx={lensX} cy={lensY} r={1.45} fill={p.beamColor} />
      </g>

      {/* Distinct Verdict Token (bold icon-only in compact mode, shield/flag + ASCII pill in standard) */}
      <g
        transform={`translate(${+x.toFixed(2)}, ${+(orbY - 22).toFixed(2)})`}
        data-testid="aero-probe-verdict"
      >
        {verdict === 'PASS' ? (
          <g
            data-testid="aero-probe-verdict-pass"
            transform={compact ? 'scale(1.16)' : undefined}
          >
            <polygon
              points="-7,-9.5 0,-12 7,-9.5 8.2,-2.2 0,3.2 -8.2,-2.2"
              fill={p.badgeFill}
              stroke={p.ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <polyline
              points="-3.4,-4.8 -0.8,-2.1 3.8,-7"
              fill="none"
              stroke={p.accentMark}
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {!compact ? (
              <g>
                <rect
                  x={-18}
                  y={5}
                  width={36}
                  height={9.5}
                  rx={4.5}
                  fill={p.badgeFill}
                  stroke={p.badgeStroke}
                  strokeWidth={1.3}
                />
                <text
                  x={0}
                  y={11.8}
                  textAnchor="middle"
                  fontSize={6.5}
                  fontWeight={800}
                  fill={p.badgeText}
                >
                  QA PASS
                </text>
              </g>
            ) : null}
          </g>
        ) : verdict === 'REVISE' ? (
          <g
            data-testid="aero-probe-verdict-revise"
            transform={compact ? 'scale(1.16)' : undefined}
          >
            <polygon
              points="0,-12.5 9.6,-3.2 0,3.5 -9.6,-3.2"
              fill={p.badgeFill}
              stroke={p.ink}
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
            <line
              x1={0}
              y1={-7.8}
              x2={0}
              y2={-3}
              stroke={p.accentMark}
              strokeWidth={1.9}
              strokeLinecap="round"
            />
            <circle cx={0} cy={-0.6} r={1.05} fill={p.accentMark} />
            {!compact ? (
              <g>
                <rect
                  x={-20.5}
                  y={5}
                  width={41}
                  height={9.5}
                  rx={4.5}
                  fill={p.badgeFill}
                  stroke={p.badgeStroke}
                  strokeWidth={1.3}
                />
                <text
                  x={0}
                  y={11.8}
                  textAnchor="middle"
                  fontSize={6.3}
                  fontWeight={800}
                  fill={p.badgeText}
                >
                  QA REVISE
                </text>
              </g>
            ) : null}
          </g>
        ) : (
          <g
            data-testid="aero-probe-verdict-neutral"
            transform={compact ? 'scale(1.12)' : undefined}
          >
            <circle
              cx={0}
              cy={-4.5}
              r={6.4}
              fill={p.badgeFill}
              stroke={p.ink}
              strokeWidth={1.65}
            />
            <line x1={-8.5} y1={-4.5} x2={-4.2} y2={-4.5} stroke={p.accentMark} strokeWidth={1.3} strokeLinecap="round" />
            <line x1={4.2} y1={-4.5} x2={8.5} y2={-4.5} stroke={p.accentMark} strokeWidth={1.3} strokeLinecap="round" />
            <circle cx={0} cy={-4.5} r={1.8} fill={p.accentMark} />
            {!compact ? (
              <g>
                <rect
                  x={-14}
                  y={4.5}
                  width={28}
                  height={9}
                  rx={4.5}
                  fill={p.badgeFill}
                  stroke={p.badgeStroke}
                  strokeWidth={1.25}
                />
                <text
                  x={0}
                  y={11}
                  textAnchor="middle"
                  fontSize={6.3}
                  fontWeight={800}
                  fill={p.badgeText}
                >
                  SCAN
                </text>
              </g>
            ) : null}
          </g>
        )}
      </g>
    </g>
  );
}
