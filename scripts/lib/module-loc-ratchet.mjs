import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_ZERO_40_RE,
  REPO_ROOT,
  compareCodePoint,
  defaultGitExec,
  makeIssue,
} from './factory-check-support.mjs';

export const DEFAULT_MAX_MODULE_LOC = 800;
export const CHECK_FACTORY_PATH = 'scripts/check-factory.mjs';
export const CHECK_FACTORY_MAX_LOC = 599;
export const CEILINGS_REL_PATH = 'scripts/lib/module-loc-ceilings.json';

const GOVERNED_ROOTS = ['apps', 'packages', 'scripts'];
const EXCLUDED_SEGMENTS = new Set(['__tests__', 'e2e', 'node_modules', 'dist', '.git']);
const GOVERNED_EXT_RE = /\.(?:ts|tsx|mjs|sh)$/;
const EXCLUDED_FILE_RE = /(?:\.d\.ts|\.(?:test|spec)\.[^/]+)$/;

function normalizeModuleRelPath(relPath) {
  return String(relPath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

/**
 * Determines whether a repo-relative POSIX path is governed by the module LOC ratchet.
 * Includes production `fixtures/` files; excludes tests, `.d.ts`, `e2e/`, build artifacts, and data/docs.
 */
export function isGovernedModulePath(rawRelPath) {
  const relPath = normalizeModuleRelPath(rawRelPath);
  if (!relPath || relPath.startsWith('/')) return false;
  const segments = relPath.split('/');
  if (segments.length < 2 || !GOVERNED_ROOTS.includes(segments[0])) return false;
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || EXCLUDED_SEGMENTS.has(seg)) {
      return false;
    }
  }
  if (!GOVERNED_EXT_RE.test(relPath)) return false;
  if (EXCLUDED_FILE_RE.test(relPath)) return false;
  return true;
}

/**
 * Counts physical lines cleanly: blank lines + comments included, CRLF counted once,
 * empty content = 0, unterminated final line counted once. Throws on invalid/binary input.
 * @param {Buffer | string} input
 */
export function countPhysicalLines(input) {
  let text;
  if (Buffer.isBuffer(input)) {
    if (input.includes(0)) {
      throw new Error('Malformed binary/NUL bytes in governed source file.');
    }
    text = input.toString('utf8');
  } else if (typeof input === 'string') {
    if (input.includes('\u0000')) {
      throw new Error('Malformed NUL byte in governed source file.');
    }
    text = input;
  } else {
    throw new Error(`Unsupported line-count input type: ${typeof input}`);
  }

  if (text.length === 0) return 0;
  const normalized = text.replace(/\r\n/g, '\n');
  const body = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return body.split('\n').length;
}

/**
 * Parses and strictly validates `scripts/lib/module-loc-ceilings.json`.
 */
