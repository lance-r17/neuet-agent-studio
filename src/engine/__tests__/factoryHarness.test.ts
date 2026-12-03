import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkHostParity,
  classifyLocalBranchesForTeardown,
  validateFactoryRepo,
  validateFactoryTraces,
  validateSchemaTemplates,
  validateSimLedger,
  verifyPrEvidence,
} from '../../../scripts/check-factory.mjs';
import {
  classifyCiDiff,
  classifyPathsForE2E,
  isInertDocPath,
  parseNulPathList,
} from '../../../scripts/lib/ci-diff-classifier.mjs';
import {
  createGlossaryMatcher,
  parseGlossaryAvoidRules,
} from '../../../scripts/lib/glossary-guard.mjs';
import {
  FROZEN_TRACE_BASE_SHA,
  FROZEN_TRACE_MANIFEST,
} from '../../../scripts/lib/trace-manifest.mjs';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../..');
const GLOSSARY_TEXT = fs.readFileSync(path.join(REPO_ROOT, 'GLOSSARY.md'), 'utf8');

function withTempDir(prefix: string, fn: (dir: string) => void): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function copyFactoryFixtureRepo(dstRoot: string): void {
  fs.copyFileSync(path.join(REPO_ROOT, 'GLOSSARY.md'), path.join(dstRoot, 'GLOSSARY.md'));
  fs.cpSync(path.join(REPO_ROOT, 'docs/factory'), path.join(dstRoot, 'docs/factory'), {
    recursive: true,
  });
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

describe('Software Factory Harness Evolution Suite (C2-C7)', () => {
  it('C2: validates 11 frozen trace prefixes, accepts canonical appends/new traces, and rejects edits, legacy aliases, leaks, and malformed JSON', () => {
    expect(FROZEN_TRACE_BASE_SHA).toBe('e5ce8ec323a9b34952e4b483d05ac8497c1fc8d9');
    expect(FROZEN_TRACE_MANIFEST).toHaveLength(11);

    const realTraceResult = validateFactoryTraces(REPO_ROOT);
    expect(realTraceResult.errors).toEqual([]);
    expect(realTraceResult.checkedFiles).toBe(11);
    expect(realTraceResult.frozenRows).toBe(156);
    expect(realTraceResult.strictRows).toBe(0);

    // 1. Same-file canonical append PASS
    withTempDir('nas-trace-append-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue23Path = path.join(tmp, 'docs/factory/traces/issue-23.jsonl');
      const canonicalAppend = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 23,
        event: 'qa.completed',
        from: 'leo',
        to: 'ara',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'PASS',
        auditEngine: 'pi',
        pr: 24,
        summary: 'Verified post-merge archival parity cleanly.',
      });
      fs.appendFileSync(issue23Path, `${canonicalAppend}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors).toEqual([]);
      expect(res.frozenRows).toBe(156);
      expect(res.strictRows).toBe(1);
    });

    // 2. Old-row exact same-length edit in frozen prefix FAILS (plus CRLF & removed-row failures)
    withTempDir('nas-trace-same-len-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue9Path = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      const orig = fs.readFileSync(issue9Path, 'utf8');
      const edited = orig.replace('"to":"ara"', '"to":"zoe"');
      expect(edited).not.toBe(orig);
      expect(edited.length).toBe(orig.length);
      fs.writeFileSync(issue9Path, edited, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.rule === 'trace-manifest-prefix-drift')).toBe(true);

      const crlfResPath = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      fs.writeFileSync(crlfResPath, orig.replace(/\n/g, '\r\n'), 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-crlf-forbidden')).toBe(true);

      const truncatedLines = orig.split('\n').slice(1).join('\n');
      fs.writeFileSync(crlfResPath, truncatedLines, 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-manifest-prefix-drift')).toBe(true);
    });

    // 3. Appended legacy aliases / bad JSON / prose leak FAIL at exact offending line
    withTempDir('nas-trace-bad-append-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue9Path = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      const badAlias = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 9,
        event: 'task.assigned',
        from: 'host',
        to: 'leo',
        role: 'auditor',
        station: 'desk',
        summary: 'Legacy alias append.',
      });
      fs.appendFileSync(issue9Path, `${badAlias}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-9.jsonl' && e.line === 5 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-9.jsonl' && e.line === 5 && e.rule === 'trace-strict-station')).toBe(true);
    });

    // 4. Copied legacy row in new trace FAILS at line 1; bad JSON & glossary leak FAIL at exact line
    withTempDir('nas-trace-new-fail-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const newTracePath = path.join(tmp, 'docs/factory/traces/issue-99.jsonl');
      const copiedLegacy = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 99,
        event: 'hitl.requested',
        from: 'fallback-auditor',
        to: 'owner',
        role: 'orchestrator',
        station: 'cmd',
        gate: 'spec_gate',
        summary: 'Shipped new sprite artifact.',
      });
      const badDateOrActor = JSON.stringify({
        ts: '2026-02-30T00:00:00Z',
        issue: 99,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        actor: 'kai',
        role: 'builder',
        station: 'workstation',
        summary: 'Valid canonical prose.',
      });
      fs.writeFileSync(newTracePath, `${copiedLegacy}\n{not valid json\n${badDateOrActor}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'glossary-avoid-leak')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 2 && e.rule === 'trace-invalid-json')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-ts')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-unknown-field')).toBe(true);
    });

    // 5. Full 8-event canonical new trace PASSES
    withTempDir('nas-trace-new-pass-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const newTracePath = path.join(tmp, 'docs/factory/traces/issue-98.jsonl');
      const rows = [
        { ts: '2026-12-03T06:00:00Z', issue: 98, event: 'run.started', from: 'owner', to: 'squad', role: 'orchestrator', station: 'command', summary: 'Started Software Factory cycle for Issue #98.' },
        { ts: '2026-12-03T06:01:00Z', issue: 98, event: 'task.assigned', from: 'ara', to: 'kai', role: 'builder', station: 'workstation', mcp: 'mcp_sandbox', protocol: 'proto_pair', summary: 'Assigned Issue #98 implementation.' },
        { ts: '2026-12-03T06:02:00Z', issue: 98, event: 'tool.invoked', from: 'ara', to: 'ara', role: 'orchestrator', station: 'command', tool: 'sync_nas_roles', summary: 'Synchronized Role charters cleanly.' },
        { ts: '2026-12-03T06:03:00Z', issue: 98, event: 'dossier.relayed', from: 'kai', to: 'ara', role: 'builder', station: 'workstation', dossierKind: 'implementation', pr: 99, summary: 'Relayed Implementation Dossier for Audit.' },
        { ts: '2026-12-03T06:04:00Z', issue: 98, event: 'hitl.requested', from: 'ara', to: 'owner', role: 'orchestrator', station: 'command', agentId: 'ara', gate: 'engine_fallback', gateKind: 'engine_fallback', pr: 99, summary: 'Requested owner fallback engine approval.' },
        { ts: '2026-12-03T06:05:00Z', issue: 98, event: 'hitl.resolved', from: 'owner', to: 'ara', role: 'orchestrator', station: 'command', agentId: 'ara', gate: 'engine_fallback', gateKind: 'engine_fallback', decision: 'approved_fallback', pr: 99, summary: 'Owner authorized fallback Audit session.' },
        { ts: '2026-12-03T06:06:00Z', issue: 98, event: 'qa.completed', from: 'leo', to: 'ara', role: 'auditor', station: 'qa_review', targetAgentId: 'kai', verdict: 'PASS', auditEngine: 'antigravity (owner-approved fallback, Item #98)', pr: 99, summary: 'Audit passed cleanly.' },
        { ts: '2026-12-03T06:07:00Z', issue: 98, event: 'output.archived', from: 'ara', to: 'archive', role: 'orchestrator', station: 'outbox', pr: 99, fieldReport: 'docs/factory/field-reports/0098-canonical-test.md', summary: 'Sealed Output in Output Outbox.' },
      ];
      fs.writeFileSync(newTracePath, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors).toEqual([]);
      expect(res.strictRows).toBe(8);
    });

    // 6. Contradictory/legacy optional actor & gate metadata (Issue #28 Audit counterexample) FAIL at exact line
    withTempDir('nas-trace-optional-meta-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue28Path = path.join(tmp, 'docs/factory/traces/issue-28.jsonl');
      const counterexample = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 28,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        gateKind: 'spec_gate',
        agentId: 'host',
        summary: 'Contradictory optional metadata.',
      });
      const mismatchedAndLegacy = JSON.stringify({
        ts: '2026-12-03T06:01:00Z',
        issue: 28,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        gateKind: 'spec_signoff',
        agentId: 'kai',
        auditorId: 'fallback-auditor',
        summary: 'Mismatched valid enums and unknown auditorId.',
      });
      const badTargetAgent = JSON.stringify({
        ts: '2026-12-03T06:02:00Z',
        issue: 28,
        event: 'qa.completed',
        from: 'leo',
        to: 'ara',
        role: 'auditor',
        station: 'qa_review',
        targetAgentId: 'host',
        verdict: 'PASS',
        auditEngine: 'pi',
        summary: 'Bad targetAgentId.',
      });
      fs.writeFileSync(
        issue28Path,
        `${counterexample}\n${mismatchedAndLegacy}\n${badTargetAgent}\n`,
        'utf8',
      );
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate-kind')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate-mismatch')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 1 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-gate-mismatch')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-actor-mismatch')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-unknown-field')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 3 && e.rule === 'trace-strict-banned-alias')).toBe(true);
    });
  });

  it('C3: glossary-guard parses 17 owners, singular/plural/phrase-head forms, ignores partial identifiers, and rejects unrelated misuse', () => {
    const rules = parseGlossaryAvoidRules(GLOSSARY_TEXT);
    const owners = new Set(rules.map((r) => r.owner));
    expect(owners.size).toBe(17);

    const matcher = createGlossaryMatcher(GLOSSARY_TEXT);

    // Regular plurals & multi-word phrases
    const matches = matcher.findMatches(
      'Check bots, sprites, workers, classes, inventories, chat rooms, gear sets, and modal alerts.',
    );
    expect(matches.map((m) => m.match)).toEqual([
      'bots',
      'sprites',
      'workers',
      'classes',
      'inventories',
      'chat rooms',
      'gear sets',
      'modal alerts',
    ]);

    // Phrase-head derivation for bubble / buff disappears if removed from source glossary
    expect(matcher.findMatches('Avoid stray bubbles or floor buffs.').map((m) => m.normalized)).toEqual([
      'bubble',
      'buff',
    ]);
    const trimmedGlossary = GLOSSARY_TEXT.replace('Needs You bubble, ', '').replace('Room buff, ', '');
    const trimmedMatcher = createGlossaryMatcher(trimmedGlossary);
    expect(trimmedMatcher.findMatches('Avoid stray bubbles or floor buffs.')).toEqual([]);

    // Partial identifiers never false-match
    expect(
      matcher.findMatches(
        'Check botId, myBot, bot_home, workspace, buildOutput, filePath, userId, node_modules, resultsMap.',
      ),
    ).toEqual([]);

    // Narrow span-contained exception clears legitimate phrase while unrelated misuse in same text FAILS
    const narrowExceptions = [
      {
        id: 'ex-user-prompt',
        term: 'user',
        pattern: /\bparses the user prompt\b/g,
        contexts: ['test.ctx'],
        reason: 'Human operator prompt.',
      },
      {
        id: 'ex-pnpm-build',
        term: 'build',
        pattern: /\bpnpm build\b/g,
        contexts: ['test.ctx'],
        reason: 'Build command.',
      },
    ];
    expect(
      matcher.findMatches('Role parses the user prompt and runs pnpm build.', {
        context: 'test.ctx',
        exceptions: narrowExceptions,
      }),
    ).toEqual([]);

    const mixedHits = matcher.findMatches(
      'Role parses the user prompt then notifies another user and inspects a custom build plus `deploy bot`.',
      { context: 'test.ctx', exceptions: narrowExceptions },
    );
    expect(mixedHits.map((m) => m.match)).toEqual(['user', 'build', 'bot']);

    // Verify both Vitest suites consume scripts/lib/glossary-guard.mjs without BANNED_GLOSSARY_RE
    const rolesTestSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/__tests__/roles.test.ts'), 'utf8');
    const runtimeTestSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/__tests__/agentRuntime.test.ts'), 'utf8');
    expect(rolesTestSrc).toContain("scripts/lib/glossary-guard.mjs");
    expect(runtimeTestSrc).toContain("scripts/lib/glossary-guard.mjs");
    expect(rolesTestSrc).not.toContain('BANNED_GLOSSARY_RE');
    expect(runtimeTestSrc).not.toContain('BANNED_GLOSSARY_RE');
  });

  it('C4: validates seeded sim-ledger.jsonl and dossier/field-report templates while rejecting missing headings or malformed records', () => {
    const repoValidation = validateFactoryRepo(REPO_ROOT);
    expect(repoValidation.ok).toBe(true);
    expect(repoValidation.errors).toEqual([]);
    expect(repoValidation.summary.simLedgerEntries).toBeGreaterThanOrEqual(9);

    const ledgerLines = fs
      .readFileSync(path.join(REPO_ROOT, 'docs/factory/sim-ledger.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { id: string; issue: number; status: string; providerModel: string });
    const coveredIssues = new Set(ledgerLines.map((e) => e.issue));
    expect([2, 3, 4, 5, 18, 20, 23].every((n) => coveredIssues.has(n))).toBe(true);
    expect(ledgerLines.filter((e) => e.issue === 23 && e.status === 'rejected')).toHaveLength(2);
    expect(ledgerLines.filter((e) => e.issue === 23 && e.status === 'accepted')).toHaveLength(1);
    expect(ledgerLines.some((e) => e.status === 'superseded')).toBe(true);

    // Negative schema fixture: prose mention without actual heading FAILS
    withTempDir('nas-schema-fail-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const dossierPath = path.join(tmp, 'docs/factory/schemas/dossier.template.md');
      const brokenDossier = fs
        .readFileSync(dossierPath, 'utf8')
        .replace('## Turn-0 Acceptance Checklist', 'Turn-0 Acceptance Checklist (prose only, no heading)')
        .replace('"station":"qa_review"', '"station":"desk"');
      fs.writeFileSync(dossierPath, brokenDossier, 'utf8');
      const schemaRes = validateSchemaTemplates(tmp);
      expect(schemaRes.errors.some((e) => e.rule === 'schema-spec-turn0-heading')).toBe(true);
      expect(schemaRes.errors.some((e) => e.rule === 'trace-strict-station')).toBe(true);

      const ledgerPath = path.join(tmp, 'docs/factory/sim-ledger.jsonl');
      const badLedgerRow = JSON.stringify({
        id: 'SIM-0001',
        ts: 'not-a-timestamp',
        rootCauseId: 'RC-BAD',
        scope: 'docs/',
        change: 'Shipped a new bot brief.',
        rationale: 'Missing rationale check.',
        predictedEffect: 'Should fail.',
        observedOutcome: 'Failed.',
        providerModel: '',
        status: 'pending',
        extraField: true,
      });
      fs.appendFileSync(ledgerPath, `${badLedgerRow}\n`, 'utf8');
      const ledgerRes = validateSimLedger(tmp);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-duplicate-id')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-invalid-ts')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-invalid-status')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-missing-field')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-unknown-field')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'glossary-avoid-leak')).toBe(true);
    });
  });

  it('C5: verifies strict 8-row PR Visual Evidence tables, conservative render-path classification, Hard Rule 9 Exemptions, and conservative teardown branch classification', () => {
    const fullHead = '0123456789abcdef0123456789abcdef01234567';
    const shortHead = fullHead.slice(0, 7);

    const buildCanonicalEvidenceTable = (
      prNumber: number,
      headingSha: string,
      urlSha: string = headingSha,
      opts: { desktopCount?: number; mobileCount?: number; diffText?: string } = {},
    ) => {
      const desktopCount = opts.desktopCount ?? 4;
      const mobileCount = opts.mobileCount ?? 4;
      const diffText = opts.diffText ?? '`0.00%`';
      const scenes = ['stage-daylight', 'inspector-cyber', 'space-edit-watercolor', 'role-codex'];
      const baseRaw = `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-${prNumber}/${urlSha}`;
      const rows: string[] = [];
      for (let i = 0; i < desktopCount; i++) {
        const scene = scenes[i % scenes.length];
        rows.push(
          `| \`${scene}\` | Desktop (1440x900) | <img src="${baseRaw}/before/${scene}-desktop.png" width="320" /> | <img src="${baseRaw}/after/${scene}-desktop.png" width="320" /> | ${diffText} |`,
        );
      }
      for (let i = 0; i < mobileCount; i++) {
        const scene = scenes[i % scenes.length];
        rows.push(
          `| \`${scene}\` | Mobile (390x844) | <img src="${baseRaw}/before/${scene}-mobile.png" width="160" /> | <img src="${baseRaw}/after/${scene}-mobile.png" width="160" /> | ${diffText} |`,
        );
      }
      return [
        `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${headingSha}\`)`,
        '',
        '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
        '| :--- | :--- | :---: | :---: | :---: |',
        ...rows,
      ].join('\n');
    };

    // Valid 8-row canonical evidence passes with 7-hex and 40-hex SHAs
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead),
      }).ok,
    ).toBe(true);

    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/engine/themes.ts' }],
        body: buildCanonicalEvidenceTable(29, fullHead),
      }).ok,
    ).toBe(true);

    // Stale heading SHA fails
    const staleRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: buildCanonicalEvidenceTable(29, 'deadbee'),
    });
    expect(staleRes.ok).toBe(false);
    expect(staleRes.errors.some((e) => e.rule === 'pr-stale-visual-evidence')).toBe(true);

    // Audit counterexample: missing After / Pixel Diff % columns & bogus src FAILS
    const missingColsBody = [
      `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      '',
      '| Scene | Viewport | Before |',
      '|---|---|---|',
      '| bad | 1440x900 | <img src="bogus"> |',
    ].join('\n');
    const missingColsRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: missingColsBody,
    });
    expect(missingColsRes.ok).toBe(false);
    expect(missingColsRes.errors.some((e) => e.rule === 'pr-invalid-visual-evidence-columns')).toBe(true);

    // Bogus / foreign-PR URL FAILS
    const bogusUrlBody = buildCanonicalEvidenceTable(29, shortHead).replace(
      `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-29/${shortHead}/after/stage-daylight-desktop.png`,
      'bogus',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: bogusUrlBody,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-url'),
    ).toBe(true);

    const foreignPrBody = buildCanonicalEvidenceTable(999, shortHead);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: foreignPrBody,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-url'),
    ).toBe(true);

    const foreignRepoBody = buildCanonicalEvidenceTable(29, shortHead).replaceAll(
      'https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/',
      'https://raw.githubusercontent.com/attacker/fork/',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: foreignRepoBody,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-url'),
    ).toBe(true);

    // Stale SHA inside After URL while heading SHA matches FAILS
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, 'deadbee'),
      }).errors.some((e) => e.rule === 'pr-stale-visual-evidence-url'),
    ).toBe(true);

    // Non-numeric diff cell fails
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: 'TBD' }),
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-diff'),
    ).toBe(true);

    // Incomplete matrix (<8 rows or missing Mobile 390x844 or missing Desktop 1440x900) fails
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { desktopCount: 2, mobileCount: 2 }),
      }).errors.some((e) => e.rule === 'pr-incomplete-visual-evidence-coverage'),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { desktopCount: 8, mobileCount: 0 }),
      }).errors.some((e) => e.rule === 'pr-incomplete-visual-evidence-coverage'),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { desktopCount: 0, mobileCount: 8 }),
      }).errors.some((e) => e.rule === 'pr-incomplete-visual-evidence-coverage'),
    ).toBe(true);

    // Positive custom --viewport matrix (8 canonical rows + targeted & suffixed custom shots) PASSES
    const customBaseRaw = `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-29/${shortHead}`;
    const customViewportBody = [
      buildCanonicalEvidenceTable(29, shortHead),
      `| \`duo-portrait\` | Mobile (980x844, vv 390x844) | <img src="${customBaseRaw}/before/duo-portrait.png" width="280" /> | <img src="${customBaseRaw}/after/duo-portrait.png" width="280" /> | \`15.25%\` |`,
      `| \`stage-daylight\` | Desktop (1024x664) | <img src="${customBaseRaw}/before/stage-daylight-compact.png" width="280" /> | <img src="${customBaseRaw}/after/stage-daylight-compact.png" width="280" /> | \`1.20%\` |`,
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: customViewportBody,
      }).ok,
    ).toBe(true);

    // Audit Revision 2 counterexample (a): 8 duplicate same-scene rows pointing to not-a-real-scene.png FAILS
    const dupSameSceneRows = [
      ...Array.from({ length: 4 }, () => `| \`same-scene\` | Desktop (1440x900) | <img src="${customBaseRaw}/before/not-a-real-scene.png" width="320" /> | <img src="${customBaseRaw}/after/not-a-real-scene.png" width="320" /> | \`0.00%\` |`),
      ...Array.from({ length: 4 }, () => `| \`same-scene\` | Mobile (390x844) | <img src="${customBaseRaw}/before/not-a-real-scene.png" width="160" /> | <img src="${customBaseRaw}/after/not-a-real-scene.png" width="160" /> | \`0.00%\` |`),
    ];
    const dupSameSceneBody = [
      `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      '',
      '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
      '| :--- | :--- | :---: | :---: | :---: |',
      ...dupSameSceneRows,
    ].join('\n');
    const dupSameSceneRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: dupSameSceneBody,
    });
    expect(dupSameSceneRes.ok).toBe(false);
    expect(dupSameSceneRes.errors.some((e) => e.rule === 'pr-duplicate-visual-evidence-row')).toBe(true);
    expect(dupSameSceneRes.errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename')).toBe(true);
    expect(dupSameSceneRes.errors.some((e) => e.rule === 'pr-missing-canonical-evidence-scenes')).toBe(true);

    // Audit Revision 2 counterexample (b): Scene/Viewport/Before-After filename mismatches FAIL
    const mismatchedSceneFilename = buildCanonicalEvidenceTable(29, shortHead).replaceAll(
      '/stage-daylight-desktop.png',
      '/inspector-cyber-desktop.png',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: mismatchedSceneFilename,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    const mismatchedViewportSuffix = buildCanonicalEvidenceTable(29, shortHead).replaceAll(
      '/role-codex-mobile.png',
      '/role-codex-desktop.png',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: mismatchedViewportSuffix,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    const customCrossRoleMismatch = [
      buildCanonicalEvidenceTable(29, shortHead),
      `| \`stage-daylight\` | Desktop (1024x664) | <img src="${customBaseRaw}/before/stage-daylight-mobile.png" width="280" /> | <img src="${customBaseRaw}/after/stage-daylight-mobile.png" width="280" /> | \`1.20%\` |`,
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: customCrossRoleMismatch,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    const beforeAfterFilenameMismatch = buildCanonicalEvidenceTable(29, shortHead).replace(
      '/after/stage-daylight-desktop.png',
      '/after/inspector-cyber-desktop.png',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: beforeAfterFilenameMismatch,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    // Audit Revision 2 counterexample (c): 8 unique non-canonical scenes FAIL
    const nonCanonicalScenes = ['custom-1', 'custom-2', 'custom-3', 'custom-4'];
    const nonCanonicalBody = [
      `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      '',
      '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
      '| :--- | :--- | :---: | :---: | :---: |',
      ...nonCanonicalScenes.flatMap((scene) => [
        `| \`${scene}\` | Desktop (1440x900) | <img src="${customBaseRaw}/before/${scene}-desktop.png" width="320" /> | <img src="${customBaseRaw}/after/${scene}-desktop.png" width="320" /> | \`0.00%\` |`,
        `| \`${scene}\` | Mobile (390x844) | <img src="${customBaseRaw}/before/${scene}-mobile.png" width="160" /> | <img src="${customBaseRaw}/after/${scene}-mobile.png" width="160" /> | \`0.00%\` |`,
      ]),
    ].join('\n');
    const nonCanonicalRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: nonCanonicalBody,
    });
    expect(nonCanonicalRes.ok).toBe(false);
    expect(nonCanonicalRes.errors.some((e) => e.rule === 'pr-missing-canonical-evidence-scenes')).toBe(true);

    // Audit Revision 2 counterexample (d): all diffs > 0.05% with no prose control declaration FAILS (even with HTML comment spoof)
    const highDiffNoControlBody = [
      '<!-- Redesign-PR Control Clause: spoofed hidden comment -->',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    const highDiffNoControlRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: highDiffNoControlBody,
    });
    expect(highDiffNoControlRes.ok).toBe(false);
    expect(highDiffNoControlRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence-control')).toBe(true);

    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`0.06%`' }),
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Explicit same-theme control-scene OR Redesign-PR Control Clause OR <= 0.05% canonical row PASSES
    const withSameThemeControl = [
      'Control scene: `role-codex` (same-theme control; shared top bar updated across all scenes).',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: withSameThemeControl,
      }).ok,
    ).toBe(true);

    const withRedesignControlClause = [
      '> **Redesign-PR Control Clause**: Full Desktop + Mobile shell refresh; verified via consecutive After revision pixel diffs.',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: withRedesignControlClause,
      }).ok,
    ).toBe(true);

    const sevenHighOneControlRow = buildCanonicalEvidenceTable(29, shortHead, shortHead, {
      diffText: '`14.20%`',
    }).replace('| `14.20%` |', '| `0.05%` |');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: sevenHighOneControlRow,
      }).ok,
    ).toBe(true);

    // Zero-render-delta PR with Hard Rule 9 Exemption PASSES; any non-test src/** / public/** / vite.config.* FAILS exemption
    const exemptBody = [
      '## Hard Rule 9 Visual-Evidence Exemption',
      'Zero DOM, CSS, SVG, or visible render changes (`scripts/` and `docs/` only).',
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 30,
        headRefOid: fullHead,
        files: [
          { path: 'scripts/check-factory.mjs' },
          { path: 'src/engine/__tests__/factoryHarness.test.ts' },
          { path: 'src/engine/__tests__/roles.test.ts' },
          { path: 'src/engine/__tests__/agentRuntime.test.ts' },
          { path: 'docs/factory/README.md' },
          { path: '.github/workflows/deploy-pages.yml' },
          { path: 'package.json' },
          { path: 'tsconfig.json' },
          { path: 'AGENTS.md' },
        ],
        body: exemptBody,
      }),
    ).toMatchObject({ ok: true, mode: 'rule9-exemption', renderFiles: [] });

    for (const renderPath of [
      'src/assets/portrait.svg',
      'src/new-dir/View.tsx',
      'src/engine/themes.ts',
      'public/foo.png',
      'vite.config.ts',
    ]) {
      const rejected = verifyPrEvidence({
        number: 30,
        headRefOid: fullHead,
        files: [{ path: renderPath }],
        body: exemptBody,
      });
      expect(rejected.ok, `Expected ${renderPath} to reject Hard Rule 9 exemption`).toBe(false);
      expect(rejected.mode).toBe('ui-evidence-required');
      expect(rejected.renderFiles).toEqual([renderPath]);
    }

    // Conservative branch teardown classification
    const teardown = classifyLocalBranchesForTeardown({
      checkedOutBranches: ['main', 'chore/issue-28-factory-harness-evolution'],
      localBranches: [
        { name: 'main', tip: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', isAncestorOfMain: true },
        { name: 'feat/issue-4-done', tip: '1111111111111111111111111111111111111111', isAncestorOfMain: false },
        { name: 'lance-r17/issue-12-backfill', tip: '459600589265d2b364e829d710a7eab38a3fdb4d', isAncestorOfMain: true },
        { name: 'feat/open-pr', tip: '2222222222222222222222222222222222222222', isAncestorOfMain: false },
        { name: 'feat/unmerged-or-stale', tip: '3333333333333333333333333333333333333333', isAncestorOfMain: true },
      ],
      pullRequests: [
        { number: 25, state: 'MERGED', headRefName: 'feat/issue-4-done', headRefOid: '1111111111111111111111111111111111111111' },
        { number: 13, state: 'MERGED', headRefName: 'chore/issue-12-factory-backfill-0001', headRefOid: '5d23cadb7640640fc6f9fae55cef621098b6e6e0' },
        { number: 29, state: 'OPEN', headRefName: 'feat/open-pr', headRefOid: '2222222222222222222222222222222222222222' },
      ],
      archivalMappings: [
        { branch: 'lance-r17/issue-12-backfill', prNumber: 13, expectedTip: '459600589265d2b364e829d710a7eab38a3fdb4d' },
      ],
    });
    expect(teardown.find((t) => t.branch === 'feat/issue-4-done')?.safeToDelete).toBe(true);
    expect(teardown.find((t) => t.branch === 'lance-r17/issue-12-backfill')?.status).toBe('safe-to-prune-archival-ref');
    expect(teardown.find((t) => t.branch === 'feat/open-pr')?.safeToDelete).toBe(false);
    expect(teardown.find((t) => t.branch === 'feat/unmerged-or-stale')?.safeToDelete).toBe(false);
  });

  it('C6: round-trips sync-nas-bots.sh + --check-host strictly inside a temp HOME with mocked bots and stub CLI', () => {
    withTempDir('nas-fake-home-', (tmpHome) => {
      const botsDir = path.join(tmpHome, '.orca/bots');
      const stubBinDir = path.join(tmpHome, 'bin');
      fs.mkdirSync(stubBinDir, { recursive: true });
      const cliLogPath = path.join(tmpHome, 'orca-cli.log');
      const stubOrcaPath = path.join(stubBinDir, 'orca');

      const rosterPayload = JSON.stringify({
        result: {
          bots: [
            { id: '1', name: 'NAS Orchestrator (Ara)', agent: 'antigravity' },
            { id: '2', name: 'NAS Strategist (Miro)', agent: 'pi' },
            { id: '3', name: 'NAS Creator (Zoe)', agent: 'antigravity' },
            { id: '4', name: 'NAS Builder (Kai)', agent: 'antigravity' },
            { id: '5', name: 'NAS Auditor (Leo)', agent: 'pi' },
          ],
        },
      });
      fs.writeFileSync(
        stubOrcaPath,
        `#!/usr/bin/env bash\necho "$*" >> "${cliLogPath}"\nif [[ "$1" == "bot" && "$2" == "list" ]]; then\n  cat <<'JSON'\n${rosterPayload}\nJSON\n  exit 0\nfi\nexit 0\n`,
        { mode: 0o755 },
      );

      const slugs = [
        ['nas-orchestrator-ara', 'NAS Orchestrator (Ara)', 'antigravity'],
        ['nas-strategist-miro', 'NAS Strategist (Miro)', 'pi'],
        ['nas-creator-zoe', 'NAS Creator (Zoe)', 'antigravity'],
        ['nas-builder-kai', 'NAS Builder (Kai)', 'antigravity'],
        ['nas-auditor-leo', 'NAS Auditor (Leo)', 'pi'],
      ];

      for (const [slug, name, agent] of slugs) {
        const homeDir = path.join(botsDir, slug);
        fs.mkdirSync(path.join(homeDir, 'skills/audit-checks'), { recursive: true });
        fs.mkdirSync(path.join(homeDir, 'skills/custom-unmanaged'), { recursive: true });
        fs.writeFileSync(path.join(homeDir, 'bot.json'), JSON.stringify({ id: slug, name, agent }), 'utf8');
        fs.writeFileSync(path.join(homeDir, 'MEMORY.md'), `# Memory\n- sentinel ${slug}\n`, 'utf8');
        fs.writeFileSync(path.join(homeDir, 'skills/custom-unmanaged/SKILL.md'), 'keep me intact\n', 'utf8');
        fs.writeFileSync(path.join(homeDir, 'skills/audit-checks/stale.md'), 'stale content\n', 'utf8');
      }

      execFileSync('bash', [path.join(REPO_ROOT, 'scripts/sync-nas-bots.sh')], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          HOME: tmpHome,
          ORCA_CLI_COMMAND: stubOrcaPath,
        },
        encoding: 'utf8',
      });

      const cliLog = fs.readFileSync(cliLogPath, 'utf8');
      expect(cliLog).not.toContain('automations');

      for (const [slug] of slugs) {
        const homeDir = path.join(botsDir, slug);
        expect(fs.existsSync(path.join(homeDir, 'skills/audit-checks/stale.md'))).toBe(false);
        expect(fs.readFileSync(path.join(homeDir, 'skills/custom-unmanaged/SKILL.md'), 'utf8')).toBe('keep me intact\n');
        expect(fs.readFileSync(path.join(homeDir, 'MEMORY.md'), 'utf8')).toBe(`# Memory\n- sentinel ${slug}\n`);
      }

      const passParity = checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome });
      expect(passParity.ok).toBe(true);
      expect(passParity.checkedBots).toBe(5);

      const cliOut = execFileSync(
        'node',
        [path.join(REPO_ROOT, 'scripts/check-factory.mjs'), '--check-host', '--home', tmpHome],
        { cwd: REPO_ROOT, encoding: 'utf8' },
      );
      expect(cliOut).toContain('Factory Host Parity PASSED: 5/5');

      // 1-byte SOUL drift FAILS
      const araSoul = path.join(botsDir, 'nas-orchestrator-ara/SOUL.md');
      const savedAraSoul = fs.readFileSync(araSoul, 'utf8');
      fs.writeFileSync(araSoul, `${savedAraSoul} `, 'utf8');
      expect(checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome }).errors.some((e) => e.rule === 'host-soul-drift')).toBe(true);
      fs.writeFileSync(araSoul, savedAraSoul, 'utf8');

      // Missing managed skill file FAILS
      const cardPath = path.join(botsDir, 'nas-auditor-leo/skills/audit-checks/host-config-audit.md');
      fs.unlinkSync(cardPath);
      expect(checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome }).errors.some((e) => e.rule === 'host-skill-file-missing')).toBe(true);
    });
  });

  it('C7: CI classifier skips E2E only on nonempty inert-docs ranges and forces E2E on traces, reference docs, boundary renames, and missing SHAs', () => {
    expect(isInertDocPath('docs/factory/README.md')).toBe(true);
    expect(isInertDocPath('AGENTS.md')).toBe(true);
    expect(isInertDocPath('docs/factory/traces/issue-28.jsonl')).toBe(false);
    expect(isInertDocPath('docs/reference/bot-avatars.html')).toBe(false);
    expect(isInertDocPath('src/App.tsx')).toBe(false);
    expect(isInertDocPath('scripts/check-factory.mjs')).toBe(false);
    expect(isInertDocPath('.github/workflows/deploy-pages.yml')).toBe(false);
    expect(isInertDocPath('package.json')).toBe(false);
    expect(parseNulPathList(Buffer.from('docs/a.md\0docs/b.md\0'))).toEqual(['docs/a.md', 'docs/b.md']);
    expect(classifyPathsForE2E([]).skipE2E).toBe(false);

    withTempDir('nas-ci-git-', (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);

      fs.mkdirSync(path.join(repo, 'docs/notes'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'docs/factory/traces'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'docs/reference'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'docs/notes/guide.md'), 'v1\n');
      fs.writeFileSync(path.join(repo, 'src/app.ts'), 'export const x = 1;\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'init']);
      const baseSha = runGit(repo, ['rev-parse', 'HEAD']);

      // 1. Inert docs-only push -> skipE2E: true
      fs.writeFileSync(path.join(repo, 'docs/notes/guide.md'), 'v2\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'docs only']);
      const docsSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: baseSha,
          pushAfterSha: docsSha,
        }).skipE2E,
      ).toBe(true);

      // 2. PR docs-only -> skipE2E: true
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'pull_request',
          prBaseSha: baseSha,
          prHeadSha: docsSha,
        }).skipE2E,
      ).toBe(true);

      // 3. Touching docs/factory/traces -> skipE2E: false
      fs.writeFileSync(path.join(repo, 'docs/factory/traces/issue-99.jsonl'), '{}\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'add trace']);
      const traceSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'pull_request',
          prBaseSha: docsSha,
          prHeadSha: traceSha,
        }).skipE2E,
      ).toBe(false);

      // 4. Touching docs/reference -> skipE2E: false
      fs.writeFileSync(path.join(repo, 'docs/reference/new-note.md'), 'ref\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'add reference']);
      const refSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: traceSha,
          pushAfterSha: refSha,
        }).skipE2E,
      ).toBe(false);

      // 5. Boundary rename docs/ -> src/ -> skipE2E: false
      runGit(repo, ['mv', 'docs/notes/guide.md', 'src/guide.md']);
      runGit(repo, ['commit', '-m', 'rename across boundary']);
      const renameSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: refSha,
          pushAfterSha: renameSha,
        }).skipE2E,
      ).toBe(false);

      // 6. Missing / zero SHA / non-linear push / workflow_dispatch / PR merge-checkout drift -> skipE2E: false
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: '0000000000000000000000000000000000000000',
          pushAfterSha: docsSha,
        }).skipE2E,
      ).toBe(false);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: renameSha,
          pushAfterSha: docsSha,
        }).skipE2E,
      ).toBe(false);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'workflow_dispatch',
        }).skipE2E,
      ).toBe(false);
      // Merge-checkout veto: PR diff (baseSha -> docsSha) is docs-only, but checked-out HEAD (renameSha) has src/ changes vs baseSha
      const checkoutDrift = classifyCiDiff({
        repoRoot: repo,
        eventName: 'pull_request',
        prBaseSha: baseSha,
        prHeadSha: docsSha,
      });
      expect(checkoutDrift.skipE2E).toBe(false);
      expect(checkoutDrift.reason).toBe('merge-checkout-non-inert-drift');
    });
  });
});
