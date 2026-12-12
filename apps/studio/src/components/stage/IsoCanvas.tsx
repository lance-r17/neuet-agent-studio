import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clampApprovalCardPosition } from '../../engine/agentRuntime';
import { AGENT_ROSTER, MODULE_CATALOG } from '../../engine/catalog';
import { collectStationGroups } from '../../engine/coordination';
import type { ToastIcon } from '../../engine/icons';
import { resolveCelebrationForOutputKind } from '../../engine/choreography';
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
  computeDroneFlightPose,
  deriveAuditorScanBeams,
  deriveRoomExecutionFields,
  isFloorplanConnectedAfterRemoval,
  resolveCanonicalOutboxPlacement,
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
  ReplayMode,
  ReplaySessionState,
  ReplaySpeed,
  RoomModuleInstance,
  SheetDetent,
  StageQaProbe,
  StageWorldSnapshot,
  ThemePalette,
  TimelineDockSide,
} from '../../engine/types';
import type { LabelsMode } from '../../engine/urlHarness';
import type { ViewportMode } from '../../hooks/useViewportMode';
import { buildRoomFurnitureEntries, type DepthItem, type PropActivationEvent } from '../furniture/RoomFurnitureRenderer';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import {
  AgentNamePill,
  AgentSprite,
  getAgentDepth,
} from '../sprites/AgentSprite';
import { AeroProbeOrbSvg } from './AeroProbeOrbSvg';
import { CelebrationEffectsSvg } from './CelebrationEffectsSvg';
import {
  ReplayFootstepChevrons,
  StagePosturePulseRing,
} from './ChoreographyGlyphs';
import {
  EphemeralHoloRigSvg,
  type EphemeralHoloRigSvgProps,
} from './EphemeralHoloRigSvg';
import { SmartTransferSvg } from './SmartTransferSvg';
import {
  ArcadeFuzzReadoutBadge,
  BridgeLockStageBadge,
  RoomExecutionFieldOverlay,
  WhiteboardLiveRagBadge,
} from './SpatialLoopOverlays';
import { StageConversationOverlay } from './StageConversationOverlay';
import {
  BackgroundGateChip,
  STAGE_REPLAY_DIMMED_OPACITY,
  StageMemoryLens,
  StageReplayPill,
} from './StageReplayChrome';
import {
  computeMidpointPinchCamera,
  TAP_MAX_TRAVEL_PX,
} from './stageGestures';
import { ApprovalGateOverlayCard } from './ApprovalGateOverlayCard';
import { VoiceDirectionArcSvg, VoiceProjectionSvg } from './VoiceProjectionSvg';
import './versionDVisuals.css';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const SUBKEY_FURNITURE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  cmd: ['_cmd_desk', '_cmd_chair', '_cmd'],
  col1: ['_col1'],
  col2: ['_col2'],
  board: ['_board', '_whiteboard'],
  holo: ['_holo'],
  lounge_sofa: ['_sofa', '_lounge_sofa'],
  coffee: ['_coffee'],
  arcade: ['_arcade'],
  outbox: ['_boxes', '_outbox'],
  exec: ['_exec_desk', '_exec_chair', '_exec'],
  focus_chair: ['_chair', '_focus_chair'],
};

function isFurnitureSpotlightMatch(
  itemKey: string,
  roomKey: string,
  targetStationKeys: ReadonlySet<string>,
): boolean {
  for (const key of targetStationKeys) {
    if (itemKey === key || itemKey.startsWith(`${key}_`)) {
      return true;
    }
    if (key.startsWith(`${roomKey}_`)) {
      const sub = key.slice(roomKey.length + 1);
      const aliases = SUBKEY_FURNITURE_ALIASES[sub];
      if (aliases && aliases.some((suffix) => itemKey.includes(`${roomKey}${suffix}`))) {
        return true;
      }
    }
  }
  return false;
}

const STAGE_OBSTACLE_SELECTORS = [
  '[data-testid="desktop-studio-island"]',
  '[data-testid="desktop-squad-drawer"]',
  '[data-testid="runtime-pill"]',
  '[data-testid="runtime-connection-popover"]',
  '[data-testid="desktop-environment-bar"]',
  '[data-testid="desktop-help-popover"]',
  '[data-testid="desktop-build-panel"]',
  '[data-testid="desktop-inspector-dock"]',
  '[data-testid="desktop-bottom-dock"]',
  '[data-testid="bottom-studio-deck"]',
  '[data-testid="studio-right-workbench"]',
  '[data-testid="view-switcher-popover"]',
  '[data-testid="command-agent-popover"]',
  '[data-testid="command-presets-popover"]',
  '[data-testid="viewport-debug-pill"]',
  '[data-testid="arcade-fuzz-readout"]',
  '[data-testid="whiteboard-live-rag-badge"]',
  '[data-testid="output-outbox-station"]',
  '[data-testid="snap-sheet"]',
  '[data-testid="mobile-stage-command-bar"]',
  '[data-testid="stage-replay-pill"]',
  '[data-testid="stage-replay-jump-gate"]',
  '[data-testid="background-gate-chip"]',
].join(', ');

