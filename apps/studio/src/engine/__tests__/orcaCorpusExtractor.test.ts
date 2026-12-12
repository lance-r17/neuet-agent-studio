import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_BLOCK_LOG_KINDS,
  KNOWN_BOT_IDS,
  MIN_RECORDED_TURNS,
  MAX_RECORDED_TURNS,
  TARGET_SPRINTS,
  assertCleanVisibleCopy,
  extractOrcaCorpusFromDir,
  scanGeneratedBytes,
  validateSprintSeed,
} from '../../../../../scripts/extract-orca-sprints.mjs';
import { createGlossaryMatcher } from '../../../../../scripts/lib/glossary-guard.mjs';
import {
  NAS_FACTORY_THREAD_IDS,
  NAS_FACTORY_THREAD_SEEDS,
} from '../fixtures/nasFactoryThreads';

const ITEMS_DB_FILENAME = ['bot-items', 'sqlite'].join('.');
const ORCH_DB_FILENAME = ['orchestration', 'db'].join('.');
const SQLITE_SPECIFIER = ['node', 'sqlite'].join(':');
const SAMPLE_HOST_ROOT = ['', 'home', 'node'].join('/');
const SAMPLE_HOST_CONFIG = ['.config', 'orca'].join('/');
const SAMPLE_PI_DIR = ['.', 'pi', 'sessions'].join('/');
const SAMPLE_BRAIN_ROOT = ['.', 'gemini'].join('') + '/' + ['antigravity', 'cli'].join('-') + '/brain';
const SAMPLE_SYS_LOG_REL = ['.system_generated', 'logs', 'transcript.jsonl'].join('/');
const SYNTHETIC_CONV_UUID = ['11112222', '3333', '4444', '5555', '666677778888'].join('-');
const SYNTHETIC_SESS_KEY = ['sess', 'kai'].join('-');
const SYNTHETIC_ORCA_PREFIX = ['orca', 'session', 'id'].join('_');

interface SqliteStatement {
  run: (...params: unknown[]) => void;
}

interface SqliteDb {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

const TEMP_DIRS: string[] = [];

async function openTempSqlite(dbPath: string): Promise<SqliteDb> {
  const sqliteMod = (await import(/* @vite-ignore */ (SQLITE_SPECIFIER as string))) as {
    DatabaseSync: new (filePath: string) => SqliteDb;
  };
  return new sqliteMod.DatabaseSync(dbPath);
}

async function buildSyntheticOrcaDir(opts: {
  includeIssueNumbers?: number[];
  omitGateForIssue?: number;
  omitFirstAuditVerdictForIssue?: number;
  conflictFirstAuditVerdictForIssue?: number;
  nullOutcomeForMiroHandoffIssue?: number;
  directSpecialistHandoffForIssue?: { issueNumber: number; from: 'zoe'; to: 'kai' };
  snakeCaseGateForIssue?: number;
  commentForIssue?: { issueNumber: number; offset: number; text: string };
  recipientReplyForIssue?: {
    issueNumber: number;
    from: 'miro' | 'kai' | 'ara';
    to: 'ara' | 'leo';
    offset: number;
    dur: number;
    replyText: string;
    purpose?: string;
    channel?: 'co_room' | 'holo_comms';
  };
  ownerCommentForIssue?: { issueNumber: number; offset: number; text: string };
} = {}): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-extractor-test-'));
  TEMP_DIRS.push(dir);

  const botIdsByAgent = new Map<string, string>();
  for (const [botId, agentId] of KNOWN_BOT_IDS.entries()) {
    botIdsByAgent.set(agentId, botId);
  }

  const biDb = await openTempSqlite(path.join(dir, ITEMS_DB_FILENAME));
  const orchDb = await openTempSqlite(path.join(dir, ORCH_DB_FILENAME));

