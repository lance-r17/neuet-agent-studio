#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyCiDiff } from './lib/ci-diff-classifier.mjs';
import { createGlossaryMatcher } from './lib/glossary-guard.mjs';
import { FROZEN_TRACE_MANIFEST } from './lib/trace-manifest.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

const FACTORY_AGENT_SET = new Set(['ara', 'miro', 'zoe', 'kai', 'leo']);
const HISTORICAL_ACTOR_SET = new Set([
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

const CANONICAL_ROLE_SET = new Set([
  'orchestrator',
  'strategist',
  'creator',
  'builder',
  'auditor',
]);

const CANONICAL_EVENT_SET = new Set([
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
]);

const CANONICAL_STATION_SET = new Set([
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

const LEGACY_STATION_SET = new Set([
  ...CANONICAL_STATION_SET,
  'cmd',
  'holo',
  'board',
  'desk',
]);

const CANONICAL_GATE_SET = new Set([
  'spec_signoff',
  'merge_signoff',
  'pre_publish',
  'engine_fallback',
]);

const LEGACY_GATE_SET = new Set([
  ...CANONICAL_GATE_SET,
  'spec_gate',
  'auditor_quota_fallback',
  'hardware_telemetry',
]);

const VALID_VERDICT_SET = new Set(['PASS', 'REVISE']);
const CANONICAL_DECISION_SET = new Set([
  'approved',
  'revisions_requested',
  'rejected',
  'cancelled',
  'fallback_approved',
  'approved_fallback',
  'defer',
]);
const STRICT_BOOLEAN_KEYS = new Set([
  'qaVerified',
  'interactiveGate',
  'delivered',
  'degradedFallback',
]);
const VALID_SIM_STATUS_SET = new Set(['accepted', 'superseded', 'rejected']);
const CANONICAL_MCP_SET = new Set([
  'mcp_comms',
  'mcp_memory',
  'mcp_sandbox',
  'mcp_api',
  'mcp_search',
  'mcp_brand',
  'mcp_redteam',
  'mcp_stylus_bridge',
]);
const CANONICAL_PROTOCOL_SET = new Set([
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',
]);
const ACTOR_BEARING_KEYS = [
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

const STRICT_BASE_KEYS = new Set([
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
]);

const STRICT_EVENT_EXTRA_KEYS = {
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

const STRICT_ISO_UTC_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;
const SIM_ID_RE = /^SIM-\d{4,}$/;
const FIELD_REPORT_PATH_RE = /^docs\/factory\/field-reports\/\d{4}-[a-z0-9-]+\.md$/;

const SIM_REQUIRED_STRINGS = [
  'rootCauseId',
  'scope',
  'change',
  'rationale',
  'predictedEffect',
  'observedOutcome',
  'providerModel',
];

const SIM_ALLOWED_KEYS = new Set([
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

const HOST_BOT_ROSTER = [
  { roleKey: 'ara-orchestrator', botName: 'NAS Orchestrator (Ara)' },
  { roleKey: 'miro-strategist', botName: 'NAS Strategist (Miro)' },
  { roleKey: 'zoe-creator', botName: 'NAS Creator (Zoe)' },
  { roleKey: 'kai-builder', botName: 'NAS Builder (Kai)' },
  { roleKey: 'leo-auditor', botName: 'NAS Auditor (Leo)' },
];

const MANAGED_SKILL_NAMES = ['nas-factory-protocol', 'audit-checks'];

const TRACE_PROSE_EXCEPTIONS = [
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

/**
 * Recursively collects 100% of string values and object keys across a strict canonical trace row.
 * Zero keys or values are skipped; single-source glossary-guard.mjs disambiguates reciprocal Station <-> Prop usage.
 * @param {unknown} value
 * @param {string} [fieldPath]
 * @param {Array<{ field: string; text: string }>} [out]
 * @returns {Array<{ field: string; text: string }>}
 */
function collectStrictTraceStringsAndKeys(value, fieldPath = '', out = []) {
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

const DOC_PROSE_EXCEPTIONS = [
  {
    id: 'doc-sync-script',
    term: 'bot',
    pattern: /(?:bash\s+)?(?:\.\/)?scripts\/sync-nas-bots\.sh/g,
    reason: 'Exact repository sync script filename.',
  },
  {
    id: 'doc-repo-bots-dir',
    term: 'bot',
    pattern: /docs\/factory\/bots(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact repository directory path for Role adapter charters.',
  },
  {
    id: 'doc-bot-home-path',
    term: 'bot',
    pattern: /~\/\.orca\/bots(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact Orca host bot storage path.',
  },
  {
    id: 'doc-bot-json',
    term: 'bot',
    pattern: /\bbot\.json\b/g,
    reason: 'Exact Orca host metadata filename.',
  },
  {
    id: 'doc-orca-bot-cli',
    term: 'bot',
    pattern: /(?:(?:"[^"]*orca[^"]*"|\borca)\s+)?\bbot\s+(?:list|chats|memory\s+forget|item\s+(?:add|set|comment|list))[^\n`]*/g,
    reason: 'Exact Orca host CLI command.',
  },
  {
    id: 'doc-bot-role-addr',
    term: 'bot',
    pattern: /\bbot:(?:NAS\s+[A-Za-z]+\s+\([A-Za-z]+\)|<[^>]+>)/g,
    reason: 'Exact Orca orchestration --to bot selector.',
  },
  {
    id: 'doc-bot-item',
    term: 'bot',
    pattern: /\bOrca\s+Bot(?:s)?\b|\bBot\s+Item(?:s)?\b|\bBot\s+Group(?:s)?\b|\bCreate-bot\b|\bNAS\s+Role\s+Bot\b|\bbot-home\b/g,
    reason: 'Orca platform adapter primitive names distinct from Studio Agents.',
  },
  {
    id: 'doc-body-file-flag',
    term: 'file',
    pattern: /--body-file\b/g,
    reason: 'Exact gh CLI flag.',
  },
  {
    id: 'doc-file-line-ref',
    term: 'file',
    pattern: /\bfile:line\b/g,
    reason: 'Standard source location tuple notation.',
  },
  {
    id: 'doc-pnpm-build',
    term: 'build',
    pattern: /\bpnpm\s+build\b/g,
    reason: 'Exact Vite production build verification command.',
  },
  {
    id: 'doc-verify-build-job',
    term: 'build',
    pattern: /\bverify-and-build\b|\bdesktop-build-panel\b|\bbuild-log\b/g,
    reason: 'Exact CI job or DOM/log identifier.',
  },
  {
    id: 'doc-build-noun',
    term: 'build',
    pattern: /\b(?:build\/test|build\s+phase(?:s)?|build\s+step(?:s)?|build\s+artifact|Stage\s+2\s+build|child-worktree\s+build)\b/gi,
    reason: 'Software engineering build phase/config compound phrase.',
  },
  {
    id: 'doc-node-cli-and-path',
    term: 'node',
    pattern: /\bnode\s+scripts\/[A-Za-z0-9_./-]+|\/home\/node(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact Node.js CLI invocation or container Linux home path.',
  },
  {
    id: 'doc-data-agent-bubble-selector',
    term: 'bubble',
    pattern: /\[data-agent-bubble\]/g,
    reason: 'Exact existing DOM data attribute selector in IsoCanvas.',
  },
  {
    id: 'doc-user-stories',
    term: 'user',
    pattern: /\buser-facing\b/gi,
    reason: 'Explicit compound adjective for end-user impact.',
  },
  {
    id: 'doc-map-word',
    term: 'map',
    pattern: /\bQuick\s+Map\b|\bRecord<[A-Za-z0-9_]+,\s*[A-Za-z0-9_]+>\b/g,
    reason: 'Index heading or TypeScript Record mapping.',
  },
  {
    id: 'doc-quoted-anti-example',
    term: 'bot',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-worker',
    term: 'worker',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-file',
    term: 'file',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-user',
    term: 'user',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-desk-group',
    term: 'desk group',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-aura',
    term: 'aura',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-brief',
    term: 'brief',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-artifact',
    term: 'artifact',
    pattern: /\bupload-pages-artifact\b|\bPages\s+artifact\b/g,
    reason: 'Exact GitHub Actions Pages artifact action/step name.',
  },
  {
    id: 'doc-ci-workflow-phrase',
    term: 'ci workflow',
    pattern: /\bCI\s+workflow\b/g,
    reason: 'Explicit GitHub Actions workflow reference.',
  },
  {
    id: 'doc-orca-worker-cli',
    term: 'worker',
    pattern: /\bworker-start\b|\bworker_done\b|\bchild-worktree\s+worker(?:s)?\b|\bworktree\s+worker(?:s)?\b|\borca\s+worker(?:s)?\b/gi,
    reason: 'Exact Orca orchestration child-worktree worker CLI primitive.',
  },
  {
    id: 'doc-source-file-noun',
    term: 'file',
    pattern: /\b(?:Markdown\s+file(?:s)?|source\s+file(?:s)?|config\s+file(?:s)?|skill\s+file(?:s)?|trace\s+file(?:s)?|JSONL\s+file(?:s)?|template\s+file(?:s)?|scratch\s+file(?:s)?)\b/gi,
    reason: 'Exact filesystem/code artifact noun (distinct from Studio Dossier).',
  },
];

function isValidIsoUtcTimestamp(ts) {
  if (typeof ts !== 'string') return false;
  const m = STRICT_ISO_UTC_RE.exec(ts);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const ms = m[7] ? Number(m[7].padEnd(3, '0')) : 0;
  const parsed = new Date(ts);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day &&
    parsed.getUTCHours() === hour &&
    parsed.getUTCMinutes() === minute &&
    parsed.getUTCSeconds() === second &&
    parsed.getUTCMilliseconds() === ms
  );
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function makeIssue(file, line, field, rule, message) {
  return { file, line, field, rule, message };
}

function loadGlossaryMatcher(repoRoot) {
  const glossaryPath = path.join(repoRoot, 'GLOSSARY.md');
  const glossaryText = fs.readFileSync(glossaryPath, 'utf8');
  return createGlossaryMatcher(glossaryText);
}

function validateLegacyBaselineRow(relPath, lineNumber, rawObj, expectedIssue, errors) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    errors.push(makeIssue(relPath, lineNumber, 'row', 'trace-json-object', 'Row must be a JSON object.'));
    return;
  }
  if (!isValidIsoUtcTimestamp(rawObj.ts)) {
    errors.push(makeIssue(relPath, lineNumber, 'ts', 'trace-invalid-ts', `Invalid ISO UTC ts: ${String(rawObj.ts)}`));
  }
  if (rawObj.issue !== expectedIssue) {
    errors.push(
      makeIssue(relPath, lineNumber, 'issue', 'trace-issue-mismatch', `Expected issue ${expectedIssue}, got ${String(rawObj.issue)}`),
    );
  }
  if (!CANONICAL_EVENT_SET.has(rawObj.event)) {
    errors.push(makeIssue(relPath, lineNumber, 'event', 'trace-invalid-event', `Unknown event: ${String(rawObj.event)}`));
  }
  if (!HISTORICAL_ACTOR_SET.has(rawObj.from)) {
    errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-invalid-actor', `Invalid from: ${String(rawObj.from)}`));
  }
  if (!HISTORICAL_ACTOR_SET.has(rawObj.to)) {
    errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-invalid-actor', `Invalid to: ${String(rawObj.to)}`));
  }
  if (!CANONICAL_ROLE_SET.has(rawObj.role)) {
    errors.push(makeIssue(relPath, lineNumber, 'role', 'trace-invalid-role', `Invalid role: ${String(rawObj.role)}`));
  }
  if (!LEGACY_STATION_SET.has(rawObj.station)) {
    errors.push(makeIssue(relPath, lineNumber, 'station', 'trace-invalid-station', `Invalid station: ${String(rawObj.station)}`));
  }
  if (rawObj.event === 'qa.completed' && !VALID_VERDICT_SET.has(rawObj.verdict)) {
    errors.push(makeIssue(relPath, lineNumber, 'verdict', 'trace-invalid-verdict', `Invalid verdict: ${String(rawObj.verdict)}`));
  }
  if ((rawObj.event === 'hitl.requested' || rawObj.event === 'hitl.resolved') && !LEGACY_GATE_SET.has(rawObj.gate)) {
    errors.push(makeIssue(relPath, lineNumber, 'gate', 'trace-invalid-gate', `Invalid gate: ${String(rawObj.gate)}`));
  }
}

function validateStrictCanonicalTraceRow(relPath, lineNumber, rawObj, expectedIssue, glossaryMatcher, errors) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    errors.push(makeIssue(relPath, lineNumber, 'row', 'trace-json-object', 'Row must be a JSON object.'));
    return;
  }

  if (!isValidIsoUtcTimestamp(rawObj.ts)) {
    errors.push(makeIssue(relPath, lineNumber, 'ts', 'trace-strict-ts', `Invalid strict ISO UTC timestamp: ${String(rawObj.ts)}`));
  }

  if (!Number.isInteger(rawObj.issue) || rawObj.issue <= 0 || (expectedIssue !== null && rawObj.issue !== expectedIssue)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'issue',
        'trace-strict-issue',
        expectedIssue !== null
          ? `Expected positive integer issue ${expectedIssue}, got ${String(rawObj.issue)}`
          : `Expected positive integer issue, got ${String(rawObj.issue)}`,
      ),
    );
  }

  if (!CANONICAL_EVENT_SET.has(rawObj.event)) {
    errors.push(makeIssue(relPath, lineNumber, 'event', 'trace-strict-event', `Invalid canonical event: ${String(rawObj.event)}`));
    return;
  }

  const allowedKeys = new Set([
    ...STRICT_BASE_KEYS,
    ...(STRICT_EVENT_EXTRA_KEYS[rawObj.event] ?? []),
  ]);
  for (const key of Object.keys(rawObj)) {
    if (!allowedKeys.has(key)) {
      errors.push(
        makeIssue(relPath, lineNumber, key, 'trace-strict-unknown-field', `Disallowed or unknown trace field "${key}" for event ${rawObj.event}.`),
      );
    }
  }

  if (!CANONICAL_ROLE_SET.has(rawObj.role)) {
    errors.push(makeIssue(relPath, lineNumber, 'role', 'trace-strict-role', `Invalid canonical role: ${String(rawObj.role)}`));
  }

  if (!CANONICAL_STATION_SET.has(rawObj.station)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'station',
        'trace-strict-station',
        `Non-canonical station "${String(rawObj.station)}" (must be StationCapability token).`,
      ),
    );
  }

  for (const actorKey of ACTOR_BEARING_KEYS) {
    const val = rawObj[actorKey];
    if (val === 'host' || val === 'fallback-auditor') {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          actorKey,
          'trace-strict-banned-alias',
          `Legacy actor alias "${val}" in field "${actorKey}" is forbidden in canonical traces.`,
        ),
      );
    }
  }

  if (rawObj.agentId !== undefined) {
    if (!FACTORY_AGENT_SET.has(rawObj.agentId)) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'agentId',
          'trace-strict-actor',
          `agentId must be one of ara|miro|zoe|kai|leo, got ${String(rawObj.agentId)}`,
        ),
      );
    } else if (rawObj.agentId !== rawObj.from && rawObj.agentId !== rawObj.to) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'agentId',
          'trace-strict-actor-mismatch',
          `agentId "${rawObj.agentId}" must match from ("${String(rawObj.from)}") or to ("${String(rawObj.to)}").`,
        ),
      );
    }
  }

  if (rawObj.targetAgentId !== undefined && !FACTORY_AGENT_SET.has(rawObj.targetAgentId)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'targetAgentId',
        'trace-strict-actor',
        `targetAgentId must be one of ara|miro|zoe|kai|leo, got ${String(rawObj.targetAgentId)}`,
      ),
    );
  }

  if (rawObj.target !== undefined) {
    if (!FACTORY_AGENT_SET.has(rawObj.target) && rawObj.target !== 'squad') {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'target',
          'trace-strict-actor',
          `target must be a Factory Agent or squad, got ${String(rawObj.target)}`,
        ),
      );
    } else if (rawObj.target !== rawObj.to) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'target',
          'trace-strict-actor-mismatch',
          `target "${rawObj.target}" must match to ("${String(rawObj.to)}").`,
        ),
      );
    }
  }

  if (rawObj.gateKind !== undefined) {
    if (!CANONICAL_GATE_SET.has(rawObj.gateKind)) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'gateKind',
          'trace-strict-gate-kind',
          `Non-canonical gateKind "${String(rawObj.gateKind)}".`,
        ),
      );
    }
    if (rawObj.gate !== undefined && rawObj.gateKind !== rawObj.gate) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'gateKind',
          'trace-strict-gate-mismatch',
          `gateKind "${String(rawObj.gateKind)}" contradicts gate "${String(rawObj.gate)}".`,
        ),
      );
    }
  }

  if (rawObj.mcp !== undefined && !CANONICAL_MCP_SET.has(rawObj.mcp)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'mcp',
        'trace-strict-mcp',
        `Invalid canonical mcp "${String(rawObj.mcp)}".`,
      ),
    );
  }

  if (rawObj.protocol !== undefined && !CANONICAL_PROTOCOL_SET.has(rawObj.protocol)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'protocol',
        'trace-strict-protocol',
        `Invalid canonical protocol "${String(rawObj.protocol)}".`,
      ),
    );
  }

  switch (rawObj.event) {
    case 'run.started': {
      if (!FACTORY_AGENT_SET.has(rawObj.from) && rawObj.from !== 'owner') {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `run.started from must be a Factory Agent or owner, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to) && rawObj.to !== 'squad') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `run.started to must be a Factory Agent or squad, got ${String(rawObj.to)}`));
      }
      break;
    }
    case 'task.assigned': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `task.assigned from must be one of ara|miro|zoe|kai|leo, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to) && rawObj.to !== 'squad') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `task.assigned to must be a Factory Agent or squad, got ${String(rawObj.to)}`));
      }
      break;
    }
    case 'tool.invoked': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `tool.invoked from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `tool.invoked to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (typeof rawObj.tool !== 'string' || !rawObj.tool.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'tool', 'trace-strict-required-field', 'tool.invoked requires a non-empty string tool field.'));
      }
      break;
    }
    case 'dossier.relayed': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `dossier.relayed from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `dossier.relayed to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (typeof rawObj.dossierKind !== 'string' || !rawObj.dossierKind.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'dossierKind', 'trace-strict-required-field', 'dossier.relayed requires a non-empty string dossierKind.'));
      }
      break;
    }
    case 'qa.completed': {
      if (rawObj.from !== 'leo') {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `qa.completed from must be "leo", got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `qa.completed to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (rawObj.station !== 'qa_review') {
        errors.push(makeIssue(relPath, lineNumber, 'station', 'trace-strict-station', `qa.completed station must be "qa_review", got ${String(rawObj.station)}`));
      }
      if (!VALID_VERDICT_SET.has(rawObj.verdict)) {
        errors.push(makeIssue(relPath, lineNumber, 'verdict', 'trace-strict-verdict', `qa.completed verdict must be PASS or REVISE, got ${String(rawObj.verdict)}`));
      }
      if (typeof rawObj.auditEngine !== 'string' || !rawObj.auditEngine.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'auditEngine', 'trace-strict-required-field', 'qa.completed requires a non-empty auditEngine string.'));
      }
      break;
    }
    case 'hitl.requested': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `hitl.requested from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (rawObj.to !== 'owner') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `hitl.requested to must be "owner", got ${String(rawObj.to)}`));
      }
      if (!CANONICAL_GATE_SET.has(rawObj.gate)) {
        errors.push(makeIssue(relPath, lineNumber, 'gate', 'trace-strict-gate', `Non-canonical gate "${String(rawObj.gate)}".`));
      }
      break;
    }
    case 'hitl.resolved': {
      if (rawObj.from !== 'owner') {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `hitl.resolved from must be "owner", got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `hitl.resolved to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (!CANONICAL_GATE_SET.has(rawObj.gate)) {
        errors.push(makeIssue(relPath, lineNumber, 'gate', 'trace-strict-gate', `Non-canonical gate "${String(rawObj.gate)}".`));
      }
      if (typeof rawObj.decision !== 'string' || !rawObj.decision.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'decision', 'trace-strict-required-field', 'hitl.resolved requires a non-empty decision string.'));
      } else if (!CANONICAL_DECISION_SET.has(rawObj.decision)) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            'decision',
            'trace-strict-decision',
            `Non-canonical hitl.resolved decision "${rawObj.decision}".`,
          ),
        );
      }
      break;
    }
    case 'output.archived': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `output.archived from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (rawObj.to !== 'archive') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `output.archived to must be "archive", got ${String(rawObj.to)}`));
      }
      if (rawObj.station !== 'outbox') {
        errors.push(makeIssue(relPath, lineNumber, 'station', 'trace-strict-station', `output.archived station must be "outbox", got ${String(rawObj.station)}`));
      }
      if (!Number.isInteger(rawObj.pr) || rawObj.pr <= 0) {
        errors.push(makeIssue(relPath, lineNumber, 'pr', 'trace-strict-required-field', `output.archived requires a positive integer pr, got ${String(rawObj.pr)}`));
      }
      if (typeof rawObj.fieldReport !== 'string' || !FIELD_REPORT_PATH_RE.test(rawObj.fieldReport)) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            'fieldReport',
            'trace-strict-required-field',
            `output.archived requires fieldReport matching docs/factory/field-reports/NNNN-*.md, got ${String(rawObj.fieldReport)}`,
          ),
        );
      }
      break;
    }
  }

  for (const boolKey of STRICT_BOOLEAN_KEYS) {
    if (rawObj[boolKey] !== undefined && typeof rawObj[boolKey] !== 'boolean') {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          boolKey,
          'trace-strict-field-type',
          `Field "${boolKey}" must be a boolean, got ${typeof rawObj[boolKey]}.`,
        ),
      );
    }
  }

  for (const { field, text } of collectStrictTraceStringsAndKeys(rawObj)) {
    const leaks = glossaryMatcher.findMatches(text, {
      context: `${relPath}:${lineNumber}:${field}`,
      exceptions: TRACE_PROSE_EXCEPTIONS,
    });
    for (const leak of leaks) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          field,
          'glossary-avoid-leak',
          `Forbidden glossary synonym "${leak.match}" (use "${leak.owner}" instead).`,
        ),
      );
    }
  }
}

/**
 * Validates `docs/factory/traces/issue-*.jsonl` against the frozen historical manifest and strict canonical contract.
 * @param {string} repoRoot
 * @param {import('./lib/glossary-guard.mjs').GlossaryMatcher} [glossaryMatcher]
 */
export function validateFactoryTraces(repoRoot, glossaryMatcher = loadGlossaryMatcher(repoRoot)) {
  const errors = [];
  const tracesDir = path.join(repoRoot, 'docs/factory/traces');
  const manifestMap = new Map(FROZEN_TRACE_MANIFEST.map((entry) => [entry.path, entry]));

  if (!fs.existsSync(tracesDir)) {
    errors.push(makeIssue('docs/factory/traces', 1, 'directory', 'trace-dir-missing', 'Missing docs/factory/traces directory.'));
    return { errors, checkedFiles: 0, frozenRows: 0, strictRows: 0 };
  }

  for (const entry of FROZEN_TRACE_MANIFEST) {
    const abs = path.join(repoRoot, entry.path);
    if (!fs.existsSync(abs)) {
      errors.push(makeIssue(entry.path, 1, 'file', 'trace-manifest-missing', `Frozen historical trace missing: ${entry.path}`));
    }
  }

  const traceFiles = fs
    .readdirSync(tracesDir)
    .filter((name) => /^issue-\d+\.jsonl$/.test(name))
    .sort();

  let frozenRows = 0;
  let strictRows = 0;

  for (const fileName of traceFiles) {
    const relPath = `docs/factory/traces/${fileName}`;
    const absPath = path.join(tracesDir, fileName);
    const issueNum = Number(/^issue-(\d+)\.jsonl$/.exec(fileName)[1]);
    const buf = fs.readFileSync(absPath);

    if (buf.includes(0x0d)) {
      errors.push(makeIssue(relPath, 1, 'encoding', 'trace-crlf-forbidden', 'CRLF line endings are forbidden in JSONL traces (use LF).'));
    }

    const manifestEntry = manifestMap.get(relPath);
    if (manifestEntry) {
      let prefixOk = true;
      if (buf.length < manifestEntry.bytes) {
        prefixOk = false;
        errors.push(
          makeIssue(
            relPath,
            1,
            'prefix',
            'trace-manifest-prefix-drift',
            `Frozen prefix truncated: expected at least ${manifestEntry.bytes} bytes, got ${buf.length}.`,
          ),
        );
      } else {
        const prefixBuf = buf.subarray(0, manifestEntry.bytes);
        const actualSha = sha256Hex(prefixBuf);
        if (actualSha !== manifestEntry.sha256) {
          prefixOk = false;
          errors.push(
            makeIssue(
              relPath,
              1,
              'prefix',
              'trace-manifest-prefix-drift',
              `Frozen historical prefix SHA-256 mismatch (expected ${manifestEntry.sha256}, got ${actualSha}). Historical rows are immutable; append new canonical rows only.`,
            ),
          );
        }
        if (prefixBuf[prefixBuf.length - 1] !== 0x0a) {
          prefixOk = false;
          errors.push(
            makeIssue(relPath, manifestEntry.lines, 'prefix', 'trace-manifest-prefix-drift', 'Frozen prefix must end with LF newline.'),
          );
        }
        const prefixLines = prefixBuf.toString('utf8').slice(0, -1).split('\n');
        if (prefixLines.length !== manifestEntry.lines) {
          prefixOk = false;
          errors.push(
            makeIssue(
              relPath,
              1,
              'prefix',
              'trace-manifest-prefix-drift',
              `Expected ${manifestEntry.lines} frozen prefix lines, got ${prefixLines.length}.`,
            ),
          );
        }
        for (let i = 0; i < prefixLines.length; i++) {
          const lineNumber = i + 1;
          const lineText = prefixLines[i];
          if (!lineText.trim()) {
            errors.push(makeIssue(relPath, lineNumber, 'line', 'trace-blank-line', 'Blank lines are forbidden in JSONL traces.'));
            continue;
          }
          try {
            const parsed = JSON.parse(lineText);
            validateLegacyBaselineRow(relPath, lineNumber, parsed, issueNum, errors);
            if (prefixOk) frozenRows += 1;
          } catch (err) {
            errors.push(makeIssue(relPath, lineNumber, 'json', 'trace-invalid-json', `Malformed JSON: ${err.message}`));
          }
        }
      }

      if (buf.length > manifestEntry.bytes) {
        const suffixBuf = buf.subarray(manifestEntry.bytes);
        if (suffixBuf[suffixBuf.length - 1] !== 0x0a) {
          errors.push(
            makeIssue(relPath, manifestEntry.lines + 1, 'suffix', 'trace-trailing-newline', 'Appended trace suffix must end with a single LF newline.'),
          );
        }
        const suffixStr = suffixBuf.toString('utf8');
        const suffixLines = suffixStr.endsWith('\n') ? suffixStr.slice(0, -1).split('\n') : suffixStr.split('\n');
        for (let i = 0; i < suffixLines.length; i++) {
          const lineNumber = manifestEntry.lines + i + 1;
          const lineText = suffixLines[i];
          if (!lineText.trim()) {
            errors.push(makeIssue(relPath, lineNumber, 'line', 'trace-blank-line', 'Blank lines are forbidden in appended JSONL trace rows.'));
            continue;
          }
          try {
            const parsed = JSON.parse(lineText);
            validateStrictCanonicalTraceRow(relPath, lineNumber, parsed, issueNum, glossaryMatcher, errors);
            strictRows += 1;
          } catch (err) {
            errors.push(makeIssue(relPath, lineNumber, 'json', 'trace-invalid-json', `Malformed JSON: ${err.message}`));
          }
        }
      }
    } else {
      if (buf.length === 0) {
        errors.push(makeIssue(relPath, 1, 'file', 'trace-empty', 'Trace file must contain at least one JSONL event.'));
        continue;
      }
      if (buf[buf.length - 1] !== 0x0a) {
        errors.push(makeIssue(relPath, 1, 'encoding', 'trace-trailing-newline', 'Trace file must end with LF newline.'));
      }
      const rawText = buf.toString('utf8');
      const lines = rawText.endsWith('\n') ? rawText.slice(0, -1).split('\n') : rawText.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const lineNumber = i + 1;
        const lineText = lines[i];
        if (!lineText.trim()) {
          errors.push(makeIssue(relPath, lineNumber, 'line', 'trace-blank-line', 'Blank lines are forbidden in JSONL traces.'));
          continue;
        }
        try {
          const parsed = JSON.parse(lineText);
          validateStrictCanonicalTraceRow(relPath, lineNumber, parsed, issueNum, glossaryMatcher, errors);
          strictRows += 1;
        } catch (err) {
          errors.push(makeIssue(relPath, lineNumber, 'json', 'trace-invalid-json', `Malformed JSON: ${err.message}`));
        }
      }
    }
  }

  return { errors, checkedFiles: traceFiles.length, frozenRows, strictRows };
}

const SIM_LEDGER_PROSE_EXCEPTIONS = [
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
 * Validates `docs/factory/sim-ledger.jsonl`.
 * @param {string} repoRoot
 * @param {import('./lib/glossary-guard.mjs').GlossaryMatcher} [glossaryMatcher]
 */
export function validateSimLedger(repoRoot, glossaryMatcher = loadGlossaryMatcher(repoRoot)) {
  const errors = [];
  const relPath = 'docs/factory/sim-ledger.jsonl';
  const absPath = path.join(repoRoot, relPath);

  if (!fs.existsSync(absPath)) {
    errors.push(makeIssue(relPath, 1, 'file', 'sim-ledger-missing', 'Missing docs/factory/sim-ledger.jsonl.'));
    return { errors, entryCount: 0 };
  }

  const buf = fs.readFileSync(absPath);
  if (buf.includes(0x0d)) {
    errors.push(makeIssue(relPath, 1, 'encoding', 'sim-ledger-crlf', 'CRLF line endings are forbidden in sim-ledger.jsonl.'));
  }
  if (buf.length === 0) {
    errors.push(makeIssue(relPath, 1, 'file', 'sim-ledger-empty', 'sim-ledger.jsonl must not be empty.'));
    return { errors, entryCount: 0 };
  }
  if (buf[buf.length - 1] !== 0x0a) {
    errors.push(makeIssue(relPath, 1, 'encoding', 'sim-ledger-trailing-newline', 'sim-ledger.jsonl must end with LF newline.'));
  }

  const text = buf.toString('utf8');
  const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
  const seenIds = new Set();
  let entryCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    if (!rawLine.trim()) {
      errors.push(makeIssue(relPath, lineNumber, 'line', 'sim-ledger-blank-line', 'Blank lines are forbidden in sim-ledger.jsonl.'));
      continue;
    }

    let obj;
    try {
      obj = JSON.parse(rawLine);
    } catch (err) {
      errors.push(makeIssue(relPath, lineNumber, 'json', 'sim-ledger-invalid-json', `Malformed JSON: ${err.message}`));
      continue;
    }

    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      errors.push(makeIssue(relPath, lineNumber, 'row', 'sim-ledger-json-object', 'Ledger row must be a JSON object.'));
      continue;
    }

    for (const key of Object.keys(obj)) {
      if (!SIM_ALLOWED_KEYS.has(key)) {
        errors.push(makeIssue(relPath, lineNumber, key, 'sim-ledger-unknown-field', `Unknown sim-ledger field "${key}".`));
      }
    }

    if (typeof obj.id !== 'string' || !SIM_ID_RE.test(obj.id)) {
      errors.push(makeIssue(relPath, lineNumber, 'id', 'sim-ledger-invalid-id', `Invalid SIM id "${String(obj.id)}" (expected SIM-NNNN).`));
    } else if (seenIds.has(obj.id)) {
      errors.push(makeIssue(relPath, lineNumber, 'id', 'sim-ledger-duplicate-id', `Duplicate SIM id "${obj.id}".`));
    } else {
      seenIds.add(obj.id);
    }

    if (!isValidIsoUtcTimestamp(obj.ts)) {
      errors.push(makeIssue(relPath, lineNumber, 'ts', 'sim-ledger-invalid-ts', `Invalid ISO UTC ts: ${String(obj.ts)}`));
    }

    for (const field of SIM_REQUIRED_STRINGS) {
      if (typeof obj[field] !== 'string' || !obj[field].trim()) {
        errors.push(makeIssue(relPath, lineNumber, field, 'sim-ledger-missing-field', `Field "${field}" must be a non-empty string.`));
      }
    }

    if (!VALID_SIM_STATUS_SET.has(obj.status)) {
      errors.push(
        makeIssue(relPath, lineNumber, 'status', 'sim-ledger-invalid-status', `Invalid status "${String(obj.status)}" (expected accepted|superseded|rejected).`),
      );
    }

    for (const { field, text: fieldText } of collectStrictTraceStringsAndKeys(obj)) {
      const leaks = glossaryMatcher.findMatches(fieldText, {
        context: `${relPath}:${lineNumber}:${field}`,
        exceptions: SIM_LEDGER_PROSE_EXCEPTIONS,
      });
      for (const leak of leaks) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            field,
            'glossary-avoid-leak',
            `Forbidden glossary synonym "${leak.match}" (use "${leak.owner}" instead).`,
          ),
        );
      }
    }

    entryCount += 1;
  }

  if (entryCount === 0 && !errors.some((e) => e.rule === 'sim-ledger-empty')) {
    errors.push(
      makeIssue(
        relPath,
        1,
        'file',
        'sim-ledger-empty',
        'sim-ledger.jsonl must contain at least one valid SIM record.',
      ),
    );
  }

  return { errors, entryCount };
}

const TYPE7_COMPLETE_HTML_TAG_RE =
  /^[ ]{0,3}(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][A-Za-z0-9_.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^'\n]*'|"[^"\n]*"))?)*[ \t]*\/?>|<\/[A-Za-z][A-Za-z0-9-]*[ \t]*>)[ \t]*$/;

/**
 * Strips HTML comments (closed & unclosed), Type 1-5/6/7 raw HTML blocks, container HTML tags,
 * and CommonMark §4.4 indented code blocks line-for-line while preserving visible top-level
 * fenced code blocks (1-to-1 line numbers preserved). Any fence hidden inside an HTML comment,
 * HTML block, container, or indented code block is stripped rather than emitted.
 * @param {string} markdown
 * @returns {string}
 */
function stripHtmlCommentsAndContainersPreservingFences(markdown) {
  const rawLines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const outLines = [];
  /** @type {{ char: string; len: number; lang: string } | null} */
  let inFence = null;
  /** @type {string | null} */
  let inType1Tag = null;
  /** @type {'-->' | ']]>' | '?>' | '>' | null} */
  let inDelimitedHtmlEnd = null;
  let inHtmlBlockUntilBlankLine = false;
  /** @type {string[]} */
  const containerStack = [];
  let canStartIndentedCode = true;
  let canStartType7 = true;
  /** @type {number | null} */
  let listContentIndent = null;

  for (const rawLine of rawLines) {
    if (inFence) {
      outLines.push(rawLine);
      const closeRe = new RegExp(`^[ ]{0,3}${inFence.char}{${inFence.len},}[ ]*$`);
      if (closeRe.test(rawLine.trimEnd())) {
        inFence = null;
        canStartIndentedCode = true;
        canStartType7 = true;
        listContentIndent = null;
      }
      continue;
    }

    if (inType1Tag) {
      const closeTagRe = new RegExp(`</${inType1Tag}(?:\\s[^>]*)?>`, 'i');
      if (closeTagRe.test(rawLine)) {
        inType1Tag = null;
        canStartIndentedCode = true;
        canStartType7 = true;
        listContentIndent = null;
      }
      outLines.push('');
      continue;
    }

    if (inHtmlBlockUntilBlankLine && containerStack.length === 0) {
      if (/^[ \t]*$/.test(rawLine)) {
        inHtmlBlockUntilBlankLine = false;
        canStartIndentedCode = true;
        canStartType7 = true;
        listContentIndent = null;
      }
      outLines.push('');
      continue;
    }

    if (!inDelimitedHtmlEnd && /^[ \t]*$/.test(rawLine)) {
      inHtmlBlockUntilBlankLine = false;
      canStartIndentedCode = true;
      canStartType7 = true;
      outLines.push('');
      continue;
    }

    if (!inDelimitedHtmlEnd && containerStack.length === 0) {
      const indentCols = getLeadingIndentCols(rawLine);
      if (listContentIndent !== null && indentCols < listContentIndent) {
        listContentIndent = null;
      }
      const requiredCodeIndent = listContentIndent !== null ? listContentIndent + 4 : 4;
      if (canStartIndentedCode && indentCols >= requiredCodeIndent) {
        outLines.push('');
        continue;
      }
    }

    let line = '';
    let idx = 0;
    while (idx < rawLine.length) {
      if (inDelimitedHtmlEnd) {
        const closeIdx = rawLine.indexOf(inDelimitedHtmlEnd, idx);
        if (closeIdx === -1) {
          idx = rawLine.length;
          break;
        }
        idx = closeIdx + inDelimitedHtmlEnd.length;
        inDelimitedHtmlEnd = null;
        continue;
      }

      if (rawLine[idx] === '\\' && idx + 1 < rawLine.length && isAsciiPunctuation(rawLine[idx + 1])) {
        line += rawLine.slice(idx, idx + 2);
        idx += 2;
        continue;
      }

      if (rawLine[idx] === '`') {
        const endIdx = findInlineCodeSpanEnd(rawLine, idx, rawLine.length);
        if (endIdx !== -1) {
          line += rawLine.slice(idx, endIdx);
          idx = endIdx;
          continue;
        }
        let runEnd = idx;
        while (runEnd < rawLine.length && rawLine[runEnd] === '`') runEnd += 1;
        line += rawLine.slice(idx, runEnd);
        idx = runEnd;
        continue;
      }

      if (rawLine.startsWith('<!--', idx)) {
        const closeIdx = rawLine.indexOf('-->', idx + 4);
        if (closeIdx === -1) {
          inDelimitedHtmlEnd = '-->';
          break;
        }
        idx = closeIdx + 3;
        continue;
      }

      if (rawLine.startsWith('<![CDATA[', idx)) {
        const closeIdx = rawLine.indexOf(']]>', idx + 9);
        if (closeIdx === -1) {
          inDelimitedHtmlEnd = ']]>';
          break;
        }
        idx = closeIdx + 3;
        continue;
      }

      if (rawLine.startsWith('<?', idx)) {
        const closeIdx = rawLine.indexOf('?>', idx + 2);
        if (closeIdx === -1) {
          inDelimitedHtmlEnd = '?>';
          break;
        }
        idx = closeIdx + 2;
        continue;
      }

      if (rawLine[idx] === '<' && /^<![A-Za-z]/.test(rawLine.slice(idx, idx + 3))) {
        const closeIdx = rawLine.indexOf('>', idx + 2);
        if (closeIdx === -1) {
          inDelimitedHtmlEnd = '>';
          break;
        }
        idx = closeIdx + 1;
        continue;
      }

      line += rawLine[idx];
      idx += 1;
    }

    if (/^[ \t]*$/.test(line)) {
      canStartIndentedCode = true;
      canStartType7 = true;
      listContentIndent = null;
      outLines.push('');
      continue;
    }

    const lineNoCode = stripInlineCodeSpansFromLine(line);
    const type1Open = /<(pre|script|style|textarea)(?=[\s/>]|$)/i.exec(lineNoCode);
    if (type1Open) {
      const closeSameLineRe = new RegExp(`</${type1Open[1]}(?:\\s[^>]*)?>`, 'i');
      if (!closeSameLineRe.test(lineNoCode.slice(type1Open.index + type1Open[0].length))) {
        inType1Tag = type1Open[1].toLowerCase();
      } else {
        canStartIndentedCode = true;
        canStartType7 = true;
        listContentIndent = null;
      }
      outLines.push('');
      continue;
    }

    const startsType6 = TYPE6_HTML_BLOCK_RE.test(lineNoCode);
    const wasInsideContainer = containerStack.length > 0;
    let hadContainerTagOnLine = false;

    const tagRe = /<(\/)?([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?(\/?)>/g;
    for (const m of lineNoCode.matchAll(tagRe)) {
      const isClosing = Boolean(m[1]);
      const tagName = m[2].toLowerCase();
      const isSelfClosing = m[3] === '/';
      if (!RAW_HTML_CONTAINER_TAGS.has(tagName)) continue;
      hadContainerTagOnLine = true;
      if (isSelfClosing) continue;
      if (!isClosing) {
        containerStack.push(tagName);
      } else {
        for (let s = containerStack.length - 1; s >= 0; s--) {
          if (containerStack[s] === tagName) {
            containerStack.splice(s, 1);
            break;
          }
        }
      }
    }

    const unclosedContainerOpener = /<([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?$/.exec(lineNoCode);
    if (unclosedContainerOpener && RAW_HTML_CONTAINER_TAGS.has(unclosedContainerOpener[1].toLowerCase())) {
      containerStack.push(unclosedContainerOpener[1].toLowerCase());
      hadContainerTagOnLine = true;
    }

    const startsType7 =
      canStartType7 &&
      containerStack.length === 0 &&
      !hadContainerTagOnLine &&
      TYPE7_COMPLETE_HTML_TAG_RE.test(lineNoCode);

    if (startsType6 || startsType7) {
      inHtmlBlockUntilBlankLine = true;
    }

    if (inHtmlBlockUntilBlankLine || wasInsideContainer || containerStack.length > 0 || hadContainerTagOnLine) {
      outLines.push('');
      continue;
    }

    const openMatch =
      /^[ ]{0,3}(`{3,})([^`]*)$/.exec(line) || /^[ ]{0,3}(~{3,})(.*)$/.exec(line);
    if (openMatch) {
      const info = openMatch[2].trim();
      const lang = info ? info.split(/\s+/)[0].toLowerCase() : '';
      inFence = { char: openMatch[1][0], len: openMatch[1].length, lang };
      listContentIndent = null;
      outLines.push(line);
      continue;
    }

    outLines.push(line);

    const isAtxHeading = /^[ ]{0,3}#{1,6}(?:[ \t]|$)/.test(line);
    const isThematicBreak = /^[ ]{0,3}(?:([-*_])(?:[ \t]*\1){2,})[ \t]*$/.test(line);
    if (isAtxHeading || isThematicBreak) {
      canStartIndentedCode = true;
      canStartType7 = true;
      listContentIndent = null;
      continue;
    }

    const listMatch = /^([ ]{0,3})([-*+]|\d{1,9}[.)])([ \t]*)(.*)$/.exec(line);
    const baseThreshold = listContentIndent ?? 0;
    if (
      listMatch &&
      getLeadingIndentCols(listMatch[1]) - baseThreshold <= 3 &&
      (listMatch[3].length > 0 || listMatch[4].length === 0)
    ) {
      const markerCols = getLeadingIndentCols(listMatch[1]) + listMatch[2].length;
      let wsCols = 0;
      let col = markerCols;
      for (const wch of listMatch[3]) {
        const adv = wch === '\t' ? 4 - (col % 4) : 1;
        wsCols += adv;
        col += adv;
      }
      const paddedCols = wsCols === 0 || wsCols >= 5 ? 1 : wsCols;
      listContentIndent = markerCols + paddedCols;
      canStartIndentedCode = false;
      canStartType7 = false;
      continue;
    }

    canStartIndentedCode = false;
    canStartType7 = false;
  }

  return outLines.join('\n');
}

