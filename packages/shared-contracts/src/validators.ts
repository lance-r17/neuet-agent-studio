import type {
  ApprovalGateDecision,
  ApprovalGateKind,
  AuditVerdict,
  EventLifecycle,
  OutputKind,
  PreferredCollabProp,
  RuntimeEvent,
  RuntimeEventType,
  RuntimeProvenance,
  SceneIntent,
} from './events.js';
import {
  AGENT_ID_LIST,
  MCP_MODULE_ORDER,
  PROTOCOL_ORDER,
  ROLE_ORDER,
  type AgentId,
  type McpModuleId,
  type ProtocolId,
  type RoleId,
  type WireActorId,
} from './roles.js';
import type {
  PairTargetRequest,
  ResolveGateRequest,
  RuntimeCapabilities,
  RuntimeErrorCode,
  RuntimeErrorEnvelope,
  RuntimeMode,
  RuntimeReplayDescriptor,
  RuntimeReplayListResponse,
  RuntimeReplayTimelineResponse,
  RuntimeTargetCapabilities,
  RuntimeTargetItem,
  RuntimeTargetKind,
  SelectTargetRequest,
  StartRunRequest,
} from './runtime.js';

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

const RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
  'self_hosted',
  'orca_bots_readonly',
  'orca_bots_interactive',
];
const TARGET_KINDS: ReadonlyArray<RuntimeTargetKind> = ['local', 'paired'];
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
const GATE_DECISIONS: ReadonlyArray<ApprovalGateDecision> = [
  'approved',
  'revisions_requested',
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
const ERROR_CODES: ReadonlyArray<RuntimeErrorCode> = [
  'UNAUTHORIZED',
  'FORBIDDEN',
  'CAPABILITY_DENIED',
  'CONFLICT',
  'UNPROCESSABLE',
  'NOT_FOUND',
  'INVALID_CURSOR',
  'EXPIRED_CURSOR',
  'BAD_REQUEST',
  'INTERNAL',
];

const SENSITIVE_QUERY_OR_HASH_RE =
  /(?:^|[?&#;])(?:token|access_token|auth|auth_token|bearer|key|api_key|secret|pairing|pairinguri|password|pass|code|sig|signature|session|session_id|jwt)=/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLen = 512): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

function clampPlainText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function isIncluded<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

export interface ParsedRuntimeOriginUrl {
  ok: true;
  origin: string;
  protocol: 'http:' | 'https:';
  host: string;
  hostname: string;
  port: string;
  isLoopback: boolean;
}

const ORIGIN_URL_RE = /^(https?):\/\/(\[[0-9a-fA-F:]+\]|[^/?#@:\s]+)(?::(\d{1,5}))?(\/?)$/;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function isValidIpv4Hostname(hostname: string): boolean {
  const m = IPV4_RE.exec(hostname);
  if (!m) return false;
  for (let i = 1; i <= 4; i++) {
    const octet = Number(m[i]);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return false;
  }
  return true;
}

export function isLoopbackHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase();
  if (host === 'localhost' || host === '::1' || host === '[::1]') {
    return true;
  }
  if (isValidIpv4Hostname(host)) {
    return host.startsWith('127.');
  }
  return false;
}

export function parseRuntimeOriginUrl(
  raw: string,
): ParsedRuntimeOriginUrl | { ok: false; reason: string } {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'Runtime URL must be a string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Runtime URL cannot be empty.' };
  }
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    return { ok: false, reason: 'Runtime URL cannot contain whitespace or control characters.' };
  }
  if (trimmed.includes('@') || trimmed.includes('?') || trimmed.includes('#')) {
    return { ok: false, reason: 'Runtime URL must be origin-only (no credentials, query, or fragment).' };
  }
  const match = ORIGIN_URL_RE.exec(trimmed);
  if (!match) {
    return { ok: false, reason: 'Runtime URL must be an origin-only http:// or https:// URL without paths.' };
  }
  const scheme = match[1].toLowerCase();
  const protocol = `${scheme}:` as 'http:' | 'https:';
  const rawHost = match[2].toLowerCase();
  const port = match[3] ?? '';

  if (port) {
    const portNum = Number(port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return { ok: false, reason: 'Runtime URL port must be between 1 and 65535.' };
    }
  }

  if (rawHost.startsWith('[')) {
    if (rawHost !== '[::1]') {
      // Allow bracketed IPv6 hex/colons only
      if (!/^\[[0-9a-f:]+\]$/.test(rawHost)) {
        return { ok: false, reason: 'Invalid IPv6 host in runtime URL.' };
      }
    }
  } else {
    if (/^\d+\.\d+\.\d+\.\d+$/.test(rawHost)) {
      if (!isValidIpv4Hostname(rawHost)) {
        return { ok: false, reason: 'Invalid IPv4 host in runtime URL.' };
      }
    } else if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/.test(rawHost)) {
      return { ok: false, reason: 'Invalid hostname in runtime URL.' };
    }
  }

  const host = port ? `${rawHost}:${port}` : rawHost;
  const origin = `${protocol}//${host}`;
  return {
    ok: true,
    origin,
    protocol,
    host,
    hostname: rawHost,
    port,
    isLoopback: isLoopbackHostname(rawHost),
  };
}

