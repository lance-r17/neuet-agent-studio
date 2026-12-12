import type {
  AgentId,
  McpModuleId,
  ProtocolId,
  RoleId,
  WireActorId,
} from './roles.js';

export type PreferredCollabProp =
  | 'whiteboard'
  | 'holo_table'
  | 'collab_desk'
  | 'cmd_desk'
  | 'arcade';

export type SceneIntent = 'design' | 'code' | 'audit' | 'spec' | 'briefing';

export type OutputKind = 'code_pr' | 'design_kit' | 'spec_dossier' | 'audit_verdict';

export type EventLifecycle = 'started' | 'completed';

export type ApprovalGateKind = 'pre_publish' | 'spec_signoff' | 'merge_signoff';

export type ApprovalGateDecision = 'approved' | 'revisions_requested';

export type AuditVerdict = 'PASS' | 'REVISE';

export type FactoryReplayScenarioId = `factory_issue_${number}`;

export type ScenarioPresetId =
  | 'launch_campaign'
  | 'full_stack_feature'
  | 'parallel'
  | FactoryReplayScenarioId;

export type BlockLogKind =
  | 'comms'
  | 'tool_read'
  | 'tool_edit'
  | 'command'
  | 'test_check'
  | 'verdict'
  | 'git';

export type BlockLogOutcome = 'ok' | 'warn' | 'fail';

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

export type DialogueMood = 'focus' | 'question' | 'revise' | 'approved' | 'celebrate';

export type DialogueChannel = 'co_room' | 'holo_comms';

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

export interface RuntimeProvenance {
  sourceLabel?: string;
  runRef?: string;
  externalUrl?: string;
  issueUrl?: string;
  prUrl?: string;
  engineLabel?: string;
}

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
  from?: WireActorId;
  to?: WireActorId;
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
  provenance?: RuntimeProvenance;
}

export type RuntimeEvent =
  | (RuntimeEventBase & {
      event: 'run.started';
      scenarioId?: ScenarioPresetId | (string & {});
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
      version?: string;
    })
  | (RuntimeEventBase & {
      event: 'hitl.resolved';
      gateId?: string;
      gateKind?: ApprovalGateKind;
      gate?: ApprovalGateKind | (string & {});
      decision?: ApprovalGateDecision | (string & {});
      feedback?: string;
      expectedVersion?: string;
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

export interface RuntimeSseEventRecord {
  cursor: string;
  targetId?: string;
  event: RuntimeEvent;
}