function parseMarkdownStructure(text) {
  const cleaned = stripHtmlCommentsAndContainersPreservingFences(text);
  const lines = cleaned.split('\n');
  const outerHeadings = [];
  const allSections = [];
  const fencedBlocks = [];

  /** @type {{ char: string; len: number; lang: string; startLine: number } | null} */
  let inFence = null;
  let fenceLines = [];
  let currentTopSection = '';

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const line = lines[i];

    if (inFence) {
      const closeRe = new RegExp(`^[ ]{0,3}${inFence.char}{${inFence.len},}[ ]*$`);
      if (closeRe.test(line.trimEnd())) {
        if (inFence.lang === 'markdown' || inFence.lang === 'md') {
          const cleanedInner = stripHtmlCommentsAndContainersPreservingFences(fenceLines.join('\n')).split('\n');
          for (let j = 0; j < cleanedInner.length; j++) {
            const innerLine = cleanedInner[j];
            const innerLineNumber = inFence.startLine + j;
            const hm = /^[ ]{0,3}(#{1,6})\s+(.+?)\s*$/.exec(innerLine);
            if (hm) {
              allSections.push({
                level: hm[1].length,
                text: hm[2],
                line: innerLineNumber,
                parentTopSection: currentTopSection,
                body: [],
              });
            } else if (allSections.length > 0) {
              allSections[allSections.length - 1].body.push(innerLine);
            }
          }
        }
        fencedBlocks.push({
          lang: inFence.lang,
          startLine: inFence.startLine,
          text: fenceLines.join('\n'),
          parentTopSection: currentTopSection,
        });
        inFence = null;
        fenceLines = [];
        continue;
      }
      fenceLines.push(line);
      continue;
    }

    const openMatch =
      /^[ ]{0,3}(`{3,})([^`]*)$/.exec(line) || /^[ ]{0,3}(~{3,})(.*)$/.exec(line);
    if (openMatch) {
      const info = openMatch[2].trim();
      const lang = info ? info.split(/\s+/)[0].toLowerCase() : '';
      inFence = {
        char: openMatch[1][0],
        len: openMatch[1].length,
        lang,
        startLine: lineNumber + 1,
      };
      fenceLines = [];
      continue;
    }

    const hm = /^[ ]{0,3}(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (hm) {
      if (hm[1].length === 2) {
        currentTopSection = hm[2];
      }
      const entry = {
        level: hm[1].length,
        text: hm[2],
        line: lineNumber,
        parentTopSection: currentTopSection,
        body: [],
      };
      outerHeadings.push(entry);
      allSections.push(entry);
    } else if (allSections.length > 0) {
      allSections[allSections.length - 1].body.push(line);
    }
  }

  return { outerHeadings, allSections, fencedBlocks };
}

