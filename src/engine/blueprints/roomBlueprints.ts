import { ROOM_ICON_MAP, type VectorIconId } from '../icons';
import type { AgentPose, BubbleKind, Facing, PropKey, RoomKind } from '../types';

export interface LocalSlotBlueprint {
  subKey: string;
  keySuffix: string;
  tag: string;
  lu: number;
  lv: number;
  walkLu: number;
  walkLv: number;
  pose: AgentPose;
  facing: Facing;
  chairSlotSuffix: string | null;
  status: string;
  activity: string;
  bubble?: BubbleKind;
}

type LocalStationBlueprint =
  | {
      groupSuffix: string;
      archetype: 'seat_with_partners';
      tag: string;
      subKey: string;
      centerLu: number;
      centerLv: number;
      primarySeat: LocalSlotBlueprint;
      partnerSlots: LocalSlotBlueprint[];
    }
  | {
      groupSuffix: string;
      archetype: 'sofa2';
      tag: string;
      subKey: string;
      centerLu: number;
      centerLv: number;
      cushions: [LocalSlotBlueprint, LocalSlotBlueprint];
      sideSlot: LocalSlotBlueprint;
    }
  | {
      groupSuffix: string;
      archetype: 'formation';
      tag: string;
      subKey: string;
      centerLu: number;
      centerLv: number;
      soloSlot: LocalSlotBlueprint;
      multiSlots: LocalSlotBlueprint[];
    };

type FurniturePlacement =
  | {
      keySuffix: string;
      kind: 'command_desk';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
      chairSlotSuffix: string;
    }
  | {
      keySuffix: string;
      kind: 'standard_desk';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
      isDouble: boolean;
      propKey: PropKey;
      chairSlotSuffix: string;
      subKey: string;
    }
  | {
      keySuffix: string;
      kind: 'calibrated_sofa';
      lu: number;
      lv: number;
      facing: 'SW' | 'SE';
      isWide: boolean;
      useAlt: boolean;
      subKey: string;
    }
  | {
      keySuffix: string;
      kind: 'round_table';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'whiteboard';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'coffee_cart';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'snack_shelf';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'arcade';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'boxes_bin';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'floor_lamp';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'snake_plant';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
    }
  | {
      keySuffix: string;
      kind: 'hanging_pothos';
      lu: number;
      lv: number;
      depthLu: number;
      depthLv: number;
      hideWhenHasNeNeighbor?: boolean;
    }
  | {
      keySuffix: string;
      kind: 'fringed_rug';
      lu: number;
      lv: number;
      depthOffset: number;
    };

export interface RoomModuleBlueprint {
  id: RoomKind;
  icon: VectorIconId;
  name: string;
  desc: string;
  obstacles: Array<[number, number, number, number]>;
  stations: LocalStationBlueprint[];
  placements: FurniturePlacement[];
}

