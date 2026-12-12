import { type ReactElement, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_ROSTER } from '../../engine/catalog';
import { wPt } from '../../engine/isometric';
import type {
  AgentId,
  AgentRuntimeState,
  CenterUV,
  ReplaySpeed,
  SheetDetent,
  StageConversationCallout,
  StageConversationMode,
  StageConversationMood,
  StageQaProbe,
  ThemeId,
} from '../../engine/types';
import type { ViewportMode } from '../../hooks/useViewportMode';

interface StageOverlayRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface StageGateRectInput {
  left: number;
  top: number;
  width: number;
  height?: number;
}

interface ProjectedCalloutAnchor {
  callout: StageConversationCallout;
  x: number;
  y: number;
  pillRect?: StageOverlayRect | null;
}

interface PlacedCalloutBox {
  callout: StageConversationCallout;
  left: number;
  top: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  tailSide: 'bottom' | 'bottom-left' | 'bottom-right' | 'left' | 'right' | 'top';
}

interface PlacedCaptionBox {
  key: string;
  text: string;
  fullLabel: string;
  kind: 'dialogue' | 'qa-verdict';
  verdict?: 'PASS' | 'REVISE';
  mode?: StageConversationMode;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface StageConversationOverlayProps {
  callouts: readonly StageConversationCallout[];
  qaProbes?: readonly StageQaProbe[];
  agents: Partial<Record<AgentId, AgentRuntimeState>>;
  center: CenterUV;
  theme: ThemeId;
  viewportMode: ViewportMode;
  replaySpeed?: ReplaySpeed;
  isReplaying?: boolean;
  suppressedAgentId?: AgentId | null;
  gateBox?: StageGateRectInput | null;
  hasActiveGate?: boolean;
  camGroupRef: RefObject<SVGGElement | null>;
  svgRef?: RefObject<SVGSVGElement | null>;
  viewportRef: RefObject<HTMLDivElement | null>;
  camX: number;
  camY: number;
  camZoom: number;
  inspectorOpen?: boolean;
  squadDrawerOpen?: boolean;
  spliceMode?: boolean;
  sheetDetent?: SheetDetent;
  reducedMotion?: boolean;
}

const FIXED_CHROME_SELECTORS = [
  '.desktop-bottom-dock',
  '[data-testid="desktop-bottom-dock"]',
  '[data-testid="bottom-studio-deck"]',
  '[data-testid="studio-right-workbench"] .studio-right-workbench__card',
  '[data-testid="desktop-inspector-dock"] .desktop-inspector-dock__card',
  '[data-testid="desktop-build-panel"]',
  '[data-testid="desktop-studio-island"]',
  '[data-testid="desktop-squad-drawer"]',
  '[data-testid="runtime-pill"]',
  '[data-testid="runtime-connection-popover"]',
  '[data-testid="desktop-environment-bar"]',
  '[data-testid="desktop-environment-island"]',
  '[data-testid="command-agent-popover"]',
  '[data-testid="command-presets-popover"]',
  '[data-testid="view-switcher-popover"]',
  '[data-testid="desktop-help-popover"]',
  '[data-testid="viewport-debug-pill"]',
  '[data-testid="stage-replay-pill"]',
  '[data-testid="stage-replay-jump-gate"]',
  '[data-testid="background-gate-chip"]',
  '[data-testid="approval-gate-card"]',
  '[data-testid="mobile-top-bar"]',
  '[data-testid="snap-sheet"]',
  '[data-testid="mobile-dock"]',
  '[data-testid="mobile-stage-command-bar"]',
  '[data-testid="mobile-timeline-peek"]',
  '[data-testid="mobile-exit-splice-btn"]',
].join(', ');

const WORLD_OBSTACLE_SELECTORS = [
  '#isoSvg g.iso-agent[data-agent]',
  '#isoSvg [data-agent-pill]',
  '#isoSvg [data-testid="aero-probe-orb"]',
  '#isoSvg [data-testid="aero-probe-verdict"]',
  '#isoSvg [data-testid="voice-projection-bust"]',
  '#isoSvg [data-testid="whiteboard-live-rag-badge"]',
  '#isoSvg [data-testid="arcade-fuzz-readout"]',
  '#isoSvg [data-testid="output-outbox-station"]',
].join(', ');

function boxesOverlap(a: StageOverlayRect, b: StageOverlayRect, pad: number = 6): boolean {
  return (
    a.left < b.right + pad &&
    a.right > b.left - pad &&
    a.top < b.bottom + pad &&
    a.bottom > b.top - pad
  );
}

export function resolveSafeOverlayBounds(input: {
  stageWidth: number;
  stageHeight: number;
  viewportMode: ViewportMode;
  inspectorOpen?: boolean;
  squadDrawerOpen?: boolean;
  spliceMode?: boolean;
  sheetDetent?: SheetDetent;
}): StageOverlayRect {
  const stageW = Math.max(240, Math.round(input.stageWidth));
  const stageH = Math.max(180, Math.round(input.stageHeight));
  if (input.viewportMode === 'mobile') {
    const detent = input.sheetDetent ?? 'collapsed';
    const outerH = stageH + 108;
    const bottomReserve =
      detent === 'full'
        ? Math.round(outerH * 0.72) + 8
        : detent === 'half'
          ? Math.round(outerH * 0.5) - 48
          : detent === 'peek'
            ? 118
            : 54;
    return {
      left: 10,
      top: input.spliceMode ? 48 : 12,
      right: stageW - 10,
      bottom: Math.max(88, stageH - bottomReserve),
    };
  }
  const minLeft = input.squadDrawerOpen ? 314 : 14;
  const inspectorW = Math.min(348, Math.max(308, Math.round(stageW * 0.25)));
  const rightReserve = input.spliceMode
    ? 356
    : input.inspectorOpen
      ? inspectorW + 20
      : 14;
  return {
    left: minLeft,
    top: 56,
    right: Math.max(minLeft + 180, stageW - rightReserve),
    bottom: Math.max(140, stageH - 68),
  };
}

export function estimateCalloutDimensions(
  text: string,
  viewportMode: ViewportMode,
  mood: StageConversationMood,
): { width: number; height: number } {
  const charCount = Math.max(8, text.trim().length);
  const badgeReserve = mood === 'focus' ? 28 : 42;
  if (viewportMode === 'mobile') {
    const width = Math.min(184, Math.max(126, Math.round(charCount * 5.2 + badgeReserve)));
    const innerCharsPerLine = Math.max(14, Math.floor((width - 22) / 5.4));
    const lines = Math.min(2, Math.max(1, Math.ceil(charCount / innerCharsPerLine)));
    const height = lines > 1 ? 52 : 36;
    return { width, height };
  }
  const width = Math.min(224, Math.max(144, Math.round(charCount * 5.8 + badgeReserve)));
  const innerCharsPerLine = Math.max(18, Math.floor((width - 24) / 5.8));
  const lines = Math.min(2, Math.max(1, Math.ceil(charCount / innerCharsPerLine)));
  const height = lines > 1 ? 54 : 38;
  return { width, height };
}

function resolveModeBadgeLabel(mode: StageConversationMode, mood: StageConversationMood): string | null {
  if (mood === 'approved') return 'PASS';
  if (mood === 'revise') return 'REVISE';
  if (mood === 'celebrate') return 'SEAL';
  if (mood === 'question') return 'ASK';
  if (mode === 'holo_comms') return 'COMMS';
  return null;
}

export function placeConversationCallouts(input: {
  anchors: readonly ProjectedCalloutAnchor[];
  bounds: StageOverlayRect;
  obstacles: readonly StageOverlayRect[];
  viewportMode: ViewportMode;
  maxCount?: number;
}): PlacedCalloutBox[] {
  const maxVisible = input.maxCount ?? (input.viewportMode === 'mobile' ? 1 : 2);
  const placed: PlacedCalloutBox[] = [];
  const occupied: StageOverlayRect[] = [...input.obstacles];

  for (const item of input.anchors) {
    if (placed.length >= maxVisible) break;
    const { width, height } = estimateCalloutDimensions(
      item.callout.text,
      input.viewportMode,
      item.callout.mood,
    );
    const pillTop = item.pillRect ? Math.min(item.y, item.pillRect.top) : item.y;
    const clearAboveTop = Math.round(pillTop - height - 12);
    const clearRightLeft = Math.round((item.pillRect?.right ?? item.x + 18) + 12);
    const clearLeftLeft = Math.round((item.pillRect?.left ?? item.x - 18) - width - 12);
    const clearBelowTop = Math.round((item.pillRect?.bottom ?? item.y + 44) + 14);

    const candidates: Array<{
      left: number;
      top: number;
      tailSide: PlacedCalloutBox['tailSide'];
    }> = [
      {
        left: Math.round(item.x - width * 0.5),
        top: clearAboveTop,
        tailSide: 'bottom',
      },
      {
        left: Math.round(item.x - width * 0.8),
        top: clearAboveTop,
        tailSide: 'bottom-right',
      },
      {
        left: Math.round(item.x - width * 0.2),
        top: clearAboveTop,
        tailSide: 'bottom-left',
      },
      {
        left: clearRightLeft,
        top: Math.round(item.y - height * 0.65),
        tailSide: 'left',
      },
      {
        left: clearLeftLeft,
        top: Math.round(item.y - height * 0.65),
        tailSide: 'right',
      },
      {
        left: Math.round(item.x - width * 0.5),
        top: clearBelowTop,
        tailSide: 'top',
      },
    ];

    let chosen: PlacedCalloutBox | null = null;
    for (const candidate of candidates) {
      const clampedLeft = Math.max(
        input.bounds.left,
        Math.min(input.bounds.right - width, candidate.left),
      );
      const clampedTop = Math.max(
        input.bounds.top,
        Math.min(input.bounds.bottom - height, candidate.top),
      );
      const rect: StageOverlayRect = {
        left: clampedLeft,
        top: clampedTop,
        right: clampedLeft + width,
        bottom: clampedTop + height,
      };
      const inBounds =
        rect.left >= input.bounds.left &&
        rect.right <= input.bounds.right &&
        rect.top >= input.bounds.top &&
        rect.bottom <= input.bounds.bottom;
      if (!inBounds) continue;
      const centerDist = Math.hypot(
        (rect.left + rect.right) * 0.5 - item.x,
        (rect.top + rect.bottom) * 0.5 - item.y,
      );
      if (centerDist > 220) continue;
      if (occupied.some((obs) => boxesOverlap(rect, obs, 6))) continue;
      chosen = {
        callout: item.callout,
        left: clampedLeft,
        top: clampedTop,
        width,
        height,
        anchorX: item.x,
        anchorY: item.y,
        tailSide: candidate.tailSide,
      };
      occupied.push(rect);
      break;
    }
    if (chosen) {
      placed.push(chosen);
    }
  }

  return placed;
}

export function placeStageCaption(input: {
  key: string;
  text: string;
  fullLabel: string;
  kind: 'dialogue' | 'qa-verdict';
  verdict?: 'PASS' | 'REVISE';
  mode?: StageConversationMode;
  bounds: StageOverlayRect;
  obstacles: readonly StageOverlayRect[];
  viewportMode: ViewportMode;
}): PlacedCaptionBox | null {
  const maxW = input.viewportMode === 'mobile' ? 320 : 460;
  const availW = input.bounds.right - input.bounds.left;
  if (availW < 150) return null;
  const width = Math.min(maxW, availW);
  const height = 30;
  const centerLeft = Math.round((input.bounds.left + input.bounds.right - width) * 0.5);
  const clampedCenterLeft = Math.max(
    input.bounds.left,
    Math.min(input.bounds.right - width, centerLeft),
  );
  const xCandidates = Array.from(
    new Set([clampedCenterLeft, input.bounds.left, Math.max(input.bounds.left, input.bounds.right - width)]),
  );
  const yCandidates = [
    input.bounds.top + 4,
    input.bounds.top + 42,
    input.bounds.bottom - height - 4,
    input.bounds.bottom - height - 42,
  ];

  for (const top of yCandidates) {
    if (top < input.bounds.top || top + height > input.bounds.bottom) continue;
    for (const left of xCandidates) {
      const rect: StageOverlayRect = {
        left,
        top,
        right: left + width,
        bottom: top + height,
      };
      if (!input.obstacles.some((obs) => boxesOverlap(rect, obs, 6))) {
        return {
          key: input.key,
          text: input.text,
          fullLabel: input.fullLabel,
          kind: input.kind,
          verdict: input.verdict,
          mode: input.mode,
          left,
          top,
          width,
          height,
        };
      }
    }
  }

  return null;
}

function projectHeadAnchor(input: {
  u: number;
  v: number;
  z: number;
  center: CenterUV;
  camGroup: SVGGElement | null;
  svg: SVGSVGElement | null;
  overlayEl: HTMLDivElement | null;
  viewportEl: HTMLDivElement | null;
  camX: number;
  camY: number;
  camZoom: number;
  stageWidth: number;
  stageHeight: number;
}): { x: number; y: number } | null {
  const headSvg = wPt(input.u, input.v, input.z + 76, input.center);
  const refEl = input.overlayEl ?? input.viewportEl;
  const refRect = refEl?.getBoundingClientRect?.();
  const ctm = input.camGroup?.getScreenCTM?.();

  if (ctm && Number.isFinite(ctm.a) && ctm.a > 0) {
    let screenX: number;
    let screenY: number;
    if (input.svg?.createSVGPoint) {
      const pt = input.svg.createSVGPoint();
      pt.x = headSvg.x;
      pt.y = headSvg.y;
      const transformed = pt.matrixTransform(ctm);
      screenX = transformed.x;
      screenY = transformed.y;
    } else {
      screenX = ctm.a * headSvg.x + ctm.c * headSvg.y + ctm.e;
      screenY = ctm.b * headSvg.x + ctm.d * headSvg.y + ctm.f;
    }
    const leftOrigin = refRect?.left ?? 0;
    const topOrigin = refRect?.top ?? 0;
    const x = screenX - leftOrigin;
    const y = screenY - topOrigin;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 6 || x > input.stageWidth - 6 || y < 6 || y > input.stageHeight + 10) {
      return null;
    }
    return { x, y };
  }