  try {
    biDb.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE items (
        uid TEXT PRIMARY KEY,
        number INTEGER,
        owner_bot_id TEXT,
        chat_id TEXT,
        status TEXT,
        title TEXT,
        created_at INTEGER,
        updated_at INTEGER,
        closed_at INTEGER
      );
      CREATE TABLE item_links (
        item_uid TEXT,
        kind TEXT,
        ref TEXT
      );
      CREATE TABLE item_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_uid TEXT,
        kind TEXT,
        actor TEXT,
        data TEXT,
        created_at INTEGER
      );
    `);

    orchDb.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE bot_groups (record TEXT);
      CREATE TABLE bot_conversation_acts_for (session_id TEXT, acts_for TEXT);
      CREATE TABLE dispatch_contexts (
        id TEXT PRIMARY KEY,
        origin_ref TEXT,
        status TEXT,
        creator_orca_session_id TEXT,
        assignee_orca_session_id TEXT,
        dispatched_at TEXT,
        completed_at TEXT,
        for_message_id TEXT
      );
      CREATE TABLE bot_group_worker_operations (dispatch_id TEXT, operation_id TEXT);
      CREATE TABLE bot_group_messages (record TEXT);
      CREATE TABLE bot_requests (
        message_id TEXT PRIMARY KEY,
        root_key TEXT,
        from_bot_id TEXT,
        to_bot_id TEXT,
        purpose TEXT,
        record TEXT,
        created_at TEXT
      );
      CREATE TABLE bot_request_outcomes (
        message_id TEXT PRIMARY KEY,
        outcome TEXT,
        recorded_at TEXT
      );
    `);

    const groupRecord = {
      members: [
        { botId: botIdsByAgent.get('ara'), sessionId: 'sess-ara' },
        { botId: botIdsByAgent.get('miro'), sessionId: 'sess-miro' },
        { botId: botIdsByAgent.get('zoe'), sessionId: 'sess-zoe' },
        { botId: botIdsByAgent.get('kai'), sessionId: 'sess-kai' },
        { botId: botIdsByAgent.get('leo'), sessionId: 'sess-leo' },
      ],
    };
    orchDb.prepare('INSERT INTO bot_groups (record) VALUES (?)').run(JSON.stringify(groupRecord));

    const includeSet = new Set(
      opts.includeIssueNumbers ?? TARGET_SPRINTS.map((s: { issueNumber: number }) => s.issueNumber),
    );

    const insItem = biDb.prepare(
      'INSERT INTO items (uid, number, owner_bot_id, chat_id, status, title, created_at, updated_at, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insLink = biDb.prepare('INSERT INTO item_links (item_uid, kind, ref) VALUES (?, ?, ?)');
    const insEv = biDb.prepare(
      'INSERT INTO item_events (item_uid, kind, actor, data, created_at) VALUES (?, ?, ?, ?, ?)',
    );
    const insDc = orchDb.prepare(
      'INSERT INTO dispatch_contexts (id, origin_ref, status, creator_orca_session_id, assignee_orca_session_id, dispatched_at, completed_at, for_message_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insReq = orchDb.prepare(
      'INSERT INTO bot_requests (message_id, root_key, from_bot_id, to_bot_id, purpose, record, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const insOut = orchDb.prepare(
      'INSERT INTO bot_request_outcomes (message_id, outcome, recorded_at) VALUES (?, ?, ?)',
    );

    TARGET_SPRINTS.forEach((spec: { issueNumber: number; prNumber: number }, idx: number) => {
      if (!includeSet.has(spec.issueNumber)) return;

      const t0 = Date.UTC(2026, 3, 1 + idx, 10, 0, 0);
      const itemUid = `item-uid-${spec.issueNumber}`;
      const araBot = botIdsByAgent.get('ara')!;
      const miroBot = botIdsByAgent.get('miro')!;
      const zoeBot = botIdsByAgent.get('zoe')!;
      const kaiBot = botIdsByAgent.get('kai')!;
      const leoBot = botIdsByAgent.get('leo')!;

      const closeMs = t0 + 30 * 60_000;
      insItem.run(
        itemUid,
        100 + idx,
        araBot,
        'chat-factory',
        'done',
        `Issue #${spec.issueNumber} synthetic sprint`,
        t0,
        closeMs,
        closeMs,
      );
      insLink.run(itemUid, 'pr', `PR #${spec.prNumber}`);
      insEv.run(itemUid, 'made', araBot, '{}', t0);
      insEv.run(itemUid, 'comment', araBot, '{}', t0 + 5_000);

      const dispatches: Array<{ suffix: string; from: string; to: string; startOffset: number; dur: number }> = [
        { suffix: 'miro', from: 'ara', to: 'miro', startOffset: 20_000, dur: 90_000 },
        { suffix: 'kai-1', from: 'ara', to: 'kai', startOffset: 150_000, dur: 180_000 },
        { suffix: 'leo-rev', from: 'ara', to: 'leo', startOffset: 380_000, dur: 120_000 },
        { suffix: 'kai-2', from: 'ara', to: 'kai', startOffset: 540_000, dur: 160_000 },
        { suffix: 'leo-pass', from: 'ara', to: 'leo', startOffset: 740_000, dur: 120_000 },
        { suffix: 'teardown', from: 'ara', to: 'kai', startOffset: 1_500_000, dur: 45_000 },
      ];
      if ([14, 18, 31].includes(spec.issueNumber)) {
        dispatches.splice(1, 0, {
          suffix: 'zoe',
          from: 'ara',
          to: 'zoe',
          startOffset: 120_000,
          dur: 60_000,
        });
      }

      for (const dc of dispatches) {
        insDc.run(
          `dc-${spec.issueNumber}-${dc.suffix}`,
          `bot-item:${itemUid}`,
          'completed',
          `sess-${dc.from}`,
          `sess-${dc.to}`,
          new Date(t0 + dc.startOffset).toISOString(),
          new Date(t0 + dc.startOffset + dc.dur).toISOString(),
          null,
        );
      }

      const handoffPairs: Array<{
        from: string;
        to: string;
        offset: number;
        dur: number;
        recordExtras?: Record<string, unknown>;
      }> = [
        { from: araBot, to: miroBot, offset: 15_000, dur: 25_000 },
        { from: miroBot, to: araBot, offset: 112_000, dur: 12_000 },
        { from: araBot, to: kaiBot, offset: 145_000, dur: 20_000 },
        { from: kaiBot, to: araBot, offset: 340_000, dur: 15_000 },
        { from: araBot, to: leoBot, offset: 375_000, dur: 15_000 },
        {
          from: leoBot,
          to: araBot,
          offset: 510_000,
          dur: 10_000,
          recordExtras:
            opts.conflictFirstAuditVerdictForIssue === spec.issueNumber
              ? { verdict: 'PASS', qaVerdict: 'REVISE' }
              : opts.omitFirstAuditVerdictForIssue === spec.issueNumber
                ? {}
                : { verdict: 'REVISE' },
        },
        { from: araBot, to: kaiBot, offset: 535_000, dur: 15_000 },
        { from: kaiBot, to: araBot, offset: 710_000, dur: 15_000 },
        { from: araBot, to: leoBot, offset: 735_000, dur: 15_000 },
        {
          from: leoBot,
          to: araBot,
          offset: 870_000,
          dur: 10_000,
          recordExtras: { verdict: 'PASS' },
        },
        { from: araBot, to: miroBot, offset: 900_000, dur: 15_000 },
        { from: miroBot, to: araBot, offset: 930_000, dur: 10_000 },
        { from: araBot, to: kaiBot, offset: 960_000, dur: 15_000 },
        { from: kaiBot, to: araBot, offset: 990_000, dur: 10_000 },
        { from: araBot, to: kaiBot, offset: 1_560_000, dur: 15_000 },
        { from: kaiBot, to: araBot, offset: 1_600_000, dur: 10_000 },
        { from: araBot, to: miroBot, offset: 1_650_000, dur: 15_000 },
        { from: miroBot, to: araBot, offset: 1_700_000, dur: 10_000 },
      ];
      if ([14, 18, 31].includes(spec.issueNumber)) {
        handoffPairs.push(
          { from: araBot, to: zoeBot, offset: 118_000, dur: 10_000 },
          { from: zoeBot, to: araBot, offset: 185_000, dur: 10_000 },
        );
      }
      if (opts.directSpecialistHandoffForIssue?.issueNumber === spec.issueNumber) {
        handoffPairs.push({
          from: zoeBot,
          to: kaiBot,
          offset: 188_000,
          dur: 10_000,
        });
      }

      handoffPairs.forEach((pair, reqIdx) => {
        const msgId = `msg-${spec.issueNumber}-${reqIdx}`;
        insReq.run(
          msgId,
          `root-${spec.issueNumber}`,
          pair.from,
          pair.to,
          'Output',
          JSON.stringify({ summary: 'Synthetic allowlisted step', ...(pair.recordExtras ?? {}) }),
          new Date(t0 + pair.offset).toISOString(),
        );
        const outcomeVal =
          opts.nullOutcomeForMiroHandoffIssue === spec.issueNumber && pair.from === miroBot
            ? null
            : 'ok';
        insOut.run(msgId, outcomeVal, new Date(t0 + pair.offset + pair.dur).toISOString());
      });

      if (opts.omitGateForIssue !== spec.issueNumber) {
        const gateStatus =
          opts.snakeCaseGateForIssue === spec.issueNumber ? 'needs_you' : 'needs-you';
        insEv.run(
          itemUid,
          'status',
          araBot,
          JSON.stringify({ from: 'working', to: gateStatus }),
          t0 + 1_100_000,
        );
        insEv.run(
          itemUid,
          'status',
          'owner',
          JSON.stringify({ from: gateStatus, to: 'done' }),
          t0 + 1_450_000,
        );
      }

      if (opts.commentForIssue?.issueNumber === spec.issueNumber) {
        insEv.run(
          itemUid,
          'commented',
          kaiBot,
          JSON.stringify({ text: opts.commentForIssue.text }),
          t0 + opts.commentForIssue.offset,
        );
      }

      if (opts.ownerCommentForIssue?.issueNumber === spec.issueNumber) {
        insEv.run(
          itemUid,
          'commented',
          JSON.stringify({ kind: 'owner', device: 'test-device' }),
          JSON.stringify({ text: opts.ownerCommentForIssue.text }),
          t0 + opts.ownerCommentForIssue.offset,
        );
      }

      if (opts.recipientReplyForIssue?.issueNumber === spec.issueNumber) {
        const rep = opts.recipientReplyForIssue;
        const msgId = `msg-${spec.issueNumber}-reply`;
        insReq.run(
          msgId,
          `root-${spec.issueNumber}`,
          botIdsByAgent.get(rep.from)!,
          botIdsByAgent.get(rep.to)!,
          rep.purpose ?? 'reply',
          JSON.stringify({
            replyText: rep.replyText,
            ...(rep.channel ? { channel: rep.channel } : {}),
          }),
          new Date(t0 + rep.offset).toISOString(),
        );
        insOut.run(msgId, 'ok', new Date(t0 + rep.offset + rep.dur).toISOString());
      }

      insEv.run(
        itemUid,
        'linked',
        araBot,
        JSON.stringify({ ref: `PR #${spec.prNumber}` }),
        closeMs - 5_000,
      );
    });
  } finally {
    // Intentionally leave WAL mode active without truncate so tests exercise WAL-aware readOnly opens
    biDb.close();
    orchDb.close();
  }

  return dir;
}

