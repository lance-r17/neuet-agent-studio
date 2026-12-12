import type { AgentRuntimeAdapter } from '../../engine/agentRuntime';
import type { ToastIcon } from '../../engine/icons';
import type { LiveConnectionPhase } from '../../engine/liveSseAdapter';
import type {
  AgentCarriedAttachment,
  AgentChoreographyPresentation,
  AgentId,
  AgentLoadout,
  AgentRuntimeState,
  ArchivedOutputEntry,
  CameraPose,
  CapabilityResolution,
  CommandPopoverKind,
  DesktopInspectorTab,
  DossierRelayKind,
  DossierRelayState,
  EditableLoadoutSlotId,
  EphemeralStageProp,
  FloatingFx,
  FloatingFxPayload,
  MobileAgentSubTab,
  MobileTabId,
  PendingApprovalGate,
  PickerTarget,
  PresetId,
  PropInteractionState,
  PropKey,
  PropPresentationOverride,
  ReplaySessionState,
  RoleId,
  RoomModuleInstance,
  RuntimeCapabilities,
  RuntimeEvent,
  RuntimeReplayDescriptor,
  SheetDetent,
  StageAuditProbeOverlay,
  StageCelebrationCue,
  StageChromeInsets,
  StageConversationCallout,
  StagePostureRingState,
  StageQaProbe,
  StageSmartTransfer,
  StageVoiceProjection,
  StationGroup,
  StationSlot,
  StudioThread,
  TeamId,
  ThemeId,
  ThreadEntry,
  TimelineDockSide,
  TimelineViewId,
  WorkflowRunStatus,
  WorldUV,
} from '../../engine/types';
import type { HarnessParams, LabelsMode } from '../../engine/urlHarness';

export interface WorkspaceState {
  theme: ThemeId;
  teamId: TeamId;
  presetId: PresetId;
  rooms: RoomModuleInstance[];
  spliceMode: boolean;
  pickerTarget: PickerTarget | null;

  propState: PropInteractionState;
  inspectedPropBadge: string;
  inspectedPropDesc: string;

  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  openLoadoutSlot: EditableLoadoutSlotId | null;
  agents: Record<AgentId, AgentRuntimeState>;
  selectedAgentId: AgentId;
  inspectorMode: 'agent' | 'prop';
  lastInspectedProp: PropKey;

  walkRipple: { u: number; v: number; ts: number } | null;
  floatingFx: FloatingFx[];
  toast: { icon: ToastIcon; text: string; visible: boolean };

  archivedOutputCount: number;
  activeDossierRelay: DossierRelayState | null;
  lastCapabilityFallback: CapabilityResolution | null;

  workflowRunStatus: WorkflowRunStatus;
  activeRunTitle: string | null;
  threadEntries: ThreadEntry[];
  pendingApprovalGate: PendingApprovalGate | null;
  archivedOutputs: ArchivedOutputEntry[];
  selectedOutputId: string | null;
  commandMention: AgentId | 'squad';
  commandPrompt: string;
  commandPopoverKind: CommandPopoverKind;
  commandPopoverOpen: boolean;
  mobileAgentSubTab: MobileAgentSubTab;
  factoryReplayActive: boolean;

  manageTeamModalOpen: boolean;
  roleCodexModalOpen: boolean;

  mobileTab: MobileTabId;
  sheetDetent: SheetDetent;
  inspectorOpen: boolean;
  desktopInspectorTab: DesktopInspectorTab;
  timelineOpen: boolean;
  timelineDockSide: TimelineDockSide;
  timelineView: TimelineViewId;
  stageChromeInsets: StageChromeInsets;
  squadDrawerOpen: boolean;
  desktopHelpOpen: boolean;
  followSelectedAgent: boolean;
  labelsMode: LabelsMode;
  freeze: boolean;
  debugViewport: boolean;
  pinnedClock: string | null;
  stageViewportSize: { width: number; height: number };

  camX: number;
  camY: number;
  camZoom: number;

  replaySession: ReplaySessionState | null;
  activeRunId: string | null;
  retainedThreadsByRun: Record<string, ThreadEntry[]>;
  viewedThreadRunId: string | null;
  highlightedThreadEntryId: string | null;
  liveCarriedByAgent: Partial<Record<AgentId, AgentCarriedAttachment>>;
  livePostureRings: StagePostureRingState[];
  liveAuditProbes: StageAuditProbeOverlay[];
  liveEphemeralProps: EphemeralStageProp[];
  livePropPresentationOverrides: PropPresentationOverride[];
  liveAgentPresentation: Partial<Record<AgentId, AgentChoreographyPresentation>>;
  liveVoiceProjections: StageVoiceProjection[];
  liveConversationCallouts: StageConversationCallout[];
  liveQaProbes: StageQaProbe[];
  liveSmartTransfers: StageSmartTransfer[];
  liveCelebrations: StageCelebrationCue[];
  liveOutboxArrivalProgress: number | null;
  exitDisplayCamera: CameraPose | null;

  threadsById: Record<string, StudioThread>;
  threadIdsBySquad: Record<TeamId, string[]>;
  displayedSquadId: TeamId;
  displayedThreadId: string | null;
  activeLiveThreadId: string | null;
  lastViewedThreadBySquad: Partial<Record<TeamId, string>>;
  pendingSquadSwitchId: TeamId | null;
  displayedSelectedAgentId: AgentId | null;
  displayedCamera: CameraPose | null;
  lastReplayFocusEntryId: string | null;

