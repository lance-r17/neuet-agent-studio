#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import {
  classifyCiDiff,
  classifyRiskFromPaths,
  classifyRiskFromRefs,
  isRenderAffectingPath,
  parseNulPathList,
} from './lib/ci-diff-classifier.mjs';
import { createGlossaryMatcher } from './lib/glossary-guard.mjs';
import { FROZEN_TRACE_MANIFEST } from './lib/trace-manifest.mjs';

const MD = new MarkdownIt({ html: true });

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
  'eventId',
  'lifecycle',
  'startedAt',
  'endedAt',
  'durationMs',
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

  if (
    rawObj.eventId !== undefined &&
    (typeof rawObj.eventId !== 'string' || !rawObj.eventId.trim())
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'eventId',
        'trace-strict-event-id',
        `Field "eventId" must be a non-empty string, got ${String(rawObj.eventId)}.`,
      ),
    );
  }

  if (
    rawObj.lifecycle !== undefined &&
    rawObj.lifecycle !== 'started' &&
    rawObj.lifecycle !== 'completed'
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'lifecycle',
        'trace-strict-lifecycle',
        `Field "lifecycle" must be "started" or "completed", got ${String(rawObj.lifecycle)}.`,
      ),
    );
  }

  if (rawObj.startedAt !== undefined && !isValidIsoUtcTimestamp(rawObj.startedAt)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'startedAt',
        'trace-strict-started-at',
        `Invalid strict ISO UTC startedAt: ${String(rawObj.startedAt)}`,
      ),
    );
  }

  if (rawObj.endedAt !== undefined && !isValidIsoUtcTimestamp(rawObj.endedAt)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'endedAt',
        'trace-strict-ended-at',
        `Invalid strict ISO UTC endedAt: ${String(rawObj.endedAt)}`,
      ),
    );
  }

  if (
    isValidIsoUtcTimestamp(rawObj.startedAt) &&
    isValidIsoUtcTimestamp(rawObj.endedAt) &&
    Date.parse(rawObj.endedAt) < Date.parse(rawObj.startedAt)
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'endedAt',
        'trace-strict-duration-order',
        `endedAt (${rawObj.endedAt}) must not precede startedAt (${rawObj.startedAt}).`,
      ),
    );
  }

  if (
    rawObj.durationMs !== undefined &&
    (typeof rawObj.durationMs !== 'number' ||
      !Number.isFinite(rawObj.durationMs) ||
      rawObj.durationMs < 0)
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'durationMs',
        'trace-strict-duration',
        `Field "durationMs" must be a non-negative finite number, got ${String(rawObj.durationMs)}.`,
      ),
    );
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

function getInlineVisibleText(inlineToken, { includeCode = true, preserveRawBackticks = false } = {}) {
  const children = inlineToken?.children;
  if (!children || children.length === 0) {
    return inlineToken?.content ?? '';
  }
  let out = '';
  for (const child of children) {
    if (child.type === 'text') {
      out += child.content;
    } else if (child.type === 'code_inline') {
      if (!includeCode) {
        out += ' ';
      } else if (preserveRawBackticks) {
        out += `\`${child.content}\``;
      } else {
        out += child.content;
      }
    } else if (child.type === 'softbreak' || child.type === 'hardbreak') {
      out += '\n';
    } else if (child.type === 'html_inline' && !includeCode) {
      const nlCount = (child.content.match(/\n/g) ?? []).length;
      if (nlCount > 0) {
        out += '\n'.repeat(nlCount);
      }
    }
  }
  return out;
}

function getInlineRawHtml(inlineToken) {
  const children = inlineToken?.children;
  if (!children || children.length === 0) {
    return inlineToken?.content ?? '';
  }
  let out = '';
  for (const child of children) {
    if (child.type === 'html_inline' && !child.content.trim().startsWith('<!--')) {
      out += child.content;
    }
  }
  return out;
}

function extractAstTable(tokens, tableOpenIndex) {
  /** @type {string[]} */
  const headers = [];
  /** @type {Array<Array<{ text: string; rawHtml: string }>>} */
  const rows = [];
  /** @type {Array<{ text: string; rawHtml: string }>} */
  let currentRow = [];
  let inHead = false;
  let inBody = false;

  for (let i = tableOpenIndex + 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'table_close') {
      return { headers, rows, endIndex: i };
    }
    if (tok.type === 'thead_open') inHead = true;
    else if (tok.type === 'thead_close') inHead = false;
    else if (tok.type === 'tbody_open') inBody = true;
    else if (tok.type === 'tbody_close') inBody = false;
    else if (tok.type === 'tr_open') currentRow = [];
    else if (tok.type === 'tr_close' && inBody) rows.push(currentRow);
    else if (tok.type === 'th_open' && inHead && tokens[i + 1]?.type === 'inline') {
      headers.push(getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim());
      i += 1;
    } else if (tok.type === 'td_open' && inBody && tokens[i + 1]?.type === 'inline') {
      const inlineTok = tokens[i + 1];
      currentRow.push({
        text: getInlineVisibleText(inlineTok, { includeCode: true }).trim(),
        rawHtml: getInlineRawHtml(inlineTok),
      });
      i += 1;
    }
  }

  return { headers, rows, endIndex: tokens.length - 1 };
}

