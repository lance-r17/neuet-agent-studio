import type {
  AgentId,
  GearItemId,
  LoadoutItemId,
  McpModuleId,
  PrimaryItemId,
  PrimaryTerminalId,
  PropKey,
  ProtocolId,
  RelicItemId,
  RoleClassId,
  RoleId,
  RoomKind,
  SynergyId,
  TeamId,
  ThemeId,
} from './types';

export const ALL_VECTOR_ICON_IDS = [
  // 1. Role class emblems (6)
  'class_engineer',
  'class_designer',
  'class_pm',
  'class_qa',
  'class_researcher',
  'class_debugger',

  // 2. Primary terminals (5)
  'term_laptop',
  'term_tablet',
  'term_clipboard',
  'term_scanner',
  'term_gamepad',

  // 3. Secondary gear (5)
  'gear_none',
  'gear_backpack',
  'gear_sketch_tube',
  'gear_headset_mic',
  'gear_visor',

  // 4. Desk relics (6)
  'relic_espresso',
  'relic_rubber_duck',
  'relic_boba',
  'relic_energy_soda',
  'relic_mini_drone',
  'relic_succulent',

  // 5. Synergy emblems (9)
  'syn_overclocked_hacker',
  'syn_bug_whisperer',
  'syn_lead_visionary',
  'syn_hype_producer',
  'syn_chaos_qa',
  'syn_swarm_architect',
  'syn_full_stack_nomad',
  'syn_cozy_artisan',
  'syn_zen_pm',

  // 6. Room modules (6)
  'room_cmd',
  'room_collab',
  'room_pitch',
  'room_lounge',
  'room_maker',
  'room_focus',

  // 7. Props and stations (12)
  'prop_cmd_desk',
  'prop_whiteboard',
  'prop_holo_table',
  'prop_coffee_cart',
  'prop_arcade',
  'prop_snack_shelf',
  'prop_sofa',
  'prop_lamp',
  'prop_boxes',
  'prop_plant',
  'prop_collab_desk',
  'prop_exec_desk',

  // 8. Squad presets (5)
  'team_mkt',
  'team_lead',
  'team_dev',
  'team_design',
  'team_ops',

  // 9. Theme switcher (3)
  'theme_daylight',
  'theme_cyber',
  'theme_watercolor',

  // 10. UI utility icons (28)
  'ui_lock',
  'ui_check',
  'ui_room_focus',
  'ui_room_standby',
  'ui_dice',
  'ui_zoom',
  'ui_reset_view',
  'ui_guide',
  'ui_blueprint',
  'ui_puzzle',
  'ui_people',
  'ui_close',
  'ui_alert',
  'ui_arrow_right',
  'ui_walk',
  'ui_sparkle',
  'ui_trash',
  'ui_roadmap',
  'ui_status_done',
  'ui_status_active',
  'ui_status_planned',
  'ui_clock',
  'ui_swap',
  'ui_stage',
  'ui_dex',
  'ui_follow',
  'ui_chevron_up',
  'ui_chevron_down',

  // 11. Desktop floating islands kit (4)
  'brand_neuet_studio',
  'ui_help',
  'ui_chevron_left',
  'ui_chevron_right',

  // 12. Role-locked loadouts and governance kit (21)
  'role_orchestrator',
  'role_builder',
  'role_strategist',
  'role_creator',
  'role_auditor',
  'term_dispatch',
  'term_dev',
  'term_canvas',
  'term_probe',
  'mcp_comms',
  'mcp_memory',
  'mcp_sandbox',
  'mcp_api',
  'mcp_search',
  'mcp_brand',
  'mcp_redteam',
  'mcp_stylus_bridge',
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',
] as const;

export type VectorIconId = (typeof ALL_VECTOR_ICON_IDS)[number];

export type ToastIcon =
  | { kind: 'icon'; icon: VectorIconId }
  | { kind: 'portrait'; agentId: AgentId };

const VECTOR_ICON_ID_SET: ReadonlySet<string> = new Set<string>(ALL_VECTOR_ICON_IDS);

export function isVectorIconId(value: string): value is VectorIconId {
  return VECTOR_ICON_ID_SET.has(value);
}

export const ROLE_ICON_MAP: Record<RoleId, VectorIconId> = {
  orchestrator: 'role_orchestrator',
  builder: 'role_builder',
  strategist: 'role_strategist',
  creator: 'role_creator',
  auditor: 'role_auditor',
};

