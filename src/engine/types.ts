import type { VectorIconId } from './icons';

export type ThemeId = 'daylight' | 'cyber' | 'watercolor';

export type MobileTabId = 'squads' | 'build' | 'stage' | 'agent' | 'dex';

export type SheetDetent = 'collapsed' | 'peek' | 'half' | 'full';

export type DesktopInspectorTab = 'inspector' | 'roster';

export type HarnessInspectorParam = 'open' | 'collapsed';

export type RoomKind = 'cmd' | 'collab' | 'pitch' | 'lounge' | 'maker' | 'focus';

export type PresetId = 'lshape' | 'quad' | 'tshape' | 'mega' | 'custom';

export type TeamId = 'mkt' | 'lead' | 'dev' | 'design' | 'ops';

export type AgentId =
  | 'ara'
  | 'miro'
  | 'remi'
  | 'ace'
  | 'zoe'
  | 'kai'
  | 'luna'
  | 'leo'
  | 'nia'
  | 'finn';

export type RoleClassId =
  | 'engineer'
  | 'designer'
  | 'pm'
  | 'qa'
  | 'researcher'
  | 'debugger';

export type SlotType = 'primary' | 'gear' | 'relic';

export type PrimaryItemId = 'laptop' | 'tablet' | 'clipboard' | 'gamepad' | 'scanner';
export type GearItemId = 'none' | 'backpack' | 'sketch_tube' | 'headset_mic' | 'visor_gear';
export type RelicItemId =
  | 'espresso'
  | 'rubber_duck'
  | 'boba'
  | 'energy_soda'
  | 'mini_drone'
  | 'succulent';

export type LoadoutItemId = PrimaryItemId | GearItemId | RelicItemId;

export type SynergyId =
  | 'overclocked_hacker'
  | 'bug_whisperer'
  | 'lead_visionary'
  | 'hype_producer'
  | 'chaos_qa'
  | 'swarm_architect'
  | 'full_stack_nomad'
  | 'cozy_artisan'
  | 'zen_pm';

export type RoleId = 'orchestrator' | 'builder' | 'strategist' | 'creator' | 'auditor';

export type PrimaryTerminalId =
  | 'term_dispatch'
  | 'term_dev'
  | 'term_scanner'
  | 'term_canvas'
  | 'term_probe';

export type McpModuleId =
  | 'mcp_comms'
  | 'mcp_memory'
  | 'mcp_sandbox'
  | 'mcp_api'
  | 'mcp_search'
  | 'mcp_brand'
  | 'mcp_redteam'
  | 'mcp_stylus_bridge';

export type ProtocolId = 'proto_hitl' | 'proto_consensus' | 'proto_pair' | 'proto_handoff';

export type LoadoutSlotId = 'primary' | 'mcp' | 'protocol';

export type PropKey =
  | 'cmd_desk'
  | 'whiteboard'
  | 'holo_table'
  | 'coffee_cart'
  | 'arcade'
  | 'snack_shelf'
  | 'sofa'
  | 'lamp'
  | 'boxes'
  | 'plant'
  | 'collab_desk'
  | 'exec_desk';

export type Facing = 'NE' | 'NW' | 'SE' | 'SW';

export type AgentPose =
  | 'walk'
  | 'sit_desk'
  | 'sit_sofa'
  | 'stand_mug'
  | 'stand_tablet'
  | 'stand_gamepad'
  | 'point_back'
  | 'point_front';

export type BubbleKind = 'bulb' | 'coffee' | 'dots' | null;

export interface CharacterOutfitPalette {
  hair: string;
  hairS: string;
  top: string;
  topS: string;
  inner: string;
  bot: string;
  botS: string;
  shoe: string;
  headphones?: string | false;
  visor?: boolean;
  holoArm?: boolean;
  glasses?: string;
  outfit?: 'cropped' | 'vest' | 'overalls' | 'blazer' | 'coat' | 'varsity';
  beanie?: string;
  scouter?: string;
  beard?: boolean;
  cap?: string;
  sleeve?: string;
  beret?: string;
}

