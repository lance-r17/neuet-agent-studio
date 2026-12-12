import React, {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ROLES_SPEC } from '../../engine/roles';
import { formatDurationSummary } from '../../engine/timelineFormatting';
import type { DagTrackBlock, RoleId, RuntimeEventType, ThemeId } from '../../engine/types';
import './timelinePresentation.css';

export type TimelineInteractionMode = 'desktop' | 'mobile_two_tap';

export interface TimelineClipProps {
  block: DagTrackBlock;
  leftPx: number;
  widthPx: number;
  laneIndex?: number;
  theme: ThemeId;
  selected?: boolean;
  previewed?: boolean;
  spotlightActive?: boolean;
  dimmed?: boolean;
  isMilestone?: boolean;
  expandedSubLane?: boolean;
  concurrentCount?: number;
  badgeOverride?: string;
  interactionMode?: TimelineInteractionMode;
  reducedMotion?: boolean;
  onPreviewBlock?: (blockId: string) => void;
  onSelectBlock?: (blockId: string) => void;
  onActivateBlock?: (blockId: string) => void;
}

export interface TimelineNestedClipProps {
  block: DagTrackBlock;
  leftPx: number;
  widthPx: number;
  childCount: number;
  expanded: boolean;
  theme: ThemeId;
  selected?: boolean;
  previewed?: boolean;
  spotlightActive?: boolean;
  dimmed?: boolean;
  reducedMotion?: boolean;
  onToggleExpand: (blockId: string) => void;
  onSelectBlock?: (blockId: string) => void;
  children?: ReactNode;
}

export interface TimelineIdleFoldBridgeProps {
  foldGroupId: string;
  leftPx: number;
  durationMs: number;
  theme: ThemeId;
  heightPx?: number;
  reducedMotion?: boolean;
  variant?: 'seam' | 'ruler' | 'hud';
  revealed?: boolean;
  timeRangeLabel?: string;
  summaryLabel?: string;
  hudStyle?: CSSProperties;
  externalHud?: boolean;
  onRevealChange?: (
    foldGroupId: string,
    revealed: boolean,
    source?: 'hover' | 'focus' | 'tap',
  ) => void;
}

type ClipBadgeKind = 'pass' | 'revise' | 'gate' | 'approved' | 'sealed' | 'phase' | 'concurrent';
type ClipIconKey = 'dispatch' | 'doc' | 'design' | 'code' | 'audit' | 'gate';

interface RoleVisualTokens {
  readonly color: string;
  readonly gradTop: string;
  readonly tint: string;
  readonly glow: string;
}

const ROLE_VISUAL_TOKENS: Record<RoleId, RoleVisualTokens> = {
  orchestrator: {
    color: '#2563eb',
    gradTop: '#3b82f6',
    tint: 'rgba(37, 99, 235, 0.14)',
    glow: 'rgba(37, 99, 235, 0.24)',
  },
  strategist: {
    color: '#0891b2',
    gradTop: '#06b6d4',
    tint: 'rgba(8, 145, 178, 0.14)',
    glow: 'rgba(8, 145, 178, 0.22)',
  },
  creator: {
    color: '#db2777',
    gradTop: '#ec4899',
    tint: 'rgba(219, 39, 119, 0.14)',
    glow: 'rgba(219, 39, 119, 0.22)',
  },
  builder: {
    color: '#10b981',
    gradTop: '#34d399',
    tint: 'rgba(16, 185, 129, 0.14)',
    glow: 'rgba(16, 185, 129, 0.22)',
  },
  auditor: {
    color: '#d97706',
    gradTop: '#f59e0b',
    tint: 'rgba(217, 119, 6, 0.15)',
    glow: 'rgba(217, 119, 6, 0.24)',
  },
};

const ROLE_CLIP_ICON_MAP: Record<RoleId, ClipIconKey> = {
  orchestrator: 'dispatch',
  strategist: 'doc',
  creator: 'design',
  builder: 'code',
  auditor: 'audit',
};

const EVENT_CLIP_ICON_MAP: Record<RuntimeEventType, ClipIconKey | null> = {
  'run.started': 'dispatch',
  'task.assigned': null,
  'tool.invoked': null,
  'dossier.relayed': 'doc',
  'qa.completed': 'audit',
  'hitl.requested': 'gate',
  'hitl.resolved': 'gate',
  'output.archived': 'gate',
};

