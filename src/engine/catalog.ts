import { ROOM_BLUEPRINTS } from './blueprints/roomBlueprints';
import { PROP_ICON_MAP, TEAM_ICON_MAP, type VectorIconId } from './icons';
import { ROLES_SPEC } from './roles';
import type {
  AgentId,
  AgentLoadout,
  AgentSilhouette,
  AgentWorkstyle,
  McpModuleId,
  PreferredCollabProp,
  PropInteractionState,
  PropKey,
  ProtocolId,
  RoleId,
  RoomKind,
  RoomModuleInstance,
  TeamId,
  ThemeId,
} from './types';

export interface ModuleDefinition {
  id: RoomKind;
  icon: VectorIconId;
  name: string;
  desc: string;
}

export const MODULE_CATALOG: Record<RoomKind, ModuleDefinition> = {
  cmd: { id: 'cmd', icon: ROOM_BLUEPRINTS.cmd.icon, name: ROOM_BLUEPRINTS.cmd.name, desc: ROOM_BLUEPRINTS.cmd.desc },
  collab: { id: 'collab', icon: ROOM_BLUEPRINTS.collab.icon, name: ROOM_BLUEPRINTS.collab.name, desc: ROOM_BLUEPRINTS.collab.desc },
  pitch: { id: 'pitch', icon: ROOM_BLUEPRINTS.pitch.icon, name: ROOM_BLUEPRINTS.pitch.name, desc: ROOM_BLUEPRINTS.pitch.desc },
  lounge: { id: 'lounge', icon: ROOM_BLUEPRINTS.lounge.icon, name: ROOM_BLUEPRINTS.lounge.name, desc: ROOM_BLUEPRINTS.lounge.desc },
  maker: { id: 'maker', icon: ROOM_BLUEPRINTS.maker.icon, name: ROOM_BLUEPRINTS.maker.name, desc: ROOM_BLUEPRINTS.maker.desc },
  focus: { id: 'focus', icon: ROOM_BLUEPRINTS.focus.icon, name: ROOM_BLUEPRINTS.focus.name, desc: ROOM_BLUEPRINTS.focus.desc },
};

export const PRESET_LAYOUTS: Record<'lshape' | 'quad' | 'tshape' | 'mega', RoomModuleInstance[]> = {
  lshape: [
    { ru: 0, rv: 0, kind: 'cmd' },
    { ru: 1, rv: 0, kind: 'pitch' },
    { ru: 0, rv: 1, kind: 'lounge' },
  ],
  quad: [
    { ru: 0, rv: 0, kind: 'cmd' },
    { ru: 1, rv: 0, kind: 'pitch' },
    { ru: 0, rv: 1, kind: 'collab' },
    { ru: 1, rv: 1, kind: 'lounge' },
  ],
  tshape: [
    { ru: 0, rv: 0, kind: 'pitch' },
    { ru: 0, rv: 1, kind: 'cmd' },
    { ru: 0, rv: 2, kind: 'lounge' },
    { ru: 1, rv: 1, kind: 'collab' },
    { ru: 2, rv: 1, kind: 'maker' },
  ],
  mega: [
    { ru: 0, rv: 0, kind: 'cmd' },
    { ru: 1, rv: 0, kind: 'pitch' },
    { ru: 0, rv: 1, kind: 'collab' },
    { ru: 1, rv: 1, kind: 'lounge' },
    { ru: 2, rv: 0, kind: 'maker' },
    { ru: 0, rv: 2, kind: 'focus' },
  ],
};

export interface SquadPreset {
  id: TeamId;
  icon: VectorIconId;
  name: string;
  sub: string;
  dot: boolean;
  preset: 'lshape' | 'quad' | 'tshape' | 'mega';
  squad: AgentId[];
}

export const TEAMS: SquadPreset[] = [
  { id: 'mkt', icon: TEAM_ICON_MAP.mkt, name: 'Marketing team', sub: '4 agents · 8 outputs', dot: false, preset: 'quad', squad: ['ara', 'miro', 'remi', 'luna'] },
  { id: 'lead', icon: TEAM_ICON_MAP.lead, name: 'New project leading team', sub: '4 agents · 5 outputs', dot: false, preset: 'lshape', squad: ['ara', 'leo', 'zoe', 'miro'] },
  { id: 'dev', icon: TEAM_ICON_MAP.dev, name: 'Dev & QA team', sub: '5 agents · 12 outputs', dot: false, preset: 'tshape', squad: ['kai', 'leo', 'finn', 'nia', 'ace'] },
  { id: 'design', icon: TEAM_ICON_MAP.design, name: 'Product & Design team', sub: '5 agents · 6 outputs', dot: true, preset: 'mega', squad: ['zoe', 'luna', 'remi', 'finn', 'ara'] },
  { id: 'ops', icon: TEAM_ICON_MAP.ops, name: 'Ops & Admin team', sub: '4 agents · 4 outputs', dot: true, preset: 'quad', squad: ['ace', 'ara', 'kai', 'leo'] },
  { id: 'factory', icon: TEAM_ICON_MAP.factory, name: 'NAS Software Factory', sub: '5 Agents · 6 Sprints', dot: false, preset: 'mega', squad: ['ara', 'miro', 'zoe', 'kai', 'leo'] },
];

