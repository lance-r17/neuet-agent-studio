import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CEILINGS_REL_PATH,
  CHECK_FACTORY_MAX_LOC,
  CHECK_FACTORY_PATH,
  DEFAULT_MAX_MODULE_LOC,
  compareModuleLocRevisions,
  countPhysicalLines,
  isGovernedModulePath,
  measureGitRefModuleLocs,
  measureWorkspaceModuleLocs,
  parseModuleLocCeilingsJson,
  validateModuleLocSnapshot,
  validateRepoModuleLoc,
} from '../../../../../scripts/lib/module-loc-ratchet.mjs';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const BASELINE_6DDEAD0 = '6ddead09eb76eaa4a5a4490a2b94e8021d307aa7';

function withTempDir(prefix: string, fn: (dir: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function makeLines(count: number, eol = '\n', trailingNewline = true): string {
  if (count === 0) return '';
  const body = Array.from({ length: count }, (_, idx) => `export const l${idx + 1} = ${idx + 1};`).join(eol);
  return trailingNewline ? `${body}${eol}` : body;
}

describe('Monotonic Module-LOC Ratchet (Issue #55 Mechanism 2)', () => {
  it('enforces governed path inclusion & exclusion rules cleanly (including production fixtures)', () => {
    expect(isGovernedModulePath('apps/studio/src/App.tsx')).toBe(true);
    expect(isGovernedModulePath('apps/studio/src/engine/fixtures/nasFactoryThreads.ts')).toBe(true);
    expect(isGovernedModulePath('packages/runtime-server/src/fixtureProvider.ts')).toBe(true);
    expect(isGovernedModulePath('scripts/check-factory.mjs')).toBe(true);
    expect(isGovernedModulePath('scripts/sync-nas-bots.sh')).toBe(true);

    expect(isGovernedModulePath('apps/studio/src/vite-env.d.ts')).toBe(false);
    expect(isGovernedModulePath('apps/studio/src/engine/__tests__/engine.test.ts')).toBe(false);
    expect(isGovernedModulePath('apps/studio/src/foo.test.tsx')).toBe(false);
    expect(isGovernedModulePath('e2e/parity.spec.ts')).toBe(false);
    expect(isGovernedModulePath('node_modules/oxlint/index.mjs')).toBe(false);
    expect(isGovernedModulePath('apps/studio/dist/index.mjs')).toBe(false);
    expect(isGovernedModulePath('docs/factory/sim-ledger.jsonl')).toBe(false);
    expect(isGovernedModulePath('apps/studio/src/index.css')).toBe(false);
    expect(isGovernedModulePath('scripts/lib/module-loc-ceilings.json')).toBe(false);
    expect(isGovernedModulePath('../outside/file.ts')).toBe(false);
  });

  it('counts physical lines for LF, CRLF, final unterminated lines, blank/comment lines, and fails closed on empty/malformed inputs', () => {
    expect(countPhysicalLines('')).toBe(0);
    expect(countPhysicalLines(Buffer.alloc(0))).toBe(0);
    expect(countPhysicalLines('\n')).toBe(1);
    expect(countPhysicalLines('a')).toBe(1);
    expect(countPhysicalLines('a\n')).toBe(1);
    expect(countPhysicalLines('a\r\n')).toBe(1);
    expect(countPhysicalLines('a\nb')).toBe(2);
    expect(countPhysicalLines('a\r\nb\r\n')).toBe(2);
    expect(countPhysicalLines('// comment\n\nconst x = 1;')).toBe(3);

    expect(() => countPhysicalLines(Buffer.from([0x61, 0x00, 0x62]))).toThrow();
    expect(() => countPhysicalLines(null as unknown as string)).toThrow();
  });

  it('enforces exact 800/801 module limit and 599/600 check-factory.mjs limit (ignoring ceilings registry)', () => {
    const passSnap = validateModuleLocSnapshot({
      measuredLocs: new Map([
        ['apps/studio/src/mod800.ts', 800],
        [CHECK_FACTORY_PATH, 599],
      ]),
      ceilings: {},
    });
    expect(passSnap.ok).toBe(true);

    const failMod = validateModuleLocSnapshot({
      measuredLocs: new Map([['apps/studio/src/mod801.ts', 801]]),
      ceilings: {},
    });
    expect(failMod.ok).toBe(false);
    expect(failMod.errors.some((e) => e.rule === 'module-loc-unregistered-oversize')).toBe(true);

    const failCheckFactory = validateModuleLocSnapshot({
      measuredLocs: new Map([[CHECK_FACTORY_PATH, 600]]),
      ceilings: {},
    });
    expect(failCheckFactory.ok).toBe(false);
    expect(failCheckFactory.errors.some((e) => e.rule === 'module-loc-check-factory-cap')).toBe(true);

    const parsedForbidden = parseModuleLocCeilingsJson(
      JSON.stringify({
        version: 1,
        defaultMaxLines: DEFAULT_MAX_MODULE_LOC,
        specialCaps: { [CHECK_FACTORY_PATH]: CHECK_FACTORY_MAX_LOC },
        ceilings: { [CHECK_FACTORY_PATH]: 600 },
      }),
    );
    expect(parsedForbidden.ok).toBe(false);
    expect(
      parsedForbidden.errors.some((e) => e.rule === 'module-loc-forbidden-check-factory-exemption'),
    ).toBe(true);
  });

  it('verifies the real repo module-loc-ceilings.json against 6ddead0 baseline with equality and non-growth', () => {
    const repoRes = validateRepoModuleLoc(REPO_ROOT, {
      baseRef: BASELINE_6DDEAD0,
      requireBase: true,
    });
    expect(repoRes.ok, JSON.stringify(repoRes.errors)).toBe(true);
    expect(repoRes.skipped).toBe(false);
    expect(repoRes.checkedFiles).toBeGreaterThan(100);

    const baseGit = measureGitRefModuleLocs(REPO_ROOT, BASELINE_6DDEAD0);
    expect(baseGit.ok).toBe(true);
    expect(baseGit.hasRegistry).toBe(false);

    const reg = parseModuleLocCeilingsJson(
      fs.readFileSync(path.join(REPO_ROOT, CEILINGS_REL_PATH), 'utf8'),
    );
    expect(reg.ok).toBe(true);
    const curWs = measureWorkspaceModuleLocs(REPO_ROOT);
    expect(curWs.errors).toEqual([]);
    expect(curWs.measuredLocs.get(CHECK_FACTORY_PATH)).toBeLessThanOrEqual(CHECK_FACTORY_MAX_LOC);

    for (const [relPath, ceiling] of Object.entries(reg.ceilings)) {
      const baseLoc = baseGit.measuredLocs.get(relPath);
      const curLoc = curWs.measuredLocs.get(relPath);
      expect(baseLoc, `${relPath} missing from 6ddead0`).toBeDefined();
      expect(curLoc).toBe(ceiling);
      expect(ceiling).toBeLessThanOrEqual(baseLoc as number);
    }
  });

  it('rejects growth, unratcheted shrinks, shrink-then-regrowth, simultaneous inflation, moves/renames, reintroductions, and corrupt base registries', () => {
    // 1. Oversize equality passes, shrink without lowering ceiling fails, growth fails
    expect(
      validateModuleLocSnapshot({
        measuredLocs: new Map([['apps/studio/src/big.ts', 900]]),
        ceilings: { 'apps/studio/src/big.ts': 900 },
      }).ok,
    ).toBe(true);

    expect(
      validateModuleLocSnapshot({
        measuredLocs: new Map([['apps/studio/src/big.ts', 850]]),
        ceilings: { 'apps/studio/src/big.ts': 900 },
      }).errors.some((e) => e.rule === 'module-loc-ceiling-not-ratcheted'),
    ).toBe(true);

    expect(
      validateModuleLocSnapshot({
        measuredLocs: new Map([['apps/studio/src/big.ts', 800]]),
        ceilings: { 'apps/studio/src/big.ts': 900 },
      }).errors.some((e) => e.rule === 'module-loc-unneeded-ceiling'),
    ).toBe(true);

    // 2. Simultaneous ceiling + file inflation rejected by compareModuleLocRevisions
    const inflated = compareModuleLocRevisions({
      baseLocs: new Map([['apps/studio/src/big.ts', 900]]),
      baseCeilings: { 'apps/studio/src/big.ts': 900 },
      baseHasRegistry: true,
      candidateLocs: new Map([['apps/studio/src/big.ts', 905]]),
      candidateCeilings: { 'apps/studio/src/big.ts': 905 },
    });
    expect(inflated.ok).toBe(false);
    expect(inflated.errors.some((e) => e.rule === 'module-loc-monotonic-regression')).toBe(true);
    expect(inflated.errors.some((e) => e.rule === 'module-loc-monotonic-growth')).toBe(true);

    // 3. Shrink-then-regrowth across revisions: base=850 -> cand=860 rejected even if old 900 imagined
    const regrowth = compareModuleLocRevisions({
      baseLocs: new Map([['apps/studio/src/big.ts', 850]]),
      baseCeilings: { 'apps/studio/src/big.ts': 850 },
      baseHasRegistry: true,
      candidateLocs: new Map([['apps/studio/src/big.ts', 860]]),
      candidateCeilings: { 'apps/studio/src/big.ts': 860 },
    });
    expect(regrowth.ok).toBe(false);

    // 4. Rename/move and deletion/reintroduction cannot transfer or resurrect exemptions
    const moved = compareModuleLocRevisions({
      baseLocs: new Map([['apps/studio/src/oldBig.ts', 900]]),
      baseCeilings: { 'apps/studio/src/oldBig.ts': 900 },
      baseHasRegistry: true,
      candidateLocs: new Map([['apps/studio/src/newBig.ts', 900]]),
      candidateCeilings: { 'apps/studio/src/newBig.ts': 900 },
    });
    expect(moved.ok).toBe(false);
    expect(moved.errors.some((e) => e.rule === 'module-loc-new-or-moved-exemption')).toBe(true);

    const resurrected = compareModuleLocRevisions({
      baseLocs: new Map([['apps/studio/src/reborn.ts', 790]]),
      baseCeilings: {},
      baseHasRegistry: true,
      candidateLocs: new Map([['apps/studio/src/reborn.ts', 805]]),
      candidateCeilings: { 'apps/studio/src/reborn.ts': 805 },
    });
    expect(resurrected.ok).toBe(false);

    // 5. Real Git repo tests: symlinks not followed out-of-tree, unreadable fails closed, missing/corrupt base fails closed
    withTempDir('nas-loc-git-', (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);
      fs.mkdirSync(path.join(repo, 'apps/studio/src'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'scripts/lib'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'apps/studio/src/mod.ts'), makeLines(800), 'utf8');
      fs.writeFileSync(path.join(repo, 'scripts/lib/module-loc-ceilings.json'), '{bad json', 'utf8');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'corrupt base registry']);
      const corruptBase = runGit(repo, ['rev-parse', 'HEAD']);

      runGit(repo, ['checkout', '-b', 'feat/fix']);
      fs.writeFileSync(
        path.join(repo, CEILINGS_REL_PATH),
        JSON.stringify({
          version: 1,
          defaultMaxLines: 800,
          specialCaps: { [CHECK_FACTORY_PATH]: 599 },
          ceilings: {},
        }),
        'utf8',
      );
      runGit(repo, ['add', CEILINGS_REL_PATH]);
      runGit(repo, ['commit', '-m', 'candidate']);

      // Corrupt existing base registry MUST FAIL CLOSED (never re-bootstrap!)
      const corruptRes = validateRepoModuleLoc(repo, { baseRef: corruptBase, requireBase: true });
      expect(corruptRes.ok).toBe(false);
      expect(corruptRes.errors.some((e) => e.rule === 'module-loc-invalid-registry')).toBe(true);

      // Missing required CI base fails closed
      const missingCiBase = validateRepoModuleLoc(repo, { baseRef: '', ci: true, eventName: 'pull_request' });
      expect(missingCiBase.ok).toBe(false);
      expect(missingCiBase.errors.some((e) => e.rule === 'module-loc-missing-ci-base')).toBe(true);

      // CI push must enforce fail-closed base resolution even when origin/main === HEAD
      const missingPushBase = validateRepoModuleLoc(repo, { baseRef: '', ci: true, eventName: 'push' });
      expect(missingPushBase.ok).toBe(false);
      expect(missingPushBase.errors.some((e) => e.rule === 'module-loc-missing-ci-base')).toBe(true);

      const badPushBase = validateRepoModuleLoc(repo, { baseRef: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef', ci: true, eventName: 'push' });
      expect(badPushBase.ok).toBe(false);
      expect(badPushBase.errors.some((e) => e.rule === 'module-loc-unresolvable-base')).toBe(true);

      const zeroShaOnNonRootPush = validateRepoModuleLoc(repo, {
        baseRef: '0000000000000000000000000000000000000000',
        ci: true,
        eventName: 'push',
      });
      expect(zeroShaOnNonRootPush.ok).toBe(false);
      expect(zeroShaOnNonRootPush.errors.some((e) => e.rule === 'module-loc-missing-base')).toBe(true);

      // Contrast: parentless initial root-commit push with all-zero SHA passes snapshot-only check (still rejects >800)
      withTempDir('nas-loc-root-push-', (rootRepo) => {
        runGit(rootRepo, ['init', '-b', 'main']);
        runGit(rootRepo, ['config', 'user.name', 'Test']);
        runGit(rootRepo, ['config', 'user.email', 'test@example.com']);
        fs.mkdirSync(path.join(rootRepo, 'apps/studio/src'), { recursive: true });
        fs.mkdirSync(path.join(rootRepo, 'scripts/lib'), { recursive: true });
        fs.writeFileSync(path.join(rootRepo, 'apps/studio/src/init.ts'), makeLines(800), 'utf8');
        fs.writeFileSync(
          path.join(rootRepo, CEILINGS_REL_PATH),
          JSON.stringify({ version: 1, defaultMaxLines: 800, specialCaps: { [CHECK_FACTORY_PATH]: 599 }, ceilings: {} }),
          'utf8',
        );
        runGit(rootRepo, ['add', '.']);
        runGit(rootRepo, ['commit', '-m', 'root commit']);

        const rootOk = validateRepoModuleLoc(rootRepo, {
          baseRef: '0000000000000000000000000000000000000000',
          ci: true,
          eventName: 'push',
        });
        expect(rootOk.ok).toBe(true);
        expect(rootOk.baseOid).toBeNull();

        fs.writeFileSync(path.join(rootRepo, 'apps/studio/src/init.ts'), makeLines(805), 'utf8');
        const rootOversize = validateRepoModuleLoc(rootRepo, {
          baseRef: '0000000000000000000000000000000000000000',
          ci: true,
          eventName: 'push',
        });
        expect(rootOversize.ok).toBe(false);
        expect(rootOversize.errors.some((e) => e.rule === 'module-loc-unregistered-oversize')).toBe(true);
      });

      // Valid before SHA catches coordinated growth even when refs/remotes/origin/main === HEAD
      withTempDir('nas-loc-push-before-', (pushRepo) => {
        runGit(pushRepo, ['init', '-b', 'main']);
        runGit(pushRepo, ['config', 'user.name', 'Test']);
        runGit(pushRepo, ['config', 'user.email', 'test@example.com']);
        fs.mkdirSync(path.join(pushRepo, 'apps/studio/src'), { recursive: true });
        fs.mkdirSync(path.join(pushRepo, 'scripts/lib'), { recursive: true });
        fs.writeFileSync(path.join(pushRepo, 'apps/studio/src/big.ts'), makeLines(900), 'utf8');
        fs.writeFileSync(
          path.join(pushRepo, CEILINGS_REL_PATH),
          JSON.stringify({
            version: 1,
            defaultMaxLines: 800,
            specialCaps: { [CHECK_FACTORY_PATH]: 599 },
            ceilings: { 'apps/studio/src/big.ts': 900 },
          }),
          'utf8',
        );
        runGit(pushRepo, ['add', '.']);
        runGit(pushRepo, ['commit', '-m', 'before commit']);
        const beforeSha = runGit(pushRepo, ['rev-parse', 'HEAD']);

        fs.writeFileSync(path.join(pushRepo, 'apps/studio/src/big.ts'), makeLines(910), 'utf8');
        fs.writeFileSync(
          path.join(pushRepo, CEILINGS_REL_PATH),
          JSON.stringify({
            version: 1,
            defaultMaxLines: 800,
            specialCaps: { [CHECK_FACTORY_PATH]: 599 },
            ceilings: { 'apps/studio/src/big.ts': 910 },
          }),
          'utf8',
        );
        runGit(pushRepo, ['add', '.']);
        runGit(pushRepo, ['commit', '-m', 'inflated push commit']);
        const headSha = runGit(pushRepo, ['rev-parse', 'HEAD']);
        runGit(pushRepo, ['update-ref', 'refs/remotes/origin/main', headSha]);

        const pushRes = validateRepoModuleLoc(pushRepo, {
          baseRef: beforeSha,
          ci: true,
          eventName: 'push',
        });
        expect(pushRes.ok).toBe(false);
        expect(pushRes.baseOid).toBe(beforeSha);
        expect(pushRes.baseOid).not.toBe(headSha);
        expect(pushRes.errors.some((e) => e.rule === 'module-loc-monotonic-regression')).toBe(true);
      });

      // Git repo missing governed dirs and ceilings registry fails closed even under CI env vars
      withTempDir('nas-loc-git-empty-', (emptyGitRepo) => {
        runGit(emptyGitRepo, ['init', '-b', 'main']);
        const emptyGitRes = validateRepoModuleLoc(emptyGitRepo, {
          ci: true,
          eventName: 'pull_request',
          baseRef: BASELINE_6DDEAD0,
        });
        expect(emptyGitRes.ok).toBe(false);
        expect(emptyGitRes.skipped).toBe(false);
        expect(emptyGitRes.errors.some((e) => e.rule === 'module-loc-missing-registry')).toBe(true);
      });

      // Non-git docs-only temp fixture skips cleanly even when CI PR env vars are present
      withTempDir('nas-loc-docs-only-', (docsOnlyDir) => {
        const prevEnv = {
          CI: process.env.CI,
          GITHUB_EVENT_NAME: process.env.GITHUB_EVENT_NAME,
          FACTORY_LOC_BASE_REF: process.env.FACTORY_LOC_BASE_REF,
        };
        process.env.CI = 'true';
        process.env.GITHUB_EVENT_NAME = 'pull_request';
        process.env.FACTORY_LOC_BASE_REF = BASELINE_6DDEAD0;
        try {
          const skipRes = validateRepoModuleLoc(docsOnlyDir);
          expect(skipRes.ok).toBe(true);
          expect(skipRes.skipped).toBe(true);
          expect(skipRes.errors).toEqual([]);
        } finally {
          for (const [k, v] of Object.entries(prevEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
          }
        }
      });

      // Symlink escaping repo is safely skipped (never follows out-of-tree target)
      const outsideFile = path.join(repo, '..', `outside-${path.basename(repo)}.ts`);
      fs.writeFileSync(outsideFile, makeLines(950), 'utf8');
      try {
        fs.symlinkSync(outsideFile, path.join(repo, 'apps/studio/src/symlinked.ts'));
        const wsScan = measureWorkspaceModuleLocs(repo);
        expect(wsScan.measuredLocs.has('apps/studio/src/symlinked.ts')).toBe(false);
      } finally {
        fs.rmSync(outsideFile, { force: true });
      }
    });
  });
});
