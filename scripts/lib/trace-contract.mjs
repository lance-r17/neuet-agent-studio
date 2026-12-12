export const FACTORY_AGENT_SET = new Set(['ara', 'miro', 'zoe', 'kai', 'leo']);

export const HISTORICAL_ACTOR_SET = new Set([
  'ara',
  'miro',
  'zoe',
  'kai',
  'leo',
  'owner',
  'archive',
  'squad',
  'host',
  'fallback-auditor',
]);

export const CANONICAL_ROLE_SET = new Set([
  'orchestrator',
  'strategist',
  'creator',
  'builder',
  'auditor',
]);

export const CANONICAL_EVENT_SET = new Set([
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
]);

export const CANONICAL_STATION_SET = new Set([
  'command',
  'workstation',
  'pitch_board',
  'roundtable',
  'deep_focus',
  'fuzz_rig',
  'outbox',
  'compaction_lounge',
  'qa_review',
]);

export const LEGACY_STATION_SET = new Set([
  ...CANONICAL_STATION_SET,
  'cmd',
  'holo',
  'board',
  'desk',
]);

export const CANONICAL_GATE_SET = new Set([
  'spec_signoff',
  'merge_signoff',
  'pre_publish',
  'engine_fallback',
]);

export const LEGACY_GATE_SET = new Set([
  ...CANONICAL_GATE_SET,
  'spec_gate',
  'auditor_quota_fallback',
  'hardware_telemetry',
]);

export const VALID_VERDICT_SET = new Set(['PASS', 'REVISE']);

export const CANONICAL_DECISION_SET = new Set([
  'approved',
  'revisions_requested',
  'rejected',
  'cancelled',
  'fallback_approved',
  'approved_fallback',
  'defer',
]);

export const STRICT_BOOLEAN_KEYS = new Set([
  'qaVerified',
  'interactiveGate',
  'delivered',
  'degradedFallback',
]);

export const VALID_SIM_STATUS_SET = new Set(['accepted', 'superseded', 'rejected']);

export const CANONICAL_MCP_SET = new Set([
  'mcp_comms',
  'mcp_memory',
  'mcp_sandbox',
  'mcp_api',
  'mcp_search',
  'mcp_brand',
  'mcp_redteam',
  'mcp_stylus_bridge',
]);

export const CANONICAL_PROTOCOL_SET = new Set([
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',
]);

export const ACTOR_BEARING_KEYS = [
  'from',
  'to',
  'agentId',
  'targetAgentId',
  'target',
  'auditorId',
  'authorId',
  'fromAgentId',
  'toAgentId',
];

export const STRICT_BASE_KEYS = new Set([
  'ts',
  'issue',
  'event',
  'from',
  'to',
  'role',
  'station',
  'summary',
  'title',
  'runId',
  'agentId',
  'pr',
  'branch',
  'commit',
  'revision',
  'eventId',
  'lifecycle',
  'startedAt',
  'endedAt',
  'durationMs',
]);

export const STRICT_EVENT_EXTRA_KEYS = {
  'run.started': new Set(['scenarioId', 'prompt', 'target']),
  'task.assigned': new Set(['mcp', 'protocol']),
  'tool.invoked': new Set(['mcp', 'tool']),
  'dossier.relayed': new Set(['dossierKind', 'approvalPrompts', 'delivered', 'evidenceBranch']),
  'qa.completed': new Set(['verdict', 'auditEngine', 'targetAgentId']),
  'hitl.requested': new Set([
    'gate',
    'gateKind',
    'gateId',
    'qaVerified',
    'interactiveGate',
    'draftMarkdown',
    'revisionCount',
  ]),
  'hitl.resolved': new Set(['gate', 'gateKind', 'gateId', 'decision', 'feedback']),
  'output.archived': new Set([
    'pr',
    'fieldReport',
    'mergeCommit',
    'backfillIssue',
    'outputId',
    'outputNumber',
    'outputTitle',
    'markdownBody',
    'qaVerified',
    'destinationLabel',
    'degradedFallback',
  ]),
};

