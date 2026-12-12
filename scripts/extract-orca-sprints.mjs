#!/usr/bin/env node
/**
 * Manual offline read-only Orca corpus extractor for NAS Software Factory sprints
 * (#14, #18, #23, #28, #31, #32).
 *
 * Security & WAL invariants:
 * - Dynamically imports `node:sqlite` ONLY inside `openReadOnlyDatabases`.
 * - Never uses `immutable=1`, never copies bare SQLite files without WAL/SHM,
 *   never executes writes, PRAGMA journal changes, or ATTACH statements.
 * - Pi session JSONL and Antigravity transcript inspection run ONLY when `--from-host`,
 *   `--pi-sessions-dir`, `--antigravity-brain-dir`, or explicit `opts.piSessionsDir` /
 *   `opts.antigravityBrainDir` are supplied (never implicitly via $HOME).
 * - Fails closed on missing/ambiguous correlation, unpaired/negative timings,
 *   incomplete governance spines, invalid DAG edges, or post-serialization leaks.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ZERO_EMOJI_VIOLATION_RE } from './check-zero-emoji.mjs';
import { createGlossaryMatcher } from './lib/glossary-guard.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
export const ALLOWLISTED_HOST_ORCA_DIR = '/home/node/.config/orca';
export const ALLOWLISTED_HOST_PI_SESSIONS_DIR = '/home/node/.pi/agent/sessions';
export const ALLOWLISTED_HOST_ANTIGRAVITY_BRAIN_DIR = '/home/node/.gemini/antigravity-cli/brain';
export const REQUIRED_SQLITE_FILES = ['bot-items.sqlite', 'orchestration.db'];
export const OPTIONAL_SQLITE_FILES = ['bot-work.sqlite', 'agent-session-domain.db'];

export const MIN_RECORDED_TURNS = 20;
export const MAX_RECORDED_TURNS = 35;

export const AGENT_DISPLAY_ORDER = ['ara', 'miro', 'zoe', 'kai', 'leo'];
export const ALL_BLOCK_LOG_KINDS = [
  'comms',
  'tool_read',
  'tool_edit',
  'command',
  'test_check',
  'verdict',
  'git',
];

export const AGENT_META = {
  ara: { name: 'Ara', role: 'orchestrator', roleLabel: 'Orchestrator', defaultStation: 'command' },
  miro: { name: 'Miro', role: 'strategist', roleLabel: 'Strategist', defaultStation: 'pitch_board' },
  zoe: { name: 'Zoe', role: 'creator', roleLabel: 'Creator', defaultStation: 'roundtable' },
  kai: { name: 'Kai', role: 'builder', roleLabel: 'Builder', defaultStation: 'deep_focus' },
  leo: { name: 'Leo', role: 'auditor', roleLabel: 'Auditor', defaultStation: 'fuzz_rig' },
};

export const KNOWN_BOT_IDS = new Map([
  ['bedfa592-ff1f-433f-82b6-4f8749a9bd09', 'ara'],
  ['023274d3-1034-4170-8aa1-e462a0462249', 'miro'],
  ['90c05ccf-133c-4647-8d65-303c0457d590', 'zoe'],
  ['1c7420f8-09b2-487e-b15f-f510693a0b35', 'kai'],
  ['970fe984-3d8f-4017-90ad-92879f92e3b8', 'leo'],
]);

export const TARGET_SPRINTS = [
  {
    issueNumber: 14,
    prNumber: 15,
    threadId: 'factory-14',
    title: 'Issue #14: Mobile-Responsive Shell and Visual PR Evidence (PR #15)',
    scopeTag: 'Mobile-Responsive Shell and Visual PR Evidence',
    focusArea: 'MobileTopBar, MobileDock, Swipe Sheet, and 85 Vector Icons',
    outputKind: 'design_kit',
    outputTitle: 'PR #15: Mobile Shell and Visual Evidence Kit',
    excludePrNumbers: [],
  },
  {
    issueNumber: 18,
    prNumber: 19,
    threadId: 'factory-18',
    title: 'Issue #18: Full-Bleed Desktop Canvas and Floating Islands (PR #19)',
    scopeTag: 'Full-Bleed Desktop Canvas and Floating Islands',
    focusArea: 'Floating Island Chrome, Canvas Framing, and Fallback Audit',
    outputKind: 'design_kit',
    outputTitle: 'PR #19: Full-Bleed Desktop Floating Islands',
    excludePrNumbers: [],
  },
  {
    issueNumber: 23,
    prNumber: 24,
    threadId: 'factory-23',
    title: 'Issue #23: 2D Visual Viewport Lock and Containment Guard (PR #24)',
    scopeTag: '2D Visual Viewport Lock and Containment Guard',
    focusArea: 'Visual Viewport Container Lock, Portrait Framing, and Clip Safety',
    outputKind: 'code_pr',
    outputTitle: 'PR #24: Visual Viewport Lock and Guard',
    excludePrNumbers: [],
  },
  {
    issueNumber: 28,
    prNumber: 30,
    threadId: 'factory-28',
    title: 'Issue #28: Deterministic Factory Gates and Dual-Context Audit (PR #30)',
    scopeTag: 'Deterministic Factory Gates and Dual-Context Audit',
    focusArea: 'AST Glossary Validation, Audit Circuit Breakers, and SIM Ledger',
    outputKind: 'audit_verdict',
    outputTitle: 'PR #30: Factory Harness Evolution Audit',
    excludePrNumbers: [],
  },
  {
    issueNumber: 31,
    prNumber: 37,
    threadId: 'factory-31',
    title: 'Issue #31: Spatial Choreography, Thread Replay and Outputs Provenance (PR #37)',
    scopeTag: 'Spatial Choreography, Thread Replay and Outputs Provenance',
    focusArea: 'Multi-Agent Spatial Beats, Thread Replay, and Outbox Provenance',
    outputKind: 'code_pr',
    outputTitle: 'PR #37: Spatial Choreography and Thread Replay',
    excludePrNumbers: [],
  },
  {
    issueNumber: 32,
    prNumber: 35,
    threadId: 'factory-32',
    title: 'Issue #32: Single-Row Command Dock and Segmented Squad Toggle (PR #35)',
    scopeTag: 'Single-Row Command Dock and Segmented Squad Toggle',
    focusArea: 'Single-Row Command Dock, Inspector Grid, and Squad Switcher',
    outputKind: 'code_pr',
    outputTitle: 'PR #35: Single-Row Command Dock and Inspector Grid',
    excludePrNumbers: [36],
  },
];

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const SESSION_TOKEN_RE = /\b(?:orca_session_id|bot-group-member|ctx_[0-9a-f]{6,}|task_[0-9a-f]{6,}|bot-item:[0-9a-f-]{8,})\b/i;
const HOST_PATH_RE = /(?:\/home\/node|\/Users\/|\.config\/orca|\.orca\/|\.pi(?:\/|\\|$)|\.gemini\b|antigravity-cli|\.sqlite\b|agent-session-domain\.db|orchestration\.db|bot-items\.sqlite|bot-work\.sqlite|\bnode:sqlite\b)/i;
const SECRET_OR_URL_RE = /(?:https?:\/\/|tail[0-9a-f]+\.ts\.net|\bghp_[A-Za-z0-9]{10,}|\bgho_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{10,}|\bBearer\s+[A-Za-z0-9._-]+|\[[^\]]+\]\([^)]+\))/i;
const CJK_RE = /[\u3000-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const UNICODE_ARROW_OR_GLYPH_RE = /[\u2190-\u21FF\u25A0-\u27BF]/;
const RAW_ROLE_ID_RE = /\b(?:orchestrator|strategist|creator|builder|auditor)\b/;
const RAW_ENUM_TOKEN_RE = /\b(?:term_|mcp_|proto_|role_)[a-z0-9_]+\b/i;
const PI_ALLOWLISTED_SUBDIR_RE = /^(?:--.*nas-(?:auditor-leo|strategist-miro)--|(?:audit35|audit37|issue28).*)/i;

const SEGMENT_SYNONYM_MAP = {
  bots: 'charters',
  bot: 'charter',
  sprites: 'characters',
  sprite: 'character',
  workers: 'helpers',
  worker: 'helper',
  files: 'modules',
  file: 'module',
  spaces: 'rooms',
  space: 'room',
  maps: 'layouts',
  map: 'layout',
  artifacts: 'outputs',
  artifact: 'output',
  deliverables: 'outputs',
  deliverable: 'output',
  briefs: 'dossiers',
  brief: 'dossier',
  channel: 'comms',
  channels: 'comms',
  build: 'compile',
  builds: 'compiles',
};

export function parseUtcMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : null;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)) {
    const ms = Date.parse(`${raw.replace(' ', 'T')}Z`);
    return Number.isFinite(ms) && ms > 0 ? Math.trunc(ms) : null;
  }
  const ms = Date.parse(raw);
  return Number.isFinite(ms) && ms > 0 ? Math.trunc(ms) : null;
}

export function normalizeSessionKey(sessionId) {
  return sessionId ? String(sessionId).replace(/^orca_session_id:/, '').trim() : '';
}

function parseJsonSafe(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function compareAscii(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function extractPrNumbersFromText(text) {
  if (!text) return [];
  const matches = [];
  const re = /(?:lance-r17\/neuet-agent-studio#|\bPR\s*#?)(\d+)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    matches.push(Number(m[1]));
  }
  return matches;
}

function hasForeignRepoReference(kind, ref) {
  if (!ref) return false;
  if (kind === 'pr') {
    if (/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+/.test(ref)) {
      return !/lance-r17\/neuet-agent-studio#\d+/i.test(ref);
    }
  }
  if (kind === 'url') {
    if (/github\.com\//i.test(ref)) {
      return !/github\.com\/lance-r17\/neuet-agent-studio(?:\/|$)/i.test(ref);
    }
  }
  return false;
}

function formatBotListLabel(agentIds) {
  return agentIds.map((id) => AGENT_META[id]?.name ?? id).join(', ');
}

function stationForSpecialist(agentId, phase) {
  if (phase === 'audit' || phase === 'revise') return 'fuzz_rig';
  if (phase === 'teardown') return 'compaction_lounge';
  if (phase === 'outbox_seal' || phase === 'gate' || phase === 'kickoff') return 'command';
  return AGENT_META[agentId]?.defaultStation ?? 'deep_focus';
}

function inferRoleActionKind(agentId, phase, index) {
  if (phase === 'audit') return 'qa.completed';
  if (phase === 'outbox_seal') return 'output.archived';
  if (agentId === 'ara') {
    return index % 2 === 0 ? 'tool.invoked' : 'dossier.relayed';
  }
  return 'tool.invoked';
}

function assertRegularFileInRoot(dirPath, fileName) {
  const resolvedRoot = fs.realpathSync(dirPath);
  const candidate = path.resolve(resolvedRoot, fileName);
  if (!fs.existsSync(candidate)) {
    return null;
  }
  const realCandidate = fs.realpathSync(candidate);
  const rel = path.relative(resolvedRoot, realCandidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Security rejection: sqlite file escapes allowlisted root');
  }
  const stat = fs.statSync(realCandidate);
  if (!stat.isFile()) {
    throw new Error('Security rejection: sqlite target is not a regular file');
  }
  return realCandidate;
}

async function openReadOnlyDatabases(sqliteDir) {
  const { DatabaseSync } = await import('node:sqlite');
  const dbs = {};
  for (const name of REQUIRED_SQLITE_FILES) {
    const filePath = assertRegularFileInRoot(sqliteDir, name);
    if (!filePath) {
      throw new Error(`Missing required sqlite database: ${name}`);
    }
    dbs[name] = new DatabaseSync(filePath, { readOnly: true });
  }
  for (const name of OPTIONAL_SQLITE_FILES) {
    const filePath = assertRegularFileInRoot(sqliteDir, name);
    if (filePath) {
      dbs[name] = new DatabaseSync(filePath, { readOnly: true });
    }
  }
  return dbs;
}

function closeDatabases(dbs) {
  for (const db of Object.values(dbs)) {
    try {
      db?.close();
    } catch {
      // Ignore close cleanup errors on read-only handles
    }
  }
}

/**
 * @param {string} text
 * @param {import('./lib/glossary-guard.mjs').GlossaryMatcher | null} [glossaryMatcher]
 * @param {string} [fieldLabel]
 */
export function assertCleanVisibleCopy(text, glossaryMatcher = null, fieldLabel = 'visible copy') {
  const value = String(text ?? '');
  const violations = [];

  if (ZERO_EMOJI_VIOLATION_RE.test(value)) {
    ZERO_EMOJI_VIOLATION_RE.lastIndex = 0;
    violations.push(`${fieldLabel}: contains disallowed emoji or symbol`);
  }
  if (UNICODE_ARROW_OR_GLYPH_RE.test(value)) {
    violations.push(`${fieldLabel}: contains Unicode arrow or dingbat glyph`);
  }
  if (CJK_RE.test(value)) {
    violations.push(`${fieldLabel}: contains CJK glyph`);
  }
  if (RAW_ROLE_ID_RE.test(value)) {
    violations.push(`${fieldLabel}: contains lowercase raw RoleId`);
  }
  if (RAW_ENUM_TOKEN_RE.test(value)) {
    violations.push(`${fieldLabel}: contains raw internal enum prefix`);
  }
  if (UUID_RE.test(value)) {
    violations.push(`${fieldLabel}: contains UUID pattern`);
  }
  if (SESSION_TOKEN_RE.test(value)) {
    violations.push(`${fieldLabel}: contains Orca internal token`);
  }
  if (HOST_PATH_RE.test(value)) {
    violations.push(`${fieldLabel}: contains host filesystem or sqlite reference`);
  }
  if (SECRET_OR_URL_RE.test(value)) {
    violations.push(`${fieldLabel}: contains URL, markdown link, or secret`);
  }
  if (glossaryMatcher) {
    const hits = glossaryMatcher.findMatches(value);
    if (hits.length > 0) {
      violations.push(
        `${fieldLabel}: Glossary _Avoid_ violation (${hits.map((h) => h.avoidTerm).join(', ')})`,
      );
    }
  }

  return violations;
}

function sanitizeRepoTargetRef(rawPath, glossaryMatcher) {
  if (!rawPath || typeof rawPath !== 'string') return undefined;
  const cleaned = rawPath.replace(/\\/g, '/').split('?')[0].split('#')[0].trim();
  if (!cleaned) return undefined;

  let rel = null;
  const prefixMatch = cleaned.match(
    /(?:^|\/)((?:apps\/[^/]+\/|packages\/[^/]+\/)?src|e2e|scripts|docs)\/([A-Za-z0-9._/-]+)$/,
  );
  if (prefixMatch) {
    rel = `${prefixMatch[1]}/${prefixMatch[2]}`;
  } else {
    const base = path.basename(cleaned);
    if (
      [
        'package.json',
        'GLOSSARY.md',
        'AGENTS.md',
        'playwright.config.ts',
        'tsconfig.json',
        'vite.config.ts',
      ].includes(base)
    ) {
      rel = base;
    }
  }
  if (!rel || rel.length > 72 || /[^\x20-\x7E]/.test(rel)) return undefined;

  const segments = rel.split('/').map((seg) => {
    const lower = seg.toLowerCase();
    for (const [bad, good] of Object.entries(SEGMENT_SYNONYM_MAP)) {
      if (lower === bad) return good;
      if (seg.includes('-')) {
        return seg
          .split('-')
          .map((part) => SEGMENT_SYNONYM_MAP[part.toLowerCase()] ?? part)
          .join('-');
      }
    }
    return seg
      .replace(/\borchestrator\b/g, 'Orchestrator')
      .replace(/\bstrategist\b/g, 'Strategist')
      .replace(/\bcreator\b/g, 'Creator')
      .replace(/\bbuilder\b/g, 'Builder')
      .replace(/\bauditor\b/g, 'Auditor');
  });

  const normalized = segments.join('/');
  const errs = assertCleanVisibleCopy(normalized, glossaryMatcher, 'targetRef');
  return errs.length === 0 ? normalized : undefined;
}

function sanitizeHeadlineOrSummary(rawText, glossaryMatcher, fallbackText) {
  let text = String(rawText ?? '').trim();
  if (!text) return fallbackText;
  text = text
    .replace(UNICODE_ARROW_OR_GLYPH_RE, '->')
    .replace(/\bneeds_you\b/gi, 'NEEDS YOU')
    .replace(/\b(?:orchestrator|strategist|creator|builder|auditor)\b/g, (m) =>
      m.charAt(0).toUpperCase() + m.slice(1),
    )
    .replace(/\bdeliverables\b/gi, 'Outputs')
    .replace(/\bdeliverable\b/gi, 'Output')
    .replace(/\bbot\s+pipelines?\b/gi, 'Software Factory')
    .replace(/\bagent\s+swarms?\b/gi, 'Squad')
    .replace(/\bCI\s+workflows?\b/gi, 'verification gate')
    .replace(/\bstage\s+grids?\b/gi, 'Floorplan')
    .replace(/\bdesk\s+groups?\b/gi, 'Station')
    .replace(/\bchat\s+logs?\b/gi, 'transcript')
    .replace(/\bretro\s+notes?\b/gi, 'Field Report')
    .replace(/\bpostmortems\b/gi, 'Field Reports')
    .replace(/\bpostmortem\b/gi, 'Field Report')
    .replace(/\bbots\b/gi, 'Agents')
    .replace(/\bbot\b/gi, 'Agent')
    .replace(/\bworkers\b/gi, 'helpers')
    .replace(/\bworker\b/gi, 'helper')
    .replace(/\bsprites\b/gi, 'characters')
    .replace(/\bsprite\b/gi, 'character')
    .replace(/\busers\b/gi, 'Owners')
    .replace(/\buser\b/gi, 'Owner')
    .replace(/\bartifacts\b/gi, 'Outputs')
    .replace(/\bartifact\b/gi, 'Output')
    .replace(/\bresults\b/gi, 'findings')
    .replace(/\bresult\b/gi, 'outcome')
    .replace(/\bchannels\b/gi, 'routes')
    .replace(/\bchannel\b/gi, 'route')
    .replace(/\bbuilds\b/gi, 'compiles')
    .replace(/\bbuild\b/gi, 'compile')
    .replace(/\bfiles\b/gi, 'modules')
    .replace(/\bfile\b/gi, 'module')
    .replace(/\bspaces\b/gi, 'Rooms')
    .replace(/\bspace\b/gi, 'Room')
    .replace(/\bzones\b/gi, 'Rooms')
    .replace(/\bzone\b/gi, 'Room')
    .replace(/\bmaps\b/gi, 'Floorplans')
    .replace(/\bmap\b/gi, 'Floorplan')
    .replace(/\bnodes\b/gi, 'Stations')
    .replace(/\bnode\b/gi, 'Station')
    .replace(/\banchors\b/gi, 'pins')
    .replace(/\banchor\b/gi, 'pin')
    .replace(/\bseats\b/gi, 'Slots')
    .replace(/\bseat\b/gi, 'Slot')
    .replace(/\btiles\b/gi, 'cells')
    .replace(/\btile\b/gi, 'cell')
    .replace(/\bwidgets\b/gi, 'panels')
    .replace(/\bwidget\b/gi, 'panel')
    .replace(/\bpopups\b/gi, 'Gate prompts')
    .replace(/\bpopup\b/gi, 'Gate prompt')
    .replace(/\bplugins\b/gi, 'modules')
    .replace(/\bplugin\b/gi, 'module')
    .replace(/\bgears?\b/gi, 'equipment')
    .replace(/\binventory\b/gi, 'Loadout')
    .replace(/\bbriefs\b/gi, 'Dossiers')
    .replace(/\bbrief\b/gi, 'Dossier')
    .replace(/\bpackets\b/gi, 'Dossiers')
    .replace(/\bpacket\b/gi, 'Dossier')
    .replace(/\bclasses\b/gi, 'Roles')
    .replace(/\bclass\b/gi, 'Role')
    .replace(/\bjobs\b/gi, 'Roles')
    .replace(/\bjob\b/gi, 'Role')
    .replace(/\s+/g, ' ')
    .trim();

  const errs = assertCleanVisibleCopy(text, glossaryMatcher, 'copy');
  if (errs.length === 0) return text;
  if (!fallbackText) return '';
  const fallbackErrs = assertCleanVisibleCopy(fallbackText, glossaryMatcher, 'fallback');
  return fallbackErrs.length === 0 ? fallbackText : 'Recorded factory milestone';
}