afterEach(() => {
  while (TEMP_DIRS.length > 0) {
    const dir = TEMP_DIRS.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('C5: Offline Read-Only Orca Corpus Extractor & Sanitized Factory Corpus', () => {
  it('extracts deterministic Ara-anchored seeds from synthetic WAL SQLite DBs without writing source files', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir();

    const mtimeBefore = fs.statSync(path.join(dir, ITEMS_DB_FILENAME)).mtimeMs;
    const run1 = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, { repoRoot: null });
    const run2 = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, { repoRoot: null });
    const mtimeAfter = fs.statSync(path.join(dir, ITEMS_DB_FILENAME)).mtimeMs;

    expect(run1.gapReports).toEqual([]);
    expect(run1.ok).toBe(true);
    expect(run1.seeds).toHaveLength(6);
    expect(run1.serialized).toBeTruthy();
    expect(run2.serialized).toBe(run1.serialized);
    expect(mtimeAfter).toBe(mtimeBefore);

    for (const seed of run1.seeds ?? []) {
      expect(validateSprintSeed(seed)).toEqual([]);
      expect(seed.turns[0].actorId).toBe('ara');
      expect(seed.turns[0].phase).toBe('kickoff');
      expect(seed.turns[seed.turns.length - 1].phase).toBe('outbox_seal');
      expect(seed.turns.length).toBeGreaterThanOrEqual(MIN_RECORDED_TURNS);
      expect(seed.turns.length).toBeLessThanOrEqual(MAX_RECORDED_TURNS);
      expect(seed.blocks).toHaveLength(seed.turns.length);
      expect(seed.causalEdges?.length).toBeGreaterThan(0);
    }
  });

  it('leaves unknown or conflicting audit verdicts undefined without defaulting to PASS', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir({
      omitFirstAuditVerdictForIssue: 14,
      conflictFirstAuditVerdictForIssue: 18,
    });

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, { repoRoot: null });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;
    const byId = Object.fromEntries(
      seedsList.map((s) => [s.threadId, s]),
    ) as Record<string, (typeof NAS_FACTORY_THREAD_SEEDS)[number]>;

    const audits14 = (byId['factory-14'].blocks ?? []).filter(
      (b) => b.eventType === 'qa.completed',
    );
    expect(audits14.length).toBeGreaterThanOrEqual(2);
    expect(audits14[0].verdict).toBeUndefined();
    expect(audits14[audits14.length - 1].verdict).toBe('PASS');

    const audits18 = (byId['factory-18'].blocks ?? []).filter(
      (b) => b.eventType === 'qa.completed',
    );
    expect(audits18.length).toBeGreaterThanOrEqual(2);
    expect(audits18[0].verdict).toBeUndefined();
    expect(audits18[audits18.length - 1].verdict).toBe('PASS');
  });

  it('fails closed when a sprint is missing, an Ara spine phase is missing, or source DBs are absent', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const missingDir = path.join(os.tmpdir(), 'nas-extractor-nonexistent-dir');
    const missingRes = await extractOrcaCorpusFromDir(missingDir, glossaryMarkdown, { repoRoot: null });
    expect(missingRes.ok).toBe(false);
    expect(missingRes.serialized).toBeNull();
    expect(missingRes.gapReports.length).toBeGreaterThan(0);

    const partialDir = await buildSyntheticOrcaDir({
      includeIssueNumbers: [14, 18, 23, 28, 31],
    });
    const partialRes = await extractOrcaCorpusFromDir(partialDir, glossaryMarkdown, { repoRoot: null });
    expect(partialRes.ok).toBe(false);
    expect(partialRes.serialized).toBeNull();
    expect(partialRes.gapReports.some((g: { issueNumber: number | null }) => g.issueNumber === 32)).toBe(true);
    const leakRe = new RegExp(`${SAMPLE_HOST_ROOT}|${ITEMS_DB_FILENAME.replace('.', '\\.')}|[0-9a-f]{8}-[0-9a-f]{4}-`, 'i');
    expect(JSON.stringify(partialRes.gapReports)).not.toMatch(leakRe);

    const baseSeed = structuredClone(NAS_FACTORY_THREAD_SEEDS[0]);
    expect(validateSprintSeed(baseSeed)).toEqual([]);

    const badDurationTurns = [...NAS_FACTORY_THREAD_SEEDS[0].turns];
    badDurationTurns[2] = {
      ...badDurationTurns[2],
      durationMs: -5,
    };
    expect(
      validateSprintSeed({
        ...NAS_FACTORY_THREAD_SEEDS[0],
        turns: badDurationTurns,
      }).some((msg: string) => msg.includes('Invalid duration')),
    ).toBe(true);

    const truncatedSeed = {
      ...NAS_FACTORY_THREAD_SEEDS[0],
      turns: NAS_FACTORY_THREAD_SEEDS[0].turns.slice(0, 10),
    };
    expect(validateSprintSeed(truncatedSeed).some((msg: string) => msg.includes('Turn count'))).toBe(true);

    const backdatedTurns = baseSeed.turns.map((t) =>
      t.eventType === 'hitl.resolved'
        ? {
            ...t,
            startedAt: baseSeed.turns.find((x) => x.eventType === 'hitl.requested')!.startedAt,
          }
        : t,
    );
    const backdatedBlocks = baseSeed.blocks!.map((b) =>
      b.eventType === 'hitl.resolved'
        ? {
            ...b,
            startedAt: baseSeed.blocks!.find((x) => x.eventType === 'hitl.requested')!.startedAt,
            durationMs:
              Date.parse(b.endedAt) -
              Date.parse(baseSeed.blocks!.find((x) => x.eventType === 'hitl.requested')!.startedAt),
          }
        : b,
    );
    const backdatedGaps = validateSprintSeed({
      ...baseSeed,
      turns: backdatedTurns,
      blocks: backdatedBlocks,
    });
    expect(backdatedGaps.some((msg: string) => msg.includes('Backdated hitl.resolved'))).toBe(true);
    expect(backdatedGaps.some((msg: string) => msg.includes('Backdated hitl.resolved DAG block'))).toBe(
      true,
    );
  });

  it('omits unobserved test_check entries and ungrounded outcomes when matching verification proof is absent', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir({
      omitFirstAuditVerdictForIssue: 14,
      nullOutcomeForMiroHandoffIssue: 14,
    });

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
    });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;

    for (const seed of seedsList) {
      for (const blk of seed.blocks ?? []) {
        expect(blk.logSummary?.countsByKind.test_check).toBe(0);
        expect((blk.logs ?? []).filter((l) => l.kind === 'test_check')).toEqual([]);
      }
    }

    const f14 = seedsList.find((s) => s.threadId === 'factory-14')!;
    const unresolvedAudit = f14.blocks!.find(
      (b) => b.eventType === 'qa.completed' && b.verdict === undefined,
    )!;
    expect(unresolvedAudit).toBeDefined();
    expect(unresolvedAudit.logs!.every((l) => l.outcome === undefined)).toBe(true);

    const miroSpec = f14.blocks!.find(
      (b) => b.trackAgentId === 'miro' && b.outputKind === 'spec_dossier',
    )!;
    expect(miroSpec).toBeDefined();
    expect(miroSpec.logSummary?.countsByKind.test_check).toBe(0);
    expect(miroSpec.logs!.every((l) => l.outcome === undefined)).toBe(true);
  });

  it('emits observed test_check entries strictly from matched allowlisted session bash test calls and correlates toolResult errors', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir();
    const tmpSessionRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-session-obs-'));
    TEMP_DIRS.push(tmpSessionRoot);

    const leoDir = path.join(tmpSessionRoot, '--test-nas-auditor-leo--');
    fs.mkdirSync(leoDir, { recursive: true });
    const t0 = Date.UTC(2026, 3, 1, 10, 0, 0);

    const sessionRows = [
      // Outside window (1s before Leo PASS audit start t0 + 740_000): must NOT be matched or clamped
      {
        timestamp: new Date(t0 + 739_000).toISOString(),
        message: {
          role: 'assistant',
          content: [
            { type: 'toolCall', id: 'call_out', name: 'bash', arguments: { command: 'pnpm test' } },
          ],
        },
      },
      {
        timestamp: new Date(t0 + 739_500).toISOString(),
        message: { role: 'toolResult', toolCallId: 'call_out', isError: false },
      },
      // Inside Leo PASS audit window [t0 + 740_000, t0 + 860_000]: passing check
      {
        timestamp: new Date(t0 + 755_000).toISOString(),
        message: {
          role: 'assistant',
          content: [
            {
              type: 'toolCall',
              id: 'call_pass',
              name: 'bash',
              arguments: { command: 'pnpm typecheck && pnpm test' },
            },
          ],
        },
      },
      {
        timestamp: new Date(t0 + 759_000).toISOString(),
        message: { role: 'toolResult', toolCallId: 'call_pass', isError: false },
      },
      // Inside Leo PASS audit window: failing check
      {
        timestamp: new Date(t0 + 790_000).toISOString(),
        message: {
          role: 'assistant',
          content: [
            {
              type: 'toolCall',
              id: 'call_fail',
              name: 'bash',
              arguments: { command: 'pnpm test:e2e' },
            },
          ],
        },
      },
      {
        timestamp: new Date(t0 + 795_000).toISOString(),
        message: { role: 'toolResult', toolCallId: 'call_fail', isError: true },
      },
      // Inside Leo PASS audit window: unmatched toolResult -> outcome must stay undefined
      {
        timestamp: new Date(t0 + 820_000).toISOString(),
        message: {
          role: 'assistant',
          content: [
            {
              type: 'toolCall',
              id: 'call_unmatched',
              name: 'bash',
              arguments: { command: 'pnpm check:exports' },
            },
          ],
        },
      },
    ];
    fs.writeFileSync(
      path.join(leoDir, 'audit.jsonl'),
      sessionRows.map((r) => JSON.stringify(r)).join('\n'),
      'utf8',
    );

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: tmpSessionRoot,
    });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;
    const f14 = seedsList.find((s) => s.threadId === 'factory-14')!;
    const leoPassAudit = f14.blocks!.find(
      (b) => b.phase === 'audit' && Date.parse(b.startedAt) === t0 + 740_000,
    )!;
    expect(leoPassAudit).toBeDefined();

    const testLogs = (leoPassAudit.logs ?? []).filter((l) => l.kind === 'test_check');
    expect(testLogs).toHaveLength(3);
    expect(testLogs.map((l) => ({ tsMs: l.tsMs, outcome: l.outcome }))).toEqual([
      { tsMs: t0 + 755_000, outcome: 'ok' },
      { tsMs: t0 + 790_000, outcome: 'fail' },
      { tsMs: t0 + 820_000, outcome: undefined },
    ]);
    expect(leoPassAudit.logSummary?.countsByKind.test_check).toBe(3);

    // Miro Stage 1 block still has zero test_check entries
    const miroBlock = f14.blocks!.find(
      (b) => b.trackAgentId === 'miro' && b.outputKind === 'spec_dossier',
    )!;
    expect(miroBlock.logSummary?.countsByKind.test_check).toBe(0);
  });

  it('rejects UUIDs, host paths, session tokens, emoji, Unicode arrows, CJK, raw IDs, URLs, and Glossary _Avoid_ terms in byte & visible-copy scans', () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const matcher = createGlossaryMatcher(glossaryMarkdown);
    const cleanSample = `export const CLEAN_CORPUS = { note: 'Issue #14 Thread Output in Agent Studio', "channel": "co_room" };`;
    expect(scanGeneratedBytes(cleanSample, glossaryMarkdown)).toEqual([]);

    expect(
      scanGeneratedBytes(`id: "${['a1b2c3d4', 'e5f6', '4789', '8012', '3456789abcde'].join('-')}"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`root: "${SAMPLE_HOST_ROOT}/${SAMPLE_HOST_CONFIG}/${ITEMS_DB_FILENAME}"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`sessions: "${SAMPLE_HOST_ROOT}/${SAMPLE_PI_DIR}/log"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`transcript: "${SAMPLE_HOST_ROOT}/${SAMPLE_BRAIN_ROOT}/conv"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`driver: "${SQLITE_SPECIFIER}"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`sender: "orca_session_id:abc123"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`label: "Done \u2192 Outbox"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`label: "Shipped \u{1F680}"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`label: "\u6D4B\u8BD5"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`url: "https://example.invalid/private?token=abc"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`msg: "Inspect Agent Swarm worker artifact"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);

    // assertCleanVisibleCopy enforces ZERO exceptions (including channel and raw role/icon tokens)
    expect(assertCleanVisibleCopy('Coordinate in Slack channel today', matcher).length).toBeGreaterThan(0);
    expect(assertCleanVisibleCopy('Dispatched auditor for scan', matcher).length).toBeGreaterThan(0);
    expect(assertCleanVisibleCopy('Opened term_dispatch folio', matcher).length).toBeGreaterThan(0);
    expect(assertCleanVisibleCopy('Clean \u6D4B\u8BD5 text', matcher).length).toBeGreaterThan(0);
    expect(assertCleanVisibleCopy('Issue #14 Dossier routed cleanly to Stage Outbox', matcher)).toEqual([]);
  });

  it('emits zero direct specialist-to-specialist causal edges on hub-and-spoke sprints and rejects uncorroborated direct specialist edges in validateSprintSeed', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir();

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
    });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;

    for (const seed of seedsList) {
      expect(seed.causalEdges?.length).toBeGreaterThan(0);
      const directSpecialistEdges = (seed.causalEdges ?? []).filter(
        (e) => e.fromAgentId !== 'ara' && e.toAgentId !== 'ara',
      );
      expect(directSpecialistEdges).toEqual([]);
      expect((seed.causalEdges ?? []).some((e) => e.fromAgentId === 'ara' && e.toAgentId === 'kai')).toBe(true);
      expect((seed.causalEdges ?? []).some((e) => e.fromAgentId === 'miro' && e.toAgentId === 'ara')).toBe(true);
      expect((seed.causalEdges ?? []).some((e) => e.fromAgentId === 'leo' && e.toAgentId === 'ara')).toBe(true);
    }

    const f31Syn = seedsList.find((s) => s.threadId === 'factory-31')!;
    expect((f31Syn.causalEdges ?? []).some((e) => e.fromAgentId === 'zoe' && e.toAgentId === 'ara')).toBe(true);
    expect((f31Syn.causalEdges ?? []).some((e) => e.fromAgentId === 'zoe' && e.toAgentId === 'kai')).toBe(false);

    // Mutated uncorroborated direct Zoe -> Kai edge on published factory-31 must fail closed in validateSprintSeed
    const publishedF31 = structuredClone(
      NAS_FACTORY_THREAD_SEEDS.find((s) => s.threadId === 'factory-31')!,
    );
    const zoeBlock = publishedF31.blocks!.find((b) => b.blockId === 'factory-31-05')!;
    const kaiBlock = publishedF31.blocks!.find(
      (b) => b.trackAgentId === 'kai' && Date.parse(b.startedAt) >= Date.parse(zoeBlock.startedAt),
    )!;
    const mutatedF31 = {
      ...publishedF31,
      causalEdges: [
        ...(publishedF31.causalEdges ?? []),
        {
          edgeId: 'factory-31-edge-fabricated',
          fromBlockId: zoeBlock.blockId,
          fromAgentId: 'zoe' as const,
          toBlockId: kaiBlock.blockId,
          toAgentId: 'kai' as const,
          kind: 'dossier' as const,
          transferMode: 'portal' as const,
          timestampMs: Date.parse(kaiBlock.startedAt),
        },
      ],
    };
    const gaps = validateSprintSeed(mutatedF31);
    expect(gaps.some((g: string) => g.includes('Uncorroborated direct specialist causal edge'))).toBe(true);
  });

  it('emits corroborated direct specialist-to-specialist causal edges when bot_requests records an explicit direct specialist handoff', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir({
      directSpecialistHandoffForIssue: { issueNumber: 31, from: 'zoe', to: 'kai' },
    });

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
    });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;

    const f31 = seedsList.find((s) => s.threadId === 'factory-31')!;
    expect(validateSprintSeed(f31)).toEqual([]);

    const directEdges = (f31.causalEdges ?? []).filter(
      (e) => e.fromAgentId !== 'ara' && e.toAgentId !== 'ara',
    );
    expect(directEdges).toHaveLength(1);
    expect(directEdges[0]).toMatchObject({
      fromAgentId: 'zoe',
      toAgentId: 'kai',
      kind: 'dossier',
      transferMode: 'portal',
    });

    const sourceBlock = f31.blocks!.find((b) => b.blockId === directEdges[0].fromBlockId)!;
    expect(sourceBlock).toBeDefined();
    expect(sourceBlock.fromAgentId).toBe('zoe');
    expect(sourceBlock.toAgentId).toBe('kai');
    expect(sourceBlock.targetAgentId).toBe('kai');

    for (const other of seedsList) {
      if (other.threadId === 'factory-31') continue;
      expect(
        (other.causalEdges ?? []).filter((e) => e.fromAgentId !== 'ara' && e.toAgentId !== 'ara'),
      ).toEqual([]);
    }
  });

  it('handles both snake_case needs_you and hyphenated needs-you status events plus commented milestones cleanly', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const t0Issue14 = Date.UTC(2026, 3, 1, 10, 0, 0);
    const dir = await buildSyntheticOrcaDir({
      snakeCaseGateForIssue: 14,
      commentForIssue: {
        issueNumber: 14,
        offset: 600_000, // strictly inside Kai's second work block [540_000, 700_000]
        text: `\u6D4B\u8BD5\u8BB0\u5F55: Verified Stage layout geometry and 42/42 Playwright gates passed`,
      },
    });

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
      antigravityBrainDir: null,
    });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;
    const f14 = seedsList.find((s) => s.threadId === 'factory-14')!;
    const gateReq = f14.blocks!.find((b) => b.eventType === 'hitl.requested')!;
    const gateRes = f14.blocks!.find((b) => b.eventType === 'hitl.resolved')!;

    expect(
      gateReq.logs!.some((l) => l.tsMs === t0Issue14 + 1_100_000 && /NEEDS YOU/.test(l.summary)),
    ).toBe(true);
    expect(
      gateRes.logs!.some((l) => l.tsMs === t0Issue14 + 1_450_000 && /NEEDS YOU/.test(l.summary)),
    ).toBe(true);

    // Ensure no raw snake_case token leaks anywhere in extracted visible copy
    const allStrings = seedsList.flatMap((s) =>
      s.blocks!.flatMap((b) => [
        b.headline,
        b.summary,
        ...(b.logs ?? []).map((l) => l.summary),
        ...(b.dialogue?.lines ?? []).map((d) => d.text),
      ]),
    );
    expect(allStrings.some((txt) => /\bneeds_you\b/i.test(txt))).toBe(false);
    expect(allStrings.some((txt) => /Ara relayed .* to Ara/i.test(txt))).toBe(false);

    // Commented milestone at exact UTC timestamp appears inside Kai's work block cleanly sanitized
    const kaiBlock = f14.blocks!.find(
      (b) =>
        b.trackAgentId === 'kai' &&
        Date.parse(b.startedAt) <= t0Issue14 + 600_000 &&
        Date.parse(b.endedAt) >= t0Issue14 + 600_000,
    )!;
    expect(kaiBlock).toBeDefined();
    expect(
      kaiBlock.logs!.some(
        (l) =>
          l.tsMs === t0Issue14 + 600_000 &&
          /Verified Stage layout geometry/i.test(l.summary),
      ),
    ).toBe(true);
  });

  it('propagates repo trace ev.summary into captions, BlockLogEntry rows, and DialogueLine beats', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir();
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-trace-prop-'));
    TEMP_DIRS.push(tmpRepo);

    const traceDir = path.join(tmpRepo, 'docs', 'factory', 'traces');
    fs.mkdirSync(traceDir, { recursive: true });
    const t0 = Date.UTC(2026, 3, 1, 10, 0, 0);
    const traceRows = [
      {
        ts: new Date(t0 + 25_000).toISOString(),
        issue: 14,
        event: 'task.assigned',
        from: 'ara',
        to: 'miro',
        summary: 'Assigned Gate 1 Spec Dossier review for mobile canvas layout',
      },
      {
        ts: new Date(t0 + 190_000).toISOString(),
        issue: 14,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'ara',
        summary: 'Authored Ligne Claire MobileDock component tokens and swipe sheet',
      },
      {
        ts: new Date(t0 + 860_000).toISOString(),
        issue: 14,
        event: 'qa.completed',
        from: 'leo',
        to: 'ara',
        verdict: 'PASS',
        pr: 15,
        summary: 'Cross-engine audit PASS on PR #15 with 42 E2E checks green',
      },
    ];
    fs.writeFileSync(
      path.join(traceDir, 'issue-14.jsonl'),
      traceRows.map((r) => JSON.stringify(r)).join('\n'),
      'utf8',
    );

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: tmpRepo,
      piSessionsDir: null,
      antigravityBrainDir: null,
    });
    expect(res.ok).toBe(true);
    const f14 = (res.seeds ?? []).find((s: { threadId: string }) => s.threadId === 'factory-14')!;
    const allLogs = f14.blocks!.flatMap((b: { logs?: Array<{ summary: string }> }) => b.logs ?? []);
    expect(allLogs.some((l: { summary: string }) => /^Trace logged /i.test(l.summary))).toBe(false);
    expect(
      allLogs.some((l: { summary: string }) => /Authored Ligne Claire MobileDock/i.test(l.summary)),
    ).toBe(true);
    expect(
      f14.blocks!.some((b: { summary: string }) => /Authored Ligne Claire MobileDock/i.test(b.summary)),
    ).toBe(true);
    expect(
      f14.blocks!.some((b: { summary: string }) => /Cross-engine audit PASS on PR #15/i.test(b.summary)),
    ).toBe(true);
  });

  it('extracts opt-in allowlisted transcript tool calls with grounded outcomes while staying empty under empty-HOME / disabled mode', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const dir = await buildSyntheticOrcaDir();
    const tmpBrain = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-brain-obs-'));
    TEMP_DIRS.push(tmpBrain);

    const convLogPath = path.join(tmpBrain, SYNTHETIC_CONV_UUID, SAMPLE_SYS_LOG_REL);
    fs.mkdirSync(path.dirname(convLogPath), { recursive: true });
    const t0 = Date.UTC(2026, 3, 1, 10, 0, 0);
    const repoPrefix = [
      '',
      'workspaces',
      'projects',
      'experiments',
      'neuet-agent-studio',
    ].join('/');
    const scratchPath = [SAMPLE_HOST_ROOT, SAMPLE_BRAIN_ROOT, SYNTHETIC_CONV_UUID, 'scratch', 'notes.md'].join('/');

    const rows = [
      {
        type: 'USER_INPUT',
        created_at: new Date(t0 + 150_000).toISOString(),
        content: `You are a dispatched worker.\nYour Orca session ID is: ${SYNTHETIC_ORCA_PREFIX}:${SYNTHETIC_SESS_KEY}\nneuet-agent-studio Stage 2`,
      },
      {
        type: 'PLANNER_RESPONSE',
        created_at: new Date(t0 + 170_000).toISOString(),
        tool_calls: [{ name: 'read_file', args: { Path: JSON.stringify(`${repoPrefix}/src/engine/choreography.ts`) } }],
      },
      {
        type: 'GENERIC',
        status: 'DONE',
        content: 'Showing lines 1-20 of 100',
      },
      {
        type: 'PLANNER_RESPONSE',
        created_at: new Date(t0 + 190_000).toISOString(),
        tool_calls: [{ name: 'edit_file', args: { Path: JSON.stringify(`${repoPrefix}/src/engine/types.ts`) } }],
      },
      {
        type: 'GENERIC',
        status: 'DONE',
        content: 'Made 1 replacement in src/engine/types.ts',
      },
      {
        type: 'PLANNER_RESPONSE',
        created_at: new Date(t0 + 210_000).toISOString(),
        tool_calls: [{ name: 'run_command', args: { CommandLine: JSON.stringify('pnpm test') } }],
      },
      {
        type: 'GENERIC',
        status: 'DONE',
        content: 'Command exited with code 0.',
      },
      {
        type: 'PLANNER_RESPONSE',
        created_at: new Date(t0 + 230_000).toISOString(),
        tool_calls: [{ name: 'run_command', args: { CommandLine: JSON.stringify('pnpm typecheck') } }],
      },
      {
        type: 'GENERIC',
        status: 'DONE',
        content: 'Command exited with code 1.',
      },
      {
        type: 'PLANNER_RESPONSE',
        created_at: new Date(t0 + 250_000).toISOString(),
        tool_calls: [{ name: 'run_command', args: { CommandLine: JSON.stringify('pnpm test:e2e') } }],
      },
      {
        type: 'GENERIC',
        status: 'RUNNING',
        content: 'Tool is running as a background task with task id: mock/task-bg-1',
      },
      // Scratch/brain read MUST be filtered out completely
      {
        type: 'PLANNER_RESPONSE',
        created_at: new Date(t0 + 270_000).toISOString(),
        tool_calls: [{ name: 'read_file', args: { Path: JSON.stringify(scratchPath) } }],
      },
      {
        type: 'GENERIC',
        status: 'DONE',
        content: 'Showing lines 1-5 of 5',
      },
    ];
    fs.writeFileSync(convLogPath, rows.map((r) => JSON.stringify(r)).join('\n'), 'utf8');

    const withBrain = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
      antigravityBrainDir: tmpBrain,
    });
    expect(withBrain.ok).toBe(true);
    const f14With = (withBrain.seeds ?? []).find((s: { threadId: string }) => s.threadId === 'factory-14')!;
    const kaiWork = f14With.blocks!.find(
      (b: { trackAgentId: string; startedAt: string }) =>
        b.trackAgentId === 'kai' && Date.parse(b.startedAt) === t0 + 150_000,
    )!;
    expect(kaiWork).toBeDefined();

    expect(
      kaiWork.logs!.some(
        (l: { tsMs: number; kind: string; targetRef?: string; outcome?: string }) =>
          l.tsMs === t0 + 170_000 &&
          l.kind === 'tool_read' &&
          l.targetRef === 'src/engine/choreography.ts' &&
          l.outcome === 'ok',
      ),
    ).toBe(true);
    expect(
      kaiWork.logs!.some(
        (l: { tsMs: number; kind: string; targetRef?: string; outcome?: string }) =>
          l.tsMs === t0 + 190_000 &&
          l.kind === 'tool_edit' &&
          l.targetRef === 'src/engine/types.ts' &&
          l.outcome === 'ok',
      ),
    ).toBe(true);
    expect(
      kaiWork.logs!.some(
        (l: { tsMs: number; kind: string; outcome?: string }) =>
          l.tsMs === t0 + 210_000 && l.kind === 'test_check' && l.outcome === 'ok',
      ),
    ).toBe(true);
    expect(
      kaiWork.logs!.some(
        (l: { tsMs: number; kind: string; outcome?: string }) =>
          l.tsMs === t0 + 230_000 && l.kind === 'test_check' && l.outcome === 'fail',
      ),
    ).toBe(true);
    expect(
      kaiWork.logs!.some(
        (l: { tsMs: number; kind: string; outcome?: string }) =>
          l.tsMs === t0 + 250_000 && l.kind === 'test_check' && l.outcome === undefined,
      ),
    ).toBe(true);
    expect(kaiWork.logs!.some((l: { tsMs: number }) => l.tsMs === t0 + 270_000)).toBe(false);

    // Disabled / empty-HOME parity: without explicit antigravityBrainDir, zero transcript logs are emitted
    const withoutBrain = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
    });
    expect(withoutBrain.ok).toBe(true);
    const f14Without = (withoutBrain.seeds ?? []).find(
      (s: { threadId: string }) => s.threadId === 'factory-14',
    )!;
    for (const blk of f14Without.blocks ?? []) {
      expect(blk.logSummary?.countsByKind.test_check).toBe(0);
      expect(blk.logSummary?.countsByKind.tool_edit).toBe(0);
    }
  });

  it('emits single-speaker dialogue without unobserved channels when recipient replies are absent and rejects uncorroborated replies/channels in validateSprintSeed', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const matcher = createGlossaryMatcher(glossaryMarkdown);
    const dir = await buildSyntheticOrcaDir({
      ownerCommentForIssue: {
        issueNumber: 14,
        offset: 25_000,
        text: 'Owner private feedback note for layout adjustment review',
      },
    });

    const res = await extractOrcaCorpusFromDir(dir, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
      antigravityBrainDir: null,
    });
    expect(res.ok).toBe(true);
    const seedsList = (res.seeds ?? []) as unknown as typeof NAS_FACTORY_THREAD_SEEDS;
    for (const seed of seedsList) {
      for (const blk of seed.blocks ?? []) {
        const lines = blk.dialogue?.lines ?? [];
        for (const line of lines) {
          expect(line.speakerId).toBe(blk.trackAgentId);
          expect(line.channel).toBeUndefined();
          expect(line.text).not.toMatch(/Owner private feedback note/i);
        }
        expect(blk.summary).not.toMatch(/Owner private feedback note/i);
        if (blk.phase === 'dispatch' && blk.toAgentId) {
          expect(lines).toHaveLength(1);
        }
        if (blk.phase === 'audit' && blk.verdict === 'REVISE') {
          expect(lines).toHaveLength(1);
        }
      }
    }

    const f14 = seedsList.find((s) => s.threadId === 'factory-14')!;
    const dispatchIdx = f14.blocks!.findIndex(
      (b) => b.phase === 'dispatch' && b.toAgentId === 'miro',
    );
    expect(dispatchIdx).toBeGreaterThanOrEqual(0);

    const injectedReplySeed = structuredClone(f14) as unknown as {
      blocks: Array<{
        dialogue?: { lines: Array<Record<string, unknown>> };
      }>;
    };
    injectedReplySeed.blocks[dispatchIdx].dialogue!.lines.push({
      speakerId: 'miro',
      listenerId: 'ara',
      text: 'Acknowledged; executing Pass 1 for Issue #14.',
      mood: 'focus',
      offsetRatio: 0.52,
      durationRatio: 0.4,
    });
    const replyGaps = validateSprintSeed(injectedReplySeed, matcher);
    expect(replyGaps.some((g: string) => /uncorroborated/i.test(g))).toBe(true);

    const ungroundedChannelSeed = structuredClone(f14) as unknown as {
      blocks: Array<{
        dialogue?: { lines: Array<Record<string, unknown>> };
      }>;
    };
    ungroundedChannelSeed.blocks[dispatchIdx].dialogue!.lines[0].channel = 'holo_comms';
    const channelGaps = validateSprintSeed(ungroundedChannelSeed, matcher);
    expect(channelGaps.some((g: string) => /channel/i.test(g))).toBe(true);

    const invalidChannelSeed = structuredClone(f14) as unknown as {
      blocks: Array<{
        dialogue?: { lines: Array<Record<string, unknown>> };
      }>;
    };
    invalidChannelSeed.blocks[dispatchIdx].dialogue!.lines[0].channel = 'direct_dm';
    const badChannelGaps = validateSprintSeed(invalidChannelSeed, matcher);
    expect(badChannelGaps.some((g: string) => /channel/i.test(g))).toBe(true);
  });

  it('emits corroborated second-speaker dialogue grounded in observed bot_requests or trace recipient replies and passes validateSprintSeed', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const matcher = createGlossaryMatcher(glossaryMarkdown);
    const t0 = Date.UTC(2026, 3, 1, 10, 0, 0);

    // Case A: observed bot_requests recipient reply strictly inside Ara -> Miro dispatch [15_000, 40_000]
    const dirWithBotReply = await buildSyntheticOrcaDir({
      recipientReplyForIssue: {
        issueNumber: 14,
        from: 'miro',
        to: 'ara',
        offset: 22_000,
        dur: 5_000,
        replyText: 'Confirmed Spec Dossier scope for mobile shell verification.',
      },
    });
    const resA = await extractOrcaCorpusFromDir(dirWithBotReply, glossaryMarkdown, {
      repoRoot: null,
      piSessionsDir: null,
      antigravityBrainDir: null,
    });
    expect(resA.ok).toBe(true);
    const f14A = (resA.seeds ?? []).find((s: { threadId: string }) => s.threadId === 'factory-14')!;
    expect(validateSprintSeed(f14A, matcher)).toEqual([]);
    const dispatchA = f14A.blocks!.find(
      (b: { phase: string; toAgentId?: string }) =>
        b.phase === 'dispatch' && b.toAgentId === 'miro',
    )!;
    expect(dispatchA.dialogue!.lines).toHaveLength(2);
    expect(dispatchA.dialogue!.lines[1]).toMatchObject({
      speakerId: 'miro',
      listenerId: 'ara',
      text: 'Confirmed Spec Dossier scope for mobile shell verification.',
    });
    expect(dispatchA.dialogue!.lines[1].channel).toBeUndefined();
    expect(
      dispatchA.logs!.some(
        (l: { actorId: string; kind: string; summary: string }) =>
          l.actorId === 'miro' &&
          l.kind === 'comms' &&
          l.summary.includes('Confirmed Spec Dossier scope for mobile shell verification.'),
      ),
    ).toBe(true);

    // Case B: observed trace reply event with explicit observed channel metadata
    const dirWithTraceReply = await buildSyntheticOrcaDir();
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-trace-reply-'));
    TEMP_DIRS.push(tmpRepo);
    const traceDir = path.join(tmpRepo, 'docs', 'factory', 'traces');
    fs.mkdirSync(traceDir, { recursive: true });
    fs.writeFileSync(
      path.join(traceDir, 'issue-14.jsonl'),
      `${JSON.stringify({
        ts: new Date(t0 + 24_000).toISOString(),
        issue: 14,
        event: 'dialogue.reply',
        from: 'miro',
        to: 'ara',
        channel: 'co_room',
        summary: 'Accepted Gate 1 Spec Dossier assignment for PR #15.',
      })}\n`,
      'utf8',
    );
    const resB = await extractOrcaCorpusFromDir(dirWithTraceReply, glossaryMarkdown, {
      repoRoot: tmpRepo,
      piSessionsDir: null,
      antigravityBrainDir: null,
    });
    expect(resB.ok).toBe(true);
    const f14B = (resB.seeds ?? []).find((s: { threadId: string }) => s.threadId === 'factory-14')!;
    expect(validateSprintSeed(f14B, matcher)).toEqual([]);
    const dispatchB = f14B.blocks!.find(
      (b: { phase: string; toAgentId?: string }) =>
        b.phase === 'dispatch' && b.toAgentId === 'miro',
    )!;
    expect(dispatchB.dialogue!.lines).toHaveLength(2);
    expect(dispatchB.dialogue!.lines[1]).toMatchObject({
      speakerId: 'miro',
      listenerId: 'ara',
      channel: 'co_room',
      text: 'Accepted Gate 1 Spec Dossier assignment for PR #15.',
    });
  });

  it('commits six validated Ara-anchored NAS Factory Thread fixtures passing clean byte scan, grounded verdicts, logs, dialogue, and causal edges', () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const matcher = createGlossaryMatcher(glossaryMarkdown);
    const serializedFixture = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/studio/src/engine/fixtures/nasFactoryThreads.ts'),
      'utf8',
    );
    expect(scanGeneratedBytes(serializedFixture, glossaryMarkdown)).toEqual([]);

    expect(NAS_FACTORY_THREAD_IDS).toEqual([
      'factory-14',
      'factory-18',
      'factory-23',
      'factory-28',
      'factory-31',
      'factory-32',
    ]);
    expect(NAS_FACTORY_THREAD_SEEDS).toHaveLength(6);

    const byId = Object.fromEntries(NAS_FACTORY_THREAD_SEEDS.map((s) => [s.threadId, s]));
    expect(byId['factory-14'].participantAgentIds).toEqual(['ara', 'miro', 'zoe', 'kai', 'leo']);
    expect(byId['factory-18'].participantAgentIds).toEqual(['ara', 'miro', 'zoe', 'kai', 'leo']);
    expect(byId['factory-31'].participantAgentIds).toEqual(['ara', 'miro', 'zoe', 'kai', 'leo']);
    expect(byId['factory-23'].participantAgentIds).toEqual(['ara', 'miro', 'kai', 'leo']);
    expect(byId['factory-28'].participantAgentIds).toEqual(['ara', 'miro', 'kai', 'leo']);
    expect(byId['factory-32'].participantAgentIds).toEqual(['ara', 'miro', 'kai', 'leo']);

    // Grounded audit verdicts: PR #15 (factory-14) and PR #24 (factory-23) have zero REVISE verdicts;
    // PR #19 (#18), PR #30 (#28), PR #37 (#31) preserve genuine REVISE + PASS rounds; PR #35 (#32) is PASS.
    for (const allPassId of ['factory-14', 'factory-23', 'factory-32'] as const) {
      const qaBlocks = byId[allPassId].blocks!.filter((b) => b.eventType === 'qa.completed');
      expect(qaBlocks.length).toBeGreaterThan(0);
      expect(qaBlocks.every((b) => b.verdict === 'PASS')).toBe(true);
      expect(byId[allPassId].turns.some((t) => t.verdict === 'REVISE')).toBe(false);
    }
    for (const mixedId of ['factory-18', 'factory-28', 'factory-31'] as const) {
      const qaBlocks = byId[mixedId].blocks!.filter((b) => b.eventType === 'qa.completed');
      expect(qaBlocks.some((b) => b.verdict === 'REVISE')).toBe(true);
      expect(qaBlocks.some((b) => b.verdict === 'PASS')).toBe(true);
    }

    // Verify strict Gate 2 wait intervals (decision-anchored hitl.resolved milestones) across all 6 seeds,
    // plus zero fabricated readiness test_check entries on Miro Stage 1 spec check in factory-14.
    const f14MiroStage1 = byId['factory-14'].blocks!.find(
      (b) => b.trackAgentId === 'miro' && b.outputKind === 'spec_dossier',
    )!;
    expect(f14MiroStage1).toBeDefined();
    expect(f14MiroStage1.logSummary?.countsByKind.test_check).toBe(0);
    expect(f14MiroStage1.logs!.filter((l) => l.kind === 'test_check')).toEqual([]);
    expect(f14MiroStage1.logs!.some((l) => /readiness/i.test(l.summary))).toBe(false);

    // R5 regression: factory-14-02 dispatch has strictly 1 Ara line, 0 Miro lines, and undefined channel
    const f14Block02 = byId['factory-14'].blocks!.find((b) => b.blockId === 'factory-14-02')!;
    expect(f14Block02).toBeDefined();
    expect(f14Block02.dialogue?.lines).toHaveLength(1);
    expect(f14Block02.dialogue!.lines[0].speakerId).toBe('ara');
    expect(f14Block02.dialogue!.lines.some((l) => l.speakerId === 'miro')).toBe(false);
    expect(f14Block02.dialogue!.lines[0].channel).toBeUndefined();

    // Explicit factory-31 regression: factory-31-05 (Zoe, targetAgentId: 'ara') must route
    // strictly hub-and-spoke via Ara with zero fabricated Zoe -> Kai direct edge.
    const f31 = byId['factory-31'];
    const f31Edges = f31.causalEdges ?? [];
    expect(f31Edges.some((e) => e.fromBlockId === 'factory-31-05' && e.toAgentId === 'kai')).toBe(false);
    expect(f31Edges.some((e) => e.fromBlockId === 'factory-31-05' && e.toAgentId === 'ara')).toBe(true);
    expect(f31Edges.some((e) => e.fromAgentId === 'ara' && e.toAgentId === 'zoe')).toBe(true);
    expect(f31Edges.some((e) => e.fromAgentId === 'ara' && e.toAgentId === 'kai')).toBe(true);

    for (const seed of NAS_FACTORY_THREAD_SEEDS) {
      expect(seed.squadId).toBe('factory');
      expect(seed.layoutPreset).toBe('mega');
      expect(seed.turns.length).toBeGreaterThanOrEqual(MIN_RECORDED_TURNS);
      expect(seed.turns.length).toBeLessThanOrEqual(MAX_RECORDED_TURNS);
      expect(validateSprintSeed(seed, matcher)).toEqual([]);

      const uniqueSummaries = new Set(seed.blocks!.map((b) => b.summary)).size;
      const dialogueTexts = seed.blocks!.flatMap((b) => (b.dialogue?.lines ?? []).map((l) => l.text));
      const uniqueDialogues = new Set(dialogueTexts).size;
      expect(uniqueSummaries / seed.blocks!.length).toBeGreaterThanOrEqual(0.75);
      expect(uniqueDialogues / dialogueTexts.length).toBeGreaterThanOrEqual(0.65);

      for (const blk of seed.blocks ?? []) {
        for (const l of blk.logs ?? []) {
          expect(l.summary).not.toMatch(/Ara relayed .* to Ara/i);
          expect(l.summary).not.toMatch(/^Trace logged /i);
          expect(l.summary).not.toMatch(/\bneeds_you\b/i);
        }
      }

      const gateReqBlk = seed.blocks!.find((b) => b.eventType === 'hitl.requested')!;
      const gateResBlk = seed.blocks!.find((b) => b.eventType === 'hitl.resolved')!;
      expect(gateReqBlk).toBeDefined();
      expect(gateResBlk).toBeDefined();
      expect(gateResBlk.durationMs).toBe(0);
      expect(gateResBlk.isMilestone).toBe(true);
      expect(Date.parse(gateResBlk.startedAt)).toBe(Date.parse(gateReqBlk.endedAt));
      expect(gateReqBlk.durationMs).toBeGreaterThan(0);

      expect(seed.blocks).toHaveLength(seed.turns.length);
      expect(seed.causalEdges?.length).toBeGreaterThan(0);
      const specialistEdges = (seed.causalEdges ?? []).filter(
        (e) => e.fromAgentId !== 'ara' && e.toAgentId !== 'ara',
      );
      expect(specialistEdges).toEqual([]);

      for (const blk of seed.blocks ?? []) {
        const sMs = Date.parse(blk.startedAt);
        const eMs = Date.parse(blk.endedAt);
        expect(blk.logCursor).toBeUndefined();
        expect(blk.logs?.length).toBeGreaterThan(0);
        expect(blk.logSummary).toBeDefined();
        expect(blk.logSummary?.total).toBe(blk.logs?.length);
        for (const kind of ALL_BLOCK_LOG_KINDS) {
          expect(typeof blk.logSummary?.countsByKind[kind as keyof typeof blk.logSummary.countsByKind]).toBe('number');
        }
        expect(assertCleanVisibleCopy(blk.headline, matcher)).toEqual([]);
        expect(assertCleanVisibleCopy(blk.summary, matcher)).toEqual([]);
        for (const line of blk.dialogue?.lines ?? []) {
          expect(line.channel).toBeUndefined();
          expect(line.text).not.toMatch(/Acknowledged; executing /i);
          expect(line.text).not.toMatch(/Confirmed; updating /i);
          expect(line.text).not.toMatch(/Received Audit Round .* scheduling targeted repair/i);
          if (line.speakerId !== blk.trackAgentId) {
            const probe = line.text.replace(/\.{3}$/, '').trim().toLowerCase();
            expect(probe.length).toBeGreaterThanOrEqual(12);
            expect(
              blk.logs!.some(
                (log) =>
                  log.actorId === line.speakerId &&
                  (log.kind === 'comms' || log.kind === 'verdict') &&
                  log.tsMs >= sMs &&
                  log.tsMs <= eMs &&
                  log.summary.toLowerCase().includes(probe),
              ),
            ).toBe(true);
          }
          expect(assertCleanVisibleCopy(line.text, matcher)).toEqual([]);
        }
      }

      let prevStartMs = -Infinity;
      for (const turn of seed.turns) {
        const s = Date.parse(turn.startedAt);
        const e = Date.parse(turn.endedAt);
        expect(Number.isFinite(s)).toBe(true);
        expect(Number.isFinite(e)).toBe(true);
        expect(e).toBeGreaterThanOrEqual(s);
        expect(turn.durationMs).toBe(e - s);
        expect(s).toBeGreaterThanOrEqual(prevStartMs);
        prevStartMs = s;
      }
    }
  });
});
