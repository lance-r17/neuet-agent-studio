import { execFileSync } from 'node:child_process';

const FULL_HEX_SHA_RE = /^[0-9a-f]{40}$/i;
const ALL_ZERO_SHA_RE = /^0{40}$/;

const VETO_PREFIXES = [
  'docs/factory/traces/',
  'docs/reference/',
  'apps/',
  'packages/',
  'src/',
  'scripts/',
  'e2e/',
  '.github/',
  'public/',
];

const VETO_CONFIG_PATTERNS = [
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /^knip\.json$/,
  /^index\.html$/,
  /^vite\.config\./,
  /^vitest\.config\./,
  /^playwright\.config\./,
  /^tsconfig(?:\.[^/]+)?\.json$/,
  /^tailwind\.config\./,
  /^postcss\.config\./,
  /^\.npmrc$/,
  /^\.nvmrc$/,
  /^\.node-version$/,
];

const AUDIT_CARD_VISUAL_OVERLAP = 'docs/factory/skills/audit-checks/visual-overlap-crop.md';
const AUDIT_CARD_WKWEBVIEW = 'docs/factory/skills/audit-checks/wkwebview-containment.md';
const AUDIT_CARD_HOST_CONFIG = 'docs/factory/skills/audit-checks/host-config-audit.md';
const AUDIT_CARD_UI_EVIDENCE = 'docs/factory/skills/audit-checks/ui-evidence-redesign.md';

const WKWEBVIEW_COMPONENT_BASENAME_RE = /(?:Shell\.|(?:Overlay|Dock|Sheet|Chrome)[^/]*\.)/;
const ISOLATED_TEST_BASENAME_RE = /^.+\.test\.[^/]+$/;
const E2E_SPEC_PATH_RE = /^e2e\/.+\.spec\.ts$/;

function compareCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isValidNonZeroSha(sha) {
  return typeof sha === 'string' && FULL_HEX_SHA_RE.test(sha) && !ALL_ZERO_SHA_RE.test(sha);
}