function parseTemplateAst(markdownText, lineOffset = 0, parentTopHeading = null) {
  const normalized = String(markdownText ?? '').replace(/\r\n/g, '\n');
  const tokens = MD.parse(normalized, {});
  /** @type {Array<{ level: number; text: string; line: number; parentTopSection: string; bodyParts: string[]; bodyText: string; tables: Array<{ headers: string[]; rows: Array<Array<{ text: string; rawHtml: string }>> }>; hasChecklistItem: boolean }>} */
  const allSections = [];
  /** @type {Array<{ startLine: number; text: string }>} */
  const jsonlBlocks = [];

  let currentTopSection = parentTopHeading ?? '';
  let activeSection = null;
  let pendingListItem = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
      const level = Number(tok.tag.slice(1));
      const text = getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim();
      const line = (tok.map ? tok.map[0] : 0) + lineOffset + 1;
      if (parentTopHeading === null && level === 2) {
        currentTopSection = text;
      }
      activeSection = {
        level,
        text,
        line,
        parentTopSection: parentTopHeading ?? currentTopSection,
        bodyParts: [],
        bodyText: '',
        tables: [],
        hasChecklistItem: false,
      };
      allSections.push(activeSection);
      pendingListItem = false;
      i += 1;
      continue;
    }

    if (tok.type === 'table_open') {
      const table = extractAstTable(tokens, i);
      if (activeSection) {
        activeSection.tables.push({ headers: table.headers, rows: table.rows });
      }
      i = table.endIndex;
      continue;
    }

    if (tok.type === 'list_item_open') {
      pendingListItem = true;
      continue;
    }
    if (tok.type === 'list_item_close') {
      pendingListItem = false;
      continue;
    }

    if (tok.type === 'inline') {
      const visible = getInlineVisibleText(tok, { includeCode: true });
      if (activeSection) {
        activeSection.bodyParts.push(visible);
        if (pendingListItem && /^\[\s*[xX ]?\s*\]/.test(visible.trim())) {
          activeSection.hasChecklistItem = true;
        }
      }
      pendingListItem = false;
      continue;
    }

    if (tok.type === 'fence') {
      const lang = tok.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      const fenceStartLine = (tok.map ? tok.map[0] + 1 : 0) + lineOffset + 1;
      if (lang === 'jsonl') {
        jsonlBlocks.push({ startLine: fenceStartLine, text: tok.content });
      } else if (lang === 'markdown' || lang === 'md') {
        const inner = parseTemplateAst(
          tok.content,
          fenceStartLine - 1,
          parentTopHeading ?? currentTopSection,
        );
        allSections.push(...inner.allSections);
        jsonlBlocks.push(...inner.jsonlBlocks);
      }
    }
  }

  for (const sec of allSections) {
    if (!sec.bodyText && sec.bodyParts.length > 0) {
      sec.bodyText = sec.bodyParts.join('\n');
    }
  }

  return { allSections, jsonlBlocks };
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
  if (bodyCheck && !bodyCheck(found)) {
    errors.push(
      makeIssue(
        relPath,
        found.line,
        'section-body',
        `${rule}-body`,
        `${message} (missing required structured elements inside section).`,
      ),
    );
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
    const parsed = parseTemplateAst(dossierText);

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
      (sec) => /\bC1\b/.test(sec.bodyText),
      errors,
      specParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Layer 2\s+[—-]\s+Semantic/,
      'schema-spec-layer2-heading',
      'Spec Dossier must include "### Layer 2 — Semantic" with binary checklist items.',
      (sec) => sec.hasChecklistItem,
      errors,
      specParentRe,
    );

    checkTemplateHeading(dossierRel, parsed, implParentRe, 'schema-dossier-impl-section', 'Missing top-level Implementation Dossier section.', null, errors);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Implementation Dossier\b/,
      'schema-impl-risk-metadata',
      'Implementation Dossier must include Risk Band and Blast Radius & Rollback Note fields.',
      (sec) => /\bRisk Band\s*:/.test(sec.bodyText) && /\bBlast Radius & Rollback Note\s*:/.test(sec.bodyText),
      errors,
      implParentRe,
    );
    checkTemplateHeading(dossierRel, parsed, /^Verification Evidence$/, 'schema-impl-evidence-heading', 'Implementation Dossier must define "## Verification Evidence".', null, errors, implParentRe);

    checkTemplateHeading(dossierRel, parsed, auditParentRe, 'schema-dossier-audit-section', 'Missing top-level Audit Verdict Dossier section.', null, errors);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Audit Verdict Dossier\b/,
      'schema-audit-metadata',
      'Audit Verdict Dossier must include Verdict, Audit Engine, Risk Band, and Blast Radius & Rollback Note fields.',
      (sec) =>
        /\bVerdict\s*:/.test(sec.bodyText) &&
        /\bAudit Engine\s*:/.test(sec.bodyText) &&
        /\bRisk Band\s*:/.test(sec.bodyText) &&
        /\bBlast Radius & Rollback Note\s*:/.test(sec.bodyText),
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
      (sec) =>
        sec.tables.some(
          (t) =>
            t.headers.length >= 3 &&
            /^Claim$/i.test(t.headers[0]) &&
            /^Evidence\b/i.test(t.headers[1]) &&
            /^Verdict$/i.test(t.headers[2]),
        ),
      errors,
      auditParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Required Revisions/,
      'schema-audit-revisions',
      'Audit Verdict Dossier must define "## Required Revisions" documenting [REGRESSION / Δ_hurt] (priority 2) and [GAP / Δ_gap] (priority 1).',
      (sec) => /\[REGRESSION \/ Δ_hurt\]/.test(sec.bodyText) && /\[GAP \/ Δ_gap\]/.test(sec.bodyText),
      errors,
      auditParentRe,
    );

    if (parsed.jsonlBlocks.length === 0) {
      errors.push(makeIssue(dossierRel, 1, 'jsonl', 'schema-trace-example-missing', 'dossier.template.md must include an embedded jsonl trace example.'));
    } else {
      validateJsonlFencedBlocks(dossierRel, parsed.jsonlBlocks, glossaryMatcher, errors);
    }
  }

  const frRel = 'docs/factory/schemas/field-report.template.md';
  const frAbs = path.join(repoRoot, frRel);
  if (!fs.existsSync(frAbs)) {
    errors.push(makeIssue(frRel, 1, 'file', 'schema-missing', `Missing ${frRel}`));
  } else {
    const frText = fs.readFileSync(frAbs, 'utf8');
    const parsed = parseTemplateAst(frText);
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
      (sec) => /(?:>=|≥)\s*2/.test(sec.bodyText) && /fixture/i.test(sec.bodyText),
      errors,
      frFrictionParentRe,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^3\.\s+RRSI Sparsity, Attribution & Superseded Rules$/,
      'schema-fr-rrsi',
      'Field Report template must include "## 3. RRSI Sparsity, Attribution & Superseded Rules".',
      (sec) =>
        /(?:<=|≤)\s*2/.test(sec.bodyText) &&
        /sim-ledger\.jsonl/.test(sec.bodyText) &&
        sec.tables.some((t) => t.headers.some((h) => /^Attribution$/i.test(h))),
      errors,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^4\.\s+Backfill Actions into Neuet Agent Studio$/,
      'schema-fr-backfill',
      'Field Report template must include "## 4. Backfill Actions into Neuet Agent Studio".',
      (sec) => /\[iff\b/.test(sec.bodyText) && /\[pinned\]/.test(sec.bodyText) && /orca bot memory forget/.test(sec.bodyText),
      errors,
    );

    if (parsed.jsonlBlocks.length > 0) {
      validateJsonlFencedBlocks(frRel, parsed.jsonlBlocks, glossaryMatcher, errors);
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

function validateRelativeLinks(repoRoot, relPath, tokens, errors) {
  const absDir = path.dirname(path.join(repoRoot, relPath));

  for (const tok of tokens) {
    if (tok.type !== 'inline' || !tok.children) continue;
    const baseLine = (tok.map ? tok.map[0] : 0) + 1;
    for (const child of tok.children) {
      if (child.type !== 'link_open') continue;
      const href = (child.attrGet('href') ?? '').trim();
      if (
        !href ||
        /^(?:https?:|mailto:|#)/i.test(href) ||
        href.includes('<') ||
        /%3c/i.test(href)
      ) {
        continue;
      }
      const rawFilePart = href.split('#')[0];
      if (!rawFilePart || rawFilePart.startsWith('/workspaces/')) continue;
      let decodedPart = rawFilePart;
      try {
        decodedPart = decodeURIComponent(rawFilePart);
      } catch {
        decodedPart = rawFilePart;
      }
      const resolved = path.resolve(absDir, decodedPart);
      if (!fs.existsSync(resolved)) {
        errors.push(
          makeIssue(
            relPath,
            baseLine,
            'link',
            'broken-relative-link',
            `Broken relative link "${href}" (resolved to ${path.relative(repoRoot, resolved)}).`,
          ),
        );
      }
    }
  }
}

function isGlossaryAvoidDefinitionLine(lineTokens) {
  let idx = 0;
  while (idx < lineTokens.length && lineTokens[idx].type === 'text' && !lineTokens[idx].content.trim()) {
    idx += 1;
  }
  const open = lineTokens[idx];
  const label = lineTokens[idx + 1];
  const close = lineTokens[idx + 2];
  const rest = lineTokens[idx + 3];
  if (
    open?.type === 'em_open' &&
    open.markup === '_' &&
    label?.type === 'text' &&
    /^Avoid$/i.test(label.content.trim()) &&
    close?.type === 'em_close' &&
    rest?.type === 'text' &&
    /^\s*:/.test(rest.content)
  ) {
    return true;
  }
  return false;
}

function getGlossaryProseOmittingAvoidLines(inlineToken) {
  const children = inlineToken?.children;
  if (!children || children.length === 0) {
    return inlineToken?.content ?? '';
  }
  /** @type {Array<{ tokens: any[]; breakAfter: boolean }>} */
  const visualLines = [];
  let current = [];
  for (const child of children) {
    if (child.type === 'softbreak' || child.type === 'hardbreak') {
      visualLines.push({ tokens: current, breakAfter: true });
      current = [];
    } else {
      current.push(child);
    }
  }
  visualLines.push({ tokens: current, breakAfter: false });

  let out = '';
  for (const vLine of visualLines) {
    if (!isGlossaryAvoidDefinitionLine(vLine.tokens)) {
      out += getInlineVisibleText({ children: vLine.tokens }, { includeCode: false });
    }
    if (vLine.breakAfter) {
      out += '\n';
    }
  }
  return out;
}

function scanAstProseForGlossary(
  repoRoot,
  relPath,
  markdownText,
  glossaryMatcher,
  errors,
  lineOffset = 0,
  options = {},
) {
  const { checkRelativeLinks = true, omitGlossaryAvoidDefinitions = false } = options;
  const tokens = MD.parse(String(markdownText ?? '').replace(/\r\n/g, '\n'), {});
  if (lineOffset === 0 && checkRelativeLinks) {
    validateRelativeLinks(repoRoot, relPath, tokens, errors);
  }

  let inThead = false;
  let inTbody = false;
  let colIndex = -1;
  /** @type {Set<number>} */
  const avoidCols = new Set();

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (omitGlossaryAvoidDefinitions) {
      if (tok.type === 'table_open') {
        avoidCols.clear();
        inThead = false;
        inTbody = false;
        colIndex = -1;
        continue;
      }
      if (tok.type === 'table_close') {
        avoidCols.clear();
        inThead = false;
        inTbody = false;
        colIndex = -1;
        continue;
      }
      if (tok.type === 'thead_open') {
        inThead = true;
        continue;
      }
      if (tok.type === 'thead_close') {
        inThead = false;
        continue;
      }
      if (tok.type === 'tbody_open') {
        inTbody = true;
        continue;
      }
      if (tok.type === 'tbody_close') {
        inTbody = false;
        continue;
      }
      if (tok.type === 'tr_open') {
        colIndex = -1;
        continue;
      }
      if (tok.type === 'th_open') {
        colIndex += 1;
        const headerInline = tokens[i + 1];
        if (inThead && headerInline?.type === 'inline') {
          const headerText = getInlineVisibleText(headerInline, { includeCode: false }).trim();
          if (/^avoid$/i.test(headerText)) {
            avoidCols.add(colIndex);
            i += 1;
          }
        }
        continue;
      }
      if (tok.type === 'td_open') {
        colIndex += 1;
        if (inTbody && avoidCols.has(colIndex) && tokens[i + 1]?.type === 'inline') {
          i += 1;
        }
        continue;
      }
    }

    if (tok.type === 'inline') {
      const prose = omitGlossaryAvoidDefinitions
        ? getGlossaryProseOmittingAvoidLines(tok)
        : getInlineVisibleText(tok, { includeCode: false });
      if (!prose.trim()) continue;
      const baseLine = (tok.map ? tok.map[0] : 0) + lineOffset + 1;
      const leaks = glossaryMatcher.findMatches(prose, {
        context: relPath,
        exceptions: DOC_PROSE_EXCEPTIONS,
      });
      for (const leak of leaks) {
        errors.push(
          makeIssue(
            relPath,
            baseLine + leak.line - 1,
            'prose',
            'glossary-avoid-leak',
            `Forbidden glossary synonym "${leak.match}" in ${relPath} (use "${leak.owner}" instead).`,
          ),
        );
      }
    } else if (tok.type === 'fence') {
      const lang = tok.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      if (lang === 'markdown' || lang === 'md') {
        const innerOffset = lineOffset + (tok.map ? tok.map[0] + 1 : 0);
        scanAstProseForGlossary(
          repoRoot,
          relPath,
          tok.content,
          glossaryMatcher,
          errors,
          innerOffset,
          { checkRelativeLinks: false, omitGlossaryAvoidDefinitions },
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
    scanAstProseForGlossary(repoRoot, relPath, text, glossaryMatcher, errors);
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

// isRenderAffectingPath imported from ./lib/ci-diff-classifier.mjs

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

const CONTROL_NOTE_LABEL_RE =
  /\b(?:(?:Hard\s+Rule\s+9\s+)?(?:Redesign-PR\s+Control\s+Clause|Same-Shell\s+Control(?:\s+Note)?|Untouched[- ]Shell\s+Control(?:\s+Note)?|Unchanged[- ]Shell\s+Control(?:\s+Note)?|Same-Theme\s+Control(?:\s+Scenes?|\s+Shots?|\s+Note)?|Control\s+Scenes?(?:\s+Note)?|Control\s+Shots?(?:\s+Note)?))\b/i;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectControlCandidateBlocks(tokens) {
  /** @type {string[]} */
  const blocks = [];

  const collectTextUntil = (startIdx, closeType) => {
    const parts = [];
    for (let j = startIdx; j < tokens.length; j++) {
      const t = tokens[j];
      if (t.type === closeType) {
        return { text: parts.join('\n').trim(), endIndex: j };
      }
      if (t.type === 'inline') {
        const visible = getInlineVisibleText(t, { includeCode: true }).trim();
        if (visible) parts.push(visible);
      }
    }
    return { text: parts.join('\n').trim(), endIndex: tokens.length - 1 };
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'blockquote_open') {
      const res = collectTextUntil(i + 1, 'blockquote_close');
      if (res.text) blocks.push(res.text);
      i = res.endIndex;
    } else if (tok.type === 'list_item_open') {
      const res = collectTextUntil(i + 1, 'list_item_close');
      if (res.text) blocks.push(res.text);
      i = res.endIndex;
    } else if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
      const parts = [getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim()];
      for (let j = i + 3; j < tokens.length; j++) {
        if (tokens[j].type === 'heading_open' || tokens[j].type === 'table_open') break;
        if (tokens[j].type === 'inline') {
          const visible = getInlineVisibleText(tokens[j], { includeCode: true }).trim();
          if (visible) parts.push(visible);
        }
      }
      const combined = parts.filter(Boolean).join('\n').trim();
      if (combined) blocks.push(combined);
      i += 1;
    } else if (tok.type === 'inline') {
      const visible = getInlineVisibleText(tok, { includeCode: true }).trim();
      if (visible) blocks.push(visible);
    }
  }

  return blocks;
}

function hasExplicitControlNoteInAst(tokens, validRows) {
  const capturedSlugs = Array.from(new Set(validRows.map((r) => r.sceneSlug).filter(Boolean)));
  const hasDesktop = validRows.some((r) => r.isDesktopKind);
  const hasMobile = validRows.some((r) => r.isMobileKind);

  for (const blockText of collectControlCandidateBlocks(tokens)) {
    const labelMatch = CONTROL_NOTE_LABEL_RE.exec(blockText);
    if (!labelMatch) continue;
    const afterLabel = blockText
      .slice((labelMatch.index ?? 0) + labelMatch[0].length)
      .replace(/^\s*(?:\([^)\n]*\)\s*)?[:\-—]*\s*/, '')
      .trim();
    if (afterLabel.length < 15) continue;

    const namesCapturedScene = capturedSlugs.some((slug) =>
      new RegExp(`(?<![a-z0-9_-])${escapeRegExp(slug)}(?![a-z0-9_-])`, 'i').test(blockText),
    );
    const namesCapturedViewport =
      (hasDesktop && /\bdesktop\b/i.test(afterLabel)) ||
      (hasMobile && /\bmobile\b/i.test(afterLabel));

    if (namesCapturedScene || namesCapturedViewport) {
      return true;
    }
  }

  return false;
}

function findRule9ExemptionInAst(tokens) {
  const headingExemptionRe = /Hard\s+Rule\s+9[^\n]*\b(?:Exemption|exempt)\b/i;
  const inlineExemptionRe =
    /^Hard\s+Rule\s+9[^\n:]*\b(?:Exemption|exempt)\b[^\n:]*:\s*([\s\S]*)$/i;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'heading_open' && /^h[234]$/.test(tok.tag) && tokens[i + 1]?.type === 'inline') {
      const headingText = getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim();
      if (headingExemptionRe.test(headingText)) {
        const parts = [];
        for (let j = i + 3; j < tokens.length; j++) {
          const next = tokens[j];
          if (next.type === 'heading_open' && /^h[1234]$/.test(next.tag)) break;
          if (next.type === 'inline') {
            const visible = getInlineVisibleText(next, { includeCode: true }).trim();
            if (visible) parts.push(visible);
          }
        }
        return { found: true, rationale: parts.join(' ').trim() };
      }
    }

    if (tok.type === 'blockquote_open' || tok.type === 'paragraph_open') {
      const closeType = tok.type === 'blockquote_open' ? 'blockquote_close' : 'paragraph_close';
      const parts = [];
      let endIdx = i;
      for (let j = i + 1; j < tokens.length; j++) {
        if (tokens[j].type === closeType) {
          endIdx = j;
          break;
        }
        if (tokens[j].type === 'inline') {
          const visible = getInlineVisibleText(tokens[j], { includeCode: true }).trim();
          if (visible) parts.push(visible);
        }
      }
      const blockText = parts.join(' ').trim();
      const m = inlineExemptionRe.exec(blockText);
      if (m) {
        return { found: true, rationale: (m[1] ?? '').trim() };
      }
      i = endIdx;
    }
  }

  return { found: false, rationale: '' };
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
  const tokens = MD.parse(String(prData.body ?? '').replace(/\r\n/g, '\n'), {});
  const requiredCanonicalScenes = getRequiredCanonicalEvidenceScenes(prData.number);
  const requiredCanonicalSceneSet = new Set(requiredCanonicalScenes);

  const headingRe = /^Visual Evidence\s+\(`[^`]+`\s+@\s+`([0-9a-f]{7,40})`\s*->\s*`HEAD`\s+@\s+`([0-9a-f]{7,40})`(?:,\s*[^)\n]+)?\)\s*$/i;
  /** @type {Array<{ tokenIndex: number; recordedHeadSha: string }>} */
  const evidenceMatches = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'heading_open' && tok.tag === 'h3' && tokens[i + 1]?.type === 'inline') {
      const text = getInlineVisibleText(tokens[i + 1], {
        includeCode: true,
        preserveRawBackticks: true,
      }).trim();
      const m = headingRe.exec(text);
      if (m) {
        evidenceMatches.push({ tokenIndex: i, recordedHeadSha: m[2].toLowerCase() });
      }
    }
  }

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
    const recordedHeadSha = chosen.recordedHeadSha;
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

    let table = null;
    for (let i = chosen.tokenIndex + 3; i < tokens.length; i++) {
      if (tokens[i].type === 'heading_open') break;
      if (tokens[i].type === 'table_open') {
        table = extractAstTable(tokens, i);
        break;
      }
    }

    const headerOk =
      table &&
      table.headers.length === 5 &&
      /^Scene$/i.test(table.headers[0]) &&
      /^Viewport$/i.test(table.headers[1]) &&
      /^Before\b/i.test(table.headers[2]) &&
      /^After\b/i.test(table.headers[3]) &&
      /^Pixel\s+Diff\s*%$/i.test(table.headers[4]);

    if (table && !headerOk) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'visual-evidence-table',
          'pr-invalid-visual-evidence-columns',
          'Visual Evidence table header must have all 5 columns: Scene | Viewport | Before | After | Pixel Diff %.',
        ),
      );
    }

    let validRowCount = 0;
    let hasDesktop1440 = false;
    let hasMobile390 = false;
    const seenRowKeys = new Set();
    const canonicalDesktopSeen = new Set();
    const canonicalMobileSeen = new Set();
    /** @type {Array<{ sceneName: string; sceneSlug: string; viewportText: string; isCanonicalDesktop: boolean; isCanonicalMobile: boolean; isDesktopKind: boolean; isMobileKind: boolean; diffValue: number }>} */
    const validRows = [];

    if (!table || !headerOk || table.rows.length === 0) {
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
      for (const row of table.rows) {
        if (row.length !== 5) {
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-invalid-visual-evidence-columns',
              `Visual Evidence data row must have 5 cells, got ${row.length}.`,
            ),
          );
          continue;
        }

        const sceneName = row[0].text.trim();
        const sceneSlug = sceneName.toLowerCase();
        const viewportText = row[1].text.trim();
        const beforeCell = row[2].rawHtml;
        const afterCell = row[3].rawHtml;
        const diffCell = row[4].text.trim();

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
        if (!/^\d+(?:\.\d+)?%$/.test(diffCell)) {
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
          diffValue = Number.parseFloat(diffCell.replace(/%\s*$/, ''));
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
        !hasExplicitControlNoteInAst(tokens, validRows)
      ) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-control',
            'pr-missing-visual-evidence-control',
            'Visual Evidence requires >= 1 captured row with Pixel Diff <= 0.05% OR an explicit Control Note naming a captured scene or viewport with rationale.',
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
  const exemption = findRule9ExemptionInAst(tokens);
  if (!exemption.found) {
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

  if (exemption.rationale.length < 15) {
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

const TARGET_REPO_SLUG = 'lance-r17/neuet-agent-studio';
const DEPLOY_PAGES_WORKFLOW_PATH = '.github/workflows/deploy-pages.yml';
const DEPLOY_PAGES_RUN_URL_RE =
  /^https:\/\/github\.com\/lance-r17\/neuet-agent-studio\/actions\/runs\/\d+(?:\/attempts\/\d+)?$/;
const FULL_HEX_40_RE = /^[0-9a-f]{40}$/i;
const ALL_ZERO_40_RE = /^0{40}$/;
const GATE2_SUMMARY_LINE =
  'Gate 2: explicit human approval required after independent Audit PASS, green checks and candidate preview';

function isValidFullSha40(sha) {
  return typeof sha === 'string' && FULL_HEX_40_RE.test(sha) && !ALL_ZERO_40_RE.test(sha);
}

function compareCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function defaultGitExec(repoRoot, args) {
  try {
    const stdout = execFileSync('git', args, {
      cwd: repoRoot,
      encoding: null,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout };
  } catch (err) {
    return {
      ok: false,
      stdout: Buffer.alloc(0),
      stderr: err?.stderr ? Buffer.from(err.stderr).toString('utf8') : String(err?.message ?? err),
    };
  }
}

function defaultGhExec(repoRoot, args) {
  try {
    const stdout = execFileSync('gh', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout };
  } catch (err) {
    return {
      ok: false,
      stdout: '',
      stderr: err?.stderr ? String(err.stderr).trim() : String(err?.message ?? err),
    };
  }
}

/**
 * Verifies the newest matching GitHub Actions `deploy-pages.yml` push run on `main`
 * for an authoritative `mergeCommit.oid` (strictly read-only, paginated GET).
 * @param {{
 *   repoRoot?: string;
 *   prNumber: number | string;
 *   mergeCommitOid: string;
 *   ghRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: string; stderr?: string };
 *   maxPages?: number;
 * }} options
 */
export function verifyDeployPagesRunForMergedPr({
  repoRoot = REPO_ROOT,
  prNumber,
  mergeCommitOid,
  ghRunner = defaultGhExec,
  maxPages = 20,
}) {
  const errors = [];
  const label = `pr#${prNumber}`;
  if (!isValidFullSha40(mergeCommitOid)) {
    errors.push(
      makeIssue(
        label,
        1,
        'mergeCommit',
        'teardown-missing-merge-commit',
        `Merged PR #${prNumber} is missing an authoritative 40-hex mergeCommit.oid (got "${String(mergeCommitOid ?? '')}").`,
      ),
    );
    return { ok: false, mergeCommitOid: null, run: null, errors };
  }

  const expectedSha = mergeCommitOid.toLowerCase();
  const perPage = 100;
  const allRuns = [];
  let totalCount = null;
  let pagesFetched = 0;

  for (let page = 1; page <= maxPages; page++) {
    const endpoint = `repos/${TARGET_REPO_SLUG}/actions/workflows/deploy-pages.yml/runs?event=push&branch=main&head_sha=${expectedSha}&per_page=${perPage}&page=${page}`;
    const res = ghRunner(repoRoot, ['api', '--method', 'GET', endpoint]);
    if (!res.ok) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-api-error',
          `Failed to query deploy-pages.yml workflow runs via gh api: ${res.stderr || 'unknown error'}`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    let payload;
    try {
      payload = JSON.parse(res.stdout);
    } catch (err) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-payload',
          `Malformed JSON from deploy-pages.yml workflow runs API: ${err.message}`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.workflow_runs)) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-payload',
          'Missing workflow_runs array in deploy-pages.yml API response.',
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    if (typeof payload.total_count === 'number' && Number.isFinite(payload.total_count)) {
      totalCount = payload.total_count;
    }

    pagesFetched += 1;
    allRuns.push(...payload.workflow_runs);

    if (payload.workflow_runs.length < perPage) {
      break;
    }
    if (totalCount !== null && allRuns.length >= totalCount) {
      break;
    }
    if (page === maxPages) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-pagination-truncated',
          `Stopped after ${maxPages} pages (${allRuns.length} runs); refusing truncated workflow run listing.`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }
  }

  const matchingRuns = [];
  for (const run of allRuns) {
    if (!run || typeof run !== 'object' || Array.isArray(run)) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-payload',
          'Encountered non-object workflow run entry in deploy-pages.yml API response.',
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }
    const hasPath = typeof run.path === 'string' && run.path.length > 0;
    const hasWorkflow = typeof run.workflow === 'string' && run.workflow.length > 0;
    const workflowMatch =
      (hasPath || hasWorkflow) &&
      (!hasPath || run.path === DEPLOY_PAGES_WORKFLOW_PATH) &&
      (!hasWorkflow ||
        run.workflow === DEPLOY_PAGES_WORKFLOW_PATH ||
        run.workflow === 'deploy-pages.yml');
    const eventMatch = run.event === 'push';
    const branchMatch = run.head_branch === 'main';
    const shaMatch = typeof run.head_sha === 'string' && run.head_sha.toLowerCase() === expectedSha;
    if (!workflowMatch || !eventMatch || !branchMatch || !shaMatch) {
      continue;
    }

    const createdMs = typeof run.created_at === 'string' ? Date.parse(run.created_at) : Number.NaN;
    const idOk = Number.isSafeInteger(run.id) && run.id > 0;
    const attemptOk = Number.isInteger(run.run_attempt) && run.run_attempt >= 1;
    const urlOk = typeof run.html_url === 'string' && DEPLOY_PAGES_RUN_URL_RE.test(run.html_url);

    if (!idOk || !attemptOk || !urlOk || Number.isNaN(createdMs)) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-run-metadata',
          `Matching deploy-pages.yml run has malformed metadata (id=${String(run.id)}, attempt=${String(run.run_attempt)}, created_at=${String(run.created_at)}, html_url=${String(run.html_url)}).`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    matchingRuns.push({
      id: run.id,
      runAttempt: run.run_attempt,
      runUrl: run.html_url,
      workflowPath: run.path ?? run.workflow,
      event: run.event,
      headBranch: run.head_branch,
      headSha: run.head_sha.toLowerCase(),
      status: String(run.status ?? ''),
      conclusion: run.conclusion === null || run.conclusion === undefined ? null : String(run.conclusion),
      createdAt: run.created_at,
      createdMs,
    });
  }

  if (matchingRuns.length === 0) {
    errors.push(
      makeIssue(
        label,
        1,
        'deploy-pages',
        'teardown-pages-run-missing',
        `No matching deploy-pages.yml push run on main found for mergeCommit ${expectedSha} (inspected ${allRuns.length} run(s) across ${pagesFetched} page(s)).`,
      ),
    );
    return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
  }

  // Select strictly the newest matching run by creation order, then run ID, then run_attempt.
  matchingRuns.sort(
    (a, b) => b.createdMs - a.createdMs || b.id - a.id || b.runAttempt - a.runAttempt,
  );
  const newest = matchingRuns[0];

  if (newest.status !== 'completed' || newest.conclusion !== 'success') {
    errors.push(
      makeIssue(
        label,
        1,
        'deploy-pages',
        'teardown-pages-run-not-succeeded',
        `Newest deploy-pages.yml run ${newest.id} (attempt ${newest.runAttempt}) for ${expectedSha} is status=${newest.status}, conclusion=${String(newest.conclusion)} (${newest.runUrl}); required completed/success.`,
      ),
    );
    return { ok: false, mergeCommitOid: expectedSha, run: newest, errors };
  }

  return {
    ok: true,
    mergeCommitOid: expectedSha,
    run: newest,
    errors: [],
  };
}

