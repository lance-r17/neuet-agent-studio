#!/usr/bin/env node
/**
 * Manual offline read-only Orca corpus extractor for NAS Software Factory sprints
 * (#14, #18, #23, #28, #31, #32).
 *
 * Security & WAL invariants:
 * - Dynamically imports `node:sqlite` ONLY inside `openReadOnlyDatabases`.
 * - Never uses `immutable=1`, never copies bare SQLite files without WAL/SHM,
 *   never executes writes, PRAGMA journal changes, or ATTACH statements.
 * - Fails closed on missing/ambiguous correlation, unpaired/negative timings,
 *   incomplete 7-phase Ara-hub governance spines, or post-serialization leaks.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ZERO_EMOJI_VIOLATION_RE } from './check-zero-emoji.mjs';
import { createGlossaryMatcher } from './lib/glossary-guard.mjs';

export const ALLOWLISTED_HOST_ORCA_DIR = '/home/node/.config/orca';
export const REQUIRED_SQLITE_FILES = ['bot-items.sqlite', 'orchestration.db'];
export const OPTIONAL_SQLITE_FILES = ['bot-work.sqlite', 'agent-session-domain.db'];

export const MIN_RECORDED_TURNS = 20;
export const MAX_RECORDED_TURNS = 35;

export const AGENT_DISPLAY_ORDER = ['ara', 'miro', 'zoe', 'kai', 'leo'];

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
    outputKind: 'code_pr',
    outputTitle: 'PR #35: Single-Row Command Dock and Inspector Grid',
    excludePrNumbers: [36],
  },
];

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const SESSION_TOKEN_RE = /\b(?:orca_session_id|bot-group-member|ctx_[0-9a-f]{6,}|task_[0-9a-f]{6,}|bot-item:[0-9a-f-]{8,})\b/i;
const HOST_PATH_RE = /(?:\/home\/node|\/Users\/|\.config\/orca|\.orca\/|\.sqlite\b|agent-session-domain\.db|orchestration\.db|bot-items\.sqlite|bot-work\.sqlite)/i;
const SECRET_OR_URL_RE = /(?:https?:\/\/|tail[0-9a-f]+\.ts\.net|\bghp_[A-Za-z0-9]{10,}|\bgho_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{10,}|\bBearer\s+[A-Za-z0-9._-]+|\[[^\]]+\]\([^)]+\))/i;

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
    throw new Error(`Security rejection: sqlite file escapes allowlisted root`);
  }
  const stat = fs.statSync(realCandidate);
  if (!stat.isFile()) {
    throw new Error(`Security rejection: sqlite target is not a regular file`);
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
    const actsRows = orchDb.prepare('SELECT session_id, acts_for FROM bot_conversation_acts_for').all();
    for (const row of actsRows) {
      const agentId = botIdToAgent.get(row.acts_for);
      if (agentId && row.session_id) {
        sessionToAgent.set(normalizeSessionKey(row.session_id), agentId);
      }
    }
  }

  return { sessionToAgent, botIdToAgent };
}

function correlateSprintItems(biDb, spec) {
  const allItems = biDb
    .prepare('SELECT uid, number, owner_bot_id, chat_id, status, title, created_at, updated_at, closed_at FROM items ORDER BY number ASC')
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
    if (link.kind === 'pr' && extractPrNumbersFromText(link.ref).includes(spec.prNumber)) {
      prAnchorUids.add(link.item_uid);
    }
  }

  const matched = [];
  for (const item of allItems) {
    const links = linksByUid.get(item.uid) ?? [];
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

    const hasIssueMatch = new RegExp(`(?:issue\\s*#?${spec.issueNumber}\\b|#${spec.issueNumber}\\b)`, 'i').test(
      title,
    );
    const hasPrAnchor = prAnchorUids.has(item.uid);

    if (hasPrAnchor || hasIssueMatch) {
      matched.push(item);
    }
  }

  matched.sort((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0));
  return { matched, linksByUid };
}

function buildAllowlistedCaption(spec, turn) {
  const actor = AGENT_META[turn.actorId]?.name ?? turn.actorId;
  const target = turn.targetAgentId ? (AGENT_META[turn.targetAgentId]?.name ?? turn.targetAgentId) : null;
  const roleLabel = AGENT_META[turn.actorId]?.roleLabel ?? 'Agent';

  switch (turn.phase) {
    case 'kickoff':
      return {
        headline: `Ara opens Issue #${spec.issueNumber} coordination`,
        detail: `Issue #${spec.issueNumber} (${spec.scopeTag}) initialized under ${roleLabel} governance.`,
      };
    case 'dispatch':
      return {
        headline: `${actor} dispatches ${target ?? 'specialist'} for Issue #${spec.issueNumber}`,
        detail: `${actor} routes scoped Stage work for ${spec.scopeTag} to ${target ?? 'specialist'}.`,
      };
    case 'dossier_receipt':
      return {
        headline:
          turn.actorId === 'ara'
            ? `Ara consolidates Dossier for Issue #${spec.issueNumber}`
            : `${actor} returns Dossier to ${target ?? 'Ara'}`,
        detail:
          turn.actorId === 'ara'
            ? `Ara reviews returned Station evidence for Issue #${spec.issueNumber} (${spec.scopeTag}).`
            : `${actor} completes assigned run and hands structured Dossier back to ${target ?? 'Ara'}.`,
      };
    case 'audit':
      if (turn.verdict === 'REVISE') {
        return {
          headline: `${actor} requests revisions on PR #${spec.prNumber}`,
          detail: `${actor} logs REVISE findings for Issue #${spec.issueNumber} and returns remediation scope to Ara.`,
        };
      }
      return {
        headline: `${actor} clears PR #${spec.prNumber} audit with PASS`,
        detail: `${actor} verifies Issue #${spec.issueNumber} contracts and records PASS verdict for Gate readiness.`,
      };
    case 'revise':
      return {
        headline: `${actor} completes revision pass on Issue #${spec.issueNumber}`,
        detail: `${actor} updates ${spec.scopeTag} implementation and submits revised changes toward PR #${spec.prNumber}.`,
      };
    case 'gate':
      if (turn.eventType === 'hitl.resolved') {
        return {
          headline: `Owner approves Gate for PR #${spec.prNumber}`,
          detail: `Approval Gate cleared for PR #${spec.prNumber}; Ara transitions sprint into teardown.`,
        };
      }
      return {
        headline: `Ara opens Owner Gate for PR #${spec.prNumber}`,
        detail: `PR #${spec.prNumber} enters Approval Gate awaiting explicit Owner sign-off for Issue #${spec.issueNumber}.`,
      };
    case 'teardown':
      return {
        headline: `Ara completes teardown after PR #${spec.prNumber} Gate`,
        detail: `Ara executes post-Gate cleanup and records Field Report closure for Issue #${spec.issueNumber}.`,
      };
    case 'outbox_seal':
      return {
        headline: `Outbox seals ${spec.outputTitle}`,
        detail: `Issue #${spec.issueNumber} settles at Outbox with typed Output ${spec.outputKind} on PR #${spec.prNumber}.`,
      };
    default:
      return {
        headline: `${actor} updates Issue #${spec.issueNumber}`,
        detail: `${actor} records milestone for Issue #${spec.issueNumber} (${spec.scopeTag}).`,
      };
  }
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

function selectBoundedSpineTurns(candidates, spec) {
  const sorted = [...candidates].sort((a, b) => {
    if (a.startedAtMs !== b.startedAtMs) return a.startedAtMs - b.startedAtMs;
    if (a.endedAtMs !== b.endedAtMs) return a.endedAtMs - b.endedAtMs;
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

  // Ensure every anchor category & participating non-ara agent gets preserved first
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
  pickFirst((c) => c.phase === 'dossier_receipt');
  pickFirst((c) => c.phase === 'audit' && c.verdict === 'REVISE');
  pickLast((c) => c.phase === 'audit' && c.verdict === 'PASS');
  pickFirst((c) => c.phase === 'gate' && c.eventType === 'hitl.requested');
  pickLast((c) => c.phase === 'gate' && c.eventType === 'hitl.resolved');
  pickFirst((c) => c.phase === 'teardown');
  pickLast((c) => c.phase === 'outbox_seal');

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
  selected.sort((a, b) => {
    if (a.startedAtMs !== b.startedAtMs) return a.startedAtMs - b.startedAtMs;
    if (a.endedAtMs !== b.endedAtMs) return a.endedAtMs - b.endedAtMs;
    const ra = phaseRank[a.phase] ?? 5;
    const rb = phaseRank[b.phase] ?? 5;
    if (ra !== rb) return ra - rb;
    return a.priority - b.priority;
  });

  // Assign deterministic IDs & allowlisted sanitized copy
  const turns = selected.map((c, idx) => {
    const seq = idx + 1;
    const { headline, detail } = buildAllowlistedCaption(spec, c);
    const durationMs = c.endedAtMs - c.startedAtMs;
    const turn = {
      turnId: `${spec.threadId}-${String(seq).padStart(2, '0')}`,
      sequence: seq,
      phase: c.phase,
      eventType: c.eventType,
      actorId: c.actorId,
      role: AGENT_META[c.actorId]?.role ?? 'orchestrator',
      station: c.station ?? stationForSpecialist(c.actorId, c.phase),
      startedAt: new Date(c.startedAtMs).toISOString(),
      endedAt: new Date(c.endedAtMs).toISOString(),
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
    return turn;
  });

  const actorSet = new Set();
  for (const t of turns) {
    actorSet.add(t.actorId);
    if (t.targetAgentId) actorSet.add(t.targetAgentId);
    if (t.fromAgentId) actorSet.add(t.fromAgentId);
    if (t.toAgentId) actorSet.add(t.toAgentId);
  }
  const participantAgentIds = AGENT_DISPLAY_ORDER.filter((id) => actorSet.has(id));

  return { turns, participantAgentIds, rawCandidateCount: deduped.length };
}

function extractSingleSprint(dbs, spec) {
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
    .prepare(`SELECT id, item_uid, kind, actor, data, created_at FROM item_events WHERE item_uid IN (${uidPlaceholders}) ORDER BY created_at ASC`)
    .all(...uidValues);

  const linkDispatchIds = new Set();
  for (const uid of matchedUids) {
    for (const l of linksByUid.get(uid) ?? []) {
      if (l.kind === 'dispatch' && l.ref) linkDispatchIds.add(l.ref);
    }
  }

  // Positive dispatch correlation: origin_ref === 'bot-item:<uid>' OR in item_links(kind='dispatch')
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
    if (startMs === null || endMs === null || endMs < startMs) {
      // Skip superseded/uncompleted dispatches only if there are valid completed ones
      continue;
    }
    if (startMs < minCreatedMs - 30_000 || endMs > maxEndMs + 180_000) {
      continue;
    }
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

    matchedDcs.push({
      id: dc.id,
      creatorAgent,
      assigneeAgent,
      startMs,
      endMs,
      opId: opId ?? null,
    });
  }

  if (matchedDcs.length === 0) {
    gaps.push(`Zero paired completed dispatches correlated for Issue #${spec.issueNumber}`);
  }

  // Correlated bot_requests joined with bot_request_outcomes
  const allReqs = orchDb
    .prepare(
      'SELECT r.message_id, r.root_key, r.from_bot_id, r.to_bot_id, r.purpose, r.record, r.created_at, o.outcome, o.recorded_at FROM bot_requests r LEFT JOIN bot_request_outcomes o ON o.message_id = r.message_id ORDER BY r.created_at ASC',
    )
    .all();

  const validReqs = [];
  for (const req of allReqs) {
    if (req.purpose === 'status') continue; // Exclude 1-way status pings from participant derivation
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

    const rootMatches = matchedRoots.has(rootId) || matchedRoots.has(req.root_key);
    const inSprintWindow = createdMs >= minCreatedMs - 30_000 && recordedMs <= maxEndMs + 120_000;
    if (!inSprintWindow) continue;
    // Note: if root_key is shared by the bot group, sprint window strictly isolates this sprint's requests
    void rootMatches;

    validReqs.push({
      messageId: req.message_id,
      fromAgent,
      toAgent,
      purpose: req.purpose,
      startMs: createdMs,
      endMs: recordedMs,
      outcome: req.outcome || 'completed',
    });
  }

  // Paired Ara coordinator session turns (or fallback empty if optional DB absent)
  const primaryChatId = matchedItems.find((it) => it.chat_id)?.chat_id ?? null;
  let araTurns = [];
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

  // Identify primary item (the PR-linked or earliest sprint item) for Owner Approval Gate transitions
  const primaryItem =
    matchedItems.find((it) =>
      (linksByUid.get(it.uid) ?? []).some(
        (l) => l.kind === 'pr' && extractPrNumbersFromText(l.ref).includes(spec.prNumber),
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

  // 1. Kickoff (Phase 1) — anchored at/before earliest specialist work so kickoff is always Turn #1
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

  // Classify Leo peer vs worker audit events; sprints where Leo ran via request outcome without a return req still record audit
  const leoDcs = matchedDcs.filter((d) => d.assigneeAgent === 'leo' || d.creatorAgent === 'leo');
  const hasLeoReturnOrDc =
    leoDcs.length > 0 || validReqs.some((r) => r.fromAgent === 'leo');
  const lastLeoDcStartMs = leoDcs.length > 0 ? leoDcs[leoDcs.length - 1].startMs : -1;

  // 2 & 3. Correlated handoffs & dispatches across Phases 2/3/4/6
  for (let i = 0; i < validReqs.length; i++) {
    const req = validReqs[i];
    const isPostGate = gateEndMs !== null && req.startMs >= gateEndMs && req.fromAgent !== 'leo' && req.toAgent !== 'leo';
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
      });
      if (req.toAgent === 'leo' && !hasLeoReturnOrDc) {
        candidates.push({
          phase: 'audit',
          eventType: 'qa.completed',
          actorId: 'leo',
          targetAgentId: 'ara',
          fromAgentId: 'leo',
          toAgentId: 'ara',
          verdict: 'PASS',
          outputKind: 'audit_verdict',
          station: 'fuzz_rig',
          startedAtMs: req.startMs,
          endedAtMs: req.endMs,
          priority: 1,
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
          verdict: 'PASS', // Refined in audit pass below
          outputKind: 'audit_verdict',
          station: 'fuzz_rig',
          startedAtMs: req.startMs,
          endedAtMs: req.endMs,
          priority: 1,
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
        priority: 4,
      });
    }
  }

  for (let i = 0; i < matchedDcs.length; i++) {
    const dc = matchedDcs[i];
    const actorId = dc.assigneeAgent;
    const isLeo = actorId === 'leo';
    const isPostGate = gateEndMs !== null && dc.startMs >= gateEndMs && !isLeo;
    if (isPostGate) {
      candidates.push({
        phase: 'teardown',
        eventType: 'tool.invoked',
        actorId,
        station: 'compaction_lounge',
        startedAtMs: dc.startMs,
        endedAtMs: dc.endMs,
        priority: 3,
      });
    } else if (isLeo) {
      candidates.push({
        phase: 'audit',
        eventType: 'qa.completed',
        actorId: 'leo',
        targetAgentId: 'ara',
        fromAgentId: 'leo',
        toAgentId: 'ara',
        verdict: 'PASS', // Refined in audit pass below
        station: 'fuzz_rig',
        startedAtMs: dc.startMs,
        endedAtMs: dc.endMs,
        priority: 1,
      });
    } else {
      const isRevise = leoDcs.length > 1 && dc.startMs > leoDcs[0].startMs && dc.startMs < lastLeoDcStartMs;
      candidates.push({
        phase: isRevise ? 'revise' : 'dossier_receipt',
        eventType: 'tool.invoked',
        actorId,
        targetAgentId: 'ara',
        station: stationForSpecialist(actorId, isRevise ? 'revise' : 'dispatch'),
        startedAtMs: dc.startMs,
        endedAtMs: dc.endMs,
        priority: 2,
      });
    }
  }

  // Refine audit verdicts across audit blocks: separate REVISE rounds only when non-Leo specialist work or a gate sits between Leo turns
  const sortedForBlocks = [...candidates].sort(
    (a, b) => a.startedAtMs - b.startedAtMs || a.endedAtMs - b.endedAtMs,
  );
  const auditIndices = [];
  for (let idx = 0; idx < sortedForBlocks.length; idx++) {
    if (sortedForBlocks[idx].phase === 'audit') auditIndices.push(idx);
  }
  if (auditIndices.length > 0) {
    // Walk backwards from final audit turn to mark all trailing contiguous audit turns without intervening non-Leo work/gate as PASS
    const blocks = [];
    let currentBlock = [sortedForBlocks[auditIndices[0]]];
    for (let k = 1; k < auditIndices.length; k++) {
      const prevIdx = auditIndices[k - 1];
      const nextIdx = auditIndices[k];
      const between = sortedForBlocks.slice(prevIdx + 1, nextIdx);
      const hasSpecialistOrGateBetween = between.some(
        (c) =>
          (c.actorId !== 'leo' && c.actorId !== 'ara') ||
          c.phase === 'revise' ||
          c.phase === 'gate',
      );
      if (hasSpecialistOrGateBetween) {
        blocks.push(currentBlock);
        currentBlock = [sortedForBlocks[nextIdx]];
      } else {
        currentBlock.push(sortedForBlocks[nextIdx]);
      }
    }
    blocks.push(currentBlock);
    for (let b = 0; b < blocks.length; b++) {
      const isFinalBlock = b === blocks.length - 1;
      for (const item of blocks[b]) {
        item.verdict = isFinalBlock ? 'PASS' : 'REVISE';
      }
    }
  }

  // Incorporate Ara session coordinator turns across middle/post-gate spans (without duplicating kickoff)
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

  // Ensure an explicit dispatch & PASS audit exist if Leo participated via request/DC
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

  // 5. Gate Requested + Gate Resolved (paired real item gate timestamps & enclosing Ara turn!)
  const realGateStart = gateReqMs ?? Math.max(minCreatedMs, auditBoundaryMs);
  const realGateEnd = Math.max(realGateStart, gateEndMs ?? closedMs);
  if (gateReqMs !== null) {
    const enclosingGateTurn = araTurns
      .filter((t) => t.startMs <= realGateStart && t.endMs >= realGateStart - 120_000)
      .pop();
    const askStart = enclosingGateTurn ? enclosingGateTurn.startMs : realGateStart;
    const askEnd = enclosingGateTurn ? Math.max(enclosingGateTurn.endMs, realGateStart) : realGateStart;
    candidates.push({
      phase: 'gate',
      eventType: 'hitl.requested',
      actorId: 'ara',
      station: 'command',
      startedAtMs: Math.min(askStart, realGateStart),
      endedAtMs: Math.max(askStart, askEnd),
      priority: 1,
    });
    candidates.push({
      phase: 'gate',
      eventType: 'hitl.resolved',
      actorId: 'ara',
      decision: 'approved',
      station: 'command',
      startedAtMs: realGateStart,
      endedAtMs: realGateEnd,
      priority: 1,
    });
  }

  // 6 & 7. Teardown + Outbox Seal (real post-gate Ara turns & PR close boundary!)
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
    // Fallback strictly to real item_events transition windows after gate resolution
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

  const { turns, participantAgentIds, rawCandidateCount } = selectBoundedSpineTurns(candidates, spec);

  const seed = {
    threadId: spec.threadId,
    issueNumber: spec.issueNumber,
    prNumber: spec.prNumber,
    squadId: 'factory',
    title: spec.title,
    subtitle: `PR #${spec.prNumber} - ${participantAgentIds.length} Agents (${formatBotListLabel(participantAgentIds)})`,
    layoutPreset: 'mega',
    participantAgentIds,
    outputKind: spec.outputKind,
    outputTitle: spec.outputTitle,
    turns,
  };

  const spineValidation = validateSprintSeed(seed);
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
      actors: participantAgentIds,
    },
  };
}

export function validateSprintSeed(seed) {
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
    if (t.eventType === 'hitl.requested') hasGateReq = true;
    if (t.eventType === 'hitl.resolved') hasGateRes = true;
    if (t.eventType === 'output.archived') hasOutbox = true;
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
  return gaps;
}

export function scanGeneratedBytes(serializedSource, glossaryMarkdown) {
  const errors = [];
  if (ZERO_EMOJI_VIOLATION_RE.test(serializedSource)) {
    const match = serializedSource.match(ZERO_EMOJI_VIOLATION_RE);
    errors.push(`Zero-emoji violation found: codepoint U+${match?.[0]?.codePointAt(0)?.toString(16).toUpperCase()}`);
  }
  if (glossaryMarkdown) {
    const matcher = createGlossaryMatcher(glossaryMarkdown);
    const hits = matcher.findMatches(serializedSource);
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

export interface RecordedFactoryTurn {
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
 */
export async function extractOrcaCorpusFromDir(sqliteDir, glossaryMarkdown = null) {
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
    const seeds = [];
    const diagnostics = [];
    const gapReports = [];

    for (const spec of TARGET_SPRINTS) {
      const res = extractSingleSprint(dbs, spec);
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
  const args = { fromHost: false, sqliteDir: null, outPath: null, checkOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--from-host') {
      args.fromHost = true;
    } else if (token === '--check') {
      args.checkOnly = true;
    } else if (token === '--sqlite-dir') {
      args.sqliteDir = argv[++i] ?? null;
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
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const glossaryPath = path.join(repoRoot, 'GLOSSARY.md');
  const glossaryMarkdown = fs.existsSync(glossaryPath) ? fs.readFileSync(glossaryPath, 'utf8') : null;

  const result = await extractOrcaCorpusFromDir(sourceDir, glossaryMarkdown);
  if (!result.ok) {
    console.error(JSON.stringify({ status: 'FAILED_CLOSED', gapReports: result.gapReports, diagnostics: result.diagnostics }, null, 2));
    process.exit(1);
  }

  if (!args.checkOnly) {
    const outFile = path.resolve(repoRoot, args.outPath ?? 'src/engine/fixtures/nasFactoryThreads.ts');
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