export function parseModuleLocCeilingsJson(rawText, relPath = CEILINGS_REL_PATH) {
  const errors = [];
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    errors.push(
      makeIssue(relPath, 1, 'json', 'module-loc-invalid-registry', `Malformed ceilings registry JSON: ${err.message}`),
    );
    return { ok: false, data: null, ceilings: {}, errors };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    errors.push(
      makeIssue(relPath, 1, 'registry', 'module-loc-invalid-registry', 'Ceilings registry must be a JSON object.'),
    );
    return { ok: false, data: null, ceilings: {}, errors };
  }

  if (parsed.version !== 1) {
    errors.push(
      makeIssue(relPath, 1, 'version', 'module-loc-invalid-registry', `Expected ceilings registry version=1, got ${String(parsed.version)}.`),
    );
  }
  if (parsed.defaultMaxLines !== DEFAULT_MAX_MODULE_LOC) {
    errors.push(
      makeIssue(relPath, 1, 'defaultMaxLines', 'module-loc-invalid-registry', `Expected defaultMaxLines=${DEFAULT_MAX_MODULE_LOC}, got ${String(parsed.defaultMaxLines)}.`),
    );
  }
  if (
    !parsed.specialCaps ||
    typeof parsed.specialCaps !== 'object' ||
    Array.isArray(parsed.specialCaps) ||
    parsed.specialCaps[CHECK_FACTORY_PATH] !== CHECK_FACTORY_MAX_LOC
  ) {
    errors.push(
      makeIssue(
        relPath,
        1,
        'specialCaps',
        'module-loc-invalid-registry',
        `Expected specialCaps["${CHECK_FACTORY_PATH}"]=${CHECK_FACTORY_MAX_LOC}.`,
      ),
    );
  }

  const rawCeilings = parsed.ceilings;
  if (!rawCeilings || typeof rawCeilings !== 'object' || Array.isArray(rawCeilings)) {
    errors.push(
      makeIssue(relPath, 1, 'ceilings', 'module-loc-invalid-registry', 'Ceilings registry requires a plain "ceilings" object.'),
    );
    return { ok: false, data: null, ceilings: {}, errors };
  }

  const keys = Object.keys(rawCeilings);
  const ceilings = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (i > 0 && compareCodePoint(keys[i - 1], key) >= 0) {
      errors.push(
        makeIssue(relPath, 1, key, 'module-loc-unsorted-registry', `Registry keys must be sorted by code-point ("${keys[i - 1]}" before "${key}").`),
      );
    }
    if (key === CHECK_FACTORY_PATH) {
      errors.push(
        makeIssue(
          relPath,
          1,
          key,
          'module-loc-forbidden-check-factory-exemption',
          `${CHECK_FACTORY_PATH} must not appear in module-loc-ceilings.json (hard cap <= ${CHECK_FACTORY_MAX_LOC}).`,
        ),
      );
      continue;
    }
    if (!isGovernedModulePath(key) || normalizeModuleRelPath(key) !== key) {
      errors.push(
        makeIssue(relPath, 1, key, 'module-loc-invalid-registry-path', `Invalid or non-governed ceiling key "${key}".`),
      );
      continue;
    }
    const ceiling = rawCeilings[key];
    if (!Number.isSafeInteger(ceiling) || ceiling <= DEFAULT_MAX_MODULE_LOC) {
      errors.push(
        makeIssue(
          relPath,
          1,
          key,
          'module-loc-invalid-ceiling-value',
          `Ceiling for "${key}" must be an integer > ${DEFAULT_MAX_MODULE_LOC}, got ${String(ceiling)}.`,
        ),
      );
      continue;
    }
    ceilings[key] = ceiling;
  }

  return { ok: errors.length === 0, data: parsed, ceilings, errors };
}

/**
 * Walks `apps/`, `packages/`, and `scripts/` on disk without following symlinks.
 */
export function measureWorkspaceModuleLocs(repoRoot) {
  const errors = [];
  const rawEntries = [];
  const resolvedRoot = fs.realpathSync(repoRoot);

  function walk(absDir) {
    if (!fs.existsSync(absDir)) return;
    let dirents;
    try {
      dirents = fs.readdirSync(absDir, { withFileTypes: true });
    } catch (err) {
      const relDir = normalizeModuleRelPath(path.relative(repoRoot, absDir));
      errors.push(makeIssue(relDir || '.', 1, 'directory', 'module-loc-unreadable-dir', `Unable to read directory: ${err.message}`));
      return;
    }
    dirents.sort((a, b) => compareCodePoint(a.name, b.name));
    for (const dirent of dirents) {
      if (dirent.isSymbolicLink()) continue;
      const abs = path.join(absDir, dirent.name);
      if (dirent.isDirectory()) {
        if (EXCLUDED_SEGMENTS.has(dirent.name)) continue;
        walk(abs);
        continue;
      }
      if (!dirent.isFile()) continue;
      const relPath = normalizeModuleRelPath(path.relative(repoRoot, abs));
      if (!isGovernedModulePath(relPath)) continue;
      try {
        const realFile = fs.realpathSync(abs);
        if (realFile !== resolvedRoot && !realFile.startsWith(resolvedRoot + path.sep)) {
          errors.push(makeIssue(relPath, 1, 'path', 'module-loc-symlink-escape', 'Refusing file escaping repository root.'));
          continue;
        }
        const buf = fs.readFileSync(abs);
        const lines = countPhysicalLines(buf);
        rawEntries.push([relPath, lines]);
      } catch (err) {
        errors.push(makeIssue(relPath, 1, 'file', 'module-loc-unreadable-file', `Unable to count lines for "${relPath}": ${err.message}`));
      }
    }
  }

  for (const rootName of GOVERNED_ROOTS) {
    walk(path.join(repoRoot, rootName));
  }

  rawEntries.sort((a, b) => compareCodePoint(a[0], b[0]));
  return { measuredLocs: new Map(rawEntries), errors };
}