export function isSafeBrowserRuntimeOrigin(
  raw: string,
): { ok: true; origin: string; isLoopback: boolean } | { ok: false; reason: string } {
  const parsed = parseRuntimeOriginUrl(raw);
  if (!parsed.ok) return parsed;
  if (parsed.protocol === 'http:' && !parsed.isLoopback) {
    return {
      ok: false,
      reason: 'Non-loopback runtime endpoints must use https://.',
    };
  }
  return {
    ok: true,
    origin: parsed.origin,
    isLoopback: parsed.isLoopback,
  };
}

export function normalizeSafeOutboundUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) return undefined;
  const lower = trimmed.toLowerCase();
  if (!lower.startsWith('https://')) return undefined;

  const afterScheme = trimmed.slice('https://'.length);
  const slashIdx = afterScheme.indexOf('/');
  const qIdx = afterScheme.indexOf('?');
  const hashIdx = afterScheme.indexOf('#');
  const firstDelim = [slashIdx, qIdx, hashIdx]
    .filter((i) => i >= 0)
    .reduce((min, i) => Math.min(min, i), afterScheme.length);
  const authority = afterScheme.slice(0, firstDelim);
  if (!authority || authority.includes('@')) return undefined;

  const hostOnly = authority.startsWith('[')
    ? authority.slice(0, authority.indexOf(']') + 1)
    : authority.split(':')[0];
  if (!hostOnly) return undefined;

  const remainder = afterScheme.slice(firstDelim);
  if (SENSITIVE_QUERY_OR_HASH_RE.test(remainder)) return undefined;

  return trimmed;
}

export function normalizeRuntimeProvenance(raw: unknown): RuntimeProvenance | undefined {
  if (!isRecord(raw)) return undefined;
  const sourceLabel = clampPlainText(raw.sourceLabel, 120);
  const runRef = clampPlainText(raw.runRef, 120);
  const engineLabel = clampPlainText(raw.engineLabel, 120);
  const externalUrl = normalizeSafeOutboundUrl(raw.externalUrl);
  const issueUrl = normalizeSafeOutboundUrl(raw.issueUrl);
  const prUrl = normalizeSafeOutboundUrl(raw.prUrl);

  if (!sourceLabel && !runRef && !engineLabel && !externalUrl && !issueUrl && !prUrl) {
    return undefined;
  }

  const out: RuntimeProvenance = {};
  if (sourceLabel) out.sourceLabel = sourceLabel;
  if (runRef) out.runRef = runRef;
  if (engineLabel) out.engineLabel = engineLabel;
  if (externalUrl) out.externalUrl = externalUrl;
  if (issueUrl) out.issueUrl = issueUrl;
  if (prUrl) out.prUrl = prUrl;
  return out;
}