function defaultGitRunner(repoRoot, args) {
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

const STUDIO_APP_PREFIX = 'apps/studio/';
const WORKSPACE_MANIFEST_OR_CONFIG_RE = /^(?:apps|packages)\/[a-z0-9._-]+\/([^/]+)$/;

function normalizeStudioAppPath(normalized) {
  if (!normalized.startsWith(STUDIO_APP_PREFIX)) {
    return normalized;
  }
  const suffix = normalized.slice(STUDIO_APP_PREFIX.length);
  if (
    suffix.startsWith('src/') ||
    suffix.startsWith('public/') ||
    suffix === 'index.html' ||
    /^vite\.config\./.test(suffix)
  ) {
    return suffix;
  }
  return normalized;
}

function isWorkspaceManifestOrConfigPath(normalized) {
  if (!normalized.includes('/')) {
    return VETO_CONFIG_PATTERNS.some((pattern) => pattern.test(normalized));
  }
  const match = WORKSPACE_MANIFEST_OR_CONFIG_RE.exec(normalized);
  if (!match) return false;
  return VETO_CONFIG_PATTERNS.some((pattern) => pattern.test(match[1]));
}

function isSrcTestPath(normalized) {
  const studioPath = normalizeStudioAppPath(normalized);
  if (
    studioPath.startsWith('src/') &&
    (studioPath.includes('/__tests__/') ||
      /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(studioPath))
  ) {
    return true;
  }
  if (
    normalized.startsWith('packages/') &&
    (normalized.includes('/__tests__/') ||
      /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(normalized))
  ) {
    return true;
  }
  return false;
}

function isIsolatedTestPath(normalized) {
  if (E2E_SPEC_PATH_RE.test(normalized)) {
    return true;
  }
  const slashIdx = normalized.lastIndexOf('/');
  const basename = slashIdx === -1 ? normalized : normalized.slice(slashIdx + 1);
  return ISOLATED_TEST_BASENAME_RE.test(basename);
}

function isHighRiskPath(normalized) {
  const studioPath = normalizeStudioAppPath(normalized);
  return (
    studioPath.startsWith('src/store/') ||
    studioPath.startsWith('src/engine/') ||
    normalized.startsWith('packages/shared-contracts/') ||
    normalized.startsWith('packages/runtime-server/') ||
    normalized.startsWith('.github/workflows/') ||
    normalized.startsWith('docs/adr/') ||
    normalized.startsWith('docs/factory/core/') ||
    normalized.startsWith('docs/factory/bots/') ||
    normalized === 'scripts/check-factory.mjs' ||
    isWorkspaceManifestOrConfigPath(normalized)
  );
}

function isLowEligiblePath(normalized) {
  const studioPath = normalizeStudioAppPath(normalized);
  if (
    studioPath.startsWith('src/engine/') ||
    studioPath.startsWith('src/store/') ||
    normalized.startsWith('packages/shared-contracts/') ||
    normalized.startsWith('packages/runtime-server/') ||
    normalized.startsWith('.github/') ||
    isWorkspaceManifestOrConfigPath(normalized)
  ) {
    return false;
  }
  return isInertDocPath(normalized) || isIsolatedTestPath(normalized);
}

function normalizeRepoRelativePath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.length === 0 || rawPath.trim().length === 0) {
    return { ok: false, reason: 'Path must be a non-empty repo-relative string.' };
  }
  if (/[\0\r\n]/.test(rawPath)) {
    return { ok: false, reason: 'Path must not contain NUL or newline characters.' };
  }
  const normalized = rawPath.replace(/\\/g, '/');
  if (
    normalized.startsWith('/') ||
    /^[A-Za-z]:\//.test(normalized) ||
    normalized.endsWith('/')
  ) {
    return { ok: false, reason: `Path "${rawPath}" must be repo-relative (not absolute or directory-terminated).` };
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return { ok: false, reason: `Path "${rawPath}" contains invalid or traversing segments.` };
  }
  return { ok: true, path: normalized };
}

function isSafeGitRefInput(ref) {
  if (typeof ref !== 'string') return false;
  const trimmed = ref.trim();
  if (!trimmed || trimmed !== ref) return false;
  if (trimmed.startsWith('-')) return false;
  if (/[\0\r\n\s]/.test(trimmed)) return false;
  return true;
}

/**
 * @param {string} relPath
 * @returns {boolean}
 */
export function isRenderAffectingPath(relPath) {
  const normalized = String(relPath ?? '').replace(/\\/g, '/').trim();
  if (!normalized) return false;
  if (isSrcTestPath(normalized)) {
    return false;
  }
  const studioPath = normalizeStudioAppPath(normalized);
  if (
    studioPath.startsWith('src/') ||
    studioPath === 'index.html' ||
    studioPath.startsWith('public/') ||
    /^vite\.config\./.test(studioPath) ||
    normalized.startsWith('packages/shared-contracts/src/') ||
    normalized.startsWith('docs/factory/traces/') ||
    normalized.startsWith('docs/reference/')
  ) {
    return true;
  }
  return false;
}

/**
 * @param {string} rawPath
 * @returns {boolean}
 */
export function isInertDocPath(rawPath) {
  if (typeof rawPath !== 'string') return false;
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.startsWith('/')) return false;
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..' || seg === '.')) return false;

  for (const prefix of VETO_PREFIXES) {
    if (normalized.startsWith(prefix)) {
      return false;
    }
  }

  for (const pattern of VETO_CONFIG_PATTERNS) {
    if (pattern.test(normalized)) {
      return false;
    }
  }

  return normalized.startsWith('docs/') || normalized.endsWith('.md');
}

/**
 * @param {Buffer | string} stdoutBuffer
 * @returns {string[]}
 */
