import { describe, expect, it } from 'vitest';
import { installSimulatedVisualViewportInitScript } from '../../../../../scripts/lib/simulate-visual-viewport.mjs';
import { ROOM_BLUEPRINTS } from '../blueprints/roomBlueprints';
import { AGENT_ORDER, createDefaultLoadout, PRESET_LAYOUTS } from '../catalog';
import {
  assignAgentsToRooms,
  collectStationGroups,
  coordinateGroupArrivalMut,
  getAgentWalkSpeed,
  sendAgentToFloorPointMut,
} from '../coordination';
import {
  computeSnapCandidates,
  getRoomsCenterUV,
  ROOM_S,
  screenSvgToWorldUV,
  wPt,
} from '../isometric';
import { computeAStarPath, isPointWalkable } from '../pathfinding';
import { migrateLoadoutForRole, ROLE_ORDER } from '../roles';
import type { AgentId } from '../types';
import { parseHarnessParams } from '../urlHarness';

describe('2:1 Isometric Projection & Floorplan Geometry', () => {
  it('round-trips world (u, v) <-> screen SVG (x, y) at z=0', () => {
    const center = getRoomsCenterUV(PRESET_LAYOUTS.quad);
    expect(center).toEqual({ cu: 5.5, cv: 5.5 });

    const testCoords = [
      { u: 0, v: 0 },
      { u: 2.75, v: 8.25 },
      { u: 9.4, v: 1.6 },
      { u: 5.5, v: 5.5 },
    ];

    for (const { u, v } of testCoords) {
      const pt = wPt(u, v, 0, center);
      const back = screenSvgToWorldUV(pt.x, pt.y, center);
      expect(back.u).toBeCloseTo(u, 2);
      expect(back.v).toBeCloseTo(v, 2);
    }
  });

  it('computes valid adjacent snap candidates within [-1..3] grid bounds', () => {
    const cands = computeSnapCandidates([{ ru: 0, rv: 0, kind: 'cmd' }]);
    expect(cands).toHaveLength(4);
    expect(cands).toEqual(
      expect.arrayContaining([
        { ru: 1, rv: 0 },
        { ru: -1, rv: 0 },
        { ru: 0, rv: 1 },
        { ru: 0, rv: -1 },
      ]),
    );
  });
});

describe('Cross-Room A* Pathfinding & Walkable Obstacles', () => {
  it('opens shared interior doorways while sealing outer perimeter walls', () => {
    const quad = PRESET_LAYOUTS.quad;
    // Outer NW wall of (0,0) is blocked within 0.34 margin
    expect(isPointWalkable(quad, 2.5, 0.15)).toBe(false);
    // Shared threshold between (0,0) and (1,0) at u = 5.5 is walkable!
    expect(isPointWalkable(quad, ROOM_S - 0.1, 3.2)).toBe(true);
    expect(isPointWalkable(quad, ROOM_S + 0.1, 3.2)).toBe(true);
  });

  it('finds unobstructed cross-room paths across a 6-room campus', () => {
    const mega = PRESET_LAYOUTS.mega;
    // Walk from Command Pod (0,0) to Focus Suite (0,2)
    const path = computeAStarPath(mega, 3.0, 3.0, 3.0, 2 * ROOM_S + 3.0);
    expect(path.length).toBeGreaterThan(2);
    for (const wp of path) {
      expect(isPointWalkable(mega, wp.u, wp.v)).toBe(true);
    }
  });
});

