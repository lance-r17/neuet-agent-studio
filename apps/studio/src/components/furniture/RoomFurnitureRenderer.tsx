import React from 'react';
import { ROOM_BLUEPRINTS } from '../../engine/blueprints/roomBlueprints';
import { hasRoom, pStr, ROOM_S, SLAB_H, WALL_H, WALL_T, wPt } from '../../engine/isometric';
import { type CanonicalOutboxPlacement, deriveHoloConsensusState } from '../../engine/spatialLoops';
import type {
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  CenterUV,
  DossierRelayState,
  PropInteractionState,
  PropPresentationOverride,
  RoomKind,
  RoomModuleInstance,
  ThemePalette,
} from '../../engine/types';
import { buildCalibratedSofaItems } from './CalibratedSofa';
import { RoundMeetingTable, StandingWhiteboard } from './CollaborationProps';
import { FloorLamp, FringedRug, HangingPothos, SnakePlant } from './DecorProps';
import { CommandDesk, StandardDesk } from './Desks';
import {
  ArcadeOrVending,
  CoffeeCart,
  SnackShelf,
} from './LoungeAndSupplyProps';
import { OutputOutboxStation } from './OutputOutboxStation';
import {
  bindPropEvents,
  type DepthItem,
  type HoverTipCallback,
  type PropActivationEvent,
  type PropClickCallback,
} from './types';

export type { DepthItem, HoverTipCallback, PropActivationEvent, PropClickCallback };