function checkTemplateHeading(
  relPath,
  parsed,
  headingRe,
  rule,
  message,
  bodyCheck = null,
  errors,
  parentRe = null,
) {
  const found = parsed.allSections.find(
    (sec) =>
      headingRe.test(sec.text) &&
      (!parentRe || parentRe.test(sec.parentTopSection ?? '')),
  );
  if (!found) {
    errors.push(makeIssue(relPath, 1, 'heading', rule, message));
    return null;
  }
  if (bodyCheck) {
    const bodyText = found.body.join('\n');
    if (!bodyCheck(bodyText)) {
      errors.push(makeIssue(relPath, found.line, 'section-body', `${rule}-body`, `${message} (missing required structured elements inside section).`));
    }
  }
  return found;
}

function validateJsonlFencedBlocks(relPath, jsonlBlocks, glossaryMatcher, errors) {
  for (const block of jsonlBlocks) {
    const lines = block.text.split('\n');
    const nonBlankEntries = [];
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      nonBlankEntries.push({ raw, lineNumber: block.startLine + i });
    }
    if (nonBlankEntries.length === 0) {
      errors.push(
        makeIssue(
          relPath,
          block.startLine,
          'jsonl',
          'schema-empty-jsonl-example',
          'Embedded jsonl example block must contain at least one non-blank canonical trace row.',
        ),
      );
      continue;
    }
    for (const { raw, lineNumber } of nonBlankEntries) {
      try {
        const obj = JSON.parse(raw);
        validateStrictCanonicalTraceRow(relPath, lineNumber, obj, null, glossaryMatcher, errors);
      } catch (err) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            'jsonl',
            'schema-trace-example-json',
            `Invalid JSONL example: ${err.message}`,
          ),
        );
      }
    }
  }
}

/**
 * Validates `dossier.template.md` and `field-report.template.md` section headers and embedded JSONL examples.
 * @param {string} repoRoot
 * @param {import('./lib/glossary-guard.mjs').GlossaryMatcher} [glossaryMatcher]
 * @returns {{ errors: Array<{ file: string; line: number; field: string; rule: string; message: string }> }}
 */
export function validateSchemaTemplates(repoRoot, glossaryMatcher = loadGlossaryMatcher(repoRoot)) {
  const errors = [];

  const dossierRel = 'docs/factory/schemas/dossier.template.md';
  const dossierAbs = path.join(repoRoot, dossierRel);
  if (!fs.existsSync(dossierAbs)) {
    errors.push(makeIssue(dossierRel, 1, 'file', 'schema-missing', `Missing ${dossierRel}`));
  } else {
    const dossierText = fs.readFileSync(dossierAbs, 'utf8');
    const parsed = parseMarkdownStructure(dossierText);

    const specParentRe = /^1\.\s+Spec Dossier/;
    const implParentRe = /^2\.\s+Implementation Dossier/;
    const auditParentRe = /^3\.\s+Audit Verdict Dossier/;

    checkTemplateHeading(dossierRel, parsed, specParentRe, 'schema-dossier-spec-section', 'Missing top-level Spec Dossier section.', null, errors);
    checkTemplateHeading(dossierRel, parsed, /^Scope & Module Seams$/, 'schema-spec-scope-heading', 'Spec Dossier must define "## Scope & Module Seams".', null, errors, specParentRe);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Turn-0 Acceptance Checklist/,
      'schema-spec-turn0-heading',
      'Spec Dossier must define "## Turn-0 Acceptance Checklist" with Layer 1 and Layer 2.',
      null,
      errors,
      specParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Layer 1\s+[—-]\s+Executable/,
      'schema-spec-layer1-heading',
      'Spec Dossier must include "### Layer 1 — Executable" with binary C1..Ck items.',
      (body) => /\*\*C1\*\*/.test(body),
      errors,
      specParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Layer 2\s+[—-]\s+Semantic/,
      'schema-spec-layer2-heading',
      'Spec Dossier must include "### Layer 2 — Semantic" with binary checklist items.',
      (body) => /- \[ \]/.test(body),
      errors,
      specParentRe,
    );

    checkTemplateHeading(dossierRel, parsed, implParentRe, 'schema-dossier-impl-section', 'Missing top-level Implementation Dossier section.', null, errors);
    checkTemplateHeading(dossierRel, parsed, /^Verification Evidence$/, 'schema-impl-evidence-heading', 'Implementation Dossier must define "## Verification Evidence".', null, errors, implParentRe);

    checkTemplateHeading(dossierRel, parsed, auditParentRe, 'schema-dossier-audit-section', 'Missing top-level Audit Verdict Dossier section.', null, errors);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Audit Verdict Dossier\b/,
      'schema-audit-metadata',
      'Audit Verdict Dossier must include Verdict and Audit Engine fields.',
      (body) => /\*\*Verdict\*\*:/.test(body) && /\*\*Audit Engine\*\*:/.test(body),
      errors,
      auditParentRe,
    );
    checkTemplateHeading(dossierRel, parsed, /^Axis 1\s+[—-]\s+Spec Compliance/, 'schema-audit-axis1', 'Audit Verdict Dossier must include "## Axis 1 — Spec Compliance".', null, errors, auditParentRe);
    checkTemplateHeading(dossierRel, parsed, /^Axis 2\s+[—-]\s+Coding Standards/, 'schema-audit-axis2', 'Audit Verdict Dossier must include "## Axis 2 — Coding Standards".', null, errors, auditParentRe);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Claim\s*(?:->|→)\s*Evidence\s*(?:->|→)\s*Verdict/,
      'schema-audit-claim-table',
      'Audit Verdict Dossier must include "## Claim -> Evidence -> Verdict" traceability table.',
      (body) => /\|\s*Claim\s*\|\s*Evidence/.test(body) && /\|\s*:?-+\s*\|/.test(body),
      errors,
      auditParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Required Revisions/,
      'schema-audit-revisions',
      'Audit Verdict Dossier must define "## Required Revisions" documenting [REGRESSION / Δ_hurt] (priority 2) and [GAP / Δ_gap] (priority 1).',
      (body) => /\[REGRESSION \/ Δ_hurt\]/.test(body) && /\[GAP \/ Δ_gap\]/.test(body),
      errors,
      auditParentRe,
    );

    const jsonlBlocks = parsed.fencedBlocks.filter((b) => b.lang === 'jsonl');
    if (jsonlBlocks.length === 0) {
      errors.push(makeIssue(dossierRel, 1, 'jsonl', 'schema-trace-example-missing', 'dossier.template.md must include an embedded jsonl trace example.'));
    } else {
      validateJsonlFencedBlocks(dossierRel, jsonlBlocks, glossaryMatcher, errors);
    }
  }

  const frRel = 'docs/factory/schemas/field-report.template.md';
  const frAbs = path.join(repoRoot, frRel);
  if (!fs.existsSync(frAbs)) {
    errors.push(makeIssue(frRel, 1, 'file', 'schema-missing', `Missing ${frRel}`));
  } else {
    const frText = fs.readFileSync(frAbs, 'utf8');
    const parsed = parseMarkdownStructure(frText);
    const frFrictionParentRe = /^2\.\s+Coordination & Runtime Friction Observed$/;

    checkTemplateHeading(frRel, parsed, /^1\.\s+What Worked Well$/, 'schema-fr-worked', 'Field Report template must include "## 1. What Worked Well".', null, errors);
    checkTemplateHeading(frRel, parsed, frFrictionParentRe, 'schema-fr-friction', 'Field Report template must include "## 2. Coordination & Runtime Friction Observed".', null, errors);
    checkTemplateHeading(
      frRel,
      parsed,
      /^One-Off Ticket Symptoms/,
      'schema-fr-oneoff',
      'Field Report template must separate "### One-Off Ticket Symptoms" under Section 2.',
      null,
      errors,
      frFrictionParentRe,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^Transferable Structural Mechanisms/,
      'schema-fr-transferable',
      'Field Report template must separate "### Transferable Structural Mechanisms" under Section 2.',
      (body) => />=\s*2|≥\s*2/.test(body) && /fixture/i.test(body),
      errors,
      frFrictionParentRe,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^3\.\s+RRSI Sparsity, Attribution & Superseded Rules$/,
      'schema-fr-rrsi',
      'Field Report template must include "## 3. RRSI Sparsity, Attribution & Superseded Rules".',
      (body) => /<=\s*2|≤\s*2/.test(body) && /sim-ledger\.jsonl/.test(body) && /\|\s*Attribution/.test(body),
      errors,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^4\.\s+Backfill Actions into Neuet Agent Studio$/,
      'schema-fr-backfill',
      'Field Report template must include "## 4. Backfill Actions into Neuet Agent Studio".',
      (body) => /\[iff\b/.test(body) && /\[pinned\]/.test(body) && /orca bot memory forget/.test(body),
      errors,
    );

    const frJsonlBlocks = parsed.fencedBlocks.filter((b) => b.lang === 'jsonl');
    if (frJsonlBlocks.length > 0) {
      validateJsonlFencedBlocks(frRel, frJsonlBlocks, glossaryMatcher, errors);
    }
  }

  return { errors };
}