export interface ThemePalette extends Record<AgentId, CharacterOutfitPalette> {
  id: ThemeId;
  name: string;
  ink: string;
  swOuter: number;
  wallNW: string;
  wallNE: string;
  wallCap: string;
  wallOuter: string;
  floorMain: string;
  floorAlt: string;
  floorGrid: string;
  trimStrip: string;
  trimStripAlt?: string;
  trimGlow: boolean;
  snapDash: string;
  deskTop: string;
  deskTopShade: string;
  deskBodyL: string;
  deskBodyR: string;
  chairMain: string;
  chairShade: string;
  chairPiping: string;
  sofaMain: string;
  sofaShade: string;
  sofaAlt: string;
  sofaPiping: string;
  woodTop: string;
  woodSide: string;
  woodDark: string;
  screenBg: string;
  chart1: string;
  chart2: string;
  chart3: string;
  lampShade: string;
  cable1: string;
  cable2: string;
}

export interface RoomModuleInstance {
  ru: number;
  rv: number;
  kind: RoomKind;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface WorldUV {
  u: number;
  v: number;
}

export interface CenterUV {
  cu: number;
  cv: number;
}

export interface AgentLoadout {
  roleClass: RoleClassId;
  primary: PrimaryItemId;
  gear: GearItemId;
  relic: RelicItemId;
}

export interface StationSlot {
  groupKey: string;
  tag: string;
  ru: number;
  rv: number;
  subKey: string;
  key: string;
  u: number;
  v: number;
  z: number;
  walkU: number;
  walkV: number;
  pose: AgentPose;
  facing: Facing;
  chairSlot: string | null;
  status: string;
  activity: string;
  bubble: BubbleKind;
}

export type StationGroup =
  | {
      groupKey: string;
      archetype: 'seat_with_partners';
      tag: string;
      subKey: string;
      ru: number;
      rv: number;
      centerU: number;
      centerV: number;
      primarySeat: StationSlot;
      partnerSlots: StationSlot[];
    }
  | {
      groupKey: string;
      archetype: 'sofa2';
      tag: string;
      subKey: string;
      ru: number;
      rv: number;
      centerU: number;
      centerV: number;
      cushions: [StationSlot, StationSlot];
      sideSlot: StationSlot;
    }
  | {
      groupKey: string;
      archetype: 'formation';
      tag: string;
      subKey: string;
      ru: number;
      rv: number;
      centerU: number;
      centerV: number;
      soloSlot: StationSlot;
      multiSlots: StationSlot[];
    };

interface TargetStationDestination {
  u: number;
  v: number;
  z: number;
  walkU: number;
  walkV: number;
  pose: AgentPose;
  facing: Facing;
  chairSlot: string | null;
  status: string;
  activity: string;
  bubble: BubbleKind;
}

export interface AgentRuntimeState {
  id: AgentId;
  u: number;
  v: number;
  z: number;
  walkOriginU: number;
  walkOriginV: number;
  pose: AgentPose;
  facing: Facing;
  status: string;
  activity: string;
  bubble: BubbleKind;
  stationKey: string | null;
  groupKey: string | null;
  chairSlot: string | null;
  arrivedAt: number;
  path: WorldUV[];
  walkPhase: number;
  targetStation: TargetStationDestination | null;
}

export interface PickerTarget {
  ru: number;
  rv: number;
  mode: 'add' | 'replace';
  anchorX: number;
  anchorY: number;
}

export interface FloatingFxPayload {
  icon?: VectorIconId;
  text: string;
}

export interface FloatingFx {
  id: number;
  agentId: AgentId;
  u: number;
  v: number;
  z: number;
  icon?: VectorIconId;
  text: string;
}

export interface PropInteractionState {
  cmdScreenSlide: number;
  whiteboardSlide: number;
  coffeeSteaming: boolean;
  arcadeScreen: number;
  lampOn: boolean;
  boxesUnpacked: boolean;
  plantBloomed: boolean;
  sofaPillowAlt: boolean;
  execApprovedSeal: boolean;
  holoTableMode: 'floating' | 'pillar';
  holoProjectorMode: number;
}