  const scale = Math.min(input.stageWidth / 1520, input.stageHeight / 760);
  const vbX = input.camX + headSvg.x * input.camZoom;
  const vbY = input.camY + headSvg.y * input.camZoom;
  const x = input.stageWidth * 0.5 + vbX * scale;
  const y = input.stageHeight * 0.5 + (vbY - 80) * scale;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 6 || x > input.stageWidth - 6 || y < 6 || y > input.stageHeight + 10) {
    return null;
  }
  return { x, y };
}

function collectDomObstacles(
  overlayEl: HTMLDivElement | null,
  viewportMode: ViewportMode,
  gateBox?: StageGateRectInput | null,
): {
  chromeAndWorldObstacles: StageOverlayRect[];
  agentPillRects: Map<string, StageOverlayRect>;
} {
  const obstacles: StageOverlayRect[] = [];
  const agentPillRects = new Map<string, StageOverlayRect>();

  if (gateBox) {
    const estimatedGateH = Math.max(120, gateBox.height ?? (viewportMode === 'mobile' ? 196 : 204));
    obstacles.push({
      left: gateBox.left,
      top: gateBox.top,
      right: gateBox.left + gateBox.width,
      bottom: gateBox.top + estimatedGateH,
    });
  }

  if (!overlayEl || typeof document === 'undefined') {
    return { chromeAndWorldObstacles: obstacles, agentPillRects };
  }
  const overlayRect = overlayEl.getBoundingClientRect?.();
  if (!overlayRect || (overlayRect.width === 0 && overlayRect.height === 0)) {
    return { chromeAndWorldObstacles: obstacles, agentPillRects };
  }

  const rootContainer = overlayEl.closest('#root') ?? document.body;
  const toRelativeRect = (el: Element): StageOverlayRect | null => {
    const r = el.getBoundingClientRect?.();
    if (!r || r.width <= 0 || r.height <= 0) return null;
    return {
      left: r.left - overlayRect.left,
      top: r.top - overlayRect.top,
      right: r.right - overlayRect.left,
      bottom: r.bottom - overlayRect.top,
    };
  };

  for (const el of Array.from(rootContainer.querySelectorAll(FIXED_CHROME_SELECTORS))) {
    const rect = toRelativeRect(el);
    if (rect) obstacles.push(rect);
  }
  for (const el of Array.from(rootContainer.querySelectorAll(WORLD_OBSTACLE_SELECTORS))) {
    const rect = toRelativeRect(el);
    if (!rect) continue;
    obstacles.push(rect);
    const pillAgentId = el.getAttribute('data-agent-pill') ?? el.getAttribute('data-agent');
    if (pillAgentId && el.hasAttribute('data-agent-pill')) {
      agentPillRects.set(pillAgentId, rect);
    }
  }

  return { chromeAndWorldObstacles: obstacles, agentPillRects };
}

