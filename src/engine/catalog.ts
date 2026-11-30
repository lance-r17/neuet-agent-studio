import { ROOM_BLUEPRINTS } from './blueprints/roomBlueprints';
import type {
  AgentId,
  AgentLoadout,
  GearItemId,
  LoadoutItemId,
  PrimaryItemId,
  PropInteractionState,
  PropKey,
  RelicItemId,
  RoleClassId,
  RoomKind,
  RoomModuleInstance,
  SlotType,
  SynergyId,
  TeamId,
  ThemeId,
} from './types';

export interface ModuleDefinition {
  id: RoomKind;
  icon: string;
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
  icon: string;
  name: string;
  sub: string;
  dot: boolean;
  preset: 'lshape' | 'quad' | 'tshape' | 'mega';
  squad: AgentId[];
}

export const TEAMS: SquadPreset[] = [
  { id: 'mkt', icon: '📣', name: 'Marketing team', sub: '4 agents · 8 outputs', dot: false, preset: 'quad', squad: ['ara', 'miro', 'remi', 'luna'] },
  { id: 'lead', icon: '🚀', name: 'New project leading team', sub: '4 agents · 5 outputs', dot: false, preset: 'lshape', squad: ['ara', 'leo', 'zoe', 'miro'] },
  { id: 'dev', icon: '🧪', name: 'Dev & QA team', sub: '5 agents · 12 outputs', dot: false, preset: 'tshape', squad: ['kai', 'leo', 'finn', 'nia', 'ace'] },
  { id: 'design', icon: '✨', name: 'Product & Design team', sub: '5 agents · 6 outputs', dot: true, preset: 'mega', squad: ['zoe', 'luna', 'remi', 'finn', 'ara'] },
  { id: 'ops', icon: '🚧', name: 'Ops & Admin team', sub: '4 agents · 4 outputs', dot: true, preset: 'quad', squad: ['ace', 'ara', 'kai', 'leo'] },
];

export interface AgentMetadata {
  id: AgentId;
  num: string;
  code: string;
  name: string;
  emoji: string;
  dot: string;
  role: string;
  pref: string;
  defaultClass: RoleClassId;
  defaultLoadout: {
    primary: PrimaryItemId;
    gear: GearItemId;
    relic: RelicItemId;
  };
  bio: string;
}

