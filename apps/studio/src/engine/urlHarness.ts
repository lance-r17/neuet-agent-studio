import { isSafeBrowserRuntimeOrigin } from '@nas/shared-contracts';
import { AGENT_ORDER, AGENT_ROSTER, createDefaultLoadout, PRESET_LAYOUTS } from './catalog';
import { assignAgentsToRooms, collectStationGroups } from './coordination';
import { NAS_FACTORY_THREAD_IDS } from './fixtures/nasFactoryThreads';
import { buildDossierRelayWaypoints } from './spatialLoops';
import type {
  AgentId,
  AgentLoadout,
  AgentPose,
  AgentRuntimeState,
  BubbleKind,
  DesktopInspectorTab,
  DossierRelayState,
  EditableLoadoutSlotId,
  HarnessInspectorParam,
  HarnessReplayParam,
  HarnessScenarioParam,
  MobileTabId,
  NasFactoryThreadId,
  RoomModuleInstance,
  SheetDetent,
  SpatialLoopPreset,
  StationGroup,
  StationSlot,
  ThemeId,
  TimelineDockSide,
} from './types';

type HarnessPresetId = 'lshape' | 'quad' | 'tshape' | 'mega';
export type LabelsMode = 'selected' | 'all';

/**
 * Validated URL query parameters for deterministic browser testing and visual snapshots.
 *
 * Note: When `freeze` (`?freeze=1`) is active, infinite CSS animations and sheet transitions
 * are disabled via `body[data-freeze="true"]`, and auto-expiring toast / floating-FX timers
 * are suppressed so triggered notifications stay stable until the next action.
 */
export interface HarnessParams {
  freeze?: boolean;
  clock?: string;
  theme?: ThemeId;
  preset?: HarnessPresetId;
  agent?: AgentId;
  splice?: boolean;
  tab?: MobileTabId;
  detent?: SheetDetent;
  labels?: LabelsMode;
  inspector?: HarnessInspectorParam;
  slot?: EditableLoadoutSlotId;
  debugViewport?: boolean;
  loop?: SpatialLoopPreset;
  scenario?: HarnessScenarioParam;
  panel?: DesktopInspectorTab;
  replay?: HarnessReplayParam;
  thread?: NasFactoryThreadId;
  dock?: TimelineDockSide;
  live?: boolean;
  runtimeUrl?: string;
}

const VALID_THEMES: ReadonlySet<ThemeId> = new Set(['daylight', 'cyber', 'watercolor']);
const VALID_PRESETS: ReadonlySet<HarnessPresetId> = new Set(['lshape', 'quad', 'tshape', 'mega']);
const VALID_AGENTS: ReadonlySet<AgentId> = new Set(AGENT_ORDER);
const VALID_TABS: ReadonlySet<MobileTabId> = new Set(['squads', 'build', 'stage', 'agent', 'dex']);
const VALID_DETENTS: ReadonlySet<SheetDetent> = new Set(['collapsed', 'peek', 'half', 'full']);
const VALID_LABELS: ReadonlySet<LabelsMode> = new Set(['selected', 'all']);
const VALID_INSPECTOR: ReadonlySet<HarnessInspectorParam> = new Set(['open', 'collapsed']);
const VALID_SLOTS: ReadonlySet<EditableLoadoutSlotId> = new Set(['mcp', 'protocol']);
const VALID_LOOPS: ReadonlySet<SpatialLoopPreset> = new Set([
  'sandbox',
  'relay',
  'consensus',
  'qa',
  'fields',
  'all',
]);
const VALID_SCENARIOS: ReadonlySet<HarnessScenarioParam> = new Set([
  'hitl',
  'completed',
  'factory4',
  'factory2',
  'parallel',
  'choreo-easel',
  'choreo-diff',
  'choreo-audit',
  'choreo-outbox',
  'choreo-comms',
  'choreo-qa-verdicts',
  'choreo-transfer',
  'choreo-celebrate',
]);

const FROZEN_ONLY_CHOREO_SCENARIOS: ReadonlySet<HarnessScenarioParam> = new Set([
  'choreo-easel',
  'choreo-diff',
  'choreo-audit',
  'choreo-outbox',
  'choreo-comms',
  'choreo-qa-verdicts',
  'choreo-transfer',
  'choreo-celebrate',
]);
const VALID_PANELS: ReadonlySet<DesktopInspectorTab> = new Set([
  'inspector',
  'thread',
  'outputs',
  'roster',
]);
const VALID_FACTORY_THREADS: ReadonlySet<string> = new Set(NAS_FACTORY_THREAD_IDS);
const VALID_DOCKS: ReadonlySet<TimelineDockSide> = new Set(['bottom', 'right']);
const CLOCK_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function parseBooleanFlag(raw: string | null): boolean | undefined {
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return undefined;
}

