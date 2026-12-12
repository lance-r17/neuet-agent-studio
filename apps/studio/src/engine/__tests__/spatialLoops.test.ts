import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROOM_BLUEPRINTS } from '../blueprints/roomBlueprints';
import { AGENT_ORDER, createDefaultLoadout, PRESET_LAYOUTS, PROP_METADATA } from '../catalog';
import {
  assignAgentsToRooms,
  collectStationGroups,
  coordinateGroupArrivalMut,
} from '../coordination';
import { isPointWalkable } from '../pathfinding';
import { getOrderedMcpModulesForRole, migrateLoadoutForRole, ROLE_ORDER, ROLES_SPEC } from '../roles';
import {
  buildDossierRelayWaypoints,
  deriveAuditorScanBeams,
  deriveDeskDockingState,
  deriveHoloConsensusState,
  deriveRoomExecutionFields,
  interpolateRelayPoint,
  isFloorplanConnectedAfterRemoval,
  resolveStationByCapability,
} from '../spatialLoops';
import type {
  AgentId,
  AgentLoadout,
  RoomModuleInstance,
  StationCapability,
} from '../types';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');

const ZERO_EMOJI_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const CJK_RE = /[\u3400-\u9fff]/u;

const BANNED_GLOSSARY_RE =
  /\b(?:deliverables?|auras?|buffs?|briefs?|artifacts?|packets?|popups?|zones?|widgets?)\b/i;

const ALL_CAPABILITIES: readonly StationCapability[] = [
  'command',
  'workstation',
  'pitch_board',
  'roundtable',
  'deep_focus',
  'fuzz_rig',
  'outbox',
  'compaction_lounge',
  'qa_review',
];

function createAllDefaultLoadouts(): Record<AgentId, AgentLoadout> {
  const out = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    out[id] = createDefaultLoadout(id);
  }
  return out;
}

describe('Floorplan Articulation-Point BFS Guard (isFloorplanConnectedAfterRemoval)', () => {
  it('guards 1-room minimum, allows 2-room leaf removal, and detects linear / L / 2x2 / T / mega articulation points', () => {
    expect(isFloorplanConnectedAfterRemoval([], 0, 0)).toBe(false);
    expect(
      isFloorplanConnectedAfterRemoval([{ ru: 0, rv: 0, kind: 'cmd' }], 0, 0),
    ).toBe(false);

    const twoRooms: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 1, rv: 0, kind: 'pitch' },
    ];
    expect(isFloorplanConnectedAfterRemoval(twoRooms, 0, 0)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(twoRooms, 1, 0)).toBe(true);

    const linearThree: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 1, rv: 0, kind: 'pitch' },
      { ru: 2, rv: 0, kind: 'maker' },
    ];
    expect(isFloorplanConnectedAfterRemoval(linearThree, 0, 0)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(linearThree, 1, 0)).toBe(false);
    expect(isFloorplanConnectedAfterRemoval(linearThree, 2, 0)).toBe(true);

    // L-Shape: (0,0) bridges (1,0) and (0,1)
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.lshape, 0, 0)).toBe(false);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.lshape, 1, 0)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.lshape, 0, 1)).toBe(true);

    // 2x2 Quad: every corner has 2 neighbors and leaves a connected L-shape
    for (const room of PRESET_LAYOUTS.quad) {
      expect(
        isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.quad, room.ru, room.rv),
      ).toBe(true);
    }

    // T-Shape: (0,1) bridges (0,0)/(0,2)/(1,1), and (1,1) bridges (2,1)
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.tshape, 0, 1)).toBe(false);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.tshape, 1, 1)).toBe(false);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.tshape, 0, 0)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.tshape, 0, 2)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.tshape, 2, 1)).toBe(true);

    // Campus (mega): (1,0) bridges (2,0) maker; (0,1) bridges (0,2) focus; (0,0), (1,1), (2,0), (0,2) stay connected
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.mega, 1, 0)).toBe(false);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.mega, 0, 1)).toBe(false);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.mega, 0, 0)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.mega, 1, 1)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.mega, 2, 0)).toBe(true);
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.mega, 0, 2)).toBe(true);

    // Non-existent coordinates preserve existing connectivity state
    expect(isFloorplanConnectedAfterRemoval(PRESET_LAYOUTS.lshape, 9, 9)).toBe(true);
    expect(
      isFloorplanConnectedAfterRemoval(
        [
          { ru: 0, rv: 0, kind: 'cmd' },
          { ru: 2, rv: 2, kind: 'lounge' },
        ],
        9,
        9,
      ),
    ).toBe(false);
  });
});