function parseGitTreeEntries(treeStdout) {
  const records = [];
  const rawRecords = Buffer.from(treeStdout).toString('utf8').split('\0');
  for (const record of rawRecords) {
    if (!record) continue;
    const tabIdx = record.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = record.slice(0, tabIdx);
    const relPath = normalizeModuleRelPath(record.slice(tabIdx + 1));
    const [mode, type, oid] = meta.split(' ');
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) continue;
    if (!isGovernedModulePath(relPath)) continue;
    records.push({ relPath, oid });
  }
  records.sort((a, b) => compareCodePoint(a.relPath, b.relPath));
  return records;
}

function readGitBlobsBatch(repoRoot, oidList, gitRunner) {
  const byOid = new Map();
  if (oidList.length === 0) return { ok: true, byOid };
  const input = `${oidList.join('\n')}\n`;
  const res = gitRunner(repoRoot, ['cat-file', '--batch'], { input });
  if (!res.ok) {
    return { ok: false, byOid, error: res.stderr || 'git cat-file --batch failed' };
  }
  const buf = Buffer.from(res.stdout);
  let offset = 0;
  for (const expectedOid of oidList) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) {
      return { ok: false, byOid, error: `Truncated git cat-file header for ${expectedOid}` };
    }
    const header = buf.subarray(offset, nl).toString('utf8');
    const parts = header.split(' ');
    if (parts[1] === 'missing') {
      return { ok: false, byOid, error: `Missing git blob ${expectedOid}` };
    }
    const size = Number(parts[2]);
    if (!Number.isSafeInteger(size) || size < 0 || nl + 1 + size > buf.length) {
      return { ok: false, byOid, error: `Malformed git cat-file blob size for ${expectedOid}` };
    }
    const content = buf.subarray(nl + 1, nl + 1 + size);
    byOid.set(expectedOid, content);
    offset = nl + 1 + size + 1;
  }
  return { ok: true, byOid };
}

/**
 * Measures all governed module physical LOCs and reads `module-loc-ceilings.json` at a frozen Git revision.
 * @param {string} repoRoot
 * @param {string} gitRef
 * @param {(repoRoot: string, args: string[], options?: any) => { ok: boolean; stdout: Buffer; stderr?: string }} [gitRunner]
 */
export function measureGitRefModuleLocs(repoRoot, gitRef, gitRunner = defaultGitExec) {
  const errors = [];
  const lsRes = gitRunner(repoRoot, ['ls-tree', '-r', '-z', '--full-tree', gitRef, '--', ...GOVERNED_ROOTS]);
  if (!lsRes.ok) {
    errors.push(
      makeIssue(CEILINGS_REL_PATH, 1, 'git', 'module-loc-git-tree-failed', `Unable to read Git tree for ${gitRef}: ${lsRes.stderr || 'unknown error'}`),
    );
    return { ok: false, measuredLocs: new Map(), hasRegistry: false, ceilingsData: null, ceilings: {}, errors };
  }

  const entries = parseGitTreeEntries(lsRes.stdout);
  const regCheckRes = gitRunner(repoRoot, ['ls-tree', '-z', '--full-tree', gitRef, '--', CEILINGS_REL_PATH]);
  if (!regCheckRes.ok) {
    errors.push(
      makeIssue(CEILINGS_REL_PATH, 1, 'git', 'module-loc-git-tree-failed', `Unable to inspect registry at ${gitRef}: ${regCheckRes.stderr || 'unknown error'}`),
    );
    return { ok: false, measuredLocs: new Map(), hasRegistry: false, ceilingsData: null, ceilings: {}, errors };
  }

  let registryOid = null;
  for (const rec of Buffer.from(regCheckRes.stdout).toString('utf8').split('\0')) {
    if (!rec) continue;
    const tabIdx = rec.indexOf('\t');
    if (tabIdx === -1) continue;
    const [mode, type, oid] = rec.slice(0, tabIdx).split(' ');
    if (type === 'blob' && (mode === '100644' || mode === '100755')) {
      registryOid = oid;
    } else {
      errors.push(makeIssue(CEILINGS_REL_PATH, 1, 'registry', 'module-loc-base-registry-corrupt', `Base ${CEILINGS_REL_PATH} is not a regular blob.`));
    }
  }

  const uniqueOids = Array.from(new Set([...entries.map((e) => e.oid), ...(registryOid ? [registryOid] : [])]));
  const batchRes = readGitBlobsBatch(repoRoot, uniqueOids, gitRunner);
  if (!batchRes.ok) {
    errors.push(makeIssue(CEILINGS_REL_PATH, 1, 'git', 'module-loc-git-blob-failed', batchRes.error));
    return { ok: false, measuredLocs: new Map(), hasRegistry: registryOid !== null, ceilingsData: null, ceilings: {}, errors };
  }

  const measuredLocs = new Map();
  for (const entry of entries) {
    try {
      const content = batchRes.byOid.get(entry.oid);
      measuredLocs.set(entry.relPath, countPhysicalLines(content));
    } catch (err) {
      errors.push(makeIssue(entry.relPath, 1, 'file', 'module-loc-malformed-blob', `${entry.relPath}: ${err.message}`));
    }
  }

  let ceilingsData = null;
  let ceilings = {};
  const hasRegistry = registryOid !== null;
  if (hasRegistry) {
    const rawReg = batchRes.byOid.get(registryOid)?.toString('utf8') ?? '';
    const parsed = parseModuleLocCeilingsJson(rawReg, `${gitRef.slice(0, 7)}:${CEILINGS_REL_PATH}`);
    if (!parsed.ok) {
      errors.push(...parsed.errors);
    } else {
      ceilingsData = parsed.data;
      ceilings = parsed.ceilings;
    }
  }

  return {
    ok: errors.length === 0,
    measuredLocs,
    hasRegistry,
    ceilingsData,
    ceilings,
    errors,
  };
}

