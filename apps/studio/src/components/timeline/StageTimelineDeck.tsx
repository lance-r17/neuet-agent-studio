import type {
  ChangeEvent,
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
} from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AGENT_ROSTER } from '../../engine/catalog';
import { mapAxisPxToSimMs, mapSimMsToAxisPx } from '../../engine/choreography';
import { ROLES_SPEC } from '../../engine/roles';
import {
  REAL_EPOCH_FLOOR_MS,
  formatDurationSummary,
  formatElapsedClock,
  formatUtcDateBadge,
  formatWallClockHhMm,
  formatWallClockHhMmSs,
} from '../../engine/timelineFormatting';
import type {
  AgentId,
  BlockLogEntry,
  DagCausalEdge,
  DagTrackBlock,
  ReplayMode,
  ReplaySessionState,
  RoleId,
  StudioThread,
  ThemeId,
} from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import { BlockLogPanel, type BlockLogFilterId } from './BlockLogPanel';
import { TimelineCausalOverlay, type TimelineCausalAnchor } from './TimelineCausalOverlay';
import {
  TimelineClip,
  TimelineIdleFoldBridge,
  TimelineNestedClip,
  type TimelineInteractionMode,
} from './TimelineClip';
import {
  TIMELINE_RAIL_PRESET_METRICS,
  TimelineTrackRail,
  type TimelineRailPreset,
  type TimelineTrackRailRow,
} from './TimelineTrackRail';
import { usePaneSplitter } from './usePaneSplitter';
import './timelineLayout.css';

export type StageTimelineLayoutMode =
  | 'horizontal_split'
  | 'vertical_split'
  | 'mobile_half'
  | 'mobile_full'
  | 'mobile_landscape_right';

export type TimelineAxisZoomLevel = 1 | 2 | 4;

export interface StageTimelineDeckProps {
  theme: ThemeId;
  thread: StudioThread | null;
  replaySession: ReplaySessionState | null;
  railPreset: TimelineRailPreset;
  interactionMode: TimelineInteractionMode;
  layoutMode: StageTimelineLayoutMode;
  reducedMotion?: boolean;
  logsFolded?: boolean;
  onToggleLogsFolded?: () => void;
  threadViewOpen?: boolean;
  onToggleThreadView?: (open: boolean) => void;
  threadPanelSlot?: ReactNode;
  onSelectDagBlock: (blockId: string) => void;
  onSetPlayheadSimMs: (ms: number) => void;
  onSeekLegacyReplay?: (progress: number) => void;
  onSetReplayMode?: (mode: ReplayMode) => void;
  onOpenMobileFullLogs?: () => void;
  splitRatioPct?: number;
  onSplitRatioChange?: (pct: number) => void;
  upperHeightPx?: number;
  onUpperHeightChange?: (px: number) => void;
  maxUpperHeightPx?: number;
}

type TimelineLinksMode = 'off' | 'focus' | 'all';

const AXIS_ZOOM_OPTIONS: ReadonlyArray<{ value: TimelineAxisZoomLevel; label: string; testId: string }> = [
  { value: 1, label: 'Fit', testId: 'timeline-zoom-fit' },
  { value: 2, label: '2x', testId: 'timeline-zoom-2x' },
  { value: 4, label: '4x', testId: 'timeline-zoom-4x' },
];

const LINKS_MODE_OPTIONS: ReadonlyArray<{ id: TimelineLinksMode; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'focus', label: 'Focus' },
  { id: 'all', label: 'All' },
];

const REPLAY_MODE_OPTIONS: ReadonlyArray<{ id: ReplayMode; label: string }> = [
  { id: 'flow', label: 'Flow ->' },
  { id: 'single', label: '1-Card' },
  { id: 'loop', label: 'Loop' },
];

const ROLE_TRACK_TOKENS: Record<RoleId, { readonly color: string; readonly tint: string; readonly glow: string }> = {
  orchestrator: {
    color: '#2563eb',
    tint: 'rgba(37, 99, 235, 0.14)',
    glow: 'rgba(37, 99, 235, 0.24)',
  },
  strategist: {
    color: '#0891b2',
    tint: 'rgba(8, 145, 178, 0.14)',
    glow: 'rgba(8, 145, 178, 0.22)',
  },
  creator: {
    color: '#db2777',
    tint: 'rgba(219, 39, 119, 0.14)',
    glow: 'rgba(219, 39, 119, 0.22)',
  },
  builder: {
    color: '#10b981',
    tint: 'rgba(16, 185, 129, 0.14)',
    glow: 'rgba(16, 185, 129, 0.22)',
  },
  auditor: {
    color: '#d97706',
    tint: 'rgba(217, 119, 6, 0.15)',
    glow: 'rgba(217, 119, 6, 0.24)',
  },
};

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Synchronizes `--nle-scroll-top` on `.timeline-deck__nle-body` with its clamped `scrollTop`.
 */
export function syncNleBodyScrollTop(bodyEl: HTMLElement | null): number {
  if (!bodyEl) return 0;
  const maxScroll = Math.max(0, bodyEl.scrollHeight - bodyEl.clientHeight);
  if (maxScroll <= 0) {
    if (bodyEl.scrollTop !== 0) {
      bodyEl.scrollTop = 0;
    }
    bodyEl.style.setProperty('--nle-scroll-top', '0px');
    return 0;
  }
  const clampedTop = Math.max(0, Math.min(maxScroll, bodyEl.scrollTop));
  bodyEl.style.setProperty('--nle-scroll-top', `${clampedTop}px`);
  return clampedTop;
}

/**
 * Attaches persistent passive native `scroll` and multi-target `ResizeObserver` listeners
 * (outer scroll container plus inner rail/grid content) so `--nle-scroll-top` stays synced.
 */
export function bindNleScrollSync(bodyEl: HTMLElement, onSync: () => void): () => void {
  onSync();
  bodyEl.addEventListener('scroll', onSync, { passive: true });
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      onSync();
    });
    ro.observe(bodyEl);
    const railEl = bodyEl.querySelector('.timeline-deck__rail-col');
    if (railEl) {
      ro.observe(railEl);
    }
    const gridEl = bodyEl.querySelector('.timeline-deck__track-grid');
    if (gridEl) {
      ro.observe(gridEl);
    }
  }
  return () => {
    bodyEl.removeEventListener('scroll', onSync);
    ro?.disconnect();
  };
}

function computeLeafIntervalUnionMs(
  blocks: ReadonlyArray<DagTrackBlock>,
  fallbackSimStartMs: number,
): number {
  const intervals: Array<[number, number]> = [];
  for (const block of blocks) {
    if (block.isContainer) continue;
    const rawStart = Date.parse(block.startedAt);
    const rawEnd = Date.parse(block.endedAt);
    let startMs = Number.isFinite(rawStart) ? rawStart : NaN;
    let endMs = Number.isFinite(rawEnd) ? rawEnd : NaN;
    if (!Number.isFinite(startMs) && Number.isFinite(endMs) && Number.isFinite(block.durationMs)) {
      startMs = endMs - Math.max(0, block.durationMs);
    } else if (Number.isFinite(startMs) && (!Number.isFinite(endMs) || endMs < startMs)) {
      endMs = Number.isFinite(block.durationMs) ? startMs + Math.max(0, block.durationMs) : NaN;
    } else if (
      !Number.isFinite(startMs) &&
      !Number.isFinite(endMs) &&
      Number.isFinite(block.durationMs) &&
      block.durationMs > 0
    ) {
      startMs = fallbackSimStartMs;
      endMs = fallbackSimStartMs + block.durationMs;
    }
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      intervals.push([startMs, endMs]);
    }
  }
  if (intervals.length === 0) return 0;
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let mergedActiveMs = 0;
  let curStart = intervals[0][0];
  let curEnd = intervals[0][1];
  for (let i = 1; i < intervals.length; i += 1) {
    const [nextStart, nextEnd] = intervals[i];
    if (nextStart <= curEnd) {
      if (nextEnd > curEnd) {
        curEnd = nextEnd;
      }
    } else {
      mergedActiveMs += curEnd - curStart;
      curStart = nextStart;
      curEnd = nextEnd;
    }
  }
  mergedActiveMs += curEnd - curStart;
  return mergedActiveMs;
}

function resolveBlockEndMs(block: DagTrackBlock, fallbackSimEndMs: number): number {
  const start = Date.parse(block.startedAt);
  const end = Date.parse(block.endedAt);
  if (Number.isFinite(end) && (!Number.isFinite(start) || end >= start)) {
    return end;
  }
  if (Number.isFinite(start)) {
    return start + Math.max(0, block.durationMs);
  }
  return fallbackSimEndMs;
}

function resolveBlockStartMs(block: DagTrackBlock, fallbackSimStartMs: number): number {
  const start = Date.parse(block.startedAt);
  return Number.isFinite(start) ? start : fallbackSimStartMs;
}

function computeTrackRowHeight(
  minRowHeightPx: number,
  maxSubLanes: number,
  expanded: boolean,
): number {
  if (!expanded || maxSubLanes <= 1) {
    return minRowHeightPx;
  }
  return Math.max(minRowHeightPx, 40 + (maxSubLanes - 1) * 32);
}

const PLAYHEAD_CAP_WIDTH_PX = 9;
const PLAYHEAD_CAP_HALF_PX = PLAYHEAD_CAP_WIDTH_PX / 2;
const PLAYHEAD_LINE_HALF_PX = 1;
const RULER_EDGE_INSET_PX = 4;
const RULER_MIN_EDGE_PX = 2;
const RULER_CAP_CLEARANCE_PX = 4;
const RULER_TICK_GAP_PX = 6;

type RulerTickAnchor = 'left' | 'right' | 'center';

interface RawRulerTick {
  readonly key: string;
  readonly ratio: number;
  readonly edge?: 'start' | 'end';
  readonly label: string;
}

interface PlacedRulerTick {
  readonly key: string;
  readonly edge?: 'start' | 'end';
  readonly label: string;
  readonly anchor: RulerTickAnchor;
  readonly leftPx?: number;
  readonly rightPx?: number;
}

interface RulerLayoutResult {
  readonly capCenterPx: number;
  readonly lineCenterPx: number;
  readonly stemOffsetPx: number;
  readonly ticks: ReadonlyArray<PlacedRulerTick>;
}

function formatCssPx(value: number): string {
  const rounded = Number(value.toFixed(2));
  return `${Math.abs(rounded) < 0.005 ? 0 : rounded}px`;
}

function estimateRulerTickWidthPx(label: string): number {
  return Math.ceil(label.length * 6.2) + 14;
}