function collectActiveFactoryMarkdownFiles(repoRoot) {
  const candidates = [
    'docs/factory/README.md',
    'docs/factory/schemas/dossier.template.md',
    'docs/factory/schemas/field-report.template.md',
  ];

  const dirGroups = [
    'docs/factory/core',
    'docs/factory/adapters/nas-web',
    'docs/factory/skills',
    'docs/factory/bots',
  ];

  function walk(absDir) {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.name.endsWith('.md')) {
        candidates.push(path.relative(repoRoot, abs).split(path.sep).join('/'));
      }
    }
  }

  for (const relDir of dirGroups) {
    walk(path.join(repoRoot, relDir));
  }

  return Array.from(new Set(candidates)).sort();
}

function validateRelativeLinks(repoRoot, relPath, text, errors) {
  const absDir = path.dirname(path.join(repoRoot, relPath));
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^`{3,}/.test(line.trim())) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const strippedLine = line.replace(/`[^`]*`/g, '');
    linkRe.lastIndex = 0;
    for (const m of strippedLine.matchAll(linkRe)) {
      const target = m[1].trim();
      if (
        !target ||
        target.startsWith('http://') ||
        target.startsWith('https://') ||
        target.startsWith('#') ||
        target.startsWith('mailto:') ||
        target.includes('<')
      ) {
        continue;
      }
      const filePart = target.split('#')[0];
      if (!filePart) continue;
      if (filePart.startsWith('/workspaces/')) continue;
      const resolved = path.resolve(absDir, filePart);
      if (!fs.existsSync(resolved)) {
        errors.push(
          makeIssue(
            relPath,
            i + 1,
            'link',
            'broken-relative-link',
            `Broken relative link "${target}" (resolved to ${path.relative(repoRoot, resolved)}).`,
          ),
        );
      }
    }
  }
}

function validateActiveFactoryDocs(repoRoot, glossaryMatcher) {
  const errors = [];
  const docFiles = collectActiveFactoryMarkdownFiles(repoRoot);

  for (const relPath of docFiles) {
    const text = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
    validateRelativeLinks(repoRoot, relPath, text, errors);

    // Strip non-markdown code blocks (`bash`, `sh`, `jsonl`) and quoted URL/code paths are checked by targeted exceptions;
    // embedded `markdown` template blocks remain included for full prose checking!
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    let inFence = false;
    let fenceLang = '';
    const checkableLines = [];
    for (const line of lines) {
      const fm = /^`{3,}(.*)$/.exec(line.trim());
      if (!inFence && fm) {
        inFence = true;
        fenceLang = fm[1].trim().toLowerCase();
        checkableLines.push('');
        continue;
      }
      if (inFence && /^`{3,}$/.test(line.trim())) {
        inFence = false;
        fenceLang = '';
        checkableLines.push('');
        continue;
      }
      if (inFence && fenceLang !== 'markdown' && fenceLang !== 'md') {
        checkableLines.push('');
      } else {
        checkableLines.push(line);
      }
    }

    const leaks = glossaryMatcher.findMatches(checkableLines.join('\n'), {
      context: relPath,
      exceptions: DOC_PROSE_EXCEPTIONS,
    });
    for (const leak of leaks) {
      errors.push(
        makeIssue(
          relPath,
          leak.line,
          'prose',
          'glossary-avoid-leak',
          `Forbidden glossary synonym "${leak.match}" in ${relPath} (use "${leak.owner}" instead).`,
        ),
      );
    }
  }

  return { errors, docFilesChecked: docFiles.length };
}

/**
 * Runs all repo-only Software Factory deterministic checks.
 * @param {string} [repoRoot]
 */
export function validateFactoryRepo(repoRoot = REPO_ROOT) {
  const glossaryMatcher = loadGlossaryMatcher(repoRoot);
  const traceRes = validateFactoryTraces(repoRoot, glossaryMatcher);
  const ledgerRes = validateSimLedger(repoRoot, glossaryMatcher);
  const schemaRes = validateSchemaTemplates(repoRoot, glossaryMatcher);
  const docsRes = validateActiveFactoryDocs(repoRoot, glossaryMatcher);

  const errors = [
    ...traceRes.errors,
    ...ledgerRes.errors,
    ...schemaRes.errors,
    ...docsRes.errors,
  ];

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      traceFiles: traceRes.checkedFiles,
      frozenRows: traceRes.frozenRows,
      strictRows: traceRes.strictRows,
      simLedgerEntries: ledgerRes.entryCount,
      docFilesChecked: docsRes.docFilesChecked,
    },
  };
}

function collectSkillFilesMap(rootDir) {
  const map = new Map();
  if (!fs.existsSync(rootDir)) return map;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, abs).split(path.sep).join('/');
        const buf = fs.readFileSync(abs);
        map.set(rel, { bytes: buf.length, sha256: sha256Hex(buf) });
      }
    }
  }

  walk(rootDir);
  return map;
}

/**
 * Checks read-only parity of host `SOUL.md` charters and managed skills under `<homeDir>/.orca/bots`.
 * @param {{ repoRoot?: string; homeDir?: string }} [options]
 */