function extractCleanSnippetFromText(rawText, glossaryMatcher, maxLen = 140) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let cleaned = rawText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\btail[0-9a-f]+\.ts\.net\S*/gi, ' ')
    .replace(/\borca_session_id:\S+/gi, ' ')
    .replace(/\bbot-group-member-\S+/gi, ' ')
    .replace(/\bbot-item:[0-9a-f-]{6,}/gi, ' ')
    .replace(/\b(?:term|ctx|task|msg)_[0-9a-f_-]{6,}\b/gi, ' ')
    .replace(/\b(?:term_|mcp_|proto_|role_)[a-z0-9_]+\b/gi, ' ')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ' ')
    .replace(/(?:\/home\/node|\/Users\/|\/workspaces\/orca)[^\s),;"']*/gi, ' ')
    .replace(/\/workspaces\/projects\/[A-Za-z0-9._/-]+\//gi, '')
    .replace(/\.(?:gemini|orca|pi|config\/orca)[^\s),;"']*/gi, ' ')
    .replace(/\b(?:bot-items\.sqlite|bot-work\.sqlite|orchestration\.db|agent-session-domain\.db)\b/gi, 'store')
    .replace(/\b([0-9a-f]{7})[0-9a-f]{33}\b/gi, '$1')
    .replace(/[\u3000-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]+/g, ' ')
    .replace(ZERO_EMOJI_VIOLATION_RE, ' ')
    .replace(UNICODE_ARROW_OR_GLYPH_RE, '->')
    .replace(/needs[_-]you/gi, 'NEEDS YOU');

  const lines = cleaned
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s*[-*•]\s+/, '')
        .replace(/[*`]/g, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+\./g, '.')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((line) => (line.match(/[A-Za-z]/g)?.length ?? 0) >= 12);

  if (lines.length === 0) return null;

  let chosen = lines[0];
  if (chosen.length < 48 && lines.length > 1) {
    const joined = `${chosen}; ${lines[1]}`;
    chosen = joined;
  }

  let safe = sanitizeHeadlineOrSummary(chosen, glossaryMatcher, '');
  if (!safe && lines.length > 1) {
    for (let i = 1; i < Math.min(lines.length, 5); i++) {
      safe = sanitizeHeadlineOrSummary(lines[i], glossaryMatcher, '');
      if (safe) break;
    }
  }
  if (!safe) return null;

  if (safe.length > maxLen) {
    const sliced = safe.slice(0, maxLen - 3);
    const lastSpace = sliced.lastIndexOf(' ');
    safe = `${(lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced).replace(/[,:;.\-\s]+$/, '')}...`;
    safe = sanitizeHeadlineOrSummary(safe, glossaryMatcher, '');
  }

  if (!safe || (safe.match(/[A-Za-z]/g)?.length ?? 0) < 12) return null;
  if (assertCleanVisibleCopy(safe, glossaryMatcher, 'snippet').length > 0) return null;
  return safe;
}

function summarizeBlockLogsLocal(logs) {
  const countsByKind = {};
  for (const kind of ALL_BLOCK_LOG_KINDS) {
    countsByKind[kind] = 0;
  }
  for (const log of logs) {
    if (Object.prototype.hasOwnProperty.call(countsByKind, log.kind)) {
      countsByKind[log.kind] += 1;
    }
  }
  return {
    total: logs.length,
    countsByKind,
  };
}

function loadRepoSprintContext(repoRoot, spec) {
  const empty = {
    traceEvents: [],
    traceQaEvents: [],
    simEntries: [],
    fieldReportMeta: null,
  };
  if (!repoRoot || !fs.existsSync(repoRoot)) {
    return empty;
  }

  const tracePath = path.join(repoRoot, 'docs/factory/traces', `issue-${spec.issueNumber}.jsonl`);
  const traceEvents = [];
  if (fs.existsSync(tracePath)) {
    const lines = fs.readFileSync(tracePath, 'utf8').split('\n').filter((l) => l.trim());
    for (const line of lines) {
      const obj = parseJsonSafe(line);
      if (!obj) continue;
      const tsMs = parseUtcMs(obj.ts);
      if (tsMs === null) continue;
      traceEvents.push({ ...obj, tsMs });
    }
  }
  traceEvents.sort((a, b) => a.tsMs - b.tsMs);
  const traceQaEvents = traceEvents.filter((e) => e.event === 'qa.completed');

  const ledgerPath = path.join(repoRoot, 'docs/factory/sim-ledger.jsonl');
  const simEntries = [];
  if (fs.existsSync(ledgerPath)) {
    const lines = fs.readFileSync(ledgerPath, 'utf8').split('\n').filter((l) => l.trim());
    for (const line of lines) {
      const obj = parseJsonSafe(line);
      if (!obj) continue;
      if (Number(obj.issue) === spec.issueNumber || Number(obj.pr) === spec.prNumber) {
        simEntries.push({
          id: String(obj.id || ''),
          tsMs: parseUtcMs(obj.ts),
          status: String(obj.status || ''),
        });
      }
    }
  }

  const frDir = path.join(repoRoot, 'docs/factory/field-reports');
  let fieldReportMeta = null;
  if (fs.existsSync(frDir)) {
    const files = fs.readdirSync(frDir).filter((f) =>
      new RegExp(`-issue-${spec.issueNumber}-.*\\.md$`).test(f),
    );
    if (files.length > 0) {
      const md = fs.readFileSync(path.join(frDir, files[0]), 'utf8');
      fieldReportMeta = {
        fileName: files[0],
        hasZoeToKaiHandoff: /Zoe|Creator/i.test(md) && /Kai|Builder/i.test(md),
        hasFallbackAuditor: /Fallback Auditor|fallback/i.test(md),
      };
    }
  }

  return {
    traceEvents,
    traceQaEvents,
    simEntries,
    fieldReportMeta,
  };
}

function classifyPiBashCommand(commandStr) {
  const cmd = String(commandStr ?? '').trim();
  if (
    /(?:^|&&|\|\||;)\s*(?:[A-Z_]+=\S+\s+)*(?:pnpm|npm|vitest|playwright)\s+.*(?:test|e2e|typecheck|check:|lint)/i.test(
      cmd,
    )
  ) {
    return { kind: 'test_check', summary: 'Executed verification check suite' };
  }
  if (/^\s*pnpm\s+(?:run\s+)?ui:evidence/i.test(cmd)) {
    return { kind: 'command', summary: 'Captured visual parity screenshots' };
  }
  if (/^\s*git\s+/i.test(cmd)) {
    return { kind: 'git', summary: 'Checked repository branch and diff state' };
  }
  if (/^\s*gh\s+/i.test(cmd)) {
    return { kind: 'comms', summary: 'Checked PR and issue status' };
  }
  if (/^\s*node\s+scripts\//i.test(cmd)) {
    return { kind: 'command', summary: 'Executed repository gate check script' };
  }
  return { kind: 'command', summary: 'Executed verification step' };
}

function loadAllowlistedPiToolCalls(piSessionsDir, glossaryMatcher) {
  if (!piSessionsDir || !fs.existsSync(piSessionsDir)) {
    return [];
  }
  const realRoot = fs.realpathSync(piSessionsDir);
  const subdirs = fs
    .readdirSync(realRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && PI_ALLOWLISTED_SUBDIR_RE.test(d.name))
    .map((d) => d.name)
    .sort();

  const records = [];
  for (const subdir of subdirs) {
    const actorHint = /strategist-miro/i.test(subdir) ? 'miro' : 'leo';
    const subPath = path.resolve(realRoot, subdir);
    const realSub = fs.realpathSync(subPath);
    if (path.relative(realRoot, realSub).startsWith('..')) continue;

    const files = fs
      .readdirSync(realSub)
      .filter((f) => f.endsWith('.jsonl'))
      .sort();

    for (const fileName of files) {
      const fullPath = path.resolve(realSub, fileName);
      const realFile = fs.realpathSync(fullPath);
      if (path.relative(realSub, realFile).startsWith('..')) continue;
      const lines = fs.readFileSync(realFile, 'utf8').split('\n');
      const parsedRows = [];
      const resultByCallId = new Map();

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const line = lines[lineIdx];
        if (!line.trim()) continue;
        const obj = parseJsonSafe(line);
        if (!obj) continue;
        parsedRows.push({ obj, lineIdx });
        const msg = obj?.message;
        if (msg?.role === 'toolResult' && typeof msg.toolCallId === 'string') {
          resultByCallId.set(msg.toolCallId, {
            isError: msg.isError === true ? true : msg.isError === false ? false : undefined,
          });
        }
      }

      for (const { obj, lineIdx } of parsedRows) {
        const tsMs = parseUtcMs(obj.timestamp);
        if (tsMs === null) continue;
        const content = obj?.message?.content;
        if (!Array.isArray(content)) continue;
        for (const item of content) {
          if (item?.type !== 'toolCall' || typeof item?.name !== 'string') continue;
          const args = item.arguments ?? {};
          const rawTool = item.name.toLowerCase();
          let kind = 'command';
          let summary = 'Executed session tool check';
          let targetRef;

          if (rawTool === 'read') {
            kind = 'tool_read';
            targetRef = sanitizeRepoTargetRef(args.path, glossaryMatcher);
            summary = targetRef
              ? `Inspected source ${targetRef}`
              : 'Inspected scoped workspace contract';
          } else if (rawTool === 'edit' || rawTool === 'write') {
            kind = 'tool_edit';
            targetRef = sanitizeRepoTargetRef(args.path, glossaryMatcher);
            summary = targetRef
              ? `Updated ${targetRef}`
              : 'Updated scoped Stage module';
          } else if (rawTool === 'bash') {
            const classified = classifyPiBashCommand(args.command);
            kind = classified.kind;
            summary = classified.summary;
          } else if (rawTool.startsWith('mcp__kb') || rawTool.includes('search')) {
            kind = 'tool_read';
            summary = 'Queried allowlisted project guidance';
          }

          summary = sanitizeHeadlineOrSummary(summary, glossaryMatcher, 'Executed verification step');
          const toolResult =
            typeof item.id === 'string' ? resultByCallId.get(item.id) : undefined;
          const observedOutcome =
            toolResult?.isError === true
              ? 'fail'
              : toolResult?.isError === false
                ? 'ok'
                : undefined;

          records.push({
            tsMs,
            actorHint,
            kind,
            summary,
            ...(targetRef ? { targetRef } : {}),
            ...(observedOutcome ? { outcome: observedOutcome } : {}),
            sourceOrder: lineIdx,
          });
        }
      }
    }
  }

  records.sort((a, b) => a.tsMs - b.tsMs || a.sourceOrder - b.sourceOrder);
  return records;
}

function resolveTranscriptActorHint(rows, sessionToAgent) {
  const firstUser = String(rows.find((r) => r.type === 'USER_INPUT')?.content ?? '');
  const sidMatch = firstUser.match(/Your Orca session ID is:\s*orca_session_id:([a-z0-9-]+)/i);
  if (sidMatch && sessionToAgent) {
    const mapped = sessionToAgent.get(normalizeSessionKey(sidMatch[1]));
    if (mapped) return mapped;
  }

  const headText = rows
    .slice(0, 6)
    .map((r) => String(r.content ?? ''))
    .join('\n');
  const taskPart = firstUser.split('=== TASK ===')[1] ?? firstUser;
  const taskHeader = taskPart.slice(0, 500);

  if (!sidMatch && /(?:nas-orchestrator-ara|Orchestrator \(Ara\))/i.test(headText.slice(0, 800))) {
    return 'ara';
  }
  if (/(?:Stage 2A|Phase 1\b|Creator Phase|Creator \(Zoe\)|nas-creator-zoe)/i.test(taskHeader)) {
    return 'zoe';
  }
  if (/(?:Stage 2B|Stage 2 Solo|Phase 2\b|Builder Phase|Builder \(Kai\)|nas-builder-kai)/i.test(taskHeader)) {
    return 'kai';
  }
  if (/(?:Spec Check|Strategist \(Miro\)|nas-strategist-miro)/i.test(taskHeader)) {
    return 'miro';
  }
  if (/(?:Fallback Audit|Cross-Engine Audit|Auditor \(Leo\)|nas-auditor-leo)/i.test(taskHeader)) {
    return 'leo';
  }
  return null;
}

function unquoteTranscriptArg(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    const parsed = parseJsonSafe(trimmed);
    if (typeof parsed === 'string') return parsed.trim();
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function loadAllowlistedAntigravityToolCalls(brainDir, sessionToAgent, glossaryMatcher) {
  if (!brainDir || !fs.existsSync(brainDir)) {
    return [];
  }
  const realRoot = fs.realpathSync(brainDir);
  const subdirs = fs
    .readdirSync(realRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const records = [];
  for (const subdir of subdirs) {
    const logPath = path.resolve(realRoot, subdir, '.system_generated', 'logs', 'transcript.jsonl');
    if (!fs.existsSync(logPath)) continue;
    const realFile = fs.realpathSync(logPath);
    const rel = path.relative(realRoot, realFile);
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue;

    const rawContent = fs.readFileSync(realFile, 'utf8');
    if (!/neuet-agent-studio/i.test(rawContent)) continue;

    const lines = rawContent.split('\n');
    const rows = [];
    const bgOutcomeByTaskId = new Map();
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const obj = parseJsonSafe(line);
      if (!obj) continue;
      rows.push(obj);
      if (obj.type === 'SYSTEM_MESSAGE' && typeof obj.content === 'string') {
        const tm = obj.content.match(/Task id "([^"]+)" finished with result:/);
        if (tm) {
          if (/Command exited with code 0\b/i.test(obj.content)) {
            bgOutcomeByTaskId.set(tm[1], 'ok');
          } else if (/Command exited with code [1-9]\d*/i.test(obj.content)) {
            bgOutcomeByTaskId.set(tm[1], 'fail');
          }
        }
      }
    }

    const actorHint = resolveTranscriptActorHint(rows, sessionToAgent);
    if (!actorHint) continue;

    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      const row = rows[rowIdx];
      if (row.type !== 'PLANNER_RESPONSE' || !Array.isArray(row.tool_calls)) continue;
      const tsMs = parseUtcMs(row.created_at);
      if (tsMs === null) continue;

      const resultBatch = [];
      for (
        let j = rowIdx + 1;
        j < rows.length && (rows[j].type === 'GENERIC' || rows[j].type === 'ERROR_MESSAGE');
        j++
      ) {
        resultBatch.push(rows[j]);
      }

      for (let k = 0; k < row.tool_calls.length; k++) {
        const tc = row.tool_calls[k];
        if (!tc || typeof tc.name !== 'string') continue;

        if (tc.name === 'read_file' || tc.name === 'edit_file' || tc.name === 'write_file') {
          const rawPath = unquoteTranscriptArg(tc.args?.Path);
          if (
            !rawPath ||
            /(?:\.gemini|antigravity-cli|\/brain\/|\/scratch\/|\.orca|\.pi(?:\/|$)|\/tmp\/|\/workspaces\/orca)/i.test(
              rawPath,
            ) ||
            (/(?:\/workspaces\/|\/home\/node\/)/i.test(rawPath) &&
              !/neuet-agent-studio/i.test(rawPath))
          ) {
            continue;
          }
          const targetRef = sanitizeRepoTargetRef(rawPath, glossaryMatcher);
          if (!targetRef) continue;

          const candRes =
            row.tool_calls.length === 1
              ? resultBatch[0]
              : resultBatch[k] && !/Command exited with code|background task/i.test(String(resultBatch[k].content ?? ''))
                ? resultBatch[k]
                : resultBatch.find((r) => String(r.content ?? '').includes(path.basename(rawPath)));

          let outcome;
          if (candRes) {
            const resText = String(candRes.content ?? '');
            if (candRes.type === 'ERROR_MESSAGE' || candRes.status === 'ERROR') {
              outcome = 'fail';
            } else if (
              candRes.type === 'GENERIC' &&
              candRes.status === 'DONE' &&
              /(?:Showing lines|Made \d+ replacement|Applied \d+ edits?|Created file|Overwrote)/i.test(
                resText,
              )
            ) {
              outcome = 'ok';
            }
          }

          const kind = tc.name === 'read_file' ? 'tool_read' : 'tool_edit';
          const summary = sanitizeHeadlineOrSummary(
            kind === 'tool_read' ? `Inspected ${targetRef}` : `Updated ${targetRef}`,
            glossaryMatcher,
            kind === 'tool_read' ? 'Inspected Stage module' : 'Updated Stage module',
          );
          records.push({
            tsMs,
            actorHint,
            kind,
            summary,
            targetRef,
            ...(outcome ? { outcome } : {}),
            sourceOrder: rowIdx * 100 + k,
          });
        } else if (tc.name === 'run_command') {
          const cmd = unquoteTranscriptArg(tc.args?.CommandLine);
          if (
            !cmd ||
            /(?:orca\s+orchestration|\/workspaces\/orca|\.gemini|antigravity-cli|transcript\.jsonl|bot-items|orchestration\.db|\.config\/orca|\.pi(?:\/|$))/i.test(
              cmd,
            )
          ) {
            continue;
          }
          const classified = classifyPiBashCommand(cmd);
          const candRes =
            row.tool_calls.length === 1
              ? resultBatch[0]
              : resultBatch[k] &&
                  /(?:Command exited with code|background task|ERROR)/i.test(
                    String(resultBatch[k].content ?? ''),
                  )
                ? resultBatch[k]
                : undefined;

          let outcome;
          if (candRes) {
            const resText = String(candRes.content ?? '');
            if (candRes.type === 'ERROR_MESSAGE' || candRes.status === 'ERROR') {
              outcome = 'fail';
            } else if (/Command exited with code 0\b/i.test(resText)) {
              outcome = 'ok';
            } else if (/Command exited with code [1-9]\d*/i.test(resText)) {
              outcome = 'fail';
            } else {
              const bgMatch = resText.match(/Task id "([^"]+)"/);
              if (bgMatch && bgOutcomeByTaskId.has(bgMatch[1])) {
                outcome = bgOutcomeByTaskId.get(bgMatch[1]);
              }
            }
          }

          const summary = sanitizeHeadlineOrSummary(
            classified.summary,
            glossaryMatcher,
            'Executed verification step',
          );
          records.push({
            tsMs,
            actorHint,
            kind: classified.kind,
            summary,
            ...(outcome ? { outcome } : {}),
            sourceOrder: rowIdx * 100 + k,
          });
        }
      }
    }
  }

  records.sort((a, b) => a.tsMs - b.tsMs || a.sourceOrder - b.sourceOrder);
  return records;
}

function buildBotSessionMaps(orchDb) {
  const sessionToAgent = new Map();
  const botIdToAgent = new Map(KNOWN_BOT_IDS);

  const hasBotGroups = orchDb
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_groups'")
    .get();
  if (hasBotGroups) {
    const groups = orchDb.prepare('SELECT record FROM bot_groups').all();
    for (const row of groups) {
      const rec = parseJsonSafe(row.record);
      if (!rec) continue;
      for (const m of rec.members || []) {
        const agentId = botIdToAgent.get(m.botId);
        if (agentId && m.sessionId) {
          sessionToAgent.set(normalizeSessionKey(m.sessionId), agentId);
        }
      }
      for (const [sid, bid] of Object.entries(rec.formerSessionIds || {})) {
        const agentId = botIdToAgent.get(bid);
        if (agentId && sid) {
          sessionToAgent.set(normalizeSessionKey(sid), agentId);
        }
      }
    }
  }

  const hasActsFor = orchDb
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_conversation_acts_for'")
    .get();
  if (hasActsFor) {
    const actsRows = orchDb
      .prepare('SELECT session_id, acts_for FROM bot_conversation_acts_for')
      .all();
    for (const row of actsRows) {
      const agentId = botIdToAgent.get(row.acts_for);
      if (agentId && row.session_id) {
        sessionToAgent.set(normalizeSessionKey(row.session_id), agentId);
      }
    }
  }

  // Correlate dispatched child worker sessions via dispatch_contexts + bot_group_messages
  const turnBotByOp = new Map();
  if (
    orchDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_group_messages'")
      .get()
  ) {
    for (const row of orchDb.prepare('SELECT record FROM bot_group_messages').all()) {
      const rec = parseJsonSafe(row.record);
      if (!rec) continue;
      for (const turn of rec.turns || []) {
        if (turn.operationId && turn.botId) {
          const ag = botIdToAgent.get(turn.botId);
          if (ag) turnBotByOp.set(turn.operationId, ag);
        }
      }
    }
  }
  const gwOpByDc = new Map();
  if (
    orchDb
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='bot_group_worker_operations'",
      )
      .get()
  ) {
    for (const row of orchDb
      .prepare('SELECT dispatch_id, operation_id FROM bot_group_worker_operations')
      .all()) {
      gwOpByDc.set(row.dispatch_id, row.operation_id);
    }
  }
  if (
    orchDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='dispatch_contexts'")
      .get()
  ) {
    for (const dc of orchDb
      .prepare('SELECT id, assignee_orca_session_id FROM dispatch_contexts')
      .all()) {
      const sid = normalizeSessionKey(dc.assignee_orca_session_id);
      if (!sid || sessionToAgent.has(sid)) continue;
      const op = gwOpByDc.get(dc.id);
      const opActor = op ? turnBotByOp.get(op) : null;
      if (opActor) {
        sessionToAgent.set(sid, opActor);
      }
    }
  }

  return { sessionToAgent, botIdToAgent };
}

function correlateSprintItems(biDb, spec) {
  const allItems = biDb
    .prepare(
      'SELECT uid, number, owner_bot_id, chat_id, status, title, created_at, updated_at, closed_at FROM items ORDER BY number ASC',
    )
    .all();
  const allLinks = biDb.prepare('SELECT item_uid, kind, ref FROM item_links').all();
  const linksByUid = new Map();
  for (const link of allLinks) {
    const list = linksByUid.get(link.item_uid) ?? [];
    list.push(link);
    linksByUid.set(link.item_uid, list);
  }

  const prAnchorUids = new Set();
  for (const link of allLinks) {
    if (
      link.kind === 'pr' &&
      !hasForeignRepoReference('pr', link.ref) &&
      extractPrNumbersFromText(link.ref).includes(spec.prNumber)
    ) {
      prAnchorUids.add(link.item_uid);
    }
  }

  const matched = [];
  for (const item of allItems) {
    const links = linksByUid.get(item.uid) ?? [];
    if (links.some((l) => hasForeignRepoReference(l.kind, l.ref))) {
      continue;
    }

    const linkedPrs = links
      .filter((l) => l.kind === 'pr')
      .flatMap((l) => extractPrNumbersFromText(l.ref));

    const linksDifferentPr =
      linkedPrs.some((n) => n !== spec.prNumber) ||
      linkedPrs.some((n) => spec.excludePrNumbers.includes(n));
    if (linksDifferentPr) continue;

    const title = String(item.title || '');
    const titlePrs = extractPrNumbersFromText(title);
    if (titlePrs.some((n) => spec.excludePrNumbers.includes(n))) continue;
    if (/^post-issue\b/i.test(title.trim())) continue;

    const hasIssueMatch = new RegExp(
      `(?:issue\\s*#?${spec.issueNumber}\\b|#${spec.issueNumber}\\b)`,
      'i',
    ).test(title);
    const hasPrAnchor = prAnchorUids.has(item.uid);

    if (hasPrAnchor || hasIssueMatch) {
      matched.push(item);
    }
  }

  matched.sort((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0));
  return { matched, linksByUid };
}

function mapObservedOutcome(raw) {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase();
  if (!norm) return undefined;
  if (
    norm === 'ok' ||
    norm === 'pass' ||
    norm === 'passed' ||
    norm === 'succeeded' ||
    norm === 'success' ||
    norm === 'completed' ||
    norm === 'approved'
  ) {
    return 'ok';
  }
  if (
    norm === 'warn' ||
    norm === 'revise' ||
    norm === 'revisions_requested' ||
    norm === 'timeout' ||
    norm === 'cancelled' ||
    norm === 'canceled'
  ) {
    return 'warn';
  }
  if (norm === 'fail' || norm === 'failed' || norm === 'error' || norm === 'rejected') {
    return 'fail';
  }
  return undefined;
}

function parseExplicitDbVerdicts(recordObj) {
  const found = new Set();
  if (!recordObj || typeof recordObj !== 'object') return found;
  const candidates = [
    recordObj.verdict,
    recordObj.qaVerdict,
    recordObj.auditVerdict,
    recordObj?.request?.verdict,
    recordObj?.request?.qaVerdict,
  ];
  for (const c of candidates) {
    if (typeof c === 'string') {
      const upper = c.trim().toUpperCase();
      if (upper === 'PASS' || upper === 'REVISE') {
        found.add(upper);
      }
    }
  }
  return found;
}

const OBSERVED_DIALOGUE_CHANNELS_SYM = Symbol.for('nas.observedDialogueChannels');

const REPLY_TRACE_EVENTS = new Set([
  'task.acknowledged',
  'handoff.acknowledged',
  'dialogue.reply',
  'message.reply',
  'comms.reply',
  'reply.received',
]);

function resolveItemEventActor(rawActor, botIdToAgent) {
  if (typeof rawActor !== 'string') return null;
  const trimmed = rawActor.trim();
  if (!trimmed) return null;
  const direct = botIdToAgent?.get(trimmed);
  if (direct) return direct;
  if (trimmed.startsWith('{')) {
    const parsed = parseJsonSafe(trimmed);
    if (parsed && parsed.kind === 'bot' && typeof parsed.botId === 'string') {
      return botIdToAgent?.get(parsed.botId) ?? null;
    }
  }
  return null;
}

function parseObservedDialogueChannel(obj) {
  if (!obj || typeof obj !== 'object') return undefined;
  const candidates = [
    obj.channel,
    obj.dialogueChannel,
    obj.request?.channel,
    obj.response?.channel,
  ];
  for (const c of candidates) {
    if (c === 'co_room' || c === 'holo_comms') {
      return c;
    }
  }
  return undefined;
}

function parseObservedBotRequestText(rec) {
  if (!rec || typeof rec !== 'object') return null;
  const candidates = [
    rec.replyText,
    rec.replySummary,
    typeof rec.reply === 'string' ? rec.reply : (rec.reply?.text ?? rec.reply?.summary),
    typeof rec.response === 'string'
      ? rec.response
      : (rec.response?.text ?? rec.response?.summary),
    rec.summary,
    typeof rec.request === 'object' && rec.request !== null
      ? (rec.request.body ?? rec.request.subject)
      : null,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.trim();
    }
  }
  return null;
}

function correlateTurnContext(
  turn,
  idx,
  selectedTurns,
  repoContext,
  itemEvents,
  allToolCalls,
  botIdToAgent,
  usedState,
  glossaryMatcher,
  validReqs = [],
) {
  const startMs = turn.startedAtMs;
  const endMs = Math.max(startMs, turn.endedAtMs);
  const traceEvents = repoContext.traceEvents ?? [];

  const matchesTraceRoleAndEvent = (ev) => {
    const evActor = ev.from ?? ev.agentId ?? null;
    const evTarget = ev.to ?? ev.targetAgentId ?? null;
    if (turn.phase === 'gate') return ev.event === turn.eventType;
    if (turn.phase === 'outbox_seal') return ev.event === 'output.archived';
    if (turn.phase === 'kickoff') {
      return ev.event === 'run.started' || (ev.event === 'task.assigned' && evActor === 'ara');
    }
    if (turn.phase === 'dispatch') {
      return (
        ev.event === 'task.assigned' &&
        (turn.targetAgentId ? evTarget === turn.targetAgentId : evActor === 'ara')
      );
    }
    if (turn.phase === 'audit') {
      return (
        ev.event === 'qa.completed' &&
        (!turn.verdict || !ev.verdict || ev.verdict === turn.verdict)
      );
    }
    if (turn.phase === 'revise') {
      return (
        ev.event === 'dossier.relayed' &&
        (evActor === turn.actorId || (turn.actorId === 'kai' && Boolean(ev.revision)))
      );
    }
    if (turn.phase === 'dossier_receipt') {
      if (turn.actorId === 'ara') {
        return false;
      }
      return ev.event === 'dossier.relayed' && evActor === turn.actorId;
    }
    return evActor === turn.actorId;
  };

  let matchedTrace = null;
  let bestDist = Infinity;
  // Pass 1: strictly inside [startMs, endMs], unused preferred
  for (let i = 0; i < traceEvents.length; i++) {
    if (usedState.traceIndices.has(i)) continue;
    const ev = traceEvents[i];
    if (ev.tsMs < startMs || ev.tsMs > endMs) continue;
    if (!matchesTraceRoleAndEvent(ev)) continue;
    const dist = Math.abs(ev.tsMs - startMs);
    if (dist < bestDist) {
      bestDist = dist;
      matchedTrace = { ev, idx: i };
    }
  }
  // Pass 2: +/- 90s proximity (ONLY for caption & dialogue correlation, NEVER for BlockLogEntry timestamps)
  if (!matchedTrace) {
    for (let i = 0; i < traceEvents.length; i++) {
      if (usedState.traceIndices.has(i)) continue;
      const ev = traceEvents[i];
      if (ev.tsMs < startMs - 90_000 || ev.tsMs > endMs + 90_000) continue;
      if (!matchesTraceRoleAndEvent(ev)) continue;
      const dist =
        ev.tsMs < startMs ? startMs - ev.tsMs : ev.tsMs > endMs ? ev.tsMs - endMs : 0;
      if (dist < bestDist) {
        bestDist = dist;
        matchedTrace = { ev, idx: i };
      }
    }
  }
  if (matchedTrace) {
    usedState.traceIndices.add(matchedTrace.idx);
  }

  const traceSnippet = matchedTrace?.ev?.summary
    ? extractCleanSnippetFromText(matchedTrace.ev.summary, glossaryMatcher, 140)
    : null;

  let speakerCommentSnippet = null;
  let speakerCommentChannel = undefined;
  const safeItemEvents = itemEvents ?? [];
  for (let i = 0; i < safeItemEvents.length; i++) {
    if (usedState.commentIndices.has(i)) continue;
    const ev = safeItemEvents[i];
    if (ev.kind !== 'commented') continue;
    const evMs = parseUtcMs(ev.created_at);
    if (evMs === null || evMs < startMs || evMs > endMs) continue;
    const evActor = resolveItemEventActor(ev.actor, botIdToAgent);
    if (!evActor || evActor !== turn.actorId) continue;
    const parsed = parseJsonSafe(ev.data);
    const snippet = extractCleanSnippetFromText(
      parsed?.text ?? parsed?.ask ?? '',
      glossaryMatcher,
      140,
    );
    if (snippet) {
      usedState.commentIndices.add(i);
      speakerCommentSnippet = snippet;
      speakerCommentChannel = parseObservedDialogueChannel(parsed);
      break;
    }
  }

  const observedSpeakerChannel =
    turn.sourceChannel ??
    parseObservedDialogueChannel(matchedTrace?.ev) ??
    speakerCommentChannel ??
    undefined;

  const rawListener =
    turn.toAgentId && turn.toAgentId !== turn.actorId
      ? turn.toAgentId
      : turn.targetAgentId && turn.targetAgentId !== turn.actorId
        ? turn.targetAgentId
        : null;

  let observedRecipientReply = null;
  if (
    rawListener &&
    (turn.phase === 'dispatch' || (turn.phase === 'audit' && turn.verdict === 'REVISE'))
  ) {
    const replyMinMs =
      turn.phase === 'audit' &&
      matchedTrace?.ev?.tsMs !== undefined &&
      matchedTrace.ev.tsMs >= startMs &&
      matchedTrace.ev.tsMs <= endMs
        ? matchedTrace.ev.tsMs
        : startMs;

    for (const req of validReqs) {
      if (usedState.replyReqIds?.has(req.messageId)) continue;
      if (req.messageId === turn.sourceMessageId) continue;
      if (req.fromAgent !== rawListener || req.toAgent !== turn.actorId) continue;
      if (req.startMs < replyMinMs || req.endMs > endMs) continue;
      if (!req.replyTextRaw) continue;
      const summary = extractCleanSnippetFromText(req.replyTextRaw, glossaryMatcher, 140);
      const text = summary ? extractCleanSnippetFromText(summary, glossaryMatcher, 118) : null;
      if (summary && text) {
        usedState.replyReqIds?.add(req.messageId);
        observedRecipientReply = {
          source: 'bot_requests',
          speakerId: rawListener,
          listenerId: turn.actorId,
          tsMs: req.startMs,
          summary,
          text,
          channel: req.observedChannel,
        };
        break;
      }
    }

    if (!observedRecipientReply) {
      for (let i = 0; i < traceEvents.length; i++) {
        if (usedState.traceIndices.has(i)) continue;
        const ev = traceEvents[i];
        const isExplicitReply =
          REPLY_TRACE_EVENTS.has(ev.event) || ev.isReply === true || ev.reply === true;
        if (!isExplicitReply) continue;
        if (ev.tsMs < replyMinMs || ev.tsMs > endMs) continue;
        const evFrom = ev.from ?? ev.agentId ?? null;
        const evTo = ev.to ?? ev.targetAgentId ?? null;
        if (evFrom !== rawListener || evTo !== turn.actorId) continue;
        const summary = extractCleanSnippetFromText(
          ev.summary ?? ev.text ?? '',
          glossaryMatcher,
          140,
        );
        const text = summary ? extractCleanSnippetFromText(summary, glossaryMatcher, 118) : null;
        if (summary && text) {
          usedState.traceIndices.add(i);
          observedRecipientReply = {
            source: 'trace',
            speakerId: rawListener,
            listenerId: turn.actorId,
            tsMs: ev.tsMs,
            summary,
            text,
            channel: parseObservedDialogueChannel(ev),
          };
          break;
        }
      }
    }

    if (!observedRecipientReply) {
      for (let i = 0; i < safeItemEvents.length; i++) {
        if (usedState.commentIndices.has(i)) continue;
        const ev = safeItemEvents[i];
        if (ev.kind !== 'commented') continue;
        const evMs = parseUtcMs(ev.created_at);
        if (evMs === null || evMs < replyMinMs || evMs > endMs) continue;
        const evActor = resolveItemEventActor(ev.actor, botIdToAgent);
        if (evActor !== rawListener) continue;
        const parsed = parseJsonSafe(ev.data);
        const summary = extractCleanSnippetFromText(
          parsed?.text ?? parsed?.ask ?? '',
          glossaryMatcher,
          140,
        );
        const text = summary ? extractCleanSnippetFromText(summary, glossaryMatcher, 118) : null;
        if (summary && text) {
          usedState.commentIndices.add(i);
          observedRecipientReply = {
            source: 'item_events',
            speakerId: rawListener,
            listenerId: turn.actorId,
            tsMs: evMs,
            summary,
            text,
            channel: parseObservedDialogueChannel(parsed),
          };
          break;
        }
      }
    }
  }

  const matchedTools =
    turn.phase === 'gate'
      ? []
      : allToolCalls.filter(
          (call) => call.tsMs >= startMs && call.tsMs <= endMs && call.actorHint === turn.actorId,
        );
  const topToolRefs = [];
  const seenRefs = new Set();
  for (const t of matchedTools) {
    if (t.targetRef && !seenRefs.has(t.targetRef)) {
      seenRefs.add(t.targetRef);
      topToolRefs.push(t.targetRef);
      if (topToolRefs.length >= 2) break;
    }
  }

  let prevSpecialist = null;
  for (let p = idx - 1; p >= 0; p--) {
    if (selectedTurns[p].actorId !== 'ara') {
      prevSpecialist = selectedTurns[p].actorId;
      break;
    }
  }
  const nextTurn = idx + 1 < selectedTurns.length ? selectedTurns[idx + 1] : null;

  return {
    matchedTrace: matchedTrace?.ev ?? null,
    traceSnippet,
    commentSnippet: speakerCommentSnippet,
    speakerCommentSnippet,
    observedSpeakerChannel,
    observedRecipientReply,
    revision:
      typeof matchedTrace?.ev?.revision === 'number' ? matchedTrace.ev.revision : undefined,
    commitShort:
      typeof matchedTrace?.ev?.commit === 'string' && matchedTrace.ev.commit.length >= 7
        ? matchedTrace.ev.commit.slice(0, 7)
        : undefined,
    dossierKind: matchedTrace?.ev?.dossierKind,
    topToolRefs,
    toolCount: matchedTools.length,
    testCheckOk: matchedTools.filter((t) => t.kind === 'test_check' && t.outcome === 'ok').length,
    testCheckFail: matchedTools.filter((t) => t.kind === 'test_check' && t.outcome === 'fail').length,
    prevSpecialist,
    nextTurn,
  };
}

function buildSprintCaption(spec, turn, roundCounters, turnContext, glossaryMatcher) {
  const actor = AGENT_META[turn.actorId]?.name ?? turn.actorId;
  const target = turn.targetAgentId
    ? (AGENT_META[turn.targetAgentId]?.name ?? turn.targetAgentId)
    : null;
  const groundedSnippet = turnContext?.traceSnippet ?? turnContext?.commentSnippet ?? null;
  const revTag =
    typeof turnContext?.revision === 'number' ? ` (Rev ${turnContext.revision})` : '';
  const prevSpecName = turnContext?.prevSpecialist
    ? (AGENT_META[turnContext.prevSpecialist]?.name ?? turnContext.prevSpecialist)
    : null;
  const nextTargetName = turnContext?.nextTurn?.targetAgentId
    ? (AGENT_META[turnContext.nextTurn.targetAgentId]?.name ?? turnContext.nextTurn.targetAgentId)
    : null;
  const refsNote =
    turnContext?.topToolRefs?.length > 0 ? turnContext.topToolRefs.join(', ') : null;

  let rawHeadline = '';
  let rawDetail = '';

  switch (turn.phase) {
    case 'kickoff':
      rawHeadline = `Ara opens Issue #${spec.issueNumber} coordination`;
      rawDetail =
        groundedSnippet ??
        `Issue #${spec.issueNumber} (${spec.scopeTag}) enters Single-Flight Queue governance for PR #${spec.prNumber}.`;
      break;
    case 'dispatch': {
      const count = (roundCounters.dispatchByTarget.get(turn.targetAgentId ?? 'ara') ?? 0) + 1;
      roundCounters.dispatchByTarget.set(turn.targetAgentId ?? 'ara', count);
      const passSuffix = turnContext?.revision
        ? ` (Rev ${turnContext.revision})`
        : count > 1
          ? ` (Pass ${count})`
          : '';
      rawHeadline = `${actor} dispatches ${target ?? 'specialist'} for Issue #${spec.issueNumber}${passSuffix}`;
      rawDetail =
        groundedSnippet ??
        (refsNote
          ? `${actor} routes PR #${spec.prNumber} scope across ${refsNote} to ${target ?? 'specialist'}.`
          : `${actor} assigns scoped Pass ${count} on PR #${spec.prNumber} to ${target ?? 'specialist'}.`);
      break;
    }
    case 'dossier_receipt': {
      const count = (roundCounters.receiptByActor.get(turn.actorId) ?? 0) + 1;
      roundCounters.receiptByActor.set(turn.actorId, count);
      if (turn.actorId === 'ara') {
        rawHeadline = prevSpecName
          ? `Ara integrates ${prevSpecName} Dossier #${count} (PR #${spec.prNumber})`
          : `Ara consolidates Stage step #${count} for PR #${spec.prNumber}`;
        rawDetail =
          turnContext?.commentSnippet ??
          (prevSpecName && nextTargetName
            ? `Ara integrates ${prevSpecName} Stage Dossier and queues ${nextTargetName} handoff on PR #${spec.prNumber}.`
            : prevSpecName
              ? `Ara reviews returned ${prevSpecName} Stage findings before Gate transition on PR #${spec.prNumber}.`
              : `Ara advances coordinator checkpoint ${count} for Issue #${spec.issueNumber}.`);
      } else if (turn.outputKind === 'spec_dossier') {
        rawHeadline = `${actor} returns Spec Dossier to ${target ?? 'Ara'}`;
        rawDetail =
          groundedSnippet ??
          `${actor} seals Gate 1 planning contract for Issue #${spec.issueNumber} and routes Dossier to ${target ?? 'Ara'}.`;
      } else if (turn.outputKind === 'design_kit') {
        rawHeadline = `${actor} delivers Design Kit${revTag} to ${target ?? 'Ara'}`;
        rawDetail =
          groundedSnippet ??
          (refsNote
            ? `${actor} updates ${refsNote} components for PR #${spec.prNumber} and returns Dossier.`
            : `${actor} completes layout pass ${count} for PR #${spec.prNumber}.`);
      } else {
        rawHeadline = `${actor} completes Pass ${count}${revTag} for PR #${spec.prNumber}`;
        rawDetail =
          groundedSnippet ??
          (refsNote
            ? `${actor} updates ${refsNote} in Pass ${count} and relays Dossier to ${target ?? 'Ara'}.`
            : `${actor} completes scoped Run Pass ${count} for Issue #${spec.issueNumber} and reports to ${target ?? 'Ara'}.`);
      }
      break;
    }
    case 'audit': {
      const count = (roundCounters.auditCount ?? 0) + 1;
      roundCounters.auditCount = count;
      if (turn.verdict === 'REVISE') {
        rawHeadline = `${actor} logs REVISE${revTag} on PR #${spec.prNumber} (Round ${count})`;
        rawDetail =
          groundedSnippet ??
          `${actor} identifies remediation items in Audit Round ${count} on PR #${spec.prNumber} and returns REVISE verdict.`;
      } else if (turn.verdict === 'PASS') {
        rawHeadline = `${actor} stamps PR #${spec.prNumber} PASS${revTag} (Round ${count})`;
        rawDetail =
          groundedSnippet ??
          `${actor} verifies PR #${spec.prNumber} gates and clears Gate 2 readiness in Audit Round ${count}.`;
      } else {
        rawHeadline = `${actor} runs Audit Round ${count} on PR #${spec.prNumber}`;
        rawDetail =
          groundedSnippet ??
          `${actor} records independent inspection Round ${count} for PR #${spec.prNumber} with unresolved verdict.`;
      }
      break;
    }
    case 'revise': {
      const count = (roundCounters.reviseCount ?? 0) + 1;
      roundCounters.reviseCount = count;
      rawHeadline = `${actor} executes Revision ${count}${turnContext?.commitShort ? ` (${turnContext.commitShort})` : ''} on #${spec.issueNumber}`;
      rawDetail =
        groundedSnippet ??
        (refsNote
          ? `${actor} repairs ${refsNote} after REVISE findings and updates PR #${spec.prNumber}.`
          : `${actor} resolves QA findings in Revision ${count} for PR #${spec.prNumber}.`);
      break;
    }
    case 'gate':
      if (turn.eventType === 'hitl.resolved') {
        rawHeadline = `Owner approves Gate 2 for PR #${spec.prNumber}`;
        rawDetail =
          groundedSnippet ??
          `Owner signed off Gate 2 for PR #${spec.prNumber}; Ara transitions Issue #${spec.issueNumber} to teardown.`;
      } else {
        rawHeadline = `Ara opens Gate 2 review for PR #${spec.prNumber}`;
        rawDetail =
          groundedSnippet ??
          `PR #${spec.prNumber} (${spec.scopeTag}) enters pending Approval Gate awaiting explicit Owner sign-off.`;
      }
      break;
    case 'teardown': {
      const count = (roundCounters.teardownCount ?? 0) + 1;
      roundCounters.teardownCount = count;
      rawHeadline = `${actor} executes Teardown Step ${count} (PR #${spec.prNumber})`;
      rawDetail =
        groundedSnippet ??
        `${actor} runs post-Gate hygiene and Field Report archival step ${count} for Issue #${spec.issueNumber}.`;
      break;
    }
    case 'outbox_seal':
      rawHeadline = `Outbox seals ${spec.outputTitle}`;
      rawDetail =
        groundedSnippet ??
        `Issue #${spec.issueNumber} seals verified Output (${spec.outputKind}) at Outbox for PR #${spec.prNumber}.`;
      break;
    default:
      rawHeadline = `${actor} logs Issue #${spec.issueNumber} milestone`;
      rawDetail = groundedSnippet ?? `${actor} advances PR #${spec.prNumber} execution.`;
      break;
  }

  return {
    headline: sanitizeHeadlineOrSummary(rawHeadline, glossaryMatcher, `Issue #${spec.issueNumber} event`),
    detail: sanitizeHeadlineOrSummary(
      rawDetail,
      glossaryMatcher,
      `Recorded Issue #${spec.issueNumber} execution milestone.`,
    ),
  };
}

function classifyGateEvents(primaryItemEvents, fallbackClosedMs) {
  const gateStarts = [];
  const gateEnds = [];
  for (const ev of primaryItemEvents) {
    const data = parseJsonSafe(ev.data);
    if (ev.kind === 'status' && data) {
      const from = String(data.from || '').toLowerCase();
      const to = String(data.to || '').toLowerCase();
      if (to === 'needs-you' || to === 'needs_you') {
        gateStarts.push(ev.created_at);
      } else if (from === 'needs-you' || from === 'needs_you') {
        gateEnds.push(ev.created_at);
      }
    }
  }
  const latestGateStart = gateStarts.length > 0 ? gateStarts[gateStarts.length - 1] : null;
  const matchingEnd =
    latestGateStart !== null
      ? gateEnds.find((t) => t >= latestGateStart) ?? fallbackClosedMs
      : gateEnds.length > 0
        ? gateEnds[gateEnds.length - 1]
        : fallbackClosedMs;
  return { gateReqMs: latestGateStart, gateEndMs: matchingEnd };
}

function resolveGroundedAuditVerdict(cand, repoContext, sprintWindowStartMs, sprintWindowEndMs) {
  const dbSignals = cand.explicitDbVerdicts ?? new Set();

  // Check repo trace events ONLY when this sprint falls in the same epoch window as the trace file
  let matchedTrace = null;
  const traceQas = repoContext.traceQaEvents ?? [];
  const sprintOverlapsTrace =
    traceQas.length > 0 &&
    traceQas.some(
      (q) => q.tsMs >= sprintWindowStartMs - 6 * 3600_000 && q.tsMs <= sprintWindowEndMs + 6 * 3600_000,
    );

  if (sprintOverlapsTrace) {
    let bestDelta = Infinity;
    for (const q of traceQas) {
      if (q.tsMs >= cand.startedAtMs - 5 * 60_000 && q.tsMs <= cand.endedAtMs + 12 * 60_000) {
        const delta = Math.abs(q.tsMs - cand.startedAtMs);
        if (delta < bestDelta) {
          bestDelta = delta;
          matchedTrace = q;
        }
      }
    }

    // If trace has no identical-second match (e.g. intermediate rounds in Issue #28), resolve strictly from
    // trace phase brackets without any heuristic defaulting.
    if (!matchedTrace) {
      const traceGateResolved = repoContext.traceEvents.filter(
        (e) => e.event === 'hitl.resolved' && e.tsMs < sprintWindowEndMs,
      );
      const uniqueTraceVerdicts = new Set(
        traceQas.map((q) => q.verdict).filter((v) => v === 'PASS' || v === 'REVISE'),
      );
      if (uniqueTraceVerdicts.size === 1) {
        matchedTrace = { verdict: Array.from(uniqueTraceVerdicts)[0] };
      } else {
        const prevQa = [...traceQas].reverse().find((q) => q.tsMs <= cand.endedAtMs + 12 * 60_000);
        const nextQa = traceQas.find((q) => q.tsMs >= cand.startedAtMs);
        if (prevQa && nextQa && prevQa.verdict === nextQa.verdict) {
          matchedTrace = { verdict: prevQa.verdict };
        } else if (prevQa && prevQa.verdict === 'REVISE') {
          const resolvedBetween = traceGateResolved.some(
            (g) => g.tsMs > prevQa.tsMs && g.tsMs <= cand.startedAtMs,
          );
          if (!resolvedBetween) {
            matchedTrace = { verdict: 'REVISE' };
          }
        }
      }
    }
  }

  const traceVerdict =
    matchedTrace && (matchedTrace.verdict === 'PASS' || matchedTrace.verdict === 'REVISE')
      ? matchedTrace.verdict
      : undefined;

  // Conflicting DB metadata stays undefined (never default to PASS)
  if (dbSignals.size > 1) {
    return undefined;
  }
  const dbVerdict = dbSignals.size === 1 ? Array.from(dbSignals)[0] : undefined;

  if (dbVerdict && traceVerdict && dbVerdict !== traceVerdict) {
    return undefined;
  }
  if (dbVerdict) {
    return dbVerdict;
  }
  if (traceVerdict) {
    return traceVerdict;
  }
  return undefined;
}

function sampleDiverseToolCalls(matchedTools, maxCount = 10) {
  if (matchedTools.length <= maxCount) return matchedTools;
  const selectedIdx = new Set();
  const seenKindSummary = new Set();
  const priorityOrder = ['test_check', 'tool_edit', 'git', 'command', 'tool_read'];

  for (const kind of priorityOrder) {
    for (let i = 0; i < matchedTools.length && selectedIdx.size < maxCount; i++) {
      const t = matchedTools[i];
      if (t.kind !== kind) continue;
      const ks = `${t.kind}|${t.summary}|${t.outcome ?? ''}`;
      if (seenKindSummary.has(ks)) continue;
      seenKindSummary.add(ks);
      selectedIdx.add(i);
      if ([...selectedIdx].filter((idx) => matchedTools[idx].kind === kind).length >= 2) {
        break;
      }
    }
  }

  const remainingSlots = maxCount - selectedIdx.size;
  if (remainingSlots > 0) {
    const step = matchedTools.length / remainingSlots;
    for (let k = 0; k < remainingSlots && selectedIdx.size < maxCount; k++) {
      const idx = Math.min(matchedTools.length - 1, Math.floor(k * step));
      selectedIdx.add(idx);
    }
  }

  return [...selectedIdx]
    .sort((a, b) => a - b)
    .map((idx) => matchedTools[idx]);
}

function buildBlockLogs(
  turn,
  spec,
  allToolCalls,
  repoContext,
  itemEvents,
  botIdToAgent,
  turnContext,
  glossaryMatcher,
) {
  const rawLogs = [];
  const seenKeys = new Set();
  const startMs = turn.startedAtMs;
  const endMs = Math.max(startMs, turn.endedAtMs);
  const actorName = AGENT_META[turn.actorId]?.name ?? turn.actorId;
  const targetName = turn.targetAgentId
    ? (AGENT_META[turn.targetAgentId]?.name ?? turn.targetAgentId)
    : null;
  const prevSpecName = turnContext?.prevSpecialist
    ? (AGENT_META[turnContext.prevSpecialist]?.name ?? turnContext.prevSpecialist)
    : null;
  const traceRelPath = `docs/factory/traces/issue-${spec.issueNumber}.jsonl`;
  const frName = repoContext.fieldReportMeta?.fileName;
  const frRelPath = frName ? `docs/factory/field-reports/${frName}` : undefined;

  const pushObservedLog = (
    tsMs,
    kind,
    actorId,
    summaryText,
    rawTargetRef,
    outcome,
    sourceOrder = 0,
  ) => {
    if (typeof tsMs !== 'number' || !Number.isFinite(tsMs)) return;
    if (tsMs < startMs || tsMs > endMs) return;
    const safeSummary = sanitizeHeadlineOrSummary(
      summaryText,
      glossaryMatcher,
      `Recorded Issue #${spec.issueNumber} observation`,
    );
    const safeTargetRef = rawTargetRef
      ? sanitizeRepoTargetRef(rawTargetRef, glossaryMatcher)
      : undefined;
    const key = `${tsMs}|${kind}|${actorId}|${safeSummary}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    rawLogs.push({
      tsMs,
      kind,
      actorId,
      summary: safeSummary,
      ...(safeTargetRef ? { targetRef: safeTargetRef } : {}),
      ...(outcome ? { outcome } : {}),
      sourceOrder,
    });
  };

  // 1. Real timestamp-matched Pi + Antigravity transcript tool observations strictly within [startMs, endMs]
  if (allToolCalls.length > 0 && turn.phase !== 'gate') {
    const matchedTools = allToolCalls.filter(
      (call) => call.tsMs >= startMs && call.tsMs <= endMs && call.actorHint === turn.actorId,
    );
    const sampled = sampleDiverseToolCalls(matchedTools, 10);
    for (let i = 0; i < sampled.length; i++) {
      const item = sampled[i];
      pushObservedLog(
        item.tsMs,
        item.kind,
        turn.actorId,
        item.summary,
        item.targetRef,
        item.outcome,
        100 + (item.sourceOrder ?? i),
      );
    }
  }

  // 2. Real matched repo runtime trace entries (docs/factory/traces/issue-<N>.jsonl) within [startMs, endMs]
  const traceEvents = repoContext.traceEvents ?? [];
  for (let i = 0; i < traceEvents.length; i++) {
    const ev = traceEvents[i];
    if (ev.tsMs < startMs || ev.tsMs > endMs) continue;
    const evActor = ev.from ?? ev.agentId ?? null;
    const evTarget = ev.to ?? ev.targetAgentId ?? null;
    const eventMatchesBlock =
      turn.phase === 'gate'
        ? ev.event === turn.eventType
        : turn.phase === 'outbox_seal'
          ? ev.event === 'output.archived' || evActor === turn.actorId
          : evActor === turn.actorId ||
            (turn.phase === 'dispatch' &&
              ev.event === 'task.assigned' &&
              turn.targetAgentId &&
              evTarget === turn.targetAgentId) ||
            (turn.phase === 'audit' && ev.event === 'qa.completed') ||
            ev.event === turn.eventType;
    if (!eventMatchesBlock) continue;

    const cleanTraceSummary = extractCleanSnippetFromText(ev.summary, glossaryMatcher, 140);

    if (ev.event === 'qa.completed') {
      const verdictOut =
        ev.verdict === 'PASS' ? 'ok' : ev.verdict === 'REVISE' ? 'warn' : undefined;
      pushObservedLog(
        ev.tsMs,
        'verdict',
        turn.actorId,
        cleanTraceSummary ??
          (ev.verdict
            ? `Trace recorded Audit verdict ${ev.verdict} on PR #${spec.prNumber}`
            : `Trace recorded Audit completion on PR #${spec.prNumber}`),
        traceRelPath,
        verdictOut,
        200 + i,
      );
    } else if (ev.event === 'hitl.resolved') {
      const decOut =
        ev.decision === 'approved'
          ? 'ok'
          : ev.decision === 'revisions_requested' || ev.decision === 'rejected'
            ? 'warn'
            : undefined;
      pushObservedLog(
        ev.tsMs,
        'verdict',
        'ara',
        cleanTraceSummary ??
          (ev.decision === 'revisions_requested' || ev.decision === 'rejected'
            ? `Owner requested revisions at Gate 2 for PR #${spec.prNumber}`
            : `Owner approved Gate 2 for PR #${spec.prNumber}`),
        traceRelPath,
        decOut,
        200 + i,
      );
    } else if (ev.event === 'output.archived') {
      pushObservedLog(
        ev.tsMs,
        'verdict',
        turn.actorId,
        cleanTraceSummary ?? `Trace recorded Outbox archival for PR #${spec.prNumber}`,
        traceRelPath,
        'ok',
        200 + i,
      );
    } else if (ev.event === 'hitl.requested') {
      pushObservedLog(
        ev.tsMs,
        'comms',
        'ara',
        cleanTraceSummary ?? `Trace opened Gate 2 wait for PR #${spec.prNumber}`,
        traceRelPath,
        undefined,
        200 + i,
      );
    } else {
      pushObservedLog(
        ev.tsMs,
        'comms',
        turn.actorId,
        cleanTraceSummary ??
          `Trace logged ${String(ev.event || turn.eventType)} for Issue #${spec.issueNumber}`,
        traceRelPath,
        mapObservedOutcome(ev.outcome),
        200 + i,
      );
    }

    if (typeof ev.commit === 'string' && ev.commit.trim().length >= 7) {
      pushObservedLog(
        ev.tsMs,
        'git',
        turn.actorId,
        `Commit ${ev.commit.trim().slice(0, 7)} recorded for Issue #${spec.issueNumber}`,
        traceRelPath,
        undefined,
        250 + i,
      );
    }
  }

  // 3. Real matched Orca SQLite item_events strictly within [startMs, endMs]
  const safeItemEvents = itemEvents ?? [];
  let commentEmittedCount = 0;
  for (let i = 0; i < safeItemEvents.length; i++) {
    const ev = safeItemEvents[i];
    const evMs = parseUtcMs(ev.created_at);
    if (evMs === null || evMs < startMs || evMs > endMs) continue;

    if (ev.kind === 'made' && turn.phase === 'kickoff') {
      pushObservedLog(
        evMs,
        'comms',
        turn.actorId,
        `${actorName} initialized Issue #${spec.issueNumber} item record`,
        undefined,
        undefined,
        300 + i,
      );
    } else if (ev.kind === 'status') {
      const parsed = parseJsonSafe(ev.data);
      const fromStatus = String(parsed?.from ?? '').toLowerCase();
      const toStatus = String(parsed?.to ?? '').toLowerCase();
      const isToNeedsYou = toStatus === 'needs-you' || toStatus === 'needs_you';
      const isFromNeedsYou = fromStatus === 'needs-you' || fromStatus === 'needs_you';
      if (isToNeedsYou && turn.eventType === 'hitl.requested') {
        pushObservedLog(
          evMs,
          'comms',
          'ara',
          `Item entered NEEDS YOU Owner Gate wait for Issue #${spec.issueNumber}`,
          undefined,
          undefined,
          300 + i,
        );
      } else if (isFromNeedsYou && turn.eventType === 'hitl.resolved') {
        const resOutcome =
          turn.decision === 'rejected'
            ? 'warn'
            : turn.decision === 'approved'
              ? 'ok'
              : undefined;
        pushObservedLog(
          evMs,
          'verdict',
          'ara',
          turn.decision === 'rejected'
            ? `Owner moved Issue #${spec.issueNumber} to revisions requested`
            : `Owner cleared NEEDS YOU Gate wait for Issue #${spec.issueNumber}`,
          undefined,
          resOutcome,
          300 + i,
        );
      }
    } else if (ev.kind === 'commented' && commentEmittedCount < 3) {
      const evAgent = resolveItemEventActor(ev.actor, botIdToAgent);
      const rawListener = turn.toAgentId ?? turn.targetAgentId ?? null;
      if (
        evAgent &&
        (evAgent === turn.actorId ||
          (rawListener && evAgent === rawListener) ||
          turn.actorId === 'ara')
      ) {
        const parsed = parseJsonSafe(ev.data);
        const cleanComment = extractCleanSnippetFromText(
          parsed?.text ?? parsed?.ask ?? '',
          glossaryMatcher,
          140,
        );
        if (cleanComment) {
          pushObservedLog(
            evMs,
            'comms',
            evAgent,
            cleanComment,
            undefined,
            undefined,
            320 + i,
          );
          commentEmittedCount++;
        }
      }
    } else if (ev.kind === 'linked' && (turn.phase === 'teardown' || turn.phase === 'outbox_seal')) {
      const prs = extractPrNumbersFromText(String(ev.data ?? ''));
      if (prs.includes(spec.prNumber)) {
        pushObservedLog(
          evMs,
          'git',
          turn.actorId,
          `Linked PR #${spec.prNumber} to Issue #${spec.issueNumber}`,
          undefined,
          undefined,
          300 + i,
        );
      }
    }
  }

  const rep = turnContext?.observedRecipientReply;
  if (rep && rep.tsMs >= startMs && rep.tsMs <= endMs) {
    pushObservedLog(
      rep.tsMs,
      'comms',
      rep.speakerId,
      rep.summary,
      rep.source === 'trace' ? traceRelPath : undefined,
      undefined,
      330,
    );
  }

  // 4. Real matched SIM ledger entries within [startMs, endMs]
  if (turn.phase === 'teardown' || turn.phase === 'outbox_seal') {
    const simEntries = repoContext.simEntries ?? [];
    for (let i = 0; i < simEntries.length; i++) {
      const se = simEntries[i];
      if (se.tsMs === null || se.tsMs < startMs || se.tsMs > endMs) continue;
      pushObservedLog(
        se.tsMs,
        'comms',
        turn.actorId,
        `Recorded SIM ledger continuity entry for Issue #${spec.issueNumber}`,
        'docs/factory/sim-ledger.jsonl',
        mapObservedOutcome(se.status),
        400 + i,
      );
    }
  }

  // 5. Originating SQLite / governance turn record at exact observed boundary timestamps
  //    (never synthesizes midpoints, never injects unobserved test_checks, never guesses outcomes)
  const hasObservedKind = (kind) => rawLogs.some((entry) => entry.kind === kind);
  const groundedOutcome = turn.sourceOutcome;

  if (turn.phase === 'kickoff') {
    if (!hasObservedKind('comms')) {
      pushObservedLog(
        startMs,
        'comms',
        turn.actorId,
        `${actorName} opens Sprint #${spec.issueNumber} coordination under single-flight queue`,
        traceEvents.length > 0 ? traceRelPath : undefined,
        groundedOutcome,
        500,
      );
    }
  } else if (turn.phase === 'dispatch') {
    if (!hasObservedKind('comms')) {
      pushObservedLog(
        startMs,
        'comms',
        turn.actorId,
        turnContext?.traceSnippet ??
          `Dispatched ${targetName ?? 'specialist'} for Issue #${spec.issueNumber} pass`,
        traceEvents.length > 0 ? traceRelPath : undefined,
        undefined,
        500,
      );
    }
    if (endMs > startMs && groundedOutcome && rawLogs.length <= 1) {
      pushObservedLog(
        endMs,
        'comms',
        turn.targetAgentId ?? turn.actorId,
        `${targetName ?? actorName} finished scoped assignment pass`,
        undefined,
        groundedOutcome,
        501,
      );
    }
  } else if (turn.phase === 'dossier_receipt') {
    if (!hasObservedKind('comms')) {
      const summaryLine =
        turn.actorId === 'ara' && (!turn.targetAgentId || turn.targetAgentId === 'ara')
          ? turnContext?.commentSnippet ??
            `Ara reconciled ${prevSpecName ? `${prevSpecName} Stage Dossier` : 'coordinator checkpoint'} for PR #${spec.prNumber}`
          : turnContext?.traceSnippet ??
            turnContext?.commentSnippet ??
            `${actorName} relayed ${turn.outputKind === 'spec_dossier' ? 'Spec Dossier' : turn.outputKind === 'design_kit' ? 'Design Kit' : 'Stage Dossier'} to ${targetName ?? 'Ara'}`;
      pushObservedLog(
        endMs,
        'comms',
        turn.actorId,
        summaryLine,
        undefined,
        groundedOutcome,
        500,
      );
    }
  } else if (turn.phase === 'audit') {
    if (turn.verdict === 'PASS' || turn.verdict === 'REVISE') {
      if (!hasObservedKind('verdict')) {
        pushObservedLog(
          endMs,
          'verdict',
          turn.actorId,
          `Recorded Audit verdict ${turn.verdict} on PR #${spec.prNumber}`,
          traceEvents.length > 0 ? traceRelPath : undefined,
          turn.verdict === 'REVISE' ? 'warn' : 'ok',
          500,
        );
      }
    } else if (rawLogs.length === 0) {
      pushObservedLog(
        endMs,
        'comms',
        turn.actorId,
        `Completed Audit pass on PR #${spec.prNumber} with unresolved verdict`,
        undefined,
        undefined,
        500,
      );
    }
  } else if (turn.phase === 'revise') {
    if (!hasObservedKind('comms')) {
      pushObservedLog(
        endMs,
        'comms',
        turn.actorId,
        `${actorName} delivered updated revision Dossier for Issue #${spec.issueNumber}`,
        undefined,
        groundedOutcome,
        500,
      );
    }
  } else if (turn.phase === 'gate') {
    if (turn.eventType === 'hitl.resolved') {
      if (!hasObservedKind('verdict')) {
        const resOutcome =
          turn.decision === 'rejected'
            ? 'warn'
            : turn.decision === 'approved'
              ? 'ok'
              : undefined;
        pushObservedLog(
          endMs,
          'verdict',
          'ara',
          turn.decision === 'rejected'
            ? `Owner requested revisions at Gate 2 for PR #${spec.prNumber}`
            : `Owner approved Gate 2 for PR #${spec.prNumber}`,
          traceEvents.length > 0 ? traceRelPath : undefined,
          resOutcome,
          500,
        );
      }
    } else if (!hasObservedKind('comms')) {
      pushObservedLog(
        startMs,
        'comms',
        'ara',
        `Ara paused Sprint #${spec.issueNumber} at Gate 2 awaiting explicit Owner sign-off`,
        undefined,
        undefined,
        500,
      );
    }
  } else if (turn.phase === 'teardown') {
    if (rawLogs.length === 0) {
      pushObservedLog(
        startMs,
        'comms',
        turn.actorId,
        `${actorName} executed post-Gate teardown pass for Issue #${spec.issueNumber}`,
        frRelPath,
        groundedOutcome,
        500,
      );
    }
  } else if (turn.phase === 'outbox_seal') {
    if (frRelPath) {
      pushObservedLog(
        startMs,
        'comms',
        turn.actorId,
        `Archived Field Report for Issue #${spec.issueNumber}`,
        frRelPath,
        groundedOutcome,
        500,
      );
    }
    if (!hasObservedKind('verdict')) {
      pushObservedLog(
        endMs,
        'verdict',
        turn.actorId,
        `Outbox sealed ${spec.outputTitle}`,
        undefined,
        'ok',
        501,
      );
    }
  }

  rawLogs.sort((a, b) => a.tsMs - b.tsMs || a.sourceOrder - b.sourceOrder);
  const logs = rawLogs.map((entry, idx) => ({
    seq: idx + 1,
    tsMs: entry.tsMs,
    offsetMs: entry.tsMs - startMs,
    kind: entry.kind,
    actorId: entry.actorId,
    summary: entry.summary,
    ...(entry.targetRef ? { targetRef: entry.targetRef } : {}),
    ...(entry.outcome ? { outcome: entry.outcome } : {}),
  }));
  const logSummary = summarizeBlockLogsLocal(logs);
  return { logs, logSummary };
}