export const SIM_ID_RE = /^SIM-\d{4,}$/;
export const FIELD_REPORT_PATH_RE = /^docs\/factory\/field-reports\/\d{4}-[a-z0-9-]+\.md$/;

export const SIM_REQUIRED_STRINGS = [
  'rootCauseId',
  'scope',
  'change',
  'rationale',
  'predictedEffect',
  'observedOutcome',
  'providerModel',
];

export const SIM_ALLOWED_KEYS = new Set([
  'id',
  'ts',
  ...SIM_REQUIRED_STRINGS,
  'status',
  'issue',
  'pr',
  'fieldReport',
  'evidence',
  'supersedes',
  'predictionType',
]);

export const TRACE_PROSE_EXCEPTIONS = [
  {
    id: 'trace-sync-script',
    term: 'bot',
    pattern: /(?:(?:\.\/)?scripts\/)?sync-nas-bots\.sh\b/g,
    reason: 'Exact repository script filename.',
  },
  {
    id: 'trace-bot-home-path',
    term: 'bot',
    pattern: /~\/\.orca\/bots(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact Orca host bot storage path.',
  },
  {
    id: 'trace-repo-bots-dir',
    term: 'bot',
    pattern: /docs\/factory\/bots(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact repository directory path for Role adapter charters.',
  },
  {
    id: 'trace-orca-bot-cli',
    term: 'bot',
    pattern: /\borca\s+bot\b/g,
    reason: 'Exact Orca host bot CLI subcommand prefix.',
  },
  {
    id: 'trace-bot-role-addr',
    term: 'bot',
    pattern: /\bbot:(?:NAS\s+[A-Za-z]+\s+\([A-Za-z]+\)|[A-Za-z0-9_.-]+)/g,
    reason: 'Exact Orca orchestration --to bot selector.',
  },
  {
    id: 'trace-github-actions-bot',
    term: 'bot',
    pattern: /\bgithub-actions\[bot\]/g,
    reason: 'Exact GitHub Actions commit author identifier.',
  },
  {
    id: 'trace-pnpm-build',
    term: 'build',
    pattern: /\bpnpm\s+build\b/g,
    reason: 'Exact pnpm build script command.',
  },
  {
    id: 'trace-check-host',
    term: 'build',
    pattern: /\bverify-and-build\b/g,
    reason: 'Exact GitHub Actions job name.',
  },
];

export const SIM_LEDGER_PROSE_EXCEPTIONS = [
  ...TRACE_PROSE_EXCEPTIONS,
  {
    id: 'sim-desktop-build-panel',
    term: 'build',
    pattern: /\bdesktop-build-panel\b/g,
    reason: 'Exact existing desktop panel DOM/CSS identifier.',
  },
  {
    id: 'sim-data-agent-bubble',
    term: 'bubble',
    pattern: /\[data-agent-bubble\]/g,
    reason: 'Exact existing IsoCanvas DOM data attribute selector.',
  },
];

/**
 * Recursively collects 100% of string values and object keys across a strict canonical trace row.
 * @param {unknown} value
 * @param {string} [fieldPath]
 * @param {Array<{ field: string; text: string }>} [out]
 * @returns {Array<{ field: string; text: string }>}
 */
export function collectStrictTraceStringsAndKeys(value, fieldPath = '', out = []) {
  if (typeof value === 'string') {
    if (value.trim()) {
      out.push({ field: fieldPath || 'row', text: value });
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      collectStrictTraceStringsAndKeys(value[i], `${fieldPath}[${i}]`, out);
    }
    return out;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const nextPath = fieldPath ? `${fieldPath}.${key}` : key;
      out.push({ field: `${nextPath} (key)`, text: key });
      collectStrictTraceStringsAndKeys(child, nextPath, out);
    }
  }
  return out;
}