export function checkHostParity({
  repoRoot = REPO_ROOT,
  homeDir = os.homedir(),
} = {}) {
  const errors = [];
  const botsRoot = path.join(homeDir, '.orca/bots');
  if (!fs.existsSync(botsRoot)) {
    errors.push(
      makeIssue(
        botsRoot,
        1,
        'botsRoot',
        'host-bots-dir-missing',
        `Missing Orca bots directory at ${botsRoot}. Run: bash scripts/sync-nas-bots.sh`,
      ),
    );
    return { ok: false, errors, checkedBots: 0 };
  }

  const homesByName = new Map();
  for (const entry of fs.readdirSync(botsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const botDir = path.join(botsRoot, entry.name);
    const botJsonPath = path.join(botDir, 'bot.json');
    if (!fs.existsSync(botJsonPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(botJsonPath, 'utf8'));
      if (typeof meta?.name === 'string' && meta.name.trim()) {
        const list = homesByName.get(meta.name) ?? [];
        list.push(botDir);
        homesByName.set(meta.name, list);
      }
    } catch (err) {
      errors.push(
        makeIssue(botJsonPath, 1, 'bot.json', 'host-bot-json-invalid', `Invalid bot.json: ${err.message}`),
      );
    }
  }

  let checkedBots = 0;

  for (const { roleKey, botName } of HOST_BOT_ROSTER) {
    const matchedHomes = homesByName.get(botName) ?? [];
    if (matchedHomes.length === 0) {
      errors.push(
        makeIssue(
          botsRoot,
          1,
          botName,
          'host-bot-home-missing',
          `No bot.json home matched "${botName}" under ${botsRoot}. Run: bash scripts/sync-nas-bots.sh`,
        ),
      );
      continue;
    }
    if (matchedHomes.length > 1) {
      errors.push(
        makeIssue(
          botsRoot,
          1,
          botName,
          'host-bot-home-duplicate',
          `Duplicate bot.json homes matched "${botName}": ${matchedHomes.join(', ')}`,
        ),
      );
      continue;
    }

    const botHome = matchedHomes[0];
    checkedBots += 1;

    const repoSoulPath = path.join(repoRoot, 'docs/factory/bots', roleKey, 'SOUL.md');
    const hostSoulPath = path.join(botHome, 'SOUL.md');
    if (!fs.existsSync(hostSoulPath)) {
      errors.push(
        makeIssue(
          hostSoulPath,
          1,
          'SOUL.md',
          'host-soul-missing',
          `Missing host SOUL.md for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
        ),
      );
    } else {
      const repoSha = sha256Hex(fs.readFileSync(repoSoulPath));
      const hostSha = sha256Hex(fs.readFileSync(hostSoulPath));
      if (repoSha !== hostSha) {
        errors.push(
          makeIssue(
            hostSoulPath,
            1,
            'SOUL.md',
            'host-soul-drift',
            `SOUL.md drift for "${botName}" (repo ${repoSha.slice(0, 12)} vs host ${hostSha.slice(0, 12)}). Run: bash scripts/sync-nas-bots.sh`,
          ),
        );
      }
    }

    for (const skillName of MANAGED_SKILL_NAMES) {
      const repoSkillDir = path.join(repoRoot, 'docs/factory/skills', skillName);
      const hostSkillDir = path.join(botHome, 'skills', skillName);
      const expectedFiles = collectSkillFilesMap(repoSkillDir);

      if (!fs.existsSync(hostSkillDir)) {
        errors.push(
          makeIssue(
            hostSkillDir,
            1,
            skillName,
            'host-skill-missing',
            `Missing managed skill "${skillName}" for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
          ),
        );
        continue;
      }

      const actualFiles = collectSkillFilesMap(hostSkillDir);
      for (const [relFile, exp] of expectedFiles.entries()) {
        const act = actualFiles.get(relFile);
        if (!act) {
          errors.push(
            makeIssue(
              path.join(hostSkillDir, relFile),
              1,
              skillName,
              'host-skill-file-missing',
              `Missing managed skill file "${skillName}/${relFile}" for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
            ),
          );
        } else if (act.sha256 !== exp.sha256 || act.bytes !== exp.bytes) {
          errors.push(
            makeIssue(
              path.join(hostSkillDir, relFile),
              1,
              skillName,
              'host-skill-file-drift',
              `Byte/SHA-256 drift in "${skillName}/${relFile}" for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
            ),
          );
        }
      }

      for (const relFile of actualFiles.keys()) {
        if (!expectedFiles.has(relFile)) {
          errors.push(
            makeIssue(
              path.join(hostSkillDir, relFile),
              1,
              skillName,
              'host-skill-extra-file',
              `Unexpected extra file "${skillName}/${relFile}" in managed skill folder for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
            ),
          );
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    checkedBots,
  };
}

function isRenderAffectingPath(relPath) {
  const normalized = String(relPath ?? '').replace(/\\/g, '/').trim();
  if (!normalized) return false;
  const isSrcPath = normalized.startsWith('src/');
  const isSrcTest =
    isSrcPath &&
    (normalized.includes('/__tests__/') ||
      /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(normalized));
  if (isSrcTest) {
    return false;
  }
  if (
    isSrcPath ||
    normalized === 'index.html' ||
    normalized.startsWith('public/') ||
    /^vite\.config\./.test(normalized) ||
    normalized.startsWith('docs/factory/traces/') ||
    normalized.startsWith('docs/reference/')
  ) {
    return true;
  }
  return false;
}

function parseMarkdownTableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
    return null;
  }
  return trimmed
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim());
}

const LEGACY_PRE_PR22_CANONICAL_EVIDENCE_SCENES = [
  'stage-daylight',
  'inspector-cyber',
  'space-edit-watercolor',
  'squads-synergy-dex',
];

const CANONICAL_EVIDENCE_SCENES = [
  'stage-daylight',
  'inspector-cyber',
  'space-edit-watercolor',
  'role-codex',
];

/**
 * Selects the canonical 4-scene evidence matrix by PR epoch.
 * Historical PRs < 22 predate Issue #3 / `role-codex` and used `squads-synergy-dex`.
 * PRs >= 22 (and unknown PR numbers) strictly require `role-codex`.
 * @param {number | null | undefined} prNumber
 */
function getRequiredCanonicalEvidenceScenes(prNumber) {
  const num = prNumber === null || prNumber === undefined ? Number.NaN : Number(prNumber);
  if (Number.isInteger(num) && num > 0 && num < 22) {
    return LEGACY_PRE_PR22_CANONICAL_EVIDENCE_SCENES;
  }
  return CANONICAL_EVIDENCE_SCENES;
}

const TYPE6_HTML_BLOCK_RE =
  /^[ ]{0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul|template|noscript|svg|math)(?=[\s/>]|$)/i;

const TYPE7_HTML_BLOCK_RE = /^[ ]{0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*)?>[ \t]*$/;

const RAW_HTML_CONTAINER_TAGS = new Set([
  'div',
  'details',
  'summary',
  'section',
  'article',
  'aside',
  'main',
  'header',
  'footer',
  'nav',
  'p',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
  'blockquote',
  'ul',
  'ol',
  'li',
  'dl',
  'dd',
  'dt',
  'fieldset',
  'form',
  'figure',
  'figcaption',
  'dialog',
  'template',
  'noscript',
  'svg',
  'math',
]);

/**
 * CommonMark §2.4 ASCII punctuation characters eligible for backslash escaping.
 * @param {string} ch
 */
function isAsciiPunctuation(ch) {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 33 && code <= 47) ||
    (code >= 58 && code <= 64) ||
    (code >= 91 && code <= 96) ||
    (code >= 123 && code <= 126)
  );
}

/**
 * Computes CommonMark leading column indentation expanding tabs to 4-column stops.
 * @param {string} line
 */
function getLeadingIndentCols(line) {
  let cols = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === ' ') {
      cols += 1;
    } else if (ch === '\t') {
      cols += 4 - (cols % 4);
    } else {
      break;
    }
  }
  return cols;
}

/**
 * Finds the end index (exclusive) of a CommonMark backtick inline-code span starting at `startIdx`
 * within `maxLimit`, or returns -1 if no matching k-backtick closing run exists.
 * @param {string} text
 * @param {number} startIdx
 * @param {number} maxLimit
 */
function findInlineCodeSpanEnd(text, startIdx, maxLimit) {
  let runEnd = startIdx;
  while (runEnd < maxLimit && text[runEnd] === '`') {
    runEnd += 1;
  }
  const k = runEnd - startIdx;
  if (k <= 0) return -1;

  let scan = runEnd;
  while (scan < maxLimit) {
    if (text[scan] === '`') {
      let closeEnd = scan;
      while (closeEnd < maxLimit && text[closeEnd] === '`') {
        closeEnd += 1;
      }
      if (closeEnd - scan === k && (closeEnd >= text.length || text[closeEnd] !== '`')) {
        return closeEnd;
      }
      scan = closeEnd;
    } else {
      scan += 1;
    }
  }
  return -1;
}

/**
 * Masks backslash-escaped ASCII punctuation and matched inline backtick code spans on a single line
 * so raw-HTML block/container scanners ignore `\<div>` and `` `<div>` `` while catching `\\<div>` and `` \`<div> ``.
 * @param {string} line
 */
function stripInlineCodeSpansFromLine(line) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '\\' && i + 1 < line.length && isAsciiPunctuation(line[i + 1])) {
      out += '__';
      i += 2;
      continue;
    }
    if (line[i] === '`') {
      const endIdx = findInlineCodeSpanEnd(line, i, line.length);
      if (endIdx !== -1) {
        out += ' '.repeat(endIdx - i);
        i = endIdx;
        continue;
      }
      let runEnd = i;
      while (runEnd < line.length && line[runEnd] === '`') runEnd += 1;
      out += line.slice(i, runEnd);
      i = runEnd;
      continue;
    }
    out += line[i];
    i += 1;
  }
  return out;
}

/**
 * CommonMark-faithful block/inline precedence stripper:
 * 1. Fenced code blocks (0-3 leading spaces or blockquoted fences)
 * 2. §4.4 indented code blocks (before HTML comment/block scanning so `    <!--` or `    <div>` renders as code)
 * 3. §2.4 backslash escapes + inline code spans + Type 1-5 HTML blocks (`\<!--` / `` `<!--` `` preserved; `\\<!--` / `` \`<!-- `` stripped)
 * 4. Type 6-7 HTML blocks and raw HTML container blocks across blank lines (`\<div>` preserved; `<div>` / `\\<div>` stripped)
 * @param {string} markdown
 */
function stripMarkdownCommentsAndFences(markdown) {
  const rawLines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const unfencedLines = [];
  /** @type {{ char: string; len: number; quoteDepth: number } | null} */
  let inFence = null;

  for (const line of rawLines) {
    if (inFence) {
      if (inFence.quoteDepth > 0) {
        let rem = line;
        let q = 0;
        while (q < inFence.quoteDepth) {
          const m = /^[ ]{0,3}>[ ]?(.*)$/.exec(rem);
          if (!m) break;
          rem = m[1];
          q += 1;
        }
        if (q < inFence.quoteDepth) {
          inFence = null;
        } else {
          const closeRe = new RegExp(`^[ ]{0,3}${inFence.char}{${inFence.len},}[ ]*$`);
          if (closeRe.test(rem)) {
            inFence = null;
          }
          unfencedLines.push('');
          continue;
        }
      } else {
        const closeRe = new RegExp(`^[ ]{0,3}${inFence.char}{${inFence.len},}[ ]*$`);
        if (closeRe.test(line)) {
          inFence = null;
        }
        unfencedLines.push('');
        continue;
      }
    }

    const quotedOpenMatch =
      /^[ ]{0,3}((?:>[ ]?)+)[ ]{0,3}(`{3,})[^`]*$/.exec(line) ||
      /^[ ]{0,3}((?:>[ ]?)+)[ ]{0,3}(~{3,}).*$/.exec(line);
    if (quotedOpenMatch) {
      const quoteDepth = (quotedOpenMatch[1].match(/>/g) ?? []).length;
      inFence = { char: quotedOpenMatch[2][0], len: quotedOpenMatch[2].length, quoteDepth };
      unfencedLines.push('');
      continue;
    }

    const openMatch = /^[ ]{0,3}(`{3,})[^`]*$/.exec(line) || /^[ ]{0,3}(~{3,}).*$/.exec(line);
    if (openMatch) {
      inFence = { char: openMatch[1][0], len: openMatch[1].length, quoteDepth: 0 };
      unfencedLines.push('');
      continue;
    }

    unfencedLines.push(line);
  }

  // Pass 2: CommonMark §4.4 indented code blocks before scanning Type 1-5/6-7 HTML blocks
  const unindentedLines = [];
  let canStartIndentedCode = true;
  /** @type {number | null} */
  let listContentIndent = null;

  for (const line of unfencedLines) {
    if (/^[ \t]*$/.test(line)) {
      unindentedLines.push('');
      canStartIndentedCode = true;
      continue;
    }

    const indentCols = getLeadingIndentCols(line);
    if (listContentIndent !== null && indentCols < listContentIndent) {
      listContentIndent = null;
    }
    const requiredCodeIndent = listContentIndent !== null ? listContentIndent + 4 : 4;

    if (canStartIndentedCode && indentCols >= requiredCodeIndent) {
      unindentedLines.push('');
      continue;
    }

    unindentedLines.push(line);

    const isAtxHeading = /^[ ]{0,3}#{1,6}(?:[ \t]|$)/.test(line);
    const isThematicBreak = /^[ ]{0,3}(?:([-*_])(?:[ \t]*\1){2,})[ \t]*$/.test(line);
    if (isAtxHeading || isThematicBreak) {
      canStartIndentedCode = true;
      continue;
    }

    const listMatch = /^([ ]{0,3})([-*+]|\d{1,9}[.)])([ \t]*)(.*)$/.exec(line);
    const baseThreshold = listContentIndent ?? 0;
    if (
      listMatch &&
      getLeadingIndentCols(listMatch[1]) - baseThreshold <= 3 &&
      (listMatch[3].length > 0 || listMatch[4].length === 0)
    ) {
      const markerCols = getLeadingIndentCols(listMatch[1]) + listMatch[2].length;
      let wsCols = 0;
      let col = markerCols;
      for (const wch of listMatch[3]) {
        const adv = wch === '\t' ? 4 - (col % 4) : 1;
        wsCols += adv;
        col += adv;
      }
      const paddedCols = wsCols === 0 || wsCols >= 5 ? 1 : wsCols;
      listContentIndent = markerCols + paddedCols;
      canStartIndentedCode = false;
      continue;
    }

    canStartIndentedCode = false;
  }

  // Pass 3: Character-level §2.4 backslash escapes + inline code spans + Type 1-5 HTML blocks
  const text = unindentedLines.join('\n');
  let type15Stripped = '';
  let i = 0;

  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length && isAsciiPunctuation(text[i + 1])) {
      type15Stripped += text.slice(i, i + 2);
      i += 2;
      continue;
    }

    if (text[i] === '`') {
      const rest = text.slice(i);
      let runEnd = i;
      while (runEnd < text.length && text[runEnd] === '`') runEnd += 1;
      const blankMatch = /\n[ \t]*\n/.exec(text.slice(runEnd));
      const limit = blankMatch ? runEnd + blankMatch.index : text.length;
      const matchedCloseEnd = findInlineCodeSpanEnd(text, i, limit);
      if (matchedCloseEnd !== -1) {
        type15Stripped += text.slice(i, matchedCloseEnd);
        i = matchedCloseEnd;
        continue;
      }
      type15Stripped += rest.slice(0, runEnd - i);
      i = runEnd;
      continue;
    }

    if (text.startsWith('<!--', i)) {
      const closeIdx = text.indexOf('-->', i + 4);
      if (closeIdx === -1) break;
      if (text.slice(i, closeIdx + 3).includes('\n')) type15Stripped += '\n';
      i = closeIdx + 3;
      continue;
    }

    if (text.startsWith('<![CDATA[', i)) {
      const closeIdx = text.indexOf(']]>', i + 9);
      if (closeIdx === -1) break;
      if (text.slice(i, closeIdx + 3).includes('\n')) type15Stripped += '\n';
      i = closeIdx + 3;
      continue;
    }

    if (text.startsWith('<?', i)) {
      const closeIdx = text.indexOf('?>', i + 2);
      if (closeIdx === -1) break;
      if (text.slice(i, closeIdx + 2).includes('\n')) type15Stripped += '\n';
      i = closeIdx + 2;
      continue;
    }

    if (text[i] === '<' && /^<![A-Za-z]/.test(text.slice(i, i + 3))) {
      const closeIdx = text.indexOf('>', i + 2);
      if (closeIdx === -1) break;
      if (text.slice(i, closeIdx + 1).includes('\n')) type15Stripped += '\n';
      i = closeIdx + 1;
      continue;
    }

    if (text[i] === '<') {
      const type1Open = /^<(pre|script|style|textarea)(?=[\s/>]|$)/i.exec(text.slice(i, i + 16));
      if (type1Open) {
        const closeRe = new RegExp(`</${type1Open[1]}(?:\\s[^>]*)?>`, 'i');
        const closeMatch = closeRe.exec(text.slice(i + type1Open[0].length));
        if (!closeMatch) break;
        const endPos = i + type1Open[0].length + closeMatch.index + closeMatch[0].length;
        if (text.slice(i, endPos).includes('\n')) type15Stripped += '\n';
        i = endPos;
        continue;
      }
    }

    type15Stripped += text[i];
    i += 1;
  }

  // Pass 4: CommonMark Type 6-7 HTML blocks and raw HTML container tags across blank lines
  const lines = type15Stripped.split('\n');
  const finalLines = [];
  let inType67Block = false;
  /** @type {string[]} */
  const containerStack = [];

  for (const line of lines) {
    if (/^\s*$/.test(line)) {
      inType67Block = false;
      finalLines.push('');
      continue;
    }

    const isIndentedCode = /^(?: {4,}|\t)/.test(line);
    const lineNoCode = stripInlineCodeSpansFromLine(line);
    const startsType67 =
      !isIndentedCode &&
      (TYPE6_HTML_BLOCK_RE.test(lineNoCode) || TYPE7_HTML_BLOCK_RE.test(lineNoCode));

    const wasInsideContainer = containerStack.length > 0;
    let hadContainerTagOnLine = false;

    if (!isIndentedCode) {
      const tagRe = /<(\/)?([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?(\/?)>/g;
      for (const m of lineNoCode.matchAll(tagRe)) {
        const isClosing = Boolean(m[1]);
        const tagName = m[2].toLowerCase();
        const isSelfClosing = m[3] === '/';
        if (!RAW_HTML_CONTAINER_TAGS.has(tagName)) continue;
        hadContainerTagOnLine = true;
        if (isSelfClosing) continue;
        if (!isClosing) {
          containerStack.push(tagName);
        } else {
          for (let idx = containerStack.length - 1; idx >= 0; idx--) {
            if (containerStack[idx] === tagName) {
              containerStack.splice(idx, 1);
              break;
            }
          }
        }
      }
    }

    if (startsType67) {
      inType67Block = true;
    }

    if (inType67Block || wasInsideContainer || containerStack.length > 0 || hadContainerTagOnLine) {
      finalLines.push('');
      continue;
    }

    finalLines.push(line);
  }

  return finalLines.join('\n');
}

/**
 * Checks whether an evidence image filename corresponds to a row's Scene & Viewport.
 * @param {string} fileName
 * @param {string} sceneSlug
 * @param {{ isCanonicalDesktop: boolean; isCanonicalMobile: boolean; isDesktopKind: boolean; isMobileKind: boolean }} viewportInfo
 */
function matchesExpectedEvidenceFilename(fileName, sceneSlug, viewportInfo) {
  const lower = fileName.toLowerCase();
  if (viewportInfo.isCanonicalDesktop) {
    return lower === `${sceneSlug}-desktop.png`;
  }
  if (viewportInfo.isCanonicalMobile) {
    return lower === `${sceneSlug}-mobile.png`;
  }
  if (lower === `${sceneSlug}.png`) {
    return true;
  }
  if (!lower.startsWith(`${sceneSlug}-`) || !lower.endsWith('.png')) {
    return false;
  }
  const viewportId = lower.slice(sceneSlug.length + 1, -4);
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(viewportId)) {
    return false;
  }
  if (viewportInfo.isDesktopKind && viewportId === 'mobile') {
    return false;
  }
  if (viewportInfo.isMobileKind && viewportId === 'desktop') {
    return false;
  }
  return true;
}

const SHELL_CONTROL_LABEL_RE =
  /^(?:Hard\s+Rule\s+9\s+)?(?:Redesign-PR\s+Control\s+Clause|Same-Shell\s+Control(?:\s+Note)?|Untouched[- ]Shell\s+Control(?:\s+Note)?|Unchanged[- ]Shell\s+Control(?:\s+Note)?)\b/i;

const SCENE_CONTROL_LABEL_RE =
  /^(?:Hard\s+Rule\s+9\s+)?(?:Same-Theme\s+Control(?:\s+Scene(?:s)?|\s+Shot(?:s)?|\s+Note)?|Control\s+Scene(?:s)?(?:\s+Note)?|Control\s+Shot(?:s)?(?:\s+Note)?)\b/i;

const NO_CONTROL_NEGATION_RE =
  /\b(?:no\s+(?:unchanged|untouched)\s+shell(?:\s+(?:or|and|\/)\s+control)?\b|no\s+(?:desktop|mobile)\s+(?:unchanged\s+|untouched\s+|same-shell\s+)?control\b|no\s+(?:same-theme|same-shell|unchanged|untouched)?\s*control(?:\s+(?:scene|shot|shell|baseline|row)s?)?\s+(?:was|were|is|are|captured|included|provided|present|available|exists?)\b|no\s+(?:same-theme|same-shell|unchanged|untouched)?\s*control(?:\s+(?:scene|shot|shell|baseline|row)s?)?(?:\s*[.,;!?]|\s*$)|without\s+(?:a\s+|any\s+)?(?:unchanged\s+|untouched\s+)?control\b|none\s+captured\b|no\s+baseline(?:\s+(?:was|were|captured|included|provided|available))?\b|control(?:\s+(?:scene|shot|shell|baseline|row)s?)?\s+(?:was|were)\s+(?:not\s+captured|omitted|skipped)\b|zero\s+control(?:s|\s+scenes?|\s+shots?)\b)\b/i;

/**
 * Extracts multi-line Shell-Control and Scene-Control blocks up to the Markdown table, next heading, or HR.
 * @param {string} cleanBody
 * @returns {Array<{ mode: 'shell' | 'scene'; plainFull: string; plainBody: string }>}
 */
function extractControlClauseBlocks(cleanBody) {
  const lines = cleanBody.split('\n');
  /** @type {Array<{ mode: 'shell' | 'scene'; plainFull: string; plainBody: string }>} */
  const blocks = [];

  for (let i = 0; i < lines.length; i++) {
    if (/^(?: {4,}|\t)/.test(lines[i])) continue;
    const strippedPrefix = lines[i]
      .trim()
      .replace(/^(?:>\s*)+/, '')
      .replace(/^(?:[-*+]\s+|#{1,6}\s+)/, '')
      .replace(/[*_`]/g, '')
      .trim();

    /** @type {'shell' | 'scene' | null} */
    let mode = null;
    if (SHELL_CONTROL_LABEL_RE.test(strippedPrefix)) {
      mode = 'shell';
    } else if (SCENE_CONTROL_LABEL_RE.test(strippedPrefix)) {
      mode = 'scene';
    }
    if (!mode) continue;

    const collected = [lines[i]];
    for (let j = i + 1; j < lines.length; j++) {
      const nextTrimmed = lines[j].trim();
      if (nextTrimmed.startsWith('|') || /^#{1,6}\s+/.test(nextTrimmed) || /^[-*_]{3,}$/.test(nextTrimmed)) {
        break;
      }
      collected.push(lines[j]);
    }

    const plainFull = collected
      .map((l) =>
        l
          .replace(/^\s*(?:>\s*)+/, '')
          .replace(/[*`]/g, '')
          .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, ''),
      )
      .join('\n')
      .trim();
    const firstColonIdx = plainFull.indexOf(':');
    const plainBody =
      firstColonIdx !== -1 && firstColonIdx < 100
        ? plainFull.slice(firstColonIdx + 1).trim()
        : plainFull;

    blocks.push({ mode, plainFull, plainBody });
  }

  return blocks;
}

const SHELL_REDESIGN_TERM_RE =
  /\b(?:redesign(?:ed|ing|s)?|overhaul(?:ed|ing|s)?|refactor(?:ed|ing|s)?|rewrit(?:e|es|ten|ing)|updated|changed|replaced|modified|refresh(?:ed|ing)?|re-?layout|restyl(?:ed|ing)?|revamp(?:ed|ing)?|new\s+shell)\b/i;

const SHELL_CONTROL_TERM_RE =
  /\b(?:unchanged|untouched|unmodified|preserved|intact|same-shell\s+control|control\s+shell|is\s+the\s+control|as\s+(?:the\s+)?(?:untouched\s+|unchanged\s+|same-shell\s+)?control)\b/i;

const PERCENT_LEFT_ALLOWED = '`*([{"\'“”‘’«»=:;/|–—';
const PERCENT_RIGHT_ALLOWED = '`*_)]}"\'”’».,;:!?/|–—';

/**
 * Unified `%`-character tokenizer and validator after neutralizing `https?://` URLs:
 * enforces 100% `%`-character conservation with strict unsigned canonical decimals (`/^\d+(?:\.\d+)?$/`)
 * in [0, 100] and explicit left/right token boundaries (supporting curly quotes `“”‘’«»` and `=` wrappers,
 * rejecting `.80%`, `“.80%”`, `diff=.80%`, `1e2%`, `1e-2%`, `-0.06%`, `diff=-0.06%`, `“-0.06%”`, `+0.80%`,
 * `abc1.20%`, `1,20%`, `1_00%`, `0x1%`, `NaN%`, `Infinity%`, `~0.06%`, `1.20%abc`, `1.20%5`, bare `%`, `“%”`, `diff=%`, and `> 100%`).
 * @param {string} rawText
 * @returns {{ ok: boolean; sanitizedText: string; rawPercentCount: number; tokens: Array<{ idx: number; len: number; val: number; rawPrefix: string }> }}
 */