export const AGENT_ROSTER: Record<AgentId, AgentMetadata> = {
  ara: { id: 'ara', num: '01', code: 'AGENT 1', name: 'Ara', emoji: '👩‍💻', dot: '#e87a3d', role: 'Right Hand · Generalist', pref: 'desk', defaultClass: 'engineer', defaultLoadout: { primary: 'laptop', gear: 'backpack', relic: 'espresso' }, bio: 'Coordinating multi-channel workflows and keeping all room pipelines synced.' },
  miro: { id: 'miro', num: '02', code: 'AGENT 2', name: 'Miro', emoji: '🧑‍🎨', dot: '#22d3ee', role: 'Growth Copywriter', pref: 'desk', defaultClass: 'pm', defaultLoadout: { primary: 'clipboard', gear: 'headset_mic', relic: 'espresso' }, bio: 'Drafting September launch copy and iterating headlines with the team.' },
  remi: { id: 'remi', num: '03', code: 'AGENT 3', name: 'Remi', emoji: '👩‍🔬', dot: '#f45197', role: 'Data Strategist', pref: 'board', defaultClass: 'researcher', defaultLoadout: { primary: 'scanner', gear: 'visor_gear', relic: 'mini_drone' }, bio: 'Tracking Q3 funnel telemetry and presenting conversion insights at the board.' },
  ace: { id: 'ace', num: '04', code: 'AGENT 4', name: 'Ace', emoji: '🧑‍🔧', dot: '#a855f7', role: 'Automation Ops', pref: 'desk', defaultClass: 'debugger', defaultLoadout: { primary: 'laptop', gear: 'headset_mic', relic: 'rubber_duck' }, bio: 'Monitoring webhook triggers and automated publishing sequences.' },
  zoe: { id: 'zoe', num: '05', code: 'AGENT 5', name: 'Zoe', emoji: '👩‍🎨', dot: '#c084fc', role: 'UI/UX Lead', pref: 'tablet', defaultClass: 'designer', defaultLoadout: { primary: 'tablet', gear: 'sketch_tube', relic: 'boba' }, bio: 'Reviewing component tokens and interactive prototypes on her pen tablet.' },
  kai: { id: 'kai', num: '06', code: 'AGENT 6', name: 'Kai', emoji: '🧑‍💻', dot: '#38bdf8', role: 'Full-Stack Engineer', pref: 'desk', defaultClass: 'debugger', defaultLoadout: { primary: 'laptop', gear: 'backpack', relic: 'rubber_duck' }, bio: 'Shipping API endpoints and optimizing real-time workspace sync.' },
  luna: { id: 'luna', num: '07', code: 'AGENT 7', name: 'Luna', emoji: '🎨', dot: '#eab354', role: 'Brand Illustrator', pref: 'sofa', defaultClass: 'designer', defaultLoadout: { primary: 'tablet', gear: 'sketch_tube', relic: 'succulent' }, bio: 'Sketching Ligne Claire key visuals on the lounge sofa with fresh espresso.' },
  leo: { id: 'leo', num: '08', code: 'AGENT 8', name: 'Leo', emoji: '🧔', dot: '#64748b', role: 'Tech Architect', pref: 'holo', defaultClass: 'pm', defaultLoadout: { primary: 'clipboard', gear: 'none', relic: 'succulent' }, bio: 'Overseeing system architecture and reviewing technical RFCs.' },
  nia: { id: 'nia', num: '09', code: 'AGENT 9', name: 'Nia', emoji: '🔬', dot: '#e879f9', role: 'AI Scientist', pref: 'holo', defaultClass: 'researcher', defaultLoadout: { primary: 'scanner', gear: 'backpack', relic: 'mini_drone' }, bio: 'Evaluating reasoning benchmarks and fine-tuning multi-agent prompts.' },
  finn: { id: 'finn', num: '10', code: 'AGENT 10', name: 'Finn', emoji: '🕹️', dot: '#fb7185', role: 'QA & Motion Geek', pref: 'arcade', defaultClass: 'qa', defaultLoadout: { primary: 'gamepad', gear: 'visor_gear', relic: 'energy_soda' }, bio: 'Stress-testing edge cases and frame-by-frame motion polish.' },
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

export interface RoleClassDef {
  id: RoleClassId;
  icon: string;
  name: string;
  loadout: {
    primary: PrimaryItemId;
    gear: GearItemId;
    relic: RelicItemId;
  };
}

export const ROLE_CLASSES: Record<RoleClassId, RoleClassDef> = {
  engineer: { id: 'engineer', icon: '💻', name: 'Engineer', loadout: { primary: 'laptop', gear: 'backpack', relic: 'espresso' } },
  designer: { id: 'designer', icon: '🎨', name: 'Designer', loadout: { primary: 'tablet', gear: 'sketch_tube', relic: 'boba' } },
  pm: { id: 'pm', icon: '📋', name: 'Producer', loadout: { primary: 'clipboard', gear: 'headset_mic', relic: 'succulent' } },
  qa: { id: 'qa', icon: '🕹️', name: 'QA Hacker', loadout: { primary: 'gamepad', gear: 'visor_gear', relic: 'energy_soda' } },
  researcher: { id: 'researcher', icon: '🔬', name: 'AI Sci', loadout: { primary: 'scanner', gear: 'visor_gear', relic: 'mini_drone' } },
  debugger: { id: 'debugger', icon: '🦆', name: 'Debugger', loadout: { primary: 'laptop', gear: 'headset_mic', relic: 'rubber_duck' } },
};

export interface LoadoutItemDef {
  id: LoadoutItemId;
  slot: SlotType;
  icon: string;
  name: string;
  tag: string;
  desc: string;
}

export const LOADOUT_ITEMS: Record<LoadoutItemId, LoadoutItemDef> = {
  laptop: { id: 'laptop', slot: 'primary', icon: '💻', name: 'Field Laptop', tag: 'CODE', desc: 'Portable dev laptop (Holo-deck in Cyber)' },
  tablet: { id: 'tablet', slot: 'primary', icon: '🎨', name: 'Pen Display', tag: 'ART', desc: 'Stylus screen & color swatch fan' },
  clipboard: { id: 'clipboard', slot: 'primary', icon: '📋', name: 'Launch Brief', tag: 'PLAN', desc: 'Strategy folio & approval checklist' },
  gamepad: { id: 'gamepad', slot: 'primary', icon: '🕹️', name: 'Debug Deck', tag: 'QA', desc: 'Handheld frame-stepper & macro pad' },
  scanner: { id: 'scanner', slot: 'primary', icon: '📡', name: 'Holo Prism', tag: 'AI', desc: 'Telemetry analyzer & neural probe' },

  none: { id: 'none', slot: 'gear', icon: '✨', name: 'Light Carry', tag: 'AGILE', desc: 'Unencumbered minimalist silhouette' },
  backpack: { id: 'backpack', slot: 'gear', icon: '🎒', name: 'Tech Pack', tag: 'TECH', desc: 'Hardshell twin-strap dev backpack' },
  sketch_tube: { id: 'sketch_tube', slot: 'gear', icon: '📐', name: 'Draft Tube', tag: 'ART', desc: 'Crossbody blueprint & art cylinder' },
  headset_mic: { id: 'headset_mic', slot: 'gear', icon: '🎙️', name: 'Boom Comms', tag: 'SYNC', desc: 'Tactical producer boom microphone' },
  visor_gear: { id: 'visor_gear', slot: 'gear', icon: '🥽', name: 'HUD Lens', tag: 'CYBER', desc: 'Tinted AR telemetry visor lens' },

  espresso: { id: 'espresso', slot: 'relic', icon: '☕', name: 'Double Shot', tag: 'SPEED', desc: '+25% walk speed & hot desk espresso' },
  rubber_duck: { id: 'rubber_duck', slot: 'relic', icon: '🦆', name: 'Rubber Duck', tag: 'DEBUG', desc: 'Perches on desk/head to squash bugs' },
  boba: { id: 'boba', slot: 'relic', icon: '🧋', name: 'Pearl Boba', tag: 'VIBE', desc: 'Brown sugar milk tea totem on desk' },
  energy_soda: { id: 'energy_soda', slot: 'relic', icon: '⚡', name: 'Volt Soda', tag: 'HYPER', desc: 'Fizzy neon can & rapid keystrokes' },
  mini_drone: { id: 'mini_drone', slot: 'relic', icon: '🛸', name: 'Sprite Bot', tag: 'DRONE', desc: 'Orbiting micro-companion drone' },
  succulent: { id: 'succulent', slot: 'relic', icon: '🌵', name: 'Zen Cactus', tag: 'CALM', desc: 'Blooming desk cactus totem' },
};

export interface SynergyRecipe {
  id: SynergyId;
  icon: string;
  name: string;
  needs: [LoadoutItemId, LoadoutItemId];
  color: string;
  perk: string;
  actionLabel: string;
}

export const SYNERGY_RECIPES: SynergyRecipe[] = [
  { id: 'overclocked_hacker', icon: '⚡', name: 'Overclocked Hacker', needs: ['laptop', 'espresso'], color: '#f59e0b', perk: '+40% Walk & Typing Speed · Electric Desk Sparks', actionLabel: '⚡ Overclock Burst' },
  { id: 'bug_whisperer', icon: '🦆', name: 'Bug Whisperer', needs: ['laptop', 'rubber_duck'], color: '#eab308', perk: 'Golden Duck rides on head & desk · Zero-Bug Aura', actionLabel: '🦆 Squash Bugs' },
  { id: 'lead_visionary', icon: '🌈', name: 'Lead Visionary', needs: ['tablet', 'sketch_tube'], color: '#ec4899', perk: 'Color Swatch Totem on Desk · Creative Sparkles', actionLabel: '🎨 Pin Concept' },
  { id: 'hype_producer', icon: '📣', name: 'Hype Producer', needs: ['clipboard', 'headset_mic'], color: '#3b82f6', perk: 'Can summon nearby teammates for a Stand-up Sync!', actionLabel: '📣 Call Stand-up' },
  { id: 'chaos_qa', icon: '👾', name: '120FPS Chaos QA', needs: ['gamepad', 'energy_soda'], color: '#10b981', perk: '+35% Move Speed · Rapid Frame-Step Crit Popups', actionLabel: '👾 Stress Test' },
  { id: 'swarm_architect', icon: '🛸', name: 'Swarm Architect', needs: ['scanner', 'mini_drone'], color: '#06b6d4', perk: 'Autonomous Telemetry Link between Prism & Drone', actionLabel: '🛸 Scan Sector' },
  { id: 'full_stack_nomad', icon: '🧭', name: 'Full-Stack Nomad', needs: ['laptop', 'backpack'], color: '#6366f1', perk: 'Mobile Server Rig · Instant Deploy Anywhere', actionLabel: '🚀 Ship Hotfix' },
  { id: 'cozy_artisan', icon: '🧋', name: 'Cozy Artisan', needs: ['tablet', 'boba'], color: '#d97706', perk: 'Lo-Fi Flow State · Sweet Boba & Stylus Setup', actionLabel: '✨ Polish UI' },
  { id: 'zen_pm', icon: '🌿', name: 'Zen Master PM', needs: ['clipboard', 'succulent'], color: '#22c55e', perk: 'Calm Focus Aura · Auto-Stamped Executive Briefs', actionLabel: '🌿 Align Roadmap' },
];

export interface PropMetadataEntry {
  icon: string;
  title: string;
  mod: string;
  act: (
    props: PropInteractionState,
    theme: ThemeId,
  ) => { nextProps: PropInteractionState; badge: string; msg: string };
}

export const PROP_METADATA: Record<PropKey, PropMetadataEntry> = {
  cmd_desk: {
    icon: '🖥️',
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
    icon: '📊',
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
    icon: '🛸',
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
    icon: '☕',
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
    icon: '🕹️',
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
    icon: '🍿',
    title: 'Office Snack Rack',
    mod: 'Arcade & Supply',
    act: (p) => ({
      nextProps: p,
      badge: 'STOCKED',
      msg: 'Snack rack fully stocked for agent break time!',
    }),
  },
  sofa: {
    icon: '🛋️',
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
    icon: '💡',
    title: 'Ambient Floor Lamp',
    mod: 'Lighting',
    act: (p) => {
      const next = !p.lampOn;
      return {
        nextProps: { ...p, lampOn: next },
        badge: next ? 'ON' : 'OFF',
        msg: next ? 'Turned on ambient floor lamp aura' : 'Turned off floor lamp',
      };
    },
  },
  boxes: {
    icon: '📦',
    title: 'Supply Parcels & Bin',
    mod: 'Arcade & Supply',
    act: (p) => {
      const next = !p.boxesUnpacked;
      return {
        nextProps: { ...p, boxesUnpacked: next },
        badge: next ? 'UNPACKED' : 'SEALED',
        msg: next ? 'Opened supply parcel box — new gear ready!' : 'Sealed supply parcel box',
      };
    },
  },
  plant: {
    icon: '🌿',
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
    icon: '💻',
    title: 'Studio Workstation',
    mod: 'Dual Dev Studio',
    act: (p) => ({
      nextProps: p,
      badge: 'ACTIVE',
      msg: 'Woke dual studio laptops & pen displays!',
    }),
  },
  exec_desk: {
    icon: '🔒',
    title: 'Executive Focus Desk',
    mod: 'Focus Suite',
    act: (p) => {
      const next = !p.execApprovedSeal;
      return {
        nextProps: { ...p, execApprovedSeal: next },
        badge: next ? 'SIGNED' : 'PENDING',
        msg: next ? 'Stamped green approval seal on brief!' : 'Reset executive brief to pending',
      };
    },
  },
};

export function createDefaultLoadout(agentId: AgentId): AgentLoadout {
  const meta = AGENT_ROSTER[agentId] || AGENT_ROSTER.ara;
  return {
    roleClass: meta.defaultClass || 'engineer',
    primary: meta.defaultLoadout.primary,
    gear: meta.defaultLoadout.gear,
    relic: meta.defaultLoadout.relic,
  };
}

export function evaluateSynergiesForLoadout(ld: AgentLoadout): SynergyRecipe[] {
  const equipped = new Set<LoadoutItemId>([ld.primary, ld.gear, ld.relic]);
  return SYNERGY_RECIPES.filter((syn) => syn.needs.every((req) => equipped.has(req)));
}
