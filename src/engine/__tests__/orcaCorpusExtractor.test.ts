import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  KNOWN_BOT_IDS,
  MIN_RECORDED_TURNS,
  MAX_RECORDED_TURNS,
  TARGET_SPRINTS,
  extractOrcaCorpusFromDir,
  scanGeneratedBytes,
  validateSprintSeed,
} from '../../../scripts/extract-orca-sprints.mjs';
import {
  NAS_FACTORY_THREAD_IDS,
  NAS_FACTORY_THREAD_SEEDS,
} from '../fixtures/nasFactoryThreads';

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
  const sqliteMod = (await import(/* @vite-ignore */ ('node:sqlite' as string))) as {
    DatabaseSync: new (filePath: string) => SqliteDb;
  };
  return new sqliteMod.DatabaseSync(dbPath);
}

async function buildSyntheticOrcaDir(opts: {
  includeIssueNumbers?: number[];
  omitGateForIssue?: number;
} = {}): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-extractor-test-'));
  TEMP_DIRS.push(dir);

  const botIdsByAgent = new Map<string, string>();
  for (const [botId, agentId] of KNOWN_BOT_IDS.entries()) {
    botIdsByAgent.set(agentId, botId);
  }

  const biDb = await openTempSqlite(path.join(dir, 'bot-items.sqlite'));
  const orchDb = await openTempSqlite(path.join(dir, 'orchestration.db'));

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

      const handoffPairs: Array<{ from: string; to: string; offset: number; dur: number }> = [
        { from: araBot, to: miroBot, offset: 15_000, dur: 25_000 },
        { from: miroBot, to: araBot, offset: 112_000, dur: 12_000 },
        { from: araBot, to: kaiBot, offset: 145_000, dur: 20_000 },
        { from: kaiBot, to: araBot, offset: 340_000, dur: 15_000 },
        { from: araBot, to: leoBot, offset: 375_000, dur: 15_000 },
        { from: leoBot, to: araBot, offset: 510_000, dur: 10_000 },
        { from: araBot, to: kaiBot, offset: 535_000, dur: 15_000 },
        { from: kaiBot, to: araBot, offset: 710_000, dur: 15_000 },
        { from: araBot, to: leoBot, offset: 735_000, dur: 15_000 },
        { from: leoBot, to: araBot, offset: 870_000, dur: 10_000 },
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

      handoffPairs.forEach((pair, reqIdx) => {
        const msgId = `msg-${spec.issueNumber}-${reqIdx}`;
        insReq.run(
          msgId,
          `root-${spec.issueNumber}`,
          pair.from,
          pair.to,
          'deliverable',
          JSON.stringify({ summary: 'Synthetic allowlisted step' }),
          new Date(t0 + pair.offset).toISOString(),
        );
        insOut.run(msgId, 'ok', new Date(t0 + pair.offset + pair.dur).toISOString());
      });

      if (opts.omitGateForIssue !== spec.issueNumber) {
        insEv.run(
          itemUid,
          'status',
          araBot,
          JSON.stringify({ from: 'working', to: 'needs-you' }),
          t0 + 1_100_000,
        );
        insEv.run(
          itemUid,
          'status',
          'owner',
          JSON.stringify({ from: 'needs-you', to: 'done' }),
          t0 + 1_450_000,
        );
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

    const mtimeBefore = fs.statSync(path.join(dir, 'bot-items.sqlite')).mtimeMs;
    const run1 = await extractOrcaCorpusFromDir(dir, glossaryMarkdown);
    const run2 = await extractOrcaCorpusFromDir(dir, glossaryMarkdown);
    const mtimeAfter = fs.statSync(path.join(dir, 'bot-items.sqlite')).mtimeMs;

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
    }
  });

  it('fails closed when a sprint is missing, an Ara spine phase is missing, or source DBs are absent', async () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const missingDir = path.join(os.tmpdir(), 'nas-extractor-nonexistent-dir');
    const missingRes = await extractOrcaCorpusFromDir(missingDir, glossaryMarkdown);
    expect(missingRes.ok).toBe(false);
    expect(missingRes.serialized).toBeNull();
    expect(missingRes.gapReports.length).toBeGreaterThan(0);

    const partialDir = await buildSyntheticOrcaDir({
      includeIssueNumbers: [14, 18, 23, 28, 31],
    });
    const partialRes = await extractOrcaCorpusFromDir(partialDir, glossaryMarkdown);
    expect(partialRes.ok).toBe(false);
    expect(partialRes.serialized).toBeNull();
    expect(partialRes.gapReports.some((g: { issueNumber: number | null }) => g.issueNumber === 32)).toBe(true);
    expect(JSON.stringify(partialRes.gapReports)).not.toMatch(/\/home\/node|bot-items\.sqlite|[0-9a-f]{8}-[0-9a-f]{4}-/i);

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
  });

  it('rejects UUIDs, host paths, session tokens, emoji, Unicode arrows, URLs, and mixed-case Glossary _Avoid_ terms in byte scan', () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const cleanSample = `export const CLEAN_CORPUS = { note: 'Issue #14 Thread Output in Agent Studio' };`;
    expect(scanGeneratedBytes(cleanSample, glossaryMarkdown)).toEqual([]);

    expect(
      scanGeneratedBytes(`id: "a1b2c3d4-e5f6-4789-8012-3456789abcde"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`root: "/home/node/.config/orca/bot-items.sqlite"`, glossaryMarkdown).length,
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
      scanGeneratedBytes(`url: "https://example.invalid/private?token=abc"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
    expect(
      scanGeneratedBytes(`msg: "Inspect Agent Swarm worker artifact"`, glossaryMarkdown).length,
    ).toBeGreaterThan(0);
  });

  it('commits six validated Ara-anchored NAS Factory Thread fixtures passing clean byte scan and cast invariants', () => {
    const glossaryMarkdown = fs.readFileSync(path.resolve(process.cwd(), 'GLOSSARY.md'), 'utf8');
    const serializedFixture = fs.readFileSync(
      path.resolve(process.cwd(), 'src/engine/fixtures/nasFactoryThreads.ts'),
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

    expect(byId['factory-32'].turns.some((t) => t.verdict === 'REVISE')).toBe(false);
    expect(byId['factory-32'].turns.some((t) => t.verdict === 'PASS')).toBe(true);

    for (const seed of NAS_FACTORY_THREAD_SEEDS) {
      expect(seed.squadId).toBe('factory');
      expect(seed.layoutPreset).toBe('mega');
      expect(seed.turns.length).toBeGreaterThanOrEqual(MIN_RECORDED_TURNS);
      expect(seed.turns.length).toBeLessThanOrEqual(MAX_RECORDED_TURNS);
      expect(validateSprintSeed(seed)).toEqual([]);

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