export const ROOM_BLUEPRINTS: Record<RoomKind, RoomModuleBlueprint> = {
  cmd: {
    id: 'cmd',
    icon: ROOM_ICON_MAP.cmd,
    name: 'Command Pod',
    desc: 'Triple-monitor desk · Open front aisle',
    obstacles: [
      [0.45, 0.45, 2.8, 1.65],
      [0.45, 0.45, 1.65, 2.8],
      [4.2, 0.4, 4.95, 1.1],
    ],
    stations: [
      {
        groupSuffix: 'cmd_grp',
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'cmd',
        centerLu: 2.1,
        centerLv: 2.1,
        primarySeat: {
          subKey: 'cmd',
          keySuffix: 'cmd_desk',
          tag: 'desk',
          lu: 2.1,
          lv: 2.1,
          walkLu: 2.75,
          walkLv: 2.75,
          pose: 'sit_desk',
          facing: 'NW',
          chairSlotSuffix: 'cmd',
          status: 'WORKING',
          activity: 'Coordinating at Command Desk',
          bubble: null,
        },
        partnerSlots: [
          {
            subKey: 'cmd',
            keySuffix: 'cmd_collab1',
            tag: 'tablet',
            lu: 3.25,
            lv: 2.15,
            walkLu: 3.25,
            walkLv: 2.15,
            pose: 'stand_tablet',
            facing: 'NW',
            chairSlotSuffix: null,
            status: 'PAIRING',
            activity: 'Co-reviewing at Command Desk',
            bubble: 'dots',
          },
          {
            subKey: 'cmd',
            keySuffix: 'cmd_collab2',
            tag: 'tablet',
            lu: 2.15,
            lv: 3.25,
            walkLu: 2.15,
            walkLv: 3.25,
            pose: 'point_back',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'SYNCING',
            activity: 'Discussing metrics at Command Desk',
            bubble: 'bulb',
          },
        ],
      },
    ],
    placements: [
      {
        keySuffix: 'cmd_desk',
        kind: 'command_desk',
        lu: 0.58,
        lv: 0.58,
        depthLu: 1.1,
        depthLv: 1.1,
        chairSlotSuffix: 'cmd',
      },
      {
        keySuffix: 'plant',
        kind: 'snake_plant',
        lu: 4.55,
        lv: 0.72,
        depthLu: 4.55,
        depthLv: 0.72,
      },
    ],
  },

  collab: {
    id: 'collab',
    icon: ROOM_ICON_MAP.collab,
    name: 'Dual Dev Studio',
    desc: '2 spaced workstations · Wide walkway',
    obstacles: [
      [0.45, 0.55, 1.65, 2.7],
      [3.0, 0.55, 4.2, 2.7],
      [0.4, 4.25, 1.1, 4.95],
    ],
    stations: [
      {
        groupSuffix: 'col1_grp',
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'col1',
        centerLu: 1.92,
        centerLv: 1.9,
        primarySeat: {
          subKey: 'col1',
          keySuffix: 'col_desk1',
          tag: 'desk',
          lu: 1.92,
          lv: 1.9,
          walkLu: 2.35,
          walkLv: 2.35,
          pose: 'sit_desk',
          facing: 'NE',
          chairSlotSuffix: 'col1',
          status: 'WORKING',
          activity: 'Shipping features at Dev Desk A',
          bubble: null,
        },
        partnerSlots: [
          {
            subKey: 'col1',
            keySuffix: 'col1_partner',
            tag: 'tablet',
            lu: 2.28,
            lv: 2.92,
            walkLu: 2.28,
            walkLv: 2.92,
            pose: 'stand_tablet',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'PAIRING',
            activity: 'Pair-programming at Dev Desk A',
            bubble: 'dots',
          },
        ],
      },
      {
        groupSuffix: 'col2_grp',
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'col2',
        centerLu: 4.48,
        centerLv: 1.9,
        primarySeat: {
          subKey: 'col2',
          keySuffix: 'col_desk2',
          tag: 'desk',
          lu: 4.48,
          lv: 1.9,
          walkLu: 4.78,
          walkLv: 2.45,
          pose: 'sit_desk',
          facing: 'NE',
          chairSlotSuffix: 'col2',
          status: 'WORKING',
          activity: 'Prototyping at Dev Desk B',
          bubble: null,
        },
        partnerSlots: [
          {
            subKey: 'col2',
            keySuffix: 'col2_partner',
            tag: 'tablet',
            lu: 4.72,
            lv: 3.02,
            walkLu: 4.72,
            walkLv: 3.02,
            pose: 'stand_mug',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'PAIRING',
            activity: 'Reviewing code at Dev Desk B',
            bubble: 'bulb',
          },
        ],
      },
    ],
    placements: [
      {
        keySuffix: 'col1',
        kind: 'standard_desk',
        lu: 0.62,
        lv: 0.68,
        depthLu: 1.0,
        depthLv: 1.2,
        isDouble: true,
        propKey: 'collab_desk',
        chairSlotSuffix: 'col1',
        subKey: 'col1',
      },
      {
        keySuffix: 'col2',
        kind: 'standard_desk',
        lu: 3.18,
        lv: 0.68,
        depthLu: 3.55,
        depthLv: 1.2,
        isDouble: false,
        propKey: 'collab_desk',
        chairSlotSuffix: 'col2',
        subKey: 'col2',
      },
      {
        keySuffix: 'plant',
        kind: 'snake_plant',
        lu: 0.72,
        lv: 4.6,
        depthLu: 0.72,
        depthLv: 4.6,
      },
    ],
  },

  pitch: {
    id: 'pitch',
    icon: ROOM_ICON_MAP.pitch,
    name: 'Pitch & Strategy',
    desc: 'Standing whiteboard · Round holo-table',
    obstacles: [
      [0.55, 0.35, 2.9, 1.05],
      [2.35, 2.35, 4.35, 4.35],
    ],
    stations: [
      {
        groupSuffix: 'board_grp',
        archetype: 'formation',
        tag: 'board',
        subKey: 'board',
        centerLu: 1.68,
        centerLv: 1.52,
        soloSlot: {
          subKey: 'board',
          keySuffix: 'board_solo',
          tag: 'board',
          lu: 1.68,
          lv: 1.52,
          walkLu: 1.68,
          walkLv: 1.52,
          pose: 'point_back',
          facing: 'NW',
          chairSlotSuffix: null,
          status: 'PRESENTING',
          activity: 'Presenting funnel on Pitch Board',
          bubble: 'bulb',
        },
        multiSlots: [
          {
            subKey: 'board',
            keySuffix: 'board_left',
            tag: 'board',
            lu: 1.08,
            lv: 1.48,
            walkLu: 1.08,
            walkLv: 1.48,
            pose: 'point_back',
            facing: 'NW',
            chairSlotSuffix: null,
            status: 'CO-PRESENTING',
            activity: 'Co-presenting on Pitch Board',
            bubble: 'bulb',
          },
          {
            subKey: 'board',
            keySuffix: 'board_right',
            tag: 'board',
            lu: 2.26,
            lv: 1.58,
            walkLu: 2.26,
            walkLv: 1.58,
            pose: 'stand_tablet',
            facing: 'NW',
            chairSlotSuffix: null,
            status: 'DISCUSSING',
            activity: 'Discussing charts at Pitch Board',
            bubble: 'dots',
          },
          {
            subKey: 'board',
            keySuffix: 'board_third',
            tag: 'board',
            lu: 1.52,
            lv: 2.18,
            walkLu: 1.52,
            walkLv: 2.18,
            pose: 'stand_mug',
            facing: 'NW',
            chairSlotSuffix: null,
            status: 'REVIEWING',
            activity: 'Reviewing slides at Pitch Board',
            bubble: 'dots',
          },
        ],
      },
      {
        groupSuffix: 'holo_grp',
        archetype: 'formation',
        tag: 'holo',
        subKey: 'holo',
        centerLu: 3.35,
        centerLv: 3.35,
        soloSlot: {
          subKey: 'holo',
          keySuffix: 'holo_ne',
          tag: 'holo',
          lu: 1.98,
          lv: 3.35,
          walkLu: 1.98,
          walkLv: 3.35,
          pose: 'stand_tablet',
          facing: 'SE',
          chairSlotSuffix: null,
          status: 'STRATEGY',
          activity: 'Reviewing projections at Holo-Table',
          bubble: null,
        },
        multiSlots: [
          {
            subKey: 'holo',
            keySuffix: 'holo_ne',
            tag: 'holo',
            lu: 1.98,
            lv: 3.35,
            walkLu: 1.98,
            walkLv: 3.35,
            pose: 'stand_tablet',
            facing: 'SE',
            chairSlotSuffix: null,
            status: 'STRATEGY',
            activity: 'Reviewing projections at Holo-Table',
            bubble: null,
          },
          {
            subKey: 'holo',
            keySuffix: 'holo_sw',
            tag: 'holo',
            lu: 4.72,
            lv: 3.35,
            walkLu: 4.72,
            walkLv: 3.35,
            pose: 'point_back',
            facing: 'NW',
            chairSlotSuffix: null,
            status: 'STRATEGY',
            activity: 'Discussing roadmap at Holo-Table',
            bubble: 'dots',
          },
          {
            subKey: 'holo',
            keySuffix: 'holo_nw',
            tag: 'holo',
            lu: 3.35,
            lv: 1.98,
            walkLu: 3.35,
            walkLv: 1.98,
            pose: 'stand_mug',
            facing: 'SW',
            chairSlotSuffix: null,
            status: 'STRATEGY',
            activity: 'Syncing KPIs around Holo-Table',
            bubble: null,
          },
          {
            subKey: 'holo',
            keySuffix: 'holo_se',
            tag: 'holo',
            lu: 3.35,
            lv: 4.72,
            walkLu: 3.35,
            walkLv: 4.72,
            pose: 'point_back',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'STRATEGY',
            activity: 'Planning sprint at Holo-Table',
            bubble: 'bulb',
          },
        ],
      },
    ],
    placements: [
      {
        keySuffix: 'board',
        kind: 'whiteboard',
        lu: 0.68,
        lv: 0.68,
        depthLu: 1.75,
        depthLv: 0.68,
      },
      {
        keySuffix: 'pothos',
        kind: 'hanging_pothos',
        lu: 0.24,
        lv: 4.4,
        depthLu: 0.25,
        depthLv: 4.4,
        hideWhenHasNeNeighbor: true,
      },
      {
        keySuffix: 'holo',
        kind: 'round_table',
        lu: 3.35,
        lv: 3.35,
        depthLu: 3.35,
        depthLv: 3.35,
      },
    ],
  },

  lounge: {
    id: 'lounge',
    icon: ROOM_ICON_MAP.lounge,
    name: 'Coffee Lounge',
    desc: '2-seater sofa · Espresso cart · Open hub',
    obstacles: [
      [0.45, 0.55, 1.72, 2.95],
      [0.45, 3.4, 1.75, 5.25],
      [4.3, 0.45, 5.0, 1.15],
    ],
    stations: [
      {
        groupSuffix: 'sofa_grp',
        archetype: 'sofa2',
        tag: 'sofa',
        subKey: 'lounge_sofa',
        centerLu: 1.77,
        centerLv: 1.76,
        cushions: [
          {
            subKey: 'lounge_sofa',
            keySuffix: 'sofa1',
            tag: 'sofa',
            lu: 1.77,
            lv: 1.35,
            walkLu: 2.08,
            walkLv: 1.35,
            pose: 'sit_sofa',
            facing: 'SW',
            chairSlotSuffix: null,
            status: 'LOUNGING',
            activity: 'Recharging on Lounge Sofa',
            bubble: 'coffee',
          },
          {
            subKey: 'lounge_sofa',
            keySuffix: 'sofa2',
            tag: 'sofa',
            lu: 1.77,
            lv: 2.18,
            walkLu: 2.08,
            walkLv: 2.18,
            pose: 'sit_sofa',
            facing: 'SW',
            chairSlotSuffix: null,
            status: 'CHATTING',
            activity: 'Brainstorming on Lounge Sofa',
            bubble: 'dots',
          },
        ],
        sideSlot: {
          subKey: 'lounge_sofa',
          keySuffix: 'sofa_chat',
          tag: 'sofa_side',
          lu: 2.88,
          lv: 1.8,
          walkLu: 2.88,
          walkLv: 1.8,
          pose: 'stand_mug',
          facing: 'NE',
          chairSlotSuffix: null,
          status: 'CHATTING',
          activity: 'Chatting beside Lounge Sofa',
          bubble: 'dots',
        },
      },
      {
        groupSuffix: 'coffee_grp',
        archetype: 'formation',
        tag: 'coffee',
        subKey: 'coffee',
        centerLu: 2.12,
        centerLv: 4.25,
        soloSlot: {
          subKey: 'coffee',
          keySuffix: 'coffee_solo',
          tag: 'coffee',
          lu: 2.12,
          lv: 4.25,
          walkLu: 2.12,
          walkLv: 4.25,
          pose: 'stand_mug',
          facing: 'SW',
          chairSlotSuffix: null,
          status: 'COFFEE BREAK',
          activity: 'Enjoying fresh hot espresso',
          bubble: 'coffee',
        },
        multiSlots: [
          {
            subKey: 'coffee',
            keySuffix: 'coffee_side',
            tag: 'coffee',
            lu: 2.72,
            lv: 3.68,
            walkLu: 2.72,
            walkLv: 3.68,
            pose: 'stand_mug',
            facing: 'SE',
            chairSlotSuffix: null,
            status: 'COFFEE CHAT',
            activity: 'Sipping espresso & chatting',
            bubble: 'coffee',
          },
          {
            subKey: 'coffee',
            keySuffix: 'coffee_counter',
            tag: 'coffee',
            lu: 2.08,
            lv: 4.48,
            walkLu: 2.08,
            walkLv: 4.48,
            pose: 'stand_mug',
            facing: 'SW',
            chairSlotSuffix: null,
            status: 'BREWING',
            activity: 'Pouring fresh espresso at cart',
            bubble: 'coffee',
          },
          {
            subKey: 'coffee',
            keySuffix: 'coffee_third',
            tag: 'coffee',
            lu: 3.12,
            lv: 4.35,
            walkLu: 3.12,
            walkLv: 4.35,
            pose: 'stand_mug',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'COFFEE CHAT',
            activity: 'Catching up on coffee break',
            bubble: 'dots',
          },
        ],
      },
    ],
    placements: [
      {
        keySuffix: 'sofa',
        kind: 'calibrated_sofa',
        lu: 0.55,
        lv: 0.68,
        facing: 'SW',
        isWide: true,
        useAlt: false,
        subKey: 'lounge_sofa',
      },
      {
        keySuffix: 'coffee',
        kind: 'coffee_cart',
        lu: 0.62,
        lv: 3.55,
        depthLu: 1.05,
        depthLv: 4.25,
      },
      {
        keySuffix: 'lamp',
        kind: 'floor_lamp',
        lu: 4.65,
        lv: 0.78,
        depthLu: 4.65,
        depthLv: 0.78,
      },
    ],
  },

  maker: {
    id: 'maker',
    icon: ROOM_ICON_MAP.maker,
    name: 'Arcade & Supply',
    desc: 'Arcade / vending · Snack rack · Output Outbox',
    obstacles: [
      [0.4, 0.65, 1.35, 2.05],
      [0.4, 2.35, 1.55, 3.75],
      [3.2, 2.85, 5.1, 4.95],
      [0.4, 4.3, 1.1, 5.0],
    ],
    stations: [
      {
        groupSuffix: 'arcade_grp',
        archetype: 'formation',
        tag: 'arcade',
        subKey: 'arcade',
        centerLu: 1.98,
        centerLv: 3.05,
        soloSlot: {
          subKey: 'arcade',
          keySuffix: 'arcade_solo',
          tag: 'arcade',
          lu: 1.98,
          lv: 3.05,
          walkLu: 1.98,
          walkLv: 3.05,
          pose: 'stand_gamepad',
          facing: 'SE',
          chairSlotSuffix: null,
          status: 'PLAYTESTING',
          activity: 'Playtesting NEUET Arcade stage',
          bubble: 'dots',
        },
        multiSlots: [
          {
            subKey: 'arcade',
            keySuffix: 'arcade_p1',
            tag: 'arcade',
            lu: 1.95,
            lv: 2.6,
            walkLu: 1.95,
            walkLv: 2.6,
            pose: 'stand_gamepad',
            facing: 'SE',
            chairSlotSuffix: null,
            status: 'CO-OP P1',
            activity: 'Playing 2P co-op on NEUET Arcade',
            bubble: 'dots',
          },
          {
            subKey: 'arcade',
            keySuffix: 'arcade_p2',
            tag: 'arcade',
            lu: 2.25,
            lv: 3.52,
            walkLu: 2.25,
            walkLv: 3.52,
            pose: 'stand_gamepad',
            facing: 'NW',
            chairSlotSuffix: null,
            status: 'CO-OP P2',
            activity: 'Challenging high score on Arcade',
            bubble: 'bulb',
          },
        ],
      },
      {
        groupSuffix: 'snack_grp',
        archetype: 'formation',
        tag: 'snack',
        subKey: 'snack',
        centerLu: 1.85,
        centerLv: 1.35,
        soloSlot: {
          subKey: 'snack',
          keySuffix: 'snack_solo',
          tag: 'snack',
          lu: 1.85,
          lv: 1.35,
          walkLu: 1.85,
          walkLv: 1.35,
          pose: 'stand_mug',
          facing: 'SW',
          chairSlotSuffix: null,
          status: 'SNACK BREAK',
          activity: 'Grabbing treats at Snack Rack',
          bubble: null,
        },
        multiSlots: [
          {
            subKey: 'snack',
            keySuffix: 'snack_p1',
            tag: 'snack',
            lu: 1.82,
            lv: 1.08,
            walkLu: 1.82,
            walkLv: 1.08,
            pose: 'stand_mug',
            facing: 'SW',
            chairSlotSuffix: null,
            status: 'SNACK BREAK',
            activity: 'Sharing snacks in Supply Room',
            bubble: 'dots',
          },
          {
            subKey: 'snack',
            keySuffix: 'snack_p2',
            tag: 'snack',
            lu: 2.45,
            lv: 1.65,
            walkLu: 2.45,
            walkLv: 1.65,
            pose: 'stand_mug',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'SNACK BREAK',
            activity: 'Chatting by Snack Rack',
            bubble: null,
          },
        ],
      },
      {
        groupSuffix: 'outbox_grp',
        archetype: 'formation',
        tag: 'outbox',
        subKey: 'outbox',
        centerLu: 3.55,
        centerLv: 2.35,
        soloSlot: {
          subKey: 'outbox',
          keySuffix: 'outbox_solo',
          tag: 'outbox',
          lu: 3.55,
          lv: 2.35,
          walkLu: 3.55,
          walkLv: 2.35,
          pose: 'stand_tablet',
          facing: 'SE',
          chairSlotSuffix: null,
          status: 'ARCHIVING',
          activity: 'Sealing verified Output at Outbox',
          bubble: null,
        },
        multiSlots: [
          {
            subKey: 'outbox',
            keySuffix: 'outbox_p1',
            tag: 'outbox',
            lu: 3.55,
            lv: 2.35,
            walkLu: 3.55,
            walkLv: 2.35,
            pose: 'stand_tablet',
            facing: 'SE',
            chairSlotSuffix: null,
            status: 'ARCHIVING',
            activity: 'Sealing verified Output at Outbox',
            bubble: null,
          },
          {
            subKey: 'outbox',
            keySuffix: 'outbox_p2',
            tag: 'outbox',
            lu: 2.72,
            lv: 4.25,
            walkLu: 2.72,
            walkLv: 4.25,
            pose: 'point_front',
            facing: 'SW',
            chairSlotSuffix: null,
            status: 'VERIFYING',
            activity: 'Checking Output Archive manifest',
            bubble: 'dots',
          },
        ],
      },
    ],
    placements: [
      {
        keySuffix: 'snack',
        kind: 'snack_shelf',
        lu: 0.52,
        lv: 0.78,
        depthLu: 0.85,
        depthLv: 1.25,
      },
      {
        keySuffix: 'arcade',
        kind: 'arcade',
        lu: 0.52,
        lv: 2.45,
        depthLu: 0.95,
        depthLv: 3.05,
      },
      {
        keySuffix: 'boxes',
        kind: 'boxes_bin',
        lu: 3.35,
        lv: 2.95,
        depthLu: 3.85,
        depthLv: 3.55,
      },
      {
        keySuffix: 'plant',
        kind: 'snake_plant',
        lu: 0.72,
        lv: 4.65,
        depthLu: 0.72,
        depthLv: 4.65,
      },
    ],
  },

  focus: {
    id: 'focus',
    icon: ROOM_ICON_MAP.focus,
    name: 'Focus Suite',
    desc: 'Executive desk · Guest armchair · Rug',
    obstacles: [
      [0.5, 0.65, 1.75, 2.75],
      [0.5, 3.55, 1.82, 5.0],
      [4.2, 0.45, 4.95, 1.15],
    ],
    stations: [
      {
        groupSuffix: 'exec_grp',
        archetype: 'seat_with_partners',
        tag: 'desk',
        subKey: 'exec',
        centerLu: 1.98,
        centerLv: 1.97,
        primarySeat: {
          subKey: 'exec',
          keySuffix: 'exec_desk',
          tag: 'desk',
          lu: 1.98,
          lv: 1.97,
          walkLu: 2.45,
          walkLv: 2.35,
          pose: 'sit_desk',
          facing: 'NE',
          chairSlotSuffix: 'exec',
          status: 'REVIEWING',
          activity: 'Signing Outputs in Focus Suite',
          bubble: null,
        },
        partnerSlots: [
          {
            subKey: 'exec',
            keySuffix: 'exec_partner',
            tag: 'tablet',
            lu: 2.55,
            lv: 2.65,
            walkLu: 2.55,
            walkLv: 2.65,
            pose: 'stand_tablet',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'REVIEWING',
            activity: 'Reviewing executive Dossier together',
            bubble: 'dots',
          },
        ],
      },
      {
        groupSuffix: 'focus_chair_grp',
        archetype: 'seat_with_partners',
        tag: 'sofa',
        subKey: 'focus_chair',
        centerLu: 1.87,
        centerLv: 4.3,
        primarySeat: {
          subKey: 'focus_chair',
          keySuffix: 'focus_chair',
          tag: 'sofa',
          lu: 1.87,
          lv: 4.3,
          walkLu: 2.15,
          walkLv: 4.3,
          pose: 'sit_sofa',
          facing: 'SW',
          chairSlotSuffix: null,
          status: 'DEEP FOCUS',
          activity: 'Deep reading in Focus Suite',
          bubble: 'bulb',
        },
        partnerSlots: [
          {
            subKey: 'focus_chair',
            keySuffix: 'focus_rug',
            tag: 'sofa_side',
            lu: 2.98,
            lv: 3.85,
            walkLu: 2.98,
            walkLv: 3.85,
            pose: 'stand_mug',
            facing: 'NE',
            chairSlotSuffix: null,
            status: 'CHATTING',
            activity: 'Discussing notes in Focus Suite',
            bubble: 'dots',
          },
        ],
      },
    ],
    placements: [
      {
        keySuffix: 'rug',
        kind: 'fringed_rug',
        lu: 2.85,
        lv: 2.55,
        depthOffset: 0.05,
      },
      {
        keySuffix: 'exec_desk',
        kind: 'standard_desk',
        lu: 0.68,
        lv: 0.75,
        depthLu: 1.15,
        depthLv: 1.45,
        isDouble: false,
        propKey: 'exec_desk',
        chairSlotSuffix: 'exec',
        subKey: 'exec',
      },
      {
        keySuffix: 'chair',
        kind: 'calibrated_sofa',
        lu: 0.65,
        lv: 3.65,
        facing: 'SW',
        isWide: false,
        useAlt: true,
        subKey: 'focus_chair',
      },
      {
        keySuffix: 'lamp',
        kind: 'floor_lamp',
        lu: 4.55,
        lv: 0.78,
        depthLu: 4.55,
        depthLv: 0.78,
      },
    ],
  },
};
