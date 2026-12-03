import { execFileSync } from 'node:child_process';

const FULL_HEX_SHA_RE = /^[0-9a-f]{40}$/i;
const ALL_ZERO_SHA_RE = /^0{40}$/;

const VETO_PREFIXES = [
  'docs/factory/traces/',
  'docs/reference/',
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