const STAGE_SOFT_OBSTACLE_SELECTORS = [
  '#isoSvg [data-agent]',
  '#isoSvg [data-agent-pill]',
  '#isoSvg [data-testid="aero-probe-orb"]',
  '#isoSvg [data-testid="aero-probe-verdict"]',
  '#isoSvg [data-testid="voice-projection-bust"]',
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
  displayedStage?: StageWorldSnapshot;
  replaySession?: ReplaySessionState | null;
  hasBackgroundGate?: boolean;
  backgroundGateAgentName?: string;
  liveSquadName?: string;
  reducedMotion?: boolean;
  hideReplayPill?: boolean;
  timelineOpen?: boolean;
  timelineDockSide?: TimelineDockSide;
  onReplaySeek?: (progress: number) => void;
  onReplaySpeedChange?: (speed: ReplaySpeed) => void;
  onReplayModeChange?: (mode: ReplayMode) => void;
  onReplayPrevTurn?: () => void;
  onReplayNextTurn?: () => void;
  onReplayTogglePlayback?: () => void;
  onReplayRestart?: () => void;
  onReplayReturnToLive?: () => void;
  onReplayJumpToLiveGate?: () => void;
  onJumpToBackgroundGate?: () => void;
  runtimePopoverOpen?: boolean;
  onYieldRuntimePopoverForGate?: () => void;
  gateMutationsDisabled?: boolean;
  gateMutationsDisabledReason?: string | null;
  gateConflictNotice?: { message: string; recoveryHint?: string } | null;
  onRefreshGateConflict?: () => void;
  preserveGateDraftOnSubmit?: boolean;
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
  displayedStage,
  replaySession = null,
  hasBackgroundGate = false,
  backgroundGateAgentName,
  liveSquadName,
  reducedMotion = false,
  hideReplayPill = false,
  timelineOpen = false,
  timelineDockSide = 'bottom',
  onReplaySeek,
  onReplaySpeedChange,
  onReplayModeChange,
  onReplayPrevTurn,
  onReplayNextTurn,
  onReplayTogglePlayback,
  onReplayRestart,
  onReplayReturnToLive,
  onReplayJumpToLiveGate,
  onJumpToBackgroundGate,
  runtimePopoverOpen = false,
  onYieldRuntimePopoverForGate,
  gateMutationsDisabled = false,
  gateMutationsDisabledReason = null,
  gateConflictNotice = null,
  onRefreshGateConflict,
  preserveGateDraftOnSubmit = false,
}) => {
  const effectiveRooms = displayedStage?.rooms ?? rooms;
  const effectiveActiveAgentIds = displayedStage?.activeAgentIds ?? activeAgentIds;
  const effectiveLoadouts = displayedStage?.agentLoadouts ?? agentLoadouts;
  const effectiveAgents = displayedStage?.agents ?? agents;
  const effectivePropState = displayedStage?.propState ?? propState;
  const effectiveArchivedCount = displayedStage?.archivedOutputCount ?? archivedOutputCount;
  const effectiveRelay = displayedStage ? displayedStage.activeDossierRelay : activeDossierRelay;
  const effectiveCamX = displayedStage?.camera.camX ?? camX;
  const effectiveCamY = displayedStage?.camera.camY ?? camY;
  const effectiveCamZoom = displayedStage?.camera.camZoom ?? camZoom;
  const isReplaying = Boolean(replaySession);
  const effectiveSpliceMode = isReplaying ? false : spliceMode;
  const effectivePickerTarget = isReplaying ? null : pickerTarget;
  const spotlight = displayedStage?.spotlight ?? null;
  const isSpotlightActive = Boolean(spotlight?.active);
  const participantSet = useMemo(() => {
    const set = new Set<AgentId>(spotlight?.participantAgentIds ?? []);
    for (const cel of displayedStage?.celebrations ?? []) {
      for (const cid of cel.castAgentIds) {
        set.add(cid);
      }
    }
    return set;
  }, [displayedStage?.celebrations, spotlight?.participantAgentIds]);
  const targetRoomSet = useMemo(
    () => new Set<string>(spotlight?.targetRoomKeys ?? []),
    [spotlight?.targetRoomKeys],
  );
  const targetStationSet = useMemo(
    () => new Set<string>(spotlight?.targetStationKeys ?? []),
    [spotlight?.targetStationKeys],
  );

  const center = useMemo(() => getRoomsCenterUV(effectiveRooms), [effectiveRooms]);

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
  const latestCamRef = useRef({
    camX: effectiveCamX,
    camY: effectiveCamY,
    camZoom: effectiveCamZoom,
  });
  latestCamRef.current = {
    camX: effectiveCamX,
    camY: effectiveCamY,
    camZoom: effectiveCamZoom,
  };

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
      if (isReplaying) return;
      onStepZoom(e.deltaY < 0 ? 0.08 : -0.08);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [isReplaying, onStepZoom]);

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
        if (!isReplaying) {
          onSetCamera(next.camX, next.camY, next.zoom);
        }
        return;
      }

      if (pointers.size === 1 && meta.maxPointers === 1 && meta.panOrigin) {
        const travel = Math.hypot(
          e.clientX - meta.panOrigin.startX,
          e.clientY - meta.panOrigin.startY,
        );
        if (travel > TAP_MAX_TRAVEL_PX) {
          suppressNextClickRef.current = true;
          if (!isReplaying) {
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
        const targetNode = /* SAFETY: PointerEvent.target is a DOM Node (or mock Node) in pointer handlers */ e.target as Node | null;
        if (isTap && targetNode && viewportRef.current?.contains(targetNode)) {
          const targetEl = /* SAFETY: DOM Element or null passed to isInteractiveStageEntity */ e.target as Element | null;
          if (!isInteractiveStageEntity(targetEl)) {
            if (!isReplaying && !effectiveSpliceMode && !effectivePickerTarget && selectedAgentId) {
              const clickUV = clientEventToWorldUV(e.clientX, e.clientY);
              if (clickUV) {
                const ru = Math.floor(clickUV.u / ROOM_S);
                const rv = Math.floor(clickUV.v / ROOM_S);
                if (hasRoom(effectiveRooms, ru, rv)) {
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
    effectivePickerTarget,
    effectiveRooms,
    effectiveSpliceMode,
    isReplaying,
    onFloorClick,
    onSetCamera,
    selectedAgentId,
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

    const targetEl = /* SAFETY: PointerEvent.target is an Element or null in pointerdown handlers */ e.target as Element | null;
    const onEntity = isInteractiveStageEntity(targetEl);

    if (pointers.size === 1) {
      if (!onEntity && pickerTarget && viewportMode === 'desktop') {
        onCloseRoomPicker();
      }
      meta.panOrigin = {
        startX: e.clientX,
        startY: e.clientY,
        startCamX: effectiveCamX,
        startCamY: effectiveCamY,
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
        startCamX: effectiveCamX,
        startCamY: effectiveCamY,
        startZoom: effectiveCamZoom,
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
      ev: PropActivationEvent,
      ru?: number | null,
      rv?: number | null,
      subKey?: string,
    ) => {
      ev.stopPropagation();
      if (isReplaying) return;
      const clickUV =
        typeof ev.clientX === 'number' && typeof ev.clientY === 'number'
          ? clientEventToWorldUV(ev.clientX, ev.clientY)
          : null;
      onPropClick(propKey, {
        ru,
        rv,
        subKey,
        clickU: clickUV?.u,
        clickV: clickUV?.v,
      });
    },
    [clientEventToWorldUV, isReplaying, onPropClick],
  );

  const handleSelectAgentInternal = useCallback(
    (id: AgentId, ev: React.MouseEvent) => {
      ev.stopPropagation();
      if (isReplaying) return;
      onSelectAgent(id);
    },
    [isReplaying, onSelectAgent],
  );

  const sortedRooms = useMemo(
    () => [...effectiveRooms].sort((a, b) => a.ru + a.rv - (b.ru + b.rv)),
    [effectiveRooms],
  );

  const seatedByChairSlot = useMemo(() => {
    const map = new Map<string, AgentRuntimeState>();
    for (const id of effectiveActiveAgentIds) {
      const ag = effectiveAgents[id];
      if (ag && (!ag.path || ag.path.length === 0) && ag.chairSlot) {
        map.set(ag.chairSlot, ag);
      }
    }
    return map;
  }, [effectiveActiveAgentIds, effectiveAgents]);

  const canonicalOutbox = useMemo(
    () => resolveCanonicalOutboxPlacement(sortedRooms),
    [sortedRooms],
  );

  const effectiveOutboxArrivalProgress = useMemo(() => {
    if (displayedStage?.outboxArrivalProgress !== undefined) {
      return displayedStage.outboxArrivalProgress;
    }
    if (effectiveRelay?.kind === 'output' && effectiveRelay.progress >= 0.85) {
      return Math.max(0, Math.min(1, (effectiveRelay.progress - 0.85) / 0.15));
    }
    return null;
  }, [displayedStage?.outboxArrivalProgress, effectiveRelay]);

  const wallAndFurnitureQueue = useMemo(() => {
    const queue: DepthItem[] = [];

    for (const room of sortedRooms) {
      const { ru, rv } = room;
      const roomKey = `${ru}_${rv}`;
      const isRoomDimmed = isSpotlightActive && !targetRoomSet.has(roomKey);
      const roomWallOpacity = isRoomDimmed ? STAGE_REPLAY_DIMMED_OPACITY : undefined;
      const u0 = ru * ROOM_S;
      const v0 = rv * ROOM_S;

      if (!hasRoom(effectiveRooms, ru, rv - 1)) {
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
              <g opacity={roomWallOpacity}>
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

      if (!hasRoom(effectiveRooms, ru - 1, rv)) {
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
              <g opacity={roomWallOpacity}>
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

      const furnitureEntries = buildRoomFurnitureEntries(
        room,
        effectiveRooms,
        T,
        center,
        effectivePropState,
        seatedByChairSlot,
        effectiveLoadouts,
        false,
        handlePropClickInternal,
        handleHoverTip,
        handleHideTip,
        {
          activeAgentIds: effectiveActiveAgentIds,
          agents: effectiveAgents,
          archivedOutputCount: effectiveArchivedCount,
          activeDossierRelay: effectiveRelay,
          propPresentationOverrides: displayedStage?.propPresentationOverrides,
          canonicalOutbox,
          outboxArrivalProgress: effectiveOutboxArrivalProgress,
        },
      );
      if (isSpotlightActive) {
        for (const item of furnitureEntries) {
          const matchedStation = isFurnitureSpotlightMatch(
            item.key,
            roomKey,
            targetStationSet,
          );
          queue.push({
            key: item.key,
            depth: item.depth,
            node: (
              <g
                data-spotlight-dimmed={matchedStation ? 'false' : 'true'}
                opacity={matchedStation ? 1 : STAGE_REPLAY_DIMMED_OPACITY}
              >
                {item.node}
              </g>
            ),
          });
        }
      } else {
        queue.push(...furnitureEntries);
      }
    }

    return queue;
  }, [
    T,
    canonicalOutbox,
    center,
    displayedStage?.propPresentationOverrides,
    effectiveActiveAgentIds,
    effectiveAgents,
    effectiveArchivedCount,
    effectiveLoadouts,
    effectiveOutboxArrivalProgress,
    effectivePropState,
    effectiveRelay,
    effectiveRooms,
    handleHideTip,
    handleHoverTip,
    handlePropClickInternal,
    isSpotlightActive,
    rooms,
    seatedByChairSlot,
    sortedRooms,
    targetRoomSet,
    targetStationSet,
  ]);

  const showAllLabels = labelsMode === 'all';

  const stationGroups = useMemo(
    () => collectStationGroups(effectiveRooms),
    [effectiveRooms],
  );

  const activeAuditRigs = useMemo(
    () => (displayedStage?.ephemeralProps ?? []).filter((rig) => rig.kind === 'audit_spec_grid'),
    [displayedStage?.ephemeralProps],
  );

  const auditorScanBeams = useMemo(() => {
    if (isReplaying) return [];
    const beams = deriveAuditorScanBeams(
      effectiveRooms,
      stationGroups,
      effectiveActiveAgentIds,
      effectiveAgents,
      effectiveLoadouts,
    );
    if (activeAuditRigs.length === 0) return beams;
    return beams.filter(
      (beam) =>
        !activeAuditRigs.some(
          (rig) =>
            rig.participantAgentIds.includes(beam.auditorId) ||
            rig.participantAgentIds.includes(beam.targetId),
        ),
    );
  }, [
    activeAuditRigs,
    effectiveActiveAgentIds,
    effectiveAgents,
    effectiveLoadouts,
    effectiveRooms,
    isReplaying,
    stationGroups,
  ]);

  const effectiveQaProbes = useMemo<StageQaProbe[]>(() => {
    const explicit = displayedStage?.qaProbes ?? [];
    if (explicit.length > 0) return explicit;
    if (isReplaying || auditorScanBeams.length === 0) return [];
    return auditorScanBeams.map((beam) => ({
      id: `passive_${beam.groupKey}_${beam.auditorId}_${beam.targetId}`,
      auditorId: beam.auditorId,
      targetId: beam.targetId,
      verdict:
        beam.stampLabel === 'QA PASS'
          ? 'PASS'
          : beam.stampLabel === 'QA REVISE'
            ? 'REVISE'
            : undefined,
      orbUV: beam.fromUV,
      orbZ: 72,
      targetUV: beam.toUV,
      targetZ: 56,
      progress: 0.68,
    }));
  }, [auditorScanBeams, displayedStage?.qaProbes, isReplaying]);

  const depthSortedAll = useMemo(() => {
    interface SortedDepthEntry extends DepthItem {
      layerRank: number;
      rigId: string;
      seqIdx: number;
    }
    const combined: SortedDepthEntry[] = wallAndFurnitureQueue.map((item, idx) => ({
      ...item,
      layerRank: 0,
      rigId: '',
      seqIdx: idx,
    }));

    const ephemeralRigs = displayedStage?.ephemeralProps ?? [];
    for (let i = 0; i < ephemeralRigs.length; i++) {
      const rig = ephemeralRigs[i];
      const pt = wPt(rig.u, rig.v, 4, center);
      const firstApproach = rig.approaches[0];
      const rigFacing: 1 | -1 = firstApproach && firstApproach.uv.u < rig.u ? -1 : 1;
      const rigProps: EphemeralHoloRigSvgProps = {
        x: pt.x,
        y: pt.y,
        kind: rig.kind,
        phase: rig.phase,
        phaseProgress: rig.phaseProgress,
        facing: rigFacing,
        scale: 1,
        verdict: rig.verdict,
        rigId: rig.id,
        theme: T.id,
        T,
        reducedMotion,
      };
      combined.push({
        key: `rig_${rig.id}`,
        depth: rig.u + rig.v,
        layerRank: 1,
        rigId: rig.id,
        seqIdx: combined.length,
        node: <EphemeralHoloRigSvg {...rigProps} />,
      });
    }

    for (const ov of displayedStage?.propPresentationOverrides ?? []) {
      if (!ov.substituteHoloEasel || !ov.anchorUV) continue;
      const pt = wPt(ov.anchorUV.u, ov.anchorUV.v, 4, center);
      const [ruRaw, rvRaw] = ov.roomKey.split('_');
      const parsedRu = Number.parseInt(ruRaw, 10);
      const parsedRv = Number.parseInt(rvRaw, 10);
      const rigKey = ov.rigId ?? `wb_holo_${ov.placementKey}`;
      const isDimmed = isSpotlightActive && !targetRoomSet.has(ov.roomKey);
      combined.push({
        key: `holo_easel_${ov.placementKey}`,
        depth: ov.anchorUV.u + ov.anchorUV.v,
        layerRank: 1,
        rigId: rigKey,
        seqIdx: combined.length,
        node: (
          <g
            className="iso-prop cursor-pointer"
            data-prop="whiteboard"
            data-room-key={ov.roomKey}
            opacity={isDimmed ? STAGE_REPLAY_DIMMED_OPACITY : undefined}
            onClick={(ev) => {
              handlePropClickInternal(
                'whiteboard',
                ev,
                Number.isFinite(parsedRu) ? parsedRu : null,
                Number.isFinite(parsedRv) ? parsedRv : null,
                'board',
              );
            }}
            onMouseMove={(ev) =>
              handleHoverTip('Holo Whiteboard Easel · Click to cycle slide & co-present', ev)
            }
            onMouseLeave={handleHideTip}
          >
            <EphemeralHoloRigSvg
              x={pt.x}
              y={pt.y}
              kind="holo_easel"
              phase={ov.rigPhase ?? 'active'}
              phaseProgress={ov.rigPhaseProgress ?? 0.5}
              facing={1}
              scale={1}
              rigId={rigKey}
              theme={T.id}
              T={T}
              reducedMotion={reducedMotion}
            />
          </g>
        ),
      });
    }

    for (const vp of displayedStage?.voiceProjections ?? []) {
      const vpParticipating =
        !isSpotlightActive || participantSet.has(vp.speakerId) || participantSet.has(vp.listenerId);
      const vpOpacity = vpParticipating ? undefined : STAGE_REPLAY_DIMMED_OPACITY;
      const speakerAg = effectiveAgents[vp.speakerId];
      const listenerAg = effectiveAgents[vp.listenerId];

      if (vp.speakerBustUV) {
        const bustPt = wPt(vp.speakerBustUV.u, vp.speakerBustUV.v, 22, center);
        const listenerDist = listenerAg
          ? Math.hypot(listenerAg.u - vp.speakerBustUV.u, listenerAg.v - vp.speakerBustUV.v)
          : Infinity;
        const arcTarget =
          listenerAg && listenerDist <= 4.5
            ? wPt(listenerAg.u, listenerAg.v, (listenerAg.z || 0) + 46, center)
            : null;
        combined.push({
          key: `vp_speaker_${vp.id}`,
          depth: vp.speakerBustUV.u + vp.speakerBustUV.v,
          layerRank: 1,
          rigId: `vp_s_${vp.id}`,
          seqIdx: combined.length,
          node: (
            <g opacity={vpOpacity}>
              <VoiceProjectionSvg
                id={`${vp.id}-speaker`}
                x={bustPt.x}
                y={bustPt.y}
                agentId={vp.speakerId}
                theme={T.id}
                progress={vp.progress}
                facing={vp.speakerBustFacing ?? 1}
                reducedMotion={reducedMotion}
              />
              {arcTarget ? (
                <VoiceDirectionArcSvg
                  id={`${vp.id}-speaker-arc`}
                  from={bustPt}
                  to={arcTarget}
                  theme={T.id}
                  progress={vp.progress}
                  reducedMotion={reducedMotion}
                />
              ) : null}
            </g>
          ),
        });
      }

      if (vp.listenerBustUV) {
        const bustPt = wPt(vp.listenerBustUV.u, vp.listenerBustUV.v, 22, center);
        const speakerDist = speakerAg
          ? Math.hypot(speakerAg.u - vp.listenerBustUV.u, speakerAg.v - vp.listenerBustUV.v)
          : Infinity;
        const arcFrom =
          speakerAg && speakerDist <= 4.5
            ? wPt(speakerAg.u, speakerAg.v, (speakerAg.z || 0) + 46, center)
            : null;
        combined.push({
          key: `vp_listener_${vp.id}`,
          depth: vp.listenerBustUV.u + vp.listenerBustUV.v,
          layerRank: 1,
          rigId: `vp_l_${vp.id}`,
          seqIdx: combined.length,
          node: (
            <g opacity={vpOpacity}>
              <VoiceProjectionSvg
                id={`${vp.id}-listener`}
                x={bustPt.x}
                y={bustPt.y}
                agentId={vp.listenerId}
                theme={T.id}
                progress={vp.progress}
                facing={vp.listenerBustFacing ?? -1}
                reducedMotion={reducedMotion}
              />
              {arcFrom ? (
                <VoiceDirectionArcSvg
                  id={`${vp.id}-listener-arc`}
                  from={arcFrom}
                  to={bustPt}
                  theme={T.id}
                  progress={vp.progress}
                  reducedMotion={reducedMotion}
                />
              ) : null}
            </g>
          ),
        });
      }
    }

    for (const probe of effectiveQaProbes) {
      const orbPt = wPt(probe.orbUV.u, probe.orbUV.v, Math.max(probe.orbZ, 72), center);
      const targetPt = wPt(probe.targetUV.u, probe.targetUV.v, Math.max(probe.targetZ, 56), center);
      const qaParticipating =
        !isSpotlightActive || participantSet.has(probe.auditorId) || participantSet.has(probe.targetId);
      combined.push({
        key: `qa_probe_${probe.id}`,
        depth: probe.orbUV.u + probe.orbUV.v,
        layerRank: 1,
        rigId: `qa_${probe.id}`,
        seqIdx: combined.length,
        node: (
          <g opacity={qaParticipating ? undefined : STAGE_REPLAY_DIMMED_OPACITY}>
            <AeroProbeOrbSvg
              id={probe.id}
              x={orbPt.x}
              y={orbPt.y}
              targetX={targetPt.x}
              targetY={targetPt.y}
              theme={T.id}
              progress={probe.progress}
              verdict={probe.verdict}
              compact={viewportMode === 'mobile'}
              reducedMotion={reducedMotion}
            />
          </g>
        ),
      });
    }

    const activeTransfers = displayedStage?.smartTransfers ?? [];
    if (activeTransfers.length > 0) {
      for (const tr of activeTransfers) {
        const trParticipating =
          !isSpotlightActive ||
          participantSet.has(tr.actorId) ||
          (tr.targetAgentId ? participantSet.has(tr.targetAgentId) : false);
        const trOpacity = trParticipating ? undefined : STAGE_REPLAY_DIMMED_OPACITY;
        if (tr.kind === 'portal') {
          const fromPt = wPt(tr.fromUV.u, tr.fromUV.v, 16, center);
          const destUV = tr.pairToUV ?? tr.toUV;
          combined.push({
            key: `xfer_portal_from_${tr.id}`,
            depth: tr.fromUV.u + tr.fromUV.v,
            layerRank: 1,
            rigId: `xfer_${tr.id}_from`,
            seqIdx: combined.length,
            node: (
              <g data-relay-label={tr.label} opacity={trOpacity}>
                <SmartTransferSvg
                  id={`${tr.id}-from`}
                  kind="portal"
                  phase={tr.phase}
                  x={fromPt.x}
                  y={fromPt.y}
                  theme={T.id}
                  progress={tr.progress}
                  outputNumber={tr.outputNumber}
                  reducedMotion={reducedMotion}
                />
              </g>
            ),
          });
          if (Math.hypot(destUV.u - tr.fromUV.u, destUV.v - tr.fromUV.v) > 0.2) {
            const toPt = wPt(destUV.u, destUV.v, 16, center);
            combined.push({
              key: `xfer_portal_to_${tr.id}`,
              depth: destUV.u + destUV.v,
              layerRank: 1,
              rigId: `xfer_${tr.id}_to`,
              seqIdx: combined.length,
              node: (
                <g data-relay-label={tr.label} opacity={trOpacity}>
                  <SmartTransferSvg
                    id={`${tr.id}-to`}
                    kind="portal"
                    phase={tr.phase === 'depart' ? 'arrive' : tr.phase}
                    x={toPt.x}
                    y={toPt.y}
                    theme={T.id}
                    progress={tr.progress}
                    outputNumber={tr.outputNumber}
                    reducedMotion={reducedMotion}
                  />
                </g>
              ),
            });
          }
        } else {
          const dronePt = wPt(tr.u, tr.v, tr.z, center);
          combined.push({
            key: `xfer_drone_${tr.id}`,
            depth: tr.u + tr.v,
            layerRank: 1,
            rigId: `xfer_${tr.id}`,
            seqIdx: combined.length,
            node: (
              <g data-relay-label={tr.label} opacity={trOpacity}>
                <SmartTransferSvg
                  id={tr.id}
                  kind="drone"
                  phase={tr.phase}
                  x={dronePt.x}
                  y={dronePt.y}
                  headingDeg={tr.headingDeg}
                  theme={T.id}
                  progress={tr.progress}
                  outputNumber={tr.outputNumber}
                  reducedMotion={reducedMotion}
                />
              </g>
            ),
          });
        }
      }
    } else if (effectiveRelay && effectiveRelay.waypoints.length >= 2) {
      const fromUV = effectiveRelay.waypoints[0];
      const toUV = effectiveRelay.waypoints[effectiveRelay.waypoints.length - 1];
      if (effectiveRelay.kind === 'output') {
        const pose = computeDroneFlightPose(fromUV, toUV, effectiveRelay.progress);
        const dronePt = wPt(pose.u, pose.v, pose.z, center);
        combined.push({
          key: `relay_drone_${effectiveRelay.id}`,
          depth: pose.u + pose.v,
          layerRank: 1,
          rigId: `relay_${effectiveRelay.id}`,
          seqIdx: combined.length,
          node: (
            <g data-relay-label={effectiveRelay.label}>
              <SmartTransferSvg
                id={effectiveRelay.id}
                kind="drone"
                phase={pose.phase}
                x={dronePt.x}
                y={dronePt.y}
                headingDeg={pose.headingDeg}
                theme={T.id}
                progress={effectiveRelay.progress}
                reducedMotion={reducedMotion}
              />
            </g>
          ),
        });
      } else {
        const fromPt = wPt(fromUV.u, fromUV.v, 16, center);
        const portalPhase =
          effectiveRelay.progress < 0.35
            ? 'depart'
            : effectiveRelay.progress < 0.72
              ? 'transit'
              : 'arrive';
        combined.push({
          key: `relay_portal_from_${effectiveRelay.id}`,
          depth: fromUV.u + fromUV.v,
          layerRank: 1,
          rigId: `relay_${effectiveRelay.id}_from`,
          seqIdx: combined.length,
          node: (
            <g data-relay-label={effectiveRelay.label}>
              <SmartTransferSvg
                id={`${effectiveRelay.id}-from`}
                kind="portal"
                phase={portalPhase}
                x={fromPt.x}
                y={fromPt.y}
                theme={T.id}
                progress={effectiveRelay.progress}
                reducedMotion={reducedMotion}
              />
            </g>
          ),
        });
        if (Math.hypot(toUV.u - fromUV.u, toUV.v - fromUV.v) > 0.2) {
          const toPt = wPt(toUV.u, toUV.v, 16, center);
          combined.push({
            key: `relay_portal_to_${effectiveRelay.id}`,
            depth: toUV.u + toUV.v,
            layerRank: 1,
            rigId: `relay_${effectiveRelay.id}_to`,
            seqIdx: combined.length,
            node: (
              <g data-relay-label={effectiveRelay.label}>
                <SmartTransferSvg
                  id={`${effectiveRelay.id}-to`}
                  kind="portal"
                  phase={portalPhase === 'depart' ? 'arrive' : portalPhase}
                  x={toPt.x}
                  y={toPt.y}
                  theme={T.id}
                  progress={effectiveRelay.progress}
                  reducedMotion={reducedMotion}
                />
              </g>
            ),
          });
        }
      }
    }

    for (const cel of displayedStage?.celebrations ?? []) {
      const effectiveKind = cel.useThemeFallback
        ? resolveCelebrationForOutputKind(undefined, T.id).kind
        : cel.kind;
      const celebrationZ = effectiveKind === 'harmonic_wave' ? 54 : 82;
      const anchorPt = wPt(cel.anchorUV.u, cel.anchorUV.v, celebrationZ, center);
      combined.push({
        key: `cel_${cel.id}`,
        depth: cel.anchorUV.u + cel.anchorUV.v,
        layerRank: 1,
        rigId: `cel_${cel.id}`,
        seqIdx: combined.length,
        node: (
          <CelebrationEffectsSvg
            id={cel.id}
            kind={effectiveKind}
            x={anchorPt.x}
            y={anchorPt.y}
            theme={T.id}
            progress={cel.progress}
            reducedMotion={reducedMotion}
          />
        ),
      });
    }

    for (const id of effectiveActiveAgentIds) {
      const ag = effectiveAgents[id];
      if (!ag) continue;
      const isSelected = selectedAgentId === id;
      const ld = effectiveLoadouts[id];
      const isParticipant = !isSpotlightActive || participantSet.has(id);
      combined.push({
        key: `agent_${id}`,
        depth: getAgentDepth(ag),
        layerRank: 2,
        rigId: '',
        seqIdx: combined.length,
        node: (
          <AgentSprite
            ag={ag}
            loadout={ld}
            T={T}
            theme={T.id}
            center={center}
            isSelected={isSelected}
            onSelect={handleSelectAgentInternal}
            onHoverTip={handleHoverTip}
            onHideTip={handleHideTip}
            showSelectionRing={isSelected && !isReplaying}
            showFloorDot={!isSelected && !showAllLabels}
            floorDotColor={ROLES_SPEC[ld.role].color}
            suppressBubble={
              (!isReplaying && pendingApprovalGate?.agentId === id) ||
              ag.status === 'NEEDS YOU'
            }
            carriedAttachment={displayedStage?.carriedByAgent[id] ?? null}
            choreoPresentation={displayedStage?.agentPresentation?.[id]}
            reducedMotion={reducedMotion}
            opacity={isParticipant ? undefined : STAGE_REPLAY_DIMMED_OPACITY}
            replayDimmed={!isParticipant}
          />
        ),
      });
    }

    combined.sort((a, b) => {
      if (a.depth !== b.depth) return a.depth - b.depth;
      if (a.layerRank !== b.layerRank) return a.layerRank - b.layerRank;
      if (a.layerRank === 1 && b.layerRank === 1 && a.rigId !== b.rigId) {
        return a.rigId < b.rigId ? -1 : 1;
      }
      return a.seqIdx - b.seqIdx;
    });
    return combined;
  }, [
    T,
    center,
    displayedStage?.agentPresentation,
    displayedStage?.carriedByAgent,
    displayedStage?.celebrations,
    displayedStage?.ephemeralProps,
    displayedStage?.propPresentationOverrides,
    displayedStage?.smartTransfers,
    displayedStage?.voiceProjections,
    effectiveActiveAgentIds,
    effectiveAgents,
    effectiveLoadouts,
    effectiveQaProbes,
    effectiveRelay,
    handleHideTip,
    handleHoverTip,
    handlePropClickInternal,
    handleSelectAgentInternal,
    isReplaying,
    isSpotlightActive,
    participantSet,
    pendingApprovalGate?.agentId,
    reducedMotion,
    selectedAgentId,
    showAllLabels,
    targetRoomSet,
    viewportMode,
    wallAndFurnitureQueue,
  ]);

  const snapCandidates = useMemo(
    () => (effectiveSpliceMode ? computeSnapCandidates(effectiveRooms) : []),
    [effectiveRooms, effectiveSpliceMode],
  );

  const executionFields = useMemo(
    () =>
      deriveRoomExecutionFields(
        effectiveRooms,
        effectiveActiveAgentIds,
        effectiveAgents,
        effectiveLoadouts,
      ),
    [effectiveActiveAgentIds, effectiveAgents, effectiveLoadouts, effectiveRooms],
  );

  const foregroundStageBadges = useMemo(() => {
    const badges: React.ReactNode[] = [];

    for (const room of sortedRooms) {
      if (room.kind !== 'pitch') continue;
      const { ru, rv } = room;
      const roomKey = `${ru}_${rv}`;
      const badgeDimmed = isSpotlightActive && !targetRoomSet.has(roomKey);
      const wrapOpacity = badgeDimmed ? STAGE_REPLAY_DIMMED_OPACITY : undefined;
      const boardGroupKey = `${ru}_${rv}_board_grp`;
      const holoGroupKey = `${ru}_${rv}_holo_grp`;
      const liveRagActive = effectiveActiveAgentIds.some((id) => {
        const ag = effectiveAgents[id];
        const ld = effectiveLoadouts[id];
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
        <g key={`live_rag_${ru}_${rv}`} opacity={wrapOpacity}>
          <WhiteboardLiveRagBadge
            active={true}
            T={T}
            x={anchor.x}
            y={anchor.y}
          />
        </g>,
      );
    }

    for (const field of executionFields) {
      if (field.kind !== 'redteam_fuzz') continue;
      const badgeDimmed = isSpotlightActive && !targetRoomSet.has(field.roomKey);
      const wrapOpacity = badgeDimmed ? STAGE_REPLAY_DIMMED_OPACITY : undefined;
      const u0 = field.ru * ROOM_S;
      const v0 = field.rv * ROOM_S;
      const anchor = wPt(u0 + 1.25, v0 + 2.65, 92, center);
      badges.push(
        <g key={`fuzz_readout_${field.roomKey}`} opacity={wrapOpacity}>
          <ArcadeFuzzReadoutBadge
            x={anchor.x}
            y={anchor.y}
            T={T}
            active={field.active || effectivePropState.arcadeScreen === 2}
            label="FUZZ RIG · 99.6% SAFE"
          />
        </g>,
      );
    }

    return badges;
  }, [
    T,
    center,
    effectiveActiveAgentIds,
    effectiveAgents,
    effectiveLoadouts,
    effectivePropState.arcadeScreen,
    executionFields,
    isSpotlightActive,
    sortedRooms,
    targetRoomSet,
  ]);

  const isAgentMoving = useMemo(
    () => effectiveActiveAgentIds.some((id) => Boolean(effectiveAgents[id]?.path?.length)),
    [effectiveActiveAgentIds, effectiveAgents],
  );

  const overlayLayerRef = useRef<HTMLDivElement | null>(null);
  const gateAgent =
    !isReplaying && pendingApprovalGate
      ? effectiveAgents[pendingApprovalGate.agentId]
      : undefined;

  const fallbackGateBox = useMemo(() => {
    if (isReplaying || !pendingApprovalGate || !gateAgent) return null;
    const anchorSvg = wPt(gateAgent.u, gateAgent.v, (gateAgent.z || 0) + 68, center);
    const stageW = viewportMode === 'mobile' ? 390 : 1440;
    const stageH = viewportMode === 'mobile' ? 736 : 900;
    const scale = Math.min(stageW / 1520, stageH / 760);
    const vbX = effectiveCamX + anchorSvg.x * effectiveCamZoom;
    const vbY = effectiveCamY + anchorSvg.y * effectiveCamZoom;
    const anchorX = stageW * 0.5 + vbX * scale;
    const anchorY = stageH * 0.5 + (vbY - 80) * scale;

    return clampApprovalCardPosition({
      anchorX,
      anchorY,
      stageWidth: stageW,
      stageHeight: stageH,
      viewportMode,
      inspectorOpen,
      spliceMode: effectiveSpliceMode,
      squadDrawerOpen,
      sheetDetent,
    });
  }, [
    center,
    effectiveCamX,
    effectiveCamY,
    effectiveCamZoom,
    effectiveSpliceMode,
    gateAgent,
    inspectorOpen,
    isReplaying,
    pendingApprovalGate,
    sheetDetent,
    squadDrawerOpen,
    viewportMode,
  ]);

  const [measuredGateBox, setMeasuredGateBox] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);

  const recomputeGateOverlayPosition = useCallback(() => {
    if (isReplaying || !pendingApprovalGate || !gateAgent) {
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
      const vbX = effectiveCamX + anchorSvg.x * effectiveCamZoom;
      const vbY = effectiveCamY + anchorSvg.y * effectiveCamZoom;
      anchorX = stageW * 0.5 + vbX * scale;
      anchorY = stageH * 0.5 + (vbY - 80) * scale;
    }

    const cardEl = overlayLayerRef.current?.querySelector<HTMLElement>('[data-testid="approval-gate-card"]');
    const cardHeight = cardEl?.offsetHeight || (viewportMode === 'mobile' ? 178 : 184);

    let safeLeft = 0;
    let safeRight = 0;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const rootComputed = window.getComputedStyle(document.documentElement);
      safeLeft = parseFloat(rootComputed.getPropertyValue('--safe-area-left')) || 0;
      safeRight = parseFloat(rootComputed.getPropertyValue('--safe-area-right')) || 0;
    }

    const rootContainer = vpEl.closest('#root') ?? document.body;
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
        : '[data-testid="bottom-studio-deck"], [data-testid="desktop-bottom-dock"]';
    const bottomBarEl = rootContainer.querySelector<HTMLElement>(bottomBarSelector);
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

    let rightChromeReserve: number | undefined;
    if (viewportMode === 'desktop') {
      const rightEl = rootContainer.querySelector<HTMLElement>(
        '[data-testid="studio-right-workbench"] .studio-right-workbench__card, [data-testid="desktop-inspector-dock"] .desktop-inspector-dock__card, [data-testid="desktop-build-panel"]',
      );
      if (rightEl) {
        const rightRect = rightEl.getBoundingClientRect();
        if (rightRect.width > 0 && rightRect.height > 0) {
          const measuredRight = Math.round(vpRect.right - rightRect.left + 8);
          if (measuredRight > 0) {
            rightChromeReserve = measuredRight;
          }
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
      spliceMode: effectiveSpliceMode,
      squadDrawerOpen,
      sheetDetent,
      safeAreaLeft: safeLeft,
      safeAreaRight: safeRight,
      bottomChromeReserve,
      rightChromeReserve,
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

    if (runtimePopoverOpen && onYieldRuntimePopoverForGate) {
      const popEl = rootContainer.querySelector<HTMLElement>('[data-testid="runtime-connection-popover"]');
      if (popEl) {
        const popRect = popEl.getBoundingClientRect();
        if (popRect.width > 0 && popRect.height > 0) {
          const pLeft = popRect.left - vpRect.left;
          const pTop = popRect.top - vpRect.top;
          const pRight = popRect.right - vpRect.left;
          const pBottom = popRect.bottom - vpRect.top;
          const cardLeft = clamped.left;
          const cardTop = clamped.top;
          const cardRight = clamped.left + clamped.width;
          const cardBottom = clamped.top + cardHeight;
          const overlapsPop =
            cardLeft < pRight + 6 &&
            cardRight + 6 > pLeft &&
            cardTop < pBottom + 6 &&
            cardBottom + 6 > pTop;
          if (overlapsPop) {
            onYieldRuntimePopoverForGate();
          }
        }
      }
    }
  }, [
    center,
    effectiveCamX,
    effectiveCamY,
    effectiveCamZoom,
    effectiveSpliceMode,
    gateAgent,
    inspectorOpen,
    isReplaying,
    onYieldRuntimePopoverForGate,
    pendingApprovalGate,
    runtimePopoverOpen,
    sheetDetent,
    squadDrawerOpen,
    viewportMode,
  ]);

  useIsomorphicLayoutEffect(() => {
    recomputeGateOverlayPosition();
  }, [
    recomputeGateOverlayPosition,
    desktopHelpOpen,
    commandPopoverKind,
    runtimePopoverOpen,
    timelineDockSide,
    timelineOpen,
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
          '.desktop-left-column, .desktop-right-column, .desktop-bottom-dock, [data-testid="runtime-pill"], [data-testid="runtime-connection-popover"], [data-testid="bottom-studio-deck"], [data-testid="studio-right-workbench"], [data-testid="view-switcher-popover"], [data-testid="mobile-stage-command-bar"], [data-testid="command-agent-popover"], [data-testid="command-presets-popover"], [data-testid="stage-replay-pill"], [data-testid="stage-replay-jump-gate"], [data-testid="background-gate-chip"]',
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
  }, [
    pendingApprovalGate,
    commandPopoverKind,
    runtimePopoverOpen,
    isReplaying,
    T.id,
    sheetDetent,
    recomputeGateOverlayPosition,
  ]);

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
      data-stage-replay={isReplaying ? 'true' : 'false'}
      data-inspector-open={inspectorOpen ? 'true' : 'false'}
      data-squad-open={squadDrawerOpen ? 'true' : 'false'}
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
            <stop offset="0%" stopColor={T.lampShade} stopOpacity={effectivePropState.lampOn ? 0.62 : 0} />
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
          transform={`translate(${effectiveCamX}, ${effectiveCamY}) scale(${effectiveCamZoom})`}
        >
          {/* Floor Shadows */}
          <g id="floorShadowLayer">
            {sortedRooms.map(({ ru, rv }) => {
              const roomKey = `${ru}_${rv}`;
              const roomDim = isSpotlightActive && !targetRoomSet.has(roomKey);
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
                  opacity={roomDim ? +(0.48 * STAGE_REPLAY_DIMMED_OPACITY).toFixed(2) : 0.48}
                />
              );
            })}
          </g>

          {/* Floor Slabs, Grids, Thresholds & Outer Skirts */}
          <g id="floorSlabLayer">
            {sortedRooms.map(({ ru, rv }) => {
              const roomKey = `${ru}_${rv}`;
              const roomDim = isSpotlightActive && !targetRoomSet.has(roomKey);
              const u0 = ru * ROOM_S;
              const v0 = rv * ROOM_S;
              const f00 = wPt(u0, v0, 0, center);
              const f01 = wPt(u0, v0 + ROOM_S, 0, center);
              const f11 = wPt(u0 + ROOM_S, v0 + ROOM_S, 0, center);
              const f10 = wPt(u0 + ROOM_S, v0, 0, center);
              const tileFill = (ru + rv) % 2 === 0 ? T.floorMain : T.floorAlt;
              const isPickerSelected =
                effectivePickerTarget &&
                effectivePickerTarget.mode === 'replace' &&
                effectivePickerTarget.ru === ru &&
                effectivePickerTarget.rv === rv;

              const b10_se = wPt(u0 + ROOM_S, v0, -SLAB_H, center);
              const b11_se = wPt(u0 + ROOM_S, v0 + ROOM_S, -SLAB_H, center);
              const b01_sw = wPt(u0, v0 + ROOM_S, -SLAB_H, center);

              return (
                <g
                  key={`slab_${ru}_${rv}`}
                  data-testid={`stage-room-${ru}-${rv}`}
                  data-room={`${ru},${rv}`}
                  data-spotlight-dimmed={roomDim ? 'true' : 'false'}
                  opacity={roomDim ? STAGE_REPLAY_DIMMED_OPACITY : undefined}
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
                  {hasRoom(effectiveRooms, ru + 1, rv) ? (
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
                  {hasRoom(effectiveRooms, ru, rv + 1) ? (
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
                  {!hasRoom(effectiveRooms, ru + 1, rv) ? (
                    <polygon
                      points={pStr([f10, f11, b11_se, b10_se])}
                      fill={T.wallOuter}
                      stroke={T.ink}
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                  ) : null}
                  {!hasRoom(effectiveRooms, ru, rv + 1) ? (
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
              const roomInstance = effectiveRooms.find(
                (r) => r.ru === field.ru && r.rv === field.rv,
              );
              const roomKind = roomInstance?.kind ?? 'focus';
              const fieldDim = isSpotlightActive && !targetRoomSet.has(field.roomKey);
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
                <g
                  key={field.roomKey}
                  opacity={fieldDim ? STAGE_REPLAY_DIMMED_OPACITY : undefined}
                >
                  <RoomExecutionFieldOverlay
                    field={field}
                    roomKind={roomKind}
                    corners={corners}
                    T={T}
                    fuzzReadout=""
                  />
                </g>
              );
            })}
          </g>

          {/* Historical Replay Footstep Chevrons (Floor-level) */}
          <g id="replayFootstepLayer">
            {isReplaying &&
              (displayedStage?.footstepTrails ?? []).map((trail) => {
                const steps = trail.points.map((step) => {
                  const pt = wPt(step.u, step.v, 0.6, center);
                  return {
                    x: pt.x,
                    y: pt.y,
                    angleDeg: step.angleDeg,
                    opacity: step.opacity,
                  };
                });
                return (
                  <ReplayFootstepChevrons
                    key={`steps_${trail.agentId}`}
                    theme={T.id}
                    T={T}
                    steps={steps}
                    visible
                  />
                );
              })}
          </g>

          {/* Choreography Posture Pulse Rings */}
          <g id="choreoPostureRingLayer">
            {(displayedStage?.postureRings ?? []).map((ring) => {
              const pt = wPt(ring.u, ring.v, 0.5, center);
              return (
                <StagePosturePulseRing
                  key={`ring_${ring.agentId}_${ring.tone}`}
                  theme={T.id}
                  T={T}
                  tone={ring.tone}
                  x={pt.x}
                  y={pt.y}
                  reducedMotion={reducedMotion}
                />
              );
            })}
          </g>

          {/* Walk Target Ripple */}
          <g id="walkTargetLayer">
            {!isReplaying && walkRipple ? (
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
                effectivePickerTarget &&
                effectivePickerTarget.mode === 'add' &&
                effectivePickerTarget.ru === ru &&
                effectivePickerTarget.rv === rv;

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

          {/* Foreground Stage Readout Badges (LIVE RAG & FUZZ RIG) */}
          <g id="stageBadgeForegroundLayer">{foregroundStageBadges}</g>

          {/* Agent Name Pills / Unselected Hit Targets */}
          <g id="agentLabelLayer">
            {effectiveActiveAgentIds.map((id) => {
              const ag = effectiveAgents[id];
              if (!ag) return null;
              const pillDim = isSpotlightActive && !participantSet.has(id);
              return (
                <g
                  key={`lbl_${id}`}
                  opacity={pillDim ? STAGE_REPLAY_DIMMED_OPACITY : undefined}
                >
                  <AgentNamePill
                    ag={ag}
                    loadout={effectiveLoadouts[id]}
                    T={T}
                    center={center}
                    isSelected={selectedAgentId === id}
                    selectedOnly={!showAllLabels}
                    onSelect={handleSelectAgentInternal}
                  />
                </g>
              );
            })}
          </g>

          {/* Space Edit Mode Swap & Remove Room Badges */}
          <g id="roomBadgeLayer">
            {effectiveSpliceMode
              ? sortedRooms.map(({ ru, rv, kind }) => {
                  const mod = MODULE_CATALOG[kind];
                  const isBridgeLocked = !isFloorplanConnectedAfterRemoval(effectiveRooms, ru, rv);
                  const bp = wPt(
                    ru * ROOM_S + ROOM_S * 0.72,
                    rv * ROOM_S + ROOM_S * 0.72,
                    6,
                    center,
                  );
                  const pillW = effectiveRooms.length > 1 ? 140 : 148;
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
                      {effectiveRooms.length > 1 ? (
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
        {!isReplaying && !hasBackgroundGate && pendingApprovalGate && gateAgent && activeGateBox ? (
          <ApprovalGateOverlayCard
            gate={pendingApprovalGate}
            agentName={AGENT_ROSTER[pendingApprovalGate.agentId].name}
            left={activeGateBox.left}
            top={activeGateBox.top}
            width={activeGateBox.width}
            theme={T.id}
            mutationsDisabled={gateMutationsDisabled}
            mutationsDisabledReason={gateMutationsDisabledReason}
            conflictNotice={gateConflictNotice}
            onRefreshConflict={onRefreshGateConflict}
            preserveDraftOnSubmit={preserveGateDraftOnSubmit}
            onReviewDraft={() => onReviewApprovalDraft?.()}
            onApprove={() => onApproveGate?.()}
            onRequestRevisions={(feedback) => onRequestGateRevisions?.(feedback)}
          />
        ) : null}
        <StageConversationOverlay
          callouts={displayedStage?.conversationCallouts ?? []}
          qaProbes={effectiveQaProbes}
          agents={effectiveAgents}
          center={center}
          theme={T.id}
          viewportMode={viewportMode}
          replaySpeed={replaySession?.speed}
          isReplaying={isReplaying}
          suppressedAgentId={
            !isReplaying && !hasBackgroundGate && pendingApprovalGate
              ? pendingApprovalGate.agentId
              : null
          }
          gateBox={
            !isReplaying && !hasBackgroundGate && pendingApprovalGate && gateAgent
              ? activeGateBox
              : null
          }
          hasActiveGate={Boolean(!isReplaying && !hasBackgroundGate && pendingApprovalGate)}
          camGroupRef={camGroupRef}
          svgRef={svgRef}
          viewportRef={viewportRef}
          camX={effectiveCamX}
          camY={effectiveCamY}
          camZoom={effectiveCamZoom}
          inspectorOpen={inspectorOpen}
          squadDrawerOpen={squadDrawerOpen}
          spliceMode={effectiveSpliceMode}
          sheetDetent={sheetDetent}
          reducedMotion={reducedMotion}
        />
      </div>

      {/* Stage Memory Lens (Non-blocking inner vignette during historical replay) */}
      <StageMemoryLens
        theme={T.id}
        active={isReplaying}
        reducedMotion={reducedMotion}
      />

      {!replaySession && hasBackgroundGate && (backgroundGateAgentName || pendingApprovalGate) ? (
        <BackgroundGateChip
          theme={T.id}
          squadName={liveSquadName ?? 'Live Squad'}
          agentName={backgroundGateAgentName ?? AGENT_ROSTER[pendingApprovalGate!.agentId].name}
          compact={viewportMode === 'mobile'}
          onJumpToGate={() => onJumpToBackgroundGate?.()}
        />
      ) : null}

      {/* Top-Center Stage Replay Pill (Retired when Workbench/Sheet owns transport) or Urgent Gate Interrupt */}
      {replaySession && !hideReplayPill ? (
        <StageReplayPill
          theme={T.id}
          actorLabel={replaySession.actorLabel}
          targetLabel={replaySession.targetLabel}
          mode={replaySession.mode}
          turnIndex={replaySession.turnIndex}
          totalTurns={replaySession.totalTurns}
          speed={replaySession.speed}
          progress={replaySession.progress}
          paused={replaySession.paused}
          sourceElapsedMs={
            replaySession.sourceDurationMs !== null
              ? Math.round(replaySession.progress * replaySession.sourceDurationMs)
              : null
          }
          sourceDurationMs={replaySession.sourceDurationMs}
          unseenLiveEvents={replaySession.unseenLiveEvents}
          pendingLiveGateAlert={replaySession.pendingLiveGateAlert}
          reducedMotion={reducedMotion}
          compact={viewportMode === 'mobile'}
          onSeek={(p) => onReplaySeek?.(p)}
          onSpeedChange={(s) => onReplaySpeedChange?.(s)}
          onModeChange={(m) => onReplayModeChange?.(m)}
          onPrevTurn={() => onReplayPrevTurn?.()}
          onNextTurn={() => onReplayNextTurn?.()}
          onTogglePlayback={() => onReplayTogglePlayback?.()}
          onRestart={() => onReplayRestart?.()}
          onReturnToLive={() => onReplayReturnToLive?.()}
          onJumpToLiveGate={() => onReplayJumpToLiveGate?.()}
        />
      ) : replaySession && hideReplayPill && replaySession.pendingLiveGateAlert ? (
        <button
          type="button"
          data-testid="stage-replay-jump-gate"
          data-run-id={replaySession.pendingLiveGateAlert.runId}
          data-gate-id={replaySession.pendingLiveGateAlert.gateId}
          onClick={() => (onReplayJumpToLiveGate ?? onReplayReturnToLive)?.()}
          onPointerDown={(ev) => ev.stopPropagation()}
          className="background-gate-chip"
        >
          <VectorIconSvg icon="ui_alert" size={13} theme={T.id} className="pointer-events-none shrink-0" />
          <span className="truncate">
            {`${replaySession.pendingLiveGateAlert.label?.trim() || 'Needs Approval'} · Jump to Live`}
          </span>
        </button>
      ) : null}

      {/* Hover Prop Tooltip (desktop mouse only) */}
      {tooltip && !effectivePickerTarget ? (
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
