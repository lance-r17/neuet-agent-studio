import { AGENT_ROSTER } from '../../engine/catalog';
import { THEME_ICON_MAP, type ToastIcon } from '../../engine/icons';
import { computeSnapCandidates, getRoomsCenterUV, ROOM_S, wPt } from '../../engine/isometric';
import {
  computeFollowAgentCamera,
  computePortraitCamera,
  computeRoomsWorldBounds,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
} from '../../engine/portraitFraming';
import { ROLES_SPEC } from '../../engine/roles';
import { THEMES } from '../../engine/themes';
import type {
  AgentId,
  AgentRuntimeState,
  CommandPopoverKind,
  DesktopInspectorTab,
  FloatingFx,
  FloatingFxPayload,
  LoadoutSlotId,
  MobileAgentSubTab,
  MobileTabId,
  PropKey,
  RoomModuleInstance,
  SheetDetent,
  StageChromeInsets,
  ThemeId,
  TimelineDockSide,
  TimelineViewId,
  WorldUV,
} from '../../engine/types';
import type { LabelsMode } from '../../engine/urlHarness';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedLoadouts,
  selectDisplayedSelectedAgentId,
  selectDisplayedThread,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
  selectIsViewingNonAuthoritativeContext,
} from './threadSlice';
import type { ReplayHooksForSpatial, StateAccess, WorkspaceState } from './types';

export interface ChromeSliceDeps {
  autoAnimate: boolean;
  stateAccess: StateAccess;
  replay?: ReplayHooksForSpatial;
}

