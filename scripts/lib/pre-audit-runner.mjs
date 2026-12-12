import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { classifyRiskFromRefs, parseNulPathList } from './ci-diff-classifier.mjs';
import {
  GATE2_SUMMARY_LINE,
  REPO_ROOT,
  TARGET_REPO_SLUG,
  compareCodePoint,
  defaultGhExec,
  defaultGitExec,
  isValidFullSha40,
  makeIssue,
} from './factory-check-support.mjs';
import { scanAstProseForGlossary } from './factory-markdown.mjs';
import { createGlossaryMatcher } from './glossary-guard.mjs';
import {
  CEILINGS_REL_PATH,
  validateFrozenModuleLocRange,
} from './module-loc-ratchet.mjs';
import { verifyPrEvidence } from './pr-visual-evidence.mjs';

const LINT_AFFECTING_PREFIX_RE = /^(?:apps|packages|scripts)\/.*\.(?:ts|tsx|mjs|cjs|js|jsx|sh)$/;
const LINT_CONFIG_PATHS = new Set([
  '.oxlintrc.json',
  'package.json',
  'pnpm-lock.yaml',
  'tsconfig.json',
  CEILINGS_REL_PATH,
]);
const WORKSPACE_TSCONFIG_RE = /^(?:apps|packages)\/[^/]+\/tsconfig(?:\.[^/]+)?\.json$/;

function isLintAffectingPath(relPath) {
  const norm = String(relPath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!norm) return false;
  return (
    LINT_AFFECTING_PREFIX_RE.test(norm) ||
    LINT_CONFIG_PATHS.has(norm) ||
    WORKSPACE_TSCONFIG_RE.test(norm)
  );
}

function parsePorcelainZStatusPaths(stdoutBuf) {
  const paths = [];
  const entries = Buffer.from(stdoutBuf).toString('utf8').split('\0');
  for (let i = 0; i < entries.length; i++) {
    const rec = entries[i];
    if (!rec || rec.length < 4) continue;
    const status = rec.slice(0, 2);
    const firstPath = rec.slice(3);
    if (firstPath) paths.push(firstPath);
    if ((status[0] === 'R' || status[0] === 'C') && i + 1 < entries.length) {
      const origPath = entries[++i];
      if (origPath) paths.push(origPath);
    }
  }
  return Array.from(new Set(paths)).sort(compareCodePoint);
}

function defaultAntiSlopExec(repoRoot) {
  const scriptPath = path.join(repoRoot, 'scripts/check-anti-slop.mjs');
  if (!fs.existsSync(scriptPath)) {
    return {
      ok: false,
      checkedFiles: 0,
      findings: [
        {
          file: 'scripts/check-anti-slop.mjs',
          line: 1,
          col: 1,
          rule: 'pre-audit-anti-slop-missing',
          message: 'Missing scripts/check-anti-slop.mjs in repository.',
        },
      ],
      timings: null,
    };
  }
  let stdoutText = '';
  let exitOk = true;
  let spawnErr = null;
  try {
    stdoutText = execFileSync(process.execPath, [scriptPath, '--json', '--repo-root', repoRoot], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    exitOk = false;
    stdoutText = err?.stdout ? String(err.stdout) : '';
    spawnErr = err?.stderr ? String(err.stderr).trim() : String(err?.message ?? err);
  }

  let parsed = null;
  if (stdoutText.trim()) {
    try {
      parsed = JSON.parse(stdoutText);
    } catch (err) {
      parsed = null;
      spawnErr = `Malformed JSON from check-anti-slop: ${err.message}`;
    }
  }

  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.findings)) {
    return {
      ok: Boolean(exitOk && parsed.ok),
      checkedFiles: Number(parsed.checkedFiles ?? 0),
      findings: parsed.findings,
      timings: parsed.timings ?? null,
    };
  }

  return {
    ok: false,
    checkedFiles: 0,
    findings: [
      {
        file: 'scripts/check-anti-slop.mjs',
        line: 1,
        col: 1,
        rule: 'pre-audit-anti-slop-failed',
        message: spawnErr || 'check-anti-slop subprocess failed without JSON output.',
      },
    ],
    timings: null,
  };
}

/**
 * Runs read-only pre-audit self-flight checks over a frozen Git diff, PR identity / draft body,
 * monotonic module LOC ratchet, and offline anti-slop gate.
 * @param {{
 *   repoRoot?: string;
 *   prNumber?: string | number | null;
 *   baseRef?: string | null;
 *   headRef?: string | null;
 *   textFile?: string | null;
 *   gitRunner?: (repoRoot: string, args: string[], options?: any) => { ok: boolean; stdout: Buffer; stderr?: string };
 *   ghRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: string; stderr?: string };
 *   lintRunner?: ((repoRoot: string) => any) | null;
 *   locRunner?: ((repoRoot: string, baseOid: string, headOid: string) => any) | null;
 * }} [options]
 */