const POSITIVE_INT_RE = /^[1-9]\d*$/;

function parseReplayParam(raw: string | null): HarnessReplayParam | undefined {
  if (!raw) return undefined;
  if (raw === 'output') return 'output';
  if (!POSITIVE_INT_RE.test(raw)) return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return undefined;
  return parsed;
}

/**
 * Pure parser for the 18 deterministic URL harness query parameters:
 * `freeze`, `clock`, `theme`, `preset`, `agent`, `splice`, `tab`, `detent`, `labels`, `inspector`,
 * `slot`, `debugViewport`, `loop`, `scenario`, `panel`, `replay`, `thread`, and `dock`.
 *
 * Invalid or unrecognized parameter values are ignored cleanly without throwing.
 */
export function parseHarnessParams(search: string): HarnessParams {
  const result: HarnessParams = {};
  if (!search || typeof search !== 'string') {
    return result;
  }

  let params: URLSearchParams;
  try {
    const trimmed = search.startsWith('?') ? search.slice(1) : search;
    params = new URLSearchParams(trimmed);
  } catch {
    return result;
  }

  const freeze = parseBooleanFlag(params.get('freeze'));
  if (freeze !== undefined) {
    result.freeze = freeze;
  }

  const rawClock = params.get('clock')?.trim() ?? null;
  if (rawClock && CLOCK_RE.test(rawClock)) {
    result.clock = rawClock;
  }

  const rawTheme = params.get('theme')?.trim() as ThemeId | undefined;
  if (rawTheme && VALID_THEMES.has(rawTheme)) {
    result.theme = rawTheme;
  }

  const rawPreset = params.get('preset')?.trim() as HarnessPresetId | undefined;
  if (rawPreset && VALID_PRESETS.has(rawPreset)) {
    result.preset = rawPreset;
  }

  const rawAgent = params.get('agent')?.trim() as AgentId | undefined;
  if (rawAgent && VALID_AGENTS.has(rawAgent)) {
    result.agent = rawAgent;
  }

  const splice = parseBooleanFlag(params.get('splice'));
  if (splice !== undefined) {
    result.splice = splice;
  }

  const rawTab = params.get('tab')?.trim() as MobileTabId | undefined;
  if (rawTab && VALID_TABS.has(rawTab)) {
    result.tab = rawTab;
  }

  const rawDetent = params.get('detent')?.trim() as SheetDetent | undefined;
  if (rawDetent && VALID_DETENTS.has(rawDetent)) {
    result.detent = rawDetent;
  }

  const rawLabels = params.get('labels')?.trim() as LabelsMode | undefined;
  if (rawLabels && VALID_LABELS.has(rawLabels)) {
    result.labels = rawLabels;
  }

  const rawInspector = params.get('inspector')?.trim() as HarnessInspectorParam | undefined;
  if (rawInspector && VALID_INSPECTOR.has(rawInspector)) {
    result.inspector = rawInspector;
  }

  const rawSlot = params.get('slot')?.trim() as EditableLoadoutSlotId | undefined;
  if (rawSlot && VALID_SLOTS.has(rawSlot)) {
    result.slot = rawSlot;
  }

  const debugViewport = parseBooleanFlag(params.get('debugViewport'));
  if (debugViewport !== undefined) {
    result.debugViewport = debugViewport;
  }

  const rawLoop = params.get('loop')?.trim() as SpatialLoopPreset | undefined;
  if (rawLoop && VALID_LOOPS.has(rawLoop)) {
    result.loop = rawLoop;
  }

  const rawScenario = params.get('scenario')?.trim() as HarnessScenarioParam | undefined;
  if (
    rawScenario &&
    VALID_SCENARIOS.has(rawScenario) &&
    (!FROZEN_ONLY_CHOREO_SCENARIOS.has(rawScenario) || result.freeze === true)
  ) {
    result.scenario = rawScenario;
  }

  const rawPanel = params.get('panel')?.trim() as DesktopInspectorTab | undefined;
  if (rawPanel && VALID_PANELS.has(rawPanel)) {
    result.panel = rawPanel;
  }

  const replay = parseReplayParam(params.get('replay'));
  if (replay !== undefined) {
    result.replay = replay;
  }

  const rawThread = params.get('thread')?.trim();
  if (rawThread && VALID_FACTORY_THREADS.has(rawThread)) {
    result.thread = rawThread as NasFactoryThreadId;
  }

  const rawDock = params.get('dock')?.trim();
  if (rawDock && VALID_DOCKS.has(rawDock as TimelineDockSide)) {
    result.dock = rawDock as TimelineDockSide;
  }

  const rawLive = params.get('live')?.trim();
  if (rawLive === '1') {
    result.live = true;
  }

  const rawRuntimeUrl = params.get('runtimeUrl')?.trim();
  if (rawRuntimeUrl) {
    const safeUrl = isSafeBrowserRuntimeOrigin(rawRuntimeUrl);
    if (safeUrl.ok) {
      result.runtimeUrl = safeUrl.origin;
    }
  }

  return result;
}