export function isValidDecimalCursor(value: unknown): value is string {
  return typeof value === 'string' && /^\d+$/.test(value) && value.length <= 64;
}

function trimLeadingZeros(digits: string): string {
  const stripped = digits.replace(/^0+/, '');
  return stripped.length > 0 ? stripped : '0';
}

export function compareDecimalCursors(a: string, b: string): -1 | 0 | 1 {
  const na = trimLeadingZeros(a);
  const nb = trimLeadingZeros(b);
  if (na.length !== nb.length) {
    return na.length < nb.length ? -1 : 1;
  }
  if (na === nb) return 0;
  return na < nb ? -1 : 1;
}

function validateTargetItem(raw: unknown): ValidationResult<RuntimeTargetItem> {
  if (!isRecord(raw)) return { ok: false, reason: 'Target item must be an object.' };
  if ('pairingUri' in raw) {
    return { ok: false, reason: 'Target items must never expose pairingUri.' };
  }
  if (!isNonEmptyString(raw.id, 128)) {
    return { ok: false, reason: 'Target item missing valid id.' };
  }
  if (!isNonEmptyString(raw.label, 160)) {
    return { ok: false, reason: 'Target item missing valid label.' };
  }
  if (!isIncluded(TARGET_KINDS, raw.kind)) {
    return { ok: false, reason: 'Target item has invalid kind.' };
  }
  if (typeof raw.reachable !== 'boolean') {
    return { ok: false, reason: 'Target item reachable must be boolean.' };
  }
  return {
    ok: true,
    value: {
      id: raw.id.trim(),
      label: raw.label.trim(),
      kind: raw.kind,
      reachable: raw.reachable,
    },
  };
}

export function validateTargetCapabilities(
  raw: unknown,
): ValidationResult<RuntimeTargetCapabilities> {
  if (!isRecord(raw)) return { ok: false, reason: 'targets must be an object.' };
  if ('pairingUri' in raw) {
    return { ok: false, reason: 'targets must never contain pairingUri.' };
  }
  if (typeof raw.supportsPairing !== 'boolean') {
    return { ok: false, reason: 'targets.supportsPairing must be boolean.' };
  }
  if (!isNonEmptyString(raw.activeTargetId, 128)) {
    return { ok: false, reason: 'targets.activeTargetId must be a non-empty string.' };
  }
  if (!isNonEmptyString(raw.activeTargetLabel, 160)) {
    return { ok: false, reason: 'targets.activeTargetLabel must be a non-empty string.' };
  }
  if (!Array.isArray(raw.items)) {
    return { ok: false, reason: 'targets.items must be an array.' };
  }
  const items: RuntimeTargetItem[] = [];
  for (const entry of raw.items) {
    const res = validateTargetItem(entry);
    if (!res.ok) return res;
    items.push(res.value);
  }
  const pairingSchemeHint = clampPlainText(raw.pairingSchemeHint, 120);
  return {
    ok: true,
    value: {
      supportsPairing: raw.supportsPairing,
      activeTargetId: raw.activeTargetId.trim(),
      activeTargetLabel: raw.activeTargetLabel.trim(),
      items,
      ...(pairingSchemeHint ? { pairingSchemeHint } : {}),
    },
  };
}