export function buildRoomFurnitureEntries(
  room: RoomModuleInstance,
  allRooms: RoomModuleInstance[],
  T: ThemePalette,
  center: CenterUV,
  propState: PropInteractionState,
  seatedByChairSlot: Map<string, AgentRuntimeState>,
  agentLoadouts: Record<AgentId, AgentLoadout>,
  isMiniPreview: boolean,
  onPropClick?: PropClickCallback,
  onHoverTip?: HoverTipCallback,
  onHideTip?: () => void,
  spatialContext?: {
    activeAgentIds?: readonly AgentId[];
    agents?: Partial<Record<AgentId, AgentRuntimeState>>;
    archivedOutputCount?: number;
    activeDossierRelay?: DossierRelayState | null;
    propPresentationOverrides?: readonly PropPresentationOverride[];
    canonicalOutbox?: CanonicalOutboxPlacement | null;
    outboxArrivalProgress?: number | null;
  },
): DepthItem[] {
  const { ru, rv, kind } = room;
  const bp = ROOM_BLUEPRINTS[kind];
  if (!bp) return [];

  const u0 = ru * ROOM_S;
  const v0 = rv * ROOM_S;
  const rk = isMiniPreview ? `mini_${kind}` : `${ru}_${rv}`;
  const rU = isMiniPreview ? null : ru;
  const rV = isMiniPreview ? null : rv;
  const roomAttr = !isMiniPreview ? `${ru},${rv}` : undefined;
  const items: DepthItem[] = [];

  for (const pl of bp.placements) {
    const key = `${rk}_${pl.keySuffix}`;
    const propOverride = !isMiniPreview
      ? spatialContext?.propPresentationOverrides?.find(
          (ov) => ov.roomKey === rk && ov.placementKey === key,
        )
      : undefined;
    if (pl.kind === 'command_desk') {
      const chairKey = `${rk}_${pl.chairSlotSuffix}`;
      const occ = !isMiniPreview ? seatedByChairSlot.get(chairKey) || null : null;
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <CommandDesk
            u0={u0 + pl.lu}
            v0={v0 + pl.lv}
            T={T}
            center={center}
            cmdScreenSlide={propOverride?.cmdScreenSlide ?? propState.cmdScreenSlide}
            occupantAg={occ}
            occupantLoadout={occ ? agentLoadouts[occ.id] : null}
            roomAttr={roomAttr}
            events={bindPropEvents(
              'cmd_desk',
              'Triple-Monitor Command Desk · Click to switch views & collaborate',
              rU,
              rV,
              'cmd',
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'standard_desk') {
      const chairKey = `${rk}_${pl.chairSlotSuffix}`;
      const occ = !isMiniPreview ? seatedByChairSlot.get(chairKey) || null : null;
      const tipText =
        pl.propKey === 'exec_desk'
          ? 'Executive Focus Desk · Click to stamp approval seal on document'
          : 'Studio Workstation · Click to wake laptop & pair-program';
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <StandardDesk
            u0={u0 + pl.lu}
            v0={v0 + pl.lv}
            isDouble={pl.isDouble}
            propKey={pl.propKey}
            subKey={pl.subKey}
            T={T}
            center={center}
            execApprovedSeal={propState.execApprovedSeal}
            occupantAg={occ}
            occupantLoadout={occ ? agentLoadouts[occ.id] : null}
            roomAttr={roomAttr}
            events={bindPropEvents(
              pl.propKey,
              tipText,
              rU,
              rV,
              pl.subKey,
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'calibrated_sofa') {
      items.push(
        ...buildCalibratedSofaItems(
          key,
          u0 + pl.lu,
          v0 + pl.lv,
          T,
          center,
          propState,
          {
            facing: pl.facing,
            isWide: pl.isWide,
            useAlt: pl.useAlt,
            splitForeground: !isMiniPreview,
            roomRu: !isMiniPreview ? ru : undefined,
            roomRv: !isMiniPreview ? rv : undefined,
            subKey: pl.subKey,
          },
          onPropClick,
          onHoverTip,
          onHideTip,
        ),
      );
    } else if (pl.kind === 'round_table') {
      const consensus =
        !isMiniPreview && spatialContext?.activeAgentIds && spatialContext?.agents
          ? deriveHoloConsensusState(
              ru,
              rv,
              spatialContext.activeAgentIds,
              spatialContext.agents,
              agentLoadouts,
            )
          : null;
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <RoundMeetingTable
            cu={u0 + pl.lu}
            cv={v0 + pl.lv}
            T={T}
            center={center}
            holoTableMode={propState.holoTableMode}
            holoProjectorMode={propOverride?.holoProjectorMode ?? propState.holoProjectorMode}
            consensus={consensus}
            roomAttr={roomAttr}
            events={bindPropEvents(
              'holo_table',
              'Round Conference Table · Click to gather & switch center hologram',
              rU,
              rV,
              'holo',
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'whiteboard') {
      if (!isMiniPreview && propOverride?.substituteHoloEasel) {
        continue;
      }
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <StandingWhiteboard
            u0={u0 + pl.lu}
            v0={v0 + pl.lv}
            T={T}
            center={center}
            whiteboardSlide={propOverride?.whiteboardSlide ?? propState.whiteboardSlide}
            roomAttr={roomAttr}
            events={bindPropEvents(
              'whiteboard',
              'Standing Pitch Whiteboard · Click to cycle slides & co-present',
              rU,
              rV,
              'board',
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'coffee_cart') {
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <CoffeeCart
            u0={u0 + pl.lu}
            v0={v0 + pl.lv}
            T={T}
            center={center}
            coffeeSteaming={propState.coffeeSteaming}
            roomAttr={roomAttr}
            events={bindPropEvents(
              'coffee_cart',
              'Rolling Espresso Cart · Click to brew & gather for coffee',
              rU,
              rV,
              'coffee',
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'snack_shelf') {
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <SnackShelf
            u0={u0 + pl.lu}
            v0={v0 + pl.lv}
            T={T}
            center={center}
            roomAttr={roomAttr}
            events={bindPropEvents(
              'snack_shelf',
              'Office Snack Rack · Click to grab treats',
              rU,
              rV,
              'snack',
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'arcade') {
      const arcadeGroupKey = `${rk}_arcade_grp`;
      const fuzzActive =
        !isMiniPreview && Boolean(spatialContext?.activeAgentIds && spatialContext?.agents)
          ? spatialContext!.activeAgentIds!.some((id) => {
              const ag = spatialContext!.agents![id];
              return Boolean(
                ag && (!ag.path || ag.path.length === 0) && ag.groupKey === arcadeGroupKey,
              );
            }) || propState.arcadeScreen === 2
          : false;
      const tip =
        T.id === 'cyber'
          ? 'NEUET Retro Arcade · Click to run Red-Team Fuzz rig & switch stage'
          : 'Drink Vending & Fuzz Rig · Click to run stress-test or dispense chilled drink';
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <ArcadeOrVending
            u0={u0 + pl.lu}
            v0={v0 + pl.lv}
            T={T}
            center={center}
            arcadeScreen={propState.arcadeScreen}
            fuzzActive={fuzzActive}
            roomAttr={roomAttr}
            events={bindPropEvents('arcade', tip, rU, rV, 'arcade', onPropClick, onHoverTip, onHideTip)}
          />
        ),
      });
    } else if (pl.kind === 'boxes_bin') {
      const canonical = spatialContext?.canonicalOutbox;
      if (!isMiniPreview && canonical && (canonical.layoutMode !== 'standard' || canonical.roomKey !== rk)) {
        continue;
      }
      const outboxPt = wPt(u0 + 4.15, v0 + 3.8, 0, center);
      const outboxGroupKey = `${rk}_outbox_grp`;
      const outboxActive =
        !isMiniPreview && Boolean(spatialContext?.activeAgentIds && spatialContext?.agents)
          ? spatialContext!.activeAgentIds!.some((id) => {
              const ag = spatialContext!.agents![id];
              return Boolean(
                ag && (!ag.path || ag.path.length === 0) && ag.groupKey === outboxGroupKey,
              );
            }) || spatialContext?.activeDossierRelay?.kind === 'output'
          : false;
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <OutputOutboxStation
            x={outboxPt.x}
            y={outboxPt.y}
            T={T}
            theme={T.id}
            layoutMode="standard"
            arrivalProgress={spatialContext?.outboxArrivalProgress ?? undefined}
            outputCount={spatialContext?.archivedOutputCount ?? 8}
            active={outboxActive}
            roomAttr={roomAttr}
            events={bindPropEvents(
              'boxes',
              'Verified Output Outbox · Click to inspect & seal Outputs',
              rU,
              rV,
              'outbox',
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'floor_lamp') {
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <FloorLamp
            u={u0 + pl.lu}
            v={v0 + pl.lv}
            T={T}
            center={center}
            lampOn={propState.lampOn}
            events={bindPropEvents(
              'lamp',
              'Ambient Floor Lamp · Click to toggle warm/neon glow',
              rU,
              rV,
              undefined,
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'snake_plant') {
      items.push({
        key,
        depth: u0 + pl.depthLu + (v0 + pl.depthLv),
        node: (
          <SnakePlant
            u={u0 + pl.lu}
            v={v0 + pl.lv}
            T={T}
            center={center}
            plantBloomed={propState.plantBloomed}
            events={bindPropEvents(
              'plant',
              'Potted Snake Plant · Click to water & bloom',
              rU,
              rV,
              undefined,
              onPropClick,
              onHoverTip,
              onHideTip,
            )}
          />
        ),
      });
    } else if (pl.kind === 'hanging_pothos') {
      if (isMiniPreview || !pl.hideWhenHasNeNeighbor || !hasRoom(allRooms, ru - 1, rv)) {
        items.push({
          key,
          depth: u0 + pl.depthLu + (v0 + pl.depthLv),
          node: (
            <HangingPothos
              u={u0 + pl.lu}
              v={v0 + pl.lv}
              T={T}
              center={center}
              onClick={onPropClick ? (ev) => onPropClick('plant', ev) : undefined}
            />
          ),
        });
      }
    } else if (pl.kind === 'fringed_rug') {
      items.push({
        key,
        depth: (ru + rv) * ROOM_S + pl.depthOffset,
        node: <FringedRug u={u0 + pl.lu} v={v0 + pl.lv} T={T} center={center} />,
      });
    }
  }

  const canonical = !isMiniPreview ? spatialContext?.canonicalOutbox : null;
  if (canonical && canonical.compactAtRoundtable && canonical.roomKey === rk) {
    const outPt = wPt(canonical.monumentUV.u, canonical.monumentUV.v, 0, center);
    const outboxActive =
      Boolean(spatialContext?.activeDossierRelay?.kind === 'output') ||
      Boolean(
        typeof spatialContext?.outboxArrivalProgress === 'number' &&
          spatialContext.outboxArrivalProgress > 0,
      );
    items.push({
      key: `${rk}_compact_outbox`,
      depth: canonical.depth,
      node: (
        <OutputOutboxStation
          x={outPt.x}
          y={outPt.y}
          T={T}
          theme={T.id}
          layoutMode="compact"
          arrivalProgress={spatialContext?.outboxArrivalProgress ?? undefined}
          outputCount={spatialContext?.archivedOutputCount ?? 8}
          active={outboxActive}
          roomAttr={roomAttr}
          events={bindPropEvents(
            'boxes',
            canonical.destinationLabel,
            rU,
            rV,
            'outbox',
            onPropClick,
            onHoverTip,
            onHideTip,
          )}
        />
      ),
    });
  }

  return items;
}

export const RoomMiniPreviewSvg: React.FC<{
  kindId: RoomKind;
  T: ThemePalette;
  propState: PropInteractionState;
  agentLoadouts: Record<AgentId, AgentLoadout>;
}> = ({ kindId, T, propState, agentLoadouts }) => {
  const miniCenter: CenterUV = { cu: ROOM_S * 0.5, cv: ROOM_S * 0.5 };
  const f00 = wPt(0, 0, 0, miniCenter);
  const f01 = wPt(0, ROOM_S, 0, miniCenter);
  const f11 = wPt(ROOM_S, ROOM_S, 0, miniCenter);
  const f10 = wPt(ROOM_S, 0, 0, miniCenter);
  const b10 = wPt(ROOM_S, 0, -SLAB_H, miniCenter);
  const b11 = wPt(ROOM_S, ROOM_S, -SLAB_H, miniCenter);
  const b01 = wPt(0, ROOM_S, -SLAB_H, miniCenter);

  const nwIn = [
    wPt(0, 0, 0, miniCenter),
    wPt(ROOM_S, 0, 0, miniCenter),
    wPt(ROOM_S, 0, WALL_H, miniCenter),
    wPt(0, 0, WALL_H, miniCenter),
  ];
  const neIn = [
    wPt(0, 0, 0, miniCenter),
    wPt(0, ROOM_S, 0, miniCenter),
    wPt(0, ROOM_S, WALL_H, miniCenter),
    wPt(0, 0, WALL_H, miniCenter),
  ];
  const capL = [
    wPt(-WALL_T, -WALL_T, WALL_H, miniCenter),
    wPt(-WALL_T, 0, WALL_H, miniCenter),
    wPt(ROOM_S, 0, WALL_H, miniCenter),
    wPt(ROOM_S, -WALL_T, WALL_H, miniCenter),
  ];
  const capR = [
    wPt(-WALL_T, -WALL_T, WALL_H, miniCenter),
    wPt(0, -WALL_T, WALL_H, miniCenter),
    wPt(0, ROOM_S, WALL_H, miniCenter),
    wPt(-WALL_T, ROOM_S, WALL_H, miniCenter),
  ];
  const sL1 = wPt(ROOM_S - 0.12, 0.02, WALL_H - 6, miniCenter);
  const sL2 = wPt(0.12, 0.02, WALL_H - 6, miniCenter);
  const sR1 = wPt(0.02, 0.12, WALL_H - 6, miniCenter);
  const sR2 = wPt(0.02, ROOM_S - 0.12, WALL_H - 6, miniCenter);

  const roomObj: RoomModuleInstance = { ru: 0, rv: 0, kind: kindId };
  const miniQueue = buildRoomFurnitureEntries(
    roomObj,
    [roomObj],
    T,
    miniCenter,
    propState,
    new Map(),
    agentLoadouts,
    true,
  );
  miniQueue.sort((a, b) => a.depth - b.depth);

  return (
    <svg viewBox="-200 -142 400 250" className="w-full h-24 pointer-events-none">
      <polygon points={pStr([f10, f11, b11, b10])} fill={T.wallOuter} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr([f11, f01, b01, b11])} fill={T.wallNE} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr([f00, f01, f11, f10])} fill={T.floorMain} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      {[1, 2, 3, 4].map((g) => {
        const step = (ROOM_S / 5) * g;
        const a1 = wPt(step, 0, 0, miniCenter);
        const a2 = wPt(step, ROOM_S, 0, miniCenter);
        const b1 = wPt(0, step, 0, miniCenter);
        const b2 = wPt(ROOM_S, step, 0, miniCenter);
        return (
          <React.Fragment key={g}>
            <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke={T.floorGrid} strokeWidth={1} />
            <line x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke={T.floorGrid} strokeWidth={1} />
          </React.Fragment>
        );
      })}
      <polygon points={pStr(nwIn)} fill={T.wallNW} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr(neIn)} fill={T.wallNE} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <line x1={sL1.x} y1={sL1.y} x2={sL2.x} y2={sL2.y} stroke={T.trimStrip} strokeWidth={2.6} strokeLinecap="round" />
      <line x1={sR1.x} y1={sR1.y} x2={sR2.x} y2={sR2.y} stroke={T.trimStrip} strokeWidth={2.6} strokeLinecap="round" />
      <polygon points={pStr(capL)} fill={T.wallCap} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      <polygon points={pStr(capR)} fill={T.wallCap} stroke={T.ink} strokeWidth={2} strokeLinejoin="round" />
      {miniQueue.map((it) => (
        <React.Fragment key={it.key}>{it.node}</React.Fragment>
      ))}
    </svg>
  );
};
