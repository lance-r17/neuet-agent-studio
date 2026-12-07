import React, {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ROLES_SPEC } from '../../engine/roles';
import type { DagTrackBlock, ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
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
}

type ClipBadgeKind = 'pass' | 'revise' | 'gate' | 'approved' | 'sealed';

function formatClipDuration(durationMs: number): string {
  const safeMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
  if (safeMs < 1000) {
    return `${Math.round(safeMs)}ms`;
  }
  if (safeMs < 60_000) {
    return `${(safeMs / 1000).toFixed(1)}s`;
  }
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  return `${mins}m ${String(remSec).padStart(2, '0')}s`;
}

function resolveClipBadge(block: DagTrackBlock): { kind: ClipBadgeKind; label: string } | null {
  if (block.verdict === 'PASS') {
    return { kind: 'pass', label: 'PASS' };
  }
  if (block.verdict === 'REVISE') {
    return { kind: 'revise', label: 'REVISE' };
  }
  if (block.eventType === 'hitl.requested') {
    return { kind: 'gate', label: 'NEEDS YOU' };
  }
  if (block.eventType === 'hitl.resolved') {
    return block.decision === 'revisions_requested'
      ? { kind: 'revise', label: 'REVISE' }
      : { kind: 'approved', label: 'APPROVED' };
  }
  if (block.eventType === 'output.archived') {
    return { kind: 'sealed', label: 'SEALED' };
  }
  return null;
}

function renderClipBadgeGlyph(kind: ClipBadgeKind, theme: ThemeId): ReactElement {
  if (kind === 'pass' || kind === 'approved') {
    return (
      <svg
        width={12}
        height={12}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="timeline-clip__badge-glyph"
      >
        <path
          d="M8 1.5L13.5 3.6V8C13.5 11.4 11 13.7 8 14.8C5 13.7 2.5 11.4 2.5 8V3.6L8 1.5Z"
          fill="currentColor"
          fillOpacity={0.18}
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <path
          d="M5.2 8.2L7.1 10.1L10.9 6.1"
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
        width={12}
        height={12}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="timeline-clip__badge-glyph"
      >
        <polygon
          points="8,2 14.5,13.5 1.5,13.5"
          fill="currentColor"
          fillOpacity={0.18}
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <line
          x1={8}
          y1={6}
          x2={8}
          y2={9.6}
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <circle cx={8} cy={11.6} r={0.9} fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'gate') {
    return (
      <VectorIconSvg
        icon="proto_hitl"
        size={12}
        theme={theme}
        className="pointer-events-none"
      />
    );
  }
  return (
    <VectorIconSvg
      icon="ui_status_done"
      size={12}
      theme={theme}
      className="pointer-events-none"
    />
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
  const badge = resolveClipBadge(block);
  const durationLabel = formatClipDuration(block.durationMs);

  const clipAriaLabel = [
    `${roleSpec.name}: ${block.headline}`,
    badge ? badge.label : null,
    effectiveIsMilestone ? 'milestone' : durationLabel,
  ]
    .filter(Boolean)
    .join(', ');

  const clipStyle = {
    left: `${safeLeftPx}px`,
    width: `${effectiveWidthPx}px`,
    minWidth: effectiveIsMilestone ? '20px' : undefined,
    '--timeline-clip-role-color': roleSpec.color,
    '--timeline-lane-index': String(resolvedLaneIndex),
  } as CSSProperties;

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

  return (
    <button
      type="button"
      data-testid={`timeline-clip-${block.blockId}`}
      data-block-id={block.blockId}
      data-clip-milestone={effectiveIsMilestone ? 'true' : 'false'}
      data-lane-index={String(resolvedLaneIndex)}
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
            width={16}
            height={16}
            viewBox="0 0 20 20"
            fill="none"
            data-milestone-diamond="true"
            className="timeline-clip__diamond"
          >
            <polygon
              points="10,2 18,10 10,18 2,10"
              fill={roleSpec.color}
              fillOpacity={0.28}
              stroke={roleSpec.color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ) : null}

      {!effectiveIsMilestone || effectiveWidthPx >= 72 ? (
        <span className="timeline-clip__headline">{block.headline}</span>
      ) : null}

      {badge ? (
        <span
          data-clip-badge={badge.kind}
          className={`timeline-clip__badge timeline-clip__badge--${badge.kind}`}
        >
          {renderClipBadgeGlyph(badge.kind, theme)}
          <span>{badge.label}</span>
        </span>
      ) : null}

      {!effectiveIsMilestone && !badge && effectiveWidthPx >= 88 ? (
        <span className="timeline-clip__duration">{durationLabel}</span>
      ) : null}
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
  const roleSpec = ROLES_SPEC[block.role];
  const resolvedChildCount =
    typeof childCount === 'number' && Number.isFinite(childCount) && childCount > 0
      ? Math.floor(childCount)
      : 0;

  const containerStyle = {
    left: `${safeLeftPx}px`,
    width: `${effectiveWidthPx}px`,
    '--timeline-clip-role-color': roleSpec.color,
  } as CSSProperties;

  return (
    <div
      data-testid={`timeline-nested-clip-${block.blockId}`}
      data-block-id={block.blockId}
      data-expanded={expanded ? 'true' : 'false'}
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
        <button
          type="button"
          data-testid={`timeline-nested-select-${block.blockId}`}
          aria-pressed={Boolean(selected)}
          onClick={() => onSelectBlock?.(block.blockId)}
          className="timeline-nested-clip__select"
        >
          <span className="timeline-nested-clip__headline">{block.headline}</span>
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
          <VectorIconSvg
            icon={expanded ? 'ui_chevron_up' : 'ui_chevron_down'}
            size={12}
            theme={theme}
            className="pointer-events-none"
          />
        </button>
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
}: TimelineIdleFoldBridgeProps): ReactElement {
  const safeLeftPx = Number.isFinite(leftPx) ? leftPx : 0;
  const durationCaption = `+${formatClipDuration(durationMs)}`;
  const bridgeStyle: CSSProperties = {
    left: `${safeLeftPx}px`,
    width: '24px',
    height: typeof heightPx === 'number' && Number.isFinite(heightPx) ? `${heightPx}px` : '100%',
  };

  return (
    <div
      data-testid={`timeline-idle-fold-${foldGroupId}`}
      data-fold-group-id={foldGroupId}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      role="separator"
      aria-orientation="vertical"
      aria-label={`Idle Fold ${durationCaption}`}
      className="timeline-idle-fold"
      style={bridgeStyle}
    >
      <div className="timeline-idle-fold__hatch" aria-hidden="true" />
      <div className="timeline-idle-fold__badge">
        <span className="timeline-idle-fold__label">Idle Fold</span>
        <span className="timeline-idle-fold__duration">{durationCaption}</span>
      </div>
    </div>
  );
}