function buildCaptionPayload(input: {
  callouts: readonly StageConversationCallout[];
  qaProbes: readonly StageQaProbe[];
  isCaptionSpeed: boolean;
  viewportMode: ViewportMode;
  hasActiveGate: boolean;
  suppressedAgentId?: AgentId | null;
}): {
  key: string;
  text: string;
  fullLabel: string;
  kind: 'dialogue' | 'qa-verdict';
  verdict?: 'PASS' | 'REVISE';
  mode?: StageConversationMode;
} | null {
  const validCallouts = input.callouts.filter(
    (c) => c.text.trim().length > 0 && c.speakerId !== input.suppressedAgentId,
  );

  if (input.isCaptionSpeed && validCallouts.length > 0) {
    const active = [...validCallouts].sort((a, b) => a.cueId.localeCompare(b.cueId) || a.id.localeCompare(b.id))[0];
    const speakerName = AGENT_ROSTER[active.speakerId]?.name ?? active.speakerId;
    const listenerName = active.listenerId ? (AGENT_ROSTER[active.listenerId]?.name ?? active.listenerId) : null;
    const routePrefix = listenerName ? `${speakerName} -> ${listenerName}` : speakerName;
    const extraCount = validCallouts.length > 1 ? ` (+${validCallouts.length - 1})` : '';
    const fullLabel = `${routePrefix}: ${active.text.trim()}${extraCount}`;
    return {
      key: `dialogue:${active.cueId}:${active.speakerId}:${active.text.trim()}`,
      text: fullLabel,
      fullLabel,
      kind: 'dialogue',
      mode: active.mode,
    };
  }

  if (input.viewportMode === 'mobile' && !input.hasActiveGate && validCallouts.length === 0) {
    const resolvedProbe = input.qaProbes.find(
      (probe) =>
        (probe.verdict === 'PASS' || probe.verdict === 'REVISE') &&
        probe.auditorId !== input.suppressedAgentId,
    );
    if (resolvedProbe && (resolvedProbe.verdict === 'PASS' || resolvedProbe.verdict === 'REVISE')) {
      const auditorName = AGENT_ROSTER[resolvedProbe.auditorId]?.name ?? resolvedProbe.auditorId;
      const targetName = AGENT_ROSTER[resolvedProbe.targetId]?.name ?? resolvedProbe.targetId;
      const text = `${auditorName}: QA ${resolvedProbe.verdict} (${targetName})`;
      return {
        key: `qa:${resolvedProbe.id}:${resolvedProbe.verdict}:${resolvedProbe.targetId}`,
        text,
        fullLabel: `${auditorName} verified ${targetName}: QA ${resolvedProbe.verdict}`,
        kind: 'qa-verdict',
        verdict: resolvedProbe.verdict,
      };
    }
  }

  return null;
}