/**
 * Evaluates read-only PR teardown eligibility (state === MERGED, deploy-pages.yml push completion
 * for mergeCommit.oid, and conservative local branch classification).
 * Never mutates branches, worktrees, or remote state.
 * @param {{
 *   repoRoot?: string;
 *   prJson: any;
 *   ghRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: string; stderr?: string };
 *   gitRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: Buffer; stderr?: string };
 * }} options
 */
export function evaluatePrTeardown({
  repoRoot = REPO_ROOT,
  prJson,
  ghRunner = defaultGhExec,
  gitRunner = defaultGitExec,
}) {
  const errors = [];
  const prNum = prJson?.number ?? '?';
  const label = `pr#${prNum}`;

  if (!prJson || typeof prJson !== 'object') {
    errors.push(makeIssue(label, 1, 'pr', 'teardown-invalid-pr', 'Missing PR payload for teardown check.'));
    return { ok: false, eligible: false, pages: null, branches: [], errors };
  }

  if (prJson.state !== 'MERGED') {
    errors.push(
      makeIssue(
        label,
        1,
        'state',
        'teardown-not-eligible-unmerged',
        `PR #${prNum} is not eligible for teardown (state=${String(prJson.state ?? 'unknown')}); PR must be MERGED before teardown or deploy-pages.yml checks.`,
      ),
    );
    return {
      ok: false,
      eligible: false,
      pages: null,
      branches: [],
      errors,
    };
  }

  const mergeCommitOid = prJson.mergeCommit?.oid ?? '';
  const pagesRes = verifyDeployPagesRunForMergedPr({
    repoRoot,
    prNumber: prNum,
    mergeCommitOid,
    ghRunner,
  });
  if (!pagesRes.ok) {
    errors.push(...pagesRes.errors);
  }

  const wtRes = gitRunner(repoRoot, ['worktree', 'list', '--porcelain']);
  if (!wtRes.ok) {
    errors.push(
      makeIssue(
        label,
        1,
        'worktree',
        'teardown-git-error',
        `Unable to list git worktrees: ${wtRes.stderr || 'git worktree list failed'}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }
  const checkedOutBranches = [];
  for (const line of wtRes.stdout.toString('utf8').split('\n')) {
    if (line.startsWith('branch refs/heads/')) {
      checkedOutBranches.push(line.slice('branch refs/heads/'.length).trim());
    }
  }

  const refRes = gitRunner(repoRoot, [
    'for-each-ref',
    '--format=%(refname:short) %(objectname)',
    'refs/heads/',
  ]);
  if (!refRes.ok) {
    errors.push(
      makeIssue(
        label,
        1,
        'branches',
        'teardown-git-error',
        `Unable to list local branches: ${refRes.stderr || 'git for-each-ref failed'}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }

  const localBranches = refRes.stdout
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, tip] = line.split(' ');
      const ancRes = gitRunner(repoRoot, ['merge-base', '--is-ancestor', tip, 'main']);
      return { name, tip, isAncestorOfMain: ancRes.ok };
    });

  const prsRes = ghRunner(repoRoot, [
    'pr',
    'list',
    '-R',
    TARGET_REPO_SLUG,
    '--state',
    'all',
    '--limit',
    '50',
    '--json',
    'number,state,headRefName,headRefOid',
  ]);
  if (!prsRes.ok) {
    errors.push(
      makeIssue(
        label,
        1,
        'pullRequests',
        'teardown-gh-pr-list-error',
        `Unable to list repository PRs via gh pr list: ${prsRes.stderr || 'unknown error'}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }

  let pullRequests;
  try {
    pullRequests = JSON.parse(prsRes.stdout);
    if (!Array.isArray(pullRequests)) {
      throw new Error('Expected JSON array.');
    }
  } catch (err) {
    errors.push(
      makeIssue(
        label,
        1,
        'pullRequests',
        'teardown-gh-pr-list-invalid',
        `Invalid JSON from gh pr list: ${err.message}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }

  const branches = classifyLocalBranchesForTeardown({
    localBranches,
    checkedOutBranches,
    pullRequests,
    archivalMappings: [
      { branch: 'lance-r17/issue-12-backfill', prNumber: 13, expectedTip: '459600589265d2b364e829d710a7eab38a3fdb4d' },
      { branch: 'lance-r17/issue-16-layering', prNumber: 17, expectedTip: '4f9767f99ae331c26541a88f0d7dbc5296e9231f' },
    ],
  });

  return {
    ok: errors.length === 0,
    eligible: true,
    pages: pagesRes,
    branches,
    errors,
  };
}

/**
 * Runs read-only pre-audit self-flight checks over a frozen Git diff + PR identity or draft body.
 * @param {{
 *   repoRoot?: string;
 *   prNumber?: string | number | null;
 *   baseRef?: string | null;
 *   headRef?: string | null;
 *   textFile?: string | null;
 *   gitRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: Buffer; stderr?: string };
 *   ghRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: string; stderr?: string };
 * }} options
 */
export function runPreAudit({
  repoRoot = REPO_ROOT,
  prNumber = null,
  baseRef = null,
  headRef = null,
  textFile = null,
  gitRunner = defaultGitExec,
  ghRunner = defaultGhExec,
}) {
  const errors = [];
  const isPrMode = prNumber !== null && prNumber !== undefined;

  let draftBodyOverride = null;
  if (textFile !== null && textFile !== undefined) {
    const resolvedTextPath = path.resolve(repoRoot, textFile);
    try {
      const stat = fs.statSync(resolvedTextPath);
      if (!stat.isFile()) {
        errors.push(
          makeIssue('text-file', 1, 'textFile', 'pre-audit-invalid-text-file', 'Provided --text-file is not a regular file.'),
        );
        return { ok: false, mode: isPrMode ? 'pr' : 'refs', errors };
      }
      draftBodyOverride = fs.readFileSync(resolvedTextPath, 'utf8');
    } catch (err) {
      errors.push(
        makeIssue(
          'text-file',
          1,
          'textFile',
          'pre-audit-unreadable-text-file',
          `Unable to read --text-file: ${err.message}`,
        ),
      );
      return { ok: false, mode: isPrMode ? 'pr' : 'refs', errors };
    }
  }

  let effectiveBaseRef = baseRef;
  let effectiveHeadRef = headRef;
  let publishedBody = null;
  let bodySource = 'text-file';
  let resolvedPrNumber = null;

  if (isPrMode) {
    const prStr = String(prNumber).replace(/^#/, '');
    if (!/^[1-9]\d*$/.test(prStr)) {
      errors.push(
        makeIssue('pr', 1, 'pr', 'pre-audit-invalid-pr-number', `Invalid --pr number: ${String(prNumber)}`),
      );
      return { ok: false, mode: 'pr', errors };
    }
    resolvedPrNumber = Number(prStr);

    const ghRes = ghRunner(repoRoot, [
      'pr',
      'view',
      '-R',
      TARGET_REPO_SLUG,
      prStr,
      '--json',
      'number,state,baseRefName,baseRefOid,headRefOid,body',
    ]);
    if (!ghRes.ok) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'pr',
          'pre-audit-gh-pr-view-failed',
          `gh pr view failed: ${ghRes.stderr || 'unknown error'}`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    let prJson;
    try {
      prJson = JSON.parse(ghRes.stdout);
    } catch (err) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'pr',
          'pre-audit-invalid-pr-json',
          `Malformed JSON from gh pr view: ${err.message}`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (!prJson || typeof prJson !== 'object' || Number(prJson.number) !== resolvedPrNumber) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'number',
          'pre-audit-pr-identity-mismatch',
          `PR payload number (${String(prJson?.number)}) does not match requested PR #${resolvedPrNumber}.`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (prJson.state !== 'OPEN') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'state',
          'pre-audit-pr-not-open',
          `PR #${resolvedPrNumber} must be OPEN for pre-audit self-flight (got state=${String(prJson.state)}).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (prJson.baseRefName !== 'main') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'baseRefName',
          'pre-audit-non-main-base',
          `PR #${resolvedPrNumber} baseRefName must be "main" (got "${String(prJson.baseRefName)}").`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (!isValidFullSha40(prJson.baseRefOid) || !isValidFullSha40(prJson.headRefOid)) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'refs',
          'pre-audit-invalid-pr-refs',
          `PR #${resolvedPrNumber} has invalid baseRefOid/headRefOid.`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    const baseOid = prJson.baseRefOid.toLowerCase();
    const headOid = prJson.headRefOid.toLowerCase();

    const baseTypeRes = gitRunner(repoRoot, ['cat-file', '-t', baseOid]);
    if (!baseTypeRes.ok || baseTypeRes.stdout.toString('utf8').trim() !== 'commit') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'baseRefOid',
          'pre-audit-missing-local-commit',
          `PR baseRefOid ${baseOid} is not available locally (no auto-fetch performed).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    const headTypeRes = gitRunner(repoRoot, ['cat-file', '-t', headOid]);
    if (!headTypeRes.ok || headTypeRes.stdout.toString('utf8').trim() !== 'commit') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'headRefOid',
          'pre-audit-missing-local-commit',
          `PR headRefOid ${headOid} is not available locally (no auto-fetch performed).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    const checkoutHeadRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
    if (!checkoutHeadRes.ok) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'HEAD',
          'pre-audit-unresolved-checkout-head',
          'Unable to resolve checked-out HEAD commit.',
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }
    const checkoutHeadOid = checkoutHeadRes.stdout.toString('utf8').trim().toLowerCase();
    if (checkoutHeadOid !== headOid) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'HEAD',
          'pre-audit-head-mismatch',
          `Checked-out HEAD (${checkoutHeadOid}) does not match PR #${resolvedPrNumber} headRefOid (${headOid}).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    effectiveBaseRef = baseOid;
    effectiveHeadRef = headOid;
    if (typeof prJson.body !== 'string') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'body',
          'pre-audit-missing-pr-body',
          `PR #${resolvedPrNumber} payload is missing a string body.`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }
    publishedBody = prJson.body;
    bodySource = draftBodyOverride !== null ? 'pr-body+text-file' : 'pr-body';
  } else {
    if (draftBodyOverride === null) {
      errors.push(
        makeIssue(
          'cli',
          1,
          'textFile',
          'pre-audit-missing-text-file',
          'Ref-only --pre-audit (--base/--head) requires --text-file <draft.md>.',
        ),
      );
      return { ok: false, mode: 'refs', errors };
    }
    bodySource = 'text-file';
  }

  const risk = classifyRiskFromRefs({
    repoRoot,
    baseRef: effectiveBaseRef,
    headRef: effectiveHeadRef,
    gitRunner,
  });
  if (!risk.ok) {
    errors.push(makeIssue('diff', 1, 'diff', risk.error.rule, risk.error.message));
    return {
      ok: false,
      mode: isPrMode ? 'pr' : 'refs',
      prNumber: resolvedPrNumber,
      errors,
    };
  }

  // Load GLOSSARY.md from frozen headOid (never working tree).
  const glossaryBlobRes = gitRunner(repoRoot, ['show', `${risk.headOid}:GLOSSARY.md`]);
  if (!glossaryBlobRes.ok) {
    errors.push(
      makeIssue(
        'GLOSSARY.md',
        1,
        'glossary',
        'pre-audit-glossary-missing',
        `Unable to read GLOSSARY.md from frozen head commit ${risk.headOid.slice(0, 7)}.`,
      ),
    );
    return {
      ok: false,
      mode: isPrMode ? 'pr' : 'refs',
      prNumber: resolvedPrNumber,
      baseOid: risk.baseOid,
      headOid: risk.headOid,
      mergeBaseOid: risk.mergeBaseOid,
      band: risk.band,
      challengerMode: risk.challengerMode,
      reasons: risk.reasons,
      requiredCards: risk.requiredCards,
      changedLines: risk.changedLines,
      pathCount: risk.pathCount,
      errors,
    };
  }
  const glossaryMatcher = createGlossaryMatcher(glossaryBlobRes.stdout.toString('utf8'));

  // Determine surviving changed paths (exclude deleted files via --diff-filter=d).
  const survivingRes = gitRunner(repoRoot, [
    'diff',
    '-z',
    '--diff-filter=d',
    '--name-only',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    risk.mergeBaseOid,
    risk.headOid,
    '--',
  ]);
  if (!survivingRes.ok) {
    errors.push(
      makeIssue(
        'diff',
        1,
        'diff',
        'pre-audit-surviving-diff-failed',
        `Unable to enumerate surviving changed files for ${risk.mergeBaseOid.slice(0, 7)}..${risk.headOid.slice(0, 7)}.`,
      ),
    );
    return {
      ok: false,
      mode: isPrMode ? 'pr' : 'refs',
      prNumber: resolvedPrNumber,
      baseOid: risk.baseOid,
      headOid: risk.headOid,
      mergeBaseOid: risk.mergeBaseOid,
      band: risk.band,
      challengerMode: risk.challengerMode,
      reasons: risk.reasons,
      requiredCards: risk.requiredCards,
      changedLines: risk.changedLines,
      pathCount: risk.pathCount,
      errors,
    };
  }

  const survivingMarkdownPaths = Array.from(
    new Set(
      parseNulPathList(survivingRes.stdout)
        .map((p) => p.replace(/\\/g, '/'))
        .filter((p) => /\.(?:md|markdown)$/i.test(p)),
    ),
  ).sort(compareCodePoint);

  const glossaryErrors = [];
  for (const relPath of survivingMarkdownPaths) {
    const blobRes = gitRunner(repoRoot, ['show', `${risk.headOid}:${relPath}`]);
    if (!blobRes.ok) {
      glossaryErrors.push(
        makeIssue(
          relPath,
          1,
          'blob',
          'pre-audit-doc-blob-unreadable',
          `Unable to read changed document "${relPath}" at frozen head ${risk.headOid.slice(0, 7)}.`,
        ),
      );
      continue;
    }
    scanAstProseForGlossary(
      repoRoot,
      relPath,
      blobRes.stdout.toString('utf8'),
      glossaryMatcher,
      glossaryErrors,
      0,
      {
        checkRelativeLinks: false,
        omitGlossaryAvoidDefinitions: relPath === 'GLOSSARY.md',
      },
    );
  }

  if (isPrMode) {
    scanAstProseForGlossary(
      repoRoot,
      `pr#${resolvedPrNumber}:body`,
      publishedBody,
      glossaryMatcher,
      glossaryErrors,
      0,
      {
        checkRelativeLinks: false,
        omitGlossaryAvoidDefinitions: false,
      },
    );
    if (draftBodyOverride !== null) {
      scanAstProseForGlossary(
        repoRoot,
        `pr#${resolvedPrNumber}:draft-body`,
        draftBodyOverride,
        glossaryMatcher,
        glossaryErrors,
        0,
        {
          checkRelativeLinks: false,
          omitGlossaryAvoidDefinitions: false,
        },
      );
    }
  } else {
    scanAstProseForGlossary(
      repoRoot,
      'draft-body',
      draftBodyOverride,
      glossaryMatcher,
      glossaryErrors,
      0,
      {
        checkRelativeLinks: false,
        omitGlossaryAvoidDefinitions: false,
      },
    );
  }
  errors.push(...glossaryErrors);

  // Evidence verification over full Git-derived path list.
  // In PR mode, always validate published PR body and also validate any --text-file draft.
  let evidenceOk = false;
  let evidenceDisposition = 'unverified';
  if (!isPrMode && risk.renderAffectingPaths.length > 0) {
    evidenceOk = false;
    evidenceDisposition = 'unverified-requires-pr';
    errors.push(
      makeIssue(
        'evidence',
        1,
        'evidence',
        'pre-audit-render-requires-pr',
        `Render-affecting paths changed (${risk.renderAffectingPaths.join(', ')}); PR-bound ui-evidence/pr-<N>/<HEAD> cannot be verified in ref-only mode. Re-run with --pre-audit --pr <N>.`,
      ),
    );
  } else if (isPrMode) {
    const pubEvRes = verifyPrEvidence({
      number: resolvedPrNumber,
      headRefOid: risk.headOid,
      files: risk.paths,
      body: publishedBody,
    });
    evidenceOk = pubEvRes.ok;
    evidenceDisposition = pubEvRes.mode;
    if (!pubEvRes.ok) {
      errors.push(...pubEvRes.errors);
    }
    if (draftBodyOverride !== null) {
      const draftEvRes = verifyPrEvidence({
        number: resolvedPrNumber,
        headRefOid: risk.headOid,
        files: risk.paths,
        body: draftBodyOverride,
      });
      if (!draftEvRes.ok) {
        evidenceOk = false;
        for (const err of draftEvRes.errors) {
          errors.push(
            makeIssue(
              `pr#${resolvedPrNumber}:draft-body`,
              err.line,
              err.field,
              err.rule,
              `[--text-file draft] ${err.message}`,
            ),
          );
        }
      }
    }
  } else {
    const evRes = verifyPrEvidence({
      number: 0,
      headRefOid: risk.headOid,
      files: risk.paths,
      body: draftBodyOverride,
    });
    evidenceOk = evRes.ok;
    evidenceDisposition = evRes.mode;
    if (!evRes.ok) {
      errors.push(...evRes.errors);
    }
  }

  return {
    ok: errors.length === 0,
    mode: isPrMode ? 'pr' : 'refs',
    prNumber: resolvedPrNumber,
    bodySource,
    baseOid: risk.baseOid,
    headOid: risk.headOid,
    mergeBaseOid: risk.mergeBaseOid,
    band: risk.band,
    challengerMode: risk.challengerMode,
    reasons: risk.reasons,
    requiredCards: risk.requiredCards,
    changedLines: risk.changedLines,
    pathCount: risk.pathCount,
    evidence: {
      ok: evidenceOk,
      disposition: evidenceDisposition,
      renderAffectingPaths: risk.renderAffectingPaths,
    },
    glossary: {
      ok: glossaryErrors.length === 0,
      scannedDocs: survivingMarkdownPaths,
      scannedBody: true,
      scannedDraft: draftBodyOverride !== null,
      violationCount: glossaryErrors.length,
    },
    gate2: {
      required: true,
      summary: GATE2_SUMMARY_LINE,
    },
    errors,
  };
}

/**
 * Strictly parses CLI arguments, failing closed on unknown options, missing values,
 * duplicate flags, or incompatible flag combinations.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const opts = {
    ok: true,
    error: null,
    mode: 'repo',
    homeDir: os.homedir(),
    repoRoot: REPO_ROOT,
    prNumber: null,
    githubOutput: null,
    checkTeardown: false,
    json: false,
    baseRef: null,
    headRef: null,
    paths: null,
    textFile: null,
  };

  let modeSetBy = null;
  const seenFlags = new Set();

  const fail = (message) => ({ ...opts, ok: false, error: message });

  const setMode = (mode, flag) => {
    if (modeSetBy !== null) {
      return `Incompatible or duplicate mode flag "${flag}" (mode already set by "${modeSetBy}").`;
    }
    modeSetBy = flag;
    opts.mode = mode;
    return null;
  };

  const requireSingleValue = (flag, idx) => {
    if (seenFlags.has(flag)) {
      return { ok: false, error: `Duplicate flag "${flag}".` };
    }
    const next = argv[idx + 1];
    if (next === undefined || next === '' || next.startsWith('--')) {
      return { ok: false, error: `Missing value for flag "${flag}".` };
    }
    seenFlags.add(flag);
    return { ok: true, value: next };
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check-host') {
      const err = setMode('check-host', arg);
      if (err) return fail(err);
    } else if (arg === '--classify-ci') {
      const err = setMode('classify-ci', arg);
      if (err) return fail(err);
    } else if (arg === '--classify-risk') {
      const err = setMode('classify-risk', arg);
      if (err) return fail(err);
    } else if (arg === '--pre-audit') {
      const err = setMode('pre-audit', arg);
      if (err) return fail(err);
    } else if (arg === '--check-pr') {
      const err = setMode('check-pr', arg);
      if (err) return fail(err);
      const val = requireSingleValue('--check-pr', i);
      if (!val.ok) return fail(val.error);
      opts.prNumber = val.value.replace(/^#/, '');
      i += 1;
    } else if (arg === '--pr') {
      const val = requireSingleValue('--pr', i);
      if (!val.ok) return fail(val.error);
      opts.prNumber = val.value.replace(/^#/, '');
      i += 1;
    } else if (arg === '--check-teardown') {
      if (seenFlags.has(arg)) return fail(`Duplicate flag "${arg}".`);
      seenFlags.add(arg);
      opts.checkTeardown = true;
    } else if (arg === '--json') {
      if (seenFlags.has(arg)) return fail(`Duplicate flag "${arg}".`);
      seenFlags.add(arg);
      opts.json = true;
    } else if (arg === '--home') {
      const val = requireSingleValue('--home', i);
      if (!val.ok) return fail(val.error);
      opts.homeDir = path.resolve(val.value);
      i += 1;
    } else if (arg === '--repo-root') {
      const val = requireSingleValue('--repo-root', i);
      if (!val.ok) return fail(val.error);
      opts.repoRoot = path.resolve(val.value);
      i += 1;
    } else if (arg === '--github-output') {
      const val = requireSingleValue('--github-output', i);
      if (!val.ok) return fail(val.error);
      opts.githubOutput = val.value;
      i += 1;
    } else if (arg === '--base') {
      const val = requireSingleValue('--base', i);
      if (!val.ok) return fail(val.error);
      opts.baseRef = val.value;
      i += 1;
    } else if (arg === '--head') {
      const val = requireSingleValue('--head', i);
      if (!val.ok) return fail(val.error);
      opts.headRef = val.value;
      i += 1;
    } else if (arg === '--text-file') {
      const val = requireSingleValue('--text-file', i);
      if (!val.ok) return fail(val.error);
      opts.textFile = path.resolve(val.value);
      i += 1;
    } else if (arg === '--paths') {
      if (seenFlags.has(arg)) return fail(`Duplicate flag "${arg}".`);
      seenFlags.add(arg);
      const collected = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        collected.push(argv[++i]);
      }
      if (collected.length === 0) {
        return fail('Flag "--paths" requires one or more repo-relative path arguments.');
      }
      opts.paths = collected;
    } else {
      return fail(`Unknown or unexpected option "${arg}".`);
    }
  }

  // Validate flag compatibility per mode.
  if (opts.checkTeardown && opts.mode !== 'check-pr') {
    return fail('Flag "--check-teardown" requires "--check-pr <N>".');
  }
  if (seenFlags.has('--home') && opts.mode !== 'check-host') {
    return fail('Flag "--home" is only valid with "--check-host".');
  }
  if (seenFlags.has('--github-output') && opts.mode !== 'classify-ci') {
    return fail('Flag "--github-output" is only valid with "--classify-ci".');
  }
  if (seenFlags.has('--pr') && opts.mode !== 'pre-audit') {
    return fail('Flag "--pr" is only valid with "--pre-audit" (use "--check-pr <N>" for PR checks).');
  }
  if (seenFlags.has('--text-file') && opts.mode !== 'pre-audit') {
    return fail('Flag "--text-file" is only valid with "--pre-audit".');
  }
  if (seenFlags.has('--paths')) {
    if (opts.mode === 'pre-audit') {
      return fail('Flag "--paths" is forbidden in "--pre-audit" mode (use frozen refs or --pr <N>).');
    }
    if (opts.mode !== 'classify-risk') {
      return fail('Flag "--paths" is only valid with "--classify-risk".');
    }
  }
  if ((seenFlags.has('--base') || seenFlags.has('--head')) && opts.mode !== 'classify-risk' && opts.mode !== 'pre-audit') {
    return fail('Flags "--base" and "--head" are only valid with "--classify-risk" or "--pre-audit".');
  }
  if (opts.json && opts.mode !== 'classify-risk' && opts.mode !== 'pre-audit') {
    return fail('Flag "--json" is only valid with "--classify-risk" or "--pre-audit".');
  }

  if (opts.mode === 'check-pr') {
    if (!opts.prNumber || !/^[1-9]\d*$/.test(opts.prNumber)) {
      return fail(`Invalid --check-pr number: ${String(opts.prNumber ?? '')}`);
    }
  }

  if (opts.mode === 'classify-risk') {
    const hasPaths = opts.paths !== null;
    const hasBase = opts.baseRef !== null;
    const hasHead = opts.headRef !== null;
    if (hasPaths && (hasBase || hasHead)) {
      return fail('Cannot combine "--paths" with "--base" or "--head" in "--classify-risk".');
    }
    if (!hasPaths && (!hasBase || !hasHead)) {
      return fail('Mode "--classify-risk" requires either "--base <ref> --head <ref>" or "--paths <path>...".');
    }
  }

  if (opts.mode === 'pre-audit') {
    const hasPr = seenFlags.has('--pr');
    const hasBase = opts.baseRef !== null;
    const hasHead = opts.headRef !== null;
    if (hasPr && (hasBase || hasHead)) {
      return fail('Cannot combine "--pr" with "--base" or "--head" in "--pre-audit".');
    }
    if (hasPr) {
      if (!opts.prNumber || !/^[1-9]\d*$/.test(opts.prNumber)) {
        return fail(`Invalid --pr number: ${String(opts.prNumber ?? '')}`);
      }
    } else {
      if (!hasBase || !hasHead) {
        return fail('Mode "--pre-audit" requires "--pr <N>" or "--base <ref> --head <ref> --text-file <draft.md>".');
      }
      if (!opts.textFile) {
        return fail('Ref-only "--pre-audit" (--base/--head) requires "--text-file <draft.md>".');
      }
    }
  }

  return opts;
}

function printErrors(errors) {
  for (const err of errors) {
    console.error(`  ${err.file}:${err.line} [${err.field} | ${err.rule}] ${err.message}`);
  }
}

function formatRiskJsonPayload(res) {
  const payload = {
    mode: res.mode,
    band: res.band,
    challengerMode: res.challengerMode,
    reasons: res.reasons,
    requiredCards: res.requiredCards,
    changedLines: res.changedLines,
    pathCount: res.pathCount,
    paths: res.paths,
    renderAffectingPaths: res.renderAffectingPaths,
    binaryPaths: res.binaryPaths,
  };
  if (res.mode === 'refs') {
    payload.baseOid = res.baseOid;
    payload.headOid = res.headOid;
    payload.mergeBaseOid = res.mergeBaseOid;
  }
  return payload;
}

function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.ok) {
    console.error(`Factory CLI Error: ${opts.error}`);
    process.exit(1);
  }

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

  if (opts.mode === 'classify-risk') {
    const res =
      opts.paths !== null
        ? classifyRiskFromPaths(opts.paths)
        : classifyRiskFromRefs({
            repoRoot: opts.repoRoot,
            baseRef: opts.baseRef,
            headRef: opts.headRef,
          });
    if (!res.ok) {
      if (opts.json) {
        console.log(JSON.stringify({ ok: false, mode: res.mode, error: res.error }, null, 2));
      } else {
        console.error(`Risk Classification FAILED [${res.error.rule}]: ${res.error.message}`);
      }
      process.exit(1);
    }
    if (opts.json) {
      console.log(JSON.stringify(formatRiskJsonPayload(res), null, 2));
    } else {
      console.log(
        `Risk Classification: ${res.band} (challengerMode=${res.challengerMode}, changedLines=${res.changedLines === null ? 'unmeasured' : res.changedLines}, pathCount=${res.pathCount})`,
      );
      if (res.mode === 'refs') {
        console.log(`  Range: base=${res.baseOid.slice(0, 7)} mergeBase=${res.mergeBaseOid.slice(0, 7)} head=${res.headOid.slice(0, 7)}`);
      }
      console.log(`  Reasons: ${res.reasons.join(', ')}`);
      console.log(`  Required Cards: ${res.requiredCards.join(', ')}`);
    }
    process.exit(0);
  }

  if (opts.mode === 'pre-audit') {
    const res = runPreAudit({
      repoRoot: opts.repoRoot,
      prNumber: opts.prNumber,
      baseRef: opts.baseRef,
      headRef: opts.headRef,
      textFile: opts.textFile,
    });
    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.ok ? 0 : 1);
    }
    if (res.band) {
      console.log(`Pre-Audit Self-Flight ${res.ok ? 'PASSED' : 'FAILED'}`);
      console.log(
        `  Risk Band: ${res.band} (challengerMode=${res.challengerMode}, changedLines=${res.changedLines === null ? 'unmeasured' : res.changedLines}, pathCount=${res.pathCount})`,
      );
      console.log(`  Reasons: ${res.reasons.join(', ')}`);
      console.log(`  Required Cards: ${res.requiredCards.join(', ')}`);
      if (res.evidence) {
        console.log(`  Evidence Disposition: ${res.evidence.disposition} (${res.evidence.ok ? 'PASS' : 'FAIL'})`);
      }
      if (res.glossary) {
        const bodyDesc =
          res.mode === 'pr'
            ? res.glossary.scannedDraft
              ? 'PR body + draft'
              : 'PR body'
            : 'draft body';
        console.log(
          `  Glossary Status: ${res.glossary.ok ? 'PASS' : 'FAIL'} (${res.glossary.scannedDocs.length} changed doc(s) + ${bodyDesc}, ${res.glossary.violationCount} violation(s))`,
        );
      }
      console.log(`  ${GATE2_SUMMARY_LINE}`);
    }
    if (!res.ok) {
      console.error(`Pre-Audit Self-Flight FAILED (${res.errors.length} issue(s)):`);
      printErrors(res.errors);
      process.exit(1);
    }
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
    const prViewRes = defaultGhExec(opts.repoRoot, [
      'pr',
      'view',
      '-R',
      TARGET_REPO_SLUG,
      opts.prNumber,
      '--json',
      'number,headRefOid,headRefName,state,body,files,mergeCommit',
    ]);
    if (!prViewRes.ok) {
      console.error(`Factory PR Check UNVERIFIED (gh pr view failed): ${prViewRes.stderr}`);
      process.exit(1);
    }
    let prJson;
    try {
      prJson = JSON.parse(prViewRes.stdout);
    } catch (err) {
      console.error(`Factory PR Check UNVERIFIED (invalid gh pr view JSON): ${err.message}`);
      process.exit(1);
    }

    if (!prJson || typeof prJson !== 'object' || Number(prJson.number) !== Number(opts.prNumber)) {
      console.error(
        `Factory PR Check UNVERIFIED: PR payload number (${String(prJson?.number)}) does not match requested PR #${opts.prNumber}.`,
      );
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
      const tdRes = evaluatePrTeardown({
        repoRoot: opts.repoRoot,
        prJson,
      });
      if (!tdRes.eligible) {
        console.error(`Factory PR #${opts.prNumber} Teardown NOT ELIGIBLE (${tdRes.errors[0]?.message ?? 'PR not merged'}).`);
        process.exit(1);
      }
      if (tdRes.pages?.ok && tdRes.pages.run) {
        const run = tdRes.pages.run;
        console.log(
          `  [teardown:pages] PASS deploy-pages.yml mergeCommit=${tdRes.pages.mergeCommitOid} run=${run.id} attempt=${run.runAttempt} status=${run.status} conclusion=${run.conclusion} url=${run.runUrl}`,
        );
      }
      for (const item of tdRes.branches) {
        console.log(`  [teardown] ${item.branch} (${item.tip.slice(0, 7)}) -> ${item.status}: ${item.reason}`);
      }
      if (!tdRes.ok) {
        console.error(`Factory PR #${opts.prNumber} Teardown Check FAILED (${tdRes.errors.length} issue(s)):`);
        printErrors(tdRes.errors);
        process.exit(1);
      }
      console.log(`Factory PR #${opts.prNumber} Teardown Check PASSED.`);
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
