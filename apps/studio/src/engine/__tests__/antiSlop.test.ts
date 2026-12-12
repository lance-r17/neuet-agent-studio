import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runPreAudit } from '../../../../../scripts/check-factory.mjs';
import {
  collectAntiSlopFiles,
  runAntiSlopCheck,
} from '../../../../../scripts/check-anti-slop.mjs';
import { analyzeSourceText } from '../../../../../scripts/lib/anti-slop-rules.mjs';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const OXLINT_CONFIG = path.join(REPO_ROOT, '.oxlintrc.json');

function withTempDir(prefix: string, fn: (dir: string) => Promise<void> | void): Promise<void> | void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  try {
    const res = fn(dir);
    if (res && typeof (res as Promise<void>).then === 'function') {
      return (res as Promise<void>).finally(cleanup);
    }
    cleanup();
  } catch (err) {
    cleanup();
    throw err;
  }
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

describe('Anti-Slop Gate & Oxlint Static Analysis (Issue #55 Mechanism 1)', () => {
  it('enforces Rule 1 & Rule 2: rejects chained/escape casts, requires adjacent SAFETY comment, allows as const / satisfies / !', () => {
    const chained = analyzeSourceText({
      relPath: 'apps/studio/src/sample.ts',
      sourceText: `
        const a = (raw as unknown) as string;
        const b = raw as any;
        const c = raw as unknown;
        const tmp = raw as unknown;
        const d = tmp as number;
        const e = (<unknown>raw) as number;
        const missingComment = val as Foo;
        // SAFETY:
        const emptySafety = val as Foo;
        // SAFETY: covers only assertion one
        const one = a1 as Foo; const two = a2 as Bar;
        // SAFETY: separated by blank line

        const gapped = a3 as Foo;
      `,
    });

    const rules = chained.map((f) => f.rule);
    expect(rules.filter((r) => r === 'anti-slop/no-chained-or-escape-assertion').length).toBeGreaterThanOrEqual(4);
    expect(rules.filter((r) => r === 'anti-slop/require-assertion-safety-comment').length).toBeGreaterThanOrEqual(4);

    const allowed = analyzeSourceText({
      relPath: 'apps/studio/src/clean.ts',
      sourceText: `
        const literal = ['a', 'b'] as const;
        const typed: string = 'hello';
        const sat = { id: 'x' } satisfies { id: string };
        const str = 'x as unknown as Foo';
        // SAFETY: validated upstream by zod-free parser
        const directOk = raw as Foo;
        const inlineOk = /* SAFETY: DOM handler event target */ ev.target as HTMLElement | null;
        const nonNull = maybeEl!.id;
        export { literal, typed, sat, str, directOk, inlineOk, nonNull };
      `,
    });
    expect(allowed).toEqual([]);
  });

  it('enforces Rule 3: rejects unannotated unknown return leakage across aliases and accepts explicit return types or narrowing', () => {
    const bad = analyzeSourceText({
      relPath: 'apps/studio/src/leak.ts',
      sourceText: `
        export function leakParam(x: unknown) {
          return x;
        }
        export function leakAlias(x: unknown) {
          const inner = x;
          return inner;
        }
        export async function leakAsync(p: Promise<unknown>) {
          const val = await p;
          return val;
        }
        export const leakArrow = (x: unknown) => (x);
        function localHelper(v: unknown) {
          return v;
        }
        export { localHelper };
        export default function defaultLeak(z: unknown) {
          return z;
        }
      `,
    });
    expect(bad.filter((f) => f.rule === 'anti-slop/no-unknown-export-return').length).toBe(6);

    const good = analyzeSourceText({
      relPath: 'apps/studio/src/okUnknown.ts',
      sourceText: `
        export function explicitUnknown(x: unknown): unknown {
          return x;
        }
        export async function explicitPromise(p: Promise<unknown>): Promise<unknown> {
          return await p;
        }
        export function narrowedString(x: unknown): string {
          return typeof x === 'string' ? x : '';
        }
        export const explicitArrow: (x: unknown) => number = () => 1;
      `,
    });
    expect(good).toEqual([]);
  });

  it('enforces Rule 4: rejects in-loop self-spread accumulation while allowing snapshots, distinct objects, and nested callbacks', () => {
    const bad = analyzeSourceText({
      relPath: 'apps/studio/src/loops.ts',
      sourceText: `
        export function accumulate(items: string[]): Record<string, string> {
          let acc: Record<string, string> = {};
          let arr: string[] = [];
          const box = { nested: {} as /* SAFETY: test fixture */ Record<string, number> };
          for (const item of items) {
            acc = { ...acc, [item]: item };
            arr = [...(arr), item];
            box.nested = { ...box.nested, [item]: 1 };
          }
          let i = 0;
          while (i < items.length) {
            arr = [...arr, items[i]];
            i += 1;
          }
          return acc;
        }
      `,
    });
    expect(bad.filter((f) => f.rule === 'anti-slop/no-loop-self-spread')).toHaveLength(4);

    const good = analyzeSourceText({
      relPath: 'apps/studio/src/safeLoops.ts',
      sourceText: `
        export function safeLoops(items: string[], template: Record<string, number>) {
          const handlers: Array<() => number[]> = [];
          for (const item of items) {
            const snapshot = { ...template, [item]: 1 };
            handlers.push(() => {
              let inner = [1];
              inner = [...inner, 2];
              return snapshot[item] ? inner : [];
            });
          }
          return handlers;
        }
      `,
    });
    expect(good).toEqual([]);
  });

  it('enforces Rule 5: rejects empty, comment-only, and swallow-only catches while allowing typed fallbacks or cleanup', () => {
    const bad = analyzeSourceText({
      relPath: 'apps/studio/src/catches.ts',
      sourceText: `
        export async function badCatches(fn: () => Promise<void>) {
          try { await fn(); } catch {}
          try { await fn(); } catch { /* ignore */ }
          try { await fn(); } catch { return; }
          await fn().catch(() => {});
          await fn().catch(() => undefined);
        }
      `,
    });
    expect(bad.filter((f) => f.rule === 'anti-slop/no-swallowed-catch')).toHaveLength(5);

    const good = analyzeSourceText({
      relPath: 'apps/studio/src/goodCatches.ts',
      sourceText: `
        export async function goodCatches(fn: () => Promise<string>): Promise<string | null> {
          try {
            return await fn();
          } catch {
            return null;
          }
        }
      `,
    });
    expect(good).toEqual([]);
  });

  it('enforces Rule 6 & Rule 7 + real oxlint React Hooks rules and script vs app console.log scoping', async () => {
    await withTempDir('nas-oxlint-fixtures-', async (tmpDir) => {
      fs.mkdirSync(path.join(tmpDir, 'apps/studio/src'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'packages/runtime-server/src'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'scripts'), { recursive: true });

      fs.writeFileSync(
        path.join(tmpDir, 'apps/studio/src/hooksBad.tsx'),
        `import React, { useEffect as useAliasEffect, useState } from 'react';
        export function BadHooks({ flag, depVal }: { flag: boolean; depVal: number }) {
          if (flag) {
            const [bad] = useState(0);
            void bad;
          }
          const [count, setCount] = useState(0);
          useAliasEffect(() => {
            setCount(1);
          });
          React.useEffect(() => {
            console.log('render', depVal);
          }, []);
          console?.log('opt');
          console['log']('computed');
          globalThis.console.log('global');
          return <div>{count}</div>;
        }
        `,
        'utf8',
      );

      fs.writeFileSync(
        path.join(tmpDir, 'packages/runtime-server/src/goodRuntime.ts'),
        `export function logWithParam(console: { log: (m: string) => void }, depVal: number) {
          console.log('shadowed param allowed ' + String(depVal));
        }
        `,
        'utf8',
      );

      fs.writeFileSync(
        path.join(tmpDir, 'scripts/cliTool.mjs'),
        `export function printReport() {
          console.log('CLI logging in scripts/** is explicitly permitted');
        }
        `,
        'utf8',
      );

      const files = collectAntiSlopFiles(tmpDir);
      expect(files).toEqual([
        'apps/studio/src/hooksBad.tsx',
        'packages/runtime-server/src/goodRuntime.ts',
        'scripts/cliTool.mjs',
      ]);

      const res = await runAntiSlopCheck({
        repoRoot: tmpDir,
        configPath: OXLINT_CONFIG,
        files,
      });

      expect(res.ok).toBe(false);
      const rules = res.findings.map((f) => `${f.file}:${f.rule}`);
      expect(rules).toContain('apps/studio/src/hooksBad.tsx:react-hooks(rules-of-hooks)');
      expect(rules).toContain('apps/studio/src/hooksBad.tsx:react-hooks(exhaustive-deps)');
      expect(rules).toContain('apps/studio/src/hooksBad.tsx:anti-slop/no-unguarded-effect-setter');
      expect(
        res.findings.filter(
          (f) => f.file === 'apps/studio/src/hooksBad.tsx' && f.rule === 'anti-slop/no-runtime-console-log',
        ),
      ).toHaveLength(4);
      expect(res.findings.some((f) => f.file === 'packages/runtime-server/src/goodRuntime.ts')).toBe(false);
      expect(res.findings.some((f) => f.file === 'scripts/cliTool.mjs')).toBe(false);

      // Clean hooks without unconditional setter loops pass both AST and oxlint checks
      const guardedAst = analyzeSourceText({
        relPath: 'apps/studio/src/guarded.tsx',
        sourceText: `import { useEffect, useState } from 'react';
        export function Guarded({ depVal }: { depVal: number }) {
          const [count, setCount] = useState(0);
          useEffect(() => {
            if (depVal > 10) setCount(depVal);
          });
          return <div>{count}</div>;
        }`,
      });
      expect(guardedAst).toEqual([]);

      fs.writeFileSync(
        path.join(tmpDir, 'apps/studio/src/hooksOk.tsx'),
        `import { useEffect, useState } from 'react';
        export function OkHooks({ depVal }: { depVal: number }) {
          const [count, setCount] = useState(0);
          useEffect(() => {
            void count;
          });
          useEffect(() => {
            if (depVal > 10) setCount(depVal);
          }, [depVal]);
          return <div>{count}</div>;
        }
        `,
        'utf8',
      );
      const okRes = await runAntiSlopCheck({
        repoRoot: tmpDir,
        configPath: OXLINT_CONFIG,
        files: ['apps/studio/src/hooksOk.tsx'],
      });
      expect(okRes.ok, JSON.stringify(okRes.findings)).toBe(true);
    });
  });

  it('fails closed on syntax parse errors and missing/failed oxlint subprocess', async () => {
    const parseErr = analyzeSourceText({
      relPath: 'apps/studio/src/broken.ts',
      sourceText: 'export function broken( { return ;; ',
    });
    expect(parseErr.some((f) => f.rule === 'anti-slop/parse-error')).toBe(true);

    await withTempDir('nas-oxlint-failclosed-', async (tmpDir) => {
      fs.mkdirSync(path.join(tmpDir, 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'scripts/ok.mjs'), 'export const x = 1;\n', 'utf8');

      const missingBin = await runAntiSlopCheck({
        repoRoot: tmpDir,
        configPath: OXLINT_CONFIG,
        files: ['scripts/ok.mjs'],
        oxlintBin: path.join(tmpDir, 'does-not-exist'),
      });
      expect(missingBin.ok).toBe(false);
      expect(missingBin.findings.some((f) => f.rule === 'anti-slop/oxlint-error')).toBe(true);

      const badSubproc = await runAntiSlopCheck({
        repoRoot: tmpDir,
        configPath: OXLINT_CONFIG,
        files: ['scripts/ok.mjs'],
        oxlintRunner: async () => ({
          ok: false,
          durationMs: 1,
          exitCode: 2,
          findings: [],
          error: 'Simulated oxlint crash',
        }),
      });
      expect(badSubproc.ok).toBe(false);
      expect(badSubproc.findings.some((f) => f.rule === 'anti-slop/oxlint-error')).toBe(true);
    });
  });

  it('wires --pre-audit to fail closed on dirty lint-affecting files, HEAD mismatch, or anti-slop failure while keeping --json valid', async () => {
    await withTempDir('nas-preaudit-lint-', async (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);
      fs.writeFileSync(path.join(repo, 'GLOSSARY.md'), '# Glossary\n', 'utf8');
      fs.mkdirSync(path.join(repo, 'scripts/lib'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'apps/studio/src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'apps/studio/src/ok.ts'), 'export const ok = 1;\n', 'utf8');
      fs.writeFileSync(
        path.join(repo, 'scripts/lib/module-loc-ceilings.json'),
        JSON.stringify({ version: 1, defaultMaxLines: 800, specialCaps: { 'scripts/check-factory.mjs': 599 }, ceilings: {} }),
        'utf8',
      );
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'base']);
      const baseSha = runGit(repo, ['rev-parse', 'HEAD']);

      runGit(repo, ['checkout', '-b', 'feat/test']);
      fs.writeFileSync(path.join(repo, 'apps/studio/src/ok.ts'), 'export const ok = 2;\n', 'utf8');
      runGit(repo, ['add', 'apps/studio/src/ok.ts']);
      runGit(repo, ['commit', '-m', 'head']);
      const headSha = runGit(repo, ['rev-parse', 'HEAD']);

      const draftPath = path.join(repo, 'draft.md');
      fs.writeFileSync(
        draftPath,
        '## Hard Rule 9 Visual-Evidence Exemption\n\nNon-render test fixture note.\n',
        'utf8',
      );

      // 1. Failing lintRunner triggers --pre-audit failure while --json stdout remains clean
      const failedLint = runPreAudit({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: headSha,
        textFile: draftPath,
        lintRunner: () => ({
          ok: false,
          checkedFiles: 1,
          findings: [{ file: 'apps/studio/src/ok.ts', line: 1, col: 1, rule: 'anti-slop/no-runtime-console-log', message: 'bad log' }],
        }),
      });
      expect(failedLint.ok).toBe(false);
      expect(failedLint.antiSlop?.ok).toBe(false);
      expect(failedLint.errors.some((e) => e.rule === 'anti-slop/no-runtime-console-log')).toBe(true);

      // 2. Dirty lint-affecting file fails closed BEFORE running lint
      fs.writeFileSync(path.join(repo, 'apps/studio/src/uncommitted.ts'), 'export const dirty = 1;\n', 'utf8');
      let lintCalls = 0;
      const dirtyFail = runPreAudit({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: headSha,
        textFile: draftPath,
        lintRunner: () => {
          lintCalls += 1;
          return { ok: true, checkedFiles: 1, findings: [] };
        },
      });
      expect(dirtyFail.ok).toBe(false);
      expect(dirtyFail.errors.some((e) => e.rule === 'pre-audit-dirty-lint-tree')).toBe(true);
      expect(lintCalls).toBe(0);
      fs.rmSync(path.join(repo, 'apps/studio/src/uncommitted.ts'));

      // 3. CLI --pre-audit --json emits pure parseable JSON even when failing on dirty working tree
      fs.writeFileSync(path.join(repo, 'apps/studio/src/uncommitted.ts'), 'export const dirty = 2;\n', 'utf8');
      runGit(repo, ['checkout', headSha]);
      let cliStdout = '';
      let cliExit = 0;
      try {
        execFileSync(
          'node',
          [
            path.join(REPO_ROOT, 'scripts/check-factory.mjs'),
            '--repo-root',
            repo,
            '--pre-audit',
            '--base',
            baseSha,
            '--head',
            headSha,
            '--text-file',
            draftPath,
            '--json',
          ],
          { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
        );
      } catch (err: unknown) {
        const e = err as { status?: number; stdout?: string };
        cliExit = e.status ?? 1;
        cliStdout = String(e.stdout ?? '');
      }
      expect(cliExit).not.toBe(0);
      const parsedCli = JSON.parse(cliStdout) as { ok: boolean; errors: Array<{ rule: string }> };
      expect(parsedCli.ok).toBe(false);
      expect(parsedCli.errors.some((e) => e.rule === 'pre-audit-dirty-lint-tree')).toBe(true);
      fs.rmSync(path.join(repo, 'apps/studio/src/uncommitted.ts'));

      // 4. HEAD mismatch before offline lint fails closed
      runGit(repo, ['checkout', baseSha]);
      const mismatchFail = runPreAudit({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: headSha,
        textFile: draftPath,
        lintRunner: () => ({ ok: true, checkedFiles: 1, findings: [] }),
      });
      expect(mismatchFail.ok).toBe(false);
      expect(mismatchFail.errors.some((e) => e.rule === 'pre-audit-head-mismatch')).toBe(true);
    });
  });
});