export function parseNulPathList(stdoutBuffer) {
  const raw = Buffer.isBuffer(stdoutBuffer)
    ? stdoutBuffer.toString('utf8')
    : String(stdoutBuffer ?? '');
  if (!raw) return [];
  const parts = raw.split('\0');
  if (parts.length > 0 && parts[parts.length - 1] === '') {
    parts.pop();
  }
  return parts.filter((entry) => entry.length > 0);
}

/**
 * Deterministically maps validated repo-relative paths to required `audit-checks` cards
 * in canonical table order with zero duplicates.
 * @param {string[]} paths
 * @returns {string[]}
 */
export function selectRequiredAuditCards(paths) {
  if (!Array.isArray(paths) || paths.length === 0) {
    return [];
  }

  let needsVisualOverlap = false;
  let needsWkWebView = false;
  let needsHostConfig = false;

  for (const rawPath of paths) {
    const p = normalizeStudioAppPath(rawPath);
    const slashIdx = p.lastIndexOf('/');
    const base = slashIdx === -1 ? p : p.slice(slashIdx + 1);
    const srcTest = isSrcTestPath(rawPath);

    if (
      !srcTest &&
      (p.startsWith('src/components/') ||
        p.startsWith('src/store/') ||
        p === 'src/engine/choreography.ts' ||
        p === 'src/engine/spatialLoops.ts')
    ) {
      needsVisualOverlap = true;
    }

    if (
      p === 'e2e/support/simulateWkWebView.ts' ||
      base === 'viewportContainmentGate.test.ts' ||
      (!srcTest &&
        (p === 'src/index.css' ||
          p === 'src/App.tsx' ||
          p === 'src/hooks/useViewportMode.ts' ||
          p.startsWith('src/components/desktop/') ||
          p.startsWith('src/components/mobile/') ||
          (p.startsWith('src/components/') && WKWEBVIEW_COMPONENT_BASENAME_RE.test(base))))
    ) {
      needsWkWebView = true;
    }

    if (
      rawPath.startsWith('scripts/') ||
      rawPath.startsWith('.github/workflows/') ||
      rawPath.startsWith('docs/factory/bots/') ||
      rawPath.startsWith('docs/factory/skills/') ||
      rawPath.startsWith('packages/runtime-server/') ||
      isWorkspaceManifestOrConfigPath(rawPath)
    ) {
      needsHostConfig = true;
    }
  }

  const cards = [];
  if (needsVisualOverlap) cards.push(AUDIT_CARD_VISUAL_OVERLAP);
  if (needsWkWebView) cards.push(AUDIT_CARD_WKWEBVIEW);
  if (needsHostConfig) cards.push(AUDIT_CARD_HOST_CONFIG);
  cards.push(AUDIT_CARD_UI_EVIDENCE);
  return cards;
}

/**
 * Parses `git diff -z --numstat --no-renames` output strictly (fail-closed on truncation or malformed records).
 * @param {Buffer | string} stdoutBuffer
 */