describe('Station Capability Fallback Chains (resolveStationByCapability)', () => {
  it('resolves all 9 capabilities cleanly on mega (degraded: false) and degrades gracefully to Command Desk on lshape / quad', () => {
    for (const cap of ALL_CAPABILITIES) {
      const megaRes = resolveStationByCapability(cap, PRESET_LAYOUTS.mega);
      expect(megaRes.capability).toBe(cap);
      expect(megaRes.degraded).toBe(false);
      expect(megaRes.missingRoomKind).toBeNull();
      expect(megaRes.hint).toBeNull();
      expect(megaRes.group).not.toBeNull();
    }

    for (const compactKey of ['lshape', 'quad'] as const) {
      const compactRooms = PRESET_LAYOUTS[compactKey];
      for (const [cap, expectedMissing] of [
        ['deep_focus', 'focus'],
        ['fuzz_rig', 'maker'],
      ] as const) {
        const res = resolveStationByCapability(cap, compactRooms);
        expect(res.degraded).toBe(true);
        expect(res.missingRoomKind).toBe(expectedMissing);
        expect(res.group?.subKey).toBe('cmd');
        expect(res.hint && res.hint.length > 15).toBe(true);
        expect(ZERO_EMOJI_RE.test(res.hint ?? '')).toBe(false);
        expect(CJK_RE.test(res.hint ?? '')).toBe(false);
        expect(BANNED_GLOSSARY_RE.test(res.hint ?? '')).toBe(false);
      }

      const compactOutbox = resolveStationByCapability('outbox', compactRooms);
      expect(compactOutbox.degraded).toBe(true);
      expect(compactOutbox.missingRoomKind).toBe('maker');
      expect(compactOutbox.group?.subKey).toBe('holo');
      expect(compactOutbox.hint && compactOutbox.hint.length > 15).toBe(true);
      expect(ZERO_EMOJI_RE.test(compactOutbox.hint ?? '')).toBe(false);
      expect(CJK_RE.test(compactOutbox.hint ?? '')).toBe(false);
      expect(BANNED_GLOSSARY_RE.test(compactOutbox.hint ?? '')).toBe(false);
    }

    // Pitchless Floorplan without maker OR pitch degrades outbox cleanly to Command Desk
    const pitchlessOutbox = resolveStationByCapability('outbox', [
      { ru: 0, rv: 0, kind: 'cmd' },
      { ru: 0, rv: 1, kind: 'lounge' },
    ]);
    expect(pitchlessOutbox.degraded).toBe(true);
    expect(pitchlessOutbox.missingRoomKind).toBe('maker');
    expect(pitchlessOutbox.group?.subKey).toBe('cmd');

    // lshape lacks Dual Dev Studio -> workstation falls back to Command Desk
    const lshapeWorkstation = resolveStationByCapability('workstation', PRESET_LAYOUTS.lshape);
    expect(lshapeWorkstation.degraded).toBe(true);
    expect(lshapeWorkstation.missingRoomKind).toBe('collab');
    expect(lshapeWorkstation.group?.subKey).toBe('cmd');
    expect(BANNED_GLOSSARY_RE.test(lshapeWorkstation.hint ?? '')).toBe(false);
  });

  it('falls back along secondary tail when custom Floorplan has swapped out Command Pod', () => {
    const customWithDesk: RoomModuleInstance[] = [
      { ru: 0, rv: 0, kind: 'collab' },
      { ru: 1, rv: 0, kind: 'focus' },
    ];
    const cmdFallback = resolveStationByCapability('command', customWithDesk);
    expect(cmdFallback.degraded).toBe(true);
    expect(cmdFallback.missingRoomKind).toBe('cmd');
    expect(cmdFallback.group?.tag).toBe('desk');

    // compaction_lounge falls back to focus_chair when lounge is absent but focus is present
    const loungeToFocus = resolveStationByCapability('compaction_lounge', customWithDesk);
    expect(loungeToFocus.degraded).toBe(true);
    expect(loungeToFocus.missingRoomKind).toBe('lounge');
    expect(loungeToFocus.group?.subKey).toBe('focus_chair');

    // Custom Floorplan with zero desks at all falls back to stationGroups[0]
    const loungeOnly: RoomModuleInstance[] = [{ ru: 0, rv: 0, kind: 'lounge' }];
    const outboxOnLounge = resolveStationByCapability('outbox', loungeOnly);
    expect(outboxOnLounge.degraded).toBe(true);
    expect(outboxOnLounge.group).not.toBeNull();
    expect(BANNED_GLOSSARY_RE.test(outboxOnLounge.hint ?? '')).toBe(false);
  });
});

