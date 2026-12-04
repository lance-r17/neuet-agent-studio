import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clampApprovalCardPosition } from '../../engine/agentRuntime';
import { AGENT_ROSTER, MODULE_CATALOG } from '../../engine/catalog';
import { collectStationGroups } from '../../engine/coordination';
import type { ToastIcon } from '../../engine/icons';
import {
  computeSnapCandidates,
  getRoomsCenterUV,
  hasRoom,
  pStr,
  ROOM_S,
  screenSvgToWorldUV,
  SLAB_H,
  WALL_H,
  WALL_T,
  wPt,
} from '../../engine/isometric';
import { ROLES_SPEC } from '../../engine/roles';
import {
  deriveAuditorScanBeams,
  deriveRoomExecutionFields,
  interpolateRelayPoint,
  isFloorplanConnectedAfterRemoval,
} from '../../engine/spatialLoops';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  CommandPopoverKind,
  DossierRelayState,
  FloatingFx,
  MobileTabId,
  PendingApprovalGate,
  PickerTarget,
  PropInteractionState,
  PropKey,
  RoomModuleInstance,
  SheetDetent,
  ThemePalette,
} from '../../engine/types';
import type { LabelsMode } from '../../engine/urlHarness';
import type { ViewportMode } from '../../hooks/useViewportMode';
import { buildRoomFurnitureEntries, type DepthItem } from '../furniture/RoomFurnitureRenderer';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import {
  AgentNamePill,
  AgentSprite,
  getAgentDepth,
} from '../sprites/AgentSprite';
import {
  ArcadeFuzzReadoutBadge,
  AuditorScanOverlay,
  BridgeLockStageBadge,
  DossierRelayFloorTrail,
  DossierRelayTokenBadge,
  RoomExecutionFieldOverlay,
  WhiteboardLiveRagBadge,
} from './SpatialLoopOverlays';
import {
  computeMidpointPinchCamera,
  TAP_MAX_TRAVEL_PX,
} from './stageGestures';
import { ApprovalGateOverlayCard } from './ApprovalGateOverlayCard';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const STAGE_OBSTACLE_SELECTORS = [
  '[data-testid="desktop-studio-island"]',
  '[data-testid="desktop-squad-drawer"]',
  '[data-testid="desktop-environment-bar"]',
  '[data-testid="desktop-help-popover"]',
  '[data-testid="desktop-build-panel"]',
  '[data-testid="desktop-inspector-dock"]',
  '[data-testid="desktop-bottom-dock"]',
  '[data-testid="command-agent-popover"]',
  '[data-testid="command-presets-popover"]',
  '[data-testid="viewport-debug-pill"]',
  '[data-testid="arcade-fuzz-readout"]',
  '[data-testid="whiteboard-live-rag-badge"]',
  '[data-testid="output-outbox-station"]',
  '[data-testid="snap-sheet"]',
  '[data-testid="mobile-stage-command-bar"]',
  '#isoSvg [data-agent-bubble]',
].join(', ');

const STAGE_SOFT_OBSTACLE_SELECTORS = [
  '#isoSvg [data-agent]',
  '#isoSvg [data-agent-pill]',
  '#isoSvg [data-testid^="qa-scan-stamp-"]',
].join(', ');

const BRIDGE_LOCK_TOOLTIP =
  'Bridge Room Module · Removing this module would split the Floorplan into unreachable islands';

export interface IsoCanvasProps {
  T: ThemePalette;
  rooms: RoomModuleInstance[];
  spliceMode: boolean;
  pickerTarget: PickerTarget | null;
  propState: PropInteractionState;
  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  agents: Record<AgentId, AgentRuntimeState>;
  selectedAgentId: AgentId;
  walkRipple: { u: number; v: number; ts: number } | null;
  floatingFx: FloatingFx[];
  toast: { icon: ToastIcon; text: string; visible: boolean };
  archivedOutputCount?: number;
  activeDossierRelay?: DossierRelayState | null;
  pendingApprovalGate?: PendingApprovalGate | null;
  inspectorOpen?: boolean;
  squadDrawerOpen?: boolean;
  desktopHelpOpen?: boolean;
  commandPopoverKind?: CommandPopoverKind;
  camX: number;
  camY: number;
  camZoom: number;
  viewportMode?: ViewportMode;
  mobileTab?: MobileTabId;
  sheetDetent?: SheetDetent;
  followSelectedAgent?: boolean;
  labelsMode?: LabelsMode;
  onViewportElement?: (el: HTMLDivElement | null) => void;
  onSetCamera: (camX: number, camY: number, camZoom?: number) => void;
  onStepZoom: (delta: number) => void;
  onFloorClick: (u: number, v: number) => void;
  onPropClick: (
    propKey: PropKey,
    opts: {
      ru?: number | null;
      rv?: number | null;
      subKey?: string;
      clickU?: number;
      clickV?: number;
    },
  ) => void;
  onSelectAgent: (id: AgentId) => void;
  onOpenRoomPicker: (
    ru: number,
    rv: number,
    mode: 'add' | 'replace',
    anchorX: number,
    anchorY: number,
  ) => void;
  onCloseRoomPicker: () => void;
  onRemoveRoom: (ru: number, rv: number) => void;
  onReviewApprovalDraft?: () => void;
  onApproveGate?: () => void;
  onRequestGateRevisions?: (feedback: string) => void;
}