export function runPreAudit({
  repoRoot = REPO_ROOT,
  prNumber = null,
  baseRef = null,
  headRef = null,
  textFile = null,
  gitRunner = defaultGitExec,
  ghRunner = defaultGhExec,
  lintRunner = null,
  locRunner = null,
}) {
  const errors = [];
  const isPrMode = prNumber !== null && prNumber !== undefined;

  let draftBodyOverride = null;
  if (textFile !== null && textFile !== undefined) {
    const resolvedTextPath = path.resolve(repoRoot, textFile);
    try {
      const stat = fs.statSync(resolvedTextPath);
      if (!stat.isFile()) {
        errors.push(
          makeIssue('text-file', 1, 'textFile', 'pre-audit-invalid-text-file', 'Provided --text-file is not a regular file.'),
        );
        return { ok: false, mode: isPrMode ? 'pr' : 'refs', errors };
      }
      draftBodyOverride = fs.readFileSync(resolvedTextPath, 'utf8');
    } catch (err) {
      errors.push(
        makeIssue(
          'text-file',
          1,
          'textFile',
          'pre-audit-unreadable-text-file',
          `Unable to read --text-file: ${err.message}`,
        ),
      );
      return { ok: false, mode: isPrMode ? 'pr' : 'refs', errors };
    }
  }

  let effectiveBaseRef = baseRef;
  let effectiveHeadRef = headRef;
  let publishedBody = null;
  let bodySource = 'text-file';
  let resolvedPrNumber = null;

  if (isPrMode) {
    const prStr = String(prNumber).replace(/^#/, '');
    if (!/^[1-9]\d*$/.test(prStr)) {
      errors.push(
        makeIssue('pr', 1, 'pr', 'pre-audit-invalid-pr-number', `Invalid --pr number: ${String(prNumber)}`),
      );
      return { ok: false, mode: 'pr', errors };
    }
    resolvedPrNumber = Number(prStr);

    const ghRes = ghRunner(repoRoot, [
      'pr',
      'view',
      '-R',
      TARGET_REPO_SLUG,
      prStr,
      '--json',
      'number,state,baseRefName,baseRefOid,headRefOid,body',
    ]);
    if (!ghRes.ok) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'pr',
          'pre-audit-gh-pr-view-failed',
          `gh pr view failed: ${ghRes.stderr || 'unknown error'}`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    let prJson;
    try {
      prJson = JSON.parse(ghRes.stdout);
    } catch (err) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'pr',
          'pre-audit-invalid-pr-json',
          `Malformed JSON from gh pr view: ${err.message}`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (!prJson || typeof prJson !== 'object' || Number(prJson.number) !== resolvedPrNumber) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'number',
          'pre-audit-pr-identity-mismatch',
          `PR payload number (${String(prJson?.number)}) does not match requested PR #${resolvedPrNumber}.`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (prJson.state !== 'OPEN') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'state',
          'pre-audit-pr-not-open',
          `PR #${resolvedPrNumber} must be OPEN for pre-audit self-flight (got state=${String(prJson.state)}).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (prJson.baseRefName !== 'main') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'baseRefName',
          'pre-audit-non-main-base',
          `PR #${resolvedPrNumber} baseRefName must be "main" (got "${String(prJson.baseRefName)}").`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    if (!isValidFullSha40(prJson.baseRefOid) || !isValidFullSha40(prJson.headRefOid)) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'refs',
          'pre-audit-invalid-pr-refs',
          `PR #${resolvedPrNumber} has invalid baseRefOid/headRefOid.`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    const baseOid = prJson.baseRefOid.toLowerCase();
    const headOid = prJson.headRefOid.toLowerCase();

    const baseTypeRes = gitRunner(repoRoot, ['cat-file', '-t', baseOid]);
    if (!baseTypeRes.ok || baseTypeRes.stdout.toString('utf8').trim() !== 'commit') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'baseRefOid',
          'pre-audit-missing-local-commit',
          `PR baseRefOid ${baseOid} is not available locally (no auto-fetch performed).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    const headTypeRes = gitRunner(repoRoot, ['cat-file', '-t', headOid]);
    if (!headTypeRes.ok || headTypeRes.stdout.toString('utf8').trim() !== 'commit') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'headRefOid',
          'pre-audit-missing-local-commit',
          `PR headRefOid ${headOid} is not available locally (no auto-fetch performed).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    const checkoutHeadRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
    if (!checkoutHeadRes.ok) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'HEAD',
          'pre-audit-unresolved-checkout-head',
          'Unable to resolve checked-out HEAD commit.',
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }
    const checkoutHeadOid = checkoutHeadRes.stdout.toString('utf8').trim().toLowerCase();
    if (checkoutHeadOid !== headOid) {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'HEAD',
          'pre-audit-head-mismatch',
          `Checked-out HEAD (${checkoutHeadOid}) does not match PR #${resolvedPrNumber} headRefOid (${headOid}).`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }

    effectiveBaseRef = baseOid;
    effectiveHeadRef = headOid;
    if (typeof prJson.body !== 'string') {
      errors.push(
        makeIssue(
          `pr#${prStr}`,
          1,
          'body',
          'pre-audit-missing-pr-body',
          `PR #${resolvedPrNumber} payload is missing a string body.`,
        ),
      );
      return { ok: false, mode: 'pr', prNumber: resolvedPrNumber, errors };
    }
    publishedBody = prJson.body;
    bodySource = draftBodyOverride !== null ? 'pr-body+text-file' : 'pr-body';
  } else {
    if (draftBodyOverride === null) {
      errors.push(
        makeIssue(
          'cli',
          1,
          'textFile',
          'pre-audit-missing-text-file',
          'Ref-only --pre-audit (--base/--head) requires --text-file <draft.md>.',
        ),
      );
      return { ok: false, mode: 'refs', errors };
    }
    bodySource = 'text-file';
  }

  const risk = classifyRiskFromRefs({
    repoRoot,
    baseRef: effectiveBaseRef,
    headRef: effectiveHeadRef,
    gitRunner,
  });
  if (!risk.ok) {
    errors.push(makeIssue('diff', 1, 'diff', risk.error.rule, risk.error.message));
    return {
      ok: false,
      mode: isPrMode ? 'pr' : 'refs',
      prNumber: resolvedPrNumber,
      errors,
    };
  }

  const glossaryBlobRes = gitRunner(repoRoot, ['show', `${risk.headOid}:GLOSSARY.md`]);
  if (!glossaryBlobRes.ok) {
    errors.push(
      makeIssue(
        'GLOSSARY.md',
        1,
        'glossary',
        'pre-audit-glossary-missing',
        `Unable to read GLOSSARY.md from frozen head commit ${risk.headOid.slice(0, 7)}.`,
      ),
    );
    return {
      ok: false,
      mode: isPrMode ? 'pr' : 'refs',
      prNumber: resolvedPrNumber,
      baseOid: risk.baseOid,
      headOid: risk.headOid,
      mergeBaseOid: risk.mergeBaseOid,
      band: risk.band,
      challengerMode: risk.challengerMode,
      reasons: risk.reasons,
      requiredCards: risk.requiredCards,
      changedLines: risk.changedLines,
      pathCount: risk.pathCount,
      errors,
    };
  }
  const glossaryMatcher = createGlossaryMatcher(glossaryBlobRes.stdout.toString('utf8'));

  const survivingRes = gitRunner(repoRoot, [
    'diff',
    '-z',
    '--diff-filter=d',
    '--name-only',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    risk.mergeBaseOid,
    risk.headOid,
    '--',
  ]);
  if (!survivingRes.ok) {
    errors.push(
      makeIssue(
        'diff',
        1,
        'diff',
        'pre-audit-surviving-diff-failed',
        `Unable to enumerate surviving changed files for ${risk.mergeBaseOid.slice(0, 7)}..${risk.headOid.slice(0, 7)}.`,
      ),
    );
    return {
      ok: false,
      mode: isPrMode ? 'pr' : 'refs',
      prNumber: resolvedPrNumber,
      baseOid: risk.baseOid,
      headOid: risk.headOid,
      mergeBaseOid: risk.mergeBaseOid,
      band: risk.band,
      challengerMode: risk.challengerMode,
      reasons: risk.reasons,
      requiredCards: risk.requiredCards,
      changedLines: risk.changedLines,
      pathCount: risk.pathCount,
      errors,
    };
  }

  const survivingMarkdownPaths = Array.from(
    new Set(
      parseNulPathList(survivingRes.stdout)
        .map((p) => p.replace(/\\/g, '/'))
        .filter((p) => /\.(?:md|markdown)$/i.test(p)),
    ),
  ).sort(compareCodePoint);

  const glossaryErrors = [];
  for (const relPath of survivingMarkdownPaths) {
    const blobRes = gitRunner(repoRoot, ['show', `${risk.headOid}:${relPath}`]);
    if (!blobRes.ok) {
      glossaryErrors.push(
        makeIssue(
          relPath,
          1,
          'blob',
          'pre-audit-doc-blob-unreadable',
          `Unable to read changed document "${relPath}" at frozen head ${risk.headOid.slice(0, 7)}.`,
        ),
      );
      continue;
    }
    scanAstProseForGlossary(
      repoRoot,
      relPath,
      blobRes.stdout.toString('utf8'),
      glossaryMatcher,
      glossaryErrors,
      0,
      {
        checkRelativeLinks: false,
        omitGlossaryAvoidDefinitions: relPath === 'GLOSSARY.md',
      },
    );
  }

  if (isPrMode) {
    scanAstProseForGlossary(
      repoRoot,
      `pr#${resolvedPrNumber}:body`,
      publishedBody,
      glossaryMatcher,
      glossaryErrors,
      0,
      { checkRelativeLinks: false, omitGlossaryAvoidDefinitions: false },
    );
    if (draftBodyOverride !== null) {
      scanAstProseForGlossary(
        repoRoot,
        `pr#${resolvedPrNumber}:draft-body`,
        draftBodyOverride,
        glossaryMatcher,
        glossaryErrors,
        0,
        { checkRelativeLinks: false, omitGlossaryAvoidDefinitions: false },
      );
    }
  } else {
    scanAstProseForGlossary(
      repoRoot,
      'draft-body',
      draftBodyOverride,
      glossaryMatcher,
      glossaryErrors,
      0,
      { checkRelativeLinks: false, omitGlossaryAvoidDefinitions: false },
    );
  }
  errors.push(...glossaryErrors);

  let evidenceOk = false;
  let evidenceDisposition = 'unverified';
  if (!isPrMode && risk.renderAffectingPaths.length > 0) {
    evidenceOk = false;
    evidenceDisposition = 'unverified-requires-pr';
    errors.push(
      makeIssue(
        'evidence',
        1,
        'evidence',
        'pre-audit-render-requires-pr',
        `Render-affecting paths changed (${risk.renderAffectingPaths.join(', ')}); PR-bound ui-evidence/pr-<N>/<HEAD> cannot be verified in ref-only mode. Re-run with --pre-audit --pr <N>.`,
      ),
    );
  } else if (isPrMode) {
    const pubEvRes = verifyPrEvidence({
      number: resolvedPrNumber,
      headRefOid: risk.headOid,
      files: risk.paths,
      body: publishedBody,
    });
    evidenceOk = pubEvRes.ok;
    evidenceDisposition = pubEvRes.mode;
    if (!pubEvRes.ok) {
      errors.push(...pubEvRes.errors);
    }
    if (draftBodyOverride !== null) {
      const draftEvRes = verifyPrEvidence({
        number: resolvedPrNumber,
        headRefOid: risk.headOid,
        files: risk.paths,
        body: draftBodyOverride,
      });
      if (!draftEvRes.ok) {
        evidenceOk = false;
        for (const err of draftEvRes.errors) {
          errors.push(
            makeIssue(
              `pr#${resolvedPrNumber}:draft-body`,
              err.line,
              err.field,
              err.rule,
              `[--text-file draft] ${err.message}`,
            ),
          );
        }
      }
    }
  } else {
    const evRes = verifyPrEvidence({
      number: 0,
      headRefOid: risk.headOid,
      files: risk.paths,
      body: draftBodyOverride,
    });
    evidenceOk = evRes.ok;
    evidenceDisposition = evRes.mode;
    if (!evRes.ok) {
      errors.push(...evRes.errors);
    }
  }

  const hasGovernedWorkspace =
    fs.existsSync(path.join(repoRoot, 'apps')) ||
    fs.existsSync(path.join(repoRoot, 'packages')) ||
    fs.existsSync(path.join(repoRoot, 'scripts')) ||
    fs.existsSync(path.join(repoRoot, CEILINGS_REL_PATH)) ||
    Boolean(lintRunner) ||
    Boolean(locRunner);

  let moduleLocSummary = { ok: true, skipped: true, checkedFiles: 0, oversizedFiles: 0 };
  let antiSlopSummary = { ok: true, skipped: true, checkedFiles: 0, findingCount: 0, timings: null };

  if (hasGovernedWorkspace) {
    const locRes = locRunner
      ? locRunner(repoRoot, risk.mergeBaseOid, risk.headOid)
      : validateFrozenModuleLocRange(repoRoot, risk.mergeBaseOid, risk.headOid, gitRunner);
    moduleLocSummary = {
      ok: locRes.ok,
      skipped: false,
      checkedFiles: locRes.checkedFiles ?? 0,
      oversizedFiles: locRes.oversizedFiles ?? 0,
    };
    if (!locRes.ok) {
      errors.push(...locRes.errors);
    }

    const headCheckRes = gitRunner(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
    if (!headCheckRes.ok) {
      antiSlopSummary = { ok: false, skipped: false, checkedFiles: 0, findingCount: 1, timings: null };
      errors.push(
        makeIssue('HEAD', 1, 'HEAD', 'pre-audit-unresolved-checkout-head', 'Unable to resolve checked-out HEAD before offline lint.'),
      );
    } else {
      const checkedOutHead = headCheckRes.stdout.toString('utf8').trim().toLowerCase();
      if (checkedOutHead !== risk.headOid) {
        antiSlopSummary = { ok: false, skipped: false, checkedFiles: 0, findingCount: 1, timings: null };
        errors.push(
          makeIssue(
            'HEAD',
            1,
            'HEAD',
            'pre-audit-head-mismatch',
            `Checked-out HEAD (${checkedOutHead}) must equal target headRef ${risk.headOid} for offline anti-slop lint.`,
          ),
        );
      } else {
        const statusRes = gitRunner(repoRoot, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
        if (!statusRes.ok) {
          antiSlopSummary = { ok: false, skipped: false, checkedFiles: 0, findingCount: 1, timings: null };
          errors.push(
            makeIssue('git', 1, 'status', 'pre-audit-git-status-failed', `Unable to verify clean working tree before lint: ${statusRes.stderr || 'unknown error'}`),
          );
        } else {
          const dirtyLintPaths = parsePorcelainZStatusPaths(statusRes.stdout).filter(isLintAffectingPath);
          if (dirtyLintPaths.length > 0) {
            antiSlopSummary = { ok: false, skipped: false, checkedFiles: 0, findingCount: dirtyLintPaths.length, timings: null };
            errors.push(
              makeIssue(
                dirtyLintPaths[0],
                1,
                'workingTree',
                'pre-audit-dirty-lint-tree',
                `Working tree has uncommitted changes in lint-affecting path(s): ${dirtyLintPaths.join(', ')}. Commit or stash before --pre-audit.`,
              ),
            );
          } else {
            const lintRes = lintRunner ? lintRunner(repoRoot) : defaultAntiSlopExec(repoRoot);
            antiSlopSummary = {
              ok: Boolean(lintRes.ok),
              skipped: false,
              checkedFiles: lintRes.checkedFiles ?? 0,
              findingCount: Array.isArray(lintRes.findings) ? lintRes.findings.length : 0,
              timings: lintRes.timings ?? null,
            };
            if (!lintRes.ok) {
              const findings = Array.isArray(lintRes.findings) ? lintRes.findings : [];
              for (const f of findings) {
                errors.push(
                  makeIssue(
                    String(f.file ?? 'anti-slop'),
                    Number.isInteger(f.line) && f.line > 0 ? f.line : 1,
                    'anti-slop',
                    String(f.rule ?? 'pre-audit-anti-slop-failed'),
                    String(f.message ?? 'Anti-slop lint violation'),
                  ),
                );
              }
              if (findings.length === 0) {
                errors.push(
                  makeIssue('scripts/check-anti-slop.mjs', 1, 'anti-slop', 'pre-audit-anti-slop-failed', 'Offline anti-slop lint failed.'),
                );
              }
            }
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    mode: isPrMode ? 'pr' : 'refs',
    prNumber: resolvedPrNumber,
    bodySource,
    baseOid: risk.baseOid,
    headOid: risk.headOid,
    mergeBaseOid: risk.mergeBaseOid,
    band: risk.band,
    challengerMode: risk.challengerMode,
    reasons: risk.reasons,
    requiredCards: risk.requiredCards,
    changedLines: risk.changedLines,
    pathCount: risk.pathCount,
    evidence: {
      ok: evidenceOk,
      disposition: evidenceDisposition,
      renderAffectingPaths: risk.renderAffectingPaths,
    },
    glossary: {
      ok: glossaryErrors.length === 0,
      scannedDocs: survivingMarkdownPaths,
      scannedBody: true,
      scannedDraft: draftBodyOverride !== null,
      violationCount: glossaryErrors.length,
    },
    moduleLoc: moduleLocSummary,
    antiSlop: antiSlopSummary,
    gate2: {
      required: true,
      summary: GATE2_SUMMARY_LINE,
    },
    errors,
  };
}
