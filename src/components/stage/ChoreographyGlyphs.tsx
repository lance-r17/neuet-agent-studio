import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { ThemeId, ThemePalette } from '../../engine/types';

export interface CarriedDossierFolioProps {
  theme: ThemeId;
  T?: ThemePalette;
  variant?: 'relay' | 'review';
  x?: number;
  y?: number;
  scale?: number;
}

export interface CarriedOutputCaseProps {
  theme: ThemeId;
  T?: ThemePalette;
  outputNumber?: number;
  x?: number;
  y?: number;
  scale?: number;
}

export interface DiagnosticAuditProbeProps {
  theme: ThemeId;
  T?: ThemePalette;
  verdict?: 'PASS' | 'REVISE';
  x?: number;
  y?: number;
  targetDx?: number;
  targetDy?: number;
  reducedMotion?: boolean;
}

export interface ReplayFootstepPoint {
  x: number;
  y: number;
  angleDeg: number;
  opacity?: number;
}

export interface ReplayFootstepChevronsProps {
  theme: ThemeId;
  T?: ThemePalette;
  steps: ReadonlyArray<ReplayFootstepPoint>;
  visible?: boolean;
}

export interface StagePosturePulseRingProps {
  theme: ThemeId;
  T?: ThemePalette;
  tone: 'needs_you' | 'approved_seal';
  x?: number;
  y?: number;
  rx?: number;
  ry?: number;
  reducedMotion?: boolean;
}

interface GlyphColors {
  ink: string;
  cyan: string;
  cyanLight: string;
  amber: string;
  amberLight: string;
  emerald: string;
  emeraldLight: string;
  cardBg: string;
  sealTextPass: string;
  sealTextRevise: string;
}

function sanitizeSvgToken(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function resolveGlyphColors(theme: ThemeId, explicitPalette?: ThemePalette): GlyphColors {
  const T = explicitPalette ?? THEMES[theme];
  const isCyber = theme === 'cyber';
  const isWater = theme === 'watercolor';

  return {
    ink: T.ink,
    cyan: isCyber ? '#22d3ee' : '#0891b2',
    cyanLight: isCyber ? '#164e63' : isWater ? '#e6f4f1' : '#ecfeff',
    amber: isCyber ? '#fbbf24' : '#d97706',
    amberLight: isCyber ? '#451a03' : '#fef3c7',
    emerald: isCyber ? '#34d399' : '#059669',
    emeraldLight: isCyber ? '#064e3b' : '#ecfdf5',
    cardBg: isCyber ? '#1e1b3a' : isWater ? '#fcf9f2' : '#ffffff',
    sealTextPass: isCyber ? '#6ee7b7' : '#065f46',
    sealTextRevise: isCyber ? '#fde68a' : '#92400e',
  };
}

export function CarriedDossierFolio({
  theme,
  T,
  variant = 'relay',
  x = 0,
  y = 0,
  scale = 1,
}: CarriedDossierFolioProps): ReactElement {
  const safeId = sanitizeSvgToken(useId());
  const gradId = `dossier-folio-grad-${safeId}`;
  const c = resolveGlyphColors(theme, T);
  const isReview = variant === 'review';
  const accent = isReview ? c.amber : c.cyan;
  const surfaceTop = isReview ? c.amberLight : c.cyanLight;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)}) scale(${+scale.toFixed(3)})`}
      data-testid="glyph-carried-dossier"
      data-folio-variant={variant}
      data-theme={theme}
      className="pointer-events-none"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={surfaceTop} />
          <stop offset="100%" stopColor={c.cardBg} />
        </linearGradient>
      </defs>

      <polygon
        points="-10,-1.5 1,-7.2 11.5,-1.5 0.5,4.2"
        fill={c.ink}
        opacity={0.18}
      />
      <polygon
        points="-10,-3.5 1,-9.2 11.5,-3.5 0.5,2.2"
        fill={`url(#${gradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-10,-3.5 0.5,2.2 0.5,5.2 -10,-0.5"
        fill={accent}
        fillOpacity={0.38}
        stroke={c.ink}
        strokeWidth={1.45}
        strokeLinejoin="round"
      />
      <polygon
        points="0.5,2.2 11.5,-3.5 11.5,-0.5 0.5,5.2"
        fill={accent}
        stroke={c.ink}
        strokeWidth={1.45}
        strokeLinejoin="round"
      />
      <line
        x1={-4.5}
        y1={-4.2}
        x2={4.5}
        y2={-4.2}
        stroke={accent}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <circle
        cx={4.8}
        cy={-1.8}
        r={2.4}
        fill={accent}
        stroke={c.ink}
        strokeWidth={1.25}
      />
    </g>
  );
}