function buildBlockDialogue(turn, spec, validActorsSet, turnContext, roundCounters, glossaryMatcher) {
  const actorId = turn.actorId;
  const rawListener =
    turn.toAgentId && turn.toAgentId !== actorId && validActorsSet.has(turn.toAgentId)
      ? turn.toAgentId
      : turn.targetAgentId && turn.targetAgentId !== actorId && validActorsSet.has(turn.targetAgentId)
        ? turn.targetAgentId
        : undefined;

  const actorName = AGENT_META[actorId]?.name ?? actorId;
  const listenerName = rawListener ? (AGENT_META[rawListener]?.name ?? rawListener) : null;
  const snippet = turnContext?.traceSnippet ?? turnContext?.speakerCommentSnippet ?? null;
  const shortSnippet = snippet ? extractCleanSnippetFromText(snippet, glossaryMatcher, 118) : null;
  const observedChannel = turnContext?.observedSpeakerChannel;
  const observedReply = turnContext?.observedRecipientReply ?? null;
  const prevSpecName = turnContext?.prevSpecialist
    ? (AGENT_META[turnContext.prevSpecialist]?.name ?? turnContext.prevSpecialist)
    : null;
  const nextTargetName = turnContext?.nextTurn?.targetAgentId
    ? (AGENT_META[turnContext.nextTurn.targetAgentId]?.name ?? turnContext.nextTurn.targetAgentId)
    : null;
  const refsNote =
    turnContext?.topToolRefs?.length > 0 ? turnContext.topToolRefs.join(', ') : null;
  const revTag =
    typeof turnContext?.revision === 'number' ? `Rev ${turnContext.revision} ` : '';

  const mkLine = (speakerId, listenerId, rawText, mood, channel, offsetRatio, durationRatio) => ({
    speakerId,
    ...(listenerId && listenerId !== speakerId && validActorsSet.has(listenerId)
      ? { listenerId }
      : {}),
    text: sanitizeHeadlineOrSummary(
      rawText,
      glossaryMatcher,
      `Coordinating Issue #${spec.issueNumber} milestone.`,
    ),
    mood,
    ...(channel === 'co_room' || channel === 'holo_comms' ? { channel } : {}),
    offsetRatio,
    durationRatio,
  });

  if (turn.phase === 'kickoff') {
    return {
      lines: [
        mkLine(
          actorId,
          undefined,
          shortSnippet ?? `Opening Issue #${spec.issueNumber} Single-Flight Queue workflow.`,
          'focus',
          observedChannel,
          0.08,
          0.75,
        ),
      ],
    };
  }
  if (turn.phase === 'dispatch' && rawListener) {
    const passCount = roundCounters.dispatchByTarget.get(turn.targetAgentId ?? 'ara') ?? 1;
    const dispatchText =
      shortSnippet ??
      (refsNote
        ? `Routing ${revTag}scope across ${refsNote} to ${listenerName}.`
        : `Dispatching ${revTag}Pass ${passCount} for PR #${spec.prNumber} to ${listenerName}.`);
    if (observedReply && observedReply.speakerId === rawListener && observedReply.text) {
      return {
        lines: [
          mkLine(actorId, rawListener, dispatchText, 'focus', observedChannel, 0.05, 0.4),
          mkLine(
            rawListener,
            actorId,
            observedReply.text,
            'focus',
            observedReply.channel,
            0.52,
            0.4,
          ),
        ],
      };
    }
    return {
      lines: [
        mkLine(actorId, rawListener, dispatchText, 'focus', observedChannel, 0.08, 0.75),
      ],
    };
  }
  if (turn.phase === 'dossier_receipt') {
    const count = roundCounters.receiptByActor.get(turn.actorId) ?? 1;
    let lineText = shortSnippet;
    if (!lineText) {
      if (turn.actorId === 'ara') {
        lineText =
          prevSpecName && nextTargetName
            ? `Integrated ${prevSpecName} Dossier #${count}; queuing ${nextTargetName} handoff.`
            : prevSpecName
              ? `Consolidated ${prevSpecName} findings for PR #${spec.prNumber}.`
              : `Logged coordinator checkpoint #${count} for PR #${spec.prNumber}.`;
      } else if (refsNote) {
        lineText = `${revTag}Pass ${count} complete across ${refsNote}; relaying Dossier.`;
      } else {
        lineText = `${actorName} completed ${revTag}Pass ${count} for PR #${spec.prNumber}.`;
      }
    }
    return {
      lines: [
        mkLine(
          actorId,
          rawListener,
          lineText,
          'focus',
          observedChannel,
          0.12,
          0.72,
        ),
      ],
    };
  }
  if (turn.phase === 'audit') {
    const auditRound = roundCounters.auditCount ?? 1;
    if (turn.verdict === 'REVISE') {
      const reviseText =
        shortSnippet ??
        `Audit Round ${auditRound} surfaced remediation items on PR #${spec.prNumber}; returning REVISE.`;
      if (
        rawListener &&
        observedReply &&
        observedReply.speakerId === rawListener &&
        observedReply.text
      ) {
        return {
          lines: [
            mkLine(actorId, rawListener, reviseText, 'revise', observedChannel, 0.08, 0.42),
            mkLine(
              rawListener,
              actorId,
              observedReply.text,
              'question',
              observedReply.channel,
              0.56,
              0.36,
            ),
          ],
        };
      }
      return {
        lines: [
          mkLine(actorId, rawListener, reviseText, 'revise', observedChannel, 0.08, 0.75),
        ],
      };
    }
    return {
      lines: [
        mkLine(
          actorId,
          rawListener,
          shortSnippet ??
            (turn.verdict === 'PASS'
              ? `Audit Round ${auditRound} passed for PR #${spec.prNumber}; stamping PASS.`
              : `Completed inspection Round ${auditRound} on PR #${spec.prNumber}.`),
          turn.verdict === 'PASS' ? 'approved' : 'focus',
          observedChannel,
          0.1,
          0.74,
        ),
      ],
    };
  }
  if (turn.phase === 'revise') {
    const revCount = roundCounters.reviseCount ?? 1;
    return {
      lines: [
        mkLine(
          actorId,
          rawListener,
          shortSnippet ??
            (refsNote
              ? `Revision ${revCount} updated ${refsNote} for PR #${spec.prNumber}.`
              : `Completed Revision ${revCount} fixes ahead of re-audit on PR #${spec.prNumber}.`),
          'revise',
          observedChannel,
          0.1,
          0.75,
        ),
      ],
    };
  }
  if (turn.phase === 'gate') {
    return {
      lines: [
        mkLine(
          actorId,
          undefined,
          shortSnippet ??
            (turn.eventType === 'hitl.resolved'
              ? `Gate 2 approved for PR #${spec.prNumber}; clearing Outbox transition.`
              : `PR #${spec.prNumber} awaits Owner Gate 2 sign-off.`),
          turn.eventType === 'hitl.resolved' ? 'approved' : 'question',
          observedChannel,
          0.1,
          0.76,
        ),
      ],
    };
  }
  if (turn.phase === 'outbox_seal') {
    return {
      lines: [
        mkLine(
          actorId,
          undefined,
          shortSnippet ?? `${actorName} seals ${spec.outputTitle} at Command Outbox.`,
          'celebrate',
          observedChannel,
          0.12,
          0.76,
        ),
      ],
    };
  }
  return undefined;
}

