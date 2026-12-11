import { type ReactElement, useId } from 'react';
import { SKIN_MAP, SKIN_SHADE_MAP } from '../../engine/characters';
import { THEMES } from '../../engine/themes';
import type { AgentId, CharacterOutfitPalette, ThemeId } from '../../engine/types';
import './versionDVisuals.css';

export interface VoiceProjectionSvgProps {
  id: string;
  x: number;
  y: number;
  agentId: AgentId;
  theme: ThemeId;
  progress: number;
  facing?: 1 | -1;
  reducedMotion?: boolean;
}

export interface VoiceDirectionArcSvgProps {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  theme: ThemeId;
  progress: number;
  reducedMotion?: boolean;
}

interface HoloPalette {
  ink: string;
  holoBeam: string;
  holoTint: string;
  holoHighlight: string;
  discTop: string;
  discSide: string;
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

function resolveHoloPalette(theme: ThemeId, ink: string): HoloPalette {
  if (theme === 'cyber') {
    return {
      ink,
      holoBeam: '#22d3ee',
      holoTint: '#06b6d4',
      holoHighlight: '#a5f3fc',
      discTop: '#222147',
      discSide: '#171530',
    };
  }
  if (theme === 'watercolor') {
    return {
      ink,
      holoBeam: '#4c7c64',
      holoTint: '#5c9178',
      holoHighlight: '#d1fae5',
      discTop: '#e8dec9',
      discSide: '#b8a58b',
    };
  }
  return {
    ink,
    holoBeam: '#0284c7',
    holoTint: '#38bdf8',
    holoHighlight: '#e0f2fe',
    discTop: '#dbeafe',
    discSide: '#93c5fd',
  };
}

function renderBustHeadgear(
  agentId: AgentId,
  outfit: CharacterOutfitPalette,
  ink: string,
): ReactElement | null {
  if (outfit.beanie) {
    return (
      <g>
        <path
          d="M -6.4 -13.2 C -6.4 -19.2 6.4 -19.2 6.4 -13.2 Z"
          fill={outfit.beanie}
          stroke={ink}
          strokeWidth={1.65}
        />
        <rect
          x={-7}
          y={-14.6}
          width={14}
          height={2.8}
          rx={1.2}
          fill={outfit.beanie}
          stroke={ink}
          strokeWidth={1.4}
        />
      </g>
    );
  }
  if (outfit.cap) {
    return (
      <g>
        <path
          d="M -6.2 -13.2 C -6.2 -18.8 6.2 -18.8 6.2 -13.2 Z"
          fill={outfit.cap}
          stroke={ink}
          strokeWidth={1.65}
        />
        <path
          d="M 5.6 -14.2 L 9.8 -12.8 L 9 -11.4 L 5 -12.4 Z"
          fill={outfit.cap}
          stroke={ink}
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  if (outfit.beret) {
    return (
      <path
        d="M -7.4 -13.5 C -5.8 -19 6.6 -18.5 7.4 -13.5 Z"
        fill={outfit.beret}
        stroke={ink}
        strokeWidth={1.65}
      />
    );
  }
  if (agentId === 'zoe') {
    return (
      <g>
        <circle cx={-5.6} cy={-17.2} r={2.7} fill={outfit.hairS} stroke={ink} strokeWidth={1.5} />
        <circle cx={5.6} cy={-17.2} r={2.7} fill={outfit.hair} stroke={ink} strokeWidth={1.5} />
      </g>
    );
  }
  if (agentId === 'nia') {
    return (
      <g>
        <circle cx={-2.2} cy={-18.6} r={3.4} fill={outfit.hairS} stroke={ink} strokeWidth={1.5} />
        <circle cx={2.2} cy={-18.8} r={3.2} fill={outfit.hair} stroke={ink} strokeWidth={1.5} />
      </g>
    );
  }
  return null;
}

export function VoiceProjectionSvg({
  id,
  x,
  y,
  agentId,
  theme,
  progress,
  facing = 1,
  reducedMotion = false,
}: VoiceProjectionSvgProps): ReactElement {
  const reactId = useId();
  const safeToken = sanitizeToken(`${id}_${reactId}`);
  const coneGradId = `voice-holo-cone-${safeToken}`;
  const tintGradId = `voice-holo-tint-${safeToken}`;
  const clipId = `voice-holo-clip-${safeToken}`;

  const T = THEMES[theme];
  const outfit = T[agentId];
  const skin = SKIN_MAP[agentId];
  const skinShade = SKIN_SHADE_MAP[agentId];
  const hp = resolveHoloPalette(theme, T.ink);

  const clamped = clampProgress(progress);
  const envelope = reducedMotion
    ? 0.88
    : clamped < 0.15
      ? 0.25 + (clamped / 0.15) * 0.75
      : clamped > 0.85
        ? Math.max(0.2, 1 - ((clamped - 0.85) / 0.15) * 0.8)
        : 1;

  const flickerClass = !reducedMotion ? 'vd-holo-flicker' : undefined;
  const headphonesColor = typeof outfit.headphones === 'string' ? outfit.headphones : null;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)})`}
      pointerEvents="none"
      opacity={+envelope.toFixed(3)}
      data-testid="voice-projection-bust"
      data-projection-id={id}
      data-agent-id={agentId}
      data-theme={theme}
      data-hologram="true"
      data-facing={facing}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <defs>
        <linearGradient id={coneGradId} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor={hp.holoBeam} stopOpacity={0.48} />
          <stop offset="100%" stopColor={hp.holoHighlight} stopOpacity={0.05} />
        </linearGradient>
        <linearGradient id={tintGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={hp.holoHighlight} stopOpacity={0.5} />
          <stop offset="100%" stopColor={hp.holoBeam} stopOpacity={0.28} />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x={-14} y={-24} width={28} height={26} rx={4} />
        </clipPath>
      </defs>

      {/* Tabletop holographic projector disc */}
      <g data-testid="voice-emitter-disc">
        <path
          d="M -10.5 0 A 10.5 4.2 0 0 0 10.5 0 L 10.5 2.2 A 10.5 4.2 0 0 1 -10.5 2.2 Z"
          fill={hp.discSide}
          stroke={hp.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <ellipse
          cx={0}
          cy={0}
          rx={10.5}
          ry={4.2}
          fill={hp.discTop}
          stroke={hp.ink}
          strokeWidth={1.65}
        />
        <ellipse
          cx={0}
          cy={-0.1}
          rx={6.2}
          ry={2.3}
          fill={hp.holoTint}
          fillOpacity={0.62}
          stroke={hp.holoBeam}
          strokeWidth={1}
        />
      </g>

      {/* Upward holographic cone */}
      <polygon
        points="-5.8,-0.5 5.8,-0.5 13,-31 -13,-31"
        fill={`url(#${coneGradId})`}
      />

      {/* Miniature canonical holographic Agent bust */}
      <g
        transform={`translate(0, -10) scale(${facing}, 1)`}
        className={flickerClass}
        opacity={0.86}
      >
        {/* Translucent bust silhouette */}
        <path
          d="M -9.2 1 C -8.6 -4.6 -5.4 -6.6 0 -6.6 C 5.4 -6.6 8.6 -4.6 9.2 1 Z"
          fill={agentId === 'luna' ? outfit.inner : outfit.top}
          fillOpacity={0.78}
          stroke={hp.ink}
          strokeWidth={1.65}
          strokeLinejoin="round"
        />
        <polygon
          points="-2.6,-6.5 2.6,-6.5 0,-2.6"
          fill={outfit.inner}
          fillOpacity={0.82}
          stroke={hp.ink}
          strokeWidth={1.15}
          strokeLinejoin="round"
        />
        <rect
          x={-2.2}
          y={-9.5}
          width={4.4}
          height={3.8}
          rx={1.4}
          fill={skinShade}
          fillOpacity={0.85}
          stroke={hp.ink}
          strokeWidth={1.3}
        />
        <path
          d="M -6.2 -13.2 C -6.2 -18.5 6.2 -18.5 6.2 -13.2 C 6.2 -8 3.6 -5.8 0 -5.8 C -3.6 -5.8 -6.2 -8 -6.2 -13.2 Z"
          fill={skin}
          fillOpacity={0.86}
          stroke={hp.ink}
          strokeWidth={1.65}
        />

        {outfit.beard ? (
          <path
            d="M -5.4 -9.8 C -4.6 -6.2 4.6 -6.2 5.4 -9.8 C 3.8 -8.2 1.8 -7.8 0 -7.8 C -1.8 -7.8 -3.8 -8.2 -5.4 -9.8 Z"
            fill={outfit.hair}
            opacity={0.84}
          />
        ) : null}

        {outfit.visor ? (
          <rect
            x={-4.8}
            y={-13.2}
            width={9.6}
            height={3.4}
            rx={1.4}
            fill="#161329"
            stroke={hp.ink}
            strokeWidth={1.3}
          />
        ) : (
          <g>
            <circle cx={-2.1} cy={-11.4} r={0.95} fill={hp.ink} />
            <circle cx={2.1} cy={-11.4} r={0.95} fill={hp.ink} />
            {outfit.glasses ? (
              <g>
                <circle
                  cx={-2.1}
                  cy={-11.4}
                  r={1.9}
                  fill="none"
                  stroke={outfit.glasses}
                  strokeWidth={1.15}
                />
                <circle
                  cx={2.1}
                  cy={-11.4}
                  r={1.9}
                  fill="none"
                  stroke={outfit.glasses}
                  strokeWidth={1.15}
                />
                <line x1={-0.2} y1={-11.4} x2={0.2} y2={-11.4} stroke={outfit.glasses} strokeWidth={1.1} />
              </g>
            ) : null}
          </g>
        )}

        {outfit.scouter ? (
          <rect
            x={0.6}
            y={-13}
            width={4}
            height={2.9}
            rx={0.9}
            fill="rgba(34,211,238,0.45)"
            stroke={outfit.scouter}
            strokeWidth={1.1}
          />
        ) : null}

        <path
          d="M -6.4 -12.6 C -6.4 -18 6.4 -18 6.4 -12.6 C 4.5 -15 2 -15.6 0 -14.8 C -2 -15.6 -4.5 -15 -6.4 -12.6 Z"
          fill={outfit.hair}
          fillOpacity={0.88}
          stroke={hp.ink}
          strokeWidth={1.55}
          strokeLinejoin="round"
        />

        {renderBustHeadgear(agentId, outfit, hp.ink)}

        {headphonesColor ? (
          <g>
            <rect
              x={-7.8}
              y={-13.4}
              width={2.1}
              height={4}
              rx={0.9}
              fill={headphonesColor}
              stroke={hp.ink}
              strokeWidth={1.2}
            />
            <rect
              x={5.7}
              y={-13.4}
              width={2.1}
              height={4}
              rx={0.9}
              fill={headphonesColor}
              stroke={hp.ink}
              strokeWidth={1.2}
            />
          </g>
        ) : null}

        {/* Translucent hologram veil and scanline sweep */}
        <g clipPath={`url(#${clipId})`} data-testid="voice-holo-scanlines">
          <rect x={-12} y={-22} width={24} height={24} fill={`url(#${tintGradId})`} />
          <line x1={-11} y1={-19} x2={11} y2={-19} stroke={hp.holoHighlight} strokeWidth={0.9} opacity={0.75} />
          <line x1={-11} y1={-14.5} x2={11} y2={-14.5} stroke={hp.holoHighlight} strokeWidth={0.9} opacity={0.65} />
          <line x1={-11} y1={-10} x2={11} y2={-10} stroke={hp.holoHighlight} strokeWidth={0.9} opacity={0.72} />
          <line x1={-11} y1={-5.5} x2={11} y2={-5.5} stroke={hp.holoHighlight} strokeWidth={0.9} opacity={0.68} />
          <line x1={-11} y1={-1} x2={11} y2={-1} stroke={hp.holoHighlight} strokeWidth={0.9} opacity={0.62} />
        </g>

        <ellipse
          cx={0}
          cy={-10}
          rx={11.5}
          ry={11}
          fill="none"
          stroke={hp.holoBeam}
          strokeWidth={1.1}
          strokeDasharray="3 2.5"
          opacity={0.76}
        />
      </g>
    </g>
  );
}