export function validateRuntimeCapabilities(
  raw: unknown,
): ValidationResult<RuntimeCapabilities> {
  if (!isRecord(raw)) {
    return { ok: false, reason: 'Capabilities payload must be an object.' };
  }
  if (!isIncluded(RUNTIME_MODES, raw.mode)) {
    return { ok: false, reason: 'Invalid or missing capabilities.mode.' };
  }
  if (
    typeof raw.canStartRuns !== 'boolean' ||
    typeof raw.canResolveGates !== 'boolean' ||
    typeof raw.supportsLiveStream !== 'boolean' ||
    typeof raw.hasHistoricalReplays !== 'boolean'
  ) {
    return { ok: false, reason: 'Capabilities boolean flags must all be present and boolean.' };
  }

  let targets: RuntimeTargetCapabilities | undefined;
  if (raw.targets !== undefined) {
    const targetsRes = validateTargetCapabilities(raw.targets);
    if (!targetsRes.ok) return targetsRes;
    targets = targetsRes.value;
  }

  let degradedSources: string[] | undefined;
  if (raw.degradedSources !== undefined) {
    if (!Array.isArray(raw.degradedSources)) {
      return { ok: false, reason: 'capabilities.degradedSources must be a string array.' };
    }
    degradedSources = [];
    for (const s of raw.degradedSources) {
      const clean = clampPlainText(s, 120);
      if (!clean) {
        return { ok: false, reason: 'capabilities.degradedSources contains invalid item.' };
      }
      degradedSources.push(clean);
    }
  }

  const readOnlyReason = clampPlainText(raw.readOnlyReason, 280);
  return {
    ok: true,
    value: {
      mode: raw.mode,
      canStartRuns: raw.canStartRuns,
      canResolveGates: raw.canResolveGates,
      supportsLiveStream: raw.supportsLiveStream,
      hasHistoricalReplays: raw.hasHistoricalReplays,
      ...(readOnlyReason ? { readOnlyReason } : {}),
      ...(degradedSources && degradedSources.length > 0 ? { degradedSources } : {}),
      ...(targets ? { targets } : {}),
    },
  };
}

export function validateRuntimeEvent(raw: unknown): ValidationResult<RuntimeEvent> {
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

  if (raw.event === 'qa.completed' && !isIncluded(AUDIT_VERDICTS, raw.verdict)) {
    return { ok: false, reason: 'qa.completed event requires verdict PASS | REVISE.' };
  }
  if (
    raw.event === 'task.assigned' &&
    raw.mcp !== undefined &&
    !isIncluded(MCP_MODULE_ORDER, raw.mcp as McpModuleId)
  ) {
    return { ok: false, reason: `Invalid task.assigned mcp: ${String(raw.mcp)}` };
  }
  if (
    raw.event === 'task.assigned' &&
    raw.protocol !== undefined &&
    !isIncluded(PROTOCOL_ORDER, raw.protocol as ProtocolId)
  ) {
    return { ok: false, reason: `Invalid task.assigned protocol: ${String(raw.protocol)}` };
  }

  const provenance = normalizeRuntimeProvenance(raw.provenance);
  const cloned = { ...raw } as unknown as RuntimeEvent;
  if (raw.provenance !== undefined) {
    if (provenance) {
      cloned.provenance = provenance;
    } else {
      delete cloned.provenance;
    }
  }
  if (
    cloned.event === 'hitl.requested' &&
    cloned.gateKind !== undefined &&
    !isIncluded(GATE_KINDS, cloned.gateKind)
  ) {
    return { ok: false, reason: `Invalid hitl.requested gateKind: ${String(cloned.gateKind)}` };
  }
  return { ok: true, value: cloned };
}