function allocateLanesDeterministic(blocks) {
  const byAgent = new Map();
  for (const b of blocks) {
    if (b.isContainer) continue;
    const list = byAgent.get(b.trackAgentId) ?? [];
    list.push({ block: b, startMs: parseUtcMs(b.startedAt), endMs: parseUtcMs(b.endedAt) });
    byAgent.set(b.trackAgentId, list);
  }
  const laneById = new Map();
  for (const agentBlocks of byAgent.values()) {
    agentBlocks.sort(
      (a, b) =>
        a.startMs - b.startMs ||
        a.endMs - b.endMs ||
        compareAscii(a.block.blockId, b.block.blockId),
    );
    const laneEndMs = [];
    for (const item of agentBlocks) {
      let lane = -1;
      for (let i = 0; i < laneEndMs.length; i++) {
        if (laneEndMs[i] <= item.startMs) {
          lane = i;
          break;
        }
      }
      if (lane === -1) {
        lane = laneEndMs.length;
        laneEndMs.push(item.endMs);
      } else {
        laneEndMs[lane] = item.endMs;
      }
      laneById.set(item.block.blockId, lane);
    }
  }
  return blocks.map((b) => ({
    ...b,
    laneIndex: laneById.get(b.blockId) ?? 0,
  }));
}

