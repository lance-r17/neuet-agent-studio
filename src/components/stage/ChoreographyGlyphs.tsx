import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { ThemeId, ThemePalette } from '../../engine/types';
import '../choreography.css';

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

export type ContextCarrierKind = 'code_pr' | 'design_kit' | 'spec_dossier' | 'audit_verdict';

export type ContextCarrierPhase = 'carry' | 'handoff' | 'seal';

export interface ContextDeliveryCarrierProps {
  kind: ContextCarrierKind;
  phase?: ContextCarrierPhase;
  theme: ThemeId;
  T?: ThemePalette;
  x?: number;
  y?: number;
  scale?: number;
  facing?: 1 | -1;
  verdict?: 'PASS' | 'REVISE';
  outputNumber?: number;
  reducedMotion?: boolean;
}

function renderCodePrCarrier(
  c: GlyphColors,
  gradId: string,
  phase: ContextCarrierPhase,
  dockClass: string | undefined,
): ReactElement {
  return (
    <g>
      <polygon points="-11,2.5 0,-3 11,2.5 0,8" fill={c.ink} opacity={0.18} />
      <polygon
        points="-10.5,-5 0,-10.2 10.5,-5 0,0.2"
        fill={`url(#${gradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-10.5,-5 0,0.2 0,6.8 -10.5,1.6"
        fill={c.cyanLight}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="0,0.2 10.5,-5 10.5,1.6 0,6.8"
        fill={c.emeraldLight}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <line
        x1={-5.5}
        y1={-5.2}
        x2={3.5}
        y2={-5.2}
        stroke={c.cyan}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <line
        x1={2.5}
        y1={1.6}
        x2={7.8}
        y2={-1.1}
        stroke={c.emerald}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <line
        x1={2.5}
        y1={3.8}
        x2={6.2}
        y2={2}
        stroke={c.cyan}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      <line
        x1={-7.5}
        y1={-1.5}
        x2={-3}
        y2={0.8}
        stroke={c.ink}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      {phase === 'handoff' ? (
        <g data-testid="carrier-code-pr-handoff" className={dockClass}>
          <polyline
            points="-13,-2.5 -10.5,-5 -13,-7.5"
            fill="none"
            stroke={c.cyan}
            strokeWidth={1.45}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points="13,-2.5 10.5,-5 13,-7.5"
            fill="none"
            stroke={c.emerald}
            strokeWidth={1.45}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={0} cy={-5} r={2} fill={c.cyan} stroke={c.ink} strokeWidth={1} />
        </g>
      ) : null}
      {phase === 'seal' ? (
        <g data-testid="carrier-seal-clasp">
          <polygon
            points="-2.8,-8.8 2.8,-6 0,-4.6 -5.6,-7.4"
            fill={c.emerald}
            stroke={c.ink}
            strokeWidth={1.15}
            strokeLinejoin="round"
          />
          <circle cx={5.4} cy={1.8} r={2.8} fill={c.emerald} stroke={c.ink} strokeWidth={1.2} />
          <polyline
            points="4.1,1.9 5.1,2.9 6.8,0.8"
            fill="none"
            stroke="#ffffff"
            strokeWidth={1.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </g>
  );
}

function renderDesignKitCarrier(
  c: GlyphColors,
  gradId: string,
  phase: ContextCarrierPhase,
  dockClass: string | undefined,
): ReactElement {
  return (
    <g>
      <ellipse cx={0} cy={4.8} rx={11} ry={4} fill={c.ink} opacity={0.16} />
      <polygon
        points="-10,-1.5 2,-7.8 11,-3.2 -1,3.1"
        fill={c.cardBg}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <rect x={-5} y={-3.6} width={2.4} height={2.4} rx={0.4} fill={c.cyan} />
      <rect x={-1.8} y={-5.2} width={2.4} height={2.4} rx={0.4} fill={c.amber} />
      <rect x={1.4} y={-6.8} width={2.4} height={2.4} rx={0.4} fill={c.emerald} />
      <polygon
        points="-10.5,-4.2 3,-11.2 6.8,-6.2 -6.7,0.8"
        fill={`url(#${gradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <ellipse
        cx={-8.6}
        cy={-1.7}
        rx={2.6}
        ry={3.4}
        fill={c.cyanLight}
        stroke={c.ink}
        strokeWidth={1.65}
      />
      <circle cx={-8.6} cy={-1.7} r={1} fill={c.cyan} />
      {phase === 'handoff' ? (
        <g data-testid="carrier-design-kit-unfurled" className={dockClass}>
          <polygon
            points="-6.5,1 7.5,-6.2 12.2,1.2 -1.8,8.4"
            fill={c.cyanLight}
            stroke={c.ink}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <line
            x1={-2.2}
            y1={2.5}
            x2={6.8}
            y2={-2.1}
            stroke={c.cyan}
            strokeWidth={1.25}
            strokeLinecap="round"
          />
          <line
            x1={-0.6}
            y1={4.6}
            x2={5.8}
            y2={1.3}
            stroke={c.ink}
            strokeWidth={1.05}
            strokeLinecap="round"
            opacity={0.65}
          />
        </g>
      ) : null}
      {phase === 'seal' ? (
        <g data-testid="carrier-seal-clasp">
          <line
            x1={-1.5}
            y1={-8.8}
            x2={2.2}
            y2={-3.9}
            stroke={c.emerald}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <circle cx={2.2} cy={-3.6} r={2.6} fill={c.emerald} stroke={c.ink} strokeWidth={1.2} />
          <polyline
            points="1,-3.5 2,-2.5 3.6,-4.6"
            fill="none"
            stroke="#ffffff"
            strokeWidth={1.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </g>
  );
}

function renderSpecDossierCarrier(
  c: GlyphColors,
  gradId: string,
  phase: ContextCarrierPhase,
  dockClass: string | undefined,
): ReactElement {
  return (
    <g>
      <polygon points="-10.5,2.2 0.5,-3.5 11.5,2.2 0.5,7.9" fill={c.ink} opacity={0.18} />
      <polygon
        points="2.5,-8.6 6.2,-10.5 8,-9.2 4.3,-7.3"
        fill={c.cyan}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <polygon
        points="5.8,-6.9 9.5,-8.8 11.3,-7.5 7.6,-5.6"
        fill={c.amber}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <polygon
        points="8.8,-5.2 12.2,-7 13.8,-5.7 10.4,-3.9"
        fill={c.emerald}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <polygon
        points="-10,-1.4 1,-7.1 11,-1.7 0,4"
        fill={c.cardBg}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <polygon
        points="-10,-4.4 1,-10.1 11,-4.7 0,1"
        fill={`url(#${gradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
        strokeLinejoin="round"
      />
      <path
        d="M -6.8 -2.8 C -8.6 -4.6, -7 -6.8, -4.8 -5.4"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <path
        d="M -2.6 -0.6 C -4.4 -2.4, -2.8 -4.6, -0.6 -3.2"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <line
        x1={-3}
        y1={-4.6}
        x2={4.6}
        y2={-4.6}
        stroke={c.amber}
        strokeWidth={1.45}
        strokeLinecap="round"
      />
      {phase === 'handoff' ? (
        <g data-testid="carrier-spec-dossier-spread" className={dockClass}>
          <polygon
            points="-9.5,-4.4 1,-10.1 9.8,-14.4 -0.7,-8.7"
            fill={c.cardBg}
            stroke={c.ink}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <line
            x1={-4.5}
            y1={-8.2}
            x2={4.2}
            y2={-11.8}
            stroke={c.cyan}
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        </g>
      ) : null}
      {phase === 'seal' ? (
        <g data-testid="carrier-seal-clasp">
          <polygon
            points="-2,-1.8 4.8,-5.3 6.8,-3.9 0,-0.4"
            fill={c.emerald}
            stroke={c.ink}
            strokeWidth={1.15}
            strokeLinejoin="round"
          />
          <circle cx={4.8} cy={-2.2} r={2.5} fill={c.emerald} stroke={c.ink} strokeWidth={1.2} />
          <polyline
            points="3.6,-2.1 4.6,-1.1 6.2,-3.1"
            fill="none"
            stroke="#ffffff"
            strokeWidth={1.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </g>
  );
}

function renderAuditVerdictCarrier(
  c: GlyphColors,
  gradId: string,
  phase: ContextCarrierPhase,
  facing: 1 | -1,
  verdict: 'PASS' | 'REVISE' | undefined,
  dockClass: string | undefined,
): ReactElement {
  const accentColor = verdict === 'PASS' ? c.emerald : verdict === 'REVISE' ? c.amber : c.cyan;

  return (
    <g>
      <polygon points="-10,3.2 0,-2.2 10,3.2 0,8.6" fill={c.ink} opacity={0.18} />
      <rect
        x={-10}
        y={-9.5}
        width={20}
        height={16}
        rx={3}
        fill={`url(#${gradId})`}
        stroke={c.ink}
        strokeWidth={1.65}
      />
      <rect
        x={-7.5}
        y={-7}
        width={15}
        height={10.5}
        rx={1.8}
        fill={c.cardBg}
        stroke={c.ink}
        strokeWidth={1.2}
      />
      {phase === 'handoff' ? (
        <g data-testid="carrier-audit-handoff" className={dockClass}>
          <rect
            x={-11.8}
            y={-11.2}
            width={23.6}
            height={19.4}
            rx={4}
            fill="none"
            stroke={accentColor}
            strokeWidth={1.3}
            strokeDasharray="3 2"
          />
        </g>
      ) : null}
      {phase === 'seal' ? (
        <g data-testid="carrier-seal-clasp">
          <rect
            x={-4.5}
            y={4.5}
            width={9}
            height={3.6}
            rx={1.5}
            fill={c.emerald}
            stroke={c.ink}
            strokeWidth={1.2}
          />
        </g>
      ) : null}

      <g transform={`scale(${facing}, 1)`}>
        {verdict === 'PASS' ? (
          <g data-testid="carrier-verdict-pass">
            <polygon
              points="-5.4,-5.1 0,-6.7 5.4,-5.1 5.9,0.2 0,3.1 -5.9,0.2"
              fill={c.emeraldLight}
              stroke={c.emerald}
              strokeWidth={1.35}
              strokeLinejoin="round"
            />
            <polyline
              points="-2.4,-1.5 -0.4,0.5 2.7,-3.1"
              fill="none"
              stroke={c.emerald}
              strokeWidth={1.55}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect
              x={-12}
              y={-21}
              width={24}
              height={8.8}
              rx={4.4}
              fill={c.emeraldLight}
              stroke={c.emerald}
              strokeWidth={1.2}
            />
            <text
              x={0}
              y={-14.4}
              textAnchor="middle"
              fontSize={6.6}
              fontWeight={800}
              fill={c.sealTextPass}
            >
              PASS
            </text>
          </g>
        ) : verdict === 'REVISE' ? (
          <g data-testid="carrier-verdict-revise">
            <polygon
              points="0,-6.7 6.2,1 0,3.2 -6.2,1"
              fill={c.amberLight}
              stroke={c.amber}
              strokeWidth={1.35}
              strokeLinejoin="round"
            />
            <line
              x1={0}
              y1={-4.1}
              x2={0}
              y2={-0.7}
              stroke={c.amber}
              strokeWidth={1.65}
              strokeLinecap="round"
            />
            <circle cx={0} cy={1.1} r={0.85} fill={c.amber} />
            <rect
              x={-14.5}
              y={-21}
              width={29}
              height={8.8}
              rx={4.4}
              fill={c.amberLight}
              stroke={c.amber}
              strokeWidth={1.2}
            />
            <text
              x={0}
              y={-14.4}
              textAnchor="middle"
              fontSize={6.3}
              fontWeight={800}
              fill={c.sealTextRevise}
            >
              REVISE
            </text>
          </g>
        ) : (
          <g data-testid="carrier-verdict-neutral">
            <circle
              cx={0}
              cy={-1.8}
              r={4}
              fill="none"
              stroke={c.ink}
              strokeWidth={1.3}
            />
            <circle cx={0} cy={-1.8} r={1.35} fill={c.cyan} />
            <rect
              x={-13}
              y={-21}
              width={26}
              height={8.8}
              rx={4.4}
              fill={c.cardBg}
              stroke={c.ink}
              strokeWidth={1.2}
            />
            <text
              x={0}
              y={-14.4}
              textAnchor="middle"
              fontSize={6.4}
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

export function ContextDeliveryCarrier({
  kind,
  phase = 'carry',
  theme,
  T,
  x = 0,
  y = 0,
  scale = 1,
  facing = 1,
  verdict,
  outputNumber,
  reducedMotion = false,
}: ContextDeliveryCarrierProps): ReactElement {
  const safeId = sanitizeSvgToken(useId());
  const gradId = `context-carrier-grad-${safeId}`;
  const c = resolveGlyphColors(theme, T);
  const surfaceStart =
    kind === 'spec_dossier'
      ? c.amberLight
      : kind === 'audit_verdict' && verdict === 'REVISE'
        ? c.amberLight
        : kind === 'audit_verdict' && verdict === 'PASS'
          ? c.emeraldLight
          : c.cyanLight;
  const dockClass = !reducedMotion ? 'carrier-dock-pulse' : undefined;
  const stencil = outputNumber !== undefined ? `#${outputNumber}` : null;
  const stencilY = kind === 'audit_verdict' ? -24.5 : -14.5;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)}) scale(${+scale.toFixed(3)})`}
      pointerEvents="none"
      data-testid="glyph-context-carrier"
      data-carrier-kind={kind}
      data-carrier-phase={phase}
      data-theme={theme}
      data-carrier-verdict={verdict ?? 'neutral'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-output-number={outputNumber !== undefined ? String(outputNumber) : undefined}
      className="pointer-events-none context-delivery-carrier"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={surfaceStart} />
          <stop offset="100%" stopColor={c.cardBg} />
        </linearGradient>
      </defs>

      <g transform={`scale(${facing}, 1)`}>
        {kind === 'code_pr' ? renderCodePrCarrier(c, gradId, phase, dockClass) : null}
        {kind === 'design_kit' ? renderDesignKitCarrier(c, gradId, phase, dockClass) : null}
        {kind === 'spec_dossier' ? renderSpecDossierCarrier(c, gradId, phase, dockClass) : null}
        {kind === 'audit_verdict'
          ? renderAuditVerdictCarrier(c, gradId, phase, facing, verdict, dockClass)
          : null}
      </g>

      {stencil ? (
        <text
          x={0}
          y={stencilY}
          textAnchor="middle"
          fontSize={7.5}
          fontWeight={800}
          fill={phase === 'seal' ? c.sealTextPass : c.ink}
        >
          {stencil}
        </text>
      ) : null}
    </g>
  );
}