export interface AgentMetadata {
  id: AgentId;
  num: string;
  code: string;
  name: string;
  dot: string;
  title: string;
  pref: string;
  silhouette: AgentSilhouette;
  workstyle: AgentWorkstyle;
  preferredCollabProp: PreferredCollabProp;
  defaultRole: RoleId;
  defaultLoadout: {
    mcp: McpModuleId;
    protocol: ProtocolId;
  };
  bio: string;
}

export const AGENT_ROSTER: Record<AgentId, AgentMetadata> = {
  ara: {
    id: 'ara',
    num: '01',
    code: 'AGENT 1',
    name: 'Ara',
    dot: '#e87a3d',
    title: 'Lead Orchestrator',
    pref: 'desk',
    silhouette: 'feminine',
    workstyle: 'conductor',
    preferredCollabProp: 'cmd_desk',
    defaultRole: 'orchestrator',
    defaultLoadout: { mcp: 'mcp_memory', protocol: 'proto_consensus' },
    bio: 'Coordinating multi-channel workflows and keeping all room pipelines synced.',
  },
  miro: {
    id: 'miro',
    num: '02',
    code: 'AGENT 2',
    name: 'Miro',
    dot: '#22d3ee',
    title: 'Campaign Copywriter',
    pref: 'desk',
    silhouette: 'feminine',
    workstyle: 'archivist',
    preferredCollabProp: 'holo_table',
    defaultRole: 'creator',
    defaultLoadout: { mcp: 'mcp_brand', protocol: 'proto_hitl' },
    bio: 'Drafting September launch copy and iterating headlines with the team.',
  },
  remi: {
    id: 'remi',
    num: '03',
    code: 'AGENT 3',
    name: 'Remi',
    dot: '#f45197',
    title: 'Data & RAG Analyst',
    pref: 'board',
    silhouette: 'feminine',
    workstyle: 'archivist',
    preferredCollabProp: 'holo_table',
    defaultRole: 'strategist',
    defaultLoadout: { mcp: 'mcp_search', protocol: 'proto_handoff' },
    bio: 'Tracking Q3 funnel telemetry and presenting conversion insights at the board.',
  },
  ace: {
    id: 'ace',
    num: '04',
    code: 'AGENT 4',
    name: 'Ace',
    dot: '#a855f7',
    title: 'Compliance & Ops QA',
    pref: 'desk',
    silhouette: 'masculine',
    workstyle: 'precision_auditor',
    preferredCollabProp: 'arcade',
    defaultRole: 'auditor',
    defaultLoadout: { mcp: 'mcp_api', protocol: 'proto_pair' },
    bio: 'Monitoring webhook triggers and automated publishing sequences.',
  },
  zoe: {
    id: 'zoe',
    num: '05',
    code: 'AGENT 5',
    name: 'Zoe',
    dot: '#c084fc',
    title: 'Product UI Designer',
    pref: 'tablet',
    silhouette: 'feminine',
    workstyle: 'sketcher',
    preferredCollabProp: 'whiteboard',
    defaultRole: 'creator',
    defaultLoadout: { mcp: 'mcp_stylus_bridge', protocol: 'proto_handoff' },
    bio: 'Reviewing component tokens and interactive prototypes on her pen tablet.',
  },
  kai: {
    id: 'kai',
    num: '06',
    code: 'AGENT 6',
    name: 'Kai',
    dot: '#38bdf8',
    title: 'Full-Stack Builder',
    pref: 'desk',
    silhouette: 'masculine',
    workstyle: 'systems_hacker',
    preferredCollabProp: 'collab_desk',
    defaultRole: 'builder',
    defaultLoadout: { mcp: 'mcp_sandbox', protocol: 'proto_pair' },
    bio: 'Shipping API endpoints and optimizing real-time workspace sync.',
  },
  luna: {
    id: 'luna',
    num: '07',
    code: 'AGENT 7',
    name: 'Luna',
    dot: '#eab354',
    title: 'Brand Illustrator',
    pref: 'sofa',
    silhouette: 'feminine',
    workstyle: 'sketcher',
    preferredCollabProp: 'whiteboard',
    defaultRole: 'creator',
    defaultLoadout: { mcp: 'mcp_brand', protocol: 'proto_consensus' },
    bio: 'Sketching Ligne Claire key visuals on the lounge sofa with fresh espresso.',
  },
  leo: {
    id: 'leo',
    num: '08',
    code: 'AGENT 8',
    name: 'Leo',
    dot: '#64748b',
    title: 'Principal Architect',
    pref: 'holo',
    silhouette: 'masculine',
    workstyle: 'precision_auditor',
    preferredCollabProp: 'collab_desk',
    defaultRole: 'orchestrator',
    defaultLoadout: { mcp: 'mcp_comms', protocol: 'proto_hitl' },
    bio: 'Overseeing system architecture and reviewing technical RFCs.',
  },
  nia: {
    id: 'nia',
    num: '09',
    code: 'AGENT 9',
    name: 'Nia',
    dot: '#e879f9',
    title: 'AI Eval Researcher',
    pref: 'holo',
    silhouette: 'feminine',
    workstyle: 'archivist',
    preferredCollabProp: 'holo_table',
    defaultRole: 'strategist',
    defaultLoadout: { mcp: 'mcp_memory', protocol: 'proto_consensus' },
    bio: 'Evaluating reasoning benchmarks and fine-tuning multi-agent prompts.',
  },
  finn: {
    id: 'finn',
    num: '10',
    code: 'AGENT 10',
    name: 'Finn',
    dot: '#fb7185',
    title: 'Red-Team Stress QA',
    pref: 'arcade',
    silhouette: 'masculine',
    workstyle: 'precision_auditor',
    preferredCollabProp: 'collab_desk',
    defaultRole: 'auditor',
    defaultLoadout: { mcp: 'mcp_redteam', protocol: 'proto_pair' },
    bio: 'Stress-testing edge cases and frame-by-frame motion polish.',
  },
};

