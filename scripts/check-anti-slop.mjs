#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import oxlintPkg from 'oxlint/package.json' with { type: 'json' };
import { analyzeSourceText, sortFindings } from './lib/anti-slop-rules.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const DEFAULT_SCAN_ROOTS = ['apps', 'packages', 'scripts'];
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '.git', '__tests__', 'e2e']);
const SOURCE_EXT_RE = /\.(?:ts|tsx|mjs)$/;
const TEST_OR_DECL_RE = /(?:\.d\.ts|\.(?:test|spec)\.[^/]+)$/;

function compareCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeRelPath(repoRoot, absOrRel) {
  const abs = path.isAbsolute(absOrRel) ? absOrRel : path.resolve(repoRoot, absOrRel);
  return path.relative(repoRoot, abs).split(path.sep).join('/');
}

/**
 * Resolves the pinned standalone `oxlint` CLI entry from workspace dependencies.
 * Static JSON import keeps `oxlint` visible to `knip`, while `createRequire` resolves cleanly under both Node and Vitest.
 */
export function resolveOxlintEntryPath() {
  const req = createRequire(import.meta.url);
  const pkgJsonPath = req.resolve('oxlint/package.json');
  const rawBin = typeof oxlintPkg.bin === 'string' ? oxlintPkg.bin : oxlintPkg.bin?.oxlint;
  if (!rawBin) {
    throw new Error('oxlint/package.json is missing bin.oxlint entry.');
  }
  const resolved = path.resolve(path.dirname(pkgJsonPath), rawBin);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Resolved oxlint CLI entry does not exist: ${resolved}`);
  }
  return resolved;
}

/**
 * Collects all non-test `.ts`, `.tsx`, and `.mjs` implementation files under `apps/`, `packages/`, and `scripts/`.
 * Never follows symlinks out of tree.
 * @param {string} [repoRoot]
 * @param {string[]} [scanRoots]
 * @returns {string[]} Sorted repo-relative POSIX paths
 */
export function collectAntiSlopFiles(repoRoot = DEFAULT_REPO_ROOT, scanRoots = DEFAULT_SCAN_ROOTS) {
  const results = [];
  const resolvedRoot = fs.realpathSync(repoRoot);

  function walk(absDir) {
    if (!fs.existsSync(absDir)) return;
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch (err) {
      throw new Error(`Unable to read directory ${absDir}: ${err.message}`);
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIR_NAMES.has(entry.name)) continue;
        walk(path.join(absDir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      if (!SOURCE_EXT_RE.test(entry.name) || TEST_OR_DECL_RE.test(entry.name)) continue;
      const absFile = path.join(absDir, entry.name);
      const rel = path.relative(resolvedRoot, absFile).split(path.sep).join('/');
      results.push(rel);
    }
  }

  for (const rootSeg of scanRoots) {
    walk(path.join(resolvedRoot, rootSeg));
  }

  return Array.from(new Set(results)).sort(compareCodePoint);
}

/**
 * Spawns native `oxlint` asynchronously (no `--fix`, no writes) with `--format json`.
 * @param {{
 *   repoRoot: string;
 *   configPath: string;
 *   files: string[];
 *   oxlintBin?: string;
 * }} options
 */
export function defaultOxlintRunner({
  repoRoot,
  configPath,
  files,
  oxlintBin = resolveOxlintEntryPath(),
}) {
  return new Promise((resolve) => {
    const startMs = performance.now();
    if (!fs.existsSync(configPath)) {
      resolve({
        ok: false,
        durationMs: performance.now() - startMs,
        exitCode: 1,
        findings: [],
        error: `Missing oxlint config file: ${configPath}`,
      });
      return;
    }
    if (files.length === 0) {
      resolve({
        ok: true,
        durationMs: performance.now() - startMs,
        exitCode: 0,
        findings: [],
        error: null,
      });
      return;
    }

    const args = [oxlintBin, '-c', configPath, '--format', 'json', ...files];
    const child = spawn(process.execPath, args, {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    child.once('error', (err) => {
      resolve({
        ok: false,
        durationMs: performance.now() - startMs,
        exitCode: 1,
        findings: [],
        error: `Failed to execute oxlint: ${err.message}`,
      });
    });

    child.once('close', (code, signal) => {
      const durationMs = performance.now() - startMs;
      const stdout = Buffer.concat(stdoutChunks).toString('utf8').trim();
      const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();

      if (signal) {
        resolve({
          ok: false,
          durationMs,
          exitCode: 1,
          findings: [],
          error: `oxlint terminated by signal ${signal}${stderr ? `: ${stderr}` : ''}`,
        });
        return;
      }

      let parsed;
      try {
        parsed = stdout ? JSON.parse(stdout) : null;
      } catch (err) {
        resolve({
          ok: false,
          durationMs,
          exitCode: code ?? 1,
          findings: [],
          error: `Malformed JSON from oxlint (exit=${String(code)}): ${err.message}${stderr ? ` | stderr: ${stderr}` : ''}`,
        });
        return;
      }

      if (!parsed || !Array.isArray(parsed.diagnostics)) {
        resolve({
          ok: false,
          durationMs,
          exitCode: code ?? 1,
          findings: [],
          error: `Missing diagnostics array in oxlint JSON output (exit=${String(code)})${stderr ? `: ${stderr}` : ''}`,
        });
        return;
      }

      const findings = parsed.diagnostics.map((diag) => {
        const span = diag.labels?.[0]?.span;
        return {
          file: normalizeRelPath(repoRoot, diag.filename || 'unknown'),
          line: Number.isInteger(span?.line) ? span.line : 1,
          col: Number.isInteger(span?.column) ? span.column : 1,
          rule: String(diag.code || 'oxlint/diagnostic'),
          message: String(diag.message || 'Oxlint rule failure'),
        };
      });

      if (code !== 0 && findings.length === 0) {
        resolve({
          ok: false,
          durationMs,
          exitCode: code ?? 1,
          findings: [],
          error: `oxlint exited with code ${String(code)} without diagnostics${stderr ? `: ${stderr}` : ''}`,
        });
        return;
      }

      const engineMs =
        typeof parsed.start_time === 'number' && Number.isFinite(parsed.start_time)
          ? Number((parsed.start_time * 1000).toFixed(2))
          : null;

      resolve({
        ok: findings.length === 0 && code === 0,
        durationMs,
        engineDurationMs: engineMs,
        exitCode: code ?? 0,
        findings,
        error: null,
      });
    });
  });
}

function runAstPass(repoRoot, files) {
  const startMs = performance.now();
  const findings = [];
  for (const relPath of files) {
    const absPath = path.join(repoRoot, relPath);
    let sourceText;
    try {
      sourceText = fs.readFileSync(absPath, 'utf8');
    } catch (err) {
      findings.push({
        file: relPath,
        line: 1,
        col: 1,
        rule: 'anti-slop/io-error',
        message: `Unable to read file: ${err.message}`,
      });
      continue;
    }
    findings.push(...analyzeSourceText({ relPath, sourceText }));
  }
  return {
    durationMs: performance.now() - startMs,
    findings,
  };
}

/**
 * Runs native `oxlint` and bounded single-pass TypeScript AST anti-slop checks in parallel.
 * Fails closed on any lint violation, parse error, IO error, missing binary, or subprocess failure.
 * @param {{
 *   repoRoot?: string;
 *   configPath?: string;
 *   files?: string[];
 *   scanRoots?: string[];
 *   oxlintBin?: string;
 *   oxlintRunner?: typeof defaultOxlintRunner;
 * }} [options]
 */
export async function runAntiSlopCheck({
  repoRoot = DEFAULT_REPO_ROOT,
  configPath = path.join(repoRoot, '.oxlintrc.json'),
  files = null,
  scanRoots = DEFAULT_SCAN_ROOTS,
  oxlintBin = undefined,
  oxlintRunner = defaultOxlintRunner,
} = {}) {
  const totalStartMs = performance.now();
  let targetFiles;
  try {
    targetFiles = Array.isArray(files) ? [...files].sort(compareCodePoint) : collectAntiSlopFiles(repoRoot, scanRoots);
  } catch (err) {
    const totalDurationMs = performance.now() - totalStartMs;
    return {
      ok: false,
      checkedFiles: 0,
      findings: [
        {
          file: '.',
          line: 1,
          col: 1,
          rule: 'anti-slop/io-error',
          message: err.message,
        },
      ],
      timings: { totalDurationMs, oxlintDurationMs: 0, astDurationMs: 0 },
    };
  }

  if (targetFiles.length === 0 && !Array.isArray(files)) {
    const totalDurationMs = performance.now() - totalStartMs;
    return {
      ok: false,
      checkedFiles: 0,
      findings: [
        {
          file: '.',
          line: 1,
          col: 1,
          rule: 'anti-slop/empty-scope',
          message: `Discovered 0 implementation files under ${scanRoots.join(', ')}`,
        },
      ],
      timings: { totalDurationMs, oxlintDurationMs: 0, astDurationMs: 0 },
    };
  }

  let resolvedBin = oxlintBin;
  if (!resolvedBin && oxlintRunner === defaultOxlintRunner) {
    try {
      resolvedBin = resolveOxlintEntryPath();
    } catch (err) {
      const totalDurationMs = performance.now() - totalStartMs;
      return {
        ok: false,
        checkedFiles: targetFiles.length,
        findings: [
          {
            file: 'package.json',
            line: 1,
            col: 1,
            rule: 'anti-slop/oxlint-error',
            message: err.message,
          },
        ],
        timings: { totalDurationMs, oxlintDurationMs: 0, astDurationMs: 0 },
      };
    }
  }

  // Launch native oxlint subprocess first so AST parsing executes concurrently while oxlint runs.
  const oxlintPromise = oxlintRunner({
    repoRoot,
    configPath,
    files: targetFiles,
    oxlintBin: resolvedBin,
  });
  const astRes = runAstPass(repoRoot, targetFiles);
  const oxlintRes = await oxlintPromise;

  const combined = [...astRes.findings, ...oxlintRes.findings];
  if (oxlintRes.error) {
    combined.push({
      file: '.oxlintrc.json',
      line: 1,
      col: 1,
      rule: 'anti-slop/oxlint-error',
      message: oxlintRes.error,
    });
  } else if (!oxlintRes.ok && oxlintRes.findings.length === 0) {
    combined.push({
      file: '.oxlintrc.json',
      line: 1,
      col: 1,
      rule: 'anti-slop/oxlint-error',
      message: `oxlint failed with exit code ${String(oxlintRes.exitCode)}.`,
    });
  }

  const findings = sortFindings(combined);
  const totalDurationMs = performance.now() - totalStartMs;

  return {
    ok: findings.length === 0,
    checkedFiles: targetFiles.length,
    findings,
    timings: {
      totalDurationMs: Number(totalDurationMs.toFixed(2)),
      oxlintDurationMs: Number(oxlintRes.durationMs.toFixed(2)),
      oxlintEngineMs: oxlintRes.engineDurationMs ?? null,
      astDurationMs: Number(astRes.durationMs.toFixed(2)),
    },
  };
}

function parseCliArgs(argv) {
  let json = false;
  let repoRoot = DEFAULT_REPO_ROOT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--timings') {
      // Timings are always printed; flag accepted for CLI explicitness.
    } else if (arg === '--repo-root' && argv[i + 1]) {
      repoRoot = path.resolve(argv[++i]);
    } else {
      return { ok: false, error: `Unknown option "${arg}".` };
    }
  }
  return { ok: true, json, repoRoot };
}

async function runCli() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (!cli.ok) {
    console.error(`Anti-Slop Lint CLI Error: ${cli.error}`);
    process.exit(1);
  }
  const result = await runAntiSlopCheck({ repoRoot: cli.repoRoot });
  if (cli.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
  }
  if (!result.ok) {
    console.error(
      `Anti-Slop Gate FAILED (${result.findings.length} finding(s) across ${result.checkedFiles} files in ${result.timings.totalDurationMs}ms; oxlint=${result.timings.oxlintDurationMs}ms${result.timings.oxlintEngineMs !== null ? ` (engine=${result.timings.oxlintEngineMs}ms)` : ''}, ast=${result.timings.astDurationMs}ms):`,
    );
    for (const f of result.findings) {
      console.error(`  ${f.file}:${f.line}:${f.col} [${f.rule}] ${f.message}`);
    }
    process.exit(1);
  }
  console.log(
    `Anti-Slop Gate PASSED: ${result.checkedFiles} files checked in ${result.timings.totalDurationMs}ms (oxlint=${result.timings.oxlintDurationMs}ms${result.timings.oxlintEngineMs !== null ? ` (engine=${result.timings.oxlintEngineMs}ms)` : ''}, ast=${result.timings.astDurationMs}ms).`,
  );
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  runCli().catch((err) => {
    console.error(`Anti-Slop Gate ERROR: ${err.message}`);
    process.exit(1);
  });
}