function buildCausalEdges(blocks, spec) {
  const parsed = blocks.map((b) => ({
    block: b,
    startMs: parseUtcMs(b.startedAt),
    endMs: parseUtcMs(b.endedAt),
  }));
  const edges = [];
  const seen = new Set();
  const adj = new Map(parsed.map((p) => [p.block.blockId, new Set()]));

  const wouldCycle = (fromId, toId) => {
    if (fromId === toId) return true;
    const stack = [toId];
    const visited = new Set();
    while (stack.length > 0) {
      const cur = stack.pop();
      if (cur === fromId) return true;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const nxt of adj.get(cur) ?? []) {
        stack.push(nxt);
      }
    }
    return false;
  };

  const addEdge = (fromItem, toItem, kind, transferMode) => {
    if (!fromItem || !toItem) return false;
    const f = fromItem.block;
    const t = toItem.block;
    if (f.blockId === t.blockId) return false;
    if (toItem.startMs < fromItem.startMs) return false;
    const dedupeKey = `${f.blockId}->${t.blockId}:${kind}`;
    if (seen.has(dedupeKey) || wouldCycle(f.blockId, t.blockId)) return false;
    seen.add(dedupeKey);
    adj.get(f.blockId)?.add(t.blockId);
    edges.push({
      edgeId: `${spec.threadId}-edge-${String(edges.length + 1).padStart(2, '0')}`,
      fromBlockId: f.blockId,
      fromAgentId: f.trackAgentId,
      toBlockId: t.blockId,
      toAgentId: t.trackAgentId,
      kind,
      transferMode,
      timestampMs: toItem.startMs,
    });
    return true;
  };

  const kickoff = parsed.find((p) => p.block.phase === 'kickoff') ?? parsed[0];
  let prevAraSpine = kickoff;

  // 1. Corroborated Hub-and-Spoke Ara Coordinator Spine (Ara -> Specialist, Specialist -> Ara, Ara -> Ara)
  for (const item of parsed) {
    const b = item.block;
    if (b.blockId === kickoff?.block.blockId) continue;

    if (b.phase === 'dispatch' && b.trackAgentId === 'ara') {
      addEdge(prevAraSpine ?? kickoff, item, 'dispatch', 'holo_call');
      const dispatchedTarget = parsed.find(
        (cand) =>
          cand.startMs >= item.startMs &&
          cand.block.blockId !== b.blockId &&
          cand.block.trackAgentId === (b.toAgentId ?? b.targetAgentId) &&
          cand.block.phase !== 'teardown',
      );
      if (dispatchedTarget) {
        addEdge(item, dispatchedTarget, 'dispatch', 'holo_call');
      }
      prevAraSpine = item;
    } else if (b.phase === 'dossier_receipt' && b.trackAgentId === 'ara') {
      addEdge(prevAraSpine ?? kickoff, item, 'dossier', 'co_room');
      prevAraSpine = item;
    } else if (b.phase === 'gate' && b.eventType === 'hitl.requested') {
      const lastPassAudit = [...parsed]
        .reverse()
        .find((cand) => cand.startMs <= item.startMs && cand.block.phase === 'audit');
      addEdge(lastPassAudit ?? prevAraSpine ?? kickoff, item, 'gate_approval', 'holo_call');
      prevAraSpine = item;
    } else if (b.phase === 'gate' && b.eventType === 'hitl.resolved') {
      const gateReq = [...parsed]
        .reverse()
        .find((cand) => cand.startMs <= item.startMs && cand.block.eventType === 'hitl.requested');
      addEdge(gateReq ?? prevAraSpine ?? kickoff, item, 'gate_approval', 'holo_call');
      prevAraSpine = item;
    } else if (b.phase === 'teardown') {
      const gateRes = [...parsed]
        .reverse()
        .find((cand) => cand.startMs <= item.startMs && cand.block.eventType === 'hitl.resolved');
      addEdge(gateRes ?? prevAraSpine ?? kickoff, item, 'seal', 'co_room');
      if (b.trackAgentId === 'ara') {
        prevAraSpine = item;
      }
    } else if (b.phase === 'outbox_seal') {
      addEdge(prevAraSpine ?? kickoff, item, 'seal', 'drone');
      prevAraSpine = item;
    }

    if (b.trackAgentId !== 'ara') {
      const explicitRecipient = b.toAgentId ?? b.targetAgentId;
      if (explicitRecipient === 'ara') {
        const nextAra =
          parsed.find(
            (cand) =>
              cand.startMs >= item.startMs &&
              cand.block.blockId !== b.blockId &&
              cand.block.trackAgentId === 'ara' &&
              (b.phase === 'teardown' ? true : cand.block.phase !== 'outbox_seal'),
          ) ??
          parsed.find(
            (cand) =>
              cand.startMs >= item.startMs &&
              cand.block.blockId !== b.blockId &&
              cand.block.trackAgentId === 'ara',
          );
        if (nextAra) {
          if (b.phase === 'audit' && nextAra.block.phase === 'gate') {
            addEdge(item, nextAra, 'gate_approval', 'holo_call');
          } else if (b.phase === 'audit' && b.verdict === 'REVISE') {
            addEdge(item, nextAra, 'qa_feedback', 'co_room');
          } else if (b.phase === 'audit') {
            addEdge(item, nextAra, 'dossier', 'drone');
          } else if (b.phase === 'teardown') {
            addEdge(item, nextAra, 'seal', 'co_room');
          } else {
            addEdge(item, nextAra, 'dossier', 'portal');
          }
        }
      }
    }
  }

  // 2. Strictly Corroborated Direct Specialist-to-Specialist Handoffs ONLY
  //    Emitted ONLY when source block explicitly names a non-Ara specialist recipient
  //    (from a matched direct bot_requests handoff or explicit trace from -> to).
  for (const item of parsed) {
    const b = item.block;
    const fromAgent = b.trackAgentId;
    const explicitRecipient = b.toAgentId ?? b.targetAgentId;
    if (
      fromAgent === 'ara' ||
      !explicitRecipient ||
      explicitRecipient === 'ara' ||
      explicitRecipient === fromAgent
    ) {
      continue;
    }
    const targetItem = parsed.find(
      (cand) =>
        cand.startMs >= item.startMs &&
        cand.block.blockId !== b.blockId &&
        cand.block.trackAgentId === explicitRecipient &&
        cand.block.phase !== 'teardown',
    );
    if (targetItem) {
      const kind = b.phase === 'audit' && b.verdict === 'REVISE' ? 'qa_feedback' : 'dossier';
      const transferMode = kind === 'qa_feedback' ? 'co_room' : 'portal';
      addEdge(item, targetItem, kind, transferMode);
    }
  }

  return edges;
}