const CLIP_ICON_RENDERERS: Record<ClipIconKey, () => ReactElement> = {
  dispatch: () => (
    <svg width={11} height={11} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M2.5 8H12.5M9 4.5L12.8 8L9 11.5"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  doc: () => (
    <svg width={11} height={11} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <rect x={3} y={2} width={10} height={12} rx={2} stroke="currentColor" strokeWidth={1.6} />
      <line x1={5.5} y1={6} x2={10.5} y2={6} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      <line x1={5.5} y1={9.5} x2={9} y2={9.5} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  ),
  design: () => (
    <svg width={11} height={11} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <circle cx={5.5} cy={6} r={2.2} stroke="currentColor" strokeWidth={1.5} />
      <path
        d="M8.5 11.5L13 4.5L13.5 12.5L8.5 11.5Z"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </svg>
  ),
  code: () => (
    <svg width={11} height={11} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M5.5 4.5L2.5 8L5.5 11.5M10.5 4.5L13.5 8L10.5 11.5"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  audit: () => (
    <svg width={11} height={11} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M8 2L13 4V8C13 11 10.8 13.2 8 14.2C5.2 13.2 3 11 3 8V4L8 2Z"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <path
        d="M5.6 8.2L7.2 9.8L10.6 6.2"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  gate: () => (
    <svg width={11} height={11} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <circle cx={8} cy={8} r={5.5} stroke="currentColor" strokeWidth={1.6} />
      <path
        d="M6 8.1L7.5 9.6L10.5 6.4"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
};

const CONCURRENT_PULSE_HEIGHTS: readonly number[] = [3, 6, 4, 6, 5, 3, 6, 4, 5, 3];

function resolveClipIconKey(block: DagTrackBlock): ClipIconKey {
  return EVENT_CLIP_ICON_MAP[block.eventType] ?? ROLE_CLIP_ICON_MAP[block.role];
}

function resolveClipBadge(
  block: DagTrackBlock,
  badgeOverride?: string,
): { kind: ClipBadgeKind; label: string; showGlyph: boolean } | null {
  const trimmedOverride = badgeOverride?.trim();
  if (trimmedOverride) {
    return { kind: 'phase', label: trimmedOverride.toUpperCase(), showGlyph: false };
  }
  if (block.verdict === 'PASS') {
    return { kind: 'pass', label: 'PASS', showGlyph: true };
  }
  if (block.verdict === 'REVISE') {
    return { kind: 'revise', label: 'REVISE', showGlyph: true };
  }
  if (block.eventType === 'hitl.requested') {
    return { kind: 'gate', label: 'NEEDS YOU', showGlyph: true };
  }
  if (block.eventType === 'hitl.resolved') {
    return block.decision === 'revisions_requested'
      ? { kind: 'revise', label: 'REVISE', showGlyph: true }
      : { kind: 'approved', label: 'APPROVED', showGlyph: true };
  }
  if (block.eventType === 'output.archived') {
    return { kind: 'sealed', label: 'SEALED', showGlyph: true };
  }
  const normalizedPhase = block.phase.trim().toLowerCase();
  if (normalizedPhase === 'spec') {
    return { kind: 'phase', label: 'SPEC', showGlyph: false };
  }
  if (normalizedPhase === 'phase_1' || normalizedPhase === 'phase 1') {
    return { kind: 'phase', label: 'PHASE 1', showGlyph: false };
  }
  return null;
}

function renderClipBadgeGlyph(kind: ClipBadgeKind): ReactElement | null {
  if (kind === 'pass' || kind === 'approved' || kind === 'sealed') {
    return (
      <svg
        width={10}
        height={10}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="timeline-clip__badge-glyph"
      >
        <path
          d="M8 1.8L13.2 3.8V8C13.2 11.2 10.9 13.4 8 14.4C5.1 13.4 2.8 11.2 2.8 8V3.8L8 1.8Z"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <path
          d="M5.4 8.2L7.1 9.9L10.7 6.2"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === 'revise') {
    return (
      <svg
        width={10}
        height={10}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="timeline-clip__badge-glyph"
      >
        <polygon
          points="8,2 14.2,13.2 1.8,13.2"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <line x1={8} y1={6} x2={8} y2={9.4} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={8} cy={11.3} r={0.9} fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'gate') {
    return (
      <svg
        width={10}
        height={10}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="timeline-clip__badge-glyph"
      >
        <circle cx={8} cy={8} r={5.5} stroke="currentColor" strokeWidth={1.6} />
        <line x1={8} y1={5.2} x2={8} y2={8.4} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={8} cy={10.7} r={0.9} fill="currentColor" />
      </svg>
    );
  }
  return null;
}

function renderPulseStrip(testId: string): ReactElement {
  return (
    <span
      data-testid={testId}
      className="timeline-clip__pulse-strip"
      aria-hidden="true"
    >
      {CONCURRENT_PULSE_HEIGHTS.map((heightPx, idx) => (
        <span
          key={idx}
          className="timeline-clip__pulse-bar"
          style={{ height: `${heightPx}px` }}
        />
      ))}
    </span>
  );
}

function renderFoldChevronSvg(size: number, stroke = 'currentColor'): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.5 4.5L7 8L2.5 11.5M8.5 4.5L13 8L8.5 11.5"
        stroke={stroke}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function renderFoldHudBody(
  durationCaption: string,
  timeRangeLabel?: string,
  summaryLabel?: string,
): ReactElement {
  const trimmedRange = timeRangeLabel?.trim() ?? '';
  const trimmedSummary = summaryLabel?.trim() ?? '';
  const resolvedSummary =
    trimmedSummary || (!trimmedRange ? 'Compressed to 24px (0.35s at 3x)' : '');

  return (
    <>
      <span className="timeline-idle-fold__hud-top">
        {renderFoldChevronSvg(12, '#f97316')}
        <span className="timeline-idle-fold__hud-title">Idle Fold</span>
        <span className="timeline-idle-fold__hud-badge">{durationCaption}</span>
      </span>
      <span className="timeline-idle-fold__hud-sub">
        {trimmedRange ? (
          <span className="timeline-idle-fold__hud-range">{trimmedRange}</span>
        ) : null}
        {trimmedRange && resolvedSummary ? ' ' : null}
        {resolvedSummary ? (
          <span className="timeline-idle-fold__hud-summary">{resolvedSummary}</span>
        ) : null}
      </span>
    </>
  );
}

export function TimelineClip({
  block,
  leftPx,
  widthPx,
  laneIndex,
  theme,
  selected = false,
  previewed = false,
  spotlightActive = false,
  dimmed = false,
  isMilestone,
  expandedSubLane = false,
  concurrentCount,
  badgeOverride,
  interactionMode = 'desktop',
  reducedMotion = false,
  onPreviewBlock,
  onSelectBlock,
  onActivateBlock,
}: TimelineClipProps): ReactElement {
  const effectiveIsMilestone = isMilestone ?? Boolean(block.isMilestone);
  const pointerPressActiveRef = React.useRef(false);
  const wasPreviewedAtPressStartRef = React.useRef(false);
  const safeLeftPx = Number.isFinite(leftPx) ? leftPx : 0;
  const rawWidthPx = Number.isFinite(widthPx) ? widthPx : 0;
  const effectiveWidthPx = effectiveIsMilestone
    ? Math.max(20, rawWidthPx)
    : Math.max(12, rawWidthPx);
  const resolvedLaneIndex = laneIndex ?? block.laneIndex ?? 0;
  const roleSpec = ROLES_SPEC[block.role];
  const roleTokens = ROLE_VISUAL_TOKENS[block.role];
  const iconKey = resolveClipIconKey(block);
  const badge = resolveClipBadge(block, badgeOverride);
  const durationLabel = formatDurationSummary(block.durationMs);
  const resolvedConcurrentCount =
    typeof concurrentCount === 'number' && Number.isFinite(concurrentCount)
      ? Math.floor(concurrentCount)
      : 0;
  const showCollapsedConcurrent = !expandedSubLane && resolvedConcurrentCount > 1;
  const concurrentBadgeLabel = `x${resolvedConcurrentCount}`;
  const showConcurrentBadge =
    showCollapsedConcurrent && badge?.label.toLowerCase() !== concurrentBadgeLabel;

  const clipAriaLabel = [
    `${roleSpec.name}: ${block.headline}`,
    badge ? badge.label : null,
    showConcurrentBadge ? concurrentBadgeLabel : null,
    effectiveIsMilestone ? 'milestone' : durationLabel,
  ]
    .filter(Boolean)
    .join(', ');

  const clipStyle: CSSProperties & Record<`--${string}`, string> = {
    left: `${safeLeftPx}px`,
    width: `${effectiveWidthPx}px`,
    minWidth: effectiveIsMilestone ? '20px' : undefined,
    '--timeline-clip-role-color': roleTokens.color,
    '--timeline-clip-grad-top': roleTokens.gradTop,
    '--timeline-clip-tint': roleTokens.tint,
    '--timeline-clip-glow': roleTokens.glow,
    '--timeline-lane-index': String(resolvedLaneIndex),
  };

  const handlePointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
    if (interactionMode === 'mobile_two_tap' || event?.pointerType === 'touch') {
      return;
    }
    onPreviewBlock?.(block.blockId);
  };

  const handlePointerDown = () => {
    pointerPressActiveRef.current = true;
    wasPreviewedAtPressStartRef.current = Boolean(previewed);
  };

  const handlePointerCancel = () => {
    pointerPressActiveRef.current = false;
  };

  const handleBlur = () => {
    pointerPressActiveRef.current = false;
  };

  const handleFocus = () => {
    if (pointerPressActiveRef.current) {
      return;
    }
    onPreviewBlock?.(block.blockId);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const isKeyboardActivation = event?.detail === 0;
    const hadPriorCompletedPreview = pointerPressActiveRef.current
      ? wasPreviewedAtPressStartRef.current
      : Boolean(previewed);
    pointerPressActiveRef.current = false;
    if (
      interactionMode === 'mobile_two_tap' &&
      !isKeyboardActivation &&
      !hadPriorCompletedPreview
    ) {
      onPreviewBlock?.(block.blockId);
      return;
    }
    onSelectBlock?.(block.blockId);
    onActivateBlock?.(block.blockId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelectBlock?.(block.blockId);
      onActivateBlock?.(block.blockId);
    }
  };

  const showHeadline = !effectiveIsMilestone || effectiveWidthPx >= 72;

  return (
    <button
      type="button"
      data-testid={`timeline-clip-${block.blockId}`}
      data-block-id={block.blockId}
      data-role-id={block.role}
      data-clip-milestone={effectiveIsMilestone ? 'true' : 'false'}
      data-lane-index={String(resolvedLaneIndex)}
      data-sublane={expandedSubLane ? 'true' : 'false'}
      data-concurrent-collapsed={showCollapsedConcurrent ? 'true' : 'false'}
      data-selected={selected ? 'true' : 'false'}
      data-previewed={previewed ? 'true' : 'false'}
      data-spotlight={spotlightActive ? 'true' : 'false'}
      data-dimmed={dimmed ? 'true' : 'false'}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-interaction-mode={interactionMode}
      aria-pressed={Boolean(selected)}
      aria-label={clipAriaLabel}
      onPointerEnter={handlePointerEnter}
      onPointerDown={handlePointerDown}
      onPointerCancel={handlePointerCancel}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={
        effectiveIsMilestone ? 'timeline-clip timeline-clip--milestone' : 'timeline-clip'
      }
      style={clipStyle}
    >
      {effectiveIsMilestone ? (
        <span className="timeline-clip__milestone-glyph" aria-hidden="true">
          <svg
            width={14}
            height={14}
            viewBox="0 0 20 20"
            fill="none"
            data-milestone-diamond="true"
            className="timeline-clip__diamond"
          >
            <polygon
              points="10,2 18,10 10,18 2,10"
              fill="#ffffff"
              fillOpacity={0.32}
              stroke="#ffffff"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ) : (
        <span
          className="timeline-clip__icon-chip"
          data-clip-icon={iconKey}
          aria-hidden="true"
        >
          {CLIP_ICON_RENDERERS[iconKey]()}
        </span>
      )}

      <span className="timeline-clip__body">
        <span className="timeline-clip__title-row">
          {showHeadline ? (
            <span className="timeline-clip__headline">{block.headline}</span>
          ) : null}

          {badge ? (
            <span
              data-clip-badge={badge.kind}
              className={`timeline-clip__badge timeline-clip__badge--${badge.kind}`}
            >
              {badge.showGlyph ? renderClipBadgeGlyph(badge.kind) : null}
              <span>{badge.label}</span>
            </span>
          ) : null}

          {showConcurrentBadge ? (
            <span
              data-clip-badge="concurrent"
              className="timeline-clip__badge timeline-clip__badge--concurrent"
            >
              <span>{concurrentBadgeLabel}</span>
            </span>
          ) : null}
        </span>

        {showCollapsedConcurrent ? renderPulseStrip(`timeline-clip-pulse-${block.blockId}`) : null}
      </span>

      <span className="timeline-clip__trim-ear" aria-hidden="true" />
    </button>
  );
}

export function TimelineNestedClip({
  block,
  leftPx,
  widthPx,
  childCount,
  expanded,
  theme,
  selected = false,
  previewed = false,
  spotlightActive = false,
  dimmed = false,
  reducedMotion = false,
  onToggleExpand,
  onSelectBlock,
  children,
}: TimelineNestedClipProps): ReactElement {
  const safeLeftPx = Number.isFinite(leftPx) ? leftPx : 0;
  const effectiveWidthPx = Math.max(48, Number.isFinite(widthPx) ? widthPx : 48);
  const roleTokens = ROLE_VISUAL_TOKENS[block.role];
  const iconKey = resolveClipIconKey(block);
  const resolvedChildCount =
    typeof childCount === 'number' && Number.isFinite(childCount) && childCount > 0
      ? Math.floor(childCount)
      : 0;
  const showCollapsedPulse = !expanded && resolvedChildCount > 0;

  const containerStyle: CSSProperties & Record<`--${string}`, string> = {
    left: `${safeLeftPx}px`,
    width: `${effectiveWidthPx}px`,
    '--timeline-clip-role-color': roleTokens.color,
    '--timeline-clip-grad-top': roleTokens.gradTop,
    '--timeline-clip-tint': roleTokens.tint,
    '--timeline-clip-glow': roleTokens.glow,
  };

  return (
    <div
      data-testid={`timeline-nested-clip-${block.blockId}`}
      data-block-id={block.blockId}
      data-role-id={block.role}
      data-expanded={expanded ? 'true' : 'false'}
      data-concurrent-collapsed={showCollapsedPulse ? 'true' : 'false'}
      data-selected={selected ? 'true' : 'false'}
      data-previewed={previewed ? 'true' : 'false'}
      data-spotlight={spotlightActive ? 'true' : 'false'}
      data-dimmed={dimmed ? 'true' : 'false'}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="timeline-nested-clip"
      style={containerStyle}
    >
      <div className="timeline-nested-clip__summary">
        <span
          className="timeline-clip__icon-chip"
          data-clip-icon={iconKey}
          aria-hidden="true"
        >
          {CLIP_ICON_RENDERERS[iconKey]()}
        </span>

        <button
          type="button"
          data-testid={`timeline-nested-select-${block.blockId}`}
          aria-pressed={Boolean(selected)}
          onClick={() => onSelectBlock?.(block.blockId)}
          className="timeline-nested-clip__select"
        >
          <span className="timeline-nested-clip__headline">{block.headline}</span>
          {showCollapsedPulse ? renderPulseStrip(`timeline-nested-pulse-${block.blockId}`) : null}
        </button>

        <button
          type="button"
          data-testid={`timeline-nested-expand-${block.blockId}`}
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${resolvedChildCount} nested clips in ${block.headline}`}
          onClick={() => onToggleExpand(block.blockId)}
          className="timeline-nested-clip__toggle"
        >
          <span>{`x${resolvedChildCount}`}</span>
          <svg
            width={10}
            height={10}
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
            focusable="false"
            className="pointer-events-none"
          >
            <path
              d={expanded ? 'M2.5 7.5L6 4L9.5 7.5' : 'M2.5 4.5L6 8L9.5 4.5'}
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {!expanded ? <span className="timeline-clip__trim-ear" aria-hidden="true" /> : null}
      </div>

      {expanded ? (
        <div
          data-testid={`timeline-nested-sublanes-${block.blockId}`}
          className="timeline-nested-clip__sublanes"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function TimelineIdleFoldBridge({
  foldGroupId,
  leftPx,
  durationMs,
  theme,
  heightPx,
  reducedMotion = false,
  variant = 'seam',
  revealed,
  timeRangeLabel,
  summaryLabel,
  hudStyle,
  externalHud = false,
  onRevealChange,
}: TimelineIdleFoldBridgeProps): ReactElement {
  const [localHoveredOrFocused, setLocalHoveredOrFocused] = React.useState(false);
  const [localPinned, setLocalPinned] = React.useState(false);
  const isRevealed = revealed ?? (localHoveredOrFocused || localPinned);

  const safeLeftPx = Number.isFinite(leftPx) ? leftPx : 0;
  const durationCaption = `+${formatDurationSummary(durationMs)}`;
  const foldAriaLabel = [
    `Idle Fold ${durationCaption}`,
    timeRangeLabel?.trim() || null,
    summaryLabel?.trim() || null,
  ]
    .filter(Boolean)
    .join(', ');

  if (variant === 'hud') {
    return (
      <div
        data-testid="timeline-idle-fold-hud"
        data-idle-fold-hud="true"
        data-fold-variant="hud"
        data-fold-group-id={foldGroupId}
        data-visible={isRevealed ? 'true' : 'false'}
        data-revealed={isRevealed ? 'true' : 'false'}
        data-theme={theme}
        data-reduced-motion={reducedMotion ? 'true' : 'false'}
        role="status"
        aria-live="polite"
        aria-hidden={!isRevealed}
        className="timeline-idle-fold__hud"
        style={hudStyle}
      >
        {renderFoldHudBody(durationCaption, timeRangeLabel, summaryLabel)}
      </div>
    );
  }

  const handlePointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
    if (event?.pointerType === 'touch') return;
    setLocalHoveredOrFocused(true);
    onRevealChange?.(foldGroupId, true, 'hover');
  };

  const handlePointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
    if (event?.pointerType === 'touch') return;
    setLocalHoveredOrFocused(false);
    onRevealChange?.(foldGroupId, revealed !== undefined ? false : localPinned, 'hover');
  };

  const handleFocus = () => {
    setLocalHoveredOrFocused(true);
    onRevealChange?.(foldGroupId, true, 'focus');
  };

  const handleBlur = () => {
    setLocalHoveredOrFocused(false);
    setLocalPinned(false);
    onRevealChange?.(foldGroupId, false, 'focus');
  };

  const handleTapClick = (event: MouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation?.();
    const nextPinned = revealed !== undefined ? !revealed : !localPinned;
    setLocalPinned(nextPinned);
    onRevealChange?.(foldGroupId, nextPinned, 'tap');
  };

  if (variant === 'ruler') {
    return (
      <button
        type="button"
        data-testid={`timeline-idle-fold-ruler-${foldGroupId}`}
        data-fold-group-id={foldGroupId}
        data-fold-variant="ruler"
        data-stealth="true"
        data-revealed={isRevealed ? 'true' : 'false'}
        data-theme={theme}
        data-reduced-motion={reducedMotion ? 'true' : 'false'}
        aria-label={foldAriaLabel}
        aria-expanded={isRevealed}
        onPointerDown={(event) => {
          event?.stopPropagation?.();
        }}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleTapClick}
        className="timeline-idle-fold timeline-idle-fold--ruler"
        style={{ left: `${safeLeftPx}px`, width: '24px' }}
      >
        <span className="timeline-idle-fold__ruler-notch" aria-hidden="true">
          {renderFoldChevronSvg(11)}
        </span>
      </button>
    );
  }

  const bridgeStyle: CSSProperties = {
    left: `${safeLeftPx}px`,
    width: '24px',
    height: typeof heightPx === 'number' && Number.isFinite(heightPx) ? `${heightPx}px` : '100%',
  };

  return (
    <button
      type="button"
      data-testid={`timeline-idle-fold-${foldGroupId}`}
      data-fold-group-id={foldGroupId}
      data-fold-variant="seam"
      data-stealth="true"
      data-revealed={isRevealed ? 'true' : 'false'}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-label={foldAriaLabel}
      aria-expanded={isRevealed}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onClick={handleTapClick}
      className="timeline-idle-fold"
      style={bridgeStyle}
    >
      <span className="timeline-idle-fold__veil" aria-hidden="true" />
      {!externalHud ? (
        <span
          data-testid={`timeline-idle-fold-hud-${foldGroupId}`}
          data-idle-fold-hud="true"
          data-visible={isRevealed ? 'true' : 'false'}
          aria-hidden={!isRevealed}
          className="timeline-idle-fold__hud timeline-idle-fold__hud--inline"
          style={hudStyle}
        >
          {renderFoldHudBody(durationCaption, timeRangeLabel, summaryLabel)}
        </span>
      ) : null}
    </button>
  );
}