describe('Mutual Slot Coordination & Personal-Space Separation', () => {
  it('shifts centered solo presenter aside when a second agent joins Whiteboard (formation)', () => {
    const rooms = PRESET_LAYOUTS.quad;
    const seq = { current: 1 };
    const active: AgentId[] = ['ara', 'remi'];
    const agents = assignAgentsToRooms(rooms, active, {}, false, seq);
    const boardGrp = collectStationGroups(rooms).find((g) => g.tag === 'board')!;
    expect(boardGrp.archetype).toBe('formation');

    // Remi starts solo at board; send Ara to join Remi at the board
    coordinateGroupArrivalMut(rooms, active, agents, 'remi', boardGrp, seq);
    const res = coordinateGroupArrivalMut(rooms, active, agents, 'ara', boardGrp, seq);
    expect(res.moved).toBe(true);
    expect(agents.remi.stationKey).not.toBe(agents.ara.stationKey);
  });

  it('scoots seated sofa occupant to empty cushion when clicked cushion is occupied (sofa2)', () => {
    const rooms = PRESET_LAYOUTS.quad;
    const seq = { current: 1 };
    const active: AgentId[] = ['luna', 'ara', 'miro'];
    const agents = assignAgentsToRooms(rooms, active, {}, false, seq);
    const sofaGrp = collectStationGroups(rooms).find((g) => g.archetype === 'sofa2')!;
    if (sofaGrp.archetype !== 'sofa2') throw new Error('expected sofa2');

    // Seat Luna on cushion 1
    coordinateGroupArrivalMut(rooms, active, agents, 'luna', sofaGrp, seq, {
      clickV: sofaGrp.cushions[0].v - 0.2,
    });
    expect(agents.luna.stationKey).toBe(sofaGrp.cushions[0].key);

    // Click directly on cushion 1 to send Ara -> Luna scoots to cushion 2!
    const res2 = coordinateGroupArrivalMut(rooms, active, agents, 'ara', sofaGrp, seq, {
      clickV: sofaGrp.cushions[0].v - 0.2,
    });
    expect(res2.adjustedNames).toContain('Luna');
    expect(agents.luna.stationKey).toBe(sofaGrp.cushions[1].key);
    expect(agents.ara.stationKey).toBe(sofaGrp.cushions[0].key);

    // Send 3rd agent Miro -> earliest-arrived occupant stands up to sideSlot!
    const res3 = coordinateGroupArrivalMut(rooms, active, agents, 'miro', sofaGrp, seq);
    expect(res3.adjustedNames.length).toBe(1);
    const sideOccupant = active.find((id) => agents[id].stationKey === sofaGrp.sideSlot.key);
    expect(sideOccupant).toBeDefined();
  });

  it('moves seated desk occupant into partner slot when teammate is dispatched to same desk (seat_with_partners)', () => {
    const rooms = PRESET_LAYOUTS.quad;
    const seq = { current: 1 };
    const active: AgentId[] = ['ara', 'kai'];
    const agents = assignAgentsToRooms(rooms, active, {}, false, seq);
    const cmdGrp = collectStationGroups(rooms).find((g) => g.subKey === 'cmd')!;
    if (cmdGrp.archetype !== 'seat_with_partners') throw new Error('expected seat_with_partners');

    coordinateGroupArrivalMut(rooms, active, agents, 'ara', cmdGrp, seq);
    expect(agents.ara.stationKey).toBe(cmdGrp.primarySeat.key);

    const res = coordinateGroupArrivalMut(rooms, active, agents, 'kai', cmdGrp, seq);
    expect(res.adjustedNames).toContain('Ara');
    expect(agents.ara.stationKey).toBe(cmdGrp.partnerSlots[0].key);
    expect(agents.kai.stationKey).toBe(cmdGrp.primarySeat.key);
  });

  it('mutually separates two standing agents on floor clicks so they face each other', () => {
    const rooms = PRESET_LAYOUTS.quad;
    const seq = { current: 1 };
    const active: AgentId[] = ['ara', 'remi'];
    const agents = assignAgentsToRooms(rooms, active, {}, false, seq);

    // Place Remi standing in open walkway
    agents.remi = {
      ...agents.remi,
      u: 3.2,
      v: 3.2,
      walkOriginU: 3.2,
      walkOriginV: 3.2,
      pose: 'stand_mug',
      targetStation: null,
      path: [],
    };

    const res = sendAgentToFloorPointMut(rooms, active, agents, 'ara', 3.25, 3.25, seq, false);
    expect(res.moved).toBe(true);
    expect(res.adjustedOtherName).toBe('Remi');
    expect(agents['ara'].targetStation?.status).toBe('CHATTING');
    expect(agents['remi'].targetStation?.status).toBe('CHATTING');
  });
});