export function CarriedOutputCase({
  theme,
  T,
  outputNumber,
  x = 0,
  y = 0,
  scale = 1,
}: CarriedOutputCaseProps): ReactElement {
  const safeId = sanitizeSvgToken(useId());
  const gradId = `output-case-grad-${safeId}`;
  const c = resolveGlyphColors(theme, T);
  const stencil = outputNumber !== undefined ? `#${outputNumber}` : null;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)}) scale(${+scale.toFixed(3)})`}
      data-testid="glyph-carried-output"
      data-theme={theme}
      data-output-number={outputNumber !== undefined ? String(outputNumber) : undefined}
      className="pointer-events-none"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={c.emeraldLight} />
          <stop offset="100%" stopColor={c.cardBg} />
        </linearGradient>
      </defs>

      <path
        d="M -3.5 -10.5 C -3.5 -13.5, 3.5 -13.5, 3.5 -10.5"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <polygon
        points="-10.5,-5.5 0,-10.8 10.5,-5.5 0,-0.2"
        fill={`url(#${gradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-10.5,-5.5 0,-0.2 0,8.2 -10.5,2.9"
        fill={c.cardBg}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="0,-0.2 10.5,-5.5 10.5,2.9 0,8.2"
        fill={c.emeraldLight}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-2.4,-9.6 2.4,-7.2 0,-6 -4.8,-8.4"
        fill={c.emerald}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <line
        x1={-5.2}
        y1={-2.8}
        x2={-5.2}
        y2={5.4}
        stroke={c.emerald}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle
        cx={5.4}
        cy={1.6}
        r={3.2}
        fill={c.emerald}
        stroke={c.ink}
        strokeWidth={1.25}
      />
      <polyline
        points="3.8,1.7 5,2.9 7,0.4"
        fill="none"
        stroke="#ffffff"
        strokeWidth={1.45}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {stencil ? (
        <text
          x={0}
          y={-14.5}
          textAnchor="middle"
          fontSize={7.5}
          fontWeight={800}
          fill={c.sealTextPass}
        >
          {stencil}
        </text>
      ) : null}
    </g>
  );
}

export function DiagnosticAuditProbe({
  theme,
  T,
  verdict = 'PASS',
  x = 0,
  y = 0,
  targetDx = 48,
  targetDy = -20,
  reducedMotion = false,
}: DiagnosticAuditProbeProps): ReactElement {
  const safeId = sanitizeSvgToken(useId());
  const gradId = `audit-cone-grad-${safeId}`;
  const c = resolveGlyphColors(theme, T);
  const isPass = verdict === 'PASS';

  const len = Math.hypot(targetDx, targetDy) || 1;
  const nx = -targetDy / len;
  const ny = targetDx / len;
  const spread = 13;

  const coneA = `${+(targetDx + nx * spread).toFixed(2)},${+(targetDy + ny * spread).toFixed(2)}`;
  const coneB = `${+(targetDx - nx * spread).toFixed(2)},${+(targetDy - ny * spread).toFixed(2)}`;

  const beamColor = isPass ? '#10b981' : '#f59e0b';
  const coneFill = isPass ? 'rgba(16, 185, 129, 0.22)' : 'rgba(245, 158, 11, 0.24)';
  const stampFill = isPass ? c.emeraldLight : c.amberLight;
  const stampTextFill = isPass ? c.sealTextPass : c.sealTextRevise;
  const stampLabel = isPass ? 'QA PASS' : 'QA REVISE';
  const pillW = isPass ? 56 : 64;
  const halfW = pillW * 0.5;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)})`}
      data-testid="glyph-audit-probe"
      data-verdict={verdict}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="pointer-events-none"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={beamColor} stopOpacity={0.38} />
          <stop offset="100%" stopColor={beamColor} stopOpacity={0.12} />
        </linearGradient>
      </defs>

      <polygon points={`0,0 ${coneA} ${coneB}`} fill={coneFill} />
      <polygon points={`0,0 ${coneA} ${coneB}`} fill={`url(#${gradId})`} />

      <line
        x1={0}
        y1={0}
        x2={targetDx}
        y2={targetDy}
        stroke={beamColor}
        strokeWidth={2}
        strokeDasharray="4 3"
        strokeLinecap="round"
        className={reducedMotion ? undefined : 'anim-dash'}
      />

      {/* Handheld stand_tablet diagnostic probe body */}
      <g>
        <rect
          x={-7.5}
          y={-9}
          width={15}
          height={18}
          rx={3}
          fill={c.cardBg}
          stroke={c.ink}
          strokeWidth={1.65}
        />
        <rect
          x={-5}
          y={-6.2}
          width={10}
          height={8.2}
          rx={1.5}
          fill={isPass ? '#0f172a' : '#291c0a'}
          stroke={beamColor}
          strokeWidth={1.1}
        />
        <circle cx={0} cy={5.2} r={1.8} fill={beamColor} stroke={c.ink} strokeWidth={1} />
      </g>

      {/* QA verdict stamp pill at target end */}
      <g transform={`translate(${+targetDx.toFixed(2)}, ${+(targetDy - 12).toFixed(2)})`}>
        <rect
          x={-halfW}
          y={-6.5}
          width={pillW}
          height={15}
          rx={7.5}
          fill={c.ink}
          opacity={0.18}
        />
        <rect
          x={-halfW}
          y={-8}
          width={pillW}
          height={15}
          rx={7.5}
          fill={stampFill}
          stroke={beamColor}
          strokeWidth={1.6}
        />
        {isPass ? (
          <polyline
            points={`${-halfW + 6},-0.4 ${-halfW + 8.3},1.9 ${-halfW + 12.1},-2.4`}
            fill="none"
            stroke={beamColor}
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <line
            x1={-halfW + 8.5}
            y1={-3.4}
            x2={-halfW + 8.5}
            y2={1.6}
            stroke={beamColor}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
        )}
        <text
          x={4.5}
          y={2.4}
          textAnchor="middle"
          fontSize={7.8}
          fontWeight={800}
          fill={stampTextFill}
        >
          {stampLabel}
        </text>
      </g>
    </g>
  );
}