export const PRIMARY_TERMINAL_ICON_MAP: Record<PrimaryTerminalId, VectorIconId> = {
  term_dispatch: 'term_dispatch',
  term_dev: 'term_dev',
  term_scanner: 'term_scanner',
  term_canvas: 'term_canvas',
  term_probe: 'term_probe',
};

export const MCP_MODULE_ICON_MAP: Record<McpModuleId, VectorIconId> = {
  mcp_comms: 'mcp_comms',
  mcp_memory: 'mcp_memory',
  mcp_sandbox: 'mcp_sandbox',
  mcp_api: 'mcp_api',
  mcp_search: 'mcp_search',
  mcp_brand: 'mcp_brand',
  mcp_redteam: 'mcp_redteam',
  mcp_stylus_bridge: 'mcp_stylus_bridge',
};

export const PROTOCOL_ICON_MAP: Record<ProtocolId, VectorIconId> = {
  proto_hitl: 'proto_hitl',
  proto_consensus: 'proto_consensus',
  proto_pair: 'proto_pair',
  proto_handoff: 'proto_handoff',
};

export const ROLE_CLASS_ICON_MAP: Record<RoleClassId, VectorIconId> = {
  engineer: 'class_engineer',
  designer: 'class_designer',
  pm: 'class_pm',
  qa: 'class_qa',
  researcher: 'class_researcher',
  debugger: 'class_debugger',
};

export const PRIMARY_ITEM_ICON_MAP: Record<PrimaryItemId, VectorIconId> = {
  laptop: 'term_laptop',
  tablet: 'term_tablet',
  clipboard: 'term_clipboard',
  scanner: 'term_scanner',
  gamepad: 'term_gamepad',
};

export const GEAR_ITEM_ICON_MAP: Record<GearItemId, VectorIconId> = {
  none: 'gear_none',
  backpack: 'gear_backpack',
  sketch_tube: 'gear_sketch_tube',
  headset_mic: 'gear_headset_mic',
  visor_gear: 'gear_visor',
};

export const RELIC_ITEM_ICON_MAP: Record<RelicItemId, VectorIconId> = {
  espresso: 'relic_espresso',
  rubber_duck: 'relic_rubber_duck',
  boba: 'relic_boba',
  energy_soda: 'relic_energy_soda',
  mini_drone: 'relic_mini_drone',
  succulent: 'relic_succulent',
};

export const LOADOUT_ITEM_ICON_MAP: Record<LoadoutItemId, VectorIconId> = {
  ...PRIMARY_ITEM_ICON_MAP,
  ...GEAR_ITEM_ICON_MAP,
  ...RELIC_ITEM_ICON_MAP,
};

export const SYNERGY_ICON_MAP: Record<SynergyId, VectorIconId> = {
  overclocked_hacker: 'syn_overclocked_hacker',
  bug_whisperer: 'syn_bug_whisperer',
  lead_visionary: 'syn_lead_visionary',
  hype_producer: 'syn_hype_producer',
  chaos_qa: 'syn_chaos_qa',
  swarm_architect: 'syn_swarm_architect',
  full_stack_nomad: 'syn_full_stack_nomad',
  cozy_artisan: 'syn_cozy_artisan',
  zen_pm: 'syn_zen_pm',
};

export const ROOM_ICON_MAP: Record<RoomKind, VectorIconId> = {
  cmd: 'room_cmd',
  collab: 'room_collab',
  pitch: 'room_pitch',
  lounge: 'room_lounge',
  maker: 'room_maker',
  focus: 'room_focus',
};

export const PROP_ICON_MAP: Record<PropKey, VectorIconId> = {
  cmd_desk: 'prop_cmd_desk',
  whiteboard: 'prop_whiteboard',
  holo_table: 'prop_holo_table',
  coffee_cart: 'prop_coffee_cart',
  arcade: 'prop_arcade',
  snack_shelf: 'prop_snack_shelf',
  sofa: 'prop_sofa',
  lamp: 'prop_lamp',
  boxes: 'prop_boxes',
  plant: 'prop_plant',
  collab_desk: 'prop_collab_desk',
  exec_desk: 'prop_exec_desk',
};

export const TEAM_ICON_MAP: Record<TeamId, VectorIconId> = {
  mkt: 'team_mkt',
  lead: 'team_lead',
  dev: 'team_dev',
  design: 'team_design',
  ops: 'team_ops',
};

export const THEME_ICON_MAP: Record<ThemeId, VectorIconId> = {
  daylight: 'theme_daylight',
  cyber: 'theme_cyber',
  watercolor: 'theme_watercolor',
};