describe('Calibrated Walk Speed & URL Harness Slot Parameter', () => {
  it('returns flat 3.2 walk speed across all 10 Agents and Role migrations', () => {
    for (const agentId of AGENT_ORDER) {
      const ld = createDefaultLoadout(agentId);
      expect(getAgentWalkSpeed(ld)).toBe(3.2);
      for (const roleId of ROLE_ORDER) {
        const migrated = migrateLoadoutForRole(ld, roleId).loadout;
        expect(getAgentWalkSpeed(migrated)).toBe(3.2);
      }
    }
    expect(getAgentWalkSpeed()).toBe(3.2);
  });

  it('parses valid ?slot=mcp and ?slot=protocol while ignoring locked or invalid slot values', () => {
    expect(parseHarnessParams('?slot=mcp')).toEqual({ slot: 'mcp' });
    expect(parseHarnessParams('?slot=protocol')).toEqual({ slot: 'protocol' });
    expect(parseHarnessParams('?slot=primary')).toEqual({});
    expect(parseHarnessParams('?slot=relic')).toEqual({});
    expect(parseHarnessParams('?slot=gear')).toEqual({});
  });

  it('parses ?debugViewport=1|true|0|false and ignores invalid debugViewport values', () => {
    expect(parseHarnessParams('?debugViewport=1')).toEqual({ debugViewport: true });
    expect(parseHarnessParams('?debugViewport=true')).toEqual({ debugViewport: true });
    expect(parseHarnessParams('?debugViewport=0')).toEqual({ debugViewport: false });
    expect(parseHarnessParams('?debugViewport=false')).toEqual({ debugViewport: false });
    expect(parseHarnessParams('?debugViewport=invalid')).toEqual({});
    expect(parseHarnessParams('?debugViewport=2')).toEqual({});
  });

  it('parses valid 13th ?loop= spatial loop presets and ignores invalid loop values', () => {
    for (const preset of ['sandbox', 'relay', 'consensus', 'qa', 'fields', 'all'] as const) {
      expect(parseHarnessParams(`?loop=${preset}`)).toEqual({ loop: preset });
    }
    expect(parseHarnessParams('?loop=unknown')).toEqual({});
    expect(parseHarnessParams('?loop=')).toEqual({});
  });

  it('parses ?scenario=, ?panel=, and ?replay= harness parameters cleanly while ignoring invalid values', () => {
    for (const scenario of ['hitl', 'completed', 'factory4', 'factory2', 'parallel'] as const) {
      expect(parseHarnessParams(`?scenario=${scenario}`)).toEqual({ scenario });
    }
    for (const panel of ['inspector', 'thread', 'outputs', 'roster'] as const) {
      expect(parseHarnessParams(`?panel=${panel}`)).toEqual({ panel });
    }
    expect(parseHarnessParams('?replay=1')).toEqual({ replay: 1 });
    expect(parseHarnessParams('?replay=12')).toEqual({ replay: 12 });
    expect(parseHarnessParams('?replay=output')).toEqual({ replay: 'output' });
    expect(parseHarnessParams('?replay=0')).toEqual({});
    expect(parseHarnessParams('?replay=-3')).toEqual({});
    expect(parseHarnessParams('?replay=+2')).toEqual({});
    expect(parseHarnessParams('?replay=1.5')).toEqual({});
    expect(parseHarnessParams('?replay=9999999999999999999')).toEqual({});
    expect(parseHarnessParams('?replay=invalid')).toEqual({});
    expect(parseHarnessParams('?scenario=hitl&panel=thread')).toEqual({
      scenario: 'hitl',
      panel: 'thread',
    });
    expect(parseHarnessParams('?scenario=invalid&panel=unknown')).toEqual({});
    expect(parseHarnessParams('')).toEqual({});
  });

  it('parses all 18 documented URL harness parameters cleanly and ignores invalid entries', () => {
    const parsedAll18 = parseHarnessParams(
      '?freeze=1&clock=09:42&theme=watercolor&preset=mega&agent=leo&splice=1&tab=agent&detent=full&dock=right&labels=all&inspector=collapsed&slot=protocol&debugViewport=1&loop=all&scenario=parallel&panel=outputs&replay=output&thread=factory-14',
    );
    expect(Object.keys(parsedAll18).sort()).toEqual([
      'agent',
      'clock',
      'debugViewport',
      'detent',
      'dock',
      'freeze',
      'inspector',
      'labels',
      'loop',
      'panel',
      'preset',
      'replay',
      'scenario',
      'slot',
      'splice',
      'tab',
      'theme',
      'thread',
    ]);
    expect(parsedAll18).toEqual({
      freeze: true,
      clock: '09:42',
      theme: 'watercolor',
      preset: 'mega',
      agent: 'leo',
      splice: true,
      tab: 'agent',
      detent: 'full',
      dock: 'right',
      labels: 'all',
      inspector: 'collapsed',
      slot: 'protocol',
      debugViewport: true,
      loop: 'all',
      scenario: 'parallel',
      panel: 'outputs',
      replay: 'output',
      thread: 'factory-14',
    });

    expect(parseHarnessParams('?dock=bottom').dock).toBe('bottom');
    expect(parseHarnessParams('?dock=right').dock).toBe('right');
    expect(parseHarnessParams('?dock=BOTTOM').dock).toBeUndefined();
    expect(parseHarnessParams('?dock=left').dock).toBeUndefined();

    for (const allowedThread of [
      'factory-14',
      'factory-18',
      'factory-23',
      'factory-28',
      'factory-31',
      'factory-32',
    ] as const) {
      expect(parseHarnessParams(`?thread=${allowedThread}`).thread).toBe(allowedThread);
    }

    const sampleSqliteTarget = '../' + ['bot-items', 'sqlite'].join('.');
    const sampleHostDir = ['', 'home', 'node', '.config', 'orca'].join('/');
    expect(parseHarnessParams('?thread=bogus').thread).toBeUndefined();
    expect(parseHarnessParams(`?thread=${sampleSqliteTarget}`).thread).toBeUndefined();
    expect(parseHarnessParams(`?thread=${sampleHostDir}`).thread).toBeUndefined();
  });

  it('drives shared installSimulatedVisualViewportInitScript defaults, resize/scroll events, quiet mutations, page offsets, and listener removal', () => {
    const origWindow = (globalThis as { window?: unknown }).window;
    const mockWindow: Record<string, unknown> = {};
    (globalThis as { window?: unknown }).window = mockWindow;

    try {
      installSimulatedVisualViewportInitScript({ width: 669, height: 547 });
      const vv = mockWindow.visualViewport as VisualViewport;
      const setVv = mockWindow.__nasSetSimulatedVisualViewport as (
        patch: {
          width?: number;
          height?: number;
          offsetLeft?: number;
          offsetTop?: number;
          pageLeft?: number;
          pageTop?: number;
          scale?: number;
        },
        options?: { emitEvents?: boolean },
      ) => void;

      expect(vv.width).toBe(669);
      expect(vv.height).toBe(547);
      expect(vv.offsetLeft).toBe(0);
      expect(vv.offsetTop).toBe(0);
      expect(vv.pageLeft).toBe(0);
      expect(vv.pageTop).toBe(0);
      expect(vv.scale).toBe(1);

      const events: string[] = [];
      const onAddResize = () => events.push('listener:resize');
      const onAddScroll = () => events.push('listener:scroll');
      vv.addEventListener('resize', onAddResize);
      vv.addEventListener('scroll', onAddScroll);
      vv.onresize = () => events.push('prop:resize');
      vv.onscroll = () => events.push('prop:scroll');

      // Default emitEvents: true fires resize (listener then prop) then scroll (listener then prop)
      setVv({ offsetLeft: 12, offsetTop: 8 });
      expect(vv.offsetLeft).toBe(12);
      expect(vv.pageLeft).toBe(12);
      expect(vv.offsetTop).toBe(8);
      expect(vv.pageTop).toBe(8);
      expect(events).toEqual([
        'listener:resize',
        'prop:resize',
        'listener:scroll',
        'prop:scroll',
      ]);

      // Quiet mutation (emitEvents: false) updates explicit page positions without firing listeners
      events.length = 0;
      setVv({ width: 700, pageLeft: 44, pageTop: 22 }, { emitEvents: false });
      expect(vv.width).toBe(700);
      expect(vv.offsetLeft).toBe(12);
      expect(vv.pageLeft).toBe(44);
      expect(vv.pageTop).toBe(22);
      expect(events).toEqual([]);

      // removeEventListener unregisters cleanly
      vv.removeEventListener('resize', onAddResize);
      setVv({ scale: 1.5 });
      expect(vv.scale).toBe(1.5);
      expect(events).toEqual(['prop:resize', 'listener:scroll', 'prop:scroll']);
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = origWindow;
      }
    }
  });
});

describe('Co-located RoomModuleBlueprints Walkability Invariants', () => {
  it('ensures every Station Slot walkOrigin across all 6 RoomModule blueprints is walkable', () => {
    const kinds = Object.keys(ROOM_BLUEPRINTS) as Array<keyof typeof ROOM_BLUEPRINTS>;
    expect(kinds).toHaveLength(6);

    for (const kind of kinds) {
      const singleRoom = [{ ru: 0, rv: 0, kind }];
      const groups = collectStationGroups(singleRoom);
      expect(groups.length).toBeGreaterThan(0);

      for (const grp of groups) {
        const slots =
          grp.archetype === 'formation'
            ? [grp.soloSlot, ...grp.multiSlots]
            : grp.archetype === 'sofa2'
              ? [...grp.cushions, grp.sideSlot]
              : [grp.primarySeat, ...grp.partnerSlots];

        for (const slot of slots) {
          const walkable = isPointWalkable(singleRoom, slot.walkU, slot.walkV);
          expect(
            walkable,
            `Slot "${slot.key}" in RoomModule "${kind}" has unwalkable walkOrigin (${slot.walkU}, ${slot.walkV})`,
          ).toBe(true);
        }
      }
    }
  });
});