interface PinnedSlotOverrides {
  pose?: AgentPose;
  status?: string;
  activity?: string;
  bubble?: BubbleKind;
}

function buildPinnedAgentRuntime(
  id: AgentId,
  slot: StationSlot,
  seqCounter: { current: number },
  walkPhaseIndex: number,
  overrides?: PinnedSlotOverrides,
): AgentRuntimeState {
  return {
    id,
    u: slot.u,
    v: slot.v,
    z: slot.z || 0,
    walkOriginU: slot.walkU,
    walkOriginV: slot.walkV,
    pose: overrides?.pose ?? slot.pose,
    facing: slot.facing,
    status: overrides?.status ?? slot.status,
    activity: overrides?.activity ?? slot.activity,
    bubble: overrides?.bubble !== undefined ? overrides.bubble : slot.bubble,
    stationKey: slot.key,
    groupKey: slot.groupKey,
    chairSlot: slot.chairSlot,
    arrivedAt: ++seqCounter.current,
    path: [],
    walkPhase: walkPhaseIndex * 1.1,
    targetStation: null,
  };
}

function ensureSquadMembers(base: readonly AgentId[], required: readonly AgentId[]): AgentId[] {
  const next = [...base];
  for (const id of required) {
    if (!next.includes(id)) {
      next.push(id);
    }
  }
  return next;
}

function findDeskGroup(
  groups: readonly StationGroup[],
  subKey: string,
): Extract<StationGroup, { archetype: 'seat_with_partners' }> | undefined {
  return groups.find(
    (g): g is Extract<StationGroup, { archetype: 'seat_with_partners' }> =>
      g.archetype === 'seat_with_partners' && g.subKey === subKey,
  );
}

function findFormationGroup(
  groups: readonly StationGroup[],
  subKey: string,
): Extract<StationGroup, { archetype: 'formation' }> | undefined {
  return groups.find(
    (g): g is Extract<StationGroup, { archetype: 'formation' }> =>
      g.archetype === 'formation' && g.subKey === subKey,
  );
}

function findSofaGroup(
  groups: readonly StationGroup[],
  subKey: string,
): Extract<StationGroup, { archetype: 'sofa2' }> | undefined {
  return groups.find(
    (g): g is Extract<StationGroup, { archetype: 'sofa2' }> =>
      g.archetype === 'sofa2' && g.subKey === subKey,
  );
}