function parseFrozenNumstatOutput(stdoutBuffer) {
  const raw = Buffer.isBuffer(stdoutBuffer)
    ? stdoutBuffer.toString('utf8')
    : String(stdoutBuffer ?? '');
  if (raw.length === 0) {
    return { ok: false, rule: 'empty-diff', message: 'Frozen Git diff is empty; refusing to classify.' };
  }
  if (!raw.endsWith('\0')) {
    return {
      ok: false,
      rule: 'malformed-numstat',
      message: 'Malformed or truncated NUL-delimited git diff --numstat output (missing trailing NUL).',
    };
  }

  const records = raw.slice(0, -1).split('\0');
  if (records.length === 0) {
    return { ok: false, rule: 'empty-diff', message: 'Frozen Git diff contains zero path records.' };
  }

  /** @type {Map<string, { path: string; additions: number | null; deletions: number | null; totalLines: number | null; binary: boolean }>} */
  const byPath = new Map();

  for (const record of records) {
    const tab1 = record.indexOf('\t');
    if (tab1 <= 0) {
      return {
        ok: false,
        rule: 'malformed-numstat',
        message: 'Malformed git diff --numstat record (missing additions tab delimiter).',
      };
    }
    const tab2 = record.indexOf('\t', tab1 + 1);
    if (tab2 <= tab1 + 1) {
      return {
        ok: false,
        rule: 'malformed-numstat',
        message: 'Malformed git diff --numstat record (missing deletions tab delimiter).',
      };
    }

    const addStr = record.slice(0, tab1);
    const delStr = record.slice(tab1 + 1, tab2);
    const rawPath = record.slice(tab2 + 1);

    const pathRes = normalizeRepoRelativePath(rawPath);
    if (!pathRes.ok) {
      return {
        ok: false,
        rule: 'invalid-diff-path',
        message: pathRes.reason,
      };
    }

    let entry;
    if (addStr === '-' && delStr === '-') {
      entry = {
        path: pathRes.path,
        additions: null,
        deletions: null,
        totalLines: null,
        binary: true,
      };
    } else if (/^\d+$/.test(addStr) && /^\d+$/.test(delStr)) {
      const additions = Number(addStr);
      const deletions = Number(delStr);
      if (
        !Number.isSafeInteger(additions) ||
        !Number.isSafeInteger(deletions) ||
        !Number.isSafeInteger(additions + deletions)
      ) {
        return {
          ok: false,
          rule: 'malformed-numstat',
          message: `Unsafe integer line count in numstat for "${pathRes.path}".`,
        };
      }
      entry = {
        path: pathRes.path,
        additions,
        deletions,
        totalLines: additions + deletions,
        binary: false,
      };
    } else {
      return {
        ok: false,
        rule: 'malformed-numstat',
        message: `Unrecognized numstat line counts "${addStr}\\t${delStr}" for "${pathRes.path}".`,
      };
    }

    const existing = byPath.get(entry.path);
    if (!existing) {
      byPath.set(entry.path, entry);
    } else if (existing.binary || entry.binary) {
      byPath.set(entry.path, {
        path: entry.path,
        additions: null,
        deletions: null,
        totalLines: null,
        binary: true,
      });
    } else {
      const additions = existing.additions + entry.additions;
      const deletions = existing.deletions + entry.deletions;
      byPath.set(entry.path, {
        path: entry.path,
        additions,
        deletions,
        totalLines: additions + deletions,
        binary: false,
      });
    }
  }

  const entries = Array.from(byPath.values()).sort((a, b) => compareCodePoint(a.path, b.path));
  return { ok: true, entries };
}

/**
 * Reads a frozen Git diff between `--base <ref>` and `--head <ref>` via a unique merge base.
 * @param {{
 *   repoRoot: string;
 *   baseRef: string;
 *   headRef: string;
 *   gitRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: Buffer; stderr?: string };
 * }} options
 */
