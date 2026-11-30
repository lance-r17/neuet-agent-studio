import React, { useCallback, useId, useSyncExternalStore } from 'react';
import { SKIN_MAP, SKIN_SHADE_MAP } from '../../engine/characters';
import { THEMES } from '../../engine/themes';
import type { AgentId, CharacterOutfitPalette, ThemeId } from '../../engine/types';
import { useWorkspaceStore, type WorkspaceStore } from '../../store/workspaceStore';

export interface FrontPortraitSvgProps {
  agentId: AgentId;
  size?: number;
  theme?: ThemeId;
  className?: string;
  title?: string;
  'aria-hidden'?: boolean;
}

export const PORTRAIT_RING_BG: Record<ThemeId, string> = {
  cyber: '#262147',
  watercolor: '#efe6d5',
  daylight: '#eef2f7',
};

const NOOP_UNSUBSCRIBE = () => {};
const FALLBACK_THEME: ThemeId = 'daylight';

function useResolvedPortraitTheme(explicitTheme?: ThemeId): ThemeId {
  let store: WorkspaceStore | null = null;
  try {
    store = useWorkspaceStore();
  } catch {
    store = null;
  }

  const subscribe = useCallback(
    (onStoreChange: () => void) => (store ? store.subscribe(onStoreChange) : NOOP_UNSUBSCRIBE),
    [store],
  );
  const getSnapshot = useCallback(
    (): ThemeId => (store ? store.getState().theme : FALLBACK_THEME),
    [store],
  );
  const storeTheme = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return explicitTheme ?? storeTheme;
}

interface AgentPortraitLayers {
  backHair: React.ReactNode;
  frontHair: React.ReactNode;
  headwear: React.ReactNode;
}

const AGENT_PORTRAIT_LAYERS: Record<
  AgentId,
  (C: CharacterOutfitPalette, ink: string) => AgentPortraitLayers