export function applySpatialLoopPreset(
  loop: SpatialLoopPreset,
  base: {
    presetId: HarnessPresetId;
    explicitPreset: boolean;
    explicitAgent?: AgentId;
    activeAgentIds: AgentId[];
    agentLoadouts: Record<AgentId, AgentLoadout>;
    arrivalSeq: { current: number };
  },
): {
  presetId: HarnessPresetId;
  rooms: RoomModuleInstance[];
  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  agents: Record<AgentId, AgentRuntimeState>;
  selectedAgentId: AgentId;
  activeDossierRelay: DossierRelayState | null;
} {
  const nextPresetId: HarnessPresetId =
    !base.explicitPreset && (loop === 'all' || loop === 'fields')
      ? 'mega'
      : base.presetId;
  const rooms = PRESET_LAYOUTS[nextPresetId].map((r) => ({ ...r }));
  const groups = collectStationGroups(rooms);
  const nextLoadouts: Record<AgentId, AgentLoadout> = { ...base.agentLoadouts };
  const pinnedAgents: Partial<Record<AgentId, AgentRuntimeState>> = {};

  let nextActiveIds = [...base.activeAgentIds];
  let defaultSelected: AgentId = base.explicitAgent ?? nextActiveIds[0] ?? 'ara';
  let activeDossierRelay: DossierRelayState | null = null;

  const cmdGrp = findDeskGroup(groups, 'cmd');
  const col1Grp = findDeskGroup(groups, 'col1');
  const col2Grp = findDeskGroup(groups, 'col2');
  const execGrp = findDeskGroup(groups, 'exec');
  const boardGrp = findFormationGroup(groups, 'board');
  const holoGrp = findFormationGroup(groups, 'holo');
  const arcadeGrp = findFormationGroup(groups, 'arcade');
  const sofaGrp = findSofaGroup(groups, 'lounge_sofa');

  if (loop === 'sandbox') {
    nextActiveIds = ensureSquadMembers(nextActiveIds, ['kai']);
    nextLoadouts.kai = {
      role: 'builder',
      primary: 'term_dev',
      mcp: 'mcp_sandbox',
      protocol: 'proto_pair',
    };
    const targetSeat = (cmdGrp ?? col1Grp ?? col2Grp)?.primarySeat;
    if (targetSeat) {
      pinnedAgents.kai = buildPinnedAgentRuntime('kai', targetSeat, base.arrivalSeq, 0);
    }
    defaultSelected = base.explicitAgent ?? 'kai';
  } else if (loop === 'relay') {
    nextActiveIds = ensureSquadMembers(nextActiveIds, ['remi', 'miro']);
    nextLoadouts.remi = createDefaultLoadout('remi');
    nextLoadouts.miro = createDefaultLoadout('miro');
    const remiSlot = boardGrp?.soloSlot ?? holoGrp?.soloSlot ?? cmdGrp?.partnerSlots[0];
    const miroSlot = (col2Grp ?? col1Grp ?? cmdGrp)?.primarySeat;
    if (remiSlot) {
      pinnedAgents.remi = buildPinnedAgentRuntime('remi', remiSlot, base.arrivalSeq, 0);
    }
    if (miroSlot) {
      pinnedAgents.miro = buildPinnedAgentRuntime('miro', miroSlot, base.arrivalSeq, 1);
    }
    defaultSelected = base.explicitAgent ?? 'remi';
  } else if (loop === 'consensus') {
    nextActiveIds = ensureSquadMembers(nextActiveIds, ['ara', 'remi', 'luna']);
    nextLoadouts.ara = {
      role: 'orchestrator',
      primary: 'term_dispatch',
      mcp: 'mcp_memory',
      protocol: 'proto_consensus',
    };
    nextLoadouts.remi = {
      role: 'strategist',
      primary: 'term_scanner',
      mcp: 'mcp_search',
      protocol: 'proto_consensus',
    };
    nextLoadouts.luna = {
      role: 'creator',
      primary: 'term_canvas',
      mcp: 'mcp_brand',
      protocol: 'proto_consensus',
    };
    if (holoGrp) {
      pinnedAgents.ara = buildPinnedAgentRuntime('ara', holoGrp.multiSlots[0], base.arrivalSeq, 0);
      pinnedAgents.remi = buildPinnedAgentRuntime('remi', holoGrp.multiSlots[1], base.arrivalSeq, 1);
      pinnedAgents.luna = buildPinnedAgentRuntime('luna', holoGrp.multiSlots[2], base.arrivalSeq, 2);
    }
    defaultSelected = base.explicitAgent ?? 'ara';
  } else if (loop === 'qa') {
    nextActiveIds = ensureSquadMembers(nextActiveIds, ['miro', 'ace']);
    nextLoadouts.miro = createDefaultLoadout('miro');
    nextLoadouts.ace = {
      role: 'auditor',
      primary: 'term_probe',
      mcp: 'mcp_api',
      protocol: 'proto_pair',
    };
    const reviewDesk = col2Grp ?? col1Grp ?? cmdGrp;
    if (reviewDesk) {
      pinnedAgents.miro = buildPinnedAgentRuntime(
        'miro',
        reviewDesk.primarySeat,
        base.arrivalSeq,
        0,
      );
      pinnedAgents.ace = buildPinnedAgentRuntime(
        'ace',
        reviewDesk.partnerSlots[0],
        base.arrivalSeq,
        1,
        {
          pose: 'stand_tablet',
          status: 'QA SCANNING',
          activity: `Scanning ${AGENT_ROSTER.miro.name}'s screen for QA verification`,
          bubble: null,
        },
      );
    }
    defaultSelected = base.explicitAgent ?? 'ace';
  } else if (loop === 'fields') {
    nextActiveIds = ensureSquadMembers(nextActiveIds, ['leo', 'finn', 'nia']);
    nextLoadouts.leo = createDefaultLoadout('leo');
    nextLoadouts.finn = createDefaultLoadout('finn');
    nextLoadouts.nia = createDefaultLoadout('nia');
    if (execGrp) {
      pinnedAgents.leo = buildPinnedAgentRuntime('leo', execGrp.primarySeat, base.arrivalSeq, 0);
    }
    if (arcadeGrp) {
      pinnedAgents.finn = buildPinnedAgentRuntime('finn', arcadeGrp.soloSlot, base.arrivalSeq, 1);
    }
    if (sofaGrp) {
      pinnedAgents.nia = buildPinnedAgentRuntime('nia', sofaGrp.cushions[0], base.arrivalSeq, 2);
    }
    defaultSelected = base.explicitAgent ?? 'leo';
  } else if (loop === 'all') {
    nextActiveIds = [...AGENT_ORDER];
    for (const id of AGENT_ORDER) {
      nextLoadouts[id] = createDefaultLoadout(id);
    }
    nextLoadouts.kai = {
      role: 'builder',
      primary: 'term_dev',
      mcp: 'mcp_sandbox',
      protocol: 'proto_pair',
    };
    nextLoadouts.zoe = {
      role: 'creator',
      primary: 'term_canvas',
      mcp: 'mcp_stylus_bridge',
      protocol: 'proto_handoff',
    };
    nextLoadouts.miro = {
      role: 'creator',
      primary: 'term_canvas',
      mcp: 'mcp_brand',
      protocol: 'proto_hitl',
    };
    nextLoadouts.ace = {
      role: 'auditor',
      primary: 'term_probe',
      mcp: 'mcp_api',
      protocol: 'proto_pair',
    };

    if (cmdGrp) {
      pinnedAgents.kai = buildPinnedAgentRuntime('kai', cmdGrp.primarySeat, base.arrivalSeq, 0);
    }
    if (col1Grp) {
      pinnedAgents.zoe = buildPinnedAgentRuntime('zoe', col1Grp.primarySeat, base.arrivalSeq, 1);
    }
    const reviewDesk = col2Grp ?? cmdGrp;
    if (reviewDesk) {
      pinnedAgents.miro = buildPinnedAgentRuntime(
        'miro',
        reviewDesk.primarySeat,
        base.arrivalSeq,
        2,
      );
      pinnedAgents.ace = buildPinnedAgentRuntime(
        'ace',
        reviewDesk.partnerSlots[0],
        base.arrivalSeq,
        3,
        {
          pose: 'stand_tablet',
          status: 'QA SCANNING',
          activity: `Scanning ${AGENT_ROSTER.miro.name}'s screen for QA verification`,
          bubble: null,
        },
      );
    }
    if (holoGrp) {
      pinnedAgents.ara = buildPinnedAgentRuntime('ara', holoGrp.multiSlots[0], base.arrivalSeq, 4);
      pinnedAgents.remi = buildPinnedAgentRuntime('remi', holoGrp.multiSlots[1], base.arrivalSeq, 5);
      pinnedAgents.luna = buildPinnedAgentRuntime('luna', holoGrp.multiSlots[2], base.arrivalSeq, 6);
    }
    if (execGrp) {
      pinnedAgents.leo = buildPinnedAgentRuntime('leo', execGrp.primarySeat, base.arrivalSeq, 7);
    }
    if (arcadeGrp) {
      pinnedAgents.finn = buildPinnedAgentRuntime('finn', arcadeGrp.soloSlot, base.arrivalSeq, 8);
    }
    if (sofaGrp) {
      pinnedAgents.nia = buildPinnedAgentRuntime('nia', sofaGrp.cushions[0], base.arrivalSeq, 9);
    }
    defaultSelected = base.explicitAgent ?? 'kai';
  }

  if (base.explicitAgent && !nextActiveIds.includes(base.explicitAgent)) {
    nextActiveIds.push(base.explicitAgent);
  }

  const agents = assignAgentsToRooms(rooms, nextActiveIds, pinnedAgents, true, base.arrivalSeq);

  if (loop === 'relay' || loop === 'all') {
    const fromAg = agents.remi ?? agents[nextActiveIds[0]];
    const toAg = agents.miro ?? agents[nextActiveIds[1] ?? nextActiveIds[0]];
    if (fromAg && toAg) {
      activeDossierRelay = {
        id: 'relay_preset_1',
        kind: 'dossier',
        label: 'Research Dossier',
        fromAgentId: fromAg.id,
        toAgentId: toAg.id,
        waypoints: buildDossierRelayWaypoints(
          rooms,
          { u: fromAg.walkOriginU ?? fromAg.u, v: fromAg.walkOriginV ?? fromAg.v },
          { u: toAg.walkOriginU ?? toAg.u, v: toAg.walkOriginV ?? toAg.v },
        ),
        progress: 0.55,
      };
    }
  }

  return {
    presetId: nextPresetId,
    rooms,
    activeAgentIds: nextActiveIds,
    agentLoadouts: nextLoadouts,
    agents,
    selectedAgentId: defaultSelected,
    activeDossierRelay,
  };
}