export function readFrozenGitDiff({
  repoRoot,
  baseRef,
  headRef,
  gitRunner = defaultGitRunner,
}) {
  if (!isSafeGitRefInput(baseRef)) {
    return {
      ok: false,
      rule: 'invalid-ref',
      message: `Invalid --base ref: ${String(baseRef ?? '')}`,
    };
  }
  if (!isSafeGitRefInput(headRef)) {
    return {
      ok: false,
      rule: 'invalid-ref',
      message: `Invalid --head ref: ${String(headRef ?? '')}`,
    };
  }

  const baseResolve = gitRunner(repoRoot, [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${baseRef}^{commit}`,
  ]);
  if (!baseResolve.ok) {
    return {
      ok: false,
      rule: 'unresolved-base-ref',
      message: `Unable to resolve --base commit "${baseRef}".`,
    };
  }
  const baseOid = baseResolve.stdout.toString('utf8').trim().toLowerCase();
  if (!isValidNonZeroSha(baseOid)) {
    return {
      ok: false,
      rule: 'unresolved-base-ref',
      message: `Resolved --base "${baseRef}" is not a valid commit OID.`,
    };
  }

  const headResolve = gitRunner(repoRoot, [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${headRef}^{commit}`,
  ]);
  if (!headResolve.ok) {
    return {
      ok: false,
      rule: 'unresolved-head-ref',
      message: `Unable to resolve --head commit "${headRef}".`,
    };
  }
  const headOid = headResolve.stdout.toString('utf8').trim().toLowerCase();
  if (!isValidNonZeroSha(headOid)) {
    return {
      ok: false,
      rule: 'unresolved-head-ref',
      message: `Resolved --head "${headRef}" is not a valid commit OID.`,
    };
  }

  const mergeBaseRes = gitRunner(repoRoot, ['merge-base', '--all', baseOid, headOid]);
  if (!mergeBaseRes.ok) {
    return {
      ok: false,
      rule: 'merge-base-missing',
      message: `Unable to compute merge base for ${baseOid.slice(0, 7)}..${headOid.slice(0, 7)}.`,
    };
  }
  const mergeBases = mergeBaseRes.stdout
    .toString('utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean);
  if (mergeBases.length === 0) {
    return {
      ok: false,
      rule: 'merge-base-missing',
      message: `No merge base found between ${baseOid.slice(0, 7)} and ${headOid.slice(0, 7)}.`,
    };
  }
  if (mergeBases.length > 1) {
    return {
      ok: false,
      rule: 'multiple-merge-bases',
      message: `Found ${mergeBases.length} merge bases between ${baseOid.slice(0, 7)} and ${headOid.slice(0, 7)}; refusing ambiguous diff.`,
    };
  }
  const mergeBaseOid = mergeBases[0];
  if (!isValidNonZeroSha(mergeBaseOid)) {
    return {
      ok: false,
      rule: 'invalid-merge-base-sha',
      message: `Computed merge base "${mergeBaseOid}" is not a valid commit OID.`,
    };
  }

  const numstatRes = gitRunner(repoRoot, [
    'diff',
    '-z',
    '--numstat',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    mergeBaseOid,
    headOid,
    '--',
  ]);
  if (!numstatRes.ok) {
    return {
      ok: false,
      rule: 'git-diff-failed',
      message: `git diff --numstat failed for ${mergeBaseOid.slice(0, 7)}..${headOid.slice(0, 7)}.`,
    };
  }

  const parsed = parseFrozenNumstatOutput(numstatRes.stdout);
  if (!parsed.ok) {
    return parsed;
  }

  return {
    ok: true,
    baseOid,
    headOid,
    mergeBaseOid,
    entries: parsed.entries,
  };
}

/**
 * Deterministically classifies blast-radius risk from validated numstat entries.
 * Precedence: HIGH -> LOW -> MEDIUM.
 * @param {Array<{ path: string; additions?: number | null; deletions?: number | null; totalLines?: number | null; binary?: boolean }>} rawEntries
 * @param {{ unmeasuredReason?: string }} [options]
 */
export function classifyRiskFromEntries(rawEntries, options = {}) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    return {
      ok: false,
      error: {
        rule: 'empty-diff',
        message: 'Cannot classify an empty diff.',
      },
    };
  }

  /** @type {Map<string, { path: string; totalLines: number | null; binary: boolean }>} */
  const deduped = new Map();

  for (const rawEntry of rawEntries) {
    if (!rawEntry || typeof rawEntry !== 'object') {
      return {
        ok: false,
        error: {
          rule: 'invalid-diff-entry',
          message: 'Diff entry must be an object.',
        },
      };
    }
    const normRes = normalizeRepoRelativePath(rawEntry.path);
    if (!normRes.ok) {
      return {
        ok: false,
        error: {
          rule: 'invalid-diff-path',
          message: normRes.reason,
        },
      };
    }

    let binary = Boolean(rawEntry.binary);
    let totalLines = null;
    if (!binary) {
      if (rawEntry.totalLines !== undefined && rawEntry.totalLines !== null) {
        if (
          typeof rawEntry.totalLines !== 'number' ||
          !Number.isSafeInteger(rawEntry.totalLines) ||
          rawEntry.totalLines < 0
        ) {
          return {
            ok: false,
            error: {
              rule: 'malformed-numstat',
              message: `Invalid totalLines for "${normRes.path}".`,
            },
          };
        }
        totalLines = rawEntry.totalLines;
      } else if (
        rawEntry.additions !== undefined &&
        rawEntry.additions !== null &&
        rawEntry.deletions !== undefined &&
        rawEntry.deletions !== null
      ) {
        if (
          typeof rawEntry.additions !== 'number' ||
          typeof rawEntry.deletions !== 'number' ||
          !Number.isSafeInteger(rawEntry.additions) ||
          !Number.isSafeInteger(rawEntry.deletions) ||
          rawEntry.additions < 0 ||
          rawEntry.deletions < 0
        ) {
          return {
            ok: false,
            error: {
              rule: 'malformed-numstat',
              message: `Invalid additions/deletions for "${normRes.path}".`,
            },
          };
        }
        totalLines = rawEntry.additions + rawEntry.deletions;
      } else {
        totalLines = null;
      }
    }

    const existing = deduped.get(normRes.path);
    if (!existing) {
      deduped.set(normRes.path, { path: normRes.path, totalLines, binary });
    } else if (existing.binary || binary || existing.totalLines === null || totalLines === null) {
      deduped.set(normRes.path, {
        path: normRes.path,
        totalLines: null,
        binary: existing.binary || binary,
      });
    } else {
      deduped.set(normRes.path, {
        path: normRes.path,
        totalLines: existing.totalLines + totalLines,
        binary: false,
      });
    }
  }

  const entries = Array.from(deduped.values()).sort((a, b) => compareCodePoint(a.path, b.path));
  const paths = entries.map((e) => e.path);
  const pathCount = paths.length;
  const renderAffectingPaths = paths.filter((p) => isRenderAffectingPath(p));
  const binaryPaths = entries.filter((e) => e.binary).map((e) => e.path);
  const hasUnmeasuredLines = entries.some((e) => e.binary || e.totalLines === null);
  const changedLines = hasUnmeasuredLines
    ? null
    : entries.reduce((sum, e) => sum + e.totalLines, 0);

  const highRiskPaths = paths.filter((p) => isHighRiskPath(p));
  const requiredCards = selectRequiredAuditCards(paths);

  /** @type {string[]} */
  const highReasons = [];
  for (const p of highRiskPaths) {
    highReasons.push(`high-risk-path:${p}`);
  }
  if (changedLines === null) {
    highReasons.push(options.unmeasuredReason ?? 'binary-or-unmeasured-lines');
  } else if (changedLines > 500) {
    highReasons.push(`changed-lines-over-500:${changedLines}`);
  }
  if (pathCount > 12) {
    highReasons.push(`path-count-over-12:${pathCount}`);
  }

  if (highReasons.length > 0) {
    return {
      ok: true,
      band: 'HIGH',
      challengerMode: 'mandatory',
      reasons: highReasons,
      requiredCards,
      changedLines,
      pathCount,
      paths,
      renderAffectingPaths,
      binaryPaths,
    };
  }

  const allLowEligible = paths.every((p) => isLowEligiblePath(p));
  if (allLowEligible && changedLines <= 150) {
    return {
      ok: true,
      band: 'LOW',
      challengerMode: 'optional',
      reasons: ['inert-docs-or-isolated-tests-within-150-lines'],
      requiredCards,
      changedLines,
      pathCount,
      paths,
      renderAffectingPaths,
      binaryPaths,
    };
  }

  const mediumReasons = [];
  if (allLowEligible && changedLines > 150) {
    mediumReasons.push(`low-eligible-paths-over-150-lines:${changedLines}`);
  } else {
    mediumReasons.push('bounded-non-high-risk-diff');
  }

  return {
    ok: true,
    band: 'MEDIUM',
    challengerMode: 'ui-targeted',
    reasons: mediumReasons,
    requiredCards,
    changedLines,
    pathCount,
    paths,
    renderAffectingPaths,
    binaryPaths,
  };
}

