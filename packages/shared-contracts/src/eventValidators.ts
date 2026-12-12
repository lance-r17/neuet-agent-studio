import type {
  ApprovalGateDecision,
  ApprovalGateKind,
  AuditVerdict,
  DialogueChannel,
  DialogueExchange,
  DialogueLine,
  DialogueMood,
  EventLifecycle,
  OutputKind,
  PreferredCollabProp,
  RuntimeEvent,
  RuntimeEventBase,
  RuntimeEventType,
  SceneIntent,
} from './events.js';
import {
  AGENT_ID_LIST,
  MCP_MODULE_ORDER,
  PROTOCOL_ORDER,
  ROLE_ORDER,
  type AgentId,
  type WireActorId,
} from './roles.js';

export type EventValidationResult =
  | { ok: true; value: RuntimeEvent }
  | { ok: false; reason: string };

const RUNTIME_EVENT_TYPES: ReadonlyArray<RuntimeEventType> = [
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
];
const WIRE_ACTORS: ReadonlyArray<WireActorId> = [...AGENT_ID_LIST, 'owner', 'archive', 'squad'];
const OUTPUT_KINDS: ReadonlyArray<OutputKind> = [
  'code_pr',
  'design_kit',
  'spec_dossier',
  'audit_verdict',
];
const LIFECYCLES: ReadonlyArray<EventLifecycle> = ['started', 'completed'];
const GATE_KINDS: ReadonlyArray<ApprovalGateKind> = [
  'pre_publish',
  'spec_signoff',
  'merge_signoff',
];
const AUDIT_VERDICTS: ReadonlyArray<AuditVerdict> = ['PASS', 'REVISE'];
const COLLAB_PROPS: ReadonlyArray<PreferredCollabProp> = [
  'whiteboard',
  'holo_table',
  'collab_desk',
  'cmd_desk',
  'arcade',
];
const SCENE_INTENTS: ReadonlyArray<SceneIntent> = [
  'design',
  'code',
  'audit',
  'spec',
  'briefing',
];
const DIALOGUE_MOODS: ReadonlyArray<DialogueMood> = [
  'focus',
  'question',
  'revise',
  'approved',
  'celebrate',
];
const DIALOGUE_CHANNELS: ReadonlyArray<DialogueChannel> = ['co_room', 'holo_comms'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIncluded<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && list.some((item) => item === value);
}

function isNonEmptyString(value: unknown, maxLen = 512): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function optionalAgentId(value: unknown): AgentId | undefined {
  return isIncluded(AGENT_ID_LIST, value) ? value : undefined;
}

function optionalRunTarget(value: unknown): AgentId | 'squad' | undefined {
  if (value === 'squad') return 'squad';
  return isIncluded(AGENT_ID_LIST, value) ? value : undefined;
}

function optionalGateDecision(value: unknown): ApprovalGateDecision | (string & {}) | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function optionalDialogue(raw: unknown): DialogueExchange | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.lines)) return undefined;
  const lines: DialogueLine[] = [];
  for (const item of raw.lines) {
    if (!isRecord(item)) continue;
    if (
      !isIncluded(AGENT_ID_LIST, item.speakerId) ||
      typeof item.text !== 'string' ||
      !isIncluded(DIALOGUE_MOODS, item.mood) ||
      typeof item.offsetRatio !== 'number' ||
      typeof item.durationRatio !== 'number'
    ) {
      continue;
    }
    const listenerId = optionalAgentId(item.listenerId);
    const channel = isIncluded(DIALOGUE_CHANNELS, item.channel) ? item.channel : undefined;
    lines.push({
      speakerId: item.speakerId,
      ...(listenerId ? { listenerId } : {}),
      text: item.text,
      mood: item.mood,
      ...(channel ? { channel } : {}),
      offsetRatio: item.offsetRatio,
      durationRatio: item.durationRatio,
    });
  }
  return lines.length > 0 ? { lines } : undefined;
}