function extractValidatedPercentTokens(rawText) {
  const sanitizedText = String(rawText ?? '').replace(
    /https?:\/\/[^\s)>\]"']+/gi,
    (m) => ' '.repeat(m.length),
  );
  /** @type {number[]} */
  const rawPercentIndices = [];
  for (let i = 0; i < sanitizedText.length; i++) {
    if (sanitizedText[i] === '%') {
      rawPercentIndices.push(i);
    }
  }

  /** @type {Array<{ idx: number; len: number; val: number; rawPrefix: string }>} */
  const tokens = [];
  let ok = true;

  for (const pctIdx of rawPercentIndices) {
    let numStart = pctIdx;
    while (numStart > 0 && /[0-9.]/.test(sanitizedText[numStart - 1])) {
      numStart -= 1;
    }

    const rawPrefix = sanitizedText.slice(numStart, pctIdx);
    if (!/^\d+(?:\.\d+)?$/.test(rawPrefix)) {
      ok = false;
      continue;
    }

    const prevChar = numStart > 0 ? sanitizedText[numStart - 1] : '';
    const prevPrevChar = numStart > 1 ? sanitizedText[numStart - 2] : '';
    const leftOk =
      prevChar === '' ||
      /\s/.test(prevChar) ||
      PERCENT_LEFT_ALLOWED.includes(prevChar) ||
      (prevChar === '_' && !/\d/.test(prevPrevChar)) ||
      (prevChar === ',' && !/\d/.test(prevPrevChar)) ||
      (prevChar === '-' && prevPrevChar === '%');
    if (!leftOk) {
      ok = false;
      continue;
    }

    const nextChar = pctIdx + 1 < sanitizedText.length ? sanitizedText[pctIdx + 1] : '';
    const nextNextChar = pctIdx + 2 < sanitizedText.length ? sanitizedText[pctIdx + 2] : '';
    const rightOk =
      nextChar === '' ||
      /\s/.test(nextChar) ||
      PERCENT_RIGHT_ALLOWED.includes(nextChar) ||
      (nextChar === '-' && /\d/.test(nextNextChar));
    if (!rightOk) {
      ok = false;
      continue;
    }

    const val = Number.parseFloat(rawPrefix);
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      ok = false;
      continue;
    }

    tokens.push({
      idx: numStart,
      len: pctIdx - numStart + 1,
      val,
      rawPrefix,
    });
  }

  if (tokens.length !== rawPercentIndices.length) {
    ok = false;
  }

  return {
    ok,
    sanitizedText,
    rawPercentCount: rawPercentIndices.length,
    tokens,
  };
}

/**
 * Splits a Shell-Control clause body into viewport-scoped segments.
 * @param {string} plainBody
 * @returns {string[]}
 */
function splitShellControlSegments(plainBody) {
  const majorSegments = plainBody.split(/\n+|;+|(?<!\bvs)\.(?=\s|$)/i);
  /** @type {string[]} */
  const out = [];

  for (const major of majorSegments) {
    const trimmedMajor = major.trim();
    if (!trimmedMajor) continue;
    const subSegments =
      /\bdesktop\b/i.test(trimmedMajor) && /\bmobile\b/i.test(trimmedMajor)
        ? trimmedMajor.split(
            /,+(?=\s|$)|\s+[—–]\s+(?!-?\d+(?:\.\d+)?%)|\s+(?:while(?:\s+keeping|\s+leaving)?|whereas|but|keeping|leaving)\s+|(?<!\b(?:desktop|mobile))\s+and\s+/i,
          )
        : [trimmedMajor];
    for (const seg of subSegments) {
      const s = seg.trim();
      if (s) out.push(s);
    }
  }

  return out;
}

/**
 * Resolves the single unambiguously declared unchanged/control shell ('desktop' or 'mobile') from plainBody.
 * Ambiguous or contradictory shell mentions return null (never falling back to checking "any" shell).
 * @param {string} plainBody
 * @returns {'desktop' | 'mobile' | null}
 */
function resolveShellControlViewport(plainBody) {
  let desktopRedesigned = false;
  let mobileRedesigned = false;
  let desktopControl = false;
  let mobileControl = false;

  for (const s of splitShellControlSegments(plainBody)) {
    const hasDesktop = /\bdesktop\b/i.test(s);
    const hasMobile = /\bmobile\b/i.test(s);
    const hasRedesign = SHELL_REDESIGN_TERM_RE.test(s);
    const hasControl = SHELL_CONTROL_TERM_RE.test(s);

    if (hasDesktop && hasMobile) {
      if (hasRedesign || hasControl) {
        return null;
      }
      continue;
    }
    if (hasDesktop) {
      if (hasRedesign && hasControl) return null;
      if (hasRedesign) desktopRedesigned = true;
      if (hasControl) desktopControl = true;
    }
    if (hasMobile) {
      if (hasRedesign && hasControl) return null;
      if (hasRedesign) mobileRedesigned = true;
      if (hasControl) mobileControl = true;
    }
  }

  if (desktopRedesigned && mobileControl && !mobileRedesigned && !desktopControl) {
    return 'mobile';
  }
  if (mobileRedesigned && desktopControl && !desktopRedesigned && !mobileControl) {
    return 'desktop';
  }
  return null;
}

/**
 * Finds candidate scene slugs occurring in `text` ordered by first appearance index.
 * @param {string} text
 * @param {string[]} candidateSlugs
 */