/**
 * Inspection-only risk classification from raw path names (no LOC measurement).
 * Always reports `changedLines: null` and conservative `band: 'HIGH'` with reason `unmeasured-lines`.
 * @param {string[]} rawPaths
 */
export function classifyRiskFromPaths(rawPaths) {
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    return {
      ok: false,
      mode: 'paths',
      error: {
        rule: 'empty-paths',
        message: 'Expected one or more repo-relative paths for --paths inspection.',
      },
    };
  }

  const entries = [];
  for (const rawPath of rawPaths) {
    const normRes = normalizeRepoRelativePath(rawPath);
    if (!normRes.ok) {
      return {
        ok: false,
        mode: 'paths',
        error: {
          rule: 'invalid-diff-path',
          message: normRes.reason,
        },
      };
    }
    entries.push({ path: normRes.path, totalLines: null, binary: false });
  }

  const res = classifyRiskFromEntries(entries, { unmeasuredReason: 'unmeasured-lines' });
  if (!res.ok) {
    return { ok: false, mode: 'paths', error: res.error };
  }
  return {
    ...res,
    mode: 'paths',
  };
}

/**
 * Full frozen-Git-diff blast-radius risk classification for `--base <ref> --head <ref>`.
 * @param {{
 *   repoRoot: string;
 *   baseRef: string;
 *   headRef: string;
 *   gitRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: Buffer; stderr?: string };
 * }} options
 */