export function createChromeSlice({ autoAnimate, stateAccess, replay }: ChromeSliceDeps) {
  let fxIdSeq = 1;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const fxTimers = new Set<ReturnType<typeof setTimeout>>();

  function scheduleTimeout(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      fxTimers.delete(t);
      if (stateAccess.isDisposed()) return;
      fn();
    }, ms);
    fxTimers.add(t);
    return t;
  }

  function showToast(icon: ToastIcon, text: string) {
    stateAccess.commit({
      toast: { icon, text, visible: true },
    });
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (autoAnimate && !stateAccess.getState().freeze) {
      toastTimer = setTimeout(() => {
        toastTimer = null;
        if (stateAccess.isDisposed()) return;
        const cur = stateAccess.getState();
        stateAccess.commit({
          toast: { ...cur.toast, visible: false },
        });
      }, 2800);
    }
  }

  function spawnAgentFloatingFx(agentId: AgentId, payload: FloatingFxPayload) {
    const state = stateAccess.getState();
    const ag = state.agents[agentId];
    if (!ag) return;
    const fxId = ++fxIdSeq;
    const fx: FloatingFx = {
      id: fxId,
      agentId,
      u: ag.u,
      v: ag.v,
      z: (ag.z || 0) + 74,
      icon: payload.icon,
      text: payload.text,
    };
    stateAccess.commit({
      floatingFx: [...state.floatingFx, fx],
    });
    if (autoAnimate && !stateAccess.getState().freeze) {
      scheduleTimeout(() => {
        const cur = stateAccess.getState();
        stateAccess.commit({
          floatingFx: cur.floatingFx.filter((item) => item.id !== fxId),
        });
      }, 1250);
    }
  }

  function getPropInspectPatch(propKey: PropKey, badge: string, desc: string) {
    return {
      lastInspectedProp: propKey,
      inspectorMode: 'prop' as const,
      inspectedPropBadge: badge,
      inspectedPropDesc: desc,
    };
  }

  function openThreadAfterSubmit(opts?: { clearPrompt?: boolean }) {
    return {
      ...(opts?.clearPrompt ? { commandPrompt: '' } : {}),
      commandPopoverKind: null,
      spliceMode: false,
      inspectorOpen: true,
      desktopInspectorTab: 'thread' as const,
      mobileAgentSubTab: 'thread' as const,
      timelineOpen: true,
      timelineView: 'timeline' as const,
    };
  }

  function getRoomResetCameraPatch(roomCount: number) {
    replay?.onLiveCameraManualMove();
    return {
      camX: 0,
      camY: 18,
      camZoom: roomCount >= 5 ? 0.88 : 1.02,
      exitDisplayCamera: null,
    };
  }

  function focusLivePointsCamera(points: readonly WorldUV[]) {
    if (points.length === 0) return;
    const state = stateAccess.getState();
    const center = getRoomsCenterUV(state.rooms);
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const uv of points) {
      const top = wPt(uv.u, uv.v, 68, center);
      const bot = wPt(uv.u, uv.v, -8, center);
      for (const pt of [top, bot]) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const frame = computePortraitCamera(
      {
        minX: minX - 115,
        maxX: maxX + 115,
        minY: minY - 75,
        maxY: maxY + 75,
      },
      state.stageViewportSize.width,
      state.stageViewportSize.height,
      {
        topInsetPx: state.stageViewportSize.width < 768 ? 64 : 76,
        bottomInsetPx: 70,
        horizontalPaddingPx: state.stageViewportSize.width < 768 ? 24 : 96,
        verticalPaddingPx: 24,
        minZoom: 0.72,
        maxZoom: 1.44,
      },
    );
    replay?.onLiveCameraManualMove();
    stateAccess.commit({
      camX: frame.panX,
      camY: frame.panY,
      camZoom: frame.zoom,
      exitDisplayCamera: null,
    });
  }

  function computeFollowCameraPatch(
    nextAgents: Record<AgentId, AgentRuntimeState>,
    clampedDt: number,
    anyActive: boolean,
  ): Partial<Pick<WorkspaceState, 'camX' | 'camY' | 'camZoom'>> {
    const state = stateAccess.getState();
    if (!state.followSelectedAgent) {
      return {};
    }
    const selAg = nextAgents[state.selectedAgentId];
    if (!selAg) {
      return {};
    }
    const center = getRoomsCenterUV(state.rooms);
    const agentPt = wPt(selAg.u, selAg.v, selAg.z || 0, center);
    const target = computeFollowAgentCamera(
      agentPt,
      state.camZoom,
      state.stageViewportSize.width,
      state.stageViewportSize.height,
      { topInsetPx: 8, bottomInsetPx: 52 },
    );
    const nextCamZoom = target.zoom;
    let nextCamX: number;
    let nextCamY: number;
    if (anyActive) {
      const alpha = Math.min(1, Math.max(0.2, clampedDt * 12));
      nextCamX = +(state.camX + (target.panX - state.camX) * alpha).toFixed(2);
      nextCamY = +(state.camY + (target.panY - state.camY) * alpha).toFixed(2);
    } else {
      nextCamX = target.panX;
      nextCamY = target.panY;
    }
    return { camX: nextCamX, camY: nextCamY, camZoom: nextCamZoom };
  }

  function disposeTimers() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    for (const t of fxTimers) {
      clearTimeout(t);
    }
    fxTimers.clear();
  }

  const actions = {
    showToast,
    spawnAgentFloatingFx,

    switchTheme(themeId: ThemeId) {
      const state = stateAccess.getState();
      stateAccess.commit({
        theme: themeId,
        propState: {
          ...state.propState,
          holoTableMode: themeId === 'cyber' ? 'floating' : 'pillar',
        },
      });
      showToast(
        { kind: 'icon', icon: THEME_ICON_MAP[themeId] },
        `Switched to ${THEMES[themeId].name}`,
      );
    },

    cycleNextTheme() {
      const order: ThemeId[] = ['daylight', 'cyber', 'watercolor'];
      const next = order[(order.indexOf(stateAccess.getState().theme) + 1) % order.length];
      actions.switchTheme(next);
    },

    toggleSpliceMode(forceVal?: boolean) {
      const state = stateAccess.getState();
      if (
        (forceVal === true || (forceVal === undefined && !state.spliceMode)) &&
        selectIsDisplayedViewLocked(state)
      ) {
        if (state.commandPopoverKind !== null || state.commandPopoverOpen) {
          stateAccess.commit({ commandPopoverKind: null, commandPopoverOpen: false });
        }
        return;
      }
      const nextSplice = typeof forceVal === 'boolean' ? forceVal : !state.spliceMode;
      stateAccess.commit({
        spliceMode: nextSplice,
        commandPopoverKind: nextSplice ? null : state.commandPopoverKind,
        runtimePopoverOpen: nextSplice ? false : state.runtimePopoverOpen,
        pickerTarget: nextSplice ? state.pickerTarget : null,
        camZoom: nextSplice ? Math.min(state.camZoom, 0.9) : state.camZoom,
      });
      if (nextSplice) {
        showToast(
          { kind: 'icon', icon: 'ui_puzzle' },
          'Click any [ + Add Room ] slot to open visual room previews!',
        );
      }
    },

    openRoomPicker(
      ru: number,
      rv: number,
      mode: 'add' | 'replace',
      anchorX: number,
      anchorY: number,
      forceSplice = false,
    ) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      stateAccess.commit({
        spliceMode: forceSplice ? true : state.spliceMode,
        commandPopoverKind: null,
        runtimePopoverOpen: false,
        pickerTarget: { ru, rv, mode, anchorX, anchorY },
      });
    },

    closeRoomPicker() {
      if (!stateAccess.getState().pickerTarget) return;
      stateAccess.commit({ pickerTarget: null });
    },

    selectAgent(agentId: AgentId) {
      const state = stateAccess.getState();
      const displayedCast = selectDisplayedActiveAgentIds(state);
      if (!displayedCast.includes(agentId)) return;
      if (selectIsViewingNonAuthoritativeContext(state)) {
        const loadouts = selectDisplayedLoadouts(state);
        const meta = AGENT_ROSTER[agentId];
        const roleSpec = ROLES_SPEC[(loadouts[agentId] ?? state.agentLoadouts[agentId]).role];
        stateAccess.commit({
          displayedSelectedAgentId: agentId,
          inspectorMode: 'agent',
          openLoadoutSlot: null,
        });
        showToast({ kind: 'portrait', agentId }, `Selected ${meta.name} · ${roleSpec.name}`);
        return;
      }
      if (!state.agents[agentId]) return;
      const meta = AGENT_ROSTER[agentId];
      const roleSpec = ROLES_SPEC[state.agentLoadouts[agentId].role];
      const nextMention = state.commandMention === 'squad' ? 'squad' : agentId;
      stateAccess.commit({
        selectedAgentId: agentId,
        displayedSelectedAgentId: agentId,
        commandMention: nextMention,
        inspectorMode: 'agent',
        openLoadoutSlot: null,
      });
      showToast({ kind: 'portrait', agentId }, `Selected ${meta.name} · ${roleSpec.name}`);
    },

    cycleSelectedAgent() {
      const state = stateAccess.getState();
      const cast = selectDisplayedActiveAgentIds(state);
      if (!cast.length) return;
      const currentId = selectDisplayedSelectedAgentId(state);
      const idx = cast.indexOf(currentId);
      const nextId = cast[(idx + 1) % cast.length];
      actions.selectAgent(nextId);
    },

    toggleSlotDrawer(slot: LoadoutSlotId | null) {
      if (slot === 'primary') return;
      const state = stateAccess.getState();
      if (slot !== null && selectIsDisplayedViewLocked(state)) return;
      stateAccess.commit({
        openLoadoutSlot: state.openLoadoutSlot === slot ? null : slot,
      });
    },

    setManageTeamModalOpen(open: boolean) {
      const state = stateAccess.getState();
      if (open && selectIsDisplayedViewLocked(state)) return;
      stateAccess.commit({
        manageTeamModalOpen: open,
        commandPopoverKind: open ? null : state.commandPopoverKind,
        ...(open
          ? { mobileTab: 'squads' as MobileTabId, sheetDetent: 'full' as SheetDetent }
          : {}),
      });
    },

    setRoleCodexModalOpen(open: boolean) {
      const state = stateAccess.getState();
      stateAccess.commit({
        roleCodexModalOpen: open,
        commandPopoverKind: open ? null : state.commandPopoverKind,
        ...(open
          ? {
              mobileTab: 'dex' as MobileTabId,
              sheetDetent:
                state.sheetDetent === 'collapsed' || state.sheetDetent === 'peek'
                  ? ('half' as SheetDetent)
                  : state.sheetDetent,
            }
          : state.mobileTab === 'dex'
            ? { mobileTab: 'stage' as MobileTabId, sheetDetent: 'collapsed' as SheetDetent }
            : {}),
      });
    },

    selectMobileTab(tab: MobileTabId) {
      const state = stateAccess.getState();
      if (tab === 'stage') {
        if (state.mobileTab === 'stage' && state.sheetDetent === 'collapsed') {
          const ag = state.agents[state.selectedAgentId];
          if (ag) {
            const center = getRoomsCenterUV(state.rooms);
            const pt = wPt(ag.u, ag.v, ag.z || 0, center);
            const frame = computeFollowAgentCamera(
              pt,
              state.camZoom,
              state.stageViewportSize.width,
              state.stageViewportSize.height,
              { topInsetPx: 8, bottomInsetPx: 52 },
            );
            replay?.onLiveCameraManualMove();
            stateAccess.commit({
              camX: frame.panX,
              camY: frame.panY,
              camZoom: frame.zoom,
              exitDisplayCamera: null,
            });
            showToast(
              { kind: 'portrait', agentId: state.selectedAgentId },
              `Centered camera on ${AGENT_ROSTER[state.selectedAgentId].name}`,
            );
          }
          return;
        }
        stateAccess.commit({
          mobileTab: 'stage',
          sheetDetent: 'collapsed',
          commandPopoverKind: null,
          pickerTarget: null,
          manageTeamModalOpen: false,
          roleCodexModalOpen: false,
        });
        return;
      }

      const nextDetent: SheetDetent =
        state.mobileTab === tab && (state.sheetDetent === 'half' || state.sheetDetent === 'full')
          ? state.sheetDetent
          : 'half';

      stateAccess.commit({
        mobileTab: tab,
        sheetDetent: nextDetent,
        commandPopoverKind: null,
        runtimePopoverOpen: false,
        pickerTarget: tab === 'build' ? state.pickerTarget : null,
        manageTeamModalOpen: tab === 'squads' ? state.manageTeamModalOpen : false,
        roleCodexModalOpen: tab === 'dex',
      });
    },

    setSheetDetent(detent: SheetDetent) {
      const state = stateAccess.getState();
      if (detent === 'collapsed') {
        stateAccess.commit({
          sheetDetent: 'collapsed',
          mobileTab: 'stage',
          commandPopoverKind: null,
          pickerTarget: null,
          manageTeamModalOpen: false,
          roleCodexModalOpen: false,
        });
      } else {
        stateAccess.commit({
          sheetDetent: detent,
          mobileTab: state.mobileTab === 'stage' ? 'agent' : state.mobileTab,
          commandPopoverKind: detent === 'peek' ? null : state.commandPopoverKind,
          runtimePopoverOpen: false,
        });
      }
    },

    openMobilePeek() {
      stateAccess.commit({
        mobileTab: 'agent',
        sheetDetent: 'peek',
        commandPopoverKind: null,
        runtimePopoverOpen: false,
        pickerTarget: null,
        manageTeamModalOpen: false,
        roleCodexModalOpen: false,
      });
    },

    openMobileRoomPicker(
      ru: number,
      rv: number,
      mode: 'add' | 'replace',
      anchorX: number,
      anchorY: number,
      forceSplice = false,
    ) {
      const state = stateAccess.getState();
      if (selectIsDisplayedViewLocked(state)) return;
      const center = getRoomsCenterUV(state.rooms);
      const slotPt = wPt(ru * ROOM_S + ROOM_S * 0.5, rv * ROOM_S + ROOM_S * 0.5, 0, center);
      const sw = Math.max(1, state.stageViewportSize.width);
      const sh = Math.max(1, state.stageViewportSize.height);
      const vbScale = Math.min(sw / 1520, sh / 760);
      const outerH = sh + 108;
      const sheetH = outerH * 0.5;
      const upperH = Math.max(110, sh - sheetH);
      const targetSvgY = 80 + (upperH * 0.5 - sh * 0.5) / vbScale;
      const zoom = Math.max(PORTRAIT_MIN_ZOOM, Math.min(1.6, state.camZoom));
      const panX = +(-slotPt.x * zoom).toFixed(2);
      const panY = +(targetSvgY - slotPt.y * zoom).toFixed(2);

      stateAccess.commit({
        spliceMode: forceSplice ? true : state.spliceMode,
        commandPopoverKind: null,
        runtimePopoverOpen: false,
        pickerTarget: { ru, rv, mode, anchorX, anchorY },
        mobileTab: 'build',
        sheetDetent: 'half',
        followSelectedAgent: false,
        camX: panX,
        camY: panY,
        camZoom: zoom,
        exitDisplayCamera: null,
      });
    },

    toggleFollowSelectedAgent(forceVal?: boolean) {
      const state = stateAccess.getState();
      const nextFollow = typeof forceVal === 'boolean' ? forceVal : !state.followSelectedAgent;
      if (nextFollow) {
        const ag = state.agents[state.selectedAgentId];
        if (ag) {
          const center = getRoomsCenterUV(state.rooms);
          const pt = wPt(ag.u, ag.v, ag.z || 0, center);
          const frame = computeFollowAgentCamera(
            pt,
            state.camZoom,
            state.stageViewportSize.width,
            state.stageViewportSize.height,
            { topInsetPx: 8, bottomInsetPx: 52 },
          );
          replay?.onLiveCameraManualMove();
          stateAccess.commit({
            followSelectedAgent: true,
            camX: frame.panX,
            camY: frame.panY,
            camZoom: frame.zoom,
            exitDisplayCamera: null,
          });
          return;
        }
      }
      stateAccess.commit({ followSelectedAgent: nextFollow });
    },

    setLabelsMode(mode: LabelsMode) {
      stateAccess.commit({ labelsMode: mode });
    },

    setStageViewportSize(width: number, height: number) {
      const state = stateAccess.getState();
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (state.stageViewportSize.width === w && state.stageViewportSize.height === h) {
        return;
      }
      stateAccess.commit({
        stageViewportSize: { width: w, height: h },
      });
    },

    framePortraitStage(opts?: { width?: number; height?: number; detent?: SheetDetent }) {
      const state = stateAccess.getState();
      const sw = Math.max(1, Math.round(opts?.width ?? state.stageViewportSize.width));
      const sh = Math.max(1, Math.round(opts?.height ?? state.stageViewportSize.height));
      const detent = opts?.detent ?? state.sheetDetent;
      const roomsForBounds: RoomModuleInstance[] = state.spliceMode
        ? [
            ...state.rooms,
            ...computeSnapCandidates(state.rooms).map(
              (c): RoomModuleInstance => ({
                ru: c.ru,
                rv: c.rv,
                kind: 'cmd',
              }),
            ),
          ]
        : state.rooms;
      const bounds = computeRoomsWorldBounds(roomsForBounds);
      const outerH = sh + 108;
      const sheetHeightPx =
        detent === 'half'
          ? Math.round(outerH * 0.5)
          : detent === 'full'
            ? Math.round(outerH * 0.72)
            : detent === 'peek'
              ? 110
              : 0;
      const useMeasuredInsets =
        (opts?.detent === undefined || opts.detent === state.sheetDetent) &&
        state.stageChromeInsets.bottomPx > 0;
      const frame = computePortraitCamera(bounds, sw, sh, {
        topInsetPx:
          useMeasuredInsets && state.stageChromeInsets.topPx > 0
            ? state.stageChromeInsets.topPx
            : 8,
        bottomInsetPx: useMeasuredInsets
          ? state.stageChromeInsets.bottomPx
          : sheetHeightPx > 0
            ? 8
            : 52,
        leftInsetPx: state.stageChromeInsets.leftPx,
        rightInsetPx: state.stageChromeInsets.rightPx,
        sheetHeightPx: useMeasuredInsets ? 0 : sheetHeightPx,
      });
      replay?.onLiveCameraManualMove();
      stateAccess.commit({
        stageViewportSize: { width: sw, height: sh },
        camX: frame.panX,
        camY: frame.panY,
        camZoom: frame.zoom,
        exitDisplayCamera: null,
      });
    },

    setCamera(camX: number, camY: number, camZoom?: number) {
      const state = stateAccess.getState();
      const isIsolatedCam = selectIsViewingNonAuthoritativeContext(state) && !state.replaySession;
      const baseCam = isIsolatedCam
        ? (state.displayedCamera ?? { camX: 0, camY: 18, camZoom: state.camZoom })
        : state;
      const resolvedZoom =
        camZoom !== undefined
          ? Math.max(PORTRAIT_MIN_ZOOM, Math.min(PORTRAIT_MAX_ZOOM, +camZoom.toFixed(2)))
          : baseCam.camZoom;
      replay?.onLiveCameraManualMove();
      if (isIsolatedCam) {
        stateAccess.commit({
          displayedCamera: { camX, camY, camZoom: resolvedZoom },
          exitDisplayCamera: null,
        });
        return;
      }
      stateAccess.commit({
        camX,
        camY,
        camZoom: resolvedZoom,
        exitDisplayCamera: null,
      });
    },

    stepZoom(delta: number) {
      const state = stateAccess.getState();
      if (selectIsViewingNonAuthoritativeContext(state) && !state.replaySession) {
        const cur = state.displayedCamera ?? { camX: 0, camY: 18, camZoom: state.camZoom };
        const nextZoom = Math.max(
          PORTRAIT_MIN_ZOOM,
          Math.min(PORTRAIT_MAX_ZOOM, +(cur.camZoom + delta).toFixed(2)),
        );
        stateAccess.commit({
          displayedCamera: { ...cur, camZoom: nextZoom },
          exitDisplayCamera: null,
        });
        return;
      }
      const nextZoom = Math.max(
        PORTRAIT_MIN_ZOOM,
        Math.min(PORTRAIT_MAX_ZOOM, +(state.camZoom + delta).toFixed(2)),
      );
      replay?.onLiveCameraManualMove();
      stateAccess.commit({ camZoom: nextZoom, exitDisplayCamera: null });
    },

    zoomToCloseup() {
      const state = stateAccess.getState();
      replay?.onLiveCameraManualMove();
      if (selectIsViewingNonAuthoritativeContext(state) && !state.replaySession) {
        stateAccess.commit({
          displayedCamera: { camZoom: 1.4, camX: 0, camY: 24 },
          exitDisplayCamera: null,
        });
      } else {
        stateAccess.commit({ camZoom: 1.4, camX: 0, camY: 24, exitDisplayCamera: null });
      }
      showToast(
        { kind: 'icon', icon: 'ui_zoom' },
        'Zoomed to 140% — inspect spacious walkways & Ligne Claire linework',
      );
    },

    resetCamera() {
      const state = stateAccess.getState();
      if (selectIsViewingNonAuthoritativeContext(state) && !state.replaySession) {
        stateAccess.commit({
          displayedCamera: { camX: 0, camY: 18, camZoom: 0.88 },
          exitDisplayCamera: null,
        });
        return;
      }
      stateAccess.commit(getRoomResetCameraPatch(state.rooms.length));
    },

    setInspectorOpen(open: boolean) {
      if (stateAccess.getState().inspectorOpen === open) return;
      stateAccess.commit({ inspectorOpen: open });
    },

    toggleInspectorOpen() {
      stateAccess.commit({ inspectorOpen: !stateAccess.getState().inspectorOpen });
    },

    setDesktopInspectorTab(tab: DesktopInspectorTab) {
      const state = stateAccess.getState();
      const isThread = tab === 'thread';
      const targetTimelineView: TimelineViewId = isThread ? 'timeline' : tab;
      const alreadyMatched =
        state.desktopInspectorTab === tab &&
        state.inspectorOpen &&
        (!isThread || (state.timelineOpen && state.timelineView === 'timeline')) &&
        (!state.timelineOpen ||
          state.timelineDockSide !== 'right' ||
          state.timelineView === targetTimelineView);
      if (alreadyMatched) return;
      stateAccess.commit({
        desktopInspectorTab: tab,
        inspectorOpen: true,
        ...(isThread
          ? { timelineOpen: true, timelineView: 'timeline' as const }
          : state.timelineDockSide === 'right' || state.timelineView !== 'timeline'
            ? { timelineView: tab }
            : {}),
      });
    },

    setTimelineOpen(open: boolean) {
      if (typeof open !== 'boolean') return;
      const state = stateAccess.getState();
      if (state.timelineOpen === open) return;
      if (!open) {
        stateAccess.commit({
          timelineOpen: false,
          ...(state.replaySession && !state.replaySession.paused
            ? { replaySession: { ...state.replaySession, paused: true } }
            : {}),
        });
        return;
      }
      stateAccess.commit({
        timelineOpen: true,
        ...(state.timelineDockSide === 'right' ? { inspectorOpen: true, spliceMode: false } : {}),
      });
    },

    setTimelineDockSide(side: TimelineDockSide) {
      if (side !== 'bottom' && side !== 'right') return;
      const state = stateAccess.getState();
      if (state.timelineDockSide === side) return;
      if (side === 'right') {
        stateAccess.commit({
          timelineDockSide: 'right',
          ...(state.timelineOpen ? { inspectorOpen: true, spliceMode: false } : {}),
        });
        return;
      }
      stateAccess.commit({
        timelineDockSide: 'bottom',
        ...(state.timelineView !== 'timeline' ? { desktopInspectorTab: state.timelineView } : {}),
      });
    },

    setTimelineView(view: TimelineViewId) {
      if (
        view !== 'timeline' &&
        view !== 'inspector' &&
        view !== 'outputs' &&
        view !== 'roster'
      ) {
        return;
      }
      const state = stateAccess.getState();
      if (
        state.timelineView === view &&
        (view === 'timeline' || state.desktopInspectorTab === view)
      ) {
        return;
      }
      stateAccess.commit({
        timelineView: view,
        ...(view !== 'timeline' ? { desktopInspectorTab: view } : {}),
      });
    },

    setStageChromeInsets(insets: StageChromeInsets) {
      if (!insets || typeof insets !== 'object') return;
      const { topPx, bottomPx, leftPx, rightPx } = insets;
      if (
        typeof topPx !== 'number' ||
        typeof bottomPx !== 'number' ||
        typeof leftPx !== 'number' ||
        typeof rightPx !== 'number' ||
        !Number.isFinite(topPx) ||
        !Number.isFinite(bottomPx) ||
        !Number.isFinite(leftPx) ||
        !Number.isFinite(rightPx) ||
        topPx < 0 ||
        bottomPx < 0 ||
        leftPx < 0 ||
        rightPx < 0
      ) {
        return;
      }
      const state = stateAccess.getState();
      const prev = state.stageChromeInsets;
      if (
        prev.topPx === topPx &&
        prev.bottomPx === bottomPx &&
        prev.leftPx === leftPx &&
        prev.rightPx === rightPx
      ) {
        return;
      }
      stateAccess.commit({
        stageChromeInsets: { topPx, bottomPx, leftPx, rightPx },
      });
      replay?.onStageChromeInsetsChanged?.();
    },

    setSquadDrawerOpen(open: boolean) {
      const state = stateAccess.getState();
      if (state.squadDrawerOpen === open) return;
      stateAccess.commit({
        squadDrawerOpen: open,
        commandPopoverKind: open ? null : state.commandPopoverKind,
        runtimePopoverOpen: open ? false : state.runtimePopoverOpen,
      });
    },

    toggleSquadDrawer() {
      const state = stateAccess.getState();
      const nextOpen = !state.squadDrawerOpen;
      stateAccess.commit({
        squadDrawerOpen: nextOpen,
        commandPopoverKind: nextOpen ? null : state.commandPopoverKind,
        runtimePopoverOpen: nextOpen ? false : state.runtimePopoverOpen,
      });
    },

    setDesktopHelpOpen(open: boolean) {
      const state = stateAccess.getState();
      if (state.desktopHelpOpen === open) return;
      stateAccess.commit({
        desktopHelpOpen: open,
        commandPopoverKind: open ? null : state.commandPopoverKind,
        runtimePopoverOpen: open ? false : state.runtimePopoverOpen,
      });
    },

    toggleDesktopHelpOpen() {
      const state = stateAccess.getState();
      const nextHelp = !state.desktopHelpOpen;
      stateAccess.commit({
        desktopHelpOpen: nextHelp,
        commandPopoverKind: nextHelp ? null : state.commandPopoverKind,
        runtimePopoverOpen: nextHelp ? false : state.runtimePopoverOpen,
      });
    },

    setCommandMention(target: AgentId | 'squad') {
      const state = stateAccess.getState();
      if (
        !selectIsViewingAuthoritativeLiveRun(state) ||
        selectDisplayedThread(state)?.origin === 'recorded'
      ) {
        return;
      }
      if (target !== 'squad') {
        const displayedCast = selectDisplayedActiveAgentIds(state);
        if (!displayedCast.includes(target) || !state.agents[target]) {
          return;
        }
      }

      if (target === 'squad') {
        if (state.commandMention === 'squad' && state.commandPopoverKind === null) {
          return;
        }
        stateAccess.commit({
          commandMention: 'squad',
          commandPopoverKind: null,
        });
        return;
      }

      const agentChanged = state.selectedAgentId !== target;
      if (state.commandMention === target && !agentChanged && state.commandPopoverKind === null) {
        return;
      }

      const meta = AGENT_ROSTER[target];
      const roleSpec = ROLES_SPEC[state.agentLoadouts[target].role];
      stateAccess.commit({
        commandMention: target,
        selectedAgentId: target,
        ...(agentChanged ? { inspectorMode: 'agent' as const, openLoadoutSlot: null } : {}),
        commandPopoverKind: null,
      });
      if (agentChanged) {
        showToast({ kind: 'portrait', agentId: target }, `Selected ${meta.name} · ${roleSpec.name}`);
      }
    },

    setCommandPrompt(value: string) {
      stateAccess.commit({
        commandPrompt: value,
      });
    },

    toggleCommandPopover(forceVal?: boolean, kind?: Exclude<CommandPopoverKind, null>) {
      const state = stateAccess.getState();
      const targetKind: Exclude<CommandPopoverKind, null> = kind ?? 'presets';
      const allowLiveReplaysInRecorded =
        targetKind === 'presets' && state.liveReplayDescriptors.length > 0;
      if (
        forceVal !== false &&
        !allowLiveReplaysInRecorded &&
        (!selectIsViewingAuthoritativeLiveRun(state) ||
          selectDisplayedThread(state)?.origin === 'recorded')
      ) {
        return;
      }
      let nextKind: CommandPopoverKind;
      if (forceVal === false) {
        nextKind = null;
      } else if (forceVal === true) {
        nextKind = targetKind;
      } else {
        nextKind = state.commandPopoverKind === targetKind ? null : targetKind;
      }

      if (nextKind === state.commandPopoverKind) {
        return;
      }

      stateAccess.commit({
        commandPopoverKind: nextKind,
        spliceMode: nextKind !== null ? false : state.spliceMode,
        pickerTarget: nextKind !== null ? null : state.pickerTarget,
        squadDrawerOpen: nextKind !== null ? false : state.squadDrawerOpen,
        desktopHelpOpen: nextKind !== null ? false : state.desktopHelpOpen,
        runtimePopoverOpen: nextKind !== null ? false : state.runtimePopoverOpen,
      });
    },

    setMobileAgentSubTab(tab: MobileAgentSubTab) {
      const state = stateAccess.getState();
      if (state.mobileAgentSubTab === tab) return;
      stateAccess.commit({
        mobileAgentSubTab: tab,
        commandPopoverKind: null,
      });
    },

    openMobileCommandComposer() {
      const state = stateAccess.getState();
      if (
        !selectIsViewingAuthoritativeLiveRun(state) ||
        selectDisplayedThread(state)?.origin === 'recorded'
      ) {
        return;
      }
      stateAccess.commit({
        mobileTab: 'agent',
        mobileAgentSubTab: 'thread',
        sheetDetent: state.sheetDetent === 'full' ? 'full' : 'half',
        commandPopoverKind: null,
        runtimePopoverOpen: false,
        pickerTarget: null,
        manageTeamModalOpen: false,
        roleCodexModalOpen: false,
      });
    },

    selectArchivedOutput(outputId: string) {
      stateAccess.commit({ selectedOutputId: outputId });
    },

    reviewPendingApprovalDraft(opts: { openMobileSheet?: boolean } = {}) {
      const state = stateAccess.getState();
      if (!state.pendingApprovalGate || !selectIsViewingAuthoritativeLiveRun(state)) {
        return;
      }
      stateAccess.commit({
        spliceMode: false,
        inspectorOpen: true,
        desktopInspectorTab: 'outputs',
        timelineView: 'outputs',
        mobileAgentSubTab: 'outputs',
        commandPopoverKind: null,
        ...(opts.openMobileSheet
          ? {
              mobileTab: 'agent' as MobileTabId,
              sheetDetent:
                state.sheetDetent === 'full' ? ('full' as SheetDetent) : ('half' as SheetDetent),
            }
          : {}),
      });
    },

    closeAllOverlays() {
      const state = stateAccess.getState();
      if (state.pendingSquadSwitchId !== null) {
        stateAccess.commit({ pendingSquadSwitchId: null });
        return;
      }
      if (
        !state.pickerTarget &&
        !state.manageTeamModalOpen &&
        !state.roleCodexModalOpen &&
        !state.squadDrawerOpen &&
        !state.desktopHelpOpen &&
        !state.runtimePopoverOpen &&
        !state.commandPopoverKind &&
        !state.commandPopoverOpen &&
        state.sheetDetent === 'collapsed'
      ) {
        return;
      }
      stateAccess.commit({
        pickerTarget: null,
        manageTeamModalOpen: false,
        roleCodexModalOpen: false,
        squadDrawerOpen: false,
        desktopHelpOpen: false,
        runtimePopoverOpen: false,
        commandPopoverKind: null,
        mobileTab: 'stage',
        sheetDetent: 'collapsed',
      });
    },
  };

  return {
    actions,
    showToast,
    spawnAgentFloatingFx,
    getPropInspectPatch,
    openThreadAfterSubmit,
    getRoomResetCameraPatch,
    computeFollowCameraPatch,
    focusLivePointsCamera,
    disposeTimers,
  };
}