export function VoiceDirectionArcSvg({
  id,
  from,
  to,
  theme,
  progress,
  reducedMotion = false,
}: VoiceDirectionArcSvgProps): ReactElement {
  const reactId = useId();
  const safeToken = sanitizeToken(`${id}_${reactId}`);
  const arcGradId = `voice-arc-grad-${safeToken}`;

  const T = THEMES[theme];
  const hp = resolveHoloPalette(theme, T.ink);
  const clamped = clampProgress(progress);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const angleDeg = dx === 0 && dy === 0 ? 0 : +((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(2);
  const reverseDeg = +(angleDeg + 180).toFixed(2);
  const pulseOpacity = reducedMotion ? 0.86 : +(0.52 + 0.44 * Math.sin(clamped * Math.PI)).toFixed(3);

  return (
    <g
      pointerEvents="none"
      opacity={pulseOpacity}
      data-testid="voice-direction-arc"
      data-arc-id={id}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <defs>
        <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={hp.holoBeam} stopOpacity={0.92} />
          <stop offset="100%" stopColor={hp.holoHighlight} stopOpacity={0.38} />
        </linearGradient>
      </defs>

      {/* Local paired directional emitter arcs near origin (never spans across walls) */}
      <g
        data-testid="voice-arc-origin"
        transform={`translate(${+from.x.toFixed(2)}, ${+from.y.toFixed(2)}) rotate(${angleDeg})`}
      >
        <path
          d="M 10 -6 A 11.5 11.5 0 0 1 10 6"
          fill="none"
          stroke={hp.holoBeam}
          strokeWidth={1.65}
          strokeLinecap="round"
        />
        <path
          d="M 14.8 -9.2 A 17 17 0 0 1 14.8 9.2"
          fill="none"
          stroke={`url(#${arcGradId})`}
          strokeWidth={1.4}
          strokeLinecap="round"
        />
        <polyline
          points="17.5,-3.6 21.8,0 17.5,3.6"
          fill="none"
          stroke={hp.ink}
          strokeWidth={1.65}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Local paired receiving arcs near target */}
      <g
        data-testid="voice-arc-target"
        transform={`translate(${+to.x.toFixed(2)}, ${+to.y.toFixed(2)}) rotate(${reverseDeg})`}
      >
        <path
          d="M 10 -6 A 11.5 11.5 0 0 1 10 6"
          fill="none"
          stroke={hp.holoBeam}
          strokeWidth={1.65}
          strokeLinecap="round"
        />
        <path
          d="M 14.8 -8.8 A 16.5 16.5 0 0 1 14.8 8.8"
          fill="none"
          stroke={`url(#${arcGradId})`}
          strokeWidth={1.35}
          strokeDasharray="3 2"
          strokeLinecap="round"
        />
        <circle cx={19} cy={0} r={1.8} fill={hp.holoBeam} stroke={hp.ink} strokeWidth={1.2} />
      </g>
    </g>
  );
}