export function classifyRiskFromRefs({
  repoRoot,
  baseRef,
  headRef,
  gitRunner = defaultGitRunner,
}) {
  const diffRes = readFrozenGitDiff({ repoRoot, baseRef, headRef, gitRunner });
  if (!diffRes.ok) {
    return {
      ok: false,
      mode: 'refs',
      error: {
        rule: diffRes.rule,
        message: diffRes.message,
      },
    };
  }

  const classified = classifyRiskFromEntries(diffRes.entries, {
    unmeasuredReason: 'binary-or-unmeasured-lines',
  });
  if (!classified.ok) {
    return {
      ok: false,
      mode: 'refs',
      error: classified.error,
    };
  }

  return {
    ...classified,
    mode: 'refs',
    baseOid: diffRes.baseOid,
    headOid: diffRes.headOid,
    mergeBaseOid: diffRes.mergeBaseOid,
  };
}

/**
 * @param {string[]} paths
 * @returns {{ skipE2E: boolean; reason: string; paths: string[]; triggeringPaths: string[] }}
 */
export function classifyPathsForE2E(paths) {
  if (!Array.isArray(paths) || paths.length === 0) {
    return {
      skipE2E: false,
      reason: 'empty-diff',
      paths: [],
      triggeringPaths: [],
    };
  }

  const triggeringPaths = paths.filter((p) => !isInertDocPath(p));
  if (triggeringPaths.length > 0) {
    return {
      skipE2E: false,
      reason: 'non-inert-paths-changed',
      paths: [...paths],
      triggeringPaths,
    };
  }

  return {
    skipE2E: true,
    reason: 'inert-docs-only',
    paths: [...paths],
    triggeringPaths: [],
  };
}

/**
 * @param {{
 *   repoRoot: string;
 *   eventName: string;
 *   prBaseSha?: string;
 *   prHeadSha?: string;
 *   pushBeforeSha?: string;
 *   pushAfterSha?: string;
 *   gitRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: Buffer; stderr?: string };
 * }} options
 * @returns {{ skipE2E: boolean; reason: string; paths: string[]; triggeringPaths: string[] }}
 */