export function StageConversationOverlay({
  callouts,
  qaProbes = [],
  agents,
  center,
  theme,
  viewportMode,
  replaySpeed,
  isReplaying = false,
  suppressedAgentId = null,
  gateBox = null,
  hasActiveGate = false,
  camGroupRef,
  svgRef,
  viewportRef,
  camX,
  camY,
  camZoom,
  inspectorOpen = false,
  squadDrawerOpen = false,
  spliceMode = false,
  sheetDetent = 'collapsed',
  reducedMotion = false,
}: StageConversationOverlayProps): ReactElement | null {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [measureTick, setMeasureTick] = useState(0);

  const isCaptionSpeed = Boolean(isReplaying && (replaySpeed === 3 || replaySpeed === 4));

  useEffect(() => {
    if (callouts.length === 0 && qaProbes.length === 0) return;
    if (typeof window === 'undefined') return;
    const raf = window.requestAnimationFrame(() => {
      setMeasureTick((v) => v + 1);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [callouts, qaProbes, camX, camY, camZoom, viewportMode, sheetDetent, inspectorOpen, squadDrawerOpen, spliceMode]);

  useEffect(() => {
    const vpEl = viewportRef.current;
    if (!vpEl || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => {
      setMeasureTick((v) => v + 1);
    });
    ro.observe(vpEl);
    return () => ro.disconnect();
  }, [viewportRef]);

  const activeCalloutIds = useMemo(() => callouts.map((c) => c.id).join('|'), [callouts]);
  const discreteCaptionKeyRef = useRef<string>('');
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');

  const { placedCallouts, placedCaption } = useMemo(() => {
    const layerEl = layerRef.current;
    const vpEl = viewportRef.current;
    const vpRect = vpEl?.getBoundingClientRect?.();
    const defaultW = viewportMode === 'mobile' ? 390 : 1440;
    const defaultH = viewportMode === 'mobile' ? 736 : 900;
    const stageWidth = vpEl?.clientWidth || Math.round(vpRect?.width ?? 0) || defaultW;
    const stageHeight = vpEl?.clientHeight || Math.round(vpRect?.height ?? 0) || defaultH;

    const bounds = resolveSafeOverlayBounds({
      stageWidth,
      stageHeight,
      viewportMode,
      inspectorOpen,
      squadDrawerOpen,
      spliceMode,
      sheetDetent,
    });

    const { chromeAndWorldObstacles, agentPillRects } = collectDomObstacles(
      layerEl,
      viewportMode,
      gateBox,
    );

    const captionPayload = buildCaptionPayload({
      callouts,
      qaProbes,
      isCaptionSpeed,
      viewportMode,
      hasActiveGate: Boolean(hasActiveGate || gateBox),
      suppressedAgentId,
    });

    if (captionPayload) {
      const placedCap = placeStageCaption({
        ...captionPayload,
        bounds,
        obstacles: chromeAndWorldObstacles,
        viewportMode,
      });
      return {
        placedCallouts: [] as PlacedCalloutBox[],
        placedCaption: placedCap,
      };
    }

    if (isCaptionSpeed) {
      return {
        placedCallouts: [] as PlacedCalloutBox[],
        placedCaption: null as PlacedCaptionBox | null,
      };
    }

    const dedupBySpeaker = new Map<AgentId, StageConversationCallout>();
    for (const c of callouts) {
      if (!c.text.trim()) continue;
      if (suppressedAgentId && c.speakerId === suppressedAgentId) continue;
      const speakerState = agents[c.speakerId];
      if (!speakerState || speakerState.status === 'NEEDS YOU') continue;
      const existing = dedupBySpeaker.get(c.speakerId);
      if (!existing || c.progress >= existing.progress) {
        dedupBySpeaker.set(c.speakerId, c);
      }
    }

    const anchors: ProjectedCalloutAnchor[] = [];
    for (const c of Array.from(dedupBySpeaker.values()).sort((a, b) => a.id.localeCompare(b.id))) {
      const speakerState = agents[c.speakerId];
      if (!speakerState) continue;
      const projected = projectHeadAnchor({
        u: speakerState.u,
        v: speakerState.v,
        z: speakerState.z || 0,
        center,
        camGroup: camGroupRef.current,
        svg: svgRef?.current ?? null,
        overlayEl: layerEl,
        viewportEl: vpEl,
        camX,
        camY,
        camZoom,
        stageWidth,
        stageHeight,
      });
      if (!projected) continue;
      anchors.push({
        callout: c,
        x: projected.x,
        y: projected.y,
        pillRect: agentPillRects.get(c.speakerId) ?? null,
      });
    }

    const placed = placeConversationCallouts({
      anchors,
      bounds,
      obstacles: chromeAndWorldObstacles,
      viewportMode,
    });

    return {
      placedCallouts: placed,
      placedCaption: null as PlacedCaptionBox | null,
    };
  }, [
    activeCalloutIds,
    agents,
    callouts,
    camGroupRef,
    camX,
    camY,
    camZoom,
    center,
    gateBox,
    hasActiveGate,
    inspectorOpen,
    isCaptionSpeed,
    measureTick,
    qaProbes,
    sheetDetent,
    spliceMode,
    squadDrawerOpen,
    suppressedAgentId,
    svgRef,
    viewportMode,
    viewportRef,
  ]);

  useEffect(() => {
    const nextKey = placedCaption ? placedCaption.key : '';
    if (nextKey !== discreteCaptionKeyRef.current) {
      discreteCaptionKeyRef.current = nextKey;
      setLiveAnnouncement(placedCaption ? placedCaption.fullLabel : '');
    }
  }, [placedCaption]);

  if (placedCallouts.length === 0 && !placedCaption && callouts.length === 0 && qaProbes.length === 0) {
    return (
      <div
        ref={layerRef}
        data-testid="stage-conversation-overlay"
        data-theme={theme}
        aria-hidden="true"
        className="stage-conversation-overlay pointer-events-none"
      />
    );
  }

  return (
    <div
      ref={layerRef}
      data-testid="stage-conversation-overlay"
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="stage-conversation-overlay pointer-events-none"
    >
      {placedCallouts.map((box) => {
        const speakerName = AGENT_ROSTER[box.callout.speakerId]?.name ?? box.callout.speakerId;
        const badgeLabel = resolveModeBadgeLabel(box.callout.mode, box.callout.mood);
        return (
          <div
            key={box.callout.id}
            data-testid={`stage-conversation-callout-${box.callout.id}`}
            data-speaker-id={box.callout.speakerId}
            data-mode={box.callout.mode}
            data-mood={box.callout.mood}
            data-tail={box.tailSide}
            data-theme={theme}
            role="note"
            aria-label={`${speakerName}: ${box.callout.text}`}
            className="stage-conversation-callout pointer-events-none"
            style={{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
              maxWidth: `${box.width}px`,
            }}
          >
            <div className="stage-conversation-callout__header">
              <span className="stage-conversation-callout__speaker">{speakerName}</span>
              {badgeLabel ? (
                <span className="stage-conversation-callout__badge">{badgeLabel}</span>
              ) : null}
            </div>
            <div className="stage-conversation-callout__text">{box.callout.text}</div>
            <span
              aria-hidden="true"
              className={`stage-conversation-callout__tail stage-conversation-callout__tail--${box.tailSide}`}
            />
          </div>
        );
      })}

      {placedCaption ? (
        <div
          data-testid="stage-conversation-caption"
          data-caption-kind={placedCaption.kind}
          data-verdict={placedCaption.verdict}
          data-theme={theme}
          title={placedCaption.fullLabel}
          aria-label={placedCaption.fullLabel}
          className="stage-conversation-caption pointer-events-none"
          style={{
            left: `${placedCaption.left}px`,
            top: `${placedCaption.top}px`,
            width: `${placedCaption.width}px`,
          }}
        >
          <span className="stage-conversation-caption__text">{placedCaption.text}</span>
        </div>
      ) : null}

      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </span>
    </div>
  );
}