function selectBoundedSpineTurns(
  candidates,
  spec,
  repoContext,
  allToolCalls,
  itemEvents,
  botIdToAgent,
  glossaryMatcher,
  validReqs = [],
) {
  const eventRank = (ev) => (ev === 'hitl.requested' ? 0 : ev === 'hitl.resolved' ? 1 : 2);
  const sorted = [...candidates].sort((a, b) => {
    if (a.startedAtMs !== b.startedAtMs) return a.startedAtMs - b.startedAtMs;
    if (a.endedAtMs !== b.endedAtMs) return a.endedAtMs - b.endedAtMs;
    const ea = eventRank(a.eventType);
    const eb = eventRank(b.eventType);
    if (ea !== eb) return ea - eb;
    return a.priority - b.priority;
  });

  // Deduplicate exact duplicate windows & phases
  const deduped = [];
  const seenKey = new Set();
  for (const c of sorted) {
    const key = `${c.phase}|${c.eventType}|${c.actorId}|${c.targetAgentId ?? ''}|${c.startedAtMs}|${c.endedAtMs}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    deduped.push(c);
  }

  const requiredIndices = new Set();
  const pickFirst = (pred) => {
    const idx = deduped.findIndex((c, i) => !requiredIndices.has(i) && pred(c));
    if (idx >= 0) requiredIndices.add(idx);
  };
  const pickLast = (pred) => {
    for (let i = deduped.length - 1; i >= 0; i--) {
      if (!requiredIndices.has(i) && pred(deduped[i])) {
        requiredIndices.add(i);
        return;
      }
    }
  };

  pickFirst((c) => c.phase === 'kickoff');
  pickFirst((c) => c.phase === 'dispatch');
  pickFirst((c) => c.phase === 'dossier_receipt' && c.outputKind === 'spec_dossier');
  pickFirst((c) => c.phase === 'dossier_receipt' && c.outputKind === 'design_kit');
  pickFirst((c) => c.phase === 'dossier_receipt');
  pickFirst((c) => c.phase === 'audit' && c.verdict === 'REVISE');
  pickFirst((c) => c.phase === 'revise');
  pickFirst((c) => c.phase === 'audit' && c.verdict === 'PASS');
  pickLast((c) => c.phase === 'audit' && c.verdict === 'PASS');
  pickFirst((c) => c.phase === 'gate' && c.eventType === 'hitl.requested');
  pickLast((c) => c.phase === 'gate' && c.eventType === 'hitl.resolved');
  pickFirst((c) => c.phase === 'teardown');
  pickLast((c) => c.phase === 'outbox_seal');

  for (let i = 0; i < deduped.length; i++) {
    const c = deduped[i];
    if (
      c.fromAgentId &&
      c.toAgentId &&
      c.fromAgentId !== 'ara' &&
      c.toAgentId !== 'ara' &&
      c.fromAgentId !== c.toAgentId
    ) {
      requiredIndices.add(i);
    }
  }

  const allActors = new Set();
  for (const c of deduped) {
    if (c.actorId) allActors.add(c.actorId);
    if (c.targetAgentId) allActors.add(c.targetAgentId);
  }
  for (const actorId of allActors) {
    pickFirst((c) => c.actorId === actorId || c.targetAgentId === actorId);
  }

  let selected = [];
  if (deduped.length <= MAX_RECORDED_TURNS) {
    selected = deduped;
  } else {
    const keep = new Set(requiredIndices);
    const remaining = [];
    for (let i = 0; i < deduped.length; i++) {
      if (!keep.has(i)) remaining.push(i);
    }
    const targetFill = Math.min(MAX_RECORDED_TURNS, Math.max(MIN_RECORDED_TURNS, 28));
    const slotsLeft = Math.max(0, targetFill - keep.size);
    if (slotsLeft > 0 && remaining.length > 0) {
      const step = remaining.length / slotsLeft;
      for (let k = 0; k < slotsLeft && Math.floor(k * step) < remaining.length; k++) {
        keep.add(remaining[Math.floor(k * step)]);
      }
    }
    selected = deduped.filter((_, i) => keep.has(i));
  }

  const phaseRank = { kickoff: 0, outbox_seal: 9 };
  const finalEventRank = (ev) => (ev === 'hitl.requested' ? 0 : ev === 'hitl.resolved' ? 1 : 2);
  selected.sort((a, b) => {
    if (a.startedAtMs !== b.startedAtMs) return a.startedAtMs - b.startedAtMs;
    if (a.endedAtMs !== b.endedAtMs) return a.endedAtMs - b.endedAtMs;
    const ea = finalEventRank(a.eventType);
    const eb = finalEventRank(b.eventType);
    if (ea !== eb) return ea - eb;
    const ra = phaseRank[a.phase] ?? 5;
    const rb = phaseRank[b.phase] ?? 5;
    if (ra !== rb) return ra - rb;
    return a.priority - b.priority;
  });

  const actorSetRaw = new Set();
  for (const c of selected) {
    actorSetRaw.add(c.actorId);
    if (c.targetAgentId) actorSetRaw.add(c.targetAgentId);
    if (c.fromAgentId) actorSetRaw.add(c.fromAgentId);
    if (c.toAgentId) actorSetRaw.add(c.toAgentId);
  }
  const participantAgentIds = AGENT_DISPLAY_ORDER.filter((id) => actorSetRaw.has(id));
  const validActorsSet = new Set(participantAgentIds);

  const roundCounters = {
    dispatchByTarget: new Map(),
    receiptByActor: new Map(),
    auditCount: 0,
    reviseCount: 0,
    teardownCount: 0,
  };

  const turns = [];
  const rawBlocks = [];
  const usedState = {
    traceIndices: new Set(),
    commentIndices: new Set(),
    replyReqIds: new Set(),
  };
  const observedDialogueChannels = new Map();

  for (let idx = 0; idx < selected.length; idx++) {
    const c = selected[idx];
    const seq = idx + 1;
    const blockId = `${spec.threadId}-${String(seq).padStart(2, '0')}`;
    const turnContext = correlateTurnContext(
      c,
      idx,
      selected,
      repoContext,
      itemEvents,
      allToolCalls,
      botIdToAgent,
      usedState,
      glossaryMatcher,
      validReqs,
    );
    const { headline, detail } = buildSprintCaption(
      spec,
      c,
      roundCounters,
      turnContext,
      glossaryMatcher,
    );
    const durationMs = c.endedAtMs - c.startedAtMs;
    const startedAt = new Date(c.startedAtMs).toISOString();
    const endedAt = new Date(c.endedAtMs).toISOString();
    const role = AGENT_META[c.actorId]?.role ?? 'orchestrator';
    const station = c.station ?? stationForSpecialist(c.actorId, c.phase);

    const { logs, logSummary } = buildBlockLogs(
      c,
      spec,
      allToolCalls,
      repoContext,
      itemEvents,
      botIdToAgent,
      turnContext,
      glossaryMatcher,
    );
    const dialogue = buildBlockDialogue(
      c,
      spec,
      validActorsSet,
      turnContext,
      roundCounters,
      glossaryMatcher,
    );
    if (dialogue) {
      for (let lineIdx = 0; lineIdx < dialogue.lines.length; lineIdx++) {
        const ch = dialogue.lines[lineIdx].channel;
        if (ch !== undefined) {
          observedDialogueChannels.set(`${blockId}:${lineIdx}`, ch);
        }
      }
    }

    const turn = {
      turnId: blockId,
      sequence: seq,
      phase: c.phase,
      eventType: c.eventType,
      actorId: c.actorId,
      role,
      station,
      startedAt,
      endedAt,
      durationMs,
      headline,
      detail,
    };
    if (c.targetAgentId) turn.targetAgentId = c.targetAgentId;
    if (c.fromAgentId) turn.fromAgentId = c.fromAgentId;
    if (c.toAgentId) turn.toAgentId = c.toAgentId;
    if (c.verdict) turn.verdict = c.verdict;
    if (c.decision) turn.decision = c.decision;
    if (c.outputKind) turn.outputKind = c.outputKind;
    turns.push(turn);

    const block = {
      blockId,
      threadId: spec.threadId,
      runId: spec.threadId,
      trackAgentId: c.actorId,
      role,
      phase: c.phase,
      eventType: c.eventType,
      startedAt,
      endedAt,
      durationMs,
      laneIndex: 0,
      station,
      headline,
      summary: detail,
      sourceEntryId: blockId,
      ...(durationMs === 0 ? { isMilestone: true } : {}),
      ...(c.targetAgentId ? { targetAgentId: c.targetAgentId } : {}),
      ...(c.fromAgentId ? { fromAgentId: c.fromAgentId } : {}),
      ...(c.toAgentId ? { toAgentId: c.toAgentId } : {}),
      ...(c.verdict ? { verdict: c.verdict } : {}),
      ...(c.decision
        ? { decision: c.decision === 'rejected' ? 'revisions_requested' : 'approved' }
        : {}),
      ...(c.outputKind ? { outputKind: c.outputKind } : {}),
      logs,
      logSummary,
      ...(dialogue ? { dialogue } : {}),
    };
    rawBlocks.push(block);
  }

  const blocks = allocateLanesDeterministic(rawBlocks);
  const causalEdges = buildCausalEdges(blocks, spec);

  return {
    turns,
    blocks,
    causalEdges,
    participantAgentIds,
    rawCandidateCount: deduped.length,
    observedDialogueChannels,
  };
}

function extractSingleSprint(dbs, spec, repoContext, allToolCalls, glossaryMatcher) {
  const gaps = [];
  const biDb = dbs['bot-items.sqlite'];
  const orchDb = dbs['orchestration.db'];
  const asdDb = dbs['agent-session-domain.db'];

  const { sessionToAgent, botIdToAgent } = buildBotSessionMaps(orchDb);
  const { matched: matchedItems, linksByUid } = correlateSprintItems(biDb, spec);
  if (matchedItems.length === 0) {
    gaps.push(`No correlated items found in offline item store for Issue #${spec.issueNumber}`);
    return { seed: null, gaps, diagnostics: { issueNumber: spec.issueNumber, items: 0 } };
  }

  const matchedUids = new Set(matchedItems.map((it) => it.uid));
  const minCreatedMs = Math.min(...matchedItems.map((it) => parseUtcMs(it.created_at) ?? Infinity));
  const maxEndMs = Math.max(
    ...matchedItems.map((it) => parseUtcMs(it.closed_at) ?? parseUtcMs(it.updated_at) ?? 0),
  );
  if (!Number.isFinite(minCreatedMs) || maxEndMs <= 0 || maxEndMs < minCreatedMs) {
    gaps.push(`Invalid item lifecycle bounds for Issue #${spec.issueNumber}`);
    return { seed: null, gaps, diagnostics: { issueNumber: spec.issueNumber, items: matchedItems.length } };
  }

  const uidPlaceholders = matchedItems.map(() => '?').join(',');
  const uidValues = matchedItems.map((it) => it.uid);
  const itemEvents = biDb
    .prepare(
      `SELECT id, item_uid, kind, actor, data, created_at FROM item_events WHERE item_uid IN (${uidPlaceholders}) ORDER BY created_at ASC`,
    )
    .all(...uidValues);

  const linkDispatchIds = new Set();
  for (const uid of matchedUids) {
    for (const l of linksByUid.get(uid) ?? []) {
      if (l.kind === 'dispatch' && l.ref) linkDispatchIds.add(l.ref);
    }
  }

  const allDcs = orchDb
    .prepare(
      'SELECT id, origin_ref, status, creator_orca_session_id, assignee_orca_session_id, dispatched_at, completed_at, for_message_id FROM dispatch_contexts',
    )
    .all();

  const gwOpByDispatch = new Map();
  if (orchDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_group_worker_operations'").get()) {
    for (const row of orchDb.prepare('SELECT dispatch_id, operation_id FROM bot_group_worker_operations').all()) {
      gwOpByDispatch.set(row.dispatch_id, row.operation_id);
    }
  }

  const bgmTurnByOp = new Map();
  const bgmByRoot = new Map();
  if (orchDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_group_messages'").get()) {
    for (const row of orchDb.prepare('SELECT record FROM bot_group_messages').all()) {
      const rec = parseJsonSafe(row.record);
      if (!rec) continue;
      if (rec.rootRequestId || rec.id) {
        bgmByRoot.set(rec.rootRequestId || rec.id, rec);
      }
      for (const turn of rec.turns || []) {
        if (turn.operationId) {
          bgmTurnByOp.set(turn.operationId, { turn, bgm: rec });
        }
      }
    }
  }

  const matchedDcs = [];
  const matchedRoots = new Set();
  for (const dc of allDcs) {
    const originUid = dc.origin_ref?.startsWith('bot-item:') ? dc.origin_ref.slice('bot-item:'.length) : null;
    const isLinked = (originUid && matchedUids.has(originUid)) || linkDispatchIds.has(dc.id);
    if (!isLinked) continue;
    const startMs = parseUtcMs(dc.dispatched_at);
    const endMs = parseUtcMs(dc.completed_at);
    if (startMs === null || endMs === null || endMs < startMs) continue;
    if (startMs < minCreatedMs - 30_000 || endMs > maxEndMs + 180_000) continue;

    const opId = gwOpByDispatch.get(dc.id);
    const turnMatch = opId ? bgmTurnByOp.get(opId) : null;
    if (turnMatch?.bgm?.rootRequestId) matchedRoots.add(turnMatch.bgm.rootRequestId);
    if (turnMatch?.bgm?.id) matchedRoots.add(turnMatch.bgm.id);

    const creatorAgent =
      sessionToAgent.get(normalizeSessionKey(dc.creator_orca_session_id)) ?? 'ara';
    const turnBotAgent = turnMatch?.turn?.botId ? botIdToAgent.get(turnMatch.turn.botId) : null;
    const assigneeAgent =
      turnBotAgent ??
      sessionToAgent.get(normalizeSessionKey(dc.assignee_orca_session_id)) ??
      creatorAgent;

    const explicitDbVerdicts = new Set();
    if (turnMatch?.turn?.verdict) {
      const u = String(turnMatch.turn.verdict).toUpperCase();
      if (u === 'PASS' || u === 'REVISE') explicitDbVerdicts.add(u);
    }

    matchedDcs.push({
      id: dc.id,
      creatorAgent,
      assigneeAgent,
      startMs,
      endMs,
      opId: opId ?? null,
      status: dc.status ?? null,
      explicitDbVerdicts,
    });
  }

  if (matchedDcs.length === 0) {
    gaps.push(`Zero paired completed dispatches correlated for Issue #${spec.issueNumber}`);
  }

  const allReqs = orchDb
    .prepare(
      'SELECT r.message_id, r.root_key, r.from_bot_id, r.to_bot_id, r.purpose, r.record, r.created_at, o.outcome, o.recorded_at FROM bot_requests r LEFT JOIN bot_request_outcomes o ON o.message_id = r.message_id ORDER BY r.created_at ASC',
    )
    .all();

  const validReqs = [];
  for (const req of allReqs) {
    if (req.purpose === 'status') continue;
    const fromAgent = botIdToAgent.get(req.from_bot_id);
    const toAgent = botIdToAgent.get(req.to_bot_id);
    if (!fromAgent || !toAgent) continue;
    const createdMs = parseUtcMs(req.created_at);
    const recordedMs = parseUtcMs(req.recorded_at);
    if (createdMs === null || recordedMs === null || recordedMs < createdMs) continue;

    const rec = parseJsonSafe(req.record);
    const rootId = rec?.group?.rootRequestId || req.root_key;
    const rawBody = `${rec?.request?.subject || ''} ${rec?.request?.body || ''}`;
    const bodyPrs = extractPrNumbersFromText(rawBody);
    if (bodyPrs.some((p) => spec.excludePrNumbers.includes(p))) continue;
    if (/post-issue\s*#?32/i.test(rawBody)) continue;

    const inSprintWindow = createdMs >= minCreatedMs - 30_000 && recordedMs <= maxEndMs + 120_000;
    if (!inSprintWindow) continue;
    void rootId;

    const explicitDbVerdicts = parseExplicitDbVerdicts(rec);
    if (typeof req.outcome === 'string') {
      const upperOut = req.outcome.trim().toUpperCase();
      if (upperOut === 'PASS' || upperOut === 'REVISE') {
        explicitDbVerdicts.add(upperOut);
      }
    }

    const observedChannel = parseObservedDialogueChannel(rec);
    const replyTextRaw = parseObservedBotRequestText(rec);
    const isReplyPurpose = req.purpose === 'reply' || req.purpose === 'ack';

    validReqs.push({
      messageId: req.message_id,
      fromAgent,
      toAgent,
      purpose: req.purpose,
      startMs: createdMs,
      endMs: recordedMs,
      outcome: req.outcome ?? null,
      explicitDbVerdicts,
      observedChannel,
      replyTextRaw,
      isReplyPurpose,
    });
  }

  const primaryChatId = matchedItems.find((it) => it.chat_id)?.chat_id ?? null;
  const araTurns = [];
  if (asdDb && primaryChatId) {
    const rawTurns = asdDb
      .prepare(
        `SELECT a.submitted_at, j.turn_completed_at
         FROM journal_submission_attempts a
         JOIN journal_items j
           ON j.session_id = a.session_id
          AND j.epoch = a.epoch
          AND (j.turn_item_id = a.item_id OR j.opener_item_id = a.item_id)
         WHERE a.session_id = ?
           AND a.current = 1
           AND a.submitted_at IS NOT NULL
           AND j.turn_completed_at IS NOT NULL
         ORDER BY a.submitted_at ASC`,
      )
      .all(primaryChatId);

    for (const row of rawTurns) {
      const startMs = parseUtcMs(row.submitted_at);
      const endMs = parseUtcMs(row.turn_completed_at);
      if (startMs === null || endMs === null || endMs < startMs) continue;
      if (startMs >= minCreatedMs - 30_000 && endMs <= maxEndMs + 180_000) {
        araTurns.push({ startMs, endMs });
      }
    }
  }

  const primaryItem =
    matchedItems.find((it) =>
      (linksByUid.get(it.uid) ?? []).some(
        (l) =>
          l.kind === 'pr' &&
          !hasForeignRepoReference('pr', l.ref) &&
          extractPrNumbersFromText(l.ref).includes(spec.prNumber),
      ),
    ) ?? matchedItems[0];
  const primaryItemEvents = itemEvents.filter((ev) => ev.item_uid === primaryItem.uid);
  const closedMs = parseUtcMs(primaryItem.closed_at) ?? maxEndMs;
  const { gateReqMs, gateEndMs } = classifyGateEvents(primaryItemEvents, closedMs);
  const madeEvent = itemEvents.find((ev) => ev.kind === 'made');
  const firstCommentOrStatus = itemEvents.find(
    (ev) => ev.kind !== 'made' && parseUtcMs(ev.created_at) >= minCreatedMs,
  );

  if (gateReqMs === null && validReqs.length === 0) {
    gaps.push(`Missing Owner Approval Gate signal in item_events for Issue #${spec.issueNumber}`);
  }

  const auditBoundaryMs = gateReqMs ?? maxEndMs;
  const candidates = [];

  // 1. Kickoff (Phase 1)
  const earliestWorkStartMs = Math.min(
    ...validReqs.map((r) => r.startMs),
    ...matchedDcs.map((d) => d.startMs),
    Infinity,
  );
  const firstAraTurn = araTurns[0];
  if (firstAraTurn && firstAraTurn.startMs <= Math.min(minCreatedMs + 120_000, earliestWorkStartMs)) {
    candidates.push({
      phase: 'kickoff',
      eventType: 'run.started',
      actorId: 'ara',
      station: 'command',
      startedAtMs: firstAraTurn.startMs,
      endedAtMs: firstAraTurn.endMs,
      priority: 0,
    });
  } else if (
    madeEvent &&
    firstCommentOrStatus &&
    madeEvent.created_at <= earliestWorkStartMs &&
    firstCommentOrStatus.created_at >= madeEvent.created_at
  ) {
    candidates.push({
      phase: 'kickoff',
      eventType: 'run.started',
      actorId: 'ara',
      station: 'command',
      startedAtMs: madeEvent.created_at,
      endedAtMs: firstCommentOrStatus.created_at,
      priority: 0,
    });
  } else if (Number.isFinite(minCreatedMs) && (validReqs.length > 0 || matchedDcs.length > 0)) {
    const kickEnd = Number.isFinite(earliestWorkStartMs)
      ? Math.max(minCreatedMs, earliestWorkStartMs)
      : minCreatedMs;
    candidates.push({
      phase: 'kickoff',
      eventType: 'run.started',
      actorId: 'ara',
      station: 'command',
      startedAtMs: minCreatedMs,
      endedAtMs: kickEnd,
      priority: 0,
    });
  } else {
    gaps.push(`Missing paired Ara kickoff timing for Issue #${spec.issueNumber}`);
  }

  const leoDcs = matchedDcs.filter((d) => d.assigneeAgent === 'leo' || d.creatorAgent === 'leo');
  const traceQasForCheck = repoContext.traceQaEvents ?? [];
  const sprintOverlapsTraceWindow =
    traceQasForCheck.length > 0 &&
    traceQasForCheck.some(
      (q) => q.tsMs >= minCreatedMs - 6 * 3600_000 && q.tsMs <= maxEndMs + 6 * 3600_000,
    );
  const hasLeoReturnOrDc =
    leoDcs.length > 0 ||
    validReqs.some((r) => r.fromAgent === 'leo') ||
    sprintOverlapsTraceWindow;
  const lastLeoDcStartMs = leoDcs.length > 0 ? leoDcs[leoDcs.length - 1].startMs : -1;

  // 2 & 3. Correlated handoffs & dispatches
  for (let i = 0; i < validReqs.length; i++) {
    const req = validReqs[i];
    if (req.isReplyPurpose) continue;
    const reqOutcome = mapObservedOutcome(req.outcome);
    const sourceMeta = {
      sourceMessageId: req.messageId,
      ...(req.observedChannel ? { sourceChannel: req.observedChannel } : {}),
    };
    const isPostGate = gateEndMs !== null && req.startMs >= gateEndMs;
    if (isPostGate) {
      candidates.push({
        phase: 'teardown',
        eventType: req.fromAgent === 'ara' ? 'task.assigned' : 'dossier.relayed',
        actorId: req.fromAgent,
        targetAgentId: req.toAgent,
        fromAgentId: req.fromAgent,
        toAgentId: req.toAgent,
        station: 'compaction_lounge',
        startedAtMs: req.startMs,
        endedAtMs: req.endMs,
        priority: 3,
        ...sourceMeta,
        ...(reqOutcome ? { sourceOutcome: reqOutcome } : {}),
      });
      continue;
    }

    if (req.fromAgent === 'ara' && req.toAgent !== 'ara') {
      candidates.push({
        phase: 'dispatch',
        eventType: 'task.assigned',
        actorId: 'ara',
        targetAgentId: req.toAgent,
        fromAgentId: 'ara',
        toAgentId: req.toAgent,
        station: 'command',
        startedAtMs: req.startMs,
        endedAtMs: req.endMs,
        priority: 2,
        ...sourceMeta,
        ...(reqOutcome ? { sourceOutcome: reqOutcome } : {}),
      });
      if (req.toAgent === 'leo' && !hasLeoReturnOrDc) {
        candidates.push({
          phase: 'audit',
          eventType: 'qa.completed',
          actorId: 'leo',
          targetAgentId: 'ara',
          fromAgentId: 'leo',
          toAgentId: 'ara',
          outputKind: 'audit_verdict',
          station: 'fuzz_rig',
          startedAtMs: req.startMs,
          endedAtMs: req.endMs,
          priority: 1,
          explicitDbVerdicts: new Set(req.explicitDbVerdicts),
          ...sourceMeta,
          ...(reqOutcome ? { sourceOutcome: reqOutcome } : {}),
        });
      }
    } else if (req.toAgent === 'ara' && req.fromAgent !== 'ara') {
      if (req.fromAgent === 'leo') {
        candidates.push({
          phase: 'audit',
          eventType: 'qa.completed',
          actorId: 'leo',
          targetAgentId: 'ara',
          fromAgentId: 'leo',
          toAgentId: 'ara',
          outputKind: 'audit_verdict',
          station: 'fuzz_rig',
          startedAtMs: req.startMs,
          endedAtMs: req.endMs,
          priority: 1,
          explicitDbVerdicts: new Set(req.explicitDbVerdicts),
          ...sourceMeta,
          ...(reqOutcome ? { sourceOutcome: reqOutcome } : {}),
        });
      } else {
        const typedOutputKind =
          req.fromAgent === 'miro'
            ? 'spec_dossier'
            : req.fromAgent === 'zoe'
              ? 'design_kit'
              : undefined;
        candidates.push({
          phase: 'dossier_receipt',
          eventType: 'dossier.relayed',
          actorId: req.fromAgent,
          targetAgentId: 'ara',
          fromAgentId: req.fromAgent,
          toAgentId: 'ara',
          outputKind: typedOutputKind,
          station: AGENT_META[req.fromAgent]?.defaultStation ?? 'deep_focus',
          startedAtMs: req.startMs,
          endedAtMs: req.endMs,
          priority: 2,
          ...sourceMeta,
          ...(reqOutcome ? { sourceOutcome: reqOutcome } : {}),
        });
      }
    } else {
      candidates.push({
        phase: 'dossier_receipt',
        eventType: 'dossier.relayed',
        actorId: req.fromAgent,
        targetAgentId: req.toAgent,
        fromAgentId: req.fromAgent,
        toAgentId: req.toAgent,
        station: AGENT_META[req.fromAgent]?.defaultStation ?? 'roundtable',
        startedAtMs: req.startMs,
        endedAtMs: req.endMs,
        priority: 2,
        ...sourceMeta,
        ...(reqOutcome ? { sourceOutcome: reqOutcome } : {}),
      });
    }
  }

  for (let i = 0; i < matchedDcs.length; i++) {
    const dc = matchedDcs[i];
    const dcOutcome = mapObservedOutcome(dc.status);
    const actorId = dc.assigneeAgent;
    const isLeo = actorId === 'leo';
    const isPostGate = gateEndMs !== null && dc.startMs >= gateEndMs;
    if (isPostGate) {
      candidates.push({
        phase: 'teardown',
        eventType: 'tool.invoked',
        actorId,
        station: 'compaction_lounge',
        startedAtMs: dc.startMs,
        endedAtMs: dc.endMs,
        priority: 3,
        ...(dcOutcome ? { sourceOutcome: dcOutcome } : {}),
      });
    } else if (isLeo) {
      candidates.push({
        phase: 'audit',
        eventType: 'qa.completed',
        actorId: 'leo',
        targetAgentId: 'ara',
        fromAgentId: 'leo',
        toAgentId: 'ara',
        outputKind: 'audit_verdict',
        station: 'fuzz_rig',
        startedAtMs: dc.startMs,
        endedAtMs: dc.endMs,
        priority: 1,
        explicitDbVerdicts: new Set(dc.explicitDbVerdicts),
        ...(dcOutcome ? { sourceOutcome: dcOutcome } : {}),
      });
    } else {
      // Check if an earlier dispatch fell between an audit REVISE / fallback audit and subsequent work
      const isRevise = leoDcs.length > 1 && dc.startMs > leoDcs[0].startMs && dc.startMs < lastLeoDcStartMs;
      candidates.push({
        phase: isRevise ? 'revise' : 'dossier_receipt',
        eventType: 'tool.invoked',
        actorId,
        ...(actorId !== 'ara' ? { targetAgentId: 'ara' } : {}),
        station: stationForSpecialist(actorId, isRevise ? 'revise' : 'dispatch'),
        startedAtMs: dc.startMs,
        endedAtMs: dc.endMs,
        priority: 2,
        ...(dcOutcome ? { sourceOutcome: dcOutcome } : {}),
      });
    }
  }

  // Merge missing fallback/trace QA events (such as #18 Fallback Auditor REVISE/PASS) if sprint overlaps trace window
  const traceQas = repoContext.traceQaEvents ?? [];
  const sprintOverlapsTrace =
    traceQas.length > 0 &&
    traceQas.some(
      (q) => q.tsMs >= minCreatedMs - 6 * 3600_000 && q.tsMs <= maxEndMs + 6 * 3600_000,
    );
  if (sprintOverlapsTrace) {
    for (const tq of traceQas) {
      const alreadyRepresented = candidates.some(
        (c) =>
          c.phase === 'audit' &&
          tq.tsMs >= c.startedAtMs - 5 * 60_000 &&
          tq.tsMs <= c.endedAtMs + 12 * 60_000,
      );
      if (!alreadyRepresented) {
        const nearbyDc = matchedDcs.find(
          (d) => tq.tsMs >= d.startMs - 5 * 60_000 && tq.tsMs <= d.endMs + 5 * 60_000,
        );
        const startMs = nearbyDc ? nearbyDc.startMs : tq.tsMs;
        const endMs = Math.max(startMs, nearbyDc ? nearbyDc.endMs : tq.tsMs + 45_000);
        candidates.push({
          phase: 'audit',
          eventType: 'qa.completed',
          actorId: 'leo',
          targetAgentId: 'ara',
          fromAgentId: 'leo',
          toAgentId: 'ara',
          outputKind: 'audit_verdict',
          station: 'fuzz_rig',
          startedAtMs: startMs,
          endedAtMs: endMs,
          priority: 1,
          explicitDbVerdicts: new Set(
            tq.verdict === 'PASS' || tq.verdict === 'REVISE' ? [tq.verdict] : [],
          ),
        });
      }
    }
  }

  // Ground all audit verdicts deterministically from explicit trace + DB metadata (zero guesswork!)
  for (const cand of candidates) {
    if (cand.phase === 'audit') {
      cand.verdict = resolveGroundedAuditVerdict(cand, repoContext, minCreatedMs, maxEndMs);
    }
  }

  // Re-tag specialist rework blocks strictly following a grounded REVISE verdict as 'revise'
  const sortedAuditsRevise = candidates
    .filter((c) => c.phase === 'audit' && c.verdict === 'REVISE')
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
  if (sortedAuditsRevise.length > 0) {
    const firstReviseEnd = sortedAuditsRevise[0].endedAtMs;
    for (const c of candidates) {
      if (
        c.phase === 'dossier_receipt' &&
        (c.actorId === 'kai' || c.actorId === 'zoe') &&
        c.startedAtMs >= firstReviseEnd &&
        c.endedAtMs <= (gateReqMs ?? maxEndMs)
      ) {
        c.phase = 'revise';
        c.station = 'fuzz_rig';
      }
    }
  }

  // Incorporate Ara session coordinator turns across middle/post-gate spans
  const postGateAraTurns = [];
  for (let i = 1; i < araTurns.length; i++) {
    const at = araTurns[i];
    if (gateEndMs !== null && at.startMs >= gateEndMs) {
      postGateAraTurns.push(at);
      continue;
    }
    const phase = at.startMs >= auditBoundaryMs ? 'gate' : 'dossier_receipt';
    if (phase === 'dossier_receipt') {
      candidates.push({
        phase: 'dossier_receipt',
        eventType: inferRoleActionKind('ara', 'dossier_receipt', i),
        actorId: 'ara',
        station: 'command',
        startedAtMs: at.startMs,
        endedAtMs: at.endMs,
        priority: 5,
      });
    }
  }

  // Ensure an explicit dispatch exists if Leo/specialist participated via DC
  const hasDispatch = candidates.some((c) => c.phase === 'dispatch' && c.actorId === 'ara');
  if (!hasDispatch && matchedDcs.length > 0) {
    const firstDc = matchedDcs[0];
    candidates.push({
      phase: 'dispatch',
      eventType: 'task.assigned',
      actorId: 'ara',
      targetAgentId: firstDc.assigneeAgent,
      fromAgentId: 'ara',
      toAgentId: firstDc.assigneeAgent,
      station: 'command',
      startedAtMs: Math.min(firstDc.startMs, minCreatedMs),
      endedAtMs: firstDc.startMs,
      priority: 1,
    });
  }

  // 5. Gate Requested (full pending human wait) + Gate Resolved (strict decision-timestamp milestone)
  const realGateStart = gateReqMs ?? Math.max(minCreatedMs, auditBoundaryMs);
  const realGateEnd = Math.max(realGateStart, gateEndMs ?? closedMs);
  if (gateReqMs !== null) {
    const enclosingGateTurn = araTurns
      .filter((t) => t.startMs <= realGateStart && t.endMs >= realGateStart - 120_000)
      .pop();
    const askStart = enclosingGateTurn ? enclosingGateTurn.startMs : realGateStart;
    const gateWaitStart = Math.min(askStart, realGateStart);
    const gateDecisionMs = Math.max(gateWaitStart, realGateEnd);
    candidates.push({
      phase: 'gate',
      eventType: 'hitl.requested',
      actorId: 'ara',
      station: 'command',
      startedAtMs: gateWaitStart,
      endedAtMs: gateDecisionMs,
      priority: 1,
    });
    candidates.push({
      phase: 'gate',
      eventType: 'hitl.resolved',
      actorId: 'ara',
      decision: 'approved',
      station: 'command',
      startedAtMs: gateDecisionMs,
      endedAtMs: gateDecisionMs,
      priority: 1,
      sourceOutcome: 'ok',
    });
  }

  // 6 & 7. Teardown + Outbox Seal
  const prLinkedEv = itemEvents.find(
    (ev) => ev.kind === 'linked' && extractPrNumbersFromText(String(ev.data || '')).includes(spec.prNumber),
  );
  if (postGateAraTurns.length >= 2) {
    for (let i = 0; i < postGateAraTurns.length - 1; i++) {
      candidates.push({
        phase: 'teardown',
        eventType: 'tool.invoked',
        actorId: 'ara',
        station: 'compaction_lounge',
        startedAtMs: postGateAraTurns[i].startMs,
        endedAtMs: postGateAraTurns[i].endMs,
        priority: 2,
      });
    }
    const lastTurn = postGateAraTurns[postGateAraTurns.length - 1];
    candidates.push({
      phase: 'outbox_seal',
      eventType: 'output.archived',
      actorId: 'ara',
      outputKind: spec.outputKind,
      station: 'command',
      startedAtMs: lastTurn.startMs,
      endedAtMs: Math.max(lastTurn.endMs, closedMs),
      priority: 1,
    });
  } else if (postGateAraTurns.length === 1) {
    const onlyPost = postGateAraTurns[0];
    candidates.push({
      phase: 'teardown',
      eventType: 'tool.invoked',
      actorId: 'ara',
      station: 'compaction_lounge',
      startedAtMs: onlyPost.startMs,
      endedAtMs: onlyPost.endMs,
      priority: 2,
    });
    candidates.push({
      phase: 'outbox_seal',
      eventType: 'output.archived',
      actorId: 'ara',
      outputKind: spec.outputKind,
      station: 'command',
      startedAtMs: onlyPost.endMs,
      endedAtMs: Math.max(onlyPost.endMs, closedMs),
      priority: 1,
    });
  } else {
    const postGateItemEvents = itemEvents.filter((ev) => ev.created_at > realGateEnd);
    const maxTeardownMs = Math.max(
      realGateEnd,
      ...candidates.filter((c) => c.phase === 'teardown').map((c) => c.endedAtMs),
    );
    const teardownStart = realGateEnd;
    const teardownEnd = Math.max(
      maxTeardownMs,
      prLinkedEv?.created_at ?? postGateItemEvents[postGateItemEvents.length - 1]?.created_at ?? closedMs,
    );
    candidates.push({
      phase: 'teardown',
      eventType: 'tool.invoked',
      actorId: 'ara',
      station: 'compaction_lounge',
      startedAtMs: teardownStart,
      endedAtMs: Math.min(closedMs, Math.max(teardownStart, teardownEnd)),
      priority: 2,
    });
    const outboxStart = Math.min(closedMs, Math.max(teardownStart, teardownEnd));
    candidates.push({
      phase: 'outbox_seal',
      eventType: 'output.archived',
      actorId: 'ara',
      outputKind: spec.outputKind,
      station: 'command',
      startedAtMs: outboxStart,
      endedAtMs: Math.max(outboxStart, closedMs),
      priority: 1,
    });
  }

  const {
    turns,
    blocks,
    causalEdges,
    participantAgentIds,
    rawCandidateCount,
    observedDialogueChannels,
  } = selectBoundedSpineTurns(
    candidates,
    spec,
    repoContext,
    allToolCalls,
    itemEvents,
    botIdToAgent,
    glossaryMatcher,
    validReqs,
  );

  const seed = {
    threadId: spec.threadId,
    issueNumber: spec.issueNumber,
    prNumber: spec.prNumber,
    squadId: 'factory',
    title: sanitizeHeadlineOrSummary(spec.title, glossaryMatcher, `Issue #${spec.issueNumber}`),
    subtitle: sanitizeHeadlineOrSummary(
      `PR #${spec.prNumber} - ${participantAgentIds.length} Agents (${formatBotListLabel(participantAgentIds)})`,
      glossaryMatcher,
      `PR #${spec.prNumber}`,
    ),
    layoutPreset: 'mega',
    participantAgentIds,
    outputKind: spec.outputKind,
    outputTitle: sanitizeHeadlineOrSummary(spec.outputTitle, glossaryMatcher, `PR #${spec.prNumber} Output`),
    turns,
    blocks,
    causalEdges,
  };
  if (observedDialogueChannels.size > 0) {
    Object.defineProperty(seed, OBSERVED_DIALOGUE_CHANNELS_SYM, {
      value: observedDialogueChannels,
      enumerable: false,
    });
  }

  const spineValidation = validateSprintSeed(seed, glossaryMatcher);
  gaps.push(...spineValidation);

  return {
    seed,
    gaps,
    diagnostics: {
      issueNumber: spec.issueNumber,
      prNumber: spec.prNumber,
      items: matchedItems.length,
      dispatches: matchedDcs.length,
      handoffs: validReqs.length,
      araTurns: araTurns.length,
      rawCandidates: rawCandidateCount,
      selectedTurns: turns.length,
      blocks: blocks.length,
      causalEdges: causalEdges.length,
      specialistEdges: causalEdges.filter(
        (e) => e.fromAgentId !== 'ara' && e.toAgentId !== 'ara',
      ).length,
      auditVerdicts: turns
        .filter((t) => t.eventType === 'qa.completed')
        .map((t) => t.verdict ?? 'UNKNOWN'),
      actors: participantAgentIds,
    },
  };
}

/**
 * @param {unknown} seed
 * @param {import('./lib/glossary-guard.mjs').GlossaryMatcher | null} [glossaryMatcher]
 */
export function validateSprintSeed(seed, glossaryMatcher = null) {
  const gaps = [];
  if (!seed) return ['Missing seed'];
  if (!Array.isArray(seed.turns) || seed.turns.length < MIN_RECORDED_TURNS || seed.turns.length > MAX_RECORDED_TURNS) {
    gaps.push(
      `Turn count ${seed.turns?.length ?? 0} outside [${MIN_RECORDED_TURNS}, ${MAX_RECORDED_TURNS}] for Issue #${seed.issueNumber}`,
    );
  }
  let prevStart = -Infinity;
  const phases = new Set();
  const actors = new Set();
  let hasPassAudit = false;
  let hasGateReq = false;
  let hasGateRes = false;
  let hasOutbox = false;
  let lastGateReqEndMs = null;
  let firstGateResStartMs = null;

  for (const t of seed.turns || []) {
    const s = parseUtcMs(t.startedAt);
    const e = parseUtcMs(t.endedAt);
    if (s === null || e === null) {
      gaps.push(`Unpaired or invalid UTC timestamp on ${t.turnId}`);
      continue;
    }
    if (e < s || t.durationMs !== e - s || t.durationMs < 0) {
      gaps.push(`Invalid duration calculation on ${t.turnId}`);
    }
    if (s < prevStart) {
      gaps.push(`Non-monotonic startedAt timestamp on ${t.turnId}`);
    }
    prevStart = s;
    phases.add(t.phase);
    actors.add(t.actorId);
    if (t.phase === 'audit' && t.verdict === 'PASS') hasPassAudit = true;
    if (t.eventType === 'hitl.requested') {
      hasGateReq = true;
      lastGateReqEndMs = e;
    }
    if (t.eventType === 'hitl.resolved') {
      hasGateRes = true;
      if (firstGateResStartMs === null || s < firstGateResStartMs) {
        firstGateResStartMs = s;
      }
    }
    if (t.eventType === 'output.archived') hasOutbox = true;

    gaps.push(...assertCleanVisibleCopy(t.headline, glossaryMatcher, `${t.turnId}.headline`));
    gaps.push(...assertCleanVisibleCopy(t.detail, glossaryMatcher, `${t.turnId}.detail`));
  }

  if (lastGateReqEndMs !== null && firstGateResStartMs !== null && firstGateResStartMs < lastGateReqEndMs) {
    gaps.push(
      `Backdated hitl.resolved starts before hitl.requested ends for Issue #${seed.issueNumber}`,
    );
  }

  if (seed.turns?.[0]?.phase !== 'kickoff') {
    gaps.push(`Turn #1 is ${seed.turns?.[0]?.phase ?? 'missing'} instead of kickoff for Issue #${seed.issueNumber}`);
  }
  if (seed.turns?.[seed.turns.length - 1]?.phase !== 'outbox_seal') {
    gaps.push(`Final turn is ${seed.turns?.[seed.turns.length - 1]?.phase ?? 'missing'} instead of outbox_seal for Issue #${seed.issueNumber}`);
  }
  if (!phases.has('kickoff')) gaps.push(`Missing kickoff phase for Issue #${seed.issueNumber}`);
  if (!phases.has('dispatch')) gaps.push(`Missing dispatch phase for Issue #${seed.issueNumber}`);
  if (!phases.has('dossier_receipt')) gaps.push(`Missing dossier_receipt phase for Issue #${seed.issueNumber}`);
  if (!hasPassAudit) gaps.push(`Missing PASS audit verdict for Issue #${seed.issueNumber}`);
  if (!hasGateReq || !hasGateRes) gaps.push(`Missing complete Owner Gate pair for Issue #${seed.issueNumber}`);
  if (!phases.has('teardown')) gaps.push(`Missing post-Gate teardown phase for Issue #${seed.issueNumber}`);
  if (!hasOutbox) gaps.push(`Missing outbox_seal output.archived turn for Issue #${seed.issueNumber}`);
  if (!actors.has('ara')) gaps.push(`Missing Ara coordinator anchor for Issue #${seed.issueNumber}`);
  if (!seed.participantAgentIds || seed.participantAgentIds.length < 4) {
    gaps.push(`Insufficient verified participant cast (${seed.participantAgentIds?.length ?? 0}) for Issue #${seed.issueNumber}`);
  }

  // Validate additive DAG blocks, logs, dialogue & causal edges when present
  if (Array.isArray(seed.blocks)) {
    const blockById = new Map();
    const validCast = new Set(seed.participantAgentIds ?? []);
    let blockGateReqEndMs = null;
    let blockGateResStartMs = null;
    for (const blk of seed.blocks) {
      blockById.set(blk.blockId, blk);
      const s = parseUtcMs(blk.startedAt);
      const e = parseUtcMs(blk.endedAt);
      if (s === null || e === null || blk.durationMs !== e - s) {
        gaps.push(`Invalid DAG block interval on ${blk.blockId}`);
      }
      if (blk.eventType === 'hitl.requested' && e !== null) {
        blockGateReqEndMs = e;
      }
      if (blk.eventType === 'hitl.resolved' && s !== null) {
        if (blockGateResStartMs === null || s < blockGateResStartMs) {
          blockGateResStartMs = s;
        }
      }
      if (blk.logCursor !== undefined) {
        gaps.push(`Offline DAG block ${blk.blockId} must omit logCursor`);
      }
      if (Array.isArray(blk.logs)) {
        let prevTs = -Infinity;
        for (let i = 0; i < blk.logs.length; i++) {
          const log = blk.logs[i];
          if (
            log.seq !== i + 1 ||
            log.tsMs < prevTs ||
            (s !== null && log.offsetMs !== log.tsMs - s) ||
            (e !== null && log.tsMs > e)
          ) {
            gaps.push(`Invalid log ordering/offset on ${blk.blockId} seq ${log.seq}`);
          }
          prevTs = log.tsMs;
          gaps.push(...assertCleanVisibleCopy(log.summary, glossaryMatcher, `${blk.blockId}.log[${i}].summary`));
          if (log.targetRef) {
            gaps.push(...assertCleanVisibleCopy(log.targetRef, glossaryMatcher, `${blk.blockId}.log[${i}].targetRef`));
          }
        }
        if (blk.logSummary) {
          const expected = summarizeBlockLogsLocal(blk.logs);
          if (
            blk.logSummary.total !== expected.total ||
            ALL_BLOCK_LOG_KINDS.some((k) => blk.logSummary.countsByKind[k] !== expected.countsByKind[k])
          ) {
            gaps.push(`Mismatched logSummary on ${blk.blockId}`);
          }
        }
      }
      if (blk.dialogue) {
        const observedChannels = seed?.[OBSERVED_DIALOGUE_CHANNELS_SYM] ?? null;
        let prevOffset = -1;
        const lines = blk.dialogue.lines || [];
        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
          const line = lines[lineIdx];
          if (!validCast.has(line.speakerId) || (line.listenerId && !validCast.has(line.listenerId))) {
            gaps.push(`Invalid dialogue actor on ${blk.blockId}`);
          }
          if (line.speakerId !== blk.trackAgentId) {
            const probe = String(line.text ?? '')
              .replace(/\.{3}$/, '')
              .trim()
              .toLowerCase();
            const hasCorroboratingLog =
              probe.length >= 12 &&
              Array.isArray(blk.logs) &&
              blk.logs.some(
                (log) =>
                  log.actorId === line.speakerId &&
                  (log.kind === 'comms' || log.kind === 'verdict') &&
                  (s === null || log.tsMs >= s) &&
                  (e === null || log.tsMs <= e) &&
                  String(log.summary ?? '').toLowerCase().includes(probe),
              );
            if (!hasCorroboratingLog) {
              gaps.push(
                `Uncorroborated second-speaker dialogue line (${line.speakerId}) on ${blk.blockId} lacks matching observed ${line.speakerId} reply log`,
              );
            }
          }
          if (line.channel !== undefined) {
            const isValidEnum = line.channel === 'co_room' || line.channel === 'holo_comms';
            const expectedChannel = observedChannels?.get(`${blk.blockId}:${lineIdx}`);
            if (!isValidEnum) {
              gaps.push(`Invalid dialogue channel "${String(line.channel)}" on ${blk.blockId}`);
            } else if (expectedChannel !== line.channel) {
              gaps.push(
                `Ungrounded dialogue channel "${line.channel}" on ${blk.blockId} lacks explicit observed source channel metadata`,
              );
            }
          }
          if (
            line.offsetRatio < 0 ||
            line.durationRatio < 0 ||
            line.offsetRatio + line.durationRatio > 1 + 1e-9 ||
            line.offsetRatio < prevOffset
          ) {
            gaps.push(`Invalid dialogue timing ratios on ${blk.blockId}`);
          }
          prevOffset = line.offsetRatio;
          gaps.push(...assertCleanVisibleCopy(line.text, glossaryMatcher, `${blk.blockId}.dialogue.text`));
        }
      }
    }

    if (
      blockGateReqEndMs !== null &&
      blockGateResStartMs !== null &&
      blockGateResStartMs < blockGateReqEndMs
    ) {
      gaps.push(
        `Backdated hitl.resolved DAG block starts before hitl.requested ends for Issue #${seed.issueNumber}`,
      );
    }

    if (Array.isArray(seed.causalEdges)) {
      const turnById = new Map((seed.turns ?? []).map((t) => [t.turnId, t]));
      for (const edge of seed.causalEdges) {
        const fb = blockById.get(edge.fromBlockId);
        const tb = blockById.get(edge.toBlockId);
        if (!fb || !tb || fb.blockId === tb.blockId) {
          gaps.push(`Invalid causal edge endpoints on ${edge.edgeId}`);
          continue;
        }
        if (fb.trackAgentId !== edge.fromAgentId || tb.trackAgentId !== edge.toAgentId) {
          gaps.push(`Causal edge actor mismatch on ${edge.edgeId}`);
        }
        if (
          edge.fromAgentId !== 'ara' &&
          edge.toAgentId !== 'ara' &&
          edge.fromAgentId !== edge.toAgentId
        ) {
          const blockRecipient = fb.toAgentId ?? fb.targetAgentId;
          const ft = turnById.get(fb.blockId);
          const turnRecipient = ft ? (ft.toAgentId ?? ft.targetAgentId) : undefined;
          if (blockRecipient !== edge.toAgentId || (ft && turnRecipient !== edge.toAgentId)) {
            gaps.push(
              `Uncorroborated direct specialist causal edge ${edge.edgeId} (${edge.fromAgentId} -> ${edge.toAgentId}) lacks matching specialist recipient metadata on ${fb.blockId}`,
            );
          }
        }
        const fsMs = parseUtcMs(fb.startedAt);
        const tsMs = parseUtcMs(tb.startedAt);
        if (fsMs !== null && tsMs !== null && (tsMs < fsMs || edge.timestampMs < fsMs)) {
          gaps.push(`Backwards-causal edge on ${edge.edgeId}`);
        }
      }
    }
  }

  return gaps;
}