export function classifyCiDiff({
  repoRoot,
  eventName,
  prBaseSha,
  prHeadSha,
  pushBeforeSha,
  pushAfterSha,
  gitRunner = defaultGitRunner,
}) {
  if (eventName === 'pull_request') {
    if (!isValidNonZeroSha(prBaseSha) || !isValidNonZeroSha(prHeadSha)) {
      return {
        skipE2E: false,
        reason: 'missing-or-invalid-pr-sha',
        paths: [],
        triggeringPaths: [],
      };
    }

    const mergeBaseRes = gitRunner(repoRoot, ['merge-base', prBaseSha, prHeadSha]);
    if (!mergeBaseRes.ok) {
      return {
        skipE2E: false,
        reason: 'merge-base-failed',
        paths: [],
        triggeringPaths: [],
      };
    }
    const mergeBaseSha = mergeBaseRes.stdout.toString('utf8').trim();
    if (!isValidNonZeroSha(mergeBaseSha)) {
      return {
        skipE2E: false,
        reason: 'invalid-merge-base-sha',
        paths: [],
        triggeringPaths: [],
      };
    }

    const primaryDiff = gitRunner(repoRoot, [
      'diff',
      '--name-only',
      '--no-renames',
      '-z',
      mergeBaseSha,
      prHeadSha,
      '--',
    ]);
    if (!primaryDiff.ok) {
      return {
        skipE2E: false,
        reason: 'pr-diff-failed',
        paths: [],
        triggeringPaths: [],
      };
    }

    const primaryPaths = parseNulPathList(primaryDiff.stdout);
    const primaryClass = classifyPathsForE2E(primaryPaths);
    if (!primaryClass.skipE2E) {
      return primaryClass;
    }

    // Veto skip if the checked-out merge HEAD differs from verified prBaseSha on any non-inert path
    const checkoutDiff = gitRunner(repoRoot, [
      'diff',
      '--name-only',
      '--no-renames',
      '-z',
      prBaseSha,
      'HEAD',
      '--',
    ]);
    if (!checkoutDiff.ok) {
      return {
        skipE2E: false,
        reason: 'checkout-diff-failed',
        paths: primaryPaths,
        triggeringPaths: [],
      };
    }
    const checkoutPaths = parseNulPathList(checkoutDiff.stdout);
    if (checkoutPaths.length > 0) {
      const checkoutClass = classifyPathsForE2E(checkoutPaths);
      if (!checkoutClass.skipE2E) {
        return {
          skipE2E: false,
          reason: 'merge-checkout-non-inert-drift',
          paths: checkoutPaths,
          triggeringPaths: checkoutClass.triggeringPaths,
        };
      }
    }

    return primaryClass;
  }

  if (eventName === 'push') {
    if (!isValidNonZeroSha(pushBeforeSha) || !isValidNonZeroSha(pushAfterSha)) {
      return {
        skipE2E: false,
        reason: 'missing-or-invalid-push-sha',
        paths: [],
        triggeringPaths: [],
      };
    }

    const ancestorCheck = gitRunner(repoRoot, [
      'merge-base',
      '--is-ancestor',
      pushBeforeSha,
      pushAfterSha,
    ]);
    if (!ancestorCheck.ok) {
      return {
        skipE2E: false,
        reason: 'non-linear-push-range',
        paths: [],
        triggeringPaths: [],
      };
    }

    const pushDiff = gitRunner(repoRoot, [
      'diff',
      '--name-only',
      '--no-renames',
      '-z',
      pushBeforeSha,
      pushAfterSha,
      '--',
    ]);
    if (!pushDiff.ok) {
      return {
        skipE2E: false,
        reason: 'push-diff-failed',
        paths: [],
        triggeringPaths: [],
      };
    }

    const pushPaths = parseNulPathList(pushDiff.stdout);
    return classifyPathsForE2E(pushPaths);
  }

  return {
    skipE2E: false,
    reason: `unsupported-or-manual-event:${eventName || 'none'}`,
    paths: [],
    triggeringPaths: [],
  };
}
