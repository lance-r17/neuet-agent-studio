import type { VectorIconId } from './icons';

export type ThemeId = 'daylight' | 'cyber' | 'watercolor';

export type AgentSilhouette = 'feminine' | 'masculine';

export type AgentWorkstyle =
  | 'conductor'
  | 'sketcher'
  | 'archivist'
  | 'systems_hacker'
  | 'precision_auditor';

export type PreferredCollabProp =
  | 'whiteboard'
  | 'holo_table'
  | 'collab_desk'
  | 'cmd_desk'
  | 'arcade';

export type SceneIntent = 'design' | 'code' | 'audit' | 'spec' | 'briefing';

export type EphemeralHoloRigKind =
  | 'holo_easel'
  | 'fold_diff_rig'
  | 'audit_spec_grid'
  | 'citation_pinboard';

export type HoloRigPhase = 'materialize' | 'active' | 'dissolve';

export type ContextCarrierKind = OutputKind;

export type ContextCarrierPhase = 'carry' | 'handoff' | 'seal';

export interface WorldObstacleRect {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

export type MobileTabId = 'squads' | 'build' | 'stage' | 'agent' | 'dex';

export type SheetDetent = 'collapsed' | 'peek' | 'half' | 'full';

export type DesktopInspectorTab = StudioInspectorTab;

export type TimelineDockSide = 'bottom' | 'right';

export type TimelineViewId = 'timeline' | 'inspector' | 'outputs' | 'roster';

export interface StageChromeInsets {
  topPx: number;
  bottomPx: number;
  leftPx: number;
  rightPx: number;
}

export type HarnessInspectorParam = 'open' | 'collapsed';

export type RoomKind = 'cmd' | 'collab' | 'pitch' | 'lounge' | 'maker' | 'focus';

export type PresetId = 'lshape' | 'quad' | 'tshape' | 'mega' | 'custom';

export type TeamId = 'mkt' | 'lead' | 'dev' | 'design' | 'ops' | 'factory';

export type OutputKind = 'code_pr' | 'design_kit' | 'spec_dossier' | 'audit_verdict';

export type ReplayMode = 'flow' | 'single' | 'loop';

type ThreadOrigin = 'live' | 'recorded';

export type NasFactoryThreadId =
  | 'factory-14'
  | 'factory-18'
  | 'factory-23'
  | 'factory-28'
  | 'factory-31'
  | 'factory-32';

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

export type EditableLoadoutSlotId = 'mcp' | 'protocol';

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
  | 'point_front'
  | 'wave'
  | 'cheer'
  | 'clap';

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
  role: RoleId;
  primary: PrimaryTerminalId;
  mcp: McpModuleId;
  protocol: ProtocolId;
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

export type StationCapability =
  | 'command'
  | 'workstation'
  | 'pitch_board'
  | 'roundtable'
  | 'deep_focus'
  | 'fuzz_rig'
  | 'outbox'
  | 'compaction_lounge'
  | 'qa_review';

export type SpatialLoopPreset = 'sandbox' | 'relay' | 'consensus' | 'qa' | 'fields' | 'all';

export type DeskScreenMode =
  | 'standby'
  | 'builder_sandbox'
  | 'builder_webhook'
  | 'dual_ui_code'
  | 'creator_brand'
  | 'creator_ab_forecast'
  | 'orchestrator_dag'
  | 'strategist_rag'
  | 'auditor_guardrail';

export type DeskSideDockKind =
  | 'none'
  | 'sandbox_rig'
  | 'webhook_node'
  | 'stylus_pad'
  | 'brand_tube'
  | 'memory_tube';

export interface DeskDockingState {
  screenMode: DeskScreenMode;
  sideDock: DeskSideDockKind;
  inFocusSuite: boolean;
  roleId: RoleId | null;
  mcpId: McpModuleId | null;
  accentColor?: string;
}

export interface HoloConsensusState {
  presentRoles: RoleId[];
  roleAccentByRole?: Partial<Record<RoleId, string>>;
  hasMemoryBoost?: boolean;
  consensusActive: boolean;
  memberCount: number;
}

export interface AuditorScanBeam {
  groupKey: string;
  auditorId: AgentId;
  targetId: AgentId;
  fromUV: WorldUV;
  toUV: WorldUV;
  stampLabel: string;
}

export type ExecutionFieldKind = 'high_reasoning' | 'redteam_fuzz' | 'memory_compaction';

export interface RoomExecutionField {
  roomKey: string;
  ru: number;
  rv: number;
  kind: ExecutionFieldKind;
  active: boolean;
  label: string;
}

export type DossierRelayKind = 'dossier' | 'output';

export interface DossierRelayState {
  id: string;
  kind: DossierRelayKind;
  label: string;
  fromAgentId: AgentId;
  toAgentId: AgentId;
  waypoints: WorldUV[];
  progress: number;
}

export interface CapabilityResolution {
  capability: StationCapability;
  group: StationGroup | null;
  degraded: boolean;
  missingRoomKind: RoomKind | null;
  hint: string | null;
}

export type StudioInspectorTab = 'inspector' | 'thread' | 'outputs' | 'roster';

export type MobileAgentSubTab = 'inspector' | 'thread' | 'outputs';

export type AuditVerdict = 'PASS' | 'REVISE';

export type WorkflowRunStatus = 'idle' | 'running' | 'awaiting_approval' | 'completed';

export type CommandPopoverKind = 'agent' | 'presets' | null;

export type FactoryReplayScenarioId = `factory_issue_${number}`;

export type ScenarioPresetId =
  | 'launch_campaign'
  | 'full_stack_feature'
  | 'parallel'
  | FactoryReplayScenarioId;

export type HarnessScenarioParam =
  | 'hitl'
  | 'completed'
  | 'factory4'
  | 'factory2'
  | 'parallel'
  | 'choreo-easel'
  | 'choreo-diff'
  | 'choreo-audit'
  | 'choreo-outbox'
  | 'choreo-comms'
  | 'choreo-qa-verdicts'
  | 'choreo-transfer'
  | 'choreo-celebrate';

export type HarnessReplayParam = number | 'output';

type EventLifecycle = 'started' | 'completed';

export type ReplaySpeed = 0.5 | 1 | 2 | 3 | 4;

export interface CameraPose {
  camX: number;
  camY: number;
  camZoom: number;
}

type CarriedPropKind = 'dossier_relay' | 'dossier_review' | 'output_case';

export interface AgentCarriedAttachment {
  kind: CarriedPropKind;
  outputNumber?: number;
  carrierKind?: ContextCarrierKind;
  carrierPhase?: ContextCarrierPhase;
  verdict?: AuditVerdict;
  inTransit?: boolean;
}

export interface EphemeralStageProp {
  id: string;
  kind: EphemeralHoloRigKind;
  u: number;
  v: number;
  roomKey: string;
  participantAgentIds: readonly AgentId[];
  footprint: WorldObstacleRect;
  approaches: readonly { agentId: AgentId; uv: WorldUV }[];
  phase: HoloRigPhase;
  phaseProgress: number;
  verdict?: AuditVerdict;
}

export interface EphemeralStagePropPlan {
  id: string;
  kind: EphemeralHoloRigKind;
  u: number;
  v: number;
  roomKey: string;
  participantAgentIds: readonly AgentId[];
  footprint: WorldObstacleRect;
  approaches: readonly { agentId: AgentId; uv: WorldUV }[];
  verdict?: AuditVerdict;
}

export interface PropPresentationOverride {
  roomKey: string;
  placementKey: string;
  whiteboardSlide?: number;
  holoProjectorMode?: number;
  cmdScreenSlide?: number;
  substituteHoloEasel?: boolean;
  rigPhase?: HoloRigPhase;
  rigPhaseProgress?: number;
  rigId?: string;
  anchorUV?: WorldUV;
}

export type StageConversationMode = 'co_room' | 'holo_comms';

export type StageConversationMood = 'focus' | 'question' | 'revise' | 'approved' | 'celebrate';

export interface StageVoiceProjection {
  id: string;
  cueId: string;
  speakerId: AgentId;
  listenerId: AgentId;
  speakerBustUV?: WorldUV;
  listenerBustUV?: WorldUV;
  fromUV: WorldUV;
  toUV: WorldUV;
  progress: number;
  speakerBustFacing?: 1 | -1;
  listenerBustFacing?: 1 | -1;
}

export interface StageConversationCallout {
  id: string;
  cueId: string;
  speakerId: AgentId;
  listenerId?: AgentId;
  mode: StageConversationMode;
  mood: StageConversationMood;
  text: string;
  progress: number;
}

export interface StageQaProbe {
  id: string;
  runId?: string;
  eventId?: string;
  auditorId: AgentId;
  targetId: AgentId;
  verdict?: AuditVerdict;
  orbUV: WorldUV;
  orbZ: number;
  targetUV: WorldUV;
  targetZ: number;
  progress: number;
  remote?: boolean;
}

export type StageSmartTransferKind = 'portal' | 'drone';

export type StageSmartTransferPhase = 'depart' | 'transit' | 'arrive';

export interface StageSmartTransfer {
  id: string;
  kind: StageSmartTransferKind;
  phase: StageSmartTransferPhase;
  actorId: AgentId;
  targetAgentId?: AgentId;
  fromUV: WorldUV;
  toUV: WorldUV;
  u: number;
  v: number;
  z: number;
  headingDeg?: number;
  progress: number;
  outputNumber?: number;
  outputKind?: OutputKind;
  label?: string;
  pairToUV?: WorldUV;
}

export type StageCelebrationKind = 'confetti' | 'lounge_toast' | 'drone_crown' | 'harmonic_wave';

export type StageCelebrationPose = 'wave' | 'cheer' | 'clap';

export interface StageCelebrationAgentBeat {
  agentId: AgentId;
  uv: WorldUV;
  pose: StageCelebrationPose;
  progress: number;
  overlayOnly?: boolean;
}

export interface StageCelebrationCue {
  id: string;
  archiveIdentityKey: string;
  kind: StageCelebrationKind;
  pose: StageCelebrationPose;
  outputKind?: OutputKind;
  useThemeFallback?: boolean;
  anchorUV: WorldUV;
  castAgentIds: readonly AgentId[];
  agentBeats: readonly StageCelebrationAgentBeat[];
  progress: number;
  durationMs: number;
}

export interface AgentChoreographyPresentation {
  silhouette: AgentSilhouette;
  localYOffsetPx: number;
  strideMultiplier: number;
  envelope: number;
}

export interface StagePostureRingState {
  agentId: AgentId;
  tone: 'needs_you' | 'approved_seal';
  u: number;
  v: number;
}

export interface StageAuditProbeOverlay {
  auditorId: AgentId;
  targetId: AgentId;
  verdict: AuditVerdict;
  fromUV: WorldUV;
  toUV: WorldUV;
}

export interface StageFootstepTrail {
  agentId: AgentId;
  points: ReadonlyArray<{
    u: number;
    v: number;
    angleDeg: number;
    opacity: number;
  }>;
}

export interface StageSpotlightState {
  active: boolean;
  participantAgentIds: readonly AgentId[];
  targetRoomKeys: readonly string[];
  targetStationKeys: readonly string[];
}

export interface StageWorldSnapshot {
  rooms: RoomModuleInstance[];
  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  agents: Record<AgentId, AgentRuntimeState>;
  propState: PropInteractionState;
  archivedOutputCount: number;
  activeDossierRelay: DossierRelayState | null;
  carriedByAgent: Partial<Record<AgentId, AgentCarriedAttachment>>;
  postureRings: StagePostureRingState[];
  auditProbes: StageAuditProbeOverlay[];
  footstepTrails: StageFootstepTrail[];
  spotlight: StageSpotlightState | null;
  ephemeralProps: EphemeralStageProp[];
  propPresentationOverrides?: readonly PropPresentationOverride[];
  agentPresentation?: Partial<Record<AgentId, AgentChoreographyPresentation>>;
  voiceProjections?: StageVoiceProjection[];
  conversationCallouts?: StageConversationCallout[];
  qaProbes?: StageQaProbe[];
  smartTransfers?: StageSmartTransfer[];
  celebrations?: StageCelebrationCue[];
  outboxArrivalProgress?: number | null;
  camera: CameraPose;
}

type ChoreographyActKind =
  | 'command_briefing'
  | 'approach_walk'
  | 'dossier_handoff'
  | 'station_interact'
  | 'qa_over_shoulder'
  | 'gate_posture'
  | 'gate_resolution'
  | 'outbox_seal';

export interface ChoreographyTargetStationRef {
  groupKey: string | null;
  slotKey: string | null;
  roomKey: string | null;
  subKey: string | null;
  capability: StationCapability | null;
  label: string;
  uv: WorldUV;
}

export interface ChoreographyAct {
  id: string;
  kind: ChoreographyActKind;
  eventType: RuntimeEventType;
  actorId: AgentId;
  targetAgentId?: AgentId;
  participants: readonly AgentId[];
  station: ChoreographyTargetStationRef;
  waypoints: readonly WorldUV[];
  returnWaypoints?: readonly WorldUV[];
  offsetMs: number;
  durationMs: number;
  startPose?: AgentPose;
  endPose: AgentPose;
  endFacing?: Facing;
  endUV: WorldUV;
  endWalkOriginUV?: WorldUV;
  endStationKey?: string | null;
  endGroupKey?: string | null;
  endChairSlot?: string | null;
  endStatus?: string;
  endActivity?: string;
  endBubble?: BubbleKind;
  carriedProp?: AgentCarriedAttachment | null;
  propPatch?: Partial<PropInteractionState>;
  verdict?: AuditVerdict;
  postureRingTone?: 'needs_you' | 'approved_seal';
  outputNumber?: number;
  targetFacingOverride?: Facing;
  targetStatusOverride?: string;
  targetActivityOverride?: string;
  targetBubbleOverride?: BubbleKind;
  degradedInPlace?: boolean;
  sceneIntent?: SceneIntent;
  ephemeralRigPlan?: EphemeralStagePropPlan | null;
  propPresentationOverride?: {
    roomKey: string;
    placementKey: string;
    propKey: 'whiteboard' | 'holo_table' | 'cmd_desk';
    minInteractFraction: number;
    nextSlide: number;
    substituteHoloEasel?: boolean;
    rigId?: string;
    anchorUV?: WorldUV;
  } | null;
  useSilhouettePresentation?: boolean;
  resolvedViaFallbackRig?: boolean;
  conversationMode?: StageConversationMode;
  dialogue?: DialogueExchange;
  communicationText?: string;
  communicationMood?: StageConversationMood;
  voiceProjection?: Omit<StageVoiceProjection, 'id' | 'progress'> | null;
  restoreActorPose?: AgentPose;
  restoreActorFacing?: Facing;
  restoreTargetPose?: AgentPose;
  restoreTargetFacing?: Facing;
  targetPoseOverride?: AgentPose;
  smartTransfer?: {
    id: string;
    kind: StageSmartTransferKind;
    fromUV: WorldUV;
    toUV: WorldUV;
    outputNumber?: number;
    outputKind?: OutputKind;
    label?: string;
    instant?: boolean;
  } | null;
  qaProbePlan?: {
    id: string;
    runId?: string;
    eventId?: string;
    auditorId: AgentId;
    targetId: AgentId;
    verdict?: AuditVerdict;
    auditorUV: WorldUV;
    targetUV: WorldUV;
    remote?: boolean;
  } | null;
  celebrationPlan?: {
    archiveIdentityKey: string;
    kind: StageCelebrationKind;
    pose: StageCelebrationPose;
    outputKind?: OutputKind;
    useThemeFallback?: boolean;
    anchorUV: WorldUV;
  } | null;
}

export interface PendingLiveGateAlert {
  runId: string;
  gateId: string;
  label?: string;
}

export interface ReplaySessionState {
  entryId: string;
  threadId: string;
  mode: ReplayMode;
  turnIndex: number;
  totalTurns: number;
  speed: ReplaySpeed;
  progress: number;
  paused: boolean;
  workingStage: StageWorldSnapshot;
  liveCameraBookmark: CameraPose;
  enterGlide?: {
    from: CameraPose;
    to: CameraPose;
    elapsedMs: number;
    durationMs: number;
  } | null;
  pendingHoldMs?: number;
  unseenLiveEvents: number;
  pendingLiveGateAlert: PendingLiveGateAlert | null;
  actorLabel: string;
  targetLabel?: string;
  sourceDurationMs: number | null;
  sourceElapsedMs: number | null;
  sourceOutputKind?: OutputKind;
  playheadSimMs?: number;
  selectedDagBlockId?: string | null;
  timelineId?: string;
  timelineRevision?: number;
  activeDagBlockIds?: readonly string[];
}

export type BlockLogKind =
  | 'comms'
  | 'tool_read'
  | 'tool_edit'
  | 'command'
  | 'test_check'
  | 'verdict'
  | 'git';

type BlockLogOutcome = 'ok' | 'warn' | 'fail';

export interface BlockLogEntry {
  readonly seq: number;
  readonly tsMs: number;
  readonly offsetMs: number;
  readonly kind: BlockLogKind;
  readonly actorId: AgentId;
  readonly summary: string;
  readonly targetRef?: string;
  readonly outcome?: BlockLogOutcome;
}

export interface BlockLogSummary {
  readonly total: number;
  readonly countsByKind: Readonly<Record<BlockLogKind, number>>;
}

type DialogueMood = 'focus' | 'question' | 'revise' | 'approved' | 'celebrate';

type DialogueChannel = 'co_room' | 'holo_comms';

export interface DialogueLine {
  readonly speakerId: AgentId;
  readonly listenerId?: AgentId;
  readonly text: string;
  readonly mood: DialogueMood;
  readonly channel?: DialogueChannel;
  readonly offsetRatio: number;
  readonly durationRatio: number;
}

export interface DialogueExchange {
  readonly lines: readonly DialogueLine[];
}

export interface DagTrackBlock {
  readonly blockId: string;
  readonly threadId: string;
  readonly runId: string;
  readonly trackAgentId: AgentId;
  readonly role: RoleId;
  readonly phase: string;
  readonly eventType: RuntimeEventType;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly durationMs: number;
  readonly laneIndex: number;
  readonly parentContainerBlockId?: string;
  readonly station: string;
  readonly headline: string;
  readonly summary: string;
  readonly isMilestone?: boolean;
  readonly isOpenEnded?: boolean;
  readonly isContainer?: boolean;
  readonly targetAgentId?: AgentId;
  readonly fromAgentId?: AgentId;
  readonly toAgentId?: AgentId;
  readonly verdict?: AuditVerdict;
  readonly decision?: ApprovalGateDecision;
  readonly outputKind?: OutputKind;
  readonly sourceEntryId?: string;
  readonly logs?: readonly BlockLogEntry[];
  readonly logSummary?: BlockLogSummary;
  readonly logCursor?: string;
  readonly dialogue?: DialogueExchange;
}

type DagCausalEdgeKind =
  | 'dispatch'
  | 'dossier'
  | 'qa_feedback'
  | 'gate_approval'
  | 'seal';

type DagTransferMode = 'drone' | 'portal' | 'holo_call' | 'co_room';

export interface DagCausalEdge {
  readonly edgeId: string;
  readonly fromBlockId: string;
  readonly fromAgentId: AgentId;
  readonly toBlockId: string;
  readonly toAgentId: AgentId;
  readonly kind: DagCausalEdgeKind;
  readonly transferMode?: DagTransferMode;
  readonly timestampMs: number;
}

type PiecewiseTimeSpanKind = 'active' | 'short_idle' | 'idle_fold';

export interface PiecewiseTimeSpan {
  readonly index: number;
  readonly simStartMs: number;
  readonly simEndMs: number;
  readonly axisStartPx: number;
  readonly axisEndPx: number;
  readonly playbackStartMs: number;
  readonly playbackEndMs: number;
  readonly kind: PiecewiseTimeSpanKind;
  readonly activeBlockIds: readonly string[];
  readonly foldGroupId?: string;
}

export interface PiecewiseTimeMap {
  readonly simStartMs: number;
  readonly simEndMs: number;
  readonly totalSimMs: number;
  readonly totalAxisPx: number;
  readonly totalPlaybackMsAt3x: number;
  readonly minSpanPx: number;
  readonly boundariesSimMs: readonly number[];
  readonly markerSimMs: readonly number[];
  readonly segments: readonly PiecewiseTimeSpan[];
}

export interface StudioThreadDag {
  readonly timelineId: string;
  readonly revision: number;
  readonly blocks: readonly DagTrackBlock[];
  readonly causalEdges: readonly DagCausalEdge[];
  readonly timeMap: PiecewiseTimeMap;
  readonly logCursor?: string;
}

export interface StudioThread {
  threadId: string;
  squadId: TeamId;
  origin: ThreadOrigin;
  title: string;
  subtitle?: string;
  status: WorkflowRunStatus;
  lockedRooms: RoomModuleInstance[];
  participantLoadouts: Partial<Record<AgentId, AgentLoadout>>;
  participantAgentIds: AgentId[];
  entries: ThreadEntry[];
  archivedOutputs: ArchivedOutputEntry[];
  initialSnapshot?: StageWorldSnapshot;
  issueNumber?: number;
  prNumber?: number;
  outputKind?: OutputKind;
  dag?: StudioThreadDag;
}

export type ApprovalGateKind = 'pre_publish' | 'spec_signoff' | 'merge_signoff';

export type ApprovalGateDecision = 'approved' | 'revisions_requested';

export type RuntimeEventType =
  | 'run.started'
  | 'task.assigned'
  | 'tool.invoked'
  | 'dossier.relayed'
  | 'qa.completed'
  | 'hitl.requested'
  | 'hitl.resolved'
  | 'output.archived';

export interface RuntimeEventBase {
  ts: string;
  eventId?: string;
  lifecycle?: EventLifecycle;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
  runId?: string;
  issue?: number;
  title?: string;
  summary?: string;
  from?: AgentId | 'owner' | 'archive' | 'squad';
  to?: AgentId | 'owner' | 'archive' | 'squad';
  agentId?: AgentId;
  role?: RoleId;
  station?: string;
  pr?: number;
  branch?: string;
  commit?: string;
  outputKind?: OutputKind;
  priorOutputKind?: OutputKind;
  requiredProp?: PreferredCollabProp;
  intentHint?: SceneIntent;
  fuzzIntent?: boolean;
  dialogue?: DialogueExchange;
}

export type RuntimeEvent =
  | (RuntimeEventBase & {
      event: 'run.started';
      scenarioId?: ScenarioPresetId;
      prompt?: string;
      target?: AgentId | 'squad';
    })
  | (RuntimeEventBase & {
      event: 'task.assigned';
      mcp?: McpModuleId;
      protocol?: ProtocolId;
    })
  | (RuntimeEventBase & {
      event: 'tool.invoked';
      mcp?: McpModuleId;
      tool?: string;
    })
  | (RuntimeEventBase & {
      event: 'dossier.relayed';
      dossierKind?: string;
      approvalPrompts?: number;
      delivered?: boolean;
    })
  | (RuntimeEventBase & {
      event: 'qa.completed';
      verdict: AuditVerdict;
      auditEngine?: string;
      targetAgentId?: AgentId;
    })
  | (RuntimeEventBase & {
      event: 'hitl.requested';
      gateId?: string;
      gateKind?: ApprovalGateKind;
      gate?: ApprovalGateKind | (string & {});
      draftMarkdown?: string;
      qaVerified?: boolean;
      revisionCount?: number;
      interactiveGate?: boolean;
    })
  | (RuntimeEventBase & {
      event: 'hitl.resolved';
      gateId?: string;
      gateKind?: ApprovalGateKind;
      gate?: ApprovalGateKind | (string & {});
      decision?: ApprovalGateDecision | (string & {});
      feedback?: string;
    })
  | (RuntimeEventBase & {
      event: 'output.archived';
      outputId?: string;
      outputNumber?: number;
      outputTitle?: string;
      markdownBody?: string;
      qaVerified?: boolean;
      destinationLabel?: string;
      degradedFallback?: boolean;
      mergeCommit?: string;
      fieldReport?: string;
      fieldReportPath?: string;
      backfillIssue?: number;
    });

export interface PendingApprovalGate {
  gateId: string;
  runId: string;
  agentId: AgentId;
  role: RoleId;
  gateKind: ApprovalGateKind;
  title: string;
  summary: string;
  draftMarkdown: string;
  qaVerified: boolean;
  revisionCount?: number;
}

export interface ThreadEntry {
  id: string;
  threadId?: string;
  squadId?: TeamId;
  ts: string;
  runId: string;
  eventId?: string;
  lifecycle: EventLifecycle;
  startedAt: string;
  liveStartedAtMs?: number;
  endedAt?: string;
  durationMs?: number;
  ingestSeq?: number;
  eventType: RuntimeEventType;
  phase?: string;
  outputKind?: OutputKind;
  title: string;
  summary: string;
  fromAgentId?: AgentId;
  toAgentId?: AgentId;
  explicitAgentIds?: readonly AgentId[];
  role?: RoleId;
  mcp?: McpModuleId;
  verdict?: AuditVerdict;
  auditEngine?: string;
  pr?: number;
  delivered?: boolean;
  snapshotBefore?: StageWorldSnapshot;
  actScript?: readonly ChoreographyAct[];
  dagBlockId?: string;
  logSummary?: BlockLogSummary;
  logCursor?: string;
}

export interface ArchivedOutputEntry {
  id: string;
  threadId?: string;
  squadId?: TeamId;
  outputKind?: OutputKind;
  number: number;
  title: string;
  summary: string;
  markdownBody: string;
  authorId: AgentId;
  role: RoleId;
  qaVerified: boolean;
  archivedAt: string;
  destinationLabel: string;
  degradedFallback?: boolean;
  pr?: number;
  fieldReportPath?: string;
  sourceRunId?: string;
  sourceThreadEntryId?: string;
  sourceEventId?: string;
  provenanceStationLabel?: string;
  outboxRoomKey?: string;
  outboxGroupKey?: string;
  authorStationGroupKey?: string;
  snapshotBeforeSeal?: StageWorldSnapshot;
  sealingActScript?: readonly ChoreographyAct[];
}

export interface ScenarioOptionItem {
  id: ScenarioPresetId;
  label: string;
  badge: string;
  description: string;
  kind: 'scenario' | 'factory_replay';
}