export function validateReplayDescriptor(
  raw: unknown,
): ValidationResult<RuntimeReplayDescriptor> {
  if (!isRecord(raw)) return { ok: false, reason: 'Replay descriptor must be an object.' };
  if (!isNonEmptyString(raw.id, 160)) return { ok: false, reason: 'Replay descriptor missing id.' };
  if (!isNonEmptyString(raw.title, 200)) return { ok: false, reason: 'Replay descriptor missing title.' };

  const out: RuntimeReplayDescriptor = {
    id: raw.id.trim(),
    title: raw.title.trim(),
  };
  const subtitle = clampPlainText(raw.subtitle, 240);
  if (subtitle) out.subtitle = subtitle;
  const sourceLabel = clampPlainText(raw.sourceLabel, 120);
  if (sourceLabel) out.sourceLabel = sourceLabel;
  const targetId = clampPlainText(raw.targetId, 128);
  if (targetId) out.targetId = targetId;
  const runId = clampPlainText(raw.runId, 160);
  if (runId) out.runId = runId;
  if (typeof raw.issue === 'number' && Number.isInteger(raw.issue) && raw.issue > 0) {
    out.issue = raw.issue;
  }
  const startedAt = clampPlainText(raw.startedAt, 64);
  if (startedAt) out.startedAt = startedAt;
  const endedAt = clampPlainText(raw.endedAt, 64);
  if (endedAt) out.endedAt = endedAt;
  if (typeof raw.eventCount === 'number' && Number.isInteger(raw.eventCount) && raw.eventCount >= 0) {
    out.eventCount = raw.eventCount;
  }
  const scenarioId = clampPlainText(raw.scenarioId, 120);
  if (scenarioId) out.scenarioId = scenarioId;
  return { ok: true, value: out };
}

export function validateReplayListResponse(
  raw: unknown,
): ValidationResult<RuntimeReplayListResponse> {
  if (!isRecord(raw) || !Array.isArray(raw.replays)) {
    return { ok: false, reason: 'Replay list response must contain replays array.' };
  }
  const replays: RuntimeReplayDescriptor[] = [];
  for (const item of raw.replays) {
    const res = validateReplayDescriptor(item);
    if (!res.ok) return res;
    replays.push(res.value);
  }
  return { ok: true, value: { replays } };
}

export function validateReplayTimelineResponse(
  raw: unknown,
): ValidationResult<RuntimeReplayTimelineResponse> {
  if (!isRecord(raw) || !Array.isArray(raw.events)) {
    return { ok: false, reason: 'Replay timeline response must contain replay and events array.' };
  }
  const descRes = validateReplayDescriptor(raw.replay);
  if (!descRes.ok) return descRes;
  const events: RuntimeEvent[] = [];
  for (const ev of raw.events) {
    const evRes = validateRuntimeEvent(ev);
    if (!evRes.ok) return evRes;
    events.push(evRes.value);
  }
  return { ok: true, value: { replay: descRes.value, events } };
}

export function validateStartRunRequest(raw: unknown): ValidationResult<StartRunRequest> {
  if (!isRecord(raw)) return { ok: false, reason: 'StartRunRequest must be a JSON object.' };
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : undefined;
  const scenarioId = clampPlainText(raw.scenarioId, 120);
  if (!prompt && !scenarioId) {
    return { ok: false, reason: 'StartRunRequest requires non-empty prompt or scenarioId.' };
  }
  if (prompt !== undefined && prompt.length > 4000) {
    return { ok: false, reason: 'StartRunRequest prompt exceeds 4000 characters.' };
  }
  if (raw.target !== undefined && raw.target !== 'squad' && !isIncluded(AGENT_ID_LIST, raw.target)) {
    return { ok: false, reason: 'StartRunRequest target must be "squad" or a canonical AgentId.' };
  }
  const correlationId = clampPlainText(raw.correlationId, 160);
  const targetId = clampPlainText(raw.targetId, 128);
  return {
    ok: true,
    value: {
      ...(prompt ? { prompt } : {}),
      ...(scenarioId ? { scenarioId } : {}),
      ...(raw.target !== undefined ? { target: raw.target as AgentId | 'squad' } : {}),
      ...(correlationId ? { correlationId } : {}),
      ...(targetId ? { targetId } : {}),
    },
  };
}