  liveEnabled: boolean;
  runtimePhase: LiveConnectionPhase;
  runtimePopoverOpen: boolean;
  runtimeUrl: string;
  hasRuntimeAuthToken: boolean;
  runtimeCapabilities: RuntimeCapabilities;
  runtimeError: string | null;
  runtimeSubmittingPair: boolean;
  liveReplayDescriptors: RuntimeReplayDescriptor[];
  liveReplayLoadingId: string | null;
  runtimeMutationConflict: {
    gateId?: string;
    message: string;
    recoveryHint?: string;
    currentVersion?: string;
  } | null;
}

export interface WorkspaceStoreOptions {
  /** Automatically drive `requestAnimationFrame` when agents walk in browser environments. */
  autoAnimate?: boolean;
  /** Custom clock source (ms) for deterministic headless testing. */
  now?: () => number;
  initialPreset?: 'lshape' | 'quad' | 'tshape' | 'mega';
  initialSquad?: AgentId[];
  initialTheme?: ThemeId;
  /** Validated URL query harness parameters parsed once at initialization. */
  harness?: HarnessParams;
  /** Optional `ADR-0002` runtime adapter (`MockScenarioAdapter` by default; `LiveSseAdapter` in Issue #6). */
  adapter?: AgentRuntimeAdapter;
  /** Optional fetch implementation override for headless LiveSseAdapter tests. */
  fetchImpl?: typeof fetch;
}

export interface StateAccess {
  getState: () => WorkspaceState;
  commit: (patch: Partial<WorkspaceState>) => void;
  setStateSilent: (patch: Partial<WorkspaceState>) => void;
  isDisposed: () => boolean;
}

export interface StoreClock {
  now: () => number;
  setSimClockMs: (ms: number) => void;
}

export interface ChromeHooks {
  showToast: (icon: ToastIcon, text: string) => void;
  spawnAgentFloatingFx: (agentId: AgentId, payload: FloatingFxPayload) => void;
  getPropInspectPatch: (
    propKey: PropKey,
    badge: string,
    desc: string,
  ) => Pick<
    WorkspaceState,
    'lastInspectedProp' | 'inspectorMode' | 'inspectedPropBadge' | 'inspectedPropDesc'
  >;
  openThreadAfterSubmit: (opts?: { clearPrompt?: boolean }) => Pick<
    WorkspaceState,
    | 'commandPopoverKind'
    | 'spliceMode'
    | 'inspectorOpen'
    | 'desktopInspectorTab'
    | 'mobileAgentSubTab'
    | 'timelineOpen'
    | 'timelineView'
  > &
    Partial<Pick<WorkspaceState, 'commandPrompt'>>;
  getRoomResetCameraPatch: (
    roomCount: number,
  ) => Pick<WorkspaceState, 'camX' | 'camY' | 'camZoom'>;
}

export interface SpatialHooksForRuntime {
  cloneAgents: (agents: Record<AgentId, AgentRuntimeState>) => Record<AgentId, AgentRuntimeState>;
  cloneLoadouts: (loadouts: Record<AgentId, AgentLoadout>) => Record<AgentId, AgentLoadout>;
  assignAgentsForLayout: (
    rooms: RoomModuleInstance[],
    activeAgentIds: readonly AgentId[],
    existingAgents: Partial<Record<AgentId, AgentRuntimeState>>,
    preserveExisting: boolean,
  ) => Record<AgentId, AgentRuntimeState>;
  ensureAgentActiveMut: (
    agentId: AgentId,
    activeIds: AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
  ) => void;
  routeWorkflowAgentMut: (
    agentId: AgentId,
    stationOrCap: string | undefined,
    activeIds: AgentId[],
    agentsMap: Record<AgentId, AgentRuntimeState>,
    loadouts: Record<AgentId, AgentLoadout>,
    partnerTargetId?: AgentId,
    snapInstantly?: boolean,
  ) => CapabilityResolution | null;
  resolveOutboxMeta: (rooms?: readonly RoomModuleInstance[]) => {
    destinationLabel: string;
    degradedFallback: boolean;
    fallbackResolution: CapabilityResolution;
  };
  getGroupPrimarySlot: (group: StationGroup) => StationSlot;
  createDossierRelay: (opts: {
    kind: DossierRelayKind;
    label: string;
    fromAgentId: AgentId;
    toAgentId: AgentId;
    fromUV: WorldUV;
    toUV: WorldUV;
    initialProgress: number;
  }) => DossierRelayState;
}

export interface ReplayHooksForRuntime {
  onLiveEventAccepted: (event: RuntimeEvent) => void;
  onLiveGateUpdated: (gate: PendingApprovalGate | null) => void;
}

export interface ReplayHooksForSpatial {
  onLiveCameraManualMove: () => void;
  onStageChromeInsetsChanged?: () => void;
}

export interface PreparedManualRelay {
  relay: DossierRelayState;
  fromRole: RoleId;
  fallbackRes: CapabilityResolution | null;
}

export interface SpatialStepResult {
  nextAgents: Record<AgentId, AgentRuntimeState>;
  nextRipple: { u: number; v: number; ts: number } | null;
  nextRelay: DossierRelayState | null;
  landedRelay: DossierRelayState | null;
  anySpatialActive: boolean;
}

export interface RelayLandingResult {
  statePatch: Partial<WorkspaceState>;
  completedDossierRecipient: AgentId | null;
  standaloneSealedToast: string | null;
}
