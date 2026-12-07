import type { ChangeEvent, CSSProperties, PointerEvent as ReactPointerEvent, ReactElement, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_ROSTER } from '../../engine/catalog';
import { mapAxisPxToSimMs, mapSimMsToAxisPx } from '../../engine/choreography';
import { ROLES_SPEC } from '../../engine/roles';
import type {
  AgentId,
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

const AXIS_ZOOM_OPTIONS: ReadonlyArray<{ value: TimelineAxisZoomLevel; label: string; testId: string }> = [
  { value: 1, label: 'Fit', testId: 'timeline-zoom-fit' },
  { value: 2, label: '2x', testId: 'timeline-zoom-2x' },
  { value: 4, label: '4x', testId: 'timeline-zoom-4x' },
];

const REPLAY_MODE_OPTIONS: ReadonlyArray<{ id: ReplayMode; label: string }> = [
  { id: 'flow', label: 'Flow ->' },
  { id: 'single', label: '1-Card' },
  { id: 'loop', label: 'Loop' },
];

function formatTimecodeMmSs(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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
  return minRowHeightPx + (maxSubLanes - 1) * 30;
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
  upperHeightPx = 248,
  onUpperHeightChange,
  maxUpperHeightPx = 420,
}: StageTimelineDeckProps): ReactElement {
  const activeDag = thread?.dag && thread.dag.blocks.length > 0 ? thread.dag : null;
  const threadKey = thread?.threadId ?? 'empty';
  const activeSessionSameThread =
    replaySession && (!thread || replaySession.threadId === thread.threadId)
      ? replaySession
      : null;

  const selectedBlockId = activeSessionSameThread?.selectedDagBlockId ?? null;
  const playheadSimMs =
    activeSessionSameThread?.playheadSimMs ??
    (activeDag ? activeDag.timeMap.simStartMs : 0);

  const [axisZoom, setAxisZoom] = useState<TimelineAxisZoomLevel>(1);
  const [expandedTracks, setExpandedTracks] = useState<Set<AgentId>>(() => new Set());
  const [expandedContainers, setExpandedContainers] = useState<Set<string>>(() => new Set());
  const [previewBlockId, setPreviewBlockId] = useState<string | null>(null);
  const [autoFollowPlayhead, setAutoFollowPlayhead] = useState<boolean>(true);
  const [activeLogFilter, setActiveLogFilter] = useState<BlockLogFilterId>('all');
  const [scrollerViewportW, setScrollerViewportW] = useState<number>(
    layoutMode === 'horizontal_split' ? 540 : 300,
  );

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const programmaticScrollRef = useRef(false);
  const rulerScrubbingRef = useRef(false);
  const pendingScrollLeftRef = useRef<number | null>(null);

  useEffect(() => {
    setExpandedTracks(new Set());
    setExpandedContainers(new Set());
    setPreviewBlockId(null);
    setAutoFollowPlayhead(true);
    setActiveLogFilter('all');
  }, [threadKey]);

  useEffect(() => {
    setActiveLogFilter('all');
  }, [selectedBlockId]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const syncWidth = () => {
      if (el.clientWidth > 0) {
        setScrollerViewportW(el.clientWidth);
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
      return {
        rows: [] as TimelineTrackRailRow[],
        blocksByAgent: new Map<AgentId, DagTrackBlock[]>(),
        childrenByContainer: new Map<string, DagTrackBlock[]>(),
        rowTopByAgent: new Map<AgentId, number>(),
        rowHeightByAgent: new Map<AgentId, number>(),
        totalHeightPx: railMetrics.minRowHeightPx,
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
    for (const id of castOrder) {
      blocksByAgent.set(id, []);
    }

    for (const b of activeDag.blocks) {
      if (b.parentContainerBlockId) {
        const list = childrenByContainer.get(b.parentContainerBlockId);
        if (list) list.push(b);
        else childrenByContainer.set(b.parentContainerBlockId, [b]);
      }
      const list = blocksByAgent.get(b.trackAgentId);
      if (list) list.push(b);
      else blocksByAgent.set(b.trackAgentId, [b]);
    }

    const rows: TimelineTrackRailRow[] = [];
    const rowTopByAgent = new Map<AgentId, number>();
    const rowHeightByAgent = new Map<AgentId, number>();
    let yCursor = 0;

    for (const agentId of castOrder) {
      const agentBlocks = blocksByAgent.get(agentId) ?? [];
      const nonContainerBlocks = agentBlocks.filter((b) => !b.isContainer);
      const maxLane = nonContainerBlocks.reduce(
        (maxVal, b) => Math.max(maxVal, b.laneIndex ?? 0),
        0,
      );
      const containerChildMax = agentBlocks.reduce((maxVal, b) => {
        if (!b.isContainer) return maxVal;
        const cnt = childrenByContainer.get(b.blockId)?.length ?? 0;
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
      const meta = AGENT_ROSTER[agentId];
      const isAgentSelected = agentBlocks.some((b) => b.blockId === selectedBlockId);

      rows.push({
        agentId,
        agentName: meta?.name ?? agentId,
        roleId: loadoutRole,
        roleLabel: roleSpec.name,
        roleColor: roleSpec.color,
        blockCount: nonContainerBlocks.length || agentBlocks.length,
        overlapCount,
        expanded: isExpanded,
        selected: isAgentSelected,
        rowHeightPx,
      });

      rowTopByAgent.set(agentId, yCursor);
      rowHeightByAgent.set(agentId, rowHeightPx);
      yCursor += rowHeightPx;
    }

    return {
      rows,
      blocksByAgent,
      childrenByContainer,
      rowTopByAgent,
      rowHeightByAgent,
      totalHeightPx: Math.max(railMetrics.minRowHeightPx, yCursor),
    };
  }, [activeDag, expandedContainers, expandedTracks, railMetrics.minRowHeightPx, selectedBlockId, thread]);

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
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
    }
  }, [autoFollowPlayhead, playheadX, timeMap]);

  const handleScrollerScroll = useCallback(() => {
    if (programmaticScrollRef.current) return;
    setAutoFollowPlayhead(false);
  }, []);

  const handleRecenter = useCallback(() => {
    setAutoFollowPlayhead(true);
    const el = scrollerRef.current;
    if (!el) return;
    programmaticScrollRef.current = true;
    el.scrollLeft = Math.max(0, Math.round(playheadX - el.clientWidth * 0.45));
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
    const seen = new Set<string>();
    const bridges: Array<{ foldGroupId: string; leftPx: number; durationMs: number }> = [];
    for (const seg of timeMap.segments) {
      if (seg.kind !== 'idle_fold' || !seg.foldGroupId || seen.has(seg.foldGroupId)) continue;
      seen.add(seg.foldGroupId);
      bridges.push({
        foldGroupId: seg.foldGroupId,
        leftPx: Math.round(seg.axisStartPx * axisScale),
        durationMs: Math.max(0, seg.simEndMs - seg.simStartMs),
      });
    }
    return bridges;
  }, [axisScale, timeMap]);

  // UI-only spotlight set around hovered/focused previewBlockId
  const spotlightGraph = useMemo(() => {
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
    const blockById = new Map<string, DagTrackBlock>();
    for (const b of activeDag.blocks) {
      blockById.set(b.blockId, b);
    }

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
      const trackExpanded =
        expandedTracks.has(block.trackAgentId) ||
        (block.parentContainerBlockId ? expandedContainers.has(block.parentContainerBlockId) : false);
      const laneOffset = trackExpanded ? (block.laneIndex ?? 0) * 30 : 0;
      const y = rowTop + 18 + laneOffset;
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
      const fromBlock = blockById.get(edge.fromBlockId);
      const toBlock = blockById.get(edge.toBlockId);
      if (!fromBlock || !toBlock) continue;

      const fromPt = resolveBlockAnchor(fromBlock, 'end');
      const toPt = resolveBlockAnchor(toBlock, 'start');
      const isHighlighted = spotlightGraph ? spotlightGraph.edgeIds.has(edge.edgeId) : false;
      const isDimmed = spotlightGraph ? !isHighlighted : false;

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
        highlighted: isHighlighted,
        dimmed: isDimmed,
        activePipProgress,
      });
    }
    return anchors;
  }, [
    activeDag,
    activeSessionSameThread,
    expandedContainers,
    expandedTracks,
    playheadSimMs,
    reducedMotion,
    spotlightGraph,
    timeMap,
    toScaledX,
    trackData.rowTopByAgent,
  ]);

  const selectedBlock = useMemo(() => {
    if (!activeDag || !selectedBlockId) return null;
    const found = activeDag.blocks.find((b) => !b.isContainer && b.blockId === selectedBlockId);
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
        durationLabel:
          found.durationMs < 1000
            ? `${Math.round(found.durationMs)}ms`
            : `${(found.durationMs / 1000).toFixed(1)}s`,
      },
      entries: found.logs ?? [],
      hasMoreCursor: Boolean(found.logCursor),
    };
  }, [activeDag, selectedBlockId]);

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

  const horizontalSplitter = usePaneSplitter({
    orientation: 'vertical',
    value: splitRatioPct,
    min: 45,
    max: 82,
    step: 3,
    label: 'Resize timeline and block logs split',
    onChange: (next) => onSplitRatioChange?.(next),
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
    const currentOffsetMs = Math.max(0, playheadSimMs - timeMap.simStartMs);
    const mobileScrollerClass =
      interactionMode === 'mobile_two_tap'
        ? 'timeline-deck__scroller timeline-deck__scroller--mobile'
        : 'timeline-deck__scroller';

    return (
      <div className="timeline-deck__nle-body">
        <div className="timeline-deck__rail-col">
          <div
            className="timeline-deck__rail-corner"
            style={{ width: `${railMetrics.railWidthPx}px` }}
          >
            <span>Cast</span>
          </div>
          <TimelineTrackRail
            theme={theme}
            preset={railPreset}
            rows={trackData.rows}
            reducedMotion={reducedMotion}
            onSelectAgent={(agentId) => {
              const agentBlocks = trackData.blocksByAgent.get(agentId) ?? [];
              const firstLeaf = agentBlocks.find((b) => !b.isContainer);
              if (firstLeaf) {
                onSelectDagBlock(firstLeaf.blockId);
              }
            }}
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
        >
          <div
            className="timeline-deck__canvas"
            style={{ width: `${canvasWidthPx}px` }}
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
              <span>{formatTimecodeMmSs(0)}</span>
              <span>{formatTimecodeMmSs(currentOffsetMs)}</span>
              <span>{formatTimecodeMmSs(totalSimMs)}</span>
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
                  foldGroupId={bridge.foldGroupId}
                  leftPx={bridge.leftPx}
                  durationMs={bridge.durationMs}
                  theme={theme}
                  heightPx={trackData.totalHeightPx}
                  reducedMotion={reducedMotion}
                />
              ))}

              {trackData.rows.map((row) => {
                const rowHeight = trackData.rowHeightByAgent.get(row.agentId) ?? railMetrics.minRowHeightPx;
                const agentBlocks = trackData.blocksByAgent.get(row.agentId) ?? [];
                const topBlocks = agentBlocks.filter((b) => !b.parentContainerBlockId);
                const trackExpanded = Boolean(row.expanded);

                return (
                  <div
                    key={row.agentId}
                    data-testid={`timeline-lane-${row.agentId}`}
                    className="timeline-deck__lane"
                    style={{ height: `${rowHeight}px` }}
                  >
                    {topBlocks.map((block) => {
                      const startMs = resolveBlockStartMs(block, timeMap.simStartMs);
                      const endMs = resolveBlockEndMs(block, timeMap.simEndMs);
                      const leftPx = toScaledX(startMs);
                      const rightPx = toScaledX(endMs);
                      const widthPx = Math.max(12, rightPx - leftPx);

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
                            selected={selectedBlockId === block.blockId}
                            previewed={previewBlockId === block.blockId}
                            spotlightActive={
                              spotlightGraph ? spotlightGraph.blockIds.has(block.blockId) : false
                            }
                            dimmed={
                              spotlightGraph ? !spotlightGraph.blockIds.has(block.blockId) : false
                            }
                            reducedMotion={reducedMotion}
                            onToggleExpand={handleToggleContainerExpand}
                            onSelectBlock={(id) => {
                              const firstChild = childBlocks.find((c) => !c.isContainer);
                              if (firstChild) onSelectDagBlock(firstChild.blockId);
                              else onSelectDagBlock(id);
                            }}
                          >
                            {childBlocks.map((child) => {
                              const cStart = resolveBlockStartMs(child, startMs);
                              const cEnd = resolveBlockEndMs(child, endMs);
                              const cLeft = toScaledX(cStart) - leftPx;
                              const cWidth = Math.max(12, toScaledX(cEnd) - toScaledX(cStart));
                              return (
                                <TimelineClip
                                  key={child.blockId}
                                  block={child}
                                  leftPx={cLeft}
                                  widthPx={cWidth}
                                  theme={theme}
                                  selected={selectedBlockId === child.blockId}
                                  previewed={previewBlockId === child.blockId}
                                  spotlightActive={
                                    spotlightGraph ? spotlightGraph.blockIds.has(child.blockId) : false
                                  }
                                  dimmed={
                                    spotlightGraph ? !spotlightGraph.blockIds.has(child.blockId) : false
                                  }
                                  interactionMode={interactionMode}
                                  reducedMotion={reducedMotion}
                                  onPreviewBlock={(id) => setPreviewBlockId(id)}
                                  onSelectBlock={(id) => {
                                    setPreviewBlockId(id);
                                    onSelectDagBlock(id);
                                  }}
                                  onActivateBlock={(id) => {
                                    if (interactionMode === 'mobile_two_tap') {
                                      onSetPlayheadSimMs(cStart);
                                    }
                                    onSelectDagBlock(id);
                                  }}
                                />
                              );
                            })}
                          </TimelineNestedClip>
                        );
                      }

                      const laneOffsetPx = trackExpanded ? (block.laneIndex ?? 0) * 30 : 0;
                      return (
                        <div
                          key={block.blockId}
                          className="timeline-deck__clip-slot"
                          style={{ top: `${5 + laneOffsetPx}px` }}
                        >
                          <TimelineClip
                            block={block}
                            leftPx={leftPx}
                            widthPx={widthPx}
                            theme={theme}
                            selected={selectedBlockId === block.blockId}
                            previewed={previewBlockId === block.blockId}
                            spotlightActive={
                              spotlightGraph ? spotlightGraph.blockIds.has(block.blockId) : false
                            }
                            dimmed={
                              spotlightGraph ? !spotlightGraph.blockIds.has(block.blockId) : false
                            }
                            interactionMode={interactionMode}
                            reducedMotion={reducedMotion}
                            onPreviewBlock={(id) => setPreviewBlockId(id)}
                            onSelectBlock={(id) => {
                              setPreviewBlockId(id);
                              onSelectDagBlock(id);
                            }}
                            onActivateBlock={(id) => {
                              if (interactionMode === 'mobile_two_tap') {
                                onSetPlayheadSimMs(startMs);
                              }
                              onSelectDagBlock(id);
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
                reducedMotion={reducedMotion}
              />

              <div
                data-testid="timeline-playhead"
                data-playhead-sim-ms={String(Math.round(playheadSimMs))}
                aria-hidden="true"
                className="timeline-deck__playhead"
                style={{ left: `${playheadX}px` }}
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

    return (
      <div className="timeline-deck__detail-scroll">
        <BlockLogPanel
          theme={theme}
          selectedBlock={selectedBlock ? selectedBlock.panelSelection : null}
          entries={selectedBlock ? selectedBlock.entries : []}
          activeFilter={activeLogFilter}
          onFilterChange={setActiveLogFilter}
          hasMoreCursor={selectedBlock ? selectedBlock.hasMoreCursor : false}
          reducedMotion={reducedMotion}
          compact={layoutMode !== 'horizontal_split'}
        />
      </div>
    );
  };

  const selectedLogCount = selectedBlock ? selectedBlock.entries.length : 0;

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
    const leftWidthPct = logsFolded ? 100 : Math.min(82, Math.max(45, splitRatioPct));
    const nleStyle: CSSProperties = { width: `${leftWidthPct}%` };
    return (
      <div
        data-testid="stage-timeline-deck"
        data-layout-mode={layoutMode}
        data-theme={theme}
        className="timeline-deck timeline-deck--horizontal"
      >
        <div className="timeline-deck__nle-pane" style={nleStyle}>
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
        data-testid="stage-timeline-deck"
        data-layout-mode={layoutMode}
        data-theme={theme}
        className="timeline-deck timeline-deck--vertical"
      >
        <div className="timeline-deck__nle-pane" style={upperStyle}>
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
      </div>
    );
  }

  if (layoutMode === 'mobile_half') {
    return (
      <div
        data-testid="stage-timeline-deck"
        data-layout-mode={layoutMode}
        data-theme={theme}
        className="timeline-deck timeline-deck--mobile-half"
      >
        {toolbar}
        {threadViewOpen && threadPanelSlot ? renderDetailPane() : renderRulerAndTracks()}
      </div>
    );
  }

  return (
    <div
      data-testid="stage-timeline-deck"
      data-layout-mode={layoutMode}
      data-theme={theme}
      className="timeline-deck timeline-deck--mobile-stacked"
    >
      <div className="timeline-deck__nle-pane timeline-deck__nle-pane--mobile-top">
        {toolbar}
        {renderRulerAndTracks()}
      </div>
      <div
        data-testid="timeline-detail-pane"
        className="timeline-deck__detail-pane timeline-deck__detail-pane--mobile-bottom"
      >
        {renderDetailPane()}
      </div>
    </div>
  );
}