export function validateResolveGateRequest(raw: unknown): ValidationResult<ResolveGateRequest> {
  if (!isRecord(raw)) return { ok: false, reason: 'ResolveGateRequest must be a JSON object.' };
  if (!isIncluded(GATE_DECISIONS, raw.decision)) {
    return { ok: false, reason: 'ResolveGateRequest decision must be approved or revisions_requested.' };
  }
  if (!isNonEmptyString(raw.expectedVersion, 128)) {
    return { ok: false, reason: 'ResolveGateRequest requires non-empty expectedVersion.' };
  }
  const feedback = typeof raw.feedback === 'string' ? raw.feedback.trim() : undefined;
  if (raw.decision === 'revisions_requested' && (!feedback || feedback.length === 0)) {
    return { ok: false, reason: 'Revision request requires non-empty feedback.' };
  }
  if (feedback !== undefined && feedback.length > 4000) {
    return { ok: false, reason: 'ResolveGateRequest feedback exceeds 4000 characters.' };
  }
  if (raw.runId !== undefined && !isNonEmptyString(raw.runId, 160)) {
    return { ok: false, reason: 'ResolveGateRequest runId must be a non-empty string up to 160 characters.' };
  }
  if (raw.targetId !== undefined && !isNonEmptyString(raw.targetId, 128)) {
    return { ok: false, reason: 'ResolveGateRequest targetId must be a non-empty string up to 128 characters.' };
  }
  const runId = typeof raw.runId === 'string' ? raw.runId.trim() : undefined;
  const correlationId = clampPlainText(raw.correlationId, 160);
  const targetId = typeof raw.targetId === 'string' ? raw.targetId.trim() : undefined;
  return {
    ok: true,
    value: {
      decision: raw.decision,
      expectedVersion: raw.expectedVersion.trim(),
      ...(feedback ? { feedback } : {}),
      ...(runId ? { runId } : {}),
      ...(correlationId ? { correlationId } : {}),
      ...(targetId ? { targetId } : {}),
    },
  };
}

export function validatePairTargetRequest(raw: unknown): ValidationResult<PairTargetRequest> {
  if (!isRecord(raw)) return { ok: false, reason: 'PairTargetRequest must be a JSON object.' };
  if (!isNonEmptyString(raw.pairingUri, 2048)) {
    return { ok: false, reason: 'PairTargetRequest requires non-empty pairingUri.' };
  }
  const alias = clampPlainText(raw.alias, 80);
  return {
    ok: true,
    value: {
      pairingUri: raw.pairingUri.trim(),
      ...(alias ? { alias } : {}),
    },
  };
}

export function validateSelectTargetRequest(raw: unknown): ValidationResult<SelectTargetRequest> {
  if (!isRecord(raw)) return { ok: false, reason: 'SelectTargetRequest must be a JSON object.' };
  if (!isNonEmptyString(raw.targetId, 128)) {
    return { ok: false, reason: 'SelectTargetRequest requires non-empty targetId.' };
  }
  return { ok: true, value: { targetId: raw.targetId.trim() } };
}

export function validateRuntimeErrorEnvelope(
  raw: unknown,
): ValidationResult<RuntimeErrorEnvelope> {
  if (!isRecord(raw) || !isRecord(raw.error)) {
    return { ok: false, reason: 'Error envelope must have an error object.' };
  }
  const errObj = raw.error;
  const code = isIncluded(ERROR_CODES, errObj.code) ? errObj.code : 'INTERNAL';
  const message = clampPlainText(errObj.message, 500);
  if (!message) {
    return { ok: false, reason: 'Error envelope missing message.' };
  }
  const recoveryHint = clampPlainText(errObj.recoveryHint, 300);
  const currentVersion = clampPlainText(errObj.currentVersion, 128);
  const resyncRequired = typeof errObj.resyncRequired === 'boolean' ? errObj.resyncRequired : undefined;
  return {
    ok: true,
    value: {
      error: {
        code,
        message,
        ...(recoveryHint ? { recoveryHint } : {}),
        ...(currentVersion ? { currentVersion } : {}),
        ...(resyncRequired !== undefined ? { resyncRequired } : {}),
      },
    },
  };
}

export function isValidRoleId(value: unknown): value is RoleId {
  return isIncluded(ROLE_ORDER, value);
}

export function isValidAgentId(value: unknown): value is AgentId {
  return isIncluded(AGENT_ID_LIST, value);
}
