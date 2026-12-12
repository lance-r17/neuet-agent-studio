import type {
  ApprovalGateDecision,
  RuntimeEvent,
  RuntimeSseEventRecord,
  ScenarioPresetId,
} from './events.js';
import type { AgentId, AgentLoadout } from './roles.js';

export type RuntimeMode = 'self_hosted' | 'orca_bots_readonly' | 'orca_bots_interactive';

export type RuntimeTargetKind = 'local' | 'paired';

export interface RuntimeTargetItem {
  id: string;
  label: string;
  kind: RuntimeTargetKind;
  reachable: boolean;
}

export interface RuntimeTargetCapabilities {
  supportsPairing: boolean;
  activeTargetId: string;
  activeTargetLabel: string;
  items: RuntimeTargetItem[];
  pairingSchemeHint?: string;
}

export interface RuntimeCapabilities {
  mode: RuntimeMode;
  canStartRuns: boolean;
  canResolveGates: boolean;
  supportsLiveStream: boolean;
  hasHistoricalReplays: boolean;
  readOnlyReason?: string;
  degradedSources?: string[];
  targets?: RuntimeTargetCapabilities;
}

export const FAIL_CLOSED_RUNTIME_CAPABILITIES: RuntimeCapabilities = {
  mode: 'orca_bots_readonly',
  canStartRuns: false,
  canResolveGates: false,
  supportsLiveStream: false,
  hasHistoricalReplays: false,
  readOnlyReason: 'Runtime disconnected; connect to inspect live capabilities.',
};

export interface RuntimeReplayDescriptor {
  id: string;
  title: string;
  subtitle?: string;
  sourceLabel?: string;
  targetId?: string;
  runId?: string;
  issue?: number;
  startedAt?: string;
  endedAt?: string;
  eventCount?: number;
  scenarioId?: string;
}

export interface RuntimeReplayListResponse {
  replays: RuntimeReplayDescriptor[];
}

export interface RuntimeReplayTimelineResponse {
  replay: RuntimeReplayDescriptor;
  events: RuntimeEvent[];
}

export interface StartRunRequest {
  prompt?: string;
  scenarioId?: ScenarioPresetId | (string & {});
  target?: AgentId | 'squad';
  correlationId?: string;
  targetId?: string;
}

export interface ResolveGateRequest {
  decision: ApprovalGateDecision;
  feedback?: string;
  expectedVersion: string;
  runId?: string;
  correlationId?: string;
  targetId?: string;
}

export interface MutationAcceptedResponse {
  accepted: true;
  runId?: string;
  gateId?: string;
  correlationId?: string;
  message?: string;
}

export interface PairTargetRequest {
  pairingUri: string;
  alias?: string;
}

export interface SelectTargetRequest {
  targetId: string;
}

export interface TargetMutationResponse {
  ok: true;
  activeTargetId: string;
  targets: RuntimeTargetCapabilities;
}

export type RuntimeErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CAPABILITY_DENIED'
  | 'CONFLICT'
  | 'UNPROCESSABLE'
  | 'NOT_FOUND'
  | 'INVALID_CURSOR'
  | 'EXPIRED_CURSOR'
  | 'BAD_REQUEST'
  | 'INTERNAL';

export interface RuntimeErrorEnvelope {
  error: {
    code: RuntimeErrorCode;
    message: string;
    recoveryHint?: string;
    currentVersion?: string;
    resyncRequired?: boolean;
  };
}

export type RuntimeEventListener = (event: RuntimeEvent) => void;

export interface RuntimeRunRequest {
  scenarioId?: ScenarioPresetId;
  prompt?: string;
  target?: AgentId | 'squad';
  activeAgentIds?: readonly AgentId[];
  agentLoadouts?: Readonly<Record<AgentId, AgentLoadout>>;
  nextOutputNumber?: number;
  degradedOutboxFallback?: boolean;
  outboxDestinationLabel?: string;
  correlationId?: string;
  targetId?: string;
}

export interface ApprovalGateResolution {
  gateId: string;
  runId?: string;
  decision: ApprovalGateDecision;
  feedback?: string;
  expectedVersion?: string;
  correlationId?: string;
  targetId?: string;
}

export interface AgentRuntimeAdapter {
  readonly mode: 'mock' | 'live_sse';
  subscribe(listener: RuntimeEventListener): () => void;
  startRun(request: RuntimeRunRequest): string | Promise<string | MutationAcceptedResponse>;
  resolveApprovalGate(
    resolution: ApprovalGateResolution,
  ): void | Promise<void | MutationAcceptedResponse>;
  advanceByMs?(dtMs: number): boolean;
  flushNextStep?(): boolean;
  dispose(): void;
}

export type RuntimeEventUnsubscribe = () => void;

export interface RuntimeEventSubscribeOptions {
  lastEventId?: string | null;
  targetId?: string | null;
  onEvent: (record: RuntimeSseEventRecord) => void;
  onClose?: (reason?: string) => void;
}

export interface RuntimeBackendProvider {
  getCapabilities(): Promise<RuntimeCapabilities> | RuntimeCapabilities;
  subscribeEvents(
    opts: RuntimeEventSubscribeOptions,
  ): Promise<RuntimeEventUnsubscribe> | RuntimeEventUnsubscribe;
  listReplays(): Promise<RuntimeReplayListResponse> | RuntimeReplayListResponse;
  getReplay(replayId: string): Promise<RuntimeReplayTimelineResponse | null> | RuntimeReplayTimelineResponse | null;
  startRun(req: StartRunRequest): Promise<MutationAcceptedResponse>;
  resolveGate(gateId: string, req: ResolveGateRequest): Promise<MutationAcceptedResponse>;
  pairTarget?(req: PairTargetRequest): Promise<TargetMutationResponse>;
  selectTarget?(req: SelectTargetRequest): Promise<TargetMutationResponse>;
  removeTarget?(targetId: string): Promise<TargetMutationResponse>;
  dispose?(): Promise<void> | void;
}
