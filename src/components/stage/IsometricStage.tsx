import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AGENT_ROSTER,
  MODULE_CATALOG,
  ROLE_CLASSES,
  TEAMS,
} from '../../engine/catalog';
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
import { THEMES } from '../../engine/themes';
import type { AgentId, AgentRuntimeState, PropKey } from '../../engine/types';
import { useWorkspaceSelector, workspaceActions } from '../../store/workspaceStore';
import { AgentNamePill, AgentSprite, getAgentDepth } from './AgentSprite';
import { buildRoomFurnitureEntries, type DepthItem } from './RoomFurniture';

export const IsometricStage: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const teamId = useWorkspaceSelector((s) => s.teamId);
  const presetId = useWorkspaceSelector((s) => s.presetId);
  const rooms = useWorkspaceSelector((s) => s.rooms);
  const spliceMode = useWorkspaceSelector((s) => s.spliceMode);
  const pickerTarget = useWorkspaceSelector((s) => s.pickerTarget);
  const propState = useWorkspaceSelector((s) => s.propState);
  const activeAgentIds = useWorkspaceSelector((s) => s.activeAgentIds);
  const agentLoadouts = useWorkspaceSelector((s) => s.agentLoadouts);
  const agents = useWorkspaceSelector((s) => s.agents);
  const selectedAgentId = useWorkspaceSelector((s) => s.selectedAgentId);
  const walkRipple = useWorkspaceSelector((s) => s.walkRipple);
  const floatingFx = useWorkspaceSelector((s) => s.floatingFx);
  const toast = useWorkspaceSelector((s) => s.toast);
  const camX = useWorkspaceSelector((s) => s.camX);
  const camY = useWorkspaceSelector((s) => s.camY);
  const camZoom = useWorkspaceSelector((s) => s.camZoom);

  const T = THEMES[theme];
  const center = useMemo(() => getRoomsCenterUV(rooms), [rooms]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const camGroupRef = useRef<SVGGElement | null>(null);
  const dragStateRef = useRef({
    dragging: false,
    sx: 0,
    sy: 0,
    downX: 0,
    downY: 0,
  });

  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [clockText, setClockText] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')} : ${String(d.getMinutes()).padStart(2, '0')}`;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const d = new Date();
      setClockText(
        `${String(d.getHours()).padStart(2, '0')} : ${String(d.getMinutes()).padStart(2, '0')}`,
      );
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const clientEventToWorldUV = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      const camG = camGroupRef.current;
      const ctm = camG && camG.getScreenCTM();
      if (!svg || !ctm) return null;
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const localPt = pt.matrixTransform(ctm.inverse());
      return screenSvgToWorldUV(localPt.x, localPt.y, center);
    },
    [center],
  );

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      workspaceActions.stepZoom(e.deltaY < 0 ? 0.08 : -0.08);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      setTooltip((prev) => (prev ? { ...prev, x: e.clientX + 14, y: e.clientY - 12 } : null));
      if (!dragStateRef.current.dragging) return;
      workspaceActions.setCamera(
        e.clientX - dragStateRef.current.sx,
        e.clientY - dragStateRef.current.sy,
      );
    };
    const onUp = (e: MouseEvent) => {
      const wasDragging = dragStateRef.current.dragging;
      dragStateRef.current.dragging = false;
      const moved = Math.hypot(
        e.clientX - dragStateRef.current.downX,
        e.clientY - dragStateRef.current.downY,
      );
      if (moved > 5 || !viewportRef.current?.contains(e.target as Node)) return;

      if (wasDragging && !spliceMode && !pickerTarget && selectedAgentId) {
        const clickUV = clientEventToWorldUV(e.clientX, e.clientY);
        if (clickUV) {
          const ru = Math.floor(clickUV.u / ROOM_S);
          const rv = Math.floor(clickUV.v / ROOM_S);
          if (hasRoom(rooms, ru, rv)) {
            workspaceActions.sendAgentToFloorPoint(selectedAgentId, clickUV.u, clickUV.v);
          }
        }
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [clientEventToWorldUV, pickerTarget, rooms, selectedAgentId, spliceMode]);

  const handleViewportMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    dragStateRef.current.downX = e.clientX;
    dragStateRef.current.downY = e.clientY;
    const target = e.target as Element;
    if (
      target.closest('.iso-prop') ||
      target.closest('.iso-agent') ||
      target.closest('.snap-slot') ||
      target.closest('[data-agent]') ||
      target.closest('[data-room-badge]')
    ) {
      return;
    }
    if (pickerTarget) {
      workspaceActions.closeRoomPicker();
    }
    dragStateRef.current.dragging = true;
    dragStateRef.current.sx = e.clientX - camX;
    dragStateRef.current.sy = e.clientY - camY;
  };

  const handleHoverTip = useCallback(
    (text: string, ev: React.MouseEvent) => {
      if (pickerTarget) return;
      setTooltip({ text, x: ev.clientX + 14, y: ev.clientY - 12 });
    },
    [pickerTarget],
  );

  const handleHideTip = useCallback(() => {
    setTooltip(null);
  }, []);

  const handlePropClick = useCallback(
    (
      propKey: PropKey,
      ev: React.MouseEvent,
      ru?: number | null,
      rv?: number | null,
      subKey?: string,
    ) => {
      ev.stopPropagation();
      const clickUV = clientEventToWorldUV(ev.clientX, ev.clientY);
      workspaceActions.handlePropClick(propKey, {
        ru,
        rv,
        subKey,
        clickU: clickUV?.u,
        clickV: clickUV?.v,
      });
    },
    [clientEventToWorldUV],
  );

  const handleSelectAgent = useCallback((id: AgentId, ev: React.MouseEvent) => {
    ev.stopPropagation();
    workspaceActions.selectAgent(id);
  }, []);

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
                <polygon points={pStr(inPts)} fill={T.wallNW} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
                <line x1={dado1.x} y1={dado1.y} x2={dado2.x} y2={dado2.y} stroke={T.ink} strokeWidth={1.2} opacity={0.45} />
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
                  <polygon points={pStr(endPts)} fill={T.wallOuter} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
                ) : null}
                <polygon points={pStr(capPts)} fill={T.wallCap} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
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
                <polygon points={pStr(inPts)} fill={T.wallNE} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
                <line x1={dado1.x} y1={dado1.y} x2={dado2.x} y2={dado2.y} stroke={T.ink} strokeWidth={1.2} opacity={0.45} />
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
                  <polygon points={pStr(endPts)} fill={T.wallOuter} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
                ) : null}
                <polygon points={pStr(capPts)} fill={T.wallCap} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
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
          handlePropClick,
          handleHoverTip,
          handleHideTip,
        ),
      );
    }

    return queue;
  }, [
    T,
    agentLoadouts,
    center,
    handleHideTip,
    handleHoverTip,
    handlePropClick,
    propState,
    rooms,
    seatedByChairSlot,
    sortedRooms,
  ]);

  const depthSortedAll = useMemo(() => {
    const combined: DepthItem[] = [...wallAndFurnitureQueue];
    for (const id of activeAgentIds) {
      const ag = agents[id];
      if (!ag) continue;
      combined.push({
        key: `agent_${id}`,
        depth: getAgentDepth(ag),
        node: (
          <AgentSprite
            ag={ag}
            loadout={agentLoadouts[id]}
            T={T}
            center={center}
            isSelected={selectedAgentId === id}
            onSelect={handleSelectAgent}
            onHoverTip={handleHoverTip}
            onHideTip={handleHideTip}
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
    handleSelectAgent,
    selectedAgentId,
    wallAndFurnitureQueue,
  ]);

  const snapCandidates = useMemo(
    () => (spliceMode ? computeSnapCandidates(rooms) : []),
    [rooms, spliceMode],
  );

  const curTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];
  const selMeta = AGENT_ROSTER[selectedAgentId] || AGENT_ROSTER.ara;
  const selLoadout = agentLoadouts[selectedAgentId];
  const selRoleObj = ROLE_CLASSES[selLoadout.roleClass] || ROLE_CLASSES.engineer;

  return (
    <main className="flex-1 relative flex flex-col overflow-hidden" style={{ background: 'var(--bg-stage)' }}>
      {/* Stage Top Header & Layout Presets */}
      <div className="absolute top-0 left-0 right-0 px-6 pt-4 pb-2 flex items-start justify-between z-20 pointer-events-none">
        <div className="pointer-events-auto">
          <h1 id="stageTeamTitle" className="text-lg font-bold tracking-tight">
            {curTeam.name}
          </h1>
          <p id="stageSubtitle" className="text-xs" style={{ color: 'var(--text-sub)' }}>
            {activeAgentIds.length} agents active · {rooms.length} spacious modules connected
          </p>
        </div>

        <div className="flex items-center gap-2.5 pointer-events-auto">
          <div className="hidden xl:flex items-center gap-1 p-1 rounded-xl ui-card text-[11px]">
            <span className="px-2 font-semibold" style={{ color: 'var(--text-sub)' }}>
              Presets:
            </span>
            {(
              [
                ['lshape', 'L-Shape (3)'],
                ['quad', '2×2 Quad (4)'],
                ['tshape', 'T-Shape (5)'],
                ['mega', 'Campus (6)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                id={`preset-${k}`}
                onClick={() => workspaceActions.applyPresetLayout(k)}
                className="px-2.5 py-1 rounded-lg font-medium transition"
                style={{
                  background: presetId === k ? 'var(--accent)' : 'transparent',
                  color: presetId === k ? '#ffffff' : 'var(--text-main)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="px-3 py-1.5 rounded-full ui-card flex items-center gap-2 text-xs font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-emerald-500 font-semibold">live</span>
            <span id="liveClock">{clockText}</span>
          </div>
        </div>
      </div>

      {/* Mode Banner / Discovery Pill */}
      {!spliceMode ? (
        <div
          id="exploreHintPill"
          className="absolute left-6 top-16 z-10 pointer-events-none flex items-center gap-2 px-3.5 py-1.5 rounded-full ui-card text-[11px]"
        >
          <span>🚶 Active Squad:</span>
          <strong id="activeAgentCountPill" style={{ color: 'var(--accent)' }}>
            {activeAgentIds.length} / 10
          </strong>
          <span className="hidden sm:inline" style={{ color: 'var(--text-sub)' }}>
            Click any floor tile to walk · Click coffee cart, whiteboard, sofa, or desks to dispatch!
          </span>
        </div>
      ) : (
        <div
          id="editModeBanner"
          className="absolute left-6 top-16 z-20 flex items-center gap-2.5 px-4 py-1.5 rounded-full ui-card text-xs shadow-lg"
          style={{ borderColor: 'var(--accent)' }}
        >
          <span className="w-2 h-2 rounded-full animate-ping" style={{ background: 'var(--accent)' }} />
          <span className="font-semibold">Space Edit Mode:</span>
          <span style={{ color: 'var(--text-sub)' }}>
            Click any dashed <b>[ + Add Room ]</b> slot or <b>[ ↻ Swap ]</b> pill to preview &amp; pick a room
          </span>
          <button
            onClick={() => workspaceActions.toggleSpliceMode(false)}
            className="ml-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-white hover:opacity-90"
            style={{ background: 'var(--accent)' }}
          >
            Done
          </button>
        </div>
      )}

      {/* 2.5D Isometric SVG Viewport */}
      <div
        id="isoViewport"
        ref={viewportRef}
        onMouseDown={handleViewportMouseDown}
        className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing"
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
                  <g key={`slab_${ru}_${rv}`}>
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
                          <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke={T.floorGrid} strokeWidth={1} />
                          <line x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke={T.floorGrid} strokeWidth={1} />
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

            {/* Walk Target Ripple */}
            <g id="walkTargetLayer">
              {walkRipple ? (
                <g transform={`translate(${wPt(walkRipple.u, walkRipple.v, 0.4, center).x}, ${wPt(walkRipple.u, walkRipple.v, 0.4, center).y})`}>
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
                    onClick={(ev) => {
                      ev.stopPropagation();
                      workspaceActions.openRoomPicker(ru, rv, 'add', ev.clientX, ev.clientY);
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
                      <text x={mid.x} y={mid.y + 4} textAnchor="middle" fill="#ffffff" fontSize={11.5} fontWeight={700}>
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

            {/* Agent Name Pills */}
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
                    onSelect={handleSelectAgent}
                  />
                );
              })}
            </g>

            {/* Space Edit Mode Swap & Remove Room Badges */}
            <g id="roomBadgeLayer">
              {spliceMode
                ? sortedRooms.map(({ ru, rv, kind }) => {
                    const mod = MODULE_CATALOG[kind];
                    const bp = wPt(ru * ROOM_S + ROOM_S * 0.72, rv * ROOM_S + ROOM_S * 0.72, 6, center);
                    return (
                      <g key={`badge_${ru}_${rv}`} className="cursor-pointer" data-room-badge={`${ru},${rv}`}>
                        <g
                          onClick={(ev) => {
                            ev.stopPropagation();
                            workspaceActions.openRoomPicker(ru, rv, 'replace', ev.clientX, ev.clientY);
                          }}
                        >
                          <rect
                            x={bp.x - 66}
                            y={bp.y - 13}
                            width={rooms.length > 1 ? 104 : 132}
                            height={26}
                            rx={13}
                            fill="#0f172a"
                            fillOpacity={0.9}
                            stroke={T.snapDash}
                            strokeWidth={1.5}
                          />
                          <text
                            x={bp.x - (rooms.length > 1 ? 14 : 0)}
                            y={bp.y + 4}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize={11}
                            fontWeight={700}
                          >
                            ↻ {mod.icon} {mod.name}
                          </text>
                        </g>
                        {rooms.length > 1 ? (
                          <g
                            onClick={(ev) => {
                              ev.stopPropagation();
                              workspaceActions.removeRoomAt(ru, rv);
                            }}
                          >
                            <circle cx={bp.x + 54} cy={bp.y} r={12} fill="#ef4444" stroke="#ffffff" strokeWidth={1.4} />
                            <text x={bp.x + 54} y={bp.y + 4} textAnchor="middle" fill="#ffffff" fontSize={13} fontWeight={800}>
                              ×
                            </text>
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
                return (
                  <g key={fx.id} transform={`translate(${pt.x}, ${pt.y})`}>
                    <g className="anim-pop">
                      <rect x={-54} y={-11} width={108} height={20} rx={10} fill="#0f172a" stroke="#22d3ee" strokeWidth={1.4} />
                      <text x={0} y={3} textAnchor="middle" fill="#ffffff" fontSize={10} fontWeight={800}>
                        {fx.label}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {/* Hover Prop Tooltip */}
        {tooltip && !pickerTarget ? (
          <div
            id="propTooltip"
            className="fixed z-40 pointer-events-none px-3 py-1.5 rounded-xl text-xs font-semibold shadow-xl border"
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
          <span id="toastIcon">{toast.icon}</span>
          <span id="toastText">{toast.text}</span>
        </div>
      </div>

      {/* Stage Bottom Controls */}
      <div className="absolute bottom-0 left-0 right-0 px-6 pb-4 pt-1 flex flex-col gap-2.5 z-20 pointer-events-none">
        <div className="flex items-center justify-between">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              onClick={() => workspaceActions.resetCamera()}
              className="px-3.5 py-1.5 rounded-full ui-card text-xs font-medium flex items-center gap-1.5 hover:scale-105 transition"
            >
              <span>←</span> <span>Reset View</span>
            </button>
            <button
              onClick={() => workspaceActions.zoomToCloseup()}
              className="px-3.5 py-1.5 rounded-full ui-card text-xs font-medium hidden sm:flex items-center gap-1.5 hover:scale-105 transition"
            >
              <span>🔍</span> <span>140% Detail View</span>
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              onClick={() => workspaceActions.stepZoom(0.14)}
              className="w-8 h-8 rounded-full ui-card text-sm font-bold flex items-center justify-center hover:scale-105"
              title="Zoom In"
            >
              +
            </button>
            <button
              onClick={() => workspaceActions.stepZoom(-0.14)}
              className="w-8 h-8 rounded-full ui-card text-sm font-bold flex items-center justify-center hover:scale-105"
              title="Zoom Out"
            >
              −
            </button>
            <button
              onClick={() => workspaceActions.toggleSpliceMode()}
              className="px-3.5 py-1.5 rounded-full ui-card text-xs font-semibold flex items-center gap-1.5 hover:scale-105 transition"
              style={{ color: 'var(--accent)' }}
            >
              <span>🧩</span>{' '}
              <span id="bottomSpliceBtnText">{spliceMode ? 'Done Editing' : 'Edit Space'}</span>
            </button>
            <button
              onClick={() => workspaceActions.setManageTeamModalOpen(true)}
              className="px-3.5 py-1.5 rounded-full ui-card text-xs font-semibold flex items-center gap-1.5 hover:scale-105 transition"
            >
              <span>👥</span> <span>Manage team</span>
            </button>
          </div>
        </div>

        {/* Bottom Quick-Dispatch Agent Action Bar */}
        <div className="pointer-events-auto max-w-2xl w-full mx-auto px-3 py-2 rounded-full ui-card flex items-center justify-between gap-2 shadow-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => workspaceActions.cycleSelectedAgent()}
            className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-900 text-white flex items-center gap-1.5 shrink-0 hover:opacity-90 transition"
            title="Click to cycle selected agent"
          >
            <span
              id="bottomAgentDot"
              className="w-2 h-2 rounded-full"
              style={{ background: selMeta.dot }}
            />
            <span id="bottomAgentName">
              @{selMeta.name} {selRoleObj.icon}
            </span>
          </button>
          <div className="flex items-center gap-1.5 text-[11px] shrink-0">
            <span className="hidden sm:inline mr-1" style={{ color: 'var(--text-sub)' }}>
              Dispatch to:
            </span>
            <button
              onClick={() => workspaceActions.dispatchSelectedAgentTo('coffee')}
              className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
              style={{ borderColor: 'var(--border-col)' }}
            >
              ☕ Coffee
            </button>
            <button
              onClick={() => workspaceActions.dispatchSelectedAgentTo('board')}
              className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
              style={{ borderColor: 'var(--border-col)' }}
            >
              📊 Whiteboard
            </button>
            <button
              onClick={() => workspaceActions.dispatchSelectedAgentTo('desk')}
              className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
              style={{ borderColor: 'var(--border-col)' }}
            >
              💻 Workstation
            </button>
            <button
              onClick={() => workspaceActions.dispatchSelectedAgentTo('sofa')}
              className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition"
              style={{ borderColor: 'var(--border-col)' }}
            >
              🛋️ Sofa
            </button>
            <button
              onClick={() => workspaceActions.dispatchSelectedAgentTo('arcade')}
              className="px-2.5 py-1 rounded-full font-semibold border hover:opacity-85 transition hidden md:inline-block"
              style={{ borderColor: 'var(--border-col)' }}
            >
              🕹️ Arcade
            </button>
          </div>
        </div>
      </div>
    </main>
  );
};
