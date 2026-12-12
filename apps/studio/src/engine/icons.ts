import type {
  AgentId,
  McpModuleId,
  PrimaryTerminalId,
  PropKey,
  ProtocolId,
  RoleId,
  RoomKind,
  TeamId,
  ThemeId,
} from './types';

export const ALL_VECTOR_ICON_IDS = [
  // 1. Governing Role emblems (5)
  'role_orchestrator',
  'role_builder',
  'role_strategist',
  'role_creator',
  'role_auditor',

  // 2. Role-locked primary terminals (5)
  'term_dispatch',
  'term_dev',
  'term_scanner',
  'term_canvas',
  'term_probe',

  // 3. Role-whitelisted MCP modules (8)
  'mcp_comms',
  'mcp_memory',
  'mcp_sandbox',
  'mcp_api',
  'mcp_search',
  'mcp_brand',
  'mcp_redteam',
  'mcp_stylus_bridge',

  // 4. Collaboration and Approval Gate protocols (4)
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',

  // 5. Room modules (6)
  'room_cmd',
  'room_collab',
  'room_pitch',
  'room_lounge',
  'room_maker',
  'room_focus',

  // 6. Props and stations (12)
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

  // 7. Squad presets (5)
  'team_mkt',
  'team_lead',
  'team_dev',
  'team_design',
  'team_ops',

  // 8. Theme switcher (3)
  'theme_daylight',
  'theme_cyber',
  'theme_watercolor',

  // 9. UI utility icons (28)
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

  // 10. Desktop floating islands kit (4)
  'brand_neuet_studio',
  'ui_help',
  'ui_chevron_left',
  'ui_chevron_right',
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
  factory: 'role_orchestrator',
};

export const THEME_ICON_MAP: Record<ThemeId, VectorIconId> = {
  daylight: 'theme_daylight',
  cyber: 'theme_cyber',
  watercolor: 'theme_watercolor',
};