export const AGENT_ORDER: AgentId[] = [
  'ara',
  'miro',
  'remi',
  'ace',
  'zoe',
  'kai',
  'luna',
  'leo',
  'nia',
  'finn',
];

export interface PropMetadataEntry {
  icon: VectorIconId;
  title: string;
  mod: string;
  act: (
    props: PropInteractionState,
    theme: ThemeId,
  ) => { nextProps: PropInteractionState; badge: string; msg: string };
}

export const PROP_METADATA: Record<PropKey, PropMetadataEntry> = {
  cmd_desk: {
    icon: PROP_ICON_MAP.cmd_desk,
    title: 'Triple-Monitor Command Desk',
    mod: 'Command Pod',
    act: (p) => {
      const next = (p.cmdScreenSlide + 1) % 3;
      const views = ['Q3 Funnel Telemetry', 'CI/CD Build Pipeline', 'Live Ad Heatmap'];
      return {
        nextProps: { ...p, cmdScreenSlide: next },
        badge: `VIEW ${next + 1}/3`,
        msg: `Command monitors switched to "${views[next]}"`,
      };
    },
  },
  whiteboard: {
    icon: PROP_ICON_MAP.whiteboard,
    title: 'Standing Pitch Whiteboard',
    mod: 'Pitch & Strategy',
    act: (p) => {
      const next = (p.whiteboardSlide + 1) % 3;
      const slides = ['Channel Funnel & Share', 'Organic Growth Curve', 'September Launch Gantt'];
      return {
        nextProps: { ...p, whiteboardSlide: next },
        badge: `SLIDE ${next + 1}/3`,
        msg: `Whiteboard flipped to "${slides[next]}"`,
      };
    },
  },
  holo_table: {
    icon: PROP_ICON_MAP.holo_table,
    title: 'Holo / Pillar Round Table',
    mod: 'Pitch & Strategy',
    act: (p) => {
      const next = (p.holoProjectorMode + 1) % 2;
      return {
        nextProps: { ...p, holoProjectorMode: next },
        badge: p.holoTableMode === 'floating' ? 'FLOATING' : 'PILLAR',
        msg: `Toggled center hologram (${p.holoTableMode === 'floating' ? 'Magnetic Floating z=35' : 'Central Pillar z=30'})`,
      };
    },
  },
  coffee_cart: {
    icon: PROP_ICON_MAP.coffee_cart,
    title: 'Rolling Espresso Cart',
    mod: 'Coffee Lounge',
    act: (p) => {
      const next = !p.coffeeSteaming;
      return {
        nextProps: { ...p, coffeeSteaming: next },
        badge: next ? 'BREWING' : 'STANDBY',
        msg: next ? 'Fresh espresso brewing — hot steam rising!' : 'Espresso ready on warmer tray',
      };
    },
  },
  arcade: {
    icon: PROP_ICON_MAP.arcade,
    title: 'NEUET Arcade / Drink Dispenser',
    mod: 'Arcade & Supply',
    act: (p, theme) => {
      const next = (p.arcadeScreen + 1) % 3;
      return {
        nextProps: { ...p, arcadeScreen: next },
        badge: `MODE ${next + 1}`,
        msg: theme === 'cyber' ? 'Switched NEUET retro arcade demo stage!' : 'Dispensed a chilled sparkling drink!',
      };
    },
  },
  snack_shelf: {
    icon: PROP_ICON_MAP.snack_shelf,
    title: 'Office Snack Rack',
    mod: 'Arcade & Supply',
    act: (p) => ({
      nextProps: p,
      badge: 'STOCKED',
      msg: 'Snack rack fully stocked for agent break time!',
    }),
  },
  sofa: {
    icon: PROP_ICON_MAP.sofa,
    title: 'Calibrated Lounge Sofa',
    mod: 'Lounge / Focus Suite',
    act: (p) => {
      const next = !p.sofaPillowAlt;
      return {
        nextProps: { ...p, sofaPillowAlt: next },
        badge: next ? 'COZY+' : 'CLASSIC',
        msg: next ? 'Added accent throw pillow to sofa' : 'Restored clean minimalist sofa cushions',
      };
    },
  },
  lamp: {
    icon: PROP_ICON_MAP.lamp,
    title: 'Ambient Floor Lamp',
    mod: 'Lighting',
    act: (p) => {
      const next = !p.lampOn;
      return {
        nextProps: { ...p, lampOn: next },
        badge: next ? 'ON' : 'OFF',
        msg: next ? 'Turned on ambient floor lamp glow' : 'Turned off floor lamp',
      };
    },
  },
  boxes: {
    icon: PROP_ICON_MAP.boxes,
    title: 'Output Outbox Station',
    mod: 'Arcade & Supply',
    act: (p) => {
      const next = !p.boxesUnpacked;
      return {
        nextProps: { ...p, boxesUnpacked: next },
        badge: next ? 'RECEIVING' : 'SEALED',
        msg: next
          ? 'Opened Output Outbox intake slot — Verified Archive ready!'
          : 'Sealed verified Output into archive cassette',
      };
    },
  },
  plant: {
    icon: PROP_ICON_MAP.plant,
    title: 'Snake Plant & Hanging Pothos',
    mod: 'Greenery',
    act: (p) => {
      const next = !p.plantBloomed;
      return {
        nextProps: { ...p, plantBloomed: next },
        badge: next ? 'BLOOMED' : 'FRESH',
        msg: next ? 'Watered office plants — tiny blossoms sprouted!' : 'Foliage refreshed',
      };
    },
  },
  collab_desk: {
    icon: PROP_ICON_MAP.collab_desk,
    title: 'Studio Workstation',
    mod: 'Dual Dev Studio',
    act: (p) => ({
      nextProps: p,
      badge: 'ACTIVE',
      msg: 'Woke dual studio laptops & pen displays!',
    }),
  },
  exec_desk: {
    icon: PROP_ICON_MAP.exec_desk,
    title: 'Executive Focus Desk',
    mod: 'Focus Suite',
    act: (p) => {
      const next = !p.execApprovedSeal;
      return {
        nextProps: { ...p, execApprovedSeal: next },
        badge: next ? 'SIGNED' : 'PENDING',
        msg: next ? 'Stamped green approval seal on Output!' : 'Reset executive Output to pending',
      };
    },
  },
};

export function createDefaultLoadout(agentId: AgentId): AgentLoadout {
  const meta = AGENT_ROSTER[agentId] || AGENT_ROSTER.ara;
  const roleSpec = ROLES_SPEC[meta.defaultRole];
  return {
    role: meta.defaultRole,
    primary: roleSpec.lockedPrimary.id,
    mcp: meta.defaultLoadout.mcp,
    protocol: meta.defaultLoadout.protocol,
  };
}