> = {
  ara: (C, ink) => ({
    backHair: (
      <path
        d="M16,28 C12,38 12,53 15,62 L49,62 C52,53 52,38 48,28 Z"
        fill={C.hairS}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    frontHair: (
      <path
        d="M17,29 C16,16 24,11 33,11 C42,11 48,17 47,29 C44,23 38,20 31,21 C27,18 21,22 19,29 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    ),
    headwear: null,
  }),

  miro: (C, ink) => ({
    backHair: null,
    frontHair: (
      <path
        d="M16,29 C11,25 13,16 20,15 C22,9 32,8 37,12 C45,11 51,19 47,28 C43,22 36,20 29,21 C23,21 19,24 16,29 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2.1}
        strokeLinejoin="round"
      />
    ),
    headwear: null,
  }),

  remi: (C, ink) => ({
    backHair: (
      <path
        d="M16,26 C14,36 16,45 21,46 L43,46 C48,45 50,36 48,26 Z"
        fill={C.hairS}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    frontHair: (
      <path
        d="M16,30 C16,15 24,11 32,11 C40,11 48,15 48,30 C45,23 39,20 32,20 C25,20 19,23 16,30 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    headwear: null,
  }),

  ace: (C, ink) => ({
    backHair: null,
    frontHair: (
      <path
        d="M17.5,28 C16.5,15 24,11 32.5,11 C41,11 47.5,15 46.5,28 C43,21 37,19 31,20 C25,19 20,22 17.5,28 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    headwear: null,
  }),

  zoe: (C, ink) => ({
    backHair: (
      <>
        <circle cx={19} cy={14} r={6.5} fill={C.hairS} stroke={ink} strokeWidth={2} />
        <circle cx={45} cy={14} r={6.5} fill={C.hair} stroke={ink} strokeWidth={2} />
      </>
    ),
    frontHair: (
      <path
        d="M18,28 C18,15 25,12 32,12 C39,12 46,15 46,28 C43,22 37,20 32,23 C27,20 21,22 18,28 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    headwear: null,
  }),

  kai: (C, ink) => ({
    backHair: null,
    frontHair: (
      <path
        d="M18,24 L22,28 L27,22 L32,27 L38,22 L43,27 L46,24 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={1.8}
      />
    ),
    headwear: C.beanie ? (
      <>
        <path d="M17,23 C17,10 47,10 47,23 Z" fill={C.beanie} stroke={ink} strokeWidth={2} />
        <rect x={15.5} y={19.5} width={33} height={5.5} rx={2.5} fill={C.beanie} stroke={ink} strokeWidth={2} />
        <line x1={24} y1={19.5} x2={24} y2={25} stroke={ink} strokeWidth={1.2} opacity={0.45} />
        <line x1={32} y1={19.5} x2={32} y2={25} stroke={ink} strokeWidth={1.2} opacity={0.45} />
        <line x1={40} y1={19.5} x2={40} y2={25} stroke={ink} strokeWidth={1.2} opacity={0.45} />
      </>
    ) : null,
  }),

  luna: (C, ink) => ({
    backHair: (
      <>
        <path
          d="M18,34 C14,42 14,53 18,59 C22,55 22,44 21,34 Z"
          fill={C.hairS}
          stroke={ink}
          strokeWidth={1.9}
        />
        <path
          d="M46,34 C50,42 50,53 46,59 C42,55 42,44 43,34 Z"
          fill={C.hair}
          stroke={ink}
          strokeWidth={1.9}
        />
        <circle cx={18.2} cy={53} r={2.2} fill="#f43f5e" stroke={ink} strokeWidth={1.2} />
        <circle cx={45.8} cy={53} r={2.2} fill="#f43f5e" stroke={ink} strokeWidth={1.2} />
      </>
    ),
    frontHair: (
      <path
        d="M17,28 C17,15 24,11 32,11 C40,11 47,15 47,28 C43,22 37,20 32,23 C27,20 21,22 17,28 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    headwear: null,
  }),

  leo: (C, ink) => ({
    backHair: null,
    frontHair: (
      <path
        d="M18,27 C17,13 24,10 33,10 C42,10 47,14 46,27 C43,19 37,17 31,17 C25,17 20,20 18,27 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    headwear: null,
  }),

  nia: (C, ink) => ({
    backHair: (
      <>
        <circle cx={27} cy={11.5} r={8.5} fill={C.hairS} stroke={ink} strokeWidth={2} />
        <circle cx={37} cy={11} r={8} fill={C.hair} stroke={ink} strokeWidth={2} />
      </>
    ),
    frontHair: (
      <path
        d="M18,28 C18,16 24,13 32,13 C40,13 46,16 46,28 C42,21 37,19 32,20 C27,19 22,21 18,28 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={2}
      />
    ),
    headwear: null,
  }),

  finn: (C, ink) => ({
    backHair: null,
    frontHair: (
      <path
        d="M26,22 C29,17 36,17 38,22 C35,23 29,23 26,22 Z"
        fill={C.hair}
        stroke={ink}
        strokeWidth={1.6}
      />
    ),
    headwear: C.cap ? (
      <>
        <path d="M17.5,23 C17.5,11 46.5,11 46.5,23 Z" fill={C.cap} stroke={ink} strokeWidth={2} />
        <path
          d="M46,20 L53,22.5 L52,25.5 L45,24 Z"
          fill={C.cap}
          stroke={ink}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <rect x={27} y={18.5} width={10} height={3.8} rx={1.5} fill="#ffffff" stroke={ink} strokeWidth={1.4} />
      </>
    ) : null,
  }),
};

function renderCollarDetails(
  agentId: AgentId,
  C: CharacterOutfitPalette,
  ink: string,
): React.ReactNode {
  if (agentId === 'luna') {
    return (
      <>
        <line x1={23} y1={48} x2={23} y2={62} stroke={C.top} strokeWidth={4.2} />
        <line x1={41} y1={48} x2={41} y2={62} stroke={C.top} strokeWidth={4.2} />
        <circle cx={23} cy={56} r={1.6} fill="#fbbf24" stroke={ink} strokeWidth={1} />
        <circle cx={41} cy={56} r={1.6} fill="#fbbf24" stroke={ink} strokeWidth={1} />
      </>
    );
  }

  if (agentId === 'leo' || agentId === 'nia') {
    return (
      <>
        <polygon points="27,47 37,47 32,59" fill={C.inner} stroke={ink} strokeWidth={1.5} />
        <polyline
          points="23,48 32,59 41,48"
          fill="none"
          stroke={ink}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      </>
    );
  }

  return (
    <>
      <polygon
        points="26.5,47 37.5,47 32,55"
        fill={C.inner}
        stroke={ink}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <line x1={28.5} y1={51} x2={28.5} y2={59} stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
      <line x1={35.5} y1={51} x2={35.5} y2={59} stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
    </>
  );
}

export const FrontPortraitSvg: React.FC<FrontPortraitSvgProps> = ({
  agentId,
  size = 64,
  theme,
  className,
  title,
  'aria-hidden': ariaHiddenProp,
}) => {
  const resolvedTheme = useResolvedPortraitTheme(theme);
  const rawReactId = useId();
  const safeIdToken = rawReactId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const clipId = `portrait-clip-${agentId}-${safeIdToken}`;

  const T = THEMES[resolvedTheme];
  const C = T[agentId];
  const skin = SKIN_MAP[agentId];
  const skinS = SKIN_SHADE_MAP[agentId];
  const ink = T.ink;
  const bgRing = PORTRAIT_RING_BG[resolvedTheme];

  const { backHair, frontHair, headwear } = AGENT_PORTRAIT_LAYERS[agentId](C, ink);
  const collarDetails = renderCollarDetails(agentId, C, ink);
  const headphonesColor = typeof C.headphones === 'string' ? C.headphones : null;

  const hasTitle = Boolean(title && title.trim().length > 0);
  const ariaHidden = ariaHiddenProp ?? !hasTitle;
  const mergedClassName = className ? `shrink-0 block ${className}` : 'shrink-0 block';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={mergedClassName}
      data-portrait-agent={agentId}
      data-theme={resolvedTheme}
      role={hasTitle ? 'img' : undefined}
      aria-label={hasTitle ? title : undefined}
      aria-hidden={ariaHidden}
      focusable="false"
    >
      {hasTitle ? <title>{title}</title> : null}
      <defs>
        <clipPath id={clipId}>
          <rect x={2} y={2} width={60} height={60} rx={16} />
        </clipPath>
      </defs>

      <rect x={2} y={2} width={60} height={60} rx={16} fill={bgRing} stroke={ink} strokeWidth={2} />

      <g clipPath={`url(#${clipId})`}>
        {backHair}

        {/* Bust and shoulders */}
        <path
          d="M10,64 C11,51 20,47 32,47 C44,47 53,51 54,64 Z"
          fill={agentId === 'luna' ? C.inner : C.top}
          stroke={ink}
          strokeWidth={2.1}
        />
        {C.sleeve ? (
          <>
            <path d="M10,64 C10.8,56 14.5,51.5 19.5,49.5 L20.5,64 Z" fill={C.sleeve} stroke={ink} strokeWidth={1.6} />
            <path d="M54,64 C53.2,56 49.5,51.5 44.5,49.5 L43.5,64 Z" fill={C.sleeve} stroke={ink} strokeWidth={1.6} />
          </>
        ) : null}
        {collarDetails}

        {/* Neck */}
        <rect x={27.5} y={40} width={9} height={9.5} rx={3} fill={skinS} stroke={ink} strokeWidth={1.8} />

        {/* Symmetric ears */}
        <circle cx={17.5} cy={31} r={3.4} fill={skinS} stroke={ink} strokeWidth={1.8} />
        <circle cx={46.5} cy={31} r={3.4} fill={skinS} stroke={ink} strokeWidth={1.8} />
        {agentId === 'nia' ? (
          <>
            <circle cx={17.2} cy={35.5} r={2.2} fill="none" stroke="#fbbf24" strokeWidth={1.5} />
            <circle cx={46.8} cy={35.5} r={2.2} fill="none" stroke="#fbbf24" strokeWidth={1.5} />
          </>
        ) : null}

        {/* 2D front head contour */}
        <path
          d="M18.5,25 C18.5,14.5 45.5,14.5 45.5,25 C45.5,36.5 40,43 32,43 C24,43 18.5,36.5 18.5,25 Z"
          fill={skin}
          stroke={ink}
          strokeWidth={2.1}
        />

        {/* Short beard (Leo) */}
        {C.beard ? (
          <>
            <path
              d="M19.5,33 C20.5,41.5 43.5,41.5 44.5,33 C41.5,36.8 37,37.8 32,37.8 C27,37.8 22.5,36.8 19.5,33 Z"
              fill={C.hair}
              opacity={0.88}
            />
            <path
              d="M28.5,35.5 Q32,34 35.5,35.5"
              fill="none"
              stroke={C.hair}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
          </>
        ) : null}

        {/* Facial features or cyber tactical visor */}
        {C.visor ? (
          <>
            <rect x={20.5} y={26} width={23} height={7.5} rx={3} fill="#161329" stroke={ink} strokeWidth={1.8} />
            <line
              x1={24}
              y1={29.8}
              x2={40}
              y2={29.8}
              stroke="#ec4899"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <path
              d="M24,26.2 Q26.8,24.6 29.2,26.2"
              fill="none"
              stroke={ink}
              strokeWidth={1.4}
              strokeLinecap="round"
            />
            <path
              d="M34.8,26.2 Q37.2,24.6 40,26.2"
              fill="none"
              stroke={ink}
              strokeWidth={1.4}
              strokeLinecap="round"
            />
            <ellipse cx={26.8} cy={29.8} rx={1.7} ry={2.2} fill={ink} />
            <ellipse cx={37.2} cy={29.8} rx={1.7} ry={2.2} fill={ink} />
            <circle cx={26.2} cy={29} r={0.65} fill="#ffffff" />
            <circle cx={36.6} cy={29} r={0.65} fill="#ffffff" />
            <path
              d="M32,29.5 L31.2,32.5 L32.8,32.8"
              fill="none"
              stroke={skinS}
              strokeWidth={1.3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {!C.beard ? (
              <path
                d="M29.2,36.2 Q32,38.2 34.8,36.2"
                fill="none"
                stroke={ink}
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            ) : null}
          </>
        )}

        {/* Designer glasses or cyber scouter */}
        {C.glasses ? (
          <>
            <circle
              cx={26.6}
              cy={29.8}
              r={4.4}
              fill="rgba(255,255,255,0.16)"
              stroke={C.glasses}
              strokeWidth={1.6}
            />
            <circle
              cx={37.4}
              cy={29.8}
              r={4.4}
              fill="rgba(255,255,255,0.16)"
              stroke={C.glasses}
              strokeWidth={1.6}
            />
            <line x1={31} y1={29.8} x2={33} y2={29.8} stroke={C.glasses} strokeWidth={1.6} />
          </>
        ) : null}

        {C.scouter ? (
          <rect
            x={33.5}
            y={26.5}
            width={9}
            height={6.5}
            rx={1.8}
            fill="rgba(34,211,238,0.42)"
            stroke={C.scouter}
            strokeWidth={1.5}
          />
        ) : null}

        {frontHair}
        {headwear}

        {C.beret ? (
          <path d="M15,20 C18,9 46,10 48,20 Z" fill={C.beret} stroke={ink} strokeWidth={1.9} />
        ) : null}

        {headphonesColor ? (
          <>
            <rect
              x={14.5}
              y={26.5}
              width={4.2}
              height={8.5}
              rx={2}
              fill={headphonesColor}
              stroke={ink}
              strokeWidth={1.6}
            />
            <rect
              x={45.3}
              y={26.5}
              width={4.2}
              height={8.5}
              rx={2}
              fill={headphonesColor}
              stroke={ink}
              strokeWidth={1.6}
            />
          </>
        ) : null}
      </g>
    </svg>
  );
};

export default FrontPortraitSvg;