interface ActivePointerRecord {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface PanOrigin {
  startX: number;
  startY: number;
  startCamX: number;
  startCamY: number;
}

interface PinchOrigin {
  startDist: number;
  startMidSvgX: number;
  startMidSvgY: number;
  startCamX: number;
  startCamY: number;
  startZoom: number;
}

function isInteractiveStageEntity(target: Element | null): boolean {
  if (!target) return false;
  return Boolean(
    target.closest('.iso-prop') ||
      target.closest('.iso-agent') ||
      target.closest('.snap-slot') ||
      target.closest('.approval-gate-card') ||
      target.closest('[data-agent]') ||
      target.closest('[data-room-badge]'),
  );
}

export const IsoCanvas: React.FC<IsoCanvasProps> = ({
  T,
  rooms,
  spliceMode,
  pickerTarget,
  propState,
  activeAgentIds,
  agentLoadouts,
  agents,
  selectedAgentId,
  walkRipple,
  floatingFx,
  toast,
  archivedOutputCount = 8,
  activeDossierRelay = null,
  pendingApprovalGate = null,
  inspectorOpen = true,
  squadDrawerOpen = false,
  desktopHelpOpen = false,
  commandPopoverKind = null,
  camX,
  camY,
  camZoom,
  viewportMode = 'desktop',
  mobileTab = 'stage',
  sheetDetent = 'collapsed',
  followSelectedAgent = false,
  labelsMode = 'selected',
  onViewportElement,
  onSetCamera,
  onStepZoom,
  onFloorClick,
  onPropClick,
  onSelectAgent,
  onOpenRoomPicker,
  onCloseRoomPicker,
  onRemoveRoom,
  onReviewApprovalDraft,
  onApproveGate,
  onRequestGateRevisions,
}) => {
  const center = useMemo(() => getRoomsCenterUV(rooms), [rooms]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const camGroupRef = useRef<SVGGElement | null>(null);

  const activePointersRef = useRef<Map<number, ActivePointerRecord>>(new Map());
  const gestureMetaRef = useRef<{
    maxPointers: number;
    panOrigin: PanOrigin | null;
    pinchOrigin: PinchOrigin | null;
  }>({
    maxPointers: 0,
    panOrigin: null,
    pinchOrigin: null,
  });
  const latestCamRef = useRef({ camX, camY, camZoom });
  latestCamRef.current = { camX, camY, camZoom };

  const lastPointerTypeRef = useRef<string>('mouse');
  const suppressNextClickRef = useRef<boolean>(false);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const [tooltip, setTooltip] = useState<{
    text: string;
    clientX: number;
    clientY: number;
    x: number;
    y: number;
  } | null>(null);

  const computeStageTooltipPos = useCallback((clientX: number, clientY: number) => {
    const stageEl = viewportRef.current;
    if (!stageEl) {
      return { x: Math.round(clientX + 14), y: Math.round(clientY - 12) };
    }
    const stageRect = stageEl.getBoundingClientRect();
    const stageW = stageEl.clientWidth || Math.round(stageRect.width);
    const stageH = stageEl.clientHeight || Math.round(stageRect.height);
    const tipEl = tooltipRef.current;
    const tipW = tipEl?.offsetWidth || 180;
    const tipH = tipEl?.offsetHeight || 32;

    const rawX = clientX - stageRect.left + 14;
    const rawY = clientY - stageRect.top - 12;
    const maxX = Math.max(8, stageW - tipW - 8);
    const maxY = Math.max(8, stageH - tipH - 8);
    return {
      x: Math.round(Math.max(8, Math.min(maxX, rawX))),
      y: Math.round(Math.max(8, Math.min(maxY, rawY))),
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current || !viewportRef.current) return;
    const clamped = computeStageTooltipPos(tooltip.clientX, tooltip.clientY);
    if (clamped.x !== tooltip.x || clamped.y !== tooltip.y) {
      setTooltip((prev) => (prev ? { ...prev, ...clamped } : null));
    }
  }, [computeStageTooltipPos, tooltip]);

  const setViewportRefs = useCallback(
    (el: HTMLDivElement | null) => {
      viewportRef.current = el;
      onViewportElement?.(el);
    },
    [onViewportElement],
  );

  const clientToSvgViewBox = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM?.();
    if (svg && ctm && ctm.a > 0) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const local = pt.matrixTransform(ctm.inverse());
      return { x: local.x, y: local.y, scalePxPerSvg: ctm.a };
    }

    const rect = viewportRef.current?.getBoundingClientRect();
    const w = Math.max(1, rect?.width ?? 1520);
    const h = Math.max(1, rect?.height ?? 760);
    const scale = Math.min(w / 1520, h / 760);
    const cx = (rect?.left ?? 0) + w * 0.5;
    const cy = (rect?.top ?? 0) + h * 0.5;
    return {
      x: (clientX - cx) / scale,
      y: 80 + (clientY - cy) / scale,
      scalePxPerSvg: scale,
    };
  }, []);

  const clientEventToWorldUV = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      const camG = camGroupRef.current;
      const ctm = camG && camG.getScreenCTM();
      if (svg && ctm && ctm.a > 0) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const localPt = pt.matrixTransform(ctm.inverse());
        return screenSvgToWorldUV(localPt.x, localPt.y, center);
      }
      const vb = clientToSvgViewBox(clientX, clientY);
      const { camX: cx, camY: cy, camZoom: cz } = latestCamRef.current;
      const safeZ = cz > 0 ? cz : 1;
      return screenSvgToWorldUV((vb.x - cx) / safeZ, (vb.y - cy) / safeZ, center);
    },
    [center, clientToSvgViewBox],
  );

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      onStepZoom(e.deltaY < 0 ? 0.08 : -0.08);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [onStepZoom]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType) {
        lastPointerTypeRef.current = e.pointerType;
      }
      if (lastPointerTypeRef.current === 'mouse') {
        setTooltip((prev) => {
          if (!prev) return null;
          const pos = computeStageTooltipPos(e.clientX, e.clientY);
          return {
            ...prev,
            clientX: e.clientX,
            clientY: e.clientY,
            ...pos,
          };
        });
      } else {
        setTooltip(null);
      }

      const pointers = activePointersRef.current;
      const rec = pointers.get(e.pointerId);
      if (!rec) return;
      rec.curX = e.clientX;
      rec.curY = e.clientY;

      const meta = gestureMetaRef.current;
      if (pointers.size >= 2 && meta.pinchOrigin) {
        const [p1, p2] = Array.from(pointers.values());
        const curDist = Math.hypot(p2.curX - p1.curX, p2.curY - p1.curY);
        const curMid = clientToSvgViewBox(
          (p1.curX + p2.curX) * 0.5,
          (p1.curY + p2.curY) * 0.5,
        );
        const next = computeMidpointPinchCamera({
          ...meta.pinchOrigin,
          curDist,
          curMidSvgX: curMid.x,
          curMidSvgY: curMid.y,
        });
        suppressNextClickRef.current = true;
        onSetCamera(next.camX, next.camY, next.zoom);
        return;
      }

      if (pointers.size === 1 && meta.maxPointers === 1 && meta.panOrigin) {
        const travel = Math.hypot(
          e.clientX - meta.panOrigin.startX,
          e.clientY - meta.panOrigin.startY,
        );
        if (travel > TAP_MAX_TRAVEL_PX) {
          suppressNextClickRef.current = true;
          const { scalePxPerSvg } = clientToSvgViewBox(e.clientX, e.clientY);
          const safeScale = scalePxPerSvg > 0 ? scalePxPerSvg : 1;
          const dxSvg = (e.clientX - meta.panOrigin.startX) / safeScale;
          const dySvg = (e.clientY - meta.panOrigin.startY) / safeScale;
          onSetCamera(
            +(meta.panOrigin.startCamX + dxSvg).toFixed(2),
            +(meta.panOrigin.startCamY + dySvg).toFixed(2),
          );
        }
      }
    };

    const finishPointer = (e: PointerEvent, cancelled: boolean) => {
      const pointers = activePointersRef.current;
      const rec = pointers.get(e.pointerId);
      if (!rec) return;
      pointers.delete(e.pointerId);

      const meta = gestureMetaRef.current;
      if (!cancelled) {
        const travel = Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY);
        const isTap = meta.maxPointers === 1 && travel <= TAP_MAX_TRAVEL_PX;
        if (isTap && viewportRef.current?.contains(e.target as Node)) {
          const targetEl = e.target instanceof Element ? e.target : null;
          if (!isInteractiveStageEntity(targetEl)) {
            if (!spliceMode && !pickerTarget && selectedAgentId) {
              const clickUV = clientEventToWorldUV(e.clientX, e.clientY);
              if (clickUV) {
                const ru = Math.floor(clickUV.u / ROOM_S);
                const rv = Math.floor(clickUV.v / ROOM_S);
                if (hasRoom(rooms, ru, rv)) {
                  onFloorClick(clickUV.u, clickUV.v);
                }
              }
            }
          }
        }
      }

      if (pointers.size === 1) {
        const [rem] = Array.from(pointers.values());
        meta.pinchOrigin = null;
        meta.panOrigin = {
          startX: rem.curX,
          startY: rem.curY,
          startCamX: latestCamRef.current.camX,
          startCamY: latestCamRef.current.camY,
        };
      } else if (pointers.size === 0) {
        meta.maxPointers = 0;
        meta.panOrigin = null;
        meta.pinchOrigin = null;
        if (suppressNextClickRef.current) {
          setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 0);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => finishPointer(e, false);
    const onPointerCancel = (e: PointerEvent) => finishPointer(e, true);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [
    clientEventToWorldUV,
    clientToSvgViewBox,
    computeStageTooltipPos,
    onFloorClick,
    onSetCamera,
    pickerTarget,
    rooms,
    selectedAgentId,
    spliceMode,
  ]);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType) {
      lastPointerTypeRef.current = e.pointerType;
      if (e.pointerType !== 'mouse') {
        setTooltip(null);
      }
    }

    const pointers = activePointersRef.current;
    pointers.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
    });

    const meta = gestureMetaRef.current;
    meta.maxPointers = Math.max(meta.maxPointers, pointers.size);

    const targetEl = e.target instanceof Element ? e.target : null;
    const onEntity = isInteractiveStageEntity(targetEl);

    if (pointers.size === 1) {
      if (!onEntity && pickerTarget && viewportMode === 'desktop') {
        onCloseRoomPicker();
      }
      meta.panOrigin = {
        startX: e.clientX,
        startY: e.clientY,
        startCamX: camX,
        startCamY: camY,
      };
    } else if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      const startDist = Math.hypot(p2.curX - p1.curX, p2.curY - p1.curY);
      const startMid = clientToSvgViewBox(
        (p1.curX + p2.curX) * 0.5,
        (p1.curY + p2.curY) * 0.5,
      );
      meta.pinchOrigin = {
        startDist,
        startMidSvgX: startMid.x,
        startMidSvgY: startMid.y,
        startCamX: camX,
        startCamY: camY,
        startZoom: camZoom,
      };
      suppressNextClickRef.current = true;
    }
  };

  const handleViewportClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
      suppressNextClickRef.current = false;
    }
  };

  const handleHoverTip = useCallback(
    (text: string, ev: React.MouseEvent) => {
      if (pickerTarget || lastPointerTypeRef.current !== 'mouse') return;
      const pos = computeStageTooltipPos(ev.clientX, ev.clientY);
      setTooltip({ text, clientX: ev.clientX, clientY: ev.clientY, ...pos });
    },
    [computeStageTooltipPos, pickerTarget],
  );

  const handleHideTip = useCallback(() => {
    setTooltip(null);
  }, []);

  const handlePropClickInternal = useCallback(
    (
      propKey: PropKey,
      ev: React.MouseEvent,
      ru?: number | null,
      rv?: number | null,
      subKey?: string,
    ) => {
      ev.stopPropagation();
      const clickUV = clientEventToWorldUV(ev.clientX, ev.clientY);
      onPropClick(propKey, {
        ru,
        rv,
        subKey,
        clickU: clickUV?.u,
        clickV: clickUV?.v,
      });
    },
    [clientEventToWorldUV, onPropClick],
  );

  const handleSelectAgentInternal = useCallback(
    (id: AgentId, ev: React.MouseEvent) => {
      ev.stopPropagation();
      onSelectAgent(id);
    },
    [onSelectAgent],
  );

  const sortedRooms = useMemo(
    () => [...rooms].sort((a, b) => a.ru + a.rv - (b.ru + b.rv)),
    [rooms],
  );

  const seatedByChairSlot = useMemo(() => {
    const map = new Map<string, AgentRuntimeState>();
    for (const id of activeAgentIds) {
      const ag = agents[id];
      if (ag && (!ag.path || ag.path.length === 0) && ag.chairSlot) {
        map.set(ag.chairSlot, ag);
      }
    }
    return map;
  }, [activeAgentIds, agents]);

  const wallAndFurnitureQueue = useMemo(() => {
    const queue: DepthItem[] = [];

    for (const room of sortedRooms) {
      const { ru, rv } = room;
      const u0 = ru * ROOM_S;
      const v0 = rv * ROOM_S;

      if (!hasRoom(rooms, ru, rv - 1)) {
        const segLen = ROOM_S / 4;
        for (let k = 0; k < 4; k++) {
          const ua = u0 + k * segLen;
          const ub = ua + segLen;
          const uStartCap = k === 0 && !hasRoom(rooms, ru - 1, rv) ? u0 - WALL_T : ua;
          const showFrontEnd = k === 3 && !hasRoom(rooms, ru + 1, rv);

          const inPts = [
            wPt(ua, v0, 0, center),
            wPt(ub, v0, 0, center),
            wPt(ub, v0, WALL_H, center),
            wPt(ua, v0, WALL_H, center),
          ];
          const capPts = [
            wPt(uStartCap, v0 - WALL_T, WALL_H, center),
            wPt(uStartCap, v0, WALL_H, center),
            wPt(ub, v0, WALL_H, center),
            wPt(ub, v0 - WALL_T, WALL_H, center),
          ];
          const endPts = [
            wPt(ub, v0 - WALL_T, -SLAB_H, center),
            wPt(ub, v0, -SLAB_H, center),
            wPt(ub, v0, WALL_H, center),
            wPt(ub, v0 - WALL_T, WALL_H, center),
          ];
          const s1 = wPt(ub - 0.06, v0 + 0.02, WALL_H - 6, center);
          const s2 = wPt(ua + 0.06, v0 + 0.02, WALL_H - 6, center);
          const dado1 = wPt(ub, v0 + 0.02, 12, center);
          const dado2 = wPt(ua, v0 + 0.02, 12, center);

          queue.push({
            key: `wall_nw_${ru}_${rv}_${k}`,
            depth: (ua + ub) * 0.5 + v0 - 0.15,
            node: (
              <g>
                <polygon
                  points={pStr(inPts)}
                  fill={T.wallNW}
                  stroke={T.ink}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                <line
                  x1={dado1.x}
                  y1={dado1.y}
                  x2={dado2.x}
                  y2={dado2.y}
                  stroke={T.ink}
                  strokeWidth={1.2}
                  opacity={0.45}
                />
                <line
                  x1={s1.x}
                  y1={s1.y}
                  x2={s2.x}
                  y2={s2.y}
                  stroke={T.trimStrip}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  filter={T.trimGlow ? 'url(#neonGlow)' : undefined}
                />
                {showFrontEnd ? (
                  <polygon
                    points={pStr(endPts)}
                    fill={T.wallOuter}
                    stroke={T.ink}
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                ) : null}
                <polygon
                  points={pStr(capPts)}
                  fill={T.wallCap}
                  stroke={T.ink}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              </g>
            ),
          });
        }
      }

      if (!hasRoom(rooms, ru - 1, rv)) {
        const segLen = ROOM_S / 4;
        for (let k = 0; k < 4; k++) {
          const va = v0 + k * segLen;
          const vb = va + segLen;
          const vStartCap = k === 0 && !hasRoom(rooms, ru, rv - 1) ? v0 - WALL_T : va;
          const showFrontEnd = k === 3 && !hasRoom(rooms, ru, rv + 1);
          const stripCol = T.trimStripAlt && (ru + rv) % 2 === 1 ? T.trimStripAlt : T.trimStrip;

          const inPts = [
            wPt(u0, va, 0, center),
            wPt(u0, vb, 0, center),
            wPt(u0, vb, WALL_H, center),
            wPt(u0, va, WALL_H, center),
          ];
          const capPts = [
            wPt(u0 - WALL_T, vStartCap, WALL_H, center),
            wPt(u0, vStartCap, WALL_H, center),
            wPt(u0, vb, WALL_H, center),
            wPt(u0 - WALL_T, vb, WALL_H, center),
          ];
          const endPts = [
            wPt(u0 - WALL_T, vb, -SLAB_H, center),
            wPt(u0, vb, -SLAB_H, center),
            wPt(u0, vb, WALL_H, center),
            wPt(u0 - WALL_T, vb, WALL_H, center),
          ];
          const s1 = wPt(u0 + 0.02, va + 0.06, WALL_H - 6, center);
          const s2 = wPt(u0 + 0.02, vb - 0.06, WALL_H - 6, center);
          const dado1 = wPt(u0 + 0.02, va, 12, center);
          const dado2 = wPt(u0 + 0.02, vb, 12, center);

          queue.push({
            key: `wall_ne_${ru}_${rv}_${k}`,
            depth: u0 + (va + vb) * 0.5 - 0.15,
            node: (
              <g>
                <polygon
                  points={pStr(inPts)}
                  fill={T.wallNE}
                  stroke={T.ink}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                <line
                  x1={dado1.x}
                  y1={dado1.y}
                  x2={dado2.x}
                  y2={dado2.y}
                  stroke={T.ink}
                  strokeWidth={1.2}
                  opacity={0.45}
                />
                <line
                  x1={s1.x}
                  y1={s1.y}
                  x2={s2.x}
                  y2={s2.y}
                  stroke={stripCol}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  filter={T.trimGlow ? 'url(#neonGlow)' : undefined}
                />
                {showFrontEnd ? (
                  <polygon
                    points={pStr(endPts)}
                    fill={T.wallOuter}
                    stroke={T.ink}
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                ) : null}
                <polygon
                  points={pStr(capPts)}
                  fill={T.wallCap}
                  stroke={T.ink}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              </g>
            ),
          });
        }
      }

      queue.push(
        ...buildRoomFurnitureEntries(
          room,
          rooms,
          T,
          center,
          propState,
          seatedByChairSlot,
          agentLoadouts,
          false,
          handlePropClickInternal,
          handleHoverTip,
          handleHideTip,
          {
            activeAgentIds,
            agents,
            archivedOutputCount,
            activeDossierRelay,
          },
        ),
      );
    }

    return queue;
  }, [
    T,
    activeAgentIds,
    activeDossierRelay,
    agentLoadouts,
    agents,
    archivedOutputCount,
    center,
    handleHideTip,
    handleHoverTip,
    handlePropClickInternal,
    propState,
    rooms,
    seatedByChairSlot,
    sortedRooms,
  ]);

  const showAllLabels = labelsMode === 'all';

  const depthSortedAll = useMemo(() => {
    const combined: DepthItem[] = [...wallAndFurnitureQueue];
    for (const id of activeAgentIds) {
      const ag = agents[id];
      if (!ag) continue;
      const isSelected = selectedAgentId === id;
      const ld = agentLoadouts[id];
      combined.push({
        key: `agent_${id}`,
        depth: getAgentDepth(ag),
        node: (
          <AgentSprite
            ag={ag}
            loadout={ld}
            T={T}
            center={center}
            isSelected={isSelected}
            onSelect={handleSelectAgentInternal}
            onHoverTip={handleHoverTip}
            onHideTip={handleHideTip}
            showSelectionRing={isSelected}
            showFloorDot={!isSelected && !showAllLabels}
            floorDotColor={ROLES_SPEC[ld.role].color}
            suppressBubble={pendingApprovalGate?.agentId === id}
          />
        ),
      });
    }
    combined.sort((a, b) => a.depth - b.depth);
    return combined;
  }, [
    T,
    activeAgentIds,
    agentLoadouts,
    agents,
    center,
    handleHideTip,
    handleHoverTip,
    handleSelectAgentInternal,
    pendingApprovalGate?.agentId,
    selectedAgentId,
    showAllLabels,
    wallAndFurnitureQueue,
  ]);

  const snapCandidates = useMemo(
    () => (spliceMode ? computeSnapCandidates(rooms) : []),
    [rooms, spliceMode],
  );

  const stationGroups = useMemo(() => collectStationGroups(rooms), [rooms]);

  const executionFields = useMemo(
    () => deriveRoomExecutionFields(rooms, activeAgentIds, agents, agentLoadouts),
    [rooms, activeAgentIds, agents, agentLoadouts],
  );

  const auditorScanBeams = useMemo(
    () => deriveAuditorScanBeams(rooms, stationGroups, activeAgentIds, agents, agentLoadouts),
    [rooms, stationGroups, activeAgentIds, agents, agentLoadouts],
  );

  const relayTrailPoints = useMemo(
    () =>
      activeDossierRelay
        ? activeDossierRelay.waypoints.map((wp) => wPt(wp.u, wp.v, 1.5, center))
        : [],
    [activeDossierRelay, center],
  );

  const relayTokenPoint = useMemo(() => {
    if (!activeDossierRelay) return null;
    const uv = interpolateRelayPoint(
      activeDossierRelay.waypoints,
      activeDossierRelay.progress,
    );
    return wPt(uv.u, uv.v, 28, center);
  }, [activeDossierRelay, center]);

  const foregroundStageBadges = useMemo(() => {
    const badges: React.ReactNode[] = [];

    for (const room of sortedRooms) {
      if (room.kind !== 'pitch') continue;
      const { ru, rv } = room;
      const boardGroupKey = `${ru}_${rv}_board_grp`;
      const holoGroupKey = `${ru}_${rv}_holo_grp`;
      const liveRagActive = activeAgentIds.some((id) => {
        const ag = agents[id];
        const ld = agentLoadouts[id];
        return Boolean(
          ag &&
            (!ag.path || ag.path.length === 0) &&
            (ag.groupKey === boardGroupKey || ag.groupKey === holoGroupKey) &&
            ld?.role === 'strategist' &&
            ld?.mcp === 'mcp_search',
        );
      });
      if (!liveRagActive) continue;

      const wu0 = ru * ROOM_S + 0.68;
      const wv0 = rv * ROOM_S + 0.68;
      const anchor = wPt(wu0 + 1.8, wv0, T.id === 'cyber' ? 88 : 74, center);
      badges.push(
        <WhiteboardLiveRagBadge
          key={`live_rag_${ru}_${rv}`}
          active={true}
          T={T}
          x={anchor.x}
          y={anchor.y}
        />,
      );
    }

    for (const field of executionFields) {
      if (field.kind !== 'redteam_fuzz') continue;
      const u0 = field.ru * ROOM_S;
      const v0 = field.rv * ROOM_S;
      const anchor = wPt(u0 + 1.25, v0 + 2.65, 92, center);
      badges.push(
        <ArcadeFuzzReadoutBadge
          key={`fuzz_readout_${field.roomKey}`}
          x={anchor.x}
          y={anchor.y}
          T={T}
          active={field.active || propState.arcadeScreen === 2}
          label="FUZZ RIG · 99.6% SAFE"
        />,
      );
    }

    return badges;
  }, [
    T,
    activeAgentIds,
    agentLoadouts,
    agents,
    center,
    executionFields,
    propState.arcadeScreen,
    sortedRooms,
  ]);

  const isAgentMoving = useMemo(
    () => activeAgentIds.some((id) => Boolean(agents[id]?.path?.length)),
    [activeAgentIds, agents],
  );

  const overlayLayerRef = useRef<HTMLDivElement | null>(null);
  const gateAgent = pendingApprovalGate ? agents[pendingApprovalGate.agentId] : undefined;

  const fallbackGateBox = useMemo(() => {
    if (!pendingApprovalGate || !gateAgent) return null;
    const anchorSvg = wPt(gateAgent.u, gateAgent.v, (gateAgent.z || 0) + 68, center);
    const stageW = viewportMode === 'mobile' ? 390 : 1440;
    const stageH = viewportMode === 'mobile' ? 736 : 900;
    const scale = Math.min(stageW / 1520, stageH / 760);
    const vbX = camX + anchorSvg.x * camZoom;
    const vbY = camY + anchorSvg.y * camZoom;
    const anchorX = stageW * 0.5 + vbX * scale;
    const anchorY = stageH * 0.5 + (vbY - 80) * scale;

    return clampApprovalCardPosition({
      anchorX,
      anchorY,
      stageWidth: stageW,
      stageHeight: stageH,
      viewportMode,
      inspectorOpen,
      spliceMode,
      squadDrawerOpen,
      sheetDetent,
    });
  }, [
    camX,
    camY,
    camZoom,
    center,
    gateAgent,
    inspectorOpen,
    pendingApprovalGate,
    sheetDetent,
    spliceMode,
    squadDrawerOpen,
    viewportMode,
  ]);

  const [measuredGateBox, setMeasuredGateBox] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);

  const recomputeGateOverlayPosition = useCallback(() => {
    if (!pendingApprovalGate || !gateAgent) {
      setMeasuredGateBox((prev) => (prev !== null ? null : prev));
      return;
    }
    const vpEl = viewportRef.current;
    const svg = svgRef.current;
    const camG = camGroupRef.current;
    if (!vpEl || !svg || !camG) return;

    const vpRect = vpEl.getBoundingClientRect();
    const stageW = vpEl.clientWidth || Math.round(vpRect.width) || (viewportMode === 'mobile' ? 390 : 1440);
    const stageH = vpEl.clientHeight || Math.round(vpRect.height) || (viewportMode === 'mobile' ? 736 : 900);

    const anchorSvg = wPt(gateAgent.u, gateAgent.v, (gateAgent.z || 0) + 68, center);
    let anchorX: number;
    let anchorY: number;

    const ctm = camG.getScreenCTM?.();
    if (ctm && ctm.a > 0) {
      const pt = svg.createSVGPoint();
      pt.x = anchorSvg.x;
      pt.y = anchorSvg.y;
      const screenPt = pt.matrixTransform(ctm);
      anchorX = screenPt.x - vpRect.left;
      anchorY = screenPt.y - vpRect.top;
    } else {
      const scale = Math.min(stageW / 1520, stageH / 760);
      const vbX = camX + anchorSvg.x * camZoom;
      const vbY = camY + anchorSvg.y * camZoom;
      anchorX = stageW * 0.5 + vbX * scale;
      anchorY = stageH * 0.5 + (vbY - 80) * scale;
    }

    const cardEl = overlayLayerRef.current?.querySelector(
      '[data-testid="approval-gate-card"]',
    ) as HTMLElement | null;
    const cardHeight = cardEl?.offsetHeight || (viewportMode === 'mobile' ? 178 : 184);

    let safeLeft = 0;
    let safeRight = 0;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const rootComputed = window.getComputedStyle(document.documentElement);
      safeLeft = parseFloat(rootComputed.getPropertyValue('--safe-area-left')) || 0;
      safeRight = parseFloat(rootComputed.getPropertyValue('--safe-area-right')) || 0;
    }

    const rootContainer = (vpEl.closest('#root') ?? document.body) as Element;
    const obstacles: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    for (const el of Array.from(rootContainer.querySelectorAll(STAGE_OBSTACLE_SELECTORS))) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      obstacles.push({
        left: rect.left - vpRect.left,
        top: rect.top - vpRect.top,
        right: rect.right - vpRect.left,
        bottom: rect.bottom - vpRect.top,
      });
    }

    const softObstacles: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    for (const el of Array.from(rootContainer.querySelectorAll(STAGE_SOFT_OBSTACLE_SELECTORS))) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      softObstacles.push({
        left: rect.left - vpRect.left,
        top: rect.top - vpRect.top,
        right: rect.right - vpRect.left,
        bottom: rect.bottom - vpRect.top,
      });
    }

    const bottomBarSelector =
      viewportMode === 'mobile'
        ? '[data-testid="mobile-stage-command-bar"]'
        : '[data-testid="desktop-bottom-dock"]';
    const bottomBarEl = rootContainer.querySelector(bottomBarSelector) as HTMLElement | null;
    let bottomChromeReserve: number | undefined;
    if (bottomBarEl) {
      const barRect = bottomBarEl.getBoundingClientRect();
      if (barRect.width > 0 && barRect.height > 0) {
        const measuredReserve = Math.round(vpRect.bottom - barRect.top + 6);
        if (measuredReserve > 0) {
          bottomChromeReserve = measuredReserve;
        }
      }
    }

    const clamped = clampApprovalCardPosition({
      anchorX,
      anchorY,
      stageWidth: stageW,
      stageHeight: stageH,
      viewportMode,
      cardHeight,
      inspectorOpen,
      spliceMode,
      squadDrawerOpen,
      sheetDetent,
      safeAreaLeft: safeLeft,
      safeAreaRight: safeRight,
      bottomChromeReserve,
      obstacles,
      softObstacles,
    });

    setMeasuredGateBox((prev) =>
      prev &&
      prev.left === clamped.left &&
      prev.top === clamped.top &&
      prev.width === clamped.width
        ? prev
        : clamped,
    );
  }, [
    camX,
    camY,
    camZoom,
    center,
    gateAgent,
    inspectorOpen,
    pendingApprovalGate,
    sheetDetent,
    spliceMode,
    squadDrawerOpen,
    viewportMode,
  ]);

  useIsomorphicLayoutEffect(() => {
    recomputeGateOverlayPosition();
  }, [
    recomputeGateOverlayPosition,
    desktopHelpOpen,
    commandPopoverKind,
    T.id,
  ]);

  useIsomorphicLayoutEffect(() => {
    const vpEl = viewportRef.current;
    if (!vpEl || !pendingApprovalGate) {
      return undefined;
    }
    const ro =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            recomputeGateOverlayPosition();
          })
        : null;
    if (ro) {
      ro.observe(vpEl);
      const cardEl = overlayLayerRef.current?.querySelector('[data-testid="approval-gate-card"]');
      if (cardEl) {
        ro.observe(cardEl);
      }
      const rootEl = vpEl.closest('#root') ?? document.body;
      for (const chromeEl of Array.from(
        rootEl.querySelectorAll(
          '.desktop-left-column, .desktop-right-column, .desktop-bottom-dock, [data-testid="mobile-stage-command-bar"], [data-testid="command-agent-popover"], [data-testid="command-presets-popover"]',
        ),
      )) {
        ro.observe(chromeEl);
      }
    }

    const mo =
      typeof MutationObserver === 'function' && typeof document !== 'undefined'
        ? new MutationObserver(() => {
            recomputeGateOverlayPosition();
          })
        : null;
    if (mo) {
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style', 'class'],
      });
      if (document.head) {
        mo.observe(document.head, { childList: true });
      }
    }

    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [pendingApprovalGate, commandPopoverKind, recomputeGateOverlayPosition]);

  const activeGateBox = measuredGateBox ?? fallbackGateBox;

  return (
    <div
      id="stageViewport"
      ref={setViewportRefs}
      data-viewport-mode={viewportMode}
      data-mobile-tab={mobileTab}
      data-sheet-detent={sheetDetent}
      data-selected-agent={selectedAgentId}
      data-follow-agent={followSelectedAgent ? 'true' : 'false'}
      data-agent-moving={isAgentMoving ? 'true' : 'false'}
      onPointerDown={handleViewportPointerDown}
      onClickCapture={handleViewportClickCapture}
      style={{ touchAction: 'none' }}
      className="flex-1 min-w-0 relative overflow-hidden cursor-grab active:cursor-grabbing"
    >
      <svg
        id="isoSvg"
        ref={svgRef}
        className="w-full h-full"
        viewBox="-760 -300 1520 760"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs id="svgDefs">
          <filter id="floorDrop" x="-25%" y="-25%" width="150%" height="160%">
            <feDropShadow
              dx={0}
              dy={14}
              stdDeviation={12}
              floodColor="#090814"
              floodOpacity={T.id === 'cyber' ? 0.62 : 0.14}
            />
          </filter>
          <filter id="softDrop" x="-20%" y="-20%" width="140%" height="145%">
            <feDropShadow
              dx={0}
              dy={4}
              stdDeviation={3}
              floodColor="#0f172a"
              floodOpacity={T.id === 'cyber' ? 0.35 : 0.11}
            />
          </filter>
          <filter id="neonGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={2.4} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="lampAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={T.lampShade} stopOpacity={propState.lampOn ? 0.62 : 0} />
            <stop offset="100%" stopColor={T.lampShade} stopOpacity={0} />
          </radialGradient>
          <linearGradient id="holoGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.76} />
            <stop offset="100%" stopColor="#a855f7" stopOpacity={0.22} />
          </linearGradient>
        </defs>

        <g
          id="cameraGroup"
          ref={camGroupRef}
          transform={`translate(${camX}, ${camY}) scale(${camZoom})`}
        >
          {/* Floor Shadows */}
          <g id="floorShadowLayer">
            {sortedRooms.map(({ ru, rv }) => {
              const u0 = ru * ROOM_S;
              const v0 = rv * ROOM_S;
              const pts = [
                wPt(u0, v0, 0, center),
                wPt(u0, v0 + ROOM_S, 0, center),
                wPt(u0 + ROOM_S, v0 + ROOM_S, 0, center),
                wPt(u0 + ROOM_S, v0, 0, center),
              ];
              return (
                <polygon
                  key={`sh_${ru}_${rv}`}
                  points={pStr(pts)}
                  fill="#000"
                  filter="url(#floorDrop)"
                  opacity={0.48}
                />
              );
            })}
          </g>

          {/* Floor Slabs, Grids, Thresholds & Outer Skirts */}
          <g id="floorSlabLayer">
            {sortedRooms.map(({ ru, rv }) => {
              const u0 = ru * ROOM_S;
              const v0 = rv * ROOM_S;
              const f00 = wPt(u0, v0, 0, center);
              const f01 = wPt(u0, v0 + ROOM_S, 0, center);
              const f11 = wPt(u0 + ROOM_S, v0 + ROOM_S, 0, center);
              const f10 = wPt(u0 + ROOM_S, v0, 0, center);
              const tileFill = (ru + rv) % 2 === 0 ? T.floorMain : T.floorAlt;
              const isPickerSelected =
                pickerTarget &&
                pickerTarget.mode === 'replace' &&
                pickerTarget.ru === ru &&
                pickerTarget.rv === rv;

              const b10_se = wPt(u0 + ROOM_S, v0, -SLAB_H, center);
              const b11_se = wPt(u0 + ROOM_S, v0 + ROOM_S, -SLAB_H, center);
              const b01_sw = wPt(u0, v0 + ROOM_S, -SLAB_H, center);

              return (
                <g
                  key={`slab_${ru}_${rv}`}
                  data-testid={`stage-room-${ru}-${rv}`}
                  data-room={`${ru},${rv}`}
                >
                  <polygon
                    points={pStr([f00, f01, f11, f10])}
                    fill={tileFill}
                    stroke={isPickerSelected ? T.snapDash : T.floorGrid}
                    strokeWidth={isPickerSelected ? 3 : 1.2}
                  />
                  {[1, 2, 3, 4].map((g) => {
                    const step = (ROOM_S / 5) * g;
                    const a1 = wPt(u0 + step, v0, 0, center);
                    const a2 = wPt(u0 + step, v0 + ROOM_S, 0, center);
                    const b1 = wPt(u0, v0 + step, 0, center);
                    const b2 = wPt(u0 + ROOM_S, v0 + step, 0, center);
                    return (
                      <React.Fragment key={g}>
                        <line
                          x1={a1.x}
                          y1={a1.y}
                          x2={a2.x}
                          y2={a2.y}
                          stroke={T.floorGrid}
                          strokeWidth={1}
                        />
                        <line
                          x1={b1.x}
                          y1={b1.y}
                          x2={b2.x}
                          y2={b2.y}
                          stroke={T.floorGrid}
                          strokeWidth={1}
                        />
                      </React.Fragment>
                    );
                  })}
                  {hasRoom(rooms, ru + 1, rv) ? (
                    <line
                      x1={wPt(u0 + ROOM_S, v0 + 0.45, 0.2, center).x}
                      y1={wPt(u0 + ROOM_S, v0 + 0.45, 0.2, center).y}
                      x2={wPt(u0 + ROOM_S, v0 + ROOM_S - 0.45, 0.2, center).x}
                      y2={wPt(u0 + ROOM_S, v0 + ROOM_S - 0.45, 0.2, center).y}
                      stroke={T.snapDash}
                      strokeWidth={2}
                      strokeDasharray={T.id === 'cyber' ? '6 4' : undefined}
                      opacity={0.55}
                    />
                  ) : null}
                  {hasRoom(rooms, ru, rv + 1) ? (
                    <line
                      x1={wPt(u0 + 0.45, v0 + ROOM_S, 0.2, center).x}
                      y1={wPt(u0 + 0.45, v0 + ROOM_S, 0.2, center).y}
                      x2={wPt(u0 + ROOM_S - 0.45, v0 + ROOM_S, 0.2, center).x}
                      y2={wPt(u0 + ROOM_S - 0.45, v0 + ROOM_S, 0.2, center).y}
                      stroke={T.snapDash}
                      strokeWidth={2}
                      strokeDasharray={T.id === 'cyber' ? '6 4' : undefined}
                      opacity={0.55}
                    />
                  ) : null}
                  {!hasRoom(rooms, ru + 1, rv) ? (
                    <polygon
                      points={pStr([f10, f11, b11_se, b10_se])}
                      fill={T.wallOuter}
                      stroke={T.ink}
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                  ) : null}
                  {!hasRoom(rooms, ru, rv + 1) ? (
                    <polygon
                      points={pStr([f11, f01, b01_sw, b11_se])}
                      fill={T.wallNE}
                      stroke={T.ink}
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                  ) : null}
                </g>
              );
            })}
          </g>

          {/* Room Execution Fields (Focus Suite, Arcade & Supply, Coffee Lounge) */}
          <g id="executionFieldLayer">
            {executionFields.map((field) => {
              const roomInstance = rooms.find(
                (r) => r.ru === field.ru && r.rv === field.rv,
              );
              const roomKind = roomInstance?.kind ?? 'focus';
              const u0 = field.ru * ROOM_S;
              const v0 = field.rv * ROOM_S;
              const pad = 0.36;
              const corners = [
                wPt(u0 + pad, v0 + pad, 0.3, center),
                wPt(u0 + pad, v0 + ROOM_S - pad, 0.3, center),
                wPt(u0 + ROOM_S - pad, v0 + ROOM_S - pad, 0.3, center),
                wPt(u0 + ROOM_S - pad, v0 + pad, 0.3, center),
              ];
              return (
                <RoomExecutionFieldOverlay
                  key={field.roomKey}
                  field={field}
                  roomKind={roomKind}
                  corners={corners}
                  T={T}
                  fuzzReadout=""
                />
              );
            })}
          </g>

          {/* Cross-Room Dossier Relay Floor Trail (z = 1.5) */}
          <g id="dossierRelayFloorLayer">
            {activeDossierRelay ? (
              <DossierRelayFloorTrail
                relay={activeDossierRelay}
                points={relayTrailPoints}
                T={T}
              />
            ) : null}
          </g>

          {/* Walk Target Ripple */}
          <g id="walkTargetLayer">
            {walkRipple ? (
              <g
                transform={`translate(${wPt(walkRipple.u, walkRipple.v, 0.4, center).x}, ${wPt(walkRipple.u, walkRipple.v, 0.4, center).y})`}
              >
                <ellipse
                  cx={0}
                  cy={0}
                  rx={14}
                  ry={6.8}
                  fill="none"
                  stroke={T.snapDash}
                  strokeWidth={2}
                  className="anim-ripple"
                />
                <circle cx={0} cy={0} r={2.5} fill={T.snapDash} />
              </g>
            ) : null}
          </g>

          {/* Snap Ghost Slots in Space Edit Mode */}
          <g id="snapGhostLayer">
            {snapCandidates.map(({ ru, rv }) => {
              const u0 = ru * ROOM_S;
              const v0 = rv * ROOM_S;
              const pad = 0.28;
              const pts = [
                wPt(u0 + pad, v0 + pad, 0, center),
                wPt(u0 + pad, v0 + ROOM_S - pad, 0, center),
                wPt(u0 + ROOM_S - pad, v0 + ROOM_S - pad, 0, center),
                wPt(u0 + ROOM_S - pad, v0 + pad, 0, center),
              ];
              const mid = wPt(u0 + ROOM_S * 0.5, v0 + ROOM_S * 0.5, 4, center);
              const isActiveTarget =
                pickerTarget &&
                pickerTarget.mode === 'add' &&
                pickerTarget.ru === ru &&
                pickerTarget.rv === rv;

              return (
                <g
                  key={`snap_${ru}_${rv}`}
                  className="snap-slot"
                  data-testid={`stage-snap-${ru}-${rv}`}
                  aria-label={`Add room at slot (${ru}, ${rv})`}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onOpenRoomPicker(ru, rv, 'add', ev.clientX, ev.clientY);
                  }}
                >
                  <polygon
                    points={pStr(pts)}
                    fill={T.snapDash}
                    fillOpacity={isActiveTarget ? 0.26 : 0.11}
                    stroke={T.snapDash}
                    strokeWidth={isActiveTarget ? 3 : 2}
                    strokeDasharray={isActiveTarget ? undefined : '8 6'}
                  />
                  <g className="anim-float">
                    <rect
                      x={mid.x - 54}
                      y={mid.y - 14}
                      width={108}
                      height={28}
                      rx={14}
                      fill={isActiveTarget ? '#10b981' : T.snapDash}
                      stroke="#ffffff"
                      strokeWidth={1.4}
                    />
                    <text
                      x={mid.x}
                      y={mid.y + 4}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={11.5}
                      fontWeight={700}
                    >
                      + Add Room
                    </text>
                  </g>
                </g>
              );
            })}
          </g>

          {/* Painter's Algorithm Depth-Sorted Walls + Furniture + Agents */}
          <g id="depthSortedLayer">
            {depthSortedAll.map((item) => (
              <React.Fragment key={item.key}>{item.node}</React.Fragment>
            ))}
          </g>

          {/* Over-the-Shoulder Auditor QA Scan Beams & Stamps */}
          <g id="auditorScanLayer">
            {auditorScanBeams.map((beam) => (
              <AuditorScanOverlay
                key={beam.groupKey}
                beam={beam}
                fromScreen={wPt(beam.fromUV.u, beam.fromUV.v, 30, center)}
                toScreen={wPt(beam.toUV.u, beam.toUV.v, 36, center)}
                T={T}
              />
            ))}
          </g>

          {/* Floating Cross-Room Dossier Relay Token Badge (z = 28) */}
          <g id="dossierRelayTokenLayer">
            {activeDossierRelay && relayTokenPoint ? (
              <DossierRelayTokenBadge
                relay={activeDossierRelay}
                x={relayTokenPoint.x}
                y={relayTokenPoint.y}
                T={T}
              />
            ) : null}
          </g>

          {/* Foreground Stage Readout Badges (LIVE RAG & FUZZ RIG) */}
          <g id="stageBadgeForegroundLayer">{foregroundStageBadges}</g>

          {/* Agent Name Pills / Unselected Hit Targets */}
          <g id="agentLabelLayer">
            {activeAgentIds.map((id) => {
              const ag = agents[id];
              if (!ag) return null;
              return (
                <AgentNamePill
                  key={`lbl_${id}`}
                  ag={ag}
                  loadout={agentLoadouts[id]}
                  T={T}
                  center={center}
                  isSelected={selectedAgentId === id}
                  selectedOnly={!showAllLabels}
                  onSelect={handleSelectAgentInternal}
                />
              );
            })}
          </g>

          {/* Space Edit Mode Swap & Remove Room Badges */}
          <g id="roomBadgeLayer">
            {spliceMode
              ? sortedRooms.map(({ ru, rv, kind }) => {
                  const mod = MODULE_CATALOG[kind];
                  const isBridgeLocked = !isFloorplanConnectedAfterRemoval(rooms, ru, rv);
                  const bp = wPt(
                    ru * ROOM_S + ROOM_S * 0.72,
                    rv * ROOM_S + ROOM_S * 0.72,
                    6,
                    center,
                  );
                  const pillW = rooms.length > 1 ? 140 : 148;
                  const pillX = bp.x - 80;
                  const delCx = pillX + pillW + 14;
                  return (
                    <g
                      key={`badge_${ru}_${rv}`}
                      className="cursor-pointer"
                      data-room-badge={`${ru},${rv}`}
                    >
                      <g
                        data-testid={`stage-swap-${ru}-${rv}`}
                        aria-label={`Swap module at (${ru}, ${rv})`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenRoomPicker(ru, rv, 'replace', ev.clientX, ev.clientY);
                        }}
                      >
                        <rect
                          x={pillX}
                          y={bp.y - 13}
                          width={pillW}
                          height={26}
                          rx={13}
                          fill="#0f172a"
                          fillOpacity={0.9}
                          stroke={T.snapDash}
                          strokeWidth={1.5}
                        />
                        <g
                          transform={`translate(${pillX + 8}, ${bp.y - 6.5})`}
                          className="pointer-events-none"
                        >
                          <VectorIconSvg icon="ui_swap" size={13} theme={T.id} />
                        </g>
                        <g
                          transform={`translate(${pillX + 23}, ${bp.y - 6.5})`}
                          className="pointer-events-none"
                        >
                          <VectorIconSvg icon={mod.icon} size={13} theme={T.id} />
                        </g>
                        <text
                          x={pillX + 40}
                          y={bp.y + 3.8}
                          textAnchor="start"
                          fill="#ffffff"
                          fontSize={10.2}
                          fontWeight={700}
                          className="pointer-events-none"
                        >
                          {mod.name}
                        </text>
                      </g>
                      {rooms.length > 1 ? (
                        <g
                          data-testid={`stage-remove-${ru}-${rv}`}
                          data-bridge-locked={isBridgeLocked ? 'true' : 'false'}
                          aria-disabled={isBridgeLocked ? 'true' : 'false'}
                          aria-label={
                            isBridgeLocked
                              ? `Bridge Room Module locked at (${ru}, ${rv})`
                              : `Remove module at (${ru}, ${rv})`
                          }
                          className={isBridgeLocked ? 'cursor-not-allowed' : 'cursor-pointer'}
                          onMouseEnter={
                            isBridgeLocked
                              ? (ev) => handleHoverTip(BRIDGE_LOCK_TOOLTIP, ev)
                              : undefined
                          }
                          onMouseLeave={isBridgeLocked ? handleHideTip : undefined}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onRemoveRoom(ru, rv);
                          }}
                        >
                          {isBridgeLocked ? (
                            <BridgeLockStageBadge
                              x={delCx}
                              y={bp.y}
                              T={T}
                              roomKey={`${ru}-${rv}`}
                            />
                          ) : (
                            <>
                              <circle
                                cx={delCx}
                                cy={bp.y}
                                r={12}
                                fill="#ef4444"
                                stroke="#ffffff"
                                strokeWidth={1.4}
                              />
                              <path
                                d={`M${delCx - 3.6},${bp.y - 3.6} L${delCx + 3.6},${bp.y + 3.6} M${delCx + 3.6},${bp.y - 3.6} L${delCx - 3.6},${bp.y + 3.6}`}
                                stroke="#ffffff"
                                strokeWidth={2}
                                strokeLinecap="round"
                                className="pointer-events-none"
                              />
                            </>
                          )}
                        </g>
                      ) : null}
                    </g>
                  );
                })
              : null}
          </g>

          {/* Floating Synergy / Equip Popups */}
          <g id="fxLayer">
            {floatingFx.map((fx) => {
              const pt = wPt(fx.u, fx.v, fx.z, center);
              const pillW = Math.max(112, Math.round(fx.text.length * 6.4 + (fx.icon ? 34 : 20)));
              const halfW = pillW / 2;
              return (
                <g key={fx.id} transform={`translate(${pt.x}, ${pt.y})`} className="pointer-events-none">
                  <g className="anim-pop">
                    <rect
                      x={-halfW}
                      y={-11}
                      width={pillW}
                      height={22}
                      rx={11}
                      fill="#0f172a"
                      stroke="#22d3ee"
                      strokeWidth={1.4}
                    />
                    {fx.icon ? (
                      <g transform={`translate(${-halfW + 7}, -7)`}>
                        <VectorIconSvg icon={fx.icon} size={14} theme={T.id} />
                      </g>
                    ) : null}
                    <text
                      x={fx.icon ? 7 : 0}
                      y={3.4}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={9.8}
                      fontWeight={800}
                    >
                      {fx.text}
                    </text>
                  </g>
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {/* Camera-Synchronized HTML Stage Overlay Layer (NEEDS YOU Approval Gate Cards) */}
      <div
        id="stageHtmlOverlayLayer"
        ref={overlayLayerRef}
        className="pointer-events-none absolute inset-0 z-[24] overflow-hidden"
      >
        {pendingApprovalGate && gateAgent && activeGateBox ? (
          <ApprovalGateOverlayCard
            gate={pendingApprovalGate}
            agentName={AGENT_ROSTER[pendingApprovalGate.agentId].name}
            left={activeGateBox.left}
            top={activeGateBox.top}
            width={activeGateBox.width}
            theme={T.id}
            onReviewDraft={() => onReviewApprovalDraft?.()}
            onApprove={() => onApproveGate?.()}
            onRequestRevisions={(feedback) => onRequestGateRevisions?.(feedback)}
          />
        ) : null}
      </div>

      {/* Hover Prop Tooltip (desktop mouse only) */}
      {tooltip && !pickerTarget ? (
        <div
          id="propTooltip"
          ref={tooltipRef}
          className="absolute z-40 pointer-events-none max-w-[calc(100%-16px)] px-3 py-1.5 rounded-xl text-xs font-semibold shadow-xl border"
          style={{
            left: `${tooltip.x}px`,
            top: `${tooltip.y}px`,
            background: 'var(--bg-panel)',
            color: 'var(--text-main)',
            borderColor: 'var(--accent)',
          }}
        >
          {tooltip.text}
        </div>
      ) : null}

      {/* Toast Notification */}
      <div
        id="sceneToast"
        className="pointer-events-none transition-all duration-300 absolute top-16 left-1/2 z-40 px-4 py-2 rounded-full ui-card text-xs font-semibold shadow-xl flex items-center gap-2"
        style={{
          opacity: toast.visible ? 1 : 0,
          transform: toast.visible ? 'translate(-50%, 6px)' : 'translate(-50%, 0px)',
        }}
      >
        <span id="toastIcon" className="inline-flex items-center justify-center shrink-0">
          {toast.icon.kind === 'portrait' ? (
            <FrontPortraitSvg agentId={toast.icon.agentId} size={24} theme={T.id} />
          ) : (
            <VectorIconSvg icon={toast.icon.icon} size={18} theme={T.id} />
          )}
        </span>
        <span id="toastText">{toast.text}</span>
      </div>
    </div>
  );
};