export function scanGeneratedBytes(serializedSource, glossaryMarkdown) {
  const errors = [];
  if (ZERO_EMOJI_VIOLATION_RE.test(serializedSource)) {
    const match = serializedSource.match(ZERO_EMOJI_VIOLATION_RE);
    errors.push(`Zero-emoji violation found: codepoint U+${match?.[0]?.codePointAt(0)?.toString(16).toUpperCase()}`);
  }
  if (CJK_RE.test(serializedSource)) {
    errors.push('Serialized corpus contains CJK codepoint');
  }
  if (glossaryMarkdown) {
    // Allow ONLY exact structured DialogueLine.channel JSON/TS schema property syntax;
    // visible strings are checked separately with zero exceptions via assertCleanVisibleCopy.
    const glossaryScanText = serializedSource
      .replace(/"channel"\s*:\s*"(?:co_room|holo_comms)"/g, '"route_mode": "schema"');
    const matcher = createGlossaryMatcher(glossaryMarkdown);
    const hits = matcher.findMatches(glossaryScanText);
    if (hits.length > 0) {
      errors.push(
        `Glossary _Avoid_ term violation (${hits.length} hit(s)): ${hits
          .slice(0, 5)
          .map((h) => h.term)
          .join(', ')}`,
      );
    }
  }
  if (UUID_RE.test(serializedSource)) {
    errors.push('Serialized corpus contains UUID pattern');
  }
  if (SESSION_TOKEN_RE.test(serializedSource)) {
    errors.push('Serialized corpus contains Orca session/dispatch/item internal token');
  }
  if (HOST_PATH_RE.test(serializedSource)) {
    errors.push('Serialized corpus contains host filesystem path or SQLite filename');
  }
  if (SECRET_OR_URL_RE.test(serializedSource)) {
    errors.push('Serialized corpus contains secret/token/URL/markdown link');
  }
  return errors;
}