describe('Pure Spatial Loop Derivations & Generic Auditor Pairing', () => {
  it('derives DeskDockingState across all 5 Roles x whitelisted MCP Modules, standby slides, and Focus Suite trim', () => {
    for (const slide of [0, 1, 2]) {
      const standby = deriveDeskDockingState(null, slide, slide === 2);
      expect(standby.screenMode).toBe('standby');
      expect(standby.sideDock).toBe('none');
      expect(standby.roleId).toBeNull();
      expect(standby.mcpId).toBeNull();
      expect(standby.inFocusSuite).toBe(slide === 2);
    }

    for (const role of ROLE_ORDER) {
      const spec = ROLES_SPEC[role];
      const allowedMcps = getOrderedMcpModulesForRole(role).filter(
        (m) => spec.mcpAccess[m].allowed,
      );
      expect(allowedMcps.length).toBeGreaterThanOrEqual(2);

      for (const mcp of allowedMcps) {
        const ld: AgentLoadout = {
          role,
          primary: spec.lockedPrimary.id,
          mcp,
          protocol: spec.defaultProtocol,
        };
        const stdDock = deriveDeskDockingState(ld, 0, false);
        const focusDock = deriveDeskDockingState(ld, 0, true);
        expect(stdDock.screenMode).not.toBe('standby');
        expect(stdDock.roleId).toBe(role);
        expect(stdDock.mcpId).toBe(mcp);
        expect(stdDock.inFocusSuite).toBe(false);
        expect(focusDock.inFocusSuite).toBe(true);
      }
    }

    expect(
      deriveDeskDockingState(
        { role: 'builder', primary: 'term_dev', mcp: 'mcp_sandbox', protocol: 'proto_pair' },
        0,
      ),
    ).toMatchObject({ screenMode: 'builder_sandbox', sideDock: 'sandbox_rig' });
    expect(
      deriveDeskDockingState(
        { role: 'builder', primary: 'term_dev', mcp: 'mcp_api', protocol: 'proto_pair' },
        0,
      ),
    ).toMatchObject({ screenMode: 'builder_webhook', sideDock: 'webhook_node' });
    expect(
      deriveDeskDockingState(
        { role: 'creator', primary: 'term_canvas', mcp: 'mcp_stylus_bridge', protocol: 'proto_handoff' },
        0,
      ),
    ).toMatchObject({ screenMode: 'dual_ui_code', sideDock: 'stylus_pad' });
    expect(
      deriveDeskDockingState(
        { role: 'creator', primary: 'term_canvas', mcp: 'mcp_search', protocol: 'proto_consensus' },
        0,
      ),
    ).toMatchObject({ screenMode: 'creator_ab_forecast', sideDock: 'none' });
    expect(
      deriveDeskDockingState(
        { role: 'orchestrator', primary: 'term_dispatch', mcp: 'mcp_memory', protocol: 'proto_consensus' },
        0,
      ),
    ).toMatchObject({ screenMode: 'orchestrator_dag', sideDock: 'memory_tube' });
  });

  it('builds walkable cross-room A* relay waypoints and interpolates progress smoothly', () => {
    const rooms = PRESET_LAYOUTS.mega;
    const waypoints = buildDossierRelayWaypoints(
      rooms,
      { u: 7.18, v: 1.52 },
      { u: 4.78, v: 7.95 },
    );
    expect(waypoints.length).toBeGreaterThan(2);
    for (const wp of waypoints) {
      expect(isPointWalkable(rooms, wp.u, wp.v)).toBe(true);
    }

    expect(interpolateRelayPoint(waypoints, 0)).toEqual(waypoints[0]);
    expect(interpolateRelayPoint(waypoints, 1)).toEqual(waypoints[waypoints.length - 1]);
    const mid = interpolateRelayPoint(waypoints, 0.55);
    expect(Number.isFinite(mid.u)).toBe(true);
    expect(Number.isFinite(mid.v)).toBe(true);
  });

  it('derives HoloConsensusState across 0, 1, 2, and 3+ distinct Roles', () => {
    const rooms = PRESET_LAYOUTS.quad;
    const groups = collectStationGroups(rooms);
    const holo = groups.find((g) => g.subKey === 'holo')!;
    if (holo.archetype !== 'formation') throw new Error('expected formation');

    const loadouts = createAllDefaultLoadouts();
    const seq = { current: 1 };
    const active: AgentId[] = ['ara', 'miro', 'remi', 'luna'];
    const agents = assignAgentsToRooms(rooms, active, {}, false, seq);

    // Move everyone off holo first
    for (const id of active) {
      agents[id].groupKey = '0_0_cmd_grp';
      agents[id].path = [];
    }
    expect(deriveHoloConsensusState(1, 0, active, agents, loadouts)).toMatchObject({
      memberCount: 0,
      presentRoles: [],
      consensusActive: false,
    });

    // 1 member -> 1 Role, consensusActive false
    agents.ara.groupKey = holo.groupKey;
    expect(deriveHoloConsensusState(1, 0, active, agents, loadouts)).toMatchObject({
      memberCount: 1,
      presentRoles: ['orchestrator'],
      consensusActive: false,
      hasMemoryBoost: true,
    });

    // 2 members with same Role -> still 1 distinct Role, consensusActive false
    loadouts.miro = { ...loadouts.ara };
    agents.miro.groupKey = holo.groupKey;
    expect(deriveHoloConsensusState(1, 0, active, agents, loadouts)).toMatchObject({
      memberCount: 2,
      presentRoles: ['orchestrator'],
      consensusActive: false,
    });

    // Restore Miro as Creator + add Remi as Strategist -> 3 distinct Roles, consensusActive true
    loadouts.miro = createDefaultLoadout('miro');
    agents.remi.groupKey = holo.groupKey;
    const threeState = deriveHoloConsensusState(1, 0, active, agents, loadouts);
    expect(threeState.memberCount).toBe(3);
    expect(threeState.presentRoles).toEqual(['orchestrator', 'strategist', 'creator']);
    expect(threeState.consensusActive).toBe(true);
  });

  it('pairs any Auditor (ace, finn, AND luna reassigned to auditor) at partner Slot without evicting seated teammate', () => {
    const rooms = PRESET_LAYOUTS.quad;
    const groups = collectStationGroups(rooms);
    const col2 = groups.find((g) => g.subKey === 'col2')!;
    if (col2.archetype !== 'seat_with_partners') throw new Error('expected seat_with_partners');

    for (const auditorCandidate of ['ace', 'finn', 'luna'] as const) {
      const seq = { current: 1 };
      const active: AgentId[] = ['miro', auditorCandidate];
      const loadouts = createAllDefaultLoadouts();
      if (auditorCandidate === 'luna') {
        loadouts.luna = migrateLoadoutForRole(loadouts.luna, 'auditor').loadout;
      }
      expect(loadouts[auditorCandidate].role).toBe('auditor');

      const agents = assignAgentsToRooms(rooms, active, {}, false, seq);
      // Seat Miro at col2 primarySeat and settle immediately
      agents.miro = {
        ...agents.miro,
        u: col2.primarySeat.u,
        v: col2.primarySeat.v,
        walkOriginU: col2.primarySeat.walkU,
        walkOriginV: col2.primarySeat.walkV,
        pose: 'sit_desk',
        stationKey: col2.primarySeat.key,
        groupKey: col2.groupKey,
        chairSlot: col2.primarySeat.chairSlot,
        path: [],
        targetStation: null,
      };

      const res = coordinateGroupArrivalMut(rooms, active, agents, auditorCandidate, col2, seq, {
        agentLoadouts: loadouts,
      });
      expect(res.moved).toBe(true);
      expect(res.adjustedNames).toEqual([]);
      expect(agents.miro.stationKey).toBe(col2.primarySeat.key);
      expect(agents.miro.targetStation).toBeNull();
      expect(agents[auditorCandidate].stationKey).toBe(col2.partnerSlots[0].key);

      // Settle walking path to arrival
      if (agents[auditorCandidate].targetStation) {
        const dst = agents[auditorCandidate].targetStation!;
        agents[auditorCandidate] = {
          ...agents[auditorCandidate],
          u: dst.u,
          v: dst.v,
          pose: dst.pose,
          status: dst.status,
          activity: dst.activity,
          path: [],
          targetStation: null,
        };
      }
      expect(agents[auditorCandidate].pose).toBe('stand_tablet');
      expect(agents[auditorCandidate].status).toBe('QA SCANNING');

      const beams = deriveAuditorScanBeams(rooms, groups, active, agents, loadouts);
      expect(beams).toHaveLength(1);
      expect(beams[0]).toMatchObject({
        groupKey: col2.groupKey,
        auditorId: auditorCandidate,
        targetId: 'miro',
        stampLabel: 'QA PASS',
      });
    }
  });

  it('derives RoomExecutionFields for focus, maker, and lounge modules', () => {
    const rooms = PRESET_LAYOUTS.mega;
    const loadouts = createAllDefaultLoadouts();
    const seq = { current: 1 };
    const active: AgentId[] = ['leo', 'finn', 'nia'];
    const agents = assignAgentsToRooms(rooms, active, {}, false, seq);

    // Move all 3 to Command Pod (0,0) -> all 3 execution fields exist in standby (active: false)
    for (const id of active) {
      agents[id].u = 2.5;
      agents[id].v = 2.5;
      agents[id].groupKey = '0_0_cmd_grp';
      agents[id].path = [];
    }
    const idleFields = deriveRoomExecutionFields(rooms, active, agents, loadouts);
    expect(idleFields).toHaveLength(3);
    expect(idleFields.every((f) => f.active === false)).toBe(true);

    // Station Leo in Focus (0,2), Finn at Arcade in Maker (2,0), Nia in Lounge (1,1)
    agents.leo.u = 1.98;
    agents.leo.v = 2 * 5.5 + 1.97;
    agents.leo.groupKey = '0_2_exec_grp';
    agents.finn.u = 2 * 5.5 + 1.98;
    agents.finn.v = 3.05;
    agents.finn.groupKey = '2_0_arcade_grp';
    agents.nia.u = 5.5 + 1.77;
    agents.nia.v = 5.5 + 1.35;
    agents.nia.groupKey = '1_1_sofa_grp';

    const activeFields = deriveRoomExecutionFields(rooms, active, agents, loadouts);
    expect(activeFields.map((f) => [f.kind, f.active])).toEqual([
      ['memory_compaction', true],
      ['redteam_fuzz', true],
      ['high_reasoning', true],
    ]);
  });

  it('enforces zero emoji, zero CJK, and zero banned GLOSSARY words across spatial loop files and blueprints', () => {
    const filesToAudit = [
      'apps/studio/src/engine/spatialLoops.ts',
      'apps/studio/src/engine/urlHarness.ts',
      'apps/studio/src/engine/blueprints/roomBlueprints.ts',
      'apps/studio/src/engine/roles.ts',
      'apps/studio/src/engine/catalog.ts',
      'apps/studio/src/components/furniture/OutputOutboxStation.tsx',
      'apps/studio/src/components/stage/SpatialLoopOverlays.tsx',
    ];

    for (const rel of filesToAudit) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      expect(ZERO_EMOJI_RE.test(content), `Zero emoji in ${rel}`).toBe(false);
      expect(CJK_RE.test(content), `Zero CJK in ${rel}`).toBe(false);
    }

    // Verify all Room Blueprint slot activities and Prop metadata strings obey GLOSSARY hygiene
    for (const bp of Object.values(ROOM_BLUEPRINTS)) {
      expect(BANNED_GLOSSARY_RE.test(bp.desc), `Clean desc in ${bp.id}`).toBe(false);
      for (const st of bp.stations) {
        const slots =
          st.archetype === 'formation'
            ? [st.soloSlot, ...st.multiSlots]
            : st.archetype === 'sofa2'
              ? [...st.cushions, st.sideSlot]
              : [st.primarySeat, ...st.partnerSlots];
        for (const sl of slots) {
          expect(BANNED_GLOSSARY_RE.test(sl.activity), `Clean activity: ${sl.activity}`).toBe(
            false,
          );
        }
      }
    }

    for (const [key, prop] of Object.entries(PROP_METADATA)) {
      const sample = prop.act(
        {
          cmdScreenSlide: 0,
          whiteboardSlide: 0,
          coffeeSteaming: false,
          arcadeScreen: 0,
          lampOn: false,
          boxesUnpacked: false,
          plantBloomed: false,
          sofaPillowAlt: false,
          execApprovedSeal: false,
          holoTableMode: 'floating',
          holoProjectorMode: 0,
        },
        'cyber',
      );
      expect(BANNED_GLOSSARY_RE.test(prop.title), `Clean title on ${key}`).toBe(false);
      expect(BANNED_GLOSSARY_RE.test(sample.msg), `Clean msg on ${key}: ${sample.msg}`).toBe(
        false,
      );
    }
  });
});