export function ReplayFootstepChevrons({
  theme,
  T,
  steps,
  visible = true,
}: ReplayFootstepChevronsProps): ReactElement | null {
  if (!visible || steps.length === 0) {
    return null;
  }

  const c = resolveGlyphColors(theme, T);

  return (
    <g
      data-testid="glyph-replay-chevrons"
      data-theme={theme}
      data-step-count={String(steps.length)}
      className="pointer-events-none"
    >
      {steps.map((step, index) => {
        const opacity =
          typeof step.opacity === 'number' && Number.isFinite(step.opacity)
            ? Math.min(1, Math.max(0.1, step.opacity))
            : Math.max(0.28, 1 - index * 0.12);
        return (
          <g
            key={`${index}-${step.x}-${step.y}`}
            transform={`translate(${+step.x.toFixed(2)}, ${+step.y.toFixed(2)}) rotate(${+step.angleDeg.toFixed(1)})`}
            opacity={+opacity.toFixed(2)}
            data-chevron-index={String(index)}
          >
            <path
              d="M -4.2 -3.2 L -1.2 0 L -4.2 3.2 M 0.6 -3.2 L 3.6 0 L 0.6 3.2"
              fill="none"
              stroke={c.ink}
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.38}
            />
            <path
              d="M -4.2 -3.2 L -1.2 0 L -4.2 3.2 M 0.6 -3.2 L 3.6 0 L 0.6 3.2"
              fill="none"
              stroke={c.cyan}
              strokeWidth={1.65}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      })}
    </g>
  );
}

export function StagePosturePulseRing({
  theme,
  T,
  tone,
  x = 0,
  y = 0,
  rx = 26,
  ry = 13,
  reducedMotion = false,
}: StagePosturePulseRingProps): ReactElement {
  const safeId = sanitizeSvgToken(useId());
  const gradId = `posture-ring-grad-${safeId}`;
  const c = resolveGlyphColors(theme, T);
  const strokeCol = tone === 'approved_seal' ? c.emerald : c.amber;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)})`}
      data-testid="glyph-posture-ring"
      data-ring-tone={tone}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="pointer-events-none"
    >
      <defs>
        <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
          <stop offset="35%" stopColor={strokeCol} stopOpacity={0.04} />
          <stop offset="100%" stopColor={strokeCol} stopOpacity={0.28} />
        </radialGradient>
      </defs>

      <ellipse
        cx={0}
        cy={0}
        rx={rx}
        ry={ry}
        fill={`url(#${gradId})`}
        stroke={strokeCol}
        strokeWidth={2}
        strokeDasharray="5 3"
        className={reducedMotion ? 'choreo-ring-static' : 'choreo-ring-pulse'}
      />
      <ellipse
        cx={0}
        cy={0}
        rx={+(rx * 0.72).toFixed(2)}
        ry={+(ry * 0.72).toFixed(2)}
        fill="none"
        stroke={c.ink}
        strokeWidth={1.1}
        opacity={0.45}
      />
    </g>
  );
}