function computeRulerLayout(
  axisWidthPx: number,
  rawPlayheadX: number,
  rawTicks: ReadonlyArray<RawRulerTick>,
): RulerLayoutResult {
  const safeW = Math.max(0, axisWidthPx);
  const clampedX = Math.max(0, Math.min(safeW, rawPlayheadX));

  const capCenterPx =
    safeW >= PLAYHEAD_CAP_WIDTH_PX
      ? Math.min(
          Math.max(PLAYHEAD_CAP_HALF_PX, clampedX),
          Math.max(PLAYHEAD_CAP_HALF_PX, safeW - PLAYHEAD_CAP_HALF_PX),
        )
      : safeW / 2;
  const capLeftPx = capCenterPx - PLAYHEAD_CAP_HALF_PX;
  const capRightPx = capCenterPx + PLAYHEAD_CAP_HALF_PX;

  const lineCenterPx =
    safeW >= PLAYHEAD_LINE_HALF_PX * 2
      ? Math.min(
          Math.max(PLAYHEAD_LINE_HALF_PX, clampedX),
          Math.max(PLAYHEAD_LINE_HALF_PX, safeW - PLAYHEAD_LINE_HALF_PX),
        )
      : safeW / 2;
  const stemOffsetPx = lineCenterPx - capCenterPx;

  const avoidLeftPx = capLeftPx - RULER_CAP_CLEARANCE_PX;
  const avoidRightPx = capRightPx + RULER_CAP_CLEARANCE_PX;
  const overlapsAvoid = (l: number, r: number) => r > avoidLeftPx && l < avoidRightPx;
  const insideBounds = (l: number, r: number) =>
    l >= RULER_MIN_EDGE_PX && r <= safeW - RULER_MIN_EDGE_PX;

  const placedByIndex = new Map<number, PlacedRulerTick>();
  const occupied: Array<[number, number]> = [];

  if (rawTicks.length > 0) {
    const startTick = rawTicks[0];
    const startW = estimateRulerTickWidthPx(startTick.label);
    const defStartLeft = RULER_EDGE_INSET_PX;
    const defStartRight = defStartLeft + startW;
    if (!overlapsAvoid(defStartLeft, defStartRight) && insideBounds(defStartLeft, defStartRight)) {
      placedByIndex.set(0, {
        key: startTick.key,
        edge: startTick.edge,
        label: startTick.label,
        anchor: 'left',
        leftPx: defStartLeft,
      });
      occupied.push([defStartLeft, defStartRight]);
    } else if (
      avoidLeftPx - startW >= RULER_MIN_EDGE_PX &&
      avoidLeftPx <= safeW - RULER_MIN_EDGE_PX
    ) {
      placedByIndex.set(0, {
        key: startTick.key,
        edge: startTick.edge,
        label: startTick.label,
        anchor: 'right',
        rightPx: safeW - avoidLeftPx,
      });
      occupied.push([avoidLeftPx - startW, avoidLeftPx]);
    } else {
      const nudgedLeft = Math.max(
        RULER_MIN_EDGE_PX,
        Math.min(avoidRightPx, Math.max(RULER_MIN_EDGE_PX, safeW - RULER_MIN_EDGE_PX - startW)),
      );
      placedByIndex.set(0, {
        key: startTick.key,
        edge: startTick.edge,
        label: startTick.label,
        anchor: 'left',
        leftPx: nudgedLeft,
      });
      occupied.push([nudgedLeft, nudgedLeft + startW]);
    }
  }

  if (rawTicks.length > 1) {
    const endIdx = rawTicks.length - 1;
    const endTick = rawTicks[endIdx];
    const endW = estimateRulerTickWidthPx(endTick.label);
    const defEndRight = safeW - RULER_EDGE_INSET_PX;
    const defEndLeft = defEndRight - endW;
    if (!overlapsAvoid(defEndLeft, defEndRight) && insideBounds(defEndLeft, defEndRight)) {
      placedByIndex.set(endIdx, {
        key: endTick.key,
        edge: endTick.edge,
        label: endTick.label,
        anchor: 'right',
        rightPx: RULER_EDGE_INSET_PX,
      });
      occupied.push([defEndLeft, defEndRight]);
    } else if (
      avoidRightPx >= RULER_MIN_EDGE_PX &&
      avoidRightPx + endW <= safeW - RULER_MIN_EDGE_PX
    ) {
      placedByIndex.set(endIdx, {
        key: endTick.key,
        edge: endTick.edge,
        label: endTick.label,
        anchor: 'left',
        leftPx: avoidRightPx,
      });
      occupied.push([avoidRightPx, avoidRightPx + endW]);
    } else {
      const nudgedRightEdge = Math.min(
        safeW - RULER_MIN_EDGE_PX,
        Math.max(RULER_MIN_EDGE_PX + endW, avoidLeftPx),
      );
      placedByIndex.set(endIdx, {
        key: endTick.key,
        edge: endTick.edge,
        label: endTick.label,
        anchor: 'right',
        rightPx: safeW - nudgedRightEdge,
      });
      occupied.push([nudgedRightEdge - endW, nudgedRightEdge]);
    }
  }

  const fitsAll = (l: number, r: number) =>
    insideBounds(l, r) &&
    !overlapsAvoid(l, r) &&
    occupied.every(([occL, occR]) => r + RULER_TICK_GAP_PX <= occL || l >= occR + RULER_TICK_GAP_PX);

  for (let i = 1; i < rawTicks.length - 1; i += 1) {
    const tick = rawTicks[i];
    const targetPx = tick.ratio * safeW;
    const estW = estimateRulerTickWidthPx(tick.label);
    const defLeft = targetPx - estW / 2;
    const defRight = targetPx + estW / 2;
    if (fitsAll(defLeft, defRight)) {
      placedByIndex.set(i, {
        key: tick.key,
        edge: tick.edge,
        label: tick.label,
        anchor: 'center',
        leftPx: targetPx,
      });
      occupied.push([defLeft, defRight]);
    } else if (overlapsAvoid(defLeft, defRight)) {
      const leftCandL = avoidLeftPx - estW;
      const leftCandR = avoidLeftPx;
      const rightCandL = avoidRightPx;
      const rightCandR = avoidRightPx + estW;
      const candidates: Array<{ l: number; r: number; tick: PlacedRulerTick }> = [];
      if (fitsAll(rightCandL, rightCandR)) {
        candidates.push({
          l: rightCandL,
          r: rightCandR,
          tick: {
            key: tick.key,
            edge: tick.edge,
            label: tick.label,
            anchor: 'left',
            leftPx: rightCandL,
          },
        });
      }
      if (fitsAll(leftCandL, leftCandR)) {
        candidates.push({
          l: leftCandL,
          r: leftCandR,
          tick: {
            key: tick.key,
            edge: tick.edge,
            label: tick.label,
            anchor: 'right',
            rightPx: safeW - leftCandR,
          },
        });
      }
      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          const distA = Math.abs((a.l + a.r) / 2 - targetPx);
          const distB = Math.abs((b.l + b.r) / 2 - targetPx);
          return distA - distB;
        });
        const chosen = candidates[0];
        placedByIndex.set(i, chosen.tick);
        occupied.push([chosen.l, chosen.r]);
      }
    }
  }

  const ticks: PlacedRulerTick[] = [];
  for (let i = 0; i < rawTicks.length; i += 1) {
    const placed = placedByIndex.get(i);
    if (placed) {
      ticks.push(placed);
    }
  }

  return {
    capCenterPx,
    lineCenterPx,
    stemOffsetPx,
    ticks,
  };
}