export function serializeCorpusModule(seeds) {
  const ids = seeds.map((s) => `'${s.threadId}'`).join(' | ');
  const jsonPayload = JSON.stringify(seeds, null, 2);
  return `// AUTO-GENERATED BY scripts/extract-orca-sprints.mjs FROM ALLOWLISTED OFFLINE CORPUS.
// Static release fixture: zero runtime SQLite reads, zero host paths, zero session logs.

import type {
  AgentId,
  AuditVerdict,
  DagCausalEdge,
  DagTrackBlock,
  OutputKind,
  PresetId,
  RoleId,
  RuntimeEventType,
  StationCapability,
  TeamId,
} from '../types.ts';

export type NasFactoryThreadId = ${ids};

type RecordedFactoryPhase =
  | 'kickoff'
  | 'dispatch'
  | 'dossier_receipt'
  | 'audit'
  | 'revise'
  | 'gate'
  | 'teardown'
  | 'outbox_seal';

interface RecordedFactoryTurn {
  turnId: string;
  sequence: number;
  phase: RecordedFactoryPhase;
  eventType: RuntimeEventType;
  actorId: AgentId;
  targetAgentId?: AgentId;
  fromAgentId?: AgentId;
  toAgentId?: AgentId;
  role: RoleId;
  station: StationCapability | 'command' | 'pitch_board' | 'fuzz_rig' | 'roundtable' | 'deep_focus' | 'compaction_lounge';
  verdict?: AuditVerdict;
  decision?: 'approved' | 'rejected';
  outputKind?: OutputKind;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  headline: string;
  detail: string;
}

export interface RecordedFactoryThreadSeed {
  threadId: NasFactoryThreadId;
  issueNumber: number;
  prNumber: number;
  squadId: Extract<TeamId, 'factory'>;
  title: string;
  subtitle: string;
  layoutPreset: Extract<PresetId, 'mega'>;
  participantAgentIds: readonly AgentId[];
  outputKind: OutputKind;
  outputTitle: string;
  turns: readonly RecordedFactoryTurn[];
  blocks?: readonly DagTrackBlock[];
  causalEdges?: readonly DagCausalEdge[];
}

export const NAS_FACTORY_THREAD_IDS: readonly NasFactoryThreadId[] = [
${seeds.map((s) => `  '${s.threadId}',`).join('\n')}
] as const;

export const NAS_FACTORY_THREAD_SEEDS: readonly RecordedFactoryThreadSeed[] = ${jsonPayload} as const;
`;
}

/**
 * @param {string} sqliteDir
 * @param {string | null} [glossaryMarkdown]
 * @param {{ repoRoot?: string | null; piSessionsDir?: string | null; antigravityBrainDir?: string | null }} [opts]
 */
export async function extractOrcaCorpusFromDir(sqliteDir, glossaryMarkdown = null, opts = {}) {
  let dbs = {};
  try {
    try {
      dbs = await openReadOnlyDatabases(sqliteDir);
    } catch {
      return {
        ok: false,
        gapReports: [
          {
            issueNumber: null,
            threadId: 'corpus-source',
            gaps: ['Required offline SQLite source directory or database unavailable'],
            counts: {},
          },
        ],
        diagnostics: [],
        serialized: null,
      };
    }

    const glossaryMatcher = glossaryMarkdown ? createGlossaryMatcher(glossaryMarkdown) : null;
    const repoRoot = opts.repoRoot === undefined ? DEFAULT_REPO_ROOT : opts.repoRoot;
    const piSessionsDir = opts.piSessionsDir ?? null;
    const antigravityBrainDir = opts.antigravityBrainDir ?? null;
    const { sessionToAgent } = buildBotSessionMaps(dbs['orchestration.db']);
    const piToolCalls = piSessionsDir
      ? loadAllowlistedPiToolCalls(piSessionsDir, glossaryMatcher)
      : [];
    const agToolCalls = antigravityBrainDir
      ? loadAllowlistedAntigravityToolCalls(antigravityBrainDir, sessionToAgent, glossaryMatcher)
      : [];
    const allToolCalls = [...piToolCalls, ...agToolCalls].sort(
      (a, b) => a.tsMs - b.tsMs || a.sourceOrder - b.sourceOrder,
    );

    const seeds = [];
    const diagnostics = [];
    const gapReports = [];

    for (const spec of TARGET_SPRINTS) {
      const repoContext = loadRepoSprintContext(repoRoot, spec);
      const res = extractSingleSprint(dbs, spec, repoContext, allToolCalls, glossaryMatcher);
      diagnostics.push(res.diagnostics);
      if (res.gaps.length > 0 || !res.seed) {
        gapReports.push({
          issueNumber: spec.issueNumber,
          threadId: spec.threadId,
          gaps: res.gaps,
          counts: res.diagnostics,
        });
      } else {
        seeds.push(res.seed);
      }
    }

    if (gapReports.length > 0) {
      return { ok: false, gapReports, diagnostics, serialized: null };
    }

    const serialized = serializeCorpusModule(seeds);
    const scanErrors = scanGeneratedBytes(serialized, glossaryMarkdown);
    if (scanErrors.length > 0) {
      return {
        ok: false,
        gapReports: [{ issueNumber: null, threadId: 'corpus-byte-scan', gaps: scanErrors, counts: {} }],
        diagnostics,
        serialized: null,
      };
    }

    return { ok: true, seeds, diagnostics, serialized, gapReports: [] };
  } finally {
    closeDatabases(dbs);
  }
}

function parseCliArgs(argv) {
  const args = {
    fromHost: false,
    sqliteDir: null,
    piSessionsDir: null,
    antigravityBrainDir: null,
    repoRoot: undefined,
    outPath: null,
    checkOnly: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--from-host') {
      args.fromHost = true;
    } else if (token === '--check') {
      args.checkOnly = true;
    } else if (token === '--sqlite-dir') {
      args.sqliteDir = argv[++i] ?? null;
    } else if (token === '--pi-sessions-dir') {
      args.piSessionsDir = argv[++i] ?? null;
    } else if (token === '--antigravity-brain-dir') {
      args.antigravityBrainDir = argv[++i] ?? null;
    } else if (token === '--repo-root') {
      args.repoRoot = argv[++i] ?? null;
    } else if (token === '--out') {
      args.outPath = argv[++i] ?? null;
    }
  }
  return args;
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.fromHost && args.sqliteDir) {
    throw new Error('Specify either --from-host or --sqlite-dir, not both.');
  }
  const sourceDir = args.fromHost ? ALLOWLISTED_HOST_ORCA_DIR : args.sqliteDir;
  if (!sourceDir) {
    throw new Error('Provide --from-host or --sqlite-dir <dir>.');
  }
  const piDir = args.piSessionsDir ?? (args.fromHost ? ALLOWLISTED_HOST_PI_SESSIONS_DIR : null);
  const agBrainDir =
    args.antigravityBrainDir ?? (args.fromHost ? ALLOWLISTED_HOST_ANTIGRAVITY_BRAIN_DIR : null);
  const glossaryPath = path.join(DEFAULT_REPO_ROOT, 'GLOSSARY.md');
  const glossaryMarkdown = fs.existsSync(glossaryPath) ? fs.readFileSync(glossaryPath, 'utf8') : null;

  const result = await extractOrcaCorpusFromDir(sourceDir, glossaryMarkdown, {
    repoRoot: args.repoRoot,
    piSessionsDir: piDir,
    antigravityBrainDir: agBrainDir,
  });
  if (!result.ok) {
    console.error(
      JSON.stringify(
        { status: 'FAILED_CLOSED', gapReports: result.gapReports, diagnostics: result.diagnostics },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  if (!args.checkOnly) {
    const outFile = path.resolve(
      DEFAULT_REPO_ROOT,
      args.outPath ?? 'apps/studio/src/engine/fixtures/nasFactoryThreads.ts',
    );
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, result.serialized, 'utf8');
  }

  console.log(JSON.stringify({ status: 'PASSED', diagnostics: result.diagnostics }, null, 2));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runCli().catch((err) => {
    console.error(err?.message || String(err));
    process.exit(1);
  });
}