function buildValidatedBase(
  raw: Record<string, unknown>,
  ts: string,
  normalizeProvenance: (rawProv: unknown) => RuntimeEventBase['provenance'],
): RuntimeEventBase {
  const from = isIncluded(WIRE_ACTORS, raw.from) ? raw.from : undefined;
  const to = isIncluded(WIRE_ACTORS, raw.to) ? raw.to : undefined;
  const agentId = isIncluded(AGENT_ID_LIST, raw.agentId) ? raw.agentId : undefined;
  const role = isIncluded(ROLE_ORDER, raw.role) ? raw.role : undefined;
  const lifecycle = isIncluded(LIFECYCLES, raw.lifecycle) ? raw.lifecycle : undefined;
  const outputKind = isIncluded(OUTPUT_KINDS, raw.outputKind) ? raw.outputKind : undefined;
  const priorOutputKind = isIncluded(OUTPUT_KINDS, raw.priorOutputKind)
    ? raw.priorOutputKind
    : undefined;
  const requiredProp = isIncluded(COLLAB_PROPS, raw.requiredProp) ? raw.requiredProp : undefined;
  const intentHint = isIncluded(SCENE_INTENTS, raw.intentHint) ? raw.intentHint : undefined;
  const provenance = raw.provenance !== undefined ? normalizeProvenance(raw.provenance) : undefined;
  const dialogue = raw.dialogue !== undefined ? optionalDialogue(raw.dialogue) : undefined;

  const eventId = optionalString(raw.eventId);
  const startedAt = optionalString(raw.startedAt);
  const endedAt = optionalString(raw.endedAt);
  const durationMs = optionalNumber(raw.durationMs);
  const runId = optionalString(raw.runId);
  const issue = optionalNumber(raw.issue);
  const title = optionalString(raw.title);
  const summary = optionalString(raw.summary);
  const station = optionalString(raw.station);
  const pr = optionalNumber(raw.pr);
  const branch = optionalString(raw.branch);
  const commit = optionalString(raw.commit);
  const fuzzIntent = optionalBoolean(raw.fuzzIntent);

  return {
    ts,
    ...(eventId !== undefined ? { eventId } : {}),
    ...(lifecycle !== undefined ? { lifecycle } : {}),
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(endedAt !== undefined ? { endedAt } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(runId !== undefined ? { runId } : {}),
    ...(issue !== undefined ? { issue } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(summary !== undefined ? { summary } : {}),
    ...(from !== undefined ? { from } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(agentId !== undefined ? { agentId } : {}),
    ...(role !== undefined ? { role } : {}),
    ...(station !== undefined ? { station } : {}),
    ...(pr !== undefined ? { pr } : {}),
    ...(branch !== undefined ? { branch } : {}),
    ...(commit !== undefined ? { commit } : {}),
    ...(outputKind !== undefined ? { outputKind } : {}),
    ...(priorOutputKind !== undefined ? { priorOutputKind } : {}),
    ...(requiredProp !== undefined ? { requiredProp } : {}),
    ...(intentHint !== undefined ? { intentHint } : {}),
    ...(fuzzIntent !== undefined ? { fuzzIntent } : {}),
    ...(dialogue !== undefined ? { dialogue } : {}),
    ...(provenance !== undefined ? { provenance } : {}),
  };
}

export function validateRuntimeEventWithProvenance(
  raw: unknown,
  normalizeProvenance: (rawProv: unknown) => RuntimeEventBase['provenance'],
): EventValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, reason: 'RuntimeEvent must be an object.' };
  }
  if (!isIncluded(RUNTIME_EVENT_TYPES, raw.event)) {
    return { ok: false, reason: `Unknown RuntimeEvent type: ${String(raw.event)}` };
  }
  if (!isNonEmptyString(raw.ts, 64)) {
    return { ok: false, reason: 'RuntimeEvent missing valid ts string.' };
  }
  if (raw.from !== undefined && !isIncluded(WIRE_ACTORS, raw.from)) {
    return { ok: false, reason: `Invalid RuntimeEvent from actor: ${String(raw.from)}` };
  }
  if (raw.to !== undefined && !isIncluded(WIRE_ACTORS, raw.to)) {
    return { ok: false, reason: `Invalid RuntimeEvent to actor: ${String(raw.to)}` };
  }
  if (raw.agentId !== undefined && !isIncluded(AGENT_ID_LIST, raw.agentId)) {
    return { ok: false, reason: `Invalid RuntimeEvent agentId: ${String(raw.agentId)}` };
  }
  if (raw.role !== undefined && !isIncluded(ROLE_ORDER, raw.role)) {
    return { ok: false, reason: `Invalid RuntimeEvent role: ${String(raw.role)}` };
  }
  if (raw.lifecycle !== undefined && !isIncluded(LIFECYCLES, raw.lifecycle)) {
    return { ok: false, reason: `Invalid RuntimeEvent lifecycle: ${String(raw.lifecycle)}` };
  }
  if (raw.outputKind !== undefined && !isIncluded(OUTPUT_KINDS, raw.outputKind)) {
    return { ok: false, reason: `Invalid RuntimeEvent outputKind: ${String(raw.outputKind)}` };
  }
  if (raw.priorOutputKind !== undefined && !isIncluded(OUTPUT_KINDS, raw.priorOutputKind)) {
    return { ok: false, reason: `Invalid RuntimeEvent priorOutputKind: ${String(raw.priorOutputKind)}` };
  }
  if (raw.requiredProp !== undefined && !isIncluded(COLLAB_PROPS, raw.requiredProp)) {
    return { ok: false, reason: `Invalid RuntimeEvent requiredProp: ${String(raw.requiredProp)}` };
  }
  if (raw.intentHint !== undefined && !isIncluded(SCENE_INTENTS, raw.intentHint)) {
    return { ok: false, reason: `Invalid RuntimeEvent intentHint: ${String(raw.intentHint)}` };
  }

  const base = buildValidatedBase(raw, raw.ts, normalizeProvenance);

  switch (raw.event) {
    case 'run.started': {
      const scenarioId = optionalString(raw.scenarioId);
      const prompt = optionalString(raw.prompt);
      const target = optionalRunTarget(raw.target);
      return {
        ok: true,
        value: {
          ...base,
          event: 'run.started',
          ...(scenarioId !== undefined ? { scenarioId } : {}),
          ...(prompt !== undefined ? { prompt } : {}),
          ...(target !== undefined ? { target } : {}),
        },
      };
    }
    case 'task.assigned': {
      let mcp: (typeof MCP_MODULE_ORDER)[number] | undefined;
      if (raw.mcp !== undefined) {
        if (!isIncluded(MCP_MODULE_ORDER, raw.mcp)) {
          return { ok: false, reason: `Invalid task.assigned mcp: ${String(raw.mcp)}` };
        }
        mcp = raw.mcp;
      }
      let protocol: (typeof PROTOCOL_ORDER)[number] | undefined;
      if (raw.protocol !== undefined) {
        if (!isIncluded(PROTOCOL_ORDER, raw.protocol)) {
          return { ok: false, reason: `Invalid task.assigned protocol: ${String(raw.protocol)}` };
        }
        protocol = raw.protocol;
      }
      return {
        ok: true,
        value: {
          ...base,
          event: 'task.assigned',
          ...(mcp !== undefined ? { mcp } : {}),
          ...(protocol !== undefined ? { protocol } : {}),
        },
      };
    }
    case 'tool.invoked': {
      const mcp = isIncluded(MCP_MODULE_ORDER, raw.mcp) ? raw.mcp : undefined;
      const tool = optionalString(raw.tool);
      return {
        ok: true,
        value: {
          ...base,
          event: 'tool.invoked',
          ...(mcp !== undefined ? { mcp } : {}),
          ...(tool !== undefined ? { tool } : {}),
        },
      };
    }
    case 'dossier.relayed': {
      const dossierKind = optionalString(raw.dossierKind);
      const approvalPrompts = optionalNumber(raw.approvalPrompts);
      const delivered = optionalBoolean(raw.delivered);
      return {
        ok: true,
        value: {
          ...base,
          event: 'dossier.relayed',
          ...(dossierKind !== undefined ? { dossierKind } : {}),
          ...(approvalPrompts !== undefined ? { approvalPrompts } : {}),
          ...(delivered !== undefined ? { delivered } : {}),
        },
      };
    }
    case 'qa.completed': {
      if (!isIncluded(AUDIT_VERDICTS, raw.verdict)) {
        return { ok: false, reason: 'qa.completed event requires verdict PASS | REVISE.' };
      }
      const auditEngine = optionalString(raw.auditEngine);
      const targetAgentId = optionalAgentId(raw.targetAgentId);
      return {
        ok: true,
        value: {
          ...base,
          event: 'qa.completed',
          verdict: raw.verdict,
          ...(auditEngine !== undefined ? { auditEngine } : {}),
          ...(targetAgentId !== undefined ? { targetAgentId } : {}),
        },
      };
    }
    case 'hitl.requested': {
      let gateKind: ApprovalGateKind | undefined;
      if (raw.gateKind !== undefined) {
        if (!isIncluded(GATE_KINDS, raw.gateKind)) {
          return { ok: false, reason: `Invalid hitl.requested gateKind: ${String(raw.gateKind)}` };
        }
        gateKind = raw.gateKind;
      }
      const gateId = optionalString(raw.gateId);
      const gate = optionalString(raw.gate);
      const draftMarkdown = optionalString(raw.draftMarkdown);
      const qaVerified = optionalBoolean(raw.qaVerified);
      const revisionCount = optionalNumber(raw.revisionCount);
      const interactiveGate = optionalBoolean(raw.interactiveGate);
      const version = optionalString(raw.version);
      return {
        ok: true,
        value: {
          ...base,
          event: 'hitl.requested',
          ...(gateId !== undefined ? { gateId } : {}),
          ...(gateKind !== undefined ? { gateKind } : {}),
          ...(gate !== undefined ? { gate } : {}),
          ...(draftMarkdown !== undefined ? { draftMarkdown } : {}),
          ...(qaVerified !== undefined ? { qaVerified } : {}),
          ...(revisionCount !== undefined ? { revisionCount } : {}),
          ...(interactiveGate !== undefined ? { interactiveGate } : {}),
          ...(version !== undefined ? { version } : {}),
        },
      };
    }
    case 'hitl.resolved': {
      const gateId = optionalString(raw.gateId);
      const gateKind = isIncluded(GATE_KINDS, raw.gateKind) ? raw.gateKind : undefined;
      const gate = optionalString(raw.gate);
      const decision = optionalGateDecision(raw.decision);
      const feedback = optionalString(raw.feedback);
      const expectedVersion = optionalString(raw.expectedVersion);
      return {
        ok: true,
        value: {
          ...base,
          event: 'hitl.resolved',
          ...(gateId !== undefined ? { gateId } : {}),
          ...(gateKind !== undefined ? { gateKind } : {}),
          ...(gate !== undefined ? { gate } : {}),
          ...(decision !== undefined ? { decision } : {}),
          ...(feedback !== undefined ? { feedback } : {}),
          ...(expectedVersion !== undefined ? { expectedVersion } : {}),
        },
      };
    }
    case 'output.archived': {
      const outputId = optionalString(raw.outputId);
      const outputNumber = optionalNumber(raw.outputNumber);
      const outputTitle = optionalString(raw.outputTitle);
      const markdownBody = optionalString(raw.markdownBody);
      const qaVerified = optionalBoolean(raw.qaVerified);
      const destinationLabel = optionalString(raw.destinationLabel);
      const degradedFallback = optionalBoolean(raw.degradedFallback);
      const mergeCommit = optionalString(raw.mergeCommit);
      const fieldReport = optionalString(raw.fieldReport);
      const fieldReportPath = optionalString(raw.fieldReportPath);
      const backfillIssue = optionalNumber(raw.backfillIssue);
      return {
        ok: true,
        value: {
          ...base,
          event: 'output.archived',
          ...(outputId !== undefined ? { outputId } : {}),
          ...(outputNumber !== undefined ? { outputNumber } : {}),
          ...(outputTitle !== undefined ? { outputTitle } : {}),
          ...(markdownBody !== undefined ? { markdownBody } : {}),
          ...(qaVerified !== undefined ? { qaVerified } : {}),
          ...(destinationLabel !== undefined ? { destinationLabel } : {}),
          ...(degradedFallback !== undefined ? { degradedFallback } : {}),
          ...(mergeCommit !== undefined ? { mergeCommit } : {}),
          ...(fieldReport !== undefined ? { fieldReport } : {}),
          ...(fieldReportPath !== undefined ? { fieldReportPath } : {}),
          ...(backfillIssue !== undefined ? { backfillIssue } : {}),
        },
      };
    }
  }
}