/**
 * Validates a single revision snapshot: limits, registry completeness, and exact ceiling===LOC parity.
 * @param {{
 *   measuredLocs: Map<string, number>;
 *   ceilings: Record<string, number>;
 *   registryRelPath?: string;
 * }} options
 */
export function validateModuleLocSnapshot({
  measuredLocs,
  ceilings,
  registryRelPath = CEILINGS_REL_PATH,
}) {
  const errors = [];
  const checkFactoryLoc = measuredLocs.get(CHECK_FACTORY_PATH);
  if (checkFactoryLoc !== undefined && checkFactoryLoc > CHECK_FACTORY_MAX_LOC) {
    errors.push(
      makeIssue(
        CHECK_FACTORY_PATH,
        checkFactoryLoc,
        'loc',
        'module-loc-check-factory-cap',
        `${CHECK_FACTORY_PATH} has ${checkFactoryLoc} physical lines (hard limit <= ${CHECK_FACTORY_MAX_LOC}).`,
      ),
    );
  }

  const registeredSet = new Set(Object.keys(ceilings));
  for (const relPath of Object.keys(ceilings)) {
    const ceiling = ceilings[relPath];
    const actual = measuredLocs.get(relPath);
    if (actual === undefined) {
      errors.push(
        makeIssue(
          registryRelPath,
          1,
          relPath,
          'module-loc-stale-ceiling',
          `Ceiling entry "${relPath}" (${ceiling}) no longer exists and must be removed.`,
        ),
      );
      continue;
    }
    if (actual <= DEFAULT_MAX_MODULE_LOC) {
      errors.push(
        makeIssue(
          relPath,
          actual,
          'loc',
          'module-loc-unneeded-ceiling',
          `"${relPath}" shrunk to ${actual} lines (<= ${DEFAULT_MAX_MODULE_LOC}); remove its exemption entry from ${registryRelPath}.`,
        ),
      );
      continue;
    }
    if (actual > ceiling) {
      errors.push(
        makeIssue(
          relPath,
          actual,
          'loc',
          'module-loc-ceiling-exceeded',
          `Grandfathered oversized module "${relPath}" grew to ${actual} physical lines (ceiling=${ceiling}). Zero growth permitted.`,
        ),
      );
    } else if (actual < ceiling) {
      errors.push(
        makeIssue(
          registryRelPath,
          1,
          relPath,
          'module-loc-ceiling-not-ratcheted',
          `Grandfathered module "${relPath}" shrunk to ${actual} physical lines (< declared ceiling=${ceiling}); lower ceiling in ${registryRelPath} to ${actual}.`,
        ),
      );
    }
  }

  for (const [relPath, loc] of measuredLocs.entries()) {
    if (relPath === CHECK_FACTORY_PATH || registeredSet.has(relPath)) continue;
    if (loc > DEFAULT_MAX_MODULE_LOC) {
      errors.push(
        makeIssue(
          relPath,
          loc,
          'loc',
          'module-loc-unregistered-oversize',
          `Module "${relPath}" has ${loc} physical lines (> ${DEFAULT_MAX_MODULE_LOC} limit). Extract into <= ${DEFAULT_MAX_MODULE_LOC}-line modules.`,
        ),
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Enforces strict monotonic non-increasing ceilings and file LOC from base revision to candidate revision.
 * @param {{
 *   baseLocs: Map<string, number>;
 *   baseCeilings: Record<string, number>;
 *   baseHasRegistry: boolean;
 *   candidateLocs: Map<string, number>;
 *   candidateCeilings: Record<string, number>;
 *   registryRelPath?: string;
 * }} options
 */
export function compareModuleLocRevisions({
  baseLocs,
  baseCeilings,
  baseHasRegistry,
  candidateLocs,
  candidateCeilings,
  registryRelPath = CEILINGS_REL_PATH,
}) {
  const errors = [];
  const baseLimitMap = new Map();

  if (!baseHasRegistry) {
    for (const [relPath, loc] of baseLocs.entries()) {
      if (relPath !== CHECK_FACTORY_PATH && loc > DEFAULT_MAX_MODULE_LOC) {
        baseLimitMap.set(relPath, loc);
      }
    }
  } else {
    for (const [relPath, declared] of Object.entries(baseCeilings)) {
      const actualBase = baseLocs.get(relPath);
      const effectiveBase = actualBase === undefined ? declared : Math.min(declared, actualBase);
      baseLimitMap.set(relPath, effectiveBase);
    }
  }

  for (const [relPath, candCeiling] of Object.entries(candidateCeilings)) {
    if (!baseLimitMap.has(relPath)) {
      errors.push(
        makeIssue(
          registryRelPath,
          1,
          relPath,
          'module-loc-new-or-moved-exemption',
          `Cannot introduce, rename/move, or reinstate oversized ceiling for "${relPath}" (${candCeiling} lines; limit <= ${DEFAULT_MAX_MODULE_LOC}).`,
        ),
      );
      continue;
    }
    const baseCap = baseLimitMap.get(relPath);
    if (candCeiling > baseCap) {
      errors.push(
        makeIssue(
          registryRelPath,
          1,
          relPath,
          'module-loc-monotonic-regression',
          `Monotonic ratchet violation for "${relPath}": candidate ceiling (${candCeiling}) exceeds base limit (${baseCap}).`,
        ),
      );
    }
  }

  for (const [relPath, candLoc] of candidateLocs.entries()) {
    const cap =
      relPath === CHECK_FACTORY_PATH
        ? CHECK_FACTORY_MAX_LOC
        : (baseLimitMap.get(relPath) ?? DEFAULT_MAX_MODULE_LOC);
    if (candLoc > cap) {
      errors.push(
        makeIssue(
          relPath,
          candLoc,
          'loc',
          'module-loc-monotonic-growth',
          `Module "${relPath}" is ${candLoc} lines, exceeding base-anchored monotonic limit (${cap}).`,
        ),
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

function resolveRatchetBaseRef(repoRoot, explicitBaseRef, requireBase, eventName, gitRunner) {
  const candidateRef = explicitBaseRef ? String(explicitBaseRef).trim() : '';
  if (candidateRef) {
    if (ALL_ZERO_40_RE.test(candidateRef)) {
      if (requireBase) {
        if (eventName === 'push') {
          const headRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
          if (!headRes.ok) {
            return { ok: false, oid: null, error: makeIssue(CEILINGS_REL_PATH, 1, 'HEAD', 'module-loc-missing-head', 'Unable to resolve HEAD commit for monotonic LOC check.') };
          }
          const parentRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^^{commit}']);
          if (!parentRes.ok) {
            // Genuine parentless root-commit push has no prior tree; still run full snapshot validation.
            return { ok: true, oid: null };
          }
        }
        return { ok: false, oid: null, error: makeIssue(CEILINGS_REL_PATH, 1, 'baseRef', 'module-loc-missing-base', 'Required CI base SHA is all-zero.') };
      }
      return { ok: true, oid: null };
    }
    const headRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
    if (!headRes.ok) {
      return { ok: false, oid: null, error: makeIssue(CEILINGS_REL_PATH, 1, 'HEAD', 'module-loc-missing-head', 'Unable to resolve HEAD commit for monotonic LOC check.') };
    }
    const headOid = headRes.stdout.toString('utf8').trim().toLowerCase();
    const baseRes = gitRunner(repoRoot, ['rev-parse', '--verify', `${candidateRef}^{commit}`]);
    if (!baseRes.ok) {
      return {
        ok: false,
        oid: null,
        error: makeIssue(CEILINGS_REL_PATH, 1, 'baseRef', 'module-loc-unresolvable-base', `Unable to resolve monotonic LOC base ref "${candidateRef}" locally.`),
      };
    }
    const resolvedBase = baseRes.stdout.toString('utf8').trim().toLowerCase();
    const mbRes = gitRunner(repoRoot, ['merge-base', resolvedBase, headOid]);
    if (!mbRes.ok) {
      return {
        ok: false,
        oid: null,
        error: makeIssue(CEILINGS_REL_PATH, 1, 'mergeBase', 'module-loc-merge-base-failed', `Unable to compute merge-base between ${resolvedBase} and ${headOid}.`),
      };
    }
    return { ok: true, oid: mbRes.stdout.toString('utf8').trim().toLowerCase() };
  }

  if (requireBase) {
    return {
      ok: false,
      oid: null,
      error: makeIssue(CEILINGS_REL_PATH, 1, 'baseRef', 'module-loc-missing-ci-base', 'FACTORY_LOC_BASE_REF is required for monotonic LOC verification in CI.'),
    };
  }

  const headRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
  const originRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'origin/main^{commit}']);
  if (!headRes.ok || !originRes.ok) {
    return { ok: true, oid: null };
  }
  const mbRes = gitRunner(repoRoot, [
    'merge-base',
    originRes.stdout.toString('utf8').trim(),
    headRes.stdout.toString('utf8').trim(),
  ]);
  if (!mbRes.ok) {
    return { ok: true, oid: null };
  }
  return { ok: true, oid: mbRes.stdout.toString('utf8').trim().toLowerCase() };
}

/**
 * Validates working-tree module LOCs against `module-loc-ceilings.json` and (when available/required)
 * compares monotonically against the base revision. Skips cleanly in minimal non-code test fixture repos.
 * @param {string} [repoRoot]
 * @param {{
 *   gitRunner?: (repoRoot: string, args: string[], options?: any) => { ok: boolean; stdout: Buffer; stderr?: string };
 *   baseRef?: string | null;
 *   eventName?: string;
 *   ci?: boolean;
 *   requireBase?: boolean;
 * }} [options]
 */
export function validateRepoModuleLoc(repoRoot = REPO_ROOT, options = {}) {
  const gitRunner = options.gitRunner ?? defaultGitExec;
  const explicitBaseRef = options.baseRef ?? process.env.FACTORY_LOC_BASE_REF ?? '';
  const eventName = options.eventName ?? process.env.GITHUB_EVENT_NAME ?? '';
  const isCi = Boolean(options.ci ?? (process.env.CI === 'true'));
  const requireBase = options.requireBase ?? (isCi && (eventName === 'pull_request' || eventName === 'push'));

  const regAbs = path.join(repoRoot, CEILINGS_REL_PATH);
  const hasExplicitOptions = options.baseRef !== undefined || options.requireBase !== undefined;
  const hasAnyGovernedDir = GOVERNED_ROOTS.some((d) => fs.existsSync(path.join(repoRoot, d)));
  const hasGitMetadata = fs.existsSync(path.join(repoRoot, '.git'));
  if (!hasAnyGovernedDir && !fs.existsSync(regAbs) && !hasGitMetadata && !hasExplicitOptions) {
    return { ok: true, skipped: true, errors: [], checkedFiles: 0, oversizedFiles: 0, baseOid: null };
  }

  const errors = [];
  if (!fs.existsSync(regAbs)) {
    errors.push(
      makeIssue(CEILINGS_REL_PATH, 1, 'file', 'module-loc-missing-registry', `Missing ${CEILINGS_REL_PATH}.`),
    );
    return { ok: false, skipped: false, errors, checkedFiles: 0, oversizedFiles: 0, baseOid: null };
  }

  let regText = '';
  try {
    regText = fs.readFileSync(regAbs, 'utf8');
  } catch (err) {
    errors.push(
      makeIssue(CEILINGS_REL_PATH, 1, 'file', 'module-loc-unreadable-registry', `Unable to read ${CEILINGS_REL_PATH}: ${err.message}`),
    );
    return { ok: false, skipped: false, errors, checkedFiles: 0, oversizedFiles: 0, baseOid: null };
  }

  const parsedReg = parseModuleLocCeilingsJson(regText, CEILINGS_REL_PATH);
  if (!parsedReg.ok) {
    errors.push(...parsedReg.errors);
  }

  const measured = measureWorkspaceModuleLocs(repoRoot);
  errors.push(...measured.errors);

  if (parsedReg.ok) {
    const snap = validateModuleLocSnapshot({
      measuredLocs: measured.measuredLocs,
      ceilings: parsedReg.ceilings,
      registryRelPath: CEILINGS_REL_PATH,
    });
    errors.push(...snap.errors);
  }

  const baseResolution = resolveRatchetBaseRef(repoRoot, explicitBaseRef, requireBase, eventName, gitRunner);
  if (!baseResolution.ok) {
    errors.push(baseResolution.error);
  } else if (baseResolution.oid && parsedReg.ok) {
    const baseState = measureGitRefModuleLocs(repoRoot, baseResolution.oid, gitRunner);
    if (!baseState.ok) {
      errors.push(...baseState.errors);
    } else {
      const comp = compareModuleLocRevisions({
        baseLocs: baseState.measuredLocs,
        baseCeilings: baseState.ceilings,
        baseHasRegistry: baseState.hasRegistry,
        candidateLocs: measured.measuredLocs,
        candidateCeilings: parsedReg.ceilings,
        registryRelPath: CEILINGS_REL_PATH,
      });
      errors.push(...comp.errors);
    }
  }

  return {
    ok: errors.length === 0,
    skipped: false,
    errors,
    checkedFiles: measured.measuredLocs.size,
    oversizedFiles: Object.keys(parsedReg.ceilings).length,
    baseOid: baseResolution.oid ?? null,
  };
}

/**
 * Validates frozen Git trees `mergeBaseOid..headOid` for `--pre-audit` self-flight.
 */
export function validateFrozenModuleLocRange(repoRoot, baseOid, headOid, gitRunner = defaultGitExec) {
  const errors = [];
  const headState = measureGitRefModuleLocs(repoRoot, headOid, gitRunner);
  if (!headState.ok) {
    errors.push(...headState.errors);
    return { ok: false, checkedFiles: 0, oversizedFiles: 0, errors };
  }
  if (!headState.hasRegistry) {
    errors.push(
      makeIssue(
        CEILINGS_REL_PATH,
        1,
        'file',
        'module-loc-missing-registry',
        `Frozen commit ${headOid.slice(0, 7)} is missing ${CEILINGS_REL_PATH}.`,
      ),
    );
    return { ok: false, checkedFiles: headState.measuredLocs.size, oversizedFiles: 0, errors };
  }

  const snap = validateModuleLocSnapshot({
    measuredLocs: headState.measuredLocs,
    ceilings: headState.ceilings,
    registryRelPath: CEILINGS_REL_PATH,
  });
  errors.push(...snap.errors);

  const baseState = measureGitRefModuleLocs(repoRoot, baseOid, gitRunner);
  if (!baseState.ok) {
    errors.push(...baseState.errors);
  } else {
    const comp = compareModuleLocRevisions({
      baseLocs: baseState.measuredLocs,
      baseCeilings: baseState.ceilings,
      baseHasRegistry: baseState.hasRegistry,
      candidateLocs: headState.measuredLocs,
      candidateCeilings: headState.ceilings,
      registryRelPath: CEILINGS_REL_PATH,
    });
    errors.push(...comp.errors);
  }

  return {
    ok: errors.length === 0,
    checkedFiles: headState.measuredLocs.size,
    oversizedFiles: Object.keys(headState.ceilings).length,
    errors,
  };
}