function findScenesInTextOrdered(text, candidateSlugs) {
  /** @type {Array<{ slug: string; index: number }>} */
  const found = [];
  for (const slug of candidateSlugs) {
    const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, 'i');
    const m = re.exec(text);
    if (m) {
      found.push({ slug, index: m.index });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.map((item) => item.slug);
}

/**
 * Splits a hard clause on scene boundaries cleanly:
 * - On `;` whenever both sides contain >= 1 scene (keeps single-scene `role-codex: Desktop ...; Mobile ...` intact).
 * - On `,` / `and` / `while` / `whereas` / `but` whenever both sides contain >= 1 scene AND >= 1 `%` occurrence.
 * @param {string} clause
 * @param {string[]} namedControlScenes
 */
function splitSceneControlHardClause(clause, namedControlScenes) {
  if (findScenesInTextOrdered(clause, namedControlScenes).length < 2) {
    return [clause];
  }
  const delimRe = /;\s*|,\s*|\s+(?:and|while|whereas|but)\s+/gi;
  /** @type {Array<{ start: number; end: number }>} */
  const splitCuts = [];
  let cursor = 0;

  for (const m of clause.matchAll(delimRe)) {
    const delimStart = m.index ?? 0;
    const delimEnd = delimStart + m[0].length;
    const isSemicolon = m[0].startsWith(';');
    const left = clause.slice(cursor, delimStart);
    const right = clause.slice(delimEnd);
    const leftScenes = findScenesInTextOrdered(left, namedControlScenes).length;
    const rightScenes = findScenesInTextOrdered(right, namedControlScenes).length;
    const leftReady =
      leftScenes >= 1 && (isSemicolon || extractValidatedPercentTokens(left).rawPercentCount >= 1);
    const rightReady =
      rightScenes >= 1 && (isSemicolon || extractValidatedPercentTokens(right).rawPercentCount >= 1);
    if (leftReady && rightReady) {
      splitCuts.push({ start: delimStart, end: delimEnd });
      cursor = delimEnd;
    }
  }

  if (splitCuts.length === 0) {
    return [clause];
  }
  const parts = [];
  let last = 0;
  for (const cut of splitCuts) {
    parts.push(clause.slice(last, cut.start).trim());
    last = cut.end;
  }
  parts.push(clause.slice(last).trim());
  return parts.filter(Boolean);
}

/**
 * Checks whether `validRows` has a captured row matching `(slug, viewport, targetPct ± 0.01%)`.
 * @param {Array<{ sceneSlug: string; isDesktopKind: boolean; isMobileKind: boolean; diffValue: number }>} validRows
 * @param {string} slug
 * @param {'desktop' | 'mobile' | null} viewport
 * @param {number} targetPct
 */
function matchesSceneRowPercentage(validRows, slug, viewport, targetPct) {
  return validRows.some((r) => {
    if (r.sceneSlug !== slug) return false;
    if (viewport === 'desktop' && !r.isDesktopKind) return false;
    if (viewport === 'mobile' && !r.isMobileKind) return false;
    return Number.isFinite(r.diffValue) && Math.abs(r.diffValue - targetPct) <= 0.01 + 1e-9;
  });
}

/**
 * Checks whether EVERY captured row of `slug` matches `targetPct ± 0.01%` (for unqualified single-scene claims).
 * @param {Array<{ sceneSlug: string; diffValue: number }>} validRows
 * @param {string} slug
 * @param {number} targetPct
 */
function matchesAllSceneRowsPercentage(validRows, slug, targetPct) {
  const sceneRows = validRows.filter((r) => r.sceneSlug === slug);
  return (
    sceneRows.length > 0 &&
    sceneRows.every((r) => Number.isFinite(r.diffValue) && Math.abs(r.diffValue - targetPct) <= 0.01 + 1e-9)
  );
}

/**
 * Splits a single-scene sub-clause into viewport-scoped sub-segments while preserving bare joint pairs
 * (`Desktop and Mobile`, `Desktop / Mobile`, `Desktop, Mobile`, `Desktop vs. Mobile`) as ambiguous single segments.
 * @param {string} subClause
 * @returns {string[]}
 */
function splitViewportScopedSubSegments(subClause) {
  /** @type {string[]} */
  const preserved = [];
  const masked = subClause.replace(
    /\b(?:Desktop\s*(?:\/|&|,+(?:\s*and)?|\band\b|\bvs\.?)\s*Mobile|Mobile\s*(?:\/|&|,+(?:\s*and)?|\band\b|\bvs\.?)\s*Desktop)\b/gi,
    (match) => {
      const idx = preserved.length;
      preserved.push(match);
      return `__JOINT_VP_${idx}__`;
    },
  );
  return masked
    .split(/\s*\/\s*|\s*,\s*|\s*;\s*|\s+\band\b\s+|\s+\bvs\.?\b\s+|\s+\bwhile\b\s+|\n+/i)
    .map((seg) => seg.replace(/__JOINT_VP_(\d+)__/g, (_, idx) => preserved[Number(idx)] ?? '').trim())
    .filter(Boolean);
}

/**
 * Strictly binds 100% of cited percentages in a single-scene clause to Desktop, Mobile, or all rows (unqualified),
 * rejecting malformed `%` tokens, out-of-range (> 2.50%) percentages, mismatched viewports, and ambiguous dual-viewport segments.
 * @param {string} subClause
 * @param {string} singleScene
 * @param {Array<{ sceneSlug: string; isDesktopKind: boolean; isMobileKind: boolean; diffValue: number }>} validRows
 * @param {(slug: string, vp: 'desktop' | 'mobile') => void} addSceneVp
 * @param {Set<string>} unqualifiedScenes
 */
function bindSingleSceneClause(subClause, singleScene, validRows, addSceneVp, unqualifiedScenes) {
  const clauseCheck = extractValidatedPercentTokens(subClause);
  if (!clauseCheck.ok) {
    return false;
  }
  const allPcts = clauseCheck.tokens;
  const clauseDesktop = /\bdesktop\b/i.test(subClause);
  const clauseMobile = /\bmobile\b/i.test(subClause);

  if (!clauseDesktop && !clauseMobile) {
    unqualifiedScenes.add(singleScene);
    return allPcts.every(
      (p) => p.val <= 2.5 && matchesAllSceneRowsPercentage(validRows, singleScene, p.val),
    );
  }

  const exclusiveClauseVp =
    clauseDesktop && !clauseMobile ? 'desktop' : clauseMobile && !clauseDesktop ? 'mobile' : null;

  let seenSegPctCount = 0;
  for (const seg of splitViewportScopedSubSegments(subClause)) {
    const segDesktop = /\bdesktop\b/i.test(seg);
    const segMobile = /\bmobile\b/i.test(seg);
    const segCheck = extractValidatedPercentTokens(seg);
    if (!segCheck.ok) {
      return false;
    }
    const segPcts = segCheck.tokens;
    seenSegPctCount += segPcts.length;

    if (segDesktop && segMobile) {
      addSceneVp(singleScene, 'desktop');
      addSceneVp(singleScene, 'mobile');
      if (segPcts.length > 0) {
        return false;
      }
      continue;
    }

    if (segDesktop) addSceneVp(singleScene, 'desktop');
    if (segMobile) addSceneVp(singleScene, 'mobile');

    if (segPcts.length > 0) {
      const segVp = segDesktop ? 'desktop' : segMobile ? 'mobile' : exclusiveClauseVp;
      if (!segVp) {
        return false;
      }
      const segOk = segPcts.every(
        (p) => p.val <= 2.5 && matchesSceneRowPercentage(validRows, singleScene, segVp, p.val),
      );
      if (!segOk) {
        return false;
      }
    }
  }

  return seenSegPctCount === clauseCheck.rawPercentCount;
}

/**
 * Validates substantive multi-line control prose strictly bound per scene (with ordered K-tuple or sub-segment viewport binding)
 * or strictly bound to the declared unchanged shell with 100% `%`-character conservation.
 * @param {string} cleanBody
 * @param {Array<{ sceneSlug: string; isCanonicalDesktop: boolean; isCanonicalMobile: boolean; isDesktopKind: boolean; isMobileKind: boolean; diffValue: number }>} validRows
 */
function hasSubstantiveBoundedControlClause(cleanBody, validRows) {
  const blocks = extractControlClauseBlocks(cleanBody);
  if (blocks.length === 0) {
    return false;
  }

  if (blocks.some((b) => NO_CONTROL_NEGATION_RE.test(b.plainFull))) {
    return false;
  }

  const rowScenes = Array.from(new Set(validRows.map((r) => r.sceneSlug)));

  for (const block of blocks) {
    const fullPctCheck = extractValidatedPercentTokens(block.plainFull);
    const bodyPctCheck = extractValidatedPercentTokens(block.plainBody);
    if (
      !fullPctCheck.ok ||
      !bodyPctCheck.ok ||
      fullPctCheck.rawPercentCount !== bodyPctCheck.rawPercentCount
    ) {
      continue;
    }

    const sanitizedBody = bodyPctCheck.sanitizedText;
    const compactBody = sanitizedBody.replace(/\s+/g, ' ').trim();
    if (compactBody.length < 30) {
      continue;
    }

    if (block.mode === 'shell') {
      const explainsNonzeroDiff =
        /\b(?:because|reflect(?:s|ing)?|due\s+to|caused\s+by|from|intentional(?:ly)?|only|explain(?:s|ing)?|non-?zero|diff(?:s|erence)?|delta(?:s)?|anti-?alias|sub-?pixel|font|hinting|harness|chrome|layout|border|padding|re-?render|shift|drift)\b/i.test(
          compactBody,
        );
      const controlViewport = resolveShellControlViewport(sanitizedBody);
      if (!explainsNonzeroDiff || !controlViewport) {
        continue;
      }

      const redesignedViewport = controlViewport === 'mobile' ? 'desktop' : 'mobile';
      const controlRows = validRows.filter((r) =>
        controlViewport === 'mobile' ? r.isMobileKind : r.isDesktopKind,
      );
      const redesignedRows = validRows.filter((r) =>
        redesignedViewport === 'mobile' ? r.isMobileKind : r.isDesktopKind,
      );
      if (
        controlRows.length === 0 ||
        !controlRows.every((r) => Number.isFinite(r.diffValue) && r.diffValue <= 1.0)
      ) {
        continue;
      }

      let citedMatchOk = true;
      let totalMatchedPcts = 0;
      /** @type {'control' | 'redesigned' | null} */
      let lastRole = null;
      const controlVpRe = controlViewport === 'mobile' ? /\bmobile\b/i : /\bdesktop\b/i;
      const redesignedVpRe = redesignedViewport === 'mobile' ? /\bmobile\b/i : /\bdesktop\b/i;

      for (const seg of splitShellControlSegments(sanitizedBody)) {
        const hasControlVp = controlVpRe.test(seg);
        const hasRedesignedVp = redesignedVpRe.test(seg);
        const segCheck = extractValidatedPercentTokens(seg);
        if (!segCheck.ok) {
          citedMatchOk = false;
          break;
        }
        const segPcts = segCheck.tokens;
        totalMatchedPcts += segPcts.length;

        if (hasControlVp && hasRedesignedVp) {
          if (segPcts.length > 0) {
            citedMatchOk = false;
            break;
          }
          lastRole = null;
          continue;
        }

        if (hasControlVp) {
          lastRole = 'control';
          const ok = segPcts.every(
            (p) =>
              p.val <= 1.0 &&
              controlRows.some((r) => Math.abs(r.diffValue - p.val) <= 0.01 + 1e-9),
          );
          if (!ok) {
            citedMatchOk = false;
            break;
          }
        } else if (hasRedesignedVp) {
          lastRole = 'redesigned';
          const ok = segPcts.every(
            (p) =>
              p.val <= 100 &&
              redesignedRows.some((r) => Math.abs(r.diffValue - p.val) <= 0.01 + 1e-9),
          );
          if (!ok) {
            citedMatchOk = false;
            break;
          }
        } else if (segPcts.length > 0) {
          if (lastRole !== 'control') {
            citedMatchOk = false;
            break;
          }
          const ok = segPcts.every(
            (p) =>
              p.val <= 1.0 &&
              controlRows.some((r) => Math.abs(r.diffValue - p.val) <= 0.01 + 1e-9),
          );
          if (!ok) {
            citedMatchOk = false;
            break;
          }
        }
      }

      if (!citedMatchOk || totalMatchedPcts !== bodyPctCheck.rawPercentCount) {
        continue;
      }

      return true;
    }

    if (block.mode === 'scene') {
      const namedControlScenes = findScenesInTextOrdered(block.plainFull, rowScenes);
      if (namedControlScenes.length === 0) {
        continue;
      }

      const explainsNonzeroDiff =
        /\b(?:because|reflect(?:s|ing)?|intentional(?:ly)?|expected|due\s+to|caused\s+by|targeted|updates?|changes?|adds?|modif(?:y|ies|ied)|non-?zero|delta(?:s)?|diff(?:s)?)\b/i.test(
          compactBody,
        );
      const statesInvariantsPreserved =
        /\b(?:preserv(?:e|es|ed|ing)|unchanged|untouched|intact|stable|identical|invariant(?:s)?|remain(?:s|ed|ing)?\s+(?:unchanged|untouched|intact|identical|pixel-identical|stable)|without\s+(?:altering|changing|affecting|regressing)|zero\s+regressions?)\b/i.test(
          compactBody,
        );
      if (!explainsNonzeroDiff || !statesInvariantsPreserved) {
        continue;
      }

      const hardClauses = sanitizedBody
        .split(/\n+|(?<!\bvs)\.(?=\s|$)/i)
        .map((s) => s.trim())
        .filter(Boolean);
      const subClauses = hardClauses.flatMap((hc) => splitSceneControlHardClause(hc, namedControlScenes));

      /** @type {Map<string, Set<'desktop' | 'mobile'>>} */
      const perSceneViewports = new Map();
      /** @type {Set<string>} */
      const unqualifiedScenes = new Set();
      const addSceneVp = (slug, vp) => {
        if (!vp) return;
        let set = perSceneViewports.get(slug);
        if (!set) {
          set = new Set();
          perSceneViewports.set(slug, set);
        }
        set.add(vp);
      };

      let bindingOk = true;
      let seenScenePctCount = 0;

      for (const subClause of subClauses) {
        const subCheck = extractValidatedPercentTokens(subClause);
        if (!subCheck.ok) {
          bindingOk = false;
          break;
        }
        seenScenePctCount += subCheck.rawPercentCount;

        const clauseScenes = findScenesInTextOrdered(subClause, namedControlScenes);
        const clauseDesktop = /\bdesktop\b/i.test(subClause);
        const clauseMobile = /\bmobile\b/i.test(subClause);
        const exclusiveClauseVp =
          clauseDesktop && !clauseMobile ? 'desktop' : clauseMobile && !clauseDesktop ? 'mobile' : null;

        const allPcts = subCheck.tokens;

        if (clauseScenes.length === 1) {
          if (
            !bindSingleSceneClause(
              subClause,
              clauseScenes[0],
              validRows,
              addSceneVp,
              unqualifiedScenes,
            )
          ) {
            bindingOk = false;
            break;
          }
        } else {
          const targetScenes = clauseScenes.length >= 2 ? clauseScenes : namedControlScenes;
          const kLen = targetScenes.length;

          if (kLen === 1) {
            if (
              !bindSingleSceneClause(
                subClause,
                targetScenes[0],
                validRows,
                addSceneVp,
                unqualifiedScenes,
              )
            ) {
              bindingOk = false;
              break;
            }
            continue;
          }

          if (allPcts.length === 0) {
            if (clauseScenes.length >= 2 && exclusiveClauseVp) {
              for (const s of clauseScenes) addSceneVp(s, exclusiveClauseVp);
            }
            continue;
          }

          if (allPcts.some((p) => p.val > 2.5)) {
            bindingOk = false;
            break;
          }

          const tupleRe =
            /(?:\b(Desktop|Mobile)\b\s+)?(\d+(?:\.\d+)?%(?:\s*\/\s*\d+(?:\.\d+)?%)+)(?:\s*\b(Desktop|Mobile)\b)?/gi;
          /** @type {Array<{ start: number; end: number; nums: number[]; vp: 'desktop' | 'mobile' | 'unqualified' }>} */
          const validTuples = [];
          for (const tm of subClause.matchAll(tupleRe)) {
            const nums = tm[2]
              .split('/')
              .map((part) => Number.parseFloat(part.trim().replace('%', '')))
              .filter((n) => Number.isFinite(n));
            if (nums.length !== kLen) continue;

            const preVp = tm[1] ? tm[1].toLowerCase() : null;
            const postVp = tm[3] ? tm[3].toLowerCase() : null;
            if (preVp && postVp && preVp !== postVp) {
              bindingOk = false;
              break;
            }
            const explicitTupleVp = preVp || postVp;
            /** @type {'desktop' | 'mobile' | 'unqualified' | null} */
            let resolvedTupleVp = null;
            if (explicitTupleVp === 'desktop' || explicitTupleVp === 'mobile') {
              resolvedTupleVp = explicitTupleVp;
            } else if (exclusiveClauseVp) {
              resolvedTupleVp = exclusiveClauseVp;
            } else if (!clauseDesktop && !clauseMobile) {
              resolvedTupleVp = 'unqualified';
            } else {
              bindingOk = false;
              break;
            }

            const start = tm.index ?? 0;
            validTuples.push({ start, end: start + tm[0].length, nums, vp: resolvedTupleVp });
          }

          if (!bindingOk) break;

          const allPctInValidTuples = allPcts.every((pm) =>
            validTuples.some((t) => pm.idx >= t.start && pm.idx + pm.len <= t.end),
          );
          if (validTuples.length === 0 || !allPctInValidTuples) {
            bindingOk = false;
            break;
          }

          for (const tuple of validTuples) {
            for (let idx = 0; idx < kLen; idx++) {
              const s = targetScenes[idx];
              const pctVal = tuple.nums[idx];
              if (!Number.isFinite(pctVal) || pctVal < 0 || pctVal > 2.5) {
                bindingOk = false;
                break;
              }
              if (tuple.vp === 'unqualified') {
                unqualifiedScenes.add(s);
                if (!matchesAllSceneRowsPercentage(validRows, s, pctVal)) {
                  bindingOk = false;
                  break;
                }
              } else {
                addSceneVp(s, tuple.vp);
                if (!matchesSceneRowPercentage(validRows, s, tuple.vp, pctVal)) {
                  bindingOk = false;
                  break;
                }
              }
            }
            if (!bindingOk) break;
          }
        }

        if (!bindingOk) break;
      }

      if (!bindingOk || seenScenePctCount !== bodyPctCheck.rawPercentCount) {
        continue;
      }

      const allNamedScenesBounded = namedControlScenes.every((slug) => {
        const sceneRows = validRows.filter((r) => r.sceneSlug === slug);
        if (unqualifiedScenes.has(slug)) {
          return sceneRows.length > 0 && sceneRows.every((r) => Number.isFinite(r.diffValue) && r.diffValue <= 2.5);
        }
        const vpSet = perSceneViewports.get(slug);
        if (vpSet && vpSet.size === 1 && vpSet.has('desktop')) {
          const desktopRows = sceneRows.filter((r) => r.isDesktopKind);
          if (desktopRows.length === 0) return false;
          const canonical = desktopRows.filter((r) => r.isCanonicalDesktop);
          const checkSet = canonical.length > 0 ? canonical : desktopRows;
          return checkSet.every((r) => Number.isFinite(r.diffValue) && r.diffValue <= 2.5);
        }
        if (vpSet && vpSet.size === 1 && vpSet.has('mobile')) {
          const mobileRows = sceneRows.filter((r) => r.isMobileKind);
          if (mobileRows.length === 0) return false;
          const canonical = mobileRows.filter((r) => r.isCanonicalMobile);
          const checkSet = canonical.length > 0 ? canonical : mobileRows;
          return checkSet.every((r) => Number.isFinite(r.diffValue) && r.diffValue <= 2.5);
        }
        return sceneRows.length > 0 && sceneRows.every((r) => Number.isFinite(r.diffValue) && r.diffValue <= 2.5);
      });

      if (allNamedScenesBounded) {
        return true;
      }
    }
  }

  return false;
}

function extractEvidenceImageUrl(cellText, prNumber, headOid, expectedKind) {
  const imgMatch = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i.exec(cellText);
  if (!imgMatch) {
    return { ok: false, rule: 'pr-missing-evidence-img', reason: `Missing <img> tag in ${expectedKind} cell.` };
  }
  const src = imgMatch[1].trim();
  const urlRe = /^https:\/\/raw\.githubusercontent\.com\/lance-r17\/neuet-agent-studio\/ui-evidence\/pr-(\d+)\/([0-9a-f]{7,40})\/(before|after)\/([a-zA-Z0-9_.-]+\.png)$/i;
  const m = urlRe.exec(src);
  if (!m) {
    return {
      ok: false,
      rule: 'pr-invalid-visual-evidence-url',
      reason: `Invalid ${expectedKind} image URL "${src}" (must point to lance-r17/neuet-agent-studio ui-evidence/pr-${prNumber}/<sha>/${expectedKind}/*.png).`,
    };
  }
  if (Number(m[1]) !== Number(prNumber)) {
    return {
      ok: false,
      rule: 'pr-invalid-visual-evidence-url',
      reason: `${expectedKind} image URL targets PR #${m[1]} instead of PR #${prNumber}.`,
    };
  }
  if (m[3].toLowerCase() !== expectedKind) {
    return {
      ok: false,
      rule: 'pr-invalid-visual-evidence-url',
      reason: `${expectedKind} cell image URL must reference /${expectedKind}/ directory, got /${m[3]}/.`,
    };
  }
  const urlSha = m[2].toLowerCase();
  const expectedShort7 = headOid.slice(0, 7);
  const shaOk =
    urlSha.length === 40
      ? urlSha === headOid
      : urlSha.length === 7 && urlSha === expectedShort7;
  if (!shaOk) {
    return {
      ok: false,
      rule: 'pr-stale-visual-evidence-url',
      reason: `${expectedKind} image URL SHA "${urlSha}" does not match PR headRefOid "${headOid}".`,
    };
  }
  return { ok: true, url: src, fileName: m[4] };
}

/**
 * Verifies PR Visual Evidence SHA + table or explicit zero-render-delta Hard Rule 9 Exemption.
 * @param {{
 *   number: number;
 *   headRefOid: string;
 *   headRefName?: string;
 *   state?: string;
 *   body?: string;
 *   files?: Array<{ path: string } | string>;
 * }} prData
 */
export function verifyPrEvidence(prData) {
  const errors = [];
  if (!prData || typeof prData !== 'object') {
    errors.push(makeIssue('pr', 1, 'prData', 'pr-unverified', 'Missing PR payload.'));
    return { ok: false, mode: 'unverified', renderFiles: [], errors };
  }

  const headOid = String(prData.headRefOid ?? '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(headOid)) {
    errors.push(makeIssue('pr', 1, 'headRefOid', 'pr-invalid-head', `Invalid headRefOid: ${headOid}`));
  }

  const filePaths = Array.isArray(prData.files)
    ? prData.files.map((f) => (typeof f === 'string' ? f : f?.path)).filter(Boolean)
    : [];
  const renderFiles = filePaths.filter(isRenderAffectingPath);
  const body = stripMarkdownCommentsAndFences(String(prData.body ?? ''));
  const requiredCanonicalScenes = getRequiredCanonicalEvidenceScenes(prData.number);
  const requiredCanonicalSceneSet = new Set(requiredCanonicalScenes);

  const headingRe = /^[ ]{0,3}###\s+Visual Evidence\s+\(`[^`]+`\s+@\s+`([0-9a-f]{7,40})`\s*->\s*`HEAD`\s+@\s+`([0-9a-f]{7,40})`(?:,\s*[^)\n]+)?\)\s*$/gim;
  const evidenceMatches = Array.from(body.matchAll(headingRe));

  const exemptionHeadingRe = /^[ ]{0,3}#{2,4}\s+[^\n]*Hard Rule 9[^\n]*\b(?:Exemption|exempt)\b[^\n]*$/im;
  const exemptionCalloutRe =
    /^[ ]{0,3}(?:>\s*)?(?:\*\*)?Hard Rule 9[^\n:]*\b(?:Exemption|exempt)\b[^\n:]*?(?:\*\*)?\s*:\s*([^\n]*)$/im;
  const exemptionHeadingMatch = exemptionHeadingRe.exec(body);
  const exemptionCalloutMatch = exemptionHeadingMatch ? null : exemptionCalloutRe.exec(body);

  if (renderFiles.length > 0) {
    if (evidenceMatches.length === 0) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'body',
          'pr-missing-visual-evidence',
          `PR modifies render-affecting paths (${renderFiles.join(', ')}) and lacks a "### Visual Evidence (\`...\` -> \`HEAD\` @ \`<sha>\`)" heading.`,
        ),
      );
      return { ok: false, mode: 'ui-evidence-required', renderFiles, errors };
    }
    if (evidenceMatches.length > 1) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'body',
          'pr-duplicate-visual-evidence',
          `PR body contains ${evidenceMatches.length} Visual Evidence headings; expected exactly 1.`,
        ),
      );
    }

    const chosen = evidenceMatches[0];
    const recordedHeadSha = chosen[2].toLowerCase();
    const expectedShort7 = headOid.slice(0, 7);
    const shaMatches =
      recordedHeadSha.length === 40
        ? recordedHeadSha === headOid
        : recordedHeadSha.length === 7 && recordedHeadSha === expectedShort7;

    if (!shaMatches) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'visual-evidence-sha',
          'pr-stale-visual-evidence',
          `Visual Evidence HEAD SHA "${recordedHeadSha}" does not match PR headRefOid "${headOid}" (or exact 7-hex prefix "${expectedShort7}").`,
        ),
      );
    }

    const afterHeading = body.slice((chosen.index ?? 0) + chosen[0].length);
    const lines = afterHeading.split('\n');
    let sawHeader = false;
    let sawSeparator = false;
    let totalDataRows = 0;
    let validRowCount = 0;
    let hasDesktop1440 = false;
    let hasMobile390 = false;
    const seenRowKeys = new Set();
    const canonicalDesktopSeen = new Set();
    const canonicalMobileSeen = new Set();
    /** @type {Array<{ sceneName: string; sceneSlug: string; viewportText: string; isCanonicalDesktop: boolean; isCanonicalMobile: boolean; isDesktopKind: boolean; isMobileKind: boolean; diffValue: number }>} */
    const validRows = [];

    for (const rawLine of lines) {
      if (/^(?: {4,}|\t)/.test(rawLine)) {
        if (sawHeader) break;
        continue;
      }
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (sawHeader) break;
        continue;
      }
      if (/^#{1,6}\s+/.test(trimmed)) break;
      if (!/^[ ]{0,3}\|/.test(rawLine)) {
        if (sawHeader) break;
        continue;
      }

      const cells = parseMarkdownTableCells(trimmed);
      if (!sawHeader) {
        if (
          cells &&
          cells.length === 5 &&
          /^Scene$/i.test(cells[0]) &&
          /^Viewport$/i.test(cells[1]) &&
          /^Before\b/i.test(cells[2]) &&
          /^After\b/i.test(cells[3]) &&
          /^Pixel\s+Diff\s*%$/i.test(cells[4])
        ) {
          sawHeader = true;
        } else {
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-invalid-visual-evidence-columns',
              'Visual Evidence table header must have all 5 columns: Scene | Viewport | Before | After | Pixel Diff %.',
            ),
          );
          break;
        }
        continue;
      }

      if (!sawSeparator) {
        if (cells && cells.length === 5 && cells.every((c) => /^:?-{3,}:?$/.test(c))) {
          sawSeparator = true;
        } else {
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-invalid-visual-evidence-columns',
              'Visual Evidence table separator row must match 5 Markdown columns.',
            ),
          );
          break;
        }
        continue;
      }

      totalDataRows += 1;

      if (!cells || cells.length !== 5) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-table',
            'pr-invalid-visual-evidence-columns',
            `Visual Evidence data row must have 5 cells, got ${cells ? cells.length : 0}.`,
          ),
        );
        continue;
      }

      const sceneName = cells[0].replace(/^`+|`+$/g, '').trim();
      const sceneSlug = sceneName.toLowerCase();
      const viewportText = cells[1].trim();
      const beforeCell = cells[2];
      const afterCell = cells[3];
      const diffCell = cells[4].trim();

      let rowValid = true;
      if (!sceneName) {
        rowValid = false;
        errors.push(makeIssue(`pr#${prData.number}`, 1, 'visual-evidence-scene', 'pr-invalid-visual-evidence-row', 'Visual Evidence row has empty Scene cell.'));
      }

      const viewportValid = /^(?:(?:Desktop|Mobile)\s*\(\d+x\d+(?:,\s*[^)]+)?\)|\d+x\d+)$/i.test(viewportText);
      const isCanonicalDesktop = /^(?:Desktop\s*\(\s*1440x900\s*\)|1440x900)$/i.test(viewportText);
      const isCanonicalMobile = /^(?:Mobile\s*\(\s*390x844\s*\)|390x844)$/i.test(viewportText);
      const isDesktopKind = /^Desktop\b/i.test(viewportText) || isCanonicalDesktop;
      const isMobileKind = /^Mobile\b/i.test(viewportText) || isCanonicalMobile;

      if (!viewportValid) {
        rowValid = false;
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-viewport',
            'pr-invalid-visual-evidence-row',
            `Invalid Viewport cell "${viewportText}" (expected Desktop (1440x900) / Mobile (390x844) / <W>x<H>).`,
          ),
        );
      }

      if (sceneName && viewportValid) {
        const normalizedViewport = isCanonicalDesktop
          ? 'desktop (1440x900)'
          : isCanonicalMobile
            ? 'mobile (390x844)'
            : viewportText.toLowerCase().replace(/\s+/g, ' ');
        const rowKey = `${sceneSlug}::${normalizedViewport}`;
        if (seenRowKeys.has(rowKey)) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-duplicate-visual-evidence-row',
              `Duplicate Visual Evidence row for (${sceneName}, ${viewportText}).`,
            ),
          );
        } else {
          seenRowKeys.add(rowKey);
        }
      }

      const beforeImg = extractEvidenceImageUrl(beforeCell, prData.number, headOid, 'before');
      if (!beforeImg.ok) {
        rowValid = false;
        errors.push(makeIssue(`pr#${prData.number}`, 1, 'visual-evidence-before', beforeImg.rule, beforeImg.reason));
      }

      const afterImg = extractEvidenceImageUrl(afterCell, prData.number, headOid, 'after');
      if (!afterImg.ok) {
        rowValid = false;
        errors.push(makeIssue(`pr#${prData.number}`, 1, 'visual-evidence-after', afterImg.rule, afterImg.reason));
      }

      if (beforeImg.ok && afterImg.ok) {
        if (beforeImg.url === afterImg.url) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-invalid-visual-evidence-row',
              'Before and After cells must reference distinct image URLs.',
            ),
          );
        }
        if (beforeImg.fileName.toLowerCase() !== afterImg.fileName.toLowerCase()) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-mismatched-visual-evidence-filename',
              `Before filename "${beforeImg.fileName}" does not match After filename "${afterImg.fileName}" for (${sceneName || '<empty>'}, ${viewportText}).`,
            ),
          );
        }
      }

      if (sceneName && viewportValid) {
        const viewportInfo = {
          isCanonicalDesktop,
          isCanonicalMobile,
          isDesktopKind,
          isMobileKind,
        };
        if (beforeImg.ok && !matchesExpectedEvidenceFilename(beforeImg.fileName, sceneSlug, viewportInfo)) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-before',
              'pr-mismatched-visual-evidence-filename',
              `Before image "${beforeImg.fileName}" does not match Scene "${sceneName}" and Viewport "${viewportText}".`,
            ),
          );
        }
        if (
          afterImg.ok &&
          (!beforeImg.ok || afterImg.fileName.toLowerCase() !== beforeImg.fileName.toLowerCase()) &&
          !matchesExpectedEvidenceFilename(afterImg.fileName, sceneSlug, viewportInfo)
        ) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-after',
              'pr-mismatched-visual-evidence-filename',
              `After image "${afterImg.fileName}" does not match Scene "${sceneName}" and Viewport "${viewportText}".`,
            ),
          );
        }
      }

      let diffValue = Number.NaN;
      if (!/^`?\d+(?:\.\d+)?%`?$/.test(diffCell)) {
        rowValid = false;
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-diff',
            'pr-invalid-visual-evidence-diff',
            `Invalid Pixel Diff % cell "${diffCell}" (expected numeric percentage like 0.00%).`,
          ),
        );
      } else {
        diffValue = Number.parseFloat(diffCell.replace(/[`%\s]/g, ''));
      }

      if (rowValid) {
        validRowCount += 1;
        if (isCanonicalDesktop) {
          hasDesktop1440 = true;
          if (requiredCanonicalSceneSet.has(sceneSlug)) {
            canonicalDesktopSeen.add(sceneSlug);
          }
        }
        if (isCanonicalMobile) {
          hasMobile390 = true;
          if (requiredCanonicalSceneSet.has(sceneSlug)) {
            canonicalMobileSeen.add(sceneSlug);
          }
        }
        validRows.push({
          sceneName,
          sceneSlug,
          viewportText,
          isCanonicalDesktop,
          isCanonicalMobile,
          isDesktopKind,
          isMobileKind,
          diffValue,
        });
      }
    }

    if (!sawHeader || !sawSeparator || totalDataRows === 0) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'visual-evidence-table',
          'pr-empty-visual-evidence-table',
          'Visual Evidence heading must be followed by a valid 5-column Before | After | Pixel Diff % Markdown table.',
        ),
      );
    } else {
      if (validRowCount < 8 || !hasDesktop1440 || !hasMobile390) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-coverage',
            'pr-incomplete-visual-evidence-coverage',
            `Visual Evidence matrix requires >= 8 valid rows covering both Desktop (1440x900) and Mobile (390x844) (got ${validRowCount} valid rows, desktop1440=${hasDesktop1440}, mobile390=${hasMobile390}).`,
          ),
        );
      }

      const missingCanonicalPairs = [];
      for (const scene of requiredCanonicalScenes) {
        if (!canonicalDesktopSeen.has(scene)) {
          missingCanonicalPairs.push(`(${scene}, Desktop (1440x900))`);
        }
        if (!canonicalMobileSeen.has(scene)) {
          missingCanonicalPairs.push(`(${scene}, Mobile (390x844))`);
        }
      }
      if (missingCanonicalPairs.length > 0) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-canonical-scenes',
            'pr-missing-canonical-evidence-scenes',
            `Visual Evidence matrix must include all 4 canonical scenes (${requiredCanonicalScenes.join(', ')}) on both Desktop (1440x900) and Mobile (390x844); missing ${missingCanonicalPairs.join(', ')}.`,
          ),
        );
      }

      const hasUnchangedControlRow = validRows.some(
        (r) => Number.isFinite(r.diffValue) && r.diffValue <= 0.05,
      );
      if (
        validRowCount > 0 &&
        !hasUnchangedControlRow &&
        !hasSubstantiveBoundedControlClause(body, validRows)
      ) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-control',
            'pr-missing-visual-evidence-control',
            'Visual Evidence requires >= 1 captured row with Pixel Diff <= 0.05% OR a substantive non-negating Control Clause (Redesign-PR Control Clause with Desktop/Mobile shells + <= 1.00% control diff, or Control Scene Note naming a captured scene + rationale + invariants + <= 2.50% diff).',
          ),
        );
      }
    }

    return {
      ok: errors.length === 0,
      mode: 'ui-evidence-required',
      renderFiles,
      recordedHeadSha,
      errors,
    };
  }

  // Zero-render-delta PR: require explicit Hard Rule 9 Exemption
  if (!exemptionHeadingMatch && !exemptionCalloutMatch) {
    errors.push(
      makeIssue(
        `pr#${prData.number}`,
        1,
        'body',
        'pr-missing-rule9-exemption',
        'Zero-render-delta PR must document an explicit labeled Hard Rule 9 Visual-Evidence Exemption section.',
      ),
    );
    return { ok: false, mode: 'rule9-exemption', renderFiles, errors };
  }

  let sectionText = '';
  if (exemptionHeadingMatch) {
    const afterEx = body.slice((exemptionHeadingMatch.index ?? 0) + exemptionHeadingMatch[0].length);
    const nextSectionIdx = afterEx.search(/\n#{1,4}\s+/);
    sectionText = (nextSectionIdx === -1 ? afterEx : afterEx.slice(0, nextSectionIdx)).trim();
  } else if (exemptionCalloutMatch) {
    const inlineText = (exemptionCalloutMatch[1] ?? '').trim();
    const afterLine = body.slice((exemptionCalloutMatch.index ?? 0) + exemptionCalloutMatch[0].length);
    const extraLines = [];
    for (const rawLine of afterLine.split('\n').slice(1)) {
      const trimmed = rawLine.trim();
      if (!trimmed || /^#{1,4}\s+/.test(trimmed)) break;
      extraLines.push(trimmed.replace(/^>\s*/, ''));
    }
    sectionText = [inlineText, ...extraLines].filter(Boolean).join(' ').trim();
  }

  if (sectionText.length < 15) {
    errors.push(
      makeIssue(
        `pr#${prData.number}`,
        1,
        'body',
        'pr-empty-rule9-exemption',
        'Hard Rule 9 Exemption section must include a concrete zero-render-delta rationale.',
      ),
    );
  }

  return {
    ok: errors.length === 0,
    mode: 'rule9-exemption',
    renderFiles,
    errors,
  };
}

/**
 * Read-only classifier for local branches before post-merge teardown.
 * @param {{
 *   localBranches?: Array<{ name: string; tip: string; isAncestorOfMain?: boolean }>;
 *   checkedOutBranches?: string[];
 *   pullRequests?: Array<{ number: number; state: string; headRefName: string; headRefOid: string }>;
 *   archivalMappings?: Array<{ branch: string; prNumber: number; expectedTip: string }>;
 * }} [options]
 */
export function classifyLocalBranchesForTeardown({
  localBranches = [],
  checkedOutBranches = [],
  pullRequests = [],
  archivalMappings = [],
} = {}) {
  const checkedOutSet = new Set(checkedOutBranches);
  const archivalByRef = new Map(archivalMappings.map((m) => [m.branch, m]));
  const results = [];

  for (const branch of localBranches) {
    const name = branch.name;
    const tip = String(branch.tip ?? '').toLowerCase();

    if (name === 'main' || checkedOutSet.has(name)) {
      results.push({
        branch: name,
        tip,
        status: 'protected-checked-out',
        safeToDelete: false,
        reason: 'Protected or currently checked out in a worktree.',
      });
      continue;
    }

    const matchingPrs = pullRequests.filter((p) => p.headRefName === name);
    const openPr = matchingPrs.find((p) => p.state === 'OPEN');
    if (openPr) {
      results.push({
        branch: name,
        tip,
        status: 'do-not-delete-open-pr',
        safeToDelete: false,
        reason: `PR #${openPr.number} is still OPEN.`,
      });
      continue;
    }

    const exactMergedPr = matchingPrs.find(
      (p) => p.state === 'MERGED' && String(p.headRefOid ?? '').toLowerCase() === tip,
    );
    if (exactMergedPr) {
      results.push({
        branch: name,
        tip,
        status: 'safe-to-prune-merged-pr',
        safeToDelete: true,
        reason: `PR #${exactMergedPr.number} is MERGED with matching headRefOid ${tip.slice(0, 7)}.`,
      });
      continue;
    }

    const archival = archivalByRef.get(name);
    if (archival) {
      const archivalPr = pullRequests.find((p) => p.number === archival.prNumber && p.state === 'MERGED');
      if (
        archivalPr &&
        String(archival.expectedTip ?? '').toLowerCase() === tip &&
        branch.isAncestorOfMain === true
      ) {
        results.push({
          branch: name,
          tip,
          status: 'safe-to-prune-archival-ref',
          safeToDelete: true,
          reason: `Archival tip ${tip.slice(0, 7)} is contained on main and mapped to MERGED PR #${archivalPr.number}.`,
        });
        continue;
      }
    }

    results.push({
      branch: name,
      tip,
      status: 'do-not-delete-unmerged-or-tip-mismatch',
      safeToDelete: false,
      reason: 'Missing authoritative MERGED PR + exact tip/archival match (never infer from git branch --merged alone).',
    });
  }

  return results;
}

function parseCliArgs(argv) {
  const opts = {
    mode: 'repo',
    homeDir: os.homedir(),
    repoRoot: REPO_ROOT,
    prNumber: null,
    githubOutput: null,
    checkTeardown: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check-host') {
      opts.mode = 'check-host';
    } else if (arg === '--classify-ci') {
      opts.mode = 'classify-ci';
    } else if (arg === '--check-pr' && argv[i + 1]) {
      opts.mode = 'check-pr';
      opts.prNumber = argv[++i].replace(/^#/, '');
    } else if (arg === '--check-teardown') {
      opts.checkTeardown = true;
    } else if (arg === '--home' && argv[i + 1]) {
      opts.homeDir = path.resolve(argv[++i]);
    } else if (arg === '--repo-root' && argv[i + 1]) {
      opts.repoRoot = path.resolve(argv[++i]);
    } else if (arg === '--github-output' && argv[i + 1]) {
      opts.githubOutput = argv[++i];
    }
  }
  return opts;
}

function printErrors(errors) {
  for (const err of errors) {
    console.error(`  ${err.file}:${err.line} [${err.field} | ${err.rule}] ${err.message}`);
  }
}

function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.mode === 'classify-ci') {
    const res = classifyCiDiff({
      repoRoot: opts.repoRoot,
      eventName: process.env.GITHUB_EVENT_NAME ?? '',
      prBaseSha: process.env.CI_PR_BASE_SHA ?? '',
      prHeadSha: process.env.CI_PR_HEAD_SHA ?? '',
      pushBeforeSha: process.env.CI_PUSH_BEFORE_SHA ?? '',
      pushAfterSha: process.env.CI_PUSH_AFTER_SHA ?? '',
    });
    if (opts.githubOutput) {
      fs.appendFileSync(opts.githubOutput, `skip_e2e=${res.skipE2E ? 'true' : 'false'}\n`, 'utf8');
    }
    console.log(
      `[check-factory:ci] skip_e2e=${res.skipE2E} (${res.reason})${res.triggeringPaths?.length ? ` -> ${res.triggeringPaths.join(', ')}` : ''}`,
    );
    process.exit(0);
  }

  if (opts.mode === 'check-host') {
    const res = checkHostParity({ repoRoot: opts.repoRoot, homeDir: opts.homeDir });
    if (!res.ok) {
      console.error(`Factory Host Parity FAILED (${res.errors.length} issue(s)):`);
      printErrors(res.errors);
      process.exit(1);
    }
    console.log(`Factory Host Parity PASSED: ${res.checkedBots}/5 NAS bots match repo charters and skills.`);
    process.exit(0);
  }

  if (opts.mode === 'check-pr') {
    if (!opts.prNumber || !/^\d+$/.test(opts.prNumber)) {
      console.error(`Invalid --check-pr number: ${String(opts.prNumber)}`);
      process.exit(1);
    }
    let prJson;
    try {
      const stdout = execFileSync(
        'gh',
        [
          'pr',
          'view',
          '-R',
          'lance-r17/neuet-agent-studio',
          opts.prNumber,
          '--json',
          'number,headRefOid,headRefName,state,body,files',
        ],
        { cwd: opts.repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
      prJson = JSON.parse(stdout);
    } catch (err) {
      const msg = err?.stderr ? String(err.stderr).trim() : String(err?.message ?? err);
      console.error(`Factory PR Check UNVERIFIED (gh pr view failed): ${msg}`);
      process.exit(1);
    }

    const res = verifyPrEvidence(prJson);
    if (!res.ok) {
      console.error(`Factory PR #${opts.prNumber} Check FAILED (${res.errors.length} issue(s)):`);
      printErrors(res.errors);
      process.exit(1);
    }
    console.log(
      `Factory PR #${opts.prNumber} Check PASSED (mode=${res.mode}, head=${String(prJson.headRefOid).slice(0, 7)}).`,
    );

    if (opts.checkTeardown) {
      const wtOut = execFileSync('git', ['worktree', 'list', '--porcelain'], {
        cwd: opts.repoRoot,
        encoding: 'utf8',
      });
      const checkedOutBranches = [];
      for (const line of wtOut.split('\n')) {
        if (line.startsWith('branch refs/heads/')) {
          checkedOutBranches.push(line.slice('branch refs/heads/'.length).trim());
        }
      }
      const refOut = execFileSync(
        'git',
        ['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads/'],
        { cwd: opts.repoRoot, encoding: 'utf8' },
      );
      const localBranches = refOut
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [name, tip] = line.split(' ');
          let isAncestorOfMain = false;
          try {
            execFileSync('git', ['merge-base', '--is-ancestor', tip, 'main'], {
              cwd: opts.repoRoot,
              stdio: 'ignore',
            });
            isAncestorOfMain = true;
          } catch {
            isAncestorOfMain = false;
          }
          return { name, tip, isAncestorOfMain };
        });
      const prsOut = execFileSync(
        'gh',
        [
          'pr',
          'list',
          '-R',
          'lance-r17/neuet-agent-studio',
          '--state',
          'all',
          '--limit',
          '50',
          '--json',
          'number,state,headRefName,headRefOid',
        ],
        { cwd: opts.repoRoot, encoding: 'utf8' },
      );
      const pullRequests = JSON.parse(prsOut);
      const classified = classifyLocalBranchesForTeardown({
        localBranches,
        checkedOutBranches,
        pullRequests,
        archivalMappings: [
          { branch: 'lance-r17/issue-12-backfill', prNumber: 13, expectedTip: '459600589265d2b364e829d710a7eab38a3fdb4d' },
          { branch: 'lance-r17/issue-16-layering', prNumber: 17, expectedTip: '4f9767f99ae331c26541a88f0d7dbc5296e9231f' },
        ],
      });
      for (const item of classified) {
        console.log(`  [teardown] ${item.branch} (${item.tip.slice(0, 7)}) -> ${item.status}: ${item.reason}`);
      }
    }

    process.exit(0);
  }

  const res = validateFactoryRepo(opts.repoRoot);
  if (!res.ok) {
    console.error(`Factory Gate FAILED (${res.errors.length} issue(s)):`);
    printErrors(res.errors);
    process.exit(1);
  }
  console.log(
    `Factory Gate PASSED: ${res.summary.traceFiles} trace files (${res.summary.frozenRows} frozen + ${res.summary.strictRows} canonical rows), ${res.summary.simLedgerEntries} SIM ledger entries, ${res.summary.docFilesChecked} active factory docs.`,
  );
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  runCli();
}