export function StageTimelineDeck({
  theme,
  thread,
  replaySession,
  railPreset,
  interactionMode,
  layoutMode,
  reducedMotion = false,
  logsFolded = false,
  onToggleLogsFolded,
  threadViewOpen = false,
  onToggleThreadView,
  threadPanelSlot,
  onSelectDagBlock,
  onSetPlayheadSimMs,
  onSeekLegacyReplay,
  onSetReplayMode,
  onOpenMobileFullLogs,
  splitRatioPct = 62,
  onSplitRatioChange,
  upperHeightPx = 276,
  onUpperHeightChange,
  maxUpperHeightPx = 420,
}: StageTimelineDeckProps): ReactElement {
  const activeDag = thread?.dag && thread.dag.blocks.length > 0 ? thread.dag : null;
  const threadKey = thread?.threadId ?? 'empty';
  const timelineIdKey = activeDag?.timelineId ?? 'no-dag';
  const activeSessionSameThread =
    replaySession && (!thread || replaySession.threadId === thread.threadId)
      ? replaySession
      : null;

  const storeSelectedBlockId = activeSessionSameThread?.selectedDagBlockId ?? null;
  const playheadSimMs =
    activeSessionSameThread?.playheadSimMs ??
    (activeDag ? activeDag.timeMap.simStartMs : 0);

  const baseDagData = useMemo(() => {
    if (!activeDag || !thread) {
      const castOrder: AgentId[] = [];
      return {
        castOrder,
        blocksByAgent: new Map<AgentId, DagTrackBlock[]>(),
        childrenByContainer: new Map<string, DagTrackBlock[]>(),
        blockById: new Map<string, DagTrackBlock>(),
      };
    }

    const castOrder: AgentId[] = [];
    const seenCast = new Set<AgentId>();
    for (const id of thread.participantAgentIds) {
      if (!seenCast.has(id)) {
        seenCast.add(id);
        castOrder.push(id);
      }
    }
    for (const b of activeDag.blocks) {
      if (!seenCast.has(b.trackAgentId)) {
        seenCast.add(b.trackAgentId);
        castOrder.push(b.trackAgentId);
      }
    }

    const blocksByAgent = new Map<AgentId, DagTrackBlock[]>();
    const childrenByContainer = new Map<string, DagTrackBlock[]>();
    const blockById = new Map<string, DagTrackBlock>();
    for (const id of castOrder) {
      blocksByAgent.set(id, []);
    }

    for (const b of activeDag.blocks) {
      blockById.set(b.blockId, b);
      if (b.parentContainerBlockId) {
        const list = childrenByContainer.get(b.parentContainerBlockId);
        if (list) list.push(b);
        else childrenByContainer.set(b.parentContainerBlockId, [b]);
      }
      const list = blocksByAgent.get(b.trackAgentId);
      if (list) list.push(b);
      else blocksByAgent.set(b.trackAgentId, [b]);
    }

    return {
      castOrder,
      blocksByAgent,
      childrenByContainer,
      blockById,
    };
  }, [activeDag, thread]);

  const defaultTrackAgentId: AgentId | null = baseDagData.castOrder.includes('ara')
    ? 'ara'
    : (baseDagData.castOrder[0] ?? null);

  const [axisZoom, setAxisZoom] = useState<TimelineAxisZoomLevel>(1);
  const [linkMode, setLinkMode] = useState<TimelineLinksMode>('focus');
  const [expandedTracks, setExpandedTracks] = useState<Set<AgentId>>(() => new Set());
  const [expandedContainers, setExpandedContainers] = useState<Set<string>>(() => new Set());
  const [previewBlockId, setPreviewBlockId] = useState<string | null>(null);
  const [selectedTrackAgentId, setSelectedTrackAgentId] = useState<AgentId | null>(
    defaultTrackAgentId,
  );
  const [drilledClipId, setDrilledClipId] = useState<string | null>(null);
  const [hoveredFoldId, setHoveredFoldId] = useState<string | null>(null);
  const [focusedFoldId, setFocusedFoldId] = useState<string | null>(null);
  const [pinnedFoldId, setPinnedFoldId] = useState<string | null>(null);
  const [lastHudFoldId, setLastHudFoldId] = useState<string | null>(null);
  const [autoFollowPlayhead, setAutoFollowPlayhead] = useState<boolean>(true);
  const [activeLogFilter, setActiveLogFilter] = useState<BlockLogFilterId>('all');
  const [scrollerViewportW, setScrollerViewportW] = useState<number>(
    layoutMode === 'horizontal_split' ? 540 : 300,
  );

  const deckRootRef = useRef<HTMLDivElement | null>(null);
  const nlePaneRef = useRef<HTMLDivElement | null>(null);
  const nleBodyRef = useRef<HTMLDivElement | null>(null);
  const nleObserverBindingRef = useRef<{
    bodyEl: HTMLDivElement;
    railEl: Element | null;
    gridEl: Element | null;
    cleanup: () => void;
  } | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const programmaticScrollRef = useRef(false);
  const lastScrollLeftRef = useRef<number>(0);
  const rulerScrubbingRef = useRef(false);
  const pendingScrollLeftRef = useRef<number | null>(null);
  const dragSplitPctRef = useRef<number | null>(null);
  const scrollbarReserveRef = useRef<number>(0);
  const activeFoldIdRef = useRef<string | null>(null);
  const activeFoldPreferRulerRef = useRef<boolean>(false);
  const foldHudRafRef = useRef<number | null>(null);
  const prevStoreSelectedBlockIdRef = useRef<string | null>(storeSelectedBlockId);
  const prevReplayActiveRef = useRef<boolean>(Boolean(activeSessionSameThread));
  const latestResetContextRef = useRef({ defaultTrackAgentId, storeSelectedBlockId, activeSessionSameThread });
  latestResetContextRef.current = { defaultTrackAgentId, storeSelectedBlockId, activeSessionSameThread };

  const effectiveSelectedClipId = useMemo(() => {
    if (!drilledClipId) return null;
    const found = baseDagData.blockById.get(drilledClipId);
    return found && !found.isContainer ? found.blockId : null;
  }, [baseDagData.blockById, drilledClipId]);

  const effectiveSelectedTrackAgentId: AgentId | null = useMemo(() => {
    if (effectiveSelectedClipId) {
      const clipBlock = baseDagData.blockById.get(effectiveSelectedClipId);
      if (clipBlock) return clipBlock.trackAgentId;
    }
    if (selectedTrackAgentId && baseDagData.castOrder.includes(selectedTrackAgentId)) {
      return selectedTrackAgentId;
    }
    return defaultTrackAgentId;
  }, [
    baseDagData.blockById,
    baseDagData.castOrder,
    defaultTrackAgentId,
    effectiveSelectedClipId,
    selectedTrackAgentId,
  ]);

  useEffect(() => {
    const resetCtx = latestResetContextRef.current;
    setExpandedTracks(new Set());
    setExpandedContainers(new Set());
    setPreviewBlockId(null);
    setSelectedTrackAgentId(resetCtx.defaultTrackAgentId);
    setDrilledClipId(null);
    setHoveredFoldId(null);
    setFocusedFoldId(null);
    setPinnedFoldId(null);
    setLastHudFoldId(null);
    setAutoFollowPlayhead(true);
    setActiveLogFilter('all');
    activeFoldPreferRulerRef.current = false;
    lastScrollLeftRef.current = 0;
    if (nleBodyRef.current) {
      nleBodyRef.current.scrollTop = 0;
      nleBodyRef.current.style.setProperty('--nle-scroll-top', '0px');
    }
    prevStoreSelectedBlockIdRef.current = resetCtx.storeSelectedBlockId;
    prevReplayActiveRef.current = Boolean(resetCtx.activeSessionSameThread);
  }, [threadKey, timelineIdKey]);

  useEffect(() => {
    const isReplayActive = Boolean(activeSessionSameThread);
    const replayJustStarted = isReplayActive && !prevReplayActiveRef.current;
    prevReplayActiveRef.current = isReplayActive;
    if (replayJustStarted) {
      setDrilledClipId(null);
      setSelectedTrackAgentId(defaultTrackAgentId);
      setPreviewBlockId(null);
      prevStoreSelectedBlockIdRef.current = storeSelectedBlockId;
      return;
    }

    if (storeSelectedBlockId !== prevStoreSelectedBlockIdRef.current) {
      prevStoreSelectedBlockIdRef.current = storeSelectedBlockId;
      if (drilledClipId !== null && storeSelectedBlockId) {
        const nextBlock = baseDagData.blockById.get(storeSelectedBlockId);
        if (nextBlock && !nextBlock.isContainer) {
          setDrilledClipId(nextBlock.blockId);
          setSelectedTrackAgentId(nextBlock.trackAgentId);
        }
      }
    }
  }, [
    activeSessionSameThread,
    baseDagData.blockById,
    defaultTrackAgentId,
    drilledClipId,
    storeSelectedBlockId,
  ]);

  useEffect(() => {
    setActiveLogFilter('all');
  }, [effectiveSelectedClipId, effectiveSelectedTrackAgentId]);

  useIsomorphicLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const syncWidth = () => {
      if (dragSplitPctRef.current !== null) return;
      if (el.clientWidth > 0) {
        setScrollerViewportW((prev) => (prev === el.clientWidth ? prev : el.clientWidth));
      }
    };
    syncWidth();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(syncWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [activeDag?.timelineId, layoutMode, logsFolded]);

  const railMetrics = TIMELINE_RAIL_PRESET_METRICS[railPreset];

  const trackData = useMemo(() => {
    if (!activeDag || !thread) {
      const rows: TimelineTrackRailRow[] = [];
      return { rows, blocksByAgent: baseDagData.blocksByAgent, childrenByContainer: baseDagData.childrenByContainer, rowTopByAgent: new Map<AgentId, number>(), rowHeightByAgent: new Map<AgentId, number>(), totalHeightPx: railMetrics.minRowHeightPx };
    }

    const rows: TimelineTrackRailRow[] = [];
    const rowTopByAgent = new Map<AgentId, number>();
    const rowHeightByAgent = new Map<AgentId, number>();
    let yCursor = 0;

    for (const agentId of baseDagData.castOrder) {
      const agentBlocks = baseDagData.blocksByAgent.get(agentId) ?? [];
      const nonContainerBlocks = agentBlocks.filter((b) => !b.isContainer);
      const maxLane = nonContainerBlocks.reduce(
        (maxVal, b) => Math.max(maxVal, b.laneIndex ?? 0),
        0,
      );
      const containerChildMax = agentBlocks.reduce((maxVal, b) => {
        if (!b.isContainer) return maxVal;
        const cnt = baseDagData.childrenByContainer.get(b.blockId)?.length ?? 0;
        return Math.max(maxVal, cnt);
      }, 0);
      const overlapCount = Math.max(maxLane + 1, containerChildMax);
      const isExpanded =
        expandedTracks.has(agentId) ||
        agentBlocks.some((b) => b.isContainer && expandedContainers.has(b.blockId));

      const rowHeightPx = computeTrackRowHeight(
        railMetrics.minRowHeightPx,
        overlapCount,
        isExpanded,
      );

      const firstBlock = agentBlocks[0];
      const loadoutRole: RoleId =
        thread.participantLoadouts[agentId]?.role ?? firstBlock?.role ?? 'builder';
      const roleSpec = ROLES_SPEC[loadoutRole];
      const roleTokens = ROLE_TRACK_TOKENS[loadoutRole];
      const meta = AGENT_ROSTER[agentId];

      rows.push({
        agentId,
        agentName: meta?.name ?? agentId,
        roleId: loadoutRole,
        roleLabel: roleSpec.name,
        roleColor: roleTokens.color,
        blockCount: nonContainerBlocks.length || agentBlocks.length,
        overlapCount,
        expanded: isExpanded,
        selected: effectiveSelectedTrackAgentId === agentId,
        rowHeightPx,
      });

      rowTopByAgent.set(agentId, yCursor);
      rowHeightByAgent.set(agentId, rowHeightPx);
      yCursor += rowHeightPx;
    }

    return {
      rows,
      blocksByAgent: baseDagData.blocksByAgent,
      childrenByContainer: baseDagData.childrenByContainer,
      rowTopByAgent,
      rowHeightByAgent,
      totalHeightPx: Math.max(railMetrics.minRowHeightPx, yCursor),
    };
  }, [
    activeDag,
    baseDagData,
    effectiveSelectedTrackAgentId,
    expandedContainers,
    expandedTracks,
    railMetrics.minRowHeightPx,
    thread,
  ]);

  const timeMap = activeDag?.timeMap ?? null;
  const baseFitScale = useMemo(() => {
    if (!timeMap || timeMap.totalAxisPx <= 0) return 1;
    return Math.max(0.25, scrollerViewportW / timeMap.totalAxisPx);
  }, [scrollerViewportW, timeMap]);

  const axisScale = baseFitScale * axisZoom;
  const canvasWidthPx = timeMap
    ? Math.max(scrollerViewportW, Math.round(timeMap.totalAxisPx * axisScale))
    : scrollerViewportW;

  const toScaledX = useCallback(
    (simMs: number): number => {
      if (!timeMap) return 0;
      return Math.round(mapSimMsToAxisPx(timeMap, simMs) * axisScale);
    },
    [axisScale, timeMap],
  );

  const fromScaledX = useCallback(
    (px: number): number => {
      if (!timeMap) return 0;
      return mapAxisPxToSimMs(timeMap, px / Math.max(0.01, axisScale));
    },
    [axisScale, timeMap],
  );

  const playheadX = toScaledX(playheadSimMs);

  // Restore scrollLeft synchronously after track sub-lane expansion so scroll never jumps
  useEffect(() => {
    if (pendingScrollLeftRef.current !== null && scrollerRef.current) {
      programmaticScrollRef.current = true;
      scrollerRef.current.scrollLeft = pendingScrollLeftRef.current;
      lastScrollLeftRef.current = scrollerRef.current.scrollLeft;
      pendingScrollLeftRef.current = null;
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
    }
  }, [expandedTracks, expandedContainers]);

  // Auto-follow playhead while playback advances unless paused by operator pan
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !autoFollowPlayhead || !timeMap) return;
    if (el.scrollWidth <= el.clientWidth + 2) return;
    const viewLeft = el.scrollLeft;
    const viewRight = viewLeft + el.clientWidth;
    if (playheadX < viewLeft + 24 || playheadX > viewRight - 36) {
      programmaticScrollRef.current = true;
      el.scrollLeft = Math.max(0, Math.round(playheadX - el.clientWidth * 0.45));
      lastScrollLeftRef.current = el.scrollLeft;
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
    }
  }, [autoFollowPlayhead, playheadX, timeMap]);

  const handleRecenter = useCallback(() => {
    setAutoFollowPlayhead(true);
    const el = scrollerRef.current;
    if (!el) return;
    programmaticScrollRef.current = true;
    el.scrollLeft = Math.max(0, Math.round(playheadX - el.clientWidth * 0.45));
    lastScrollLeftRef.current = el.scrollLeft;
    requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
  }, [playheadX]);

  const handleToggleTrackExpand = useCallback(
    (agentId: AgentId) => {
      if (scrollerRef.current) {
        pendingScrollLeftRef.current = scrollerRef.current.scrollLeft;
      }
      setExpandedTracks((prev) => {
        const next = new Set(prev);
        if (next.has(agentId)) {
          next.delete(agentId);
        } else {
          next.add(agentId);
        }
        return next;
      });
    },
    [],
  );

  const handleToggleContainerExpand = useCallback((blockId: string) => {
    if (scrollerRef.current) {
      pendingScrollLeftRef.current = scrollerRef.current.scrollLeft;
    }
    setExpandedContainers((prev) => {
      const next = new Set(prev);
      if (next.has(blockId)) {
        next.delete(blockId);
      } else {
        next.add(blockId);
      }
      return next;
    });
  }, []);

  const idleFoldBridges = useMemo(() => {
    if (!timeMap) return [];
    const grouped = new Map<
      string,
      {
        foldGroupId: string;
        minAxisStartPx: number;
        minSimStartMs: number;
        maxSimEndMs: number;
      }
    >();
    for (const seg of timeMap.segments) {
      if (seg.kind !== 'idle_fold' || !seg.foldGroupId) continue;
      const existing = grouped.get(seg.foldGroupId);
      if (!existing) {
        grouped.set(seg.foldGroupId, {
          foldGroupId: seg.foldGroupId,
          minAxisStartPx: seg.axisStartPx,
          minSimStartMs: seg.simStartMs,
          maxSimEndMs: seg.simEndMs,
        });
      } else {
        existing.minAxisStartPx = Math.min(existing.minAxisStartPx, seg.axisStartPx);
        existing.minSimStartMs = Math.min(existing.minSimStartMs, seg.simStartMs);
        existing.maxSimEndMs = Math.max(existing.maxSimEndMs, seg.simEndMs);
      }
    }
    const isRealEpoch = timeMap.simStartMs >= REAL_EPOCH_FLOOR_MS;
    const bridges: Array<{
      foldGroupId: string;
      leftPx: number;
      durationMs: number;
      timeRangeLabel: string;
      summaryLabel: string;
    }> = [];
    for (const group of grouped.values()) {
      const startOffsetMs = Math.max(0, group.minSimStartMs - timeMap.simStartMs);
      const endOffsetMs = Math.max(startOffsetMs, group.maxSimEndMs - timeMap.simStartMs);
      const timeRangeLabel = isRealEpoch
        ? `${formatWallClockHhMmSs(group.minSimStartMs)} - ${formatWallClockHhMmSs(group.maxSimEndMs)}`
        : `${formatElapsedClock(startOffsetMs)} - ${formatElapsedClock(endOffsetMs)}`;
      bridges.push({
        foldGroupId: group.foldGroupId,
        leftPx: Math.round(group.minAxisStartPx * axisScale),
        durationMs: Math.max(0, group.maxSimEndMs - group.minSimStartMs),
        timeRangeLabel,
        summaryLabel: 'Compressed to 24px (0.35s at 3x)',
      });
    }
    return bridges;
  }, [axisScale, timeMap]);

  const activeFoldId = pinnedFoldId ?? hoveredFoldId ?? focusedFoldId;
  activeFoldIdRef.current = activeFoldId;
  const activeFoldBridge = useMemo(
    () => (activeFoldId ? idleFoldBridges.find((b) => b.foldGroupId === activeFoldId) ?? null : null),
    [activeFoldId, idleFoldBridges],
  );
  const hudBridge = useMemo(
    () =>
      activeFoldBridge ??
      (lastHudFoldId ? idleFoldBridges.find((b) => b.foldGroupId === lastHudFoldId) ?? null : null) ??
      idleFoldBridges[0] ??
      null,
    [activeFoldBridge, idleFoldBridges, lastHudFoldId],
  );

  const positionFoldHud = useCallback(
    (foldGroupId: string, pointerClientY?: number, preferRuler?: boolean) => {
      const deckEl = deckRootRef.current;
      if (!deckEl) return;
      const hudEl = deckEl.querySelector<HTMLElement>('[data-testid="timeline-idle-fold-hud"]');
      if (!hudEl) return;

      const deckRect = deckEl.getBoundingClientRect();
      const rootEl = deckEl.closest<HTMLElement>('#root') ?? document.documentElement;
      const rootRect = rootEl.getBoundingClientRect();
      const nleBodyRect = nleBodyRef.current?.getBoundingClientRect() ?? deckRect;
      const rulerEl = deckEl.querySelector<HTMLElement>('[data-testid="timeline-ruler"]');
      const rulerRect = rulerEl?.getBoundingClientRect() ?? null;
      const rulerFoldEl = deckEl.querySelector<HTMLElement>(
        `[data-testid="timeline-idle-fold-ruler-${foldGroupId}"]`,
      );
      const seamEl = deckEl.querySelector<HTMLElement>(
        `.timeline-deck__lanes [data-fold-group-id="${foldGroupId}"]`,
      );
      const rulerFoldRect = rulerFoldEl?.getBoundingClientRect() ?? null;
      const seamRect = seamEl?.getBoundingClientRect() ?? null;

      const stickyHeaderBottom = rulerRect ? rulerRect.bottom : nleBodyRect.top + 26;
      const visibleLaneTop = Math.max(nleBodyRect.top, stickyHeaderBottom);
      const visibleLaneBottom = Math.min(deckRect.bottom, nleBodyRect.bottom);
      const visSeamTop = seamRect ? Math.max(seamRect.top, visibleLaneTop) : 0;
      const visSeamBottom = seamRect ? Math.min(seamRect.bottom, visibleLaneBottom) : 0;
      const hasVisibleSeam = Boolean(seamRect && visSeamBottom - visSeamTop >= 4);

      const useRulerAnchor = Boolean((preferRuler || !hasVisibleSeam) && rulerFoldRect);
      const anchorRect = useRulerAnchor
        ? rulerFoldRect
        : hasVisibleSeam
          ? seamRect
          : (rulerFoldRect ?? seamRect);

      const hudW = hudEl.offsetWidth || 228;
      const hudH = hudEl.offsetHeight || 52;
      const margin = 8;
      const minLeft = Math.max(rootRect.left + margin, deckRect.left + margin);
      const maxLeft = Math.max(
        minLeft,
        Math.min(rootRect.right - hudW - margin, deckRect.right - hudW - margin),
      );
      const minTop = Math.max(rootRect.top + margin, deckRect.top + margin);
      const maxTop = Math.max(
        minTop,
        Math.min(rootRect.bottom - hudH - margin, deckRect.bottom - hudH - margin),
      );

      const anchorCenterX = anchorRect
        ? anchorRect.left + anchorRect.width / 2
        : deckRect.left + deckRect.width / 2;
      const desiredLeft = anchorCenterX - hudW / 2;
      const clampedViewLeft = Math.max(minLeft, Math.min(maxLeft, desiredLeft));

      let desiredTop: number;
      if (typeof pointerClientY === 'number' && !useRulerAnchor) {
        desiredTop = pointerClientY - hudH - 14;
      } else if (useRulerAnchor && rulerFoldRect) {
        desiredTop = rulerFoldRect.bottom + 6;
      } else {
        desiredTop = hasVisibleSeam ? visSeamTop + 8 : stickyHeaderBottom + 6;
      }

      if (desiredTop < stickyHeaderBottom + 4 && stickyHeaderBottom + 4 <= maxTop) {
        desiredTop = stickyHeaderBottom + 4;
      }
      const clampedViewTop = Math.max(minTop, Math.min(maxTop, desiredTop));

      hudEl.style.left = `${Math.round(clampedViewLeft - deckRect.left)}px`;
      hudEl.style.top = `${Math.round(clampedViewTop - deckRect.top)}px`;
    },
    [],
  );

  const scheduleFoldHudReposition = useCallback(() => {
    const fid = activeFoldIdRef.current;
    if (!fid) return;
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      positionFoldHud(fid, undefined, activeFoldPreferRulerRef.current);
      return;
    }
    if (foldHudRafRef.current !== null) return;
    foldHudRafRef.current = window.requestAnimationFrame(() => {
      foldHudRafRef.current = null;
      const curFid = activeFoldIdRef.current;
      if (curFid) {
        positionFoldHud(curFid, undefined, activeFoldPreferRulerRef.current);
      }
    });
  }, [positionFoldHud]);

  const syncNleScrollTop = useCallback(() => {
    syncNleBodyScrollTop(nleBodyRef.current);
  }, []);

  const handleNleBodyScroll = useCallback(() => {
    syncNleScrollTop();
    if (activeFoldIdRef.current) {
      scheduleFoldHudReposition();
    }
  }, [scheduleFoldHudReposition, syncNleScrollTop]);

  const handleScrollerScroll = useCallback(() => {
    const el = scrollerRef.current;
    const curLeft = el?.scrollLeft ?? 0;
    if (programmaticScrollRef.current) {
      lastScrollLeftRef.current = curLeft;
      return;
    }
    if (Math.abs(curLeft - lastScrollLeftRef.current) > 0.5) {
      lastScrollLeftRef.current = curLeft;
      setAutoFollowPlayhead(false);
    }
    if (activeFoldIdRef.current) {
      scheduleFoldHudReposition();
    }
  }, [scheduleFoldHudReposition]);

  useEffect(() => {
    return () => {
      if (foldHudRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame?.(foldHudRafRef.current);
        foldHudRafRef.current = null;
      }
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    syncNleScrollTop();
    const bodyEl = nleBodyRef.current;
    const railEl = bodyEl?.querySelector('.timeline-deck__rail-col') ?? null;
    const gridEl = bodyEl?.querySelector('.timeline-deck__track-grid') ?? null;
    const cur = nleObserverBindingRef.current;
    if (cur && cur.bodyEl === bodyEl && cur.railEl === railEl && cur.gridEl === gridEl) {
      return;
    }
    cur?.cleanup();
    nleObserverBindingRef.current = null;
    if (bodyEl) {
      nleObserverBindingRef.current = {
        bodyEl,
        railEl,
        gridEl,
        cleanup: bindNleScrollSync(bodyEl, () => {
          syncNleScrollTop();
          if (activeFoldIdRef.current) {
            scheduleFoldHudReposition();
          }
        }),
      };
    }
  });

  useIsomorphicLayoutEffect(() => {
    return () => {
      nleObserverBindingRef.current?.cleanup();
      nleObserverBindingRef.current = null;
    };
  }, [syncNleScrollTop, scheduleFoldHudReposition]);

  useIsomorphicLayoutEffect(() => {
    if (activeFoldBridge) {
      positionFoldHud(activeFoldBridge.foldGroupId, undefined, activeFoldPreferRulerRef.current);
    }
  }, [activeFoldBridge, positionFoldHud, scrollerViewportW, axisZoom, layoutMode, trackData.totalHeightPx]);

  useEffect(() => {
    if (!pinnedFoldId || typeof document === 'undefined') return undefined;
    const handleDocPointerDown = (ev: globalThis.PointerEvent) => {
      const target = /* SAFETY: DOM PointerEvent.target is an Element when interactive closest() is queried */ ev.target as Element | null;
      if (target?.closest?.('.timeline-idle-fold')) return;
      activeFoldPreferRulerRef.current = false;
      setPinnedFoldId(null);
      setHoveredFoldId(null);
      setFocusedFoldId(null);
    };
    document.addEventListener('pointerdown', handleDocPointerDown, true);
    return () => document.removeEventListener('pointerdown', handleDocPointerDown, true);
  }, [pinnedFoldId]);

  const handleFoldRevealChange = useCallback(
    (
      foldGroupId: string,
      revealed: boolean,
      source: 'hover' | 'focus' | 'tap' = 'hover',
      preferRuler = false,
    ) => {
      if (source === 'hover') {
        if (revealed) {
          activeFoldPreferRulerRef.current = preferRuler;
          setHoveredFoldId(foldGroupId);
          setLastHudFoldId(foldGroupId);
        } else {
          setHoveredFoldId((prev) => {
            if (prev === foldGroupId && !pinnedFoldId && !focusedFoldId) {
              activeFoldPreferRulerRef.current = false;
            }
            return prev === foldGroupId ? null : prev;
          });
        }
        return;
      }
      if (source === 'focus') {
        if (interactionMode === 'mobile_two_tap') {
          return;
        }
        if (revealed) {
          activeFoldPreferRulerRef.current = preferRuler;
          setFocusedFoldId(foldGroupId);
          setLastHudFoldId(foldGroupId);
        } else {
          setFocusedFoldId((prev) => {
            if (prev === foldGroupId && !pinnedFoldId && !hoveredFoldId) {
              activeFoldPreferRulerRef.current = false;
            }
            return prev === foldGroupId ? null : prev;
          });
        }
        return;
      }
      setHoveredFoldId(null);
      setFocusedFoldId(null);
      if (pinnedFoldId === foldGroupId) {
        activeFoldPreferRulerRef.current = false;
        setPinnedFoldId(null);
      } else {
        activeFoldPreferRulerRef.current = preferRuler;
        setPinnedFoldId(foldGroupId);
        setLastHudFoldId(foldGroupId);
      }
    },
    [focusedFoldId, hoveredFoldId, interactionMode, pinnedFoldId],
  );

  const handleSelectTrackRole = useCallback((agentId: AgentId) => {
    setSelectedTrackAgentId(agentId);
    setDrilledClipId(null);
    setPreviewBlockId(null);
    setPinnedFoldId(null);
    setHoveredFoldId(null);
    setFocusedFoldId(null);
  }, []);

  const handleDrillIntoClip = useCallback(
    (blockId: string, trackAgentId: AgentId) => {
      setDrilledClipId(blockId);
      setSelectedTrackAgentId(trackAgentId);
      setPinnedFoldId(null);
      setHoveredFoldId(null);
      setFocusedFoldId(null);
      onSelectDagBlock(blockId);
    },
    [onSelectDagBlock],
  );

  const focusedBlockId =
    linkMode === 'off' ? null : (previewBlockId ?? effectiveSelectedClipId ?? null);

  // 1-hop upstream/downstream spotlight set when linkMode === 'focus' and a clip is hovered or drilled
  const focusNeighbors = useMemo(() => {
    if (linkMode !== 'focus' || !activeDag || !focusedBlockId) return null;
    const blockIds = new Set<string>([focusedBlockId]);
    const edgeIds = new Set<string>();
    for (const edge of activeDag.causalEdges) {
      if (edge.fromBlockId === focusedBlockId || edge.toBlockId === focusedBlockId) {
        edgeIds.add(edge.edgeId);
        blockIds.add(edge.fromBlockId);
        blockIds.add(edge.toBlockId);
      }
    }
    return { blockIds, edgeIds };
  }, [activeDag, focusedBlockId, linkMode]);

  const hoverSpotlight = useMemo(() => {
    if (!activeDag || !previewBlockId) return null;
    const blockIds = new Set<string>([previewBlockId]);
    const edgeIds = new Set<string>();
    for (const edge of activeDag.causalEdges) {
      if (edge.fromBlockId === previewBlockId || edge.toBlockId === previewBlockId) {
        edgeIds.add(edge.edgeId);
        blockIds.add(edge.fromBlockId);
        blockIds.add(edge.toBlockId);
      }
    }
    return { blockIds, edgeIds };
  }, [activeDag, previewBlockId]);

  // Measured scroll-local anchors for explicit causal edges
  const causalAnchors = useMemo((): TimelineCausalAnchor[] => {
    if (!activeDag || !timeMap) return [];

    const fanoutCounts = new Map<string, number>();
    const faninCounts = new Map<string, number>();
    for (const edge of activeDag.causalEdges) {
      fanoutCounts.set(edge.fromBlockId, (fanoutCounts.get(edge.fromBlockId) ?? 0) + 1);
      faninCounts.set(edge.toBlockId, (faninCounts.get(edge.toBlockId) ?? 0) + 1);
    }

    const resolveBlockAnchor = (block: DagTrackBlock, side: 'start' | 'end') => {
      const startMs = resolveBlockStartMs(block, timeMap.simStartMs);
      const endMs = resolveBlockEndMs(block, timeMap.simEndMs);
      const x = toScaledX(side === 'start' ? startMs : endMs);
      const rowTop = trackData.rowTopByAgent.get(block.trackAgentId) ?? 0;
      const rowHeight = trackData.rowHeightByAgent.get(block.trackAgentId) ?? railMetrics.minRowHeightPx;
      const trackExpanded =
        expandedTracks.has(block.trackAgentId) ||
        (block.parentContainerBlockId ? expandedContainers.has(block.parentContainerBlockId) : false);
      const y = trackExpanded
        ? rowTop + 7 + (block.laneIndex ?? 0) * 32 + 13.5
        : rowTop + Math.round(rowHeight / 2);
      return { x, y };
    };

    const resolveBusKey = (edge: DagCausalEdge): string | undefined => {
      if ((fanoutCounts.get(edge.fromBlockId) ?? 0) >= 2) {
        return `fanout-${edge.fromBlockId}`;
      }
      if ((faninCounts.get(edge.toBlockId) ?? 0) >= 2) {
        return `fanin-${edge.toBlockId}`;
      }
      return undefined;
    };

    const anchors: TimelineCausalAnchor[] = [];
    for (const edge of activeDag.causalEdges) {
      const fromBlock = baseDagData.blockById.get(edge.fromBlockId);
      const toBlock = baseDagData.blockById.get(edge.toBlockId);
      if (!fromBlock || !toBlock) continue;

      const fromPt = resolveBlockAnchor(fromBlock, 'end');
      const toPt = resolveBlockAnchor(toBlock, 'start');
      const isHighlighted =
        linkMode === 'focus'
          ? Boolean(focusNeighbors?.edgeIds.has(edge.edgeId))
          : Boolean(hoverSpotlight?.edgeIds.has(edge.edgeId));
      const isDimmed =
        linkMode === 'all' && hoverSpotlight ? !hoverSpotlight.edgeIds.has(edge.edgeId) : false;

      let activePipProgress: number | null = null;
      if (activeSessionSameThread) {
        const delta = playheadSimMs - edge.timestampMs;
        if (Math.abs(delta) <= 2500) {
          activePipProgress = reducedMotion ? 0.5 : Math.min(1, Math.max(0, (delta + 2500) / 5000));
        }
      }

      anchors.push({
        edge,
        fromX: fromPt.x,
        fromY: fromPt.y,
        toX: toPt.x,
        toY: toPt.y,
        busGroupKey: resolveBusKey(edge),
        fromRole: fromBlock.role,
        strokeColor: ROLE_TRACK_TOKENS[fromBlock.role].color,
        highlighted: isHighlighted,
        dimmed: isDimmed,
        activePipProgress,
      });
    }
    return anchors;
  }, [
    activeDag,
    activeSessionSameThread,
    baseDagData.blockById,
    expandedContainers,
    expandedTracks,
    focusNeighbors,
    hoverSpotlight,
    linkMode,
    playheadSimMs,
    railMetrics.minRowHeightPx,
    reducedMotion,
    timeMap,
    toScaledX,
    trackData.rowHeightByAgent,
    trackData.rowTopByAgent,
  ]);

  const roleLogData = useMemo(() => {
    if (!activeDag || !thread || !effectiveSelectedTrackAgentId) return null;
    const rawAgentBlocks = baseDagData.blocksByAgent.get(effectiveSelectedTrackAgentId) ?? [];
    const leafBlocks = rawAgentBlocks.filter((b) => !b.isContainer);
    const sourceBlocks = leafBlocks.length > 0 ? leafBlocks : rawAgentBlocks;

    const simStartMs = timeMap?.simStartMs ?? 0;
    const simEndMs = timeMap?.simEndMs ?? simStartMs;
    const sortedBlocks = [...sourceBlocks].sort((a, b) => {
      const aStart = resolveBlockStartMs(a, simStartMs);
      const bStart = resolveBlockStartMs(b, simStartMs);
      if (aStart !== bStart) return aStart - bStart;
      const aEnd = resolveBlockEndMs(a, simEndMs);
      const bEnd = resolveBlockEndMs(b, simEndMs);
      if (aEnd !== bEnd) return aEnd - bEnd;
      return a.blockId.localeCompare(b.blockId);
    });

    type RoleEntryWithChapter = BlockLogEntry & {
      readonly blockId: string;
      readonly chapterIndex: number;
      readonly chapterHeadline: string;
      readonly chapterStartSimMs: number;
      readonly chapterTimeLabel: string;
    };

    const chapters: Array<{
      blockId: string;
      chapterIndex: number;
      headline: string;
      startSimMs: number;
      startTimeLabel: string;
    }> = [];
    const entries: RoleEntryWithChapter[] = [];
    const mergedActiveMs = computeLeafIntervalUnionMs(rawAgentBlocks, simStartMs);

    sortedBlocks.forEach((block, idx) => {
      const chapterIndex = idx + 1;
      const startMs = resolveBlockStartMs(block, simStartMs);
      const startClock =
        startMs >= REAL_EPOCH_FLOOR_MS
          ? formatWallClockHhMmSs(startMs)
          : formatElapsedClock(Math.max(0, startMs - simStartMs));
      const startTimeLabel = `${startClock} (${formatDurationSummary(block.durationMs)})`;
      chapters.push({
        blockId: block.blockId,
        chapterIndex,
        headline: block.headline,
        startSimMs: startMs,
        startTimeLabel,
      });

      for (const log of block.logs ?? []) {
        const resolvedTsMs = Number.isFinite(log.tsMs)
          ? log.tsMs
          : startMs + Math.max(0, log.offsetMs);
        entries.push({
          ...log,
          tsMs: resolvedTsMs,
          blockId: block.blockId,
          chapterIndex,
          chapterHeadline: block.headline,
          chapterStartSimMs: startMs,
          chapterTimeLabel: startTimeLabel,
        });
      }
    });

    entries.sort(
      (a, b) => a.tsMs - b.tsMs || a.seq - b.seq || a.chapterIndex - b.chapterIndex,
    );

    const loadoutRole: RoleId =
      thread.participantLoadouts[effectiveSelectedTrackAgentId]?.role ??
      sortedBlocks[0]?.role ??
      'builder';
    const roleSpec = ROLES_SPEC[loadoutRole];
    const roleTokens = ROLE_TRACK_TOKENS[loadoutRole];
    const meta = AGENT_ROSTER[effectiveSelectedTrackAgentId];

    return {
      roleSummary: {
        agentId: effectiveSelectedTrackAgentId,
        agentName: meta?.name ?? effectiveSelectedTrackAgentId,
        roleTitle: roleSpec.name,
        roleColor: roleTokens.color,
        clipCount: sortedBlocks.length,
        logCount: entries.length,
        totalDurationLabel: `Active ${formatDurationSummary(mergedActiveMs)}`,
      },
      chapters,
      entries,
    };
  }, [activeDag, baseDagData.blocksByAgent, effectiveSelectedTrackAgentId, thread, timeMap]);

  const selectedBlock = useMemo(() => {
    if (!activeDag || !effectiveSelectedClipId) return null;
    const found = activeDag.blocks.find(
      (b) => !b.isContainer && b.blockId === effectiveSelectedClipId,
    );
    if (!found) return null;
    const meta = AGENT_ROSTER[found.trackAgentId];
    const roleSpec = ROLES_SPEC[found.role];
    return {
      block: found,
      panelSelection: {
        id: found.blockId,
        agentId: found.trackAgentId,
        agentName: meta?.name ?? found.trackAgentId,
        roleLabel: roleSpec.name,
        title: found.headline,
        summary: found.summary,
        durationLabel: formatDurationSummary(found.durationMs),
      },
      entries: found.logs ?? [],
      hasMoreCursor: Boolean(found.logCursor),
    };
  }, [activeDag, effectiveSelectedClipId]);

  const handleRulerSeek = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      if (!timeMap) return;
      const rect = ev.currentTarget.getBoundingClientRect();
      const localX = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      if (localX <= 3) {
        onSetPlayheadSimMs(timeMap.simStartMs);
      } else if (localX >= rect.width - 3) {
        onSetPlayheadSimMs(timeMap.simEndMs);
      } else {
        onSetPlayheadSimMs(fromScaledX(localX));
      }
    },
    [fromScaledX, onSetPlayheadSimMs, timeMap],
  );

  const handleHorizontalDragFrame = useCallback(
    (nextPct: number, containerPx: number) => {
      if (dragSplitPctRef.current === null) {
        const nlePaneW = nlePaneRef.current?.clientWidth ?? 0;
        const scrollerW = scrollerRef.current?.clientWidth ?? 0;
        scrollbarReserveRef.current =
          nlePaneW > 0 && scrollerW > 0
            ? Math.max(0, nlePaneW - railMetrics.railWidthPx - scrollerW)
            : 0;
      }
      dragSplitPctRef.current = nextPct;
      deckRootRef.current?.style.setProperty('--timeline-split-pct', `${nextPct.toFixed(4)}%`);
      if (containerPx > 0) {
        const syncViewportW = Math.max(
          120,
          Math.round(
            containerPx * (nextPct / 100) -
              railMetrics.railWidthPx -
              scrollbarReserveRef.current,
          ),
        );
        setScrollerViewportW((prev) => (prev === syncViewportW ? prev : syncViewportW));
      }
    },
    [railMetrics.railWidthPx],
  );

  const handleHorizontalDragCommit = useCallback(
    (finalPct: number) => {
      dragSplitPctRef.current = null;
      deckRootRef.current?.style.setProperty('--timeline-split-pct', `${finalPct.toFixed(4)}%`);
      onSplitRatioChange?.(finalPct);
    },
    [onSplitRatioChange],
  );

  const horizontalSplitter = usePaneSplitter({
    orientation: 'vertical',
    value: splitRatioPct,
    min: 45,
    max: 82,
    step: 3,
    unitMode: 'percent',
    measureContainerPx: () => deckRootRef.current?.getBoundingClientRect().width ?? 0,
    label: 'Resize timeline and block logs split',
    onChange: (next) => onSplitRatioChange?.(next),
    onDragFrame: handleHorizontalDragFrame,
    onDragCommit: handleHorizontalDragCommit,
    onToggleFoldOrReset: onToggleLogsFolded,
  });

  const verticalSplitter = usePaneSplitter({
    orientation: 'horizontal',
    value: upperHeightPx,
    min: 180,
    max: Math.max(180, maxUpperHeightPx),
    step: 16,
    label: 'Resize timeline and block logs vertical split',
    onChange: (next) => onUpperHeightChange?.(next),
    onToggleFoldOrReset: onToggleLogsFolded,
  });

  const handleCanvasPointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLDivElement>) => {
      if (interactionMode === 'mobile_two_tap' || ev.pointerType === 'touch') return;
      const target = /* SAFETY: DOM/test pointer event target supports optional closest() */ ev.target as Element | null;
      if (target?.closest?.('.timeline-clip, .timeline-nested-clip')) {
        if (hoveredFoldId !== null) {
          setHoveredFoldId(null);
        }
        return;
      }
      const foldEl = target?.closest<HTMLElement>('[data-fold-group-id]');
      if (foldEl) {
        const fid = foldEl.getAttribute('data-fold-group-id');
        if (fid) {
          const isRulerFold = foldEl.getAttribute('data-fold-variant') === 'ruler';
          activeFoldPreferRulerRef.current = isRulerFold;
          if (hoveredFoldId !== fid) {
            setHoveredFoldId(fid);
            setLastHudFoldId(fid);
          }
          positionFoldHud(fid, ev.clientY, isRulerFold);
          return;
        }
      }
      if (hoveredFoldId !== null) {
        setHoveredFoldId(null);
      }
    },
    [hoveredFoldId, interactionMode, positionFoldHud],
  );

  const renderRulerAndTracks = (): ReactElement => {
    if (!activeDag || !timeMap) {
      const legacyProgress = activeSessionSameThread?.progress ?? 0;
      return (
        <div
          data-testid="timeline-empty-dag"
          className="timeline-deck__empty"
        >
          <p className="timeline-deck__empty-title">No multi-track timeline recorded for this view</p>
          <p className="timeline-deck__empty-copy">
            {activeSessionSameThread
              ? 'Legacy point-only replay active. Scrub playback position directly below.'
              : 'Select a Software Factory Thread or dispatch a workflow run to inspect track timelines.'}
          </p>
          {activeSessionSameThread && onSeekLegacyReplay ? (
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={legacyProgress}
              aria-label="Legacy replay timeline scrubber"
              data-testid="timeline-legacy-scrubber"
              onChange={(ev: ChangeEvent<HTMLInputElement>) => {
                const val = Number.parseFloat(ev.target.value);
                if (Number.isFinite(val)) onSeekLegacyReplay(val);
              }}
              className="timeline-deck__legacy-scrubber"
            />
          ) : null}
        </div>
      );
    }

    const totalSimMs = Math.max(0, timeMap.simEndMs - timeMap.simStartMs);
    const hasRealEpoch = timeMap.simStartMs >= REAL_EPOCH_FLOOR_MS;
    const useSecondPrecision = totalSimMs < 600_000 || axisZoom === 4;
    const contentHeightPx = 26 + trackData.totalHeightPx;
    const dateBadge = hasRealEpoch ? formatUtcDateBadge(timeMap.simStartMs, timeMap.simEndMs) : '';
    const dateRangeParts = dateBadge.includes(' - ') ? dateBadge.split(' - ') : null;
    const stackDateRange = railPreset === 'mobile_sticky' && Boolean(dateRangeParts);
    const dateBadgeEl = dateBadge ? (
      <span
        data-testid="timeline-date-badge"
        title={dateBadge}
        className={
          stackDateRange
            ? 'timeline-deck__date-badge timeline-deck__date-badge--stacked'
            : 'timeline-deck__date-badge'
        }
      >
        {stackDateRange && dateRangeParts ? (
          <>
            <span>{dateRangeParts[0]}</span>
            <span className="timeline-deck__date-sep">{' - '}</span>
            <span>{dateRangeParts[1]}</span>
          </>
        ) : (
          dateBadge
        )}
      </span>
    ) : null;

    const nleBodyClass =
      interactionMode === 'mobile_two_tap'
        ? 'timeline-deck__nle-body timeline-deck__nle-body--mobile'
        : 'timeline-deck__nle-body';
    const mobileScrollerClass =
      interactionMode === 'mobile_two_tap'
        ? 'timeline-deck__scroller timeline-deck__scroller--mobile'
        : 'timeline-deck__scroller';

    const tickRatios =
      canvasWidthPx >= 720
        ? [0, 0.2, 0.36, 0.52, 0.68, 0.84, 1]
        : canvasWidthPx >= 340
          ? [0, 0.35, 0.65, 1]
          : [0, 0.5, 1];
    const rawRulerTicks: RawRulerTick[] = tickRatios.map((ratio, idx) => {
      const targetPx = ratio * canvasWidthPx;
      const rawTickSimMs =
        idx === 0
          ? timeMap.simStartMs
          : idx === tickRatios.length - 1
            ? timeMap.simEndMs
            : fromScaledX(targetPx);
      const tickSimMs = Math.max(timeMap.simStartMs, Math.min(timeMap.simEndMs, rawTickSimMs));
      const tickOffsetMs = Math.max(0, tickSimMs - timeMap.simStartMs);
      const label = hasRealEpoch
        ? useSecondPrecision
          ? formatWallClockHhMmSs(tickSimMs)
          : formatWallClockHhMm(tickSimMs)
        : formatElapsedClock(tickOffsetMs);
      const edge: 'start' | 'end' | undefined =
        idx === 0 ? 'start' : idx === tickRatios.length - 1 ? 'end' : undefined;
      return {
        key: `tick-${idx}`,
        ratio,
        edge,
        label,
      };
    });
    const rulerLayout = computeRulerLayout(canvasWidthPx, playheadX, rawRulerTicks);

    return (
      <div
        ref={nleBodyRef}
        onScroll={handleNleBodyScroll}
        className={nleBodyClass}
      >
        <div className="timeline-deck__rail-col">
          <div
            data-rail-preset={railPreset}
            className="timeline-deck__rail-corner"
            style={{ width: `${railMetrics.railWidthPx}px` }}
          >
            {dateBadgeEl ? (
              railPreset === 'desktop_bottom' ? (
                <>
                  <span>Cast</span>
                  {dateBadgeEl}
                </>
              ) : (
                dateBadgeEl
              )
            ) : (
              <>
                <span>{railPreset === 'mobile_sticky' ? 'Cast' : 'Cast · Role'}</span>
                {railPreset !== 'mobile_sticky' ? (
                  <span className="timeline-deck__rail-count">{trackData.rows.length}</span>
                ) : null}
              </>
            )}
          </div>
          <TimelineTrackRail
            theme={theme}
            preset={railPreset}
            rows={trackData.rows}
            reducedMotion={reducedMotion}
            onSelectAgent={handleSelectTrackRole}
            onToggleExpand={handleToggleTrackExpand}
          />
        </div>

        <div
          ref={scrollerRef}
          data-testid="timeline-track-scroller"
          onScroll={handleScrollerScroll}
          onPointerDown={(ev) => {
            if (interactionMode === 'mobile_two_tap') {
              ev.stopPropagation();
            }
          }}
          className={mobileScrollerClass}
          style={{ minHeight: `${contentHeightPx}px` }}
        >
          <div
            className="timeline-deck__canvas"
            style={{ width: `${canvasWidthPx}px`, height: `${contentHeightPx}px` }}
            onPointerMove={handleCanvasPointerMove}
            onPointerLeave={() => {
              setHoveredFoldId(null);
            }}
          >
            <div
              className="timeline-deck__track-grid"
              style={{ height: `${contentHeightPx}px` }}
            >
            <div
              data-testid="timeline-ruler"
              role="slider"
              tabIndex={0}
              aria-label="Timeline playhead position"
              aria-valuemin={timeMap.simStartMs}
              aria-valuemax={timeMap.simEndMs}
              aria-valuenow={Math.round(playheadSimMs)}
              onPointerDown={(ev) => {
                const target = /* SAFETY: DOM/test pointer event target supports optional closest() */ ev.target as Element | null;
                if (target?.closest?.('[data-fold-variant="ruler"], .timeline-idle-fold')) {
                  return;
                }
                rulerScrubbingRef.current = true;
                handleRulerSeek(ev);
                ev.currentTarget.setPointerCapture?.(ev.pointerId);
              }}
              onPointerMove={(ev) => {
                if (!rulerScrubbingRef.current) return;
                handleRulerSeek(ev);
              }}
              onPointerUp={(ev) => {
                rulerScrubbingRef.current = false;
                ev.currentTarget.releasePointerCapture?.(ev.pointerId);
              }}
              onPointerCancel={(ev) => {
                rulerScrubbingRef.current = false;
                ev.currentTarget.releasePointerCapture?.(ev.pointerId);
              }}
              onKeyDown={(ev) => {
                const delta = Math.max(500, Math.round(totalSimMs * 0.05));
                if (ev.key === 'ArrowRight') {
                  ev.preventDefault();
                  onSetPlayheadSimMs(Math.min(timeMap.simEndMs, playheadSimMs + delta));
                } else if (ev.key === 'ArrowLeft') {
                  ev.preventDefault();
                  onSetPlayheadSimMs(Math.max(timeMap.simStartMs, playheadSimMs - delta));
                }
              }}
              className="timeline-deck__ruler"
            >
              <div className="timeline-deck__ruler-dots" aria-hidden="true" />
              {rulerLayout.ticks.map((tick) => (
                <span
                  key={tick.key}
                  data-tick-edge={tick.edge}
                  data-tick-anchor={tick.anchor}
                  className="timeline-deck__ruler-tick"
                  style={
                    tick.anchor === 'right'
                      ? { left: 'auto', right: formatCssPx(tick.rightPx ?? RULER_EDGE_INSET_PX) }
                      : { left: formatCssPx(tick.leftPx ?? RULER_EDGE_INSET_PX), right: 'auto' }
                  }
                >
                  {tick.label}
                </span>
              ))}
              {idleFoldBridges.map((bridge) => (
                <TimelineIdleFoldBridge
                  key={`ruler-${bridge.foldGroupId}`}
                  variant="ruler"
                  foldGroupId={bridge.foldGroupId}
                  leftPx={bridge.leftPx}
                  durationMs={bridge.durationMs}
                  theme={theme}
                  reducedMotion={reducedMotion}
                  revealed={activeFoldId === bridge.foldGroupId}
                  timeRangeLabel={bridge.timeRangeLabel}
                  summaryLabel={bridge.summaryLabel}
                  onRevealChange={(fid, revealed, source) =>
                    handleFoldRevealChange(fid, revealed, source, true)
                  }
                />
              ))}
              <span
                data-testid="timeline-playhead-cap"
                aria-hidden="true"
                className="timeline-deck__playhead-cap"
                style={{ left: formatCssPx(rulerLayout.capCenterPx), ['--playhead-stem-offset'.toString()]: formatCssPx(rulerLayout.stemOffsetPx) }}
              />
            </div>

            <div
              className="timeline-deck__lanes"
              style={{ height: `${trackData.totalHeightPx}px` }}
              onPointerLeave={(ev) => {
                if (ev.pointerType === 'touch' || interactionMode === 'mobile_two_tap') return;
                setPreviewBlockId(null);
              }}
            >
              {idleFoldBridges.map((bridge) => (
                <TimelineIdleFoldBridge
                  key={bridge.foldGroupId}
                  variant="seam"
                  externalHud
                  foldGroupId={bridge.foldGroupId}
                  leftPx={bridge.leftPx}
                  durationMs={bridge.durationMs}
                  theme={theme}
                  heightPx={trackData.totalHeightPx}
                  reducedMotion={reducedMotion}
                  revealed={activeFoldId === bridge.foldGroupId}
                  timeRangeLabel={bridge.timeRangeLabel}
                  summaryLabel={bridge.summaryLabel}
                  onRevealChange={(fid, revealed, source) =>
                    handleFoldRevealChange(fid, revealed, source, false)
                  }
                />
              ))}

              {trackData.rows.map((row) => {
                const rowHeight = trackData.rowHeightByAgent.get(row.agentId) ?? railMetrics.minRowHeightPx;
                const agentBlocks = trackData.blocksByAgent.get(row.agentId) ?? [];
                const topBlocks = agentBlocks.filter((b) => !b.parentContainerBlockId);
                const trackExpanded = Boolean(row.expanded);
                const roleTokens = ROLE_TRACK_TOKENS[row.roleId];
                const isSelectedRow = effectiveSelectedTrackAgentId === row.agentId;
                const secondaryBlocks = topBlocks.filter((b) => !b.isContainer && (b.laneIndex ?? 0) > 0);
                const renderedBlocks = trackExpanded
                  ? topBlocks
                  : topBlocks.filter((b) => b.isContainer || (b.laneIndex ?? 0) === 0);

                const laneStyle: CSSProperties & Record<`--timeline-role-${string}`, string> = {
                  height: `${rowHeight}px`,
                  '--timeline-role-color': roleTokens.color,
                  '--timeline-role-tint': roleTokens.tint,
                  '--timeline-role-glow': roleTokens.glow,
                };

                return (
                  <div
                    key={row.agentId}
                    data-testid={`timeline-lane-${row.agentId}`}
                    data-lane-agent={row.agentId}
                    data-role-id={row.roleId}
                    data-selected={isSelectedRow ? 'true' : 'false'}
                    data-expanded={trackExpanded ? 'true' : 'false'}
                    className="timeline-deck__lane"
                    style={laneStyle}
                    onClick={(ev: ReactMouseEvent<HTMLDivElement>) => {
                      const target = /* SAFETY: DOM/test click event target supports optional closest() */ ev.target as Element | null;
                      if (
                        target?.closest?.(
                          '.timeline-clip, .timeline-nested-clip, .timeline-idle-fold, button',
                        )
                      ) {
                        return;
                      }
                      handleSelectTrackRole(row.agentId);
                    }}
                  >
                    <div className="timeline-lane__trough" aria-hidden="true" />
                    {renderedBlocks.map((block) => {
                      const startMs = resolveBlockStartMs(block, timeMap.simStartMs);
                      const endMs = resolveBlockEndMs(block, timeMap.simEndMs);
                      const leftPx = toScaledX(startMs);
                      const rightPx = toScaledX(endMs);
                      const widthPx = Math.max(12, rightPx - leftPx);
                      const isClipDimmed = Boolean(
                        focusNeighbors && !focusNeighbors.blockIds.has(block.blockId),
                      );
                      const isClipSpotlight =
                        linkMode === 'focus' && previewBlockId === block.blockId;

                      if (block.isContainer) {
                        const childBlocks = trackData.childrenByContainer.get(block.blockId) ?? [];
                        const isContainerOpen =
                          expandedTracks.has(row.agentId) || expandedContainers.has(block.blockId);
                        return (
                          <TimelineNestedClip
                            key={block.blockId}
                            block={block}
                            leftPx={leftPx}
                            widthPx={widthPx}
                            childCount={childBlocks.length}
                            expanded={isContainerOpen}
                            theme={theme}
                            selected={effectiveSelectedClipId === block.blockId}
                            previewed={previewBlockId === block.blockId}
                            spotlightActive={isClipSpotlight}
                            dimmed={isClipDimmed}
                            reducedMotion={reducedMotion}
                            onToggleExpand={handleToggleContainerExpand}
                            onSelectBlock={(id) => {
                              const firstChild = childBlocks.find((c) => !c.isContainer);
                              if (firstChild) {
                                handleDrillIntoClip(firstChild.blockId, firstChild.trackAgentId);
                              } else {
                                handleDrillIntoClip(id, block.trackAgentId);
                              }
                            }}
                          >
                            {childBlocks.map((child) => {
                              const cStart = resolveBlockStartMs(child, startMs);
                              const cEnd = resolveBlockEndMs(child, endMs);
                              const cLeft = toScaledX(cStart) - leftPx;
                              const cWidth = Math.max(12, toScaledX(cEnd) - toScaledX(cStart));
                              const isChildDimmed = Boolean(
                                focusNeighbors && !focusNeighbors.blockIds.has(child.blockId),
                              );
                              const isChildSpotlight =
                                linkMode === 'focus' && previewBlockId === child.blockId;
                              return (
                                <TimelineClip
                                  key={child.blockId}
                                  block={child}
                                  leftPx={cLeft}
                                  widthPx={cWidth}
                                  theme={theme}
                                  selected={effectiveSelectedClipId === child.blockId}
                                  previewed={previewBlockId === child.blockId}
                                  spotlightActive={isChildSpotlight}
                                  dimmed={isChildDimmed}
                                  expandedSubLane
                                  interactionMode={interactionMode}
                                  reducedMotion={reducedMotion}
                                  onPreviewBlock={(id) => setPreviewBlockId(id)}
                                  onSelectBlock={(id) => {
                                    setPreviewBlockId(id);
                                    handleDrillIntoClip(id, child.trackAgentId);
                                  }}
                                  onActivateBlock={() => {
                                    if (interactionMode === 'mobile_two_tap') {
                                      onSetPlayheadSimMs(cStart);
                                    }
                                  }}
                                />
                              );
                            })}
                          </TimelineNestedClip>
                        );
                      }

                      const overlappingSecondaryCount =
                        !trackExpanded && secondaryBlocks.length > 0
                          ? secondaryBlocks.filter((sec) => {
                              const secStart = resolveBlockStartMs(sec, timeMap.simStartMs);
                              const secEnd = resolveBlockEndMs(sec, timeMap.simEndMs);
                              return secStart < endMs && secEnd > startMs;
                            }).length
                          : 0;
                      const concurrentCount =
                        overlappingSecondaryCount > 0 ? 1 + overlappingSecondaryCount : undefined;
                      const collapsedTopPx = Math.max(5, Math.floor((rowHeight - 28) / 2));
                      const slotTopPx = trackExpanded
                        ? 7 + (block.laneIndex ?? 0) * 32
                        : collapsedTopPx;

                      return (
                        <div
                          key={block.blockId}
                          data-sublane={trackExpanded ? 'true' : 'false'}
                          className="timeline-deck__clip-slot"
                          style={{ top: `${slotTopPx}px` }}
                        >
                          <TimelineClip
                            block={block}
                            leftPx={leftPx}
                            widthPx={widthPx}
                            theme={theme}
                            selected={effectiveSelectedClipId === block.blockId}
                            previewed={previewBlockId === block.blockId}
                            spotlightActive={isClipSpotlight}
                            dimmed={isClipDimmed}
                            expandedSubLane={trackExpanded}
                            concurrentCount={concurrentCount}
                            interactionMode={interactionMode}
                            reducedMotion={reducedMotion}
                            onPreviewBlock={(id) => setPreviewBlockId(id)}
                            onSelectBlock={(id) => {
                              setPreviewBlockId(id);
                              handleDrillIntoClip(id, block.trackAgentId);
                            }}
                            onActivateBlock={() => {
                              if (interactionMode === 'mobile_two_tap') {
                                onSetPlayheadSimMs(startMs);
                              }
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              <TimelineCausalOverlay
                theme={theme}
                widthPx={canvasWidthPx}
                heightPx={trackData.totalHeightPx}
                anchors={causalAnchors}
                linkMode={linkMode}
                focusedBlockId={focusedBlockId}
                reducedMotion={reducedMotion}
              />
            </div>

            <div
              data-testid="timeline-playhead"
              data-playhead-sim-ms={String(Math.round(playheadSimMs))}
              aria-hidden="true"
              className="timeline-deck__playhead"
              style={{ left: formatCssPx(rulerLayout.lineCenterPx) }}
            />
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderDetailPane = (): ReactElement => {
    if (threadViewOpen && threadPanelSlot) {
      return (
        <div
          data-testid="timeline-thread-subview"
          className="timeline-deck__detail-scroll"
        >
          {threadPanelSlot}
        </div>
      );
    }

    if (effectiveSelectedClipId === null && roleLogData) {
      return (
        <div className="timeline-deck__detail-scroll">
          <BlockLogPanel
            theme={theme}
            logScope="role"
            roleSummary={roleLogData.roleSummary}
            chapters={roleLogData.chapters}
            selectedBlock={null}
            entries={roleLogData.entries}
            activeFilter={activeLogFilter}
            onFilterChange={setActiveLogFilter}
            onSelectChapter={(_blockId, startSimMs) => {
              onSetPlayheadSimMs(startSimMs);
            }}
            reducedMotion={reducedMotion}
            compact={layoutMode !== 'horizontal_split'}
          />
        </div>
      );
    }

    return (
      <div className="timeline-deck__detail-scroll">
        <BlockLogPanel
          theme={theme}
          logScope="clip"
          roleSummary={roleLogData?.roleSummary ?? null}
          selectedBlock={selectedBlock ? selectedBlock.panelSelection : null}
          entries={selectedBlock ? selectedBlock.entries : []}
          activeFilter={activeLogFilter}
          onFilterChange={setActiveLogFilter}
          hasMoreCursor={selectedBlock ? selectedBlock.hasMoreCursor : false}
          onBackToRoleLogs={
            roleLogData
              ? () => {
                  setDrilledClipId(null);
                  setPreviewBlockId(null);
                }
              : undefined
          }
          backToRoleLabel={
            roleLogData
              ? `All ${roleLogData.roleSummary.agentName} Logs (${roleLogData.roleSummary.logCount})`
              : undefined
          }
          reducedMotion={reducedMotion}
          compact={layoutMode !== 'horizontal_split'}
        />
      </div>
    );
  };

  const selectedLogCount =
    effectiveSelectedClipId === null && roleLogData
      ? roleLogData.entries.length
      : (selectedBlock ? selectedBlock.entries.length : 0);

  const persistentFoldHud = hudBridge ? (
    <TimelineIdleFoldBridge
      variant="hud"
      foldGroupId={hudBridge.foldGroupId}
      leftPx={hudBridge.leftPx}
      durationMs={hudBridge.durationMs}
      theme={theme}
      reducedMotion={reducedMotion}
      revealed={Boolean(activeFoldBridge)}
      timeRangeLabel={hudBridge.timeRangeLabel}
      summaryLabel={hudBridge.summaryLabel}
      hudStyle={{ left: '8px', top: '36px' }}
    />
  ) : null;

  const toolbar = (
    <div
      data-testid="timeline-toolbar"
      className="timeline-deck__toolbar"
    >
      <div
        role="group"
        aria-label="Timeline axis zoom"
        className="timeline-deck__zoom-group"
      >
        <span className="timeline-deck__toolbar-label">Zoom</span>
        {AXIS_ZOOM_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            data-testid={opt.testId}
            aria-pressed={axisZoom === opt.value}
            data-active={axisZoom === opt.value ? 'true' : 'false'}
            onClick={() => setAxisZoom(opt.value)}
            className="timeline-deck__tool-btn"
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div
        role="group"
        aria-label="Causal links mode"
        className="timeline-deck__links-group"
      >
        <span className="timeline-deck__toolbar-label">Links</span>
        {LINKS_MODE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            data-testid={`timeline-links-${opt.id}`}
            aria-pressed={linkMode === opt.id}
            data-active={linkMode === opt.id ? 'true' : 'false'}
            onClick={() => setLinkMode(opt.id)}
            className="timeline-deck__tool-btn"
          >
            {opt.label}
          </button>
        ))}
      </div>

      {activeSessionSameThread && onSetReplayMode ? (
        <div
          role="group"
          aria-label="Replay mode"
          className="timeline-deck__mode-group"
        >
          {REPLAY_MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`stage-replay-mode-${opt.id}`}
              aria-pressed={activeSessionSameThread.mode === opt.id}
              data-active={activeSessionSameThread.mode === opt.id ? 'true' : 'false'}
              onClick={() => onSetReplayMode(opt.id)}
              className="timeline-deck__tool-btn"
            >
              {opt.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="timeline-deck__toolbar-actions">
        {!autoFollowPlayhead ? (
          <button
            type="button"
            data-testid="timeline-recenter-btn"
            onClick={handleRecenter}
            className="timeline-deck__tool-btn timeline-deck__tool-btn--accent"
          >
            Recenter
          </button>
        ) : null}

        {threadPanelSlot && onToggleThreadView ? (
          <button
            type="button"
            data-testid="timeline-thread-toggle"
            aria-pressed={threadViewOpen}
            data-active={threadViewOpen ? 'true' : 'false'}
            onClick={() => onToggleThreadView(!threadViewOpen)}
            className="timeline-deck__tool-btn"
          >
            <span>Thread</span>
          </button>
        ) : null}

        {layoutMode === 'mobile_half' && onOpenMobileFullLogs ? (
          <button
            type="button"
            data-testid="mobile-timeline-open-logs-btn"
            onClick={onOpenMobileFullLogs}
            className="timeline-deck__tool-btn timeline-deck__tool-btn--accent"
          >
            <span>{`Logs (${selectedLogCount})`}</span>
            <VectorIconSvg
              icon="ui_arrow_right"
              size={11}
              theme={theme}
              className="pointer-events-none"
            />
          </button>
        ) : null}

        {logsFolded && onToggleLogsFolded && (layoutMode === 'horizontal_split' || layoutMode === 'vertical_split') ? (
          <button
            type="button"
            data-testid="timeline-unfold-logs-btn"
            onClick={onToggleLogsFolded}
            className="timeline-deck__tool-btn"
          >
            Show Logs
          </button>
        ) : null}
      </div>
    </div>
  );

  if (layoutMode === 'horizontal_split') {
    const activeSplitPct =
      horizontalSplitter.isDragging && dragSplitPctRef.current !== null
        ? dragSplitPctRef.current
        : Math.min(82, Math.max(45, splitRatioPct));
    const deckSplitStyle: CSSProperties & { '--timeline-split-pct': string } = {
      '--timeline-split-pct': logsFolded ? '100%' : `${activeSplitPct.toFixed(4)}%`,
    };
    return (
      <div
        ref={deckRootRef}
        data-testid="stage-timeline-deck"
        data-layout-mode={layoutMode}
        data-theme={theme}
        data-dragging={horizontalSplitter.isDragging ? 'true' : 'false'}
        data-logs-folded={logsFolded ? 'true' : 'false'}
        className="timeline-deck timeline-deck--horizontal"
        style={deckSplitStyle}
      >
        <div ref={nlePaneRef} className="timeline-deck__nle-pane">
          {toolbar}
          {renderRulerAndTracks()}
        </div>

        {!logsFolded ? (
          <>
            <div
              {...horizontalSplitter.separatorProps}
              data-testid="bottom-deck-splitter"
              data-splitter-folds-logs="true"
              className="timeline-deck__splitter timeline-deck__splitter--ew"
            />
            <div
              data-testid="timeline-detail-pane"
              className="timeline-deck__detail-pane"
            >
              {renderDetailPane()}
            </div>
          </>
        ) : null}

        {persistentFoldHud}
      </div>
    );
  }

  if (layoutMode === 'vertical_split') {
    const clampedUpper = Math.max(180, Math.min(maxUpperHeightPx, upperHeightPx));
    const upperStyle: CSSProperties = logsFolded
      ? { flex: '1 1 auto' }
      : { height: `${clampedUpper}px`, flex: '0 0 auto' };
    return (
      <div
        ref={deckRootRef}
        data-testid="stage-timeline-deck"
        data-layout-mode={layoutMode}
        data-theme={theme}
        data-dragging={verticalSplitter.isDragging ? 'true' : 'false'}
        className="timeline-deck timeline-deck--vertical"
      >
        <div ref={nlePaneRef} className="timeline-deck__nle-pane" style={upperStyle}>
          {toolbar}
          {renderRulerAndTracks()}
        </div>

        {!logsFolded ? (
          <>
            <div
              {...verticalSplitter.separatorProps}
              data-testid="right-workbench-splitter"
              data-splitter-folds-logs="true"
              className="timeline-deck__splitter timeline-deck__splitter--ns"
            />
            <div
              data-testid="timeline-detail-pane"
              className="timeline-deck__detail-pane timeline-deck__detail-pane--vertical"
            >
              {renderDetailPane()}
            </div>
          </>
        ) : null}

        {persistentFoldHud}
      </div>
    );
  }

  if (layoutMode === 'mobile_half') {
    return (
      <div
        ref={deckRootRef}
        data-testid="stage-timeline-deck"
        data-layout-mode={layoutMode}
        data-theme={theme}
        className="timeline-deck timeline-deck--mobile-half"
      >
        {toolbar}
        {threadViewOpen && threadPanelSlot ? renderDetailPane() : renderRulerAndTracks()}
        {!(threadViewOpen && threadPanelSlot) ? persistentFoldHud : null}
      </div>
    );
  }

  return (
    <div
      ref={deckRootRef}
      data-testid="stage-timeline-deck"
      data-layout-mode={layoutMode}
      data-theme={theme}
      className="timeline-deck timeline-deck--mobile-stacked"
    >
      <div ref={nlePaneRef} className="timeline-deck__nle-pane timeline-deck__nle-pane--mobile-top">
        {toolbar}
        {renderRulerAndTracks()}
      </div>
      <div
        data-testid="timeline-detail-pane"
        className="timeline-deck__detail-pane timeline-deck__detail-pane--mobile-bottom"
      >
        {renderDetailPane()}
      </div>

      {persistentFoldHud}
    </div>
  );
}
