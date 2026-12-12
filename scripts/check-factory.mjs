#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifyCiDiff,
  classifyRiskFromPaths,
  classifyRiskFromRefs,
} from './lib/ci-diff-classifier.mjs';
import {
  GATE2_SUMMARY_LINE,
  REPO_ROOT,
  TARGET_REPO_SLUG,
  defaultGhExec,
} from './lib/factory-check-support.mjs';
import { checkHostParity } from './lib/host-parity.mjs';
import { verifyDeployPagesRunForMergedPr } from './lib/pages-run-metadata.mjs';
import {
  classifyLocalBranchesForTeardown,
  evaluatePrTeardown,
} from './lib/pr-evidence-teardown.mjs';
import { verifyPrEvidence } from './lib/pr-visual-evidence.mjs';
import { runPreAudit } from './lib/pre-audit-runner.mjs';
import {
  validateFactoryRepo,
  validateSchemaTemplates,
  validateSimLedger,
} from './lib/schema-ledger-validator.mjs';
import { validateFactoryTraces } from './lib/trace-validator.mjs';

export {
  checkHostParity,
  classifyLocalBranchesForTeardown,
  evaluatePrTeardown,
  runPreAudit,
  validateFactoryRepo,
  validateFactoryTraces,
  validateSchemaTemplates,
  validateSimLedger,
  verifyDeployPagesRunForMergedPr,
  verifyPrEvidence,
};

/**
 * Strictly parses CLI arguments, failing closed on unknown options, missing values,
 * duplicate flags, or incompatible flag combinations.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const opts = {
    ok: true,
    error: null,
    mode: 'repo',
    homeDir: os.homedir(),
    repoRoot: REPO_ROOT,
    prNumber: null,
    githubOutput: null,
    checkTeardown: false,
    json: false,
    baseRef: null,
    headRef: null,
    paths: null,
    textFile: null,
  };

  let modeSetBy = null;
  const seenFlags = new Set();

  const fail = (message) => ({ ...opts, ok: false, error: message });

  const setMode = (mode, flag) => {
    if (modeSetBy !== null) {
      return `Incompatible or duplicate mode flag "${flag}" (mode already set by "${modeSetBy}").`;
    }
    modeSetBy = flag;
    opts.mode = mode;
    return null;
  };

  const requireSingleValue = (flag, idx) => {
    if (seenFlags.has(flag)) {
      return { ok: false, error: `Duplicate flag "${flag}".` };
    }
    const next = argv[idx + 1];
    if (next === undefined || next === '' || next.startsWith('--')) {
      return { ok: false, error: `Missing value for flag "${flag}".` };
    }
    seenFlags.add(flag);
    return { ok: true, value: next };
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check-host') {
      const err = setMode('check-host', arg);
      if (err) return fail(err);
    } else if (arg === '--classify-ci') {
      const err = setMode('classify-ci', arg);
      if (err) return fail(err);
    } else if (arg === '--classify-risk') {
      const err = setMode('classify-risk', arg);
      if (err) return fail(err);
    } else if (arg === '--pre-audit') {
      const err = setMode('pre-audit', arg);
      if (err) return fail(err);
    } else if (arg === '--check-pr') {
      const err = setMode('check-pr', arg);
      if (err) return fail(err);
      const val = requireSingleValue('--check-pr', i);
      if (!val.ok) return fail(val.error);
      opts.prNumber = val.value.replace(/^#/, '');
      i += 1;
    } else if (arg === '--pr') {
      const val = requireSingleValue('--pr', i);
      if (!val.ok) return fail(val.error);
      opts.prNumber = val.value.replace(/^#/, '');
      i += 1;
    } else if (arg === '--check-teardown') {
      if (seenFlags.has(arg)) return fail(`Duplicate flag "${arg}".`);
      seenFlags.add(arg);
      opts.checkTeardown = true;
    } else if (arg === '--json') {
      if (seenFlags.has(arg)) return fail(`Duplicate flag "${arg}".`);
      seenFlags.add(arg);
      opts.json = true;
    } else if (arg === '--home') {
      const val = requireSingleValue('--home', i);
      if (!val.ok) return fail(val.error);
      opts.homeDir = path.resolve(val.value);
      i += 1;
    } else if (arg === '--repo-root') {
      const val = requireSingleValue('--repo-root', i);
      if (!val.ok) return fail(val.error);
      opts.repoRoot = path.resolve(val.value);
      i += 1;
    } else if (arg === '--github-output') {
      const val = requireSingleValue('--github-output', i);
      if (!val.ok) return fail(val.error);
      opts.githubOutput = val.value;
      i += 1;
    } else if (arg === '--base') {
      const val = requireSingleValue('--base', i);
      if (!val.ok) return fail(val.error);
      opts.baseRef = val.value;
      i += 1;
    } else if (arg === '--head') {
      const val = requireSingleValue('--head', i);
      if (!val.ok) return fail(val.error);
      opts.headRef = val.value;
      i += 1;
    } else if (arg === '--text-file') {
      const val = requireSingleValue('--text-file', i);
      if (!val.ok) return fail(val.error);
      opts.textFile = path.resolve(val.value);
      i += 1;
    } else if (arg === '--paths') {
      if (seenFlags.has(arg)) return fail(`Duplicate flag "${arg}".`);
      seenFlags.add(arg);
      const collected = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        collected.push(argv[++i]);
      }
      if (collected.length === 0) {
        return fail('Flag "--paths" requires one or more repo-relative path arguments.');
      }
      opts.paths = collected;
    } else {
      return fail(`Unknown or unexpected option "${arg}".`);
    }
  }

  if (opts.checkTeardown && opts.mode !== 'check-pr') {
    return fail('Flag "--check-teardown" requires "--check-pr <N>".');
  }
  if (seenFlags.has('--home') && opts.mode !== 'check-host') {
    return fail('Flag "--home" is only valid with "--check-host".');
  }
  if (seenFlags.has('--github-output') && opts.mode !== 'classify-ci') {
    return fail('Flag "--github-output" is only valid with "--classify-ci".');
  }
  if (seenFlags.has('--pr') && opts.mode !== 'pre-audit') {
    return fail('Flag "--pr" is only valid with "--pre-audit" (use "--check-pr <N>" for PR checks).');
  }
  if (seenFlags.has('--text-file') && opts.mode !== 'pre-audit') {
    return fail('Flag "--text-file" is only valid with "--pre-audit".');
  }
  if (seenFlags.has('--paths')) {
    if (opts.mode === 'pre-audit') {
      return fail('Flag "--paths" is forbidden in "--pre-audit" mode (use frozen refs or --pr <N>).');
    }
    if (opts.mode !== 'classify-risk') {
      return fail('Flag "--paths" is only valid with "--classify-risk".');
    }
  }
  if ((seenFlags.has('--base') || seenFlags.has('--head')) && opts.mode !== 'classify-risk' && opts.mode !== 'pre-audit') {
    return fail('Flags "--base" and "--head" are only valid with "--classify-risk" or "--pre-audit".');
  }
  if (opts.json && opts.mode !== 'classify-risk' && opts.mode !== 'pre-audit') {
    return fail('Flag "--json" is only valid with "--classify-risk" or "--pre-audit".');
  }

  if (opts.mode === 'check-pr') {
    if (!opts.prNumber || !/^[1-9]\d*$/.test(opts.prNumber)) {
      return fail(`Invalid --check-pr number: ${String(opts.prNumber ?? '')}`);
    }
  }

  if (opts.mode === 'classify-risk') {
    const hasPaths = opts.paths !== null;
    const hasBase = opts.baseRef !== null;
    const hasHead = opts.headRef !== null;
    if (hasPaths && (hasBase || hasHead)) {
      return fail('Cannot combine "--paths" with "--base" or "--head" in "--classify-risk".');
    }
    if (!hasPaths && (!hasBase || !hasHead)) {
      return fail('Mode "--classify-risk" requires either "--base <ref> --head <ref>" or "--paths <path>...".');
    }
  }

  if (opts.mode === 'pre-audit') {
    const hasPr = seenFlags.has('--pr');
    const hasBase = opts.baseRef !== null;
    const hasHead = opts.headRef !== null;
    if (hasPr && (hasBase || hasHead)) {
      return fail('Cannot combine "--pr" with "--base" or "--head" in "--pre-audit".');
    }
    if (hasPr) {
      if (!opts.prNumber || !/^[1-9]\d*$/.test(opts.prNumber)) {
        return fail(`Invalid --pr number: ${String(opts.prNumber ?? '')}`);
      }
    } else {
      if (!hasBase || !hasHead) {
        return fail('Mode "--pre-audit" requires "--pr <N>" or "--base <ref> --head <ref> --text-file <draft.md>".');
      }
      if (!opts.textFile) {
        return fail('Ref-only "--pre-audit" (--base/--head) requires "--text-file <draft.md>".');
      }
    }
  }

  return opts;
}

function printErrors(errors) {
  for (const err of errors) {
    console.error(`  ${err.file}:${err.line} [${err.field} | ${err.rule}] ${err.message}`);
  }
}

function formatRiskJsonPayload(res) {
  const payload = {
    mode: res.mode,
    band: res.band,
    challengerMode: res.challengerMode,
    reasons: res.reasons,
    requiredCards: res.requiredCards,
    changedLines: res.changedLines,
    pathCount: res.pathCount,
    paths: res.paths,
    renderAffectingPaths: res.renderAffectingPaths,
    binaryPaths: res.binaryPaths,
  };
  if (res.mode === 'refs') {
    payload.baseOid = res.baseOid;
    payload.headOid = res.headOid;
    payload.mergeBaseOid = res.mergeBaseOid;
  }
  return payload;
}

function handleClassifyRiskCli(opts) {
  const res =
    opts.paths !== null
      ? classifyRiskFromPaths(opts.paths)
      : classifyRiskFromRefs({
          repoRoot: opts.repoRoot,
          baseRef: opts.baseRef,
          headRef: opts.headRef,
        });
  if (!res.ok) {
    if (opts.json) {
      console.log(JSON.stringify({ ok: false, mode: res.mode, error: res.error }, null, 2));
    } else {
      console.error(`Risk Classification FAILED [${res.error.rule}]: ${res.error.message}`);
    }
    process.exit(1);
  }
  if (opts.json) {
    console.log(JSON.stringify(formatRiskJsonPayload(res), null, 2));
  } else {
    console.log(
      `Risk Classification: ${res.band} (challengerMode=${res.challengerMode}, changedLines=${res.changedLines === null ? 'unmeasured' : res.changedLines}, pathCount=${res.pathCount})`,
    );
    if (res.mode === 'refs') {
      console.log(`  Range: base=${res.baseOid.slice(0, 7)} mergeBase=${res.mergeBaseOid.slice(0, 7)} head=${res.headOid.slice(0, 7)}`);
    }
    console.log(`  Reasons: ${res.reasons.join(', ')}`);
    console.log(`  Required Cards: ${res.requiredCards.join(', ')}`);
  }
  process.exit(0);
}

function handlePreAuditCli(opts) {
  const res = runPreAudit({
    repoRoot: opts.repoRoot,
    prNumber: opts.prNumber,
    baseRef: opts.baseRef,
    headRef: opts.headRef,
    textFile: opts.textFile,
  });
  if (opts.json) {
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }
  if (res.band) {
    console.log(`Pre-Audit Self-Flight ${res.ok ? 'PASSED' : 'FAILED'}`);
    console.log(
      `  Risk Band: ${res.band} (challengerMode=${res.challengerMode}, changedLines=${res.changedLines === null ? 'unmeasured' : res.changedLines}, pathCount=${res.pathCount})`,
    );
    console.log(`  Reasons: ${res.reasons.join(', ')}`);
    console.log(`  Required Cards: ${res.requiredCards.join(', ')}`);
    if (res.evidence) {
      console.log(`  Evidence Disposition: ${res.evidence.disposition} (${res.evidence.ok ? 'PASS' : 'FAIL'})`);
    }
    if (res.glossary) {
      const bodyDesc =
        res.mode === 'pr'
          ? res.glossary.scannedDraft
            ? 'PR body + draft'
            : 'PR body'
          : 'draft body';
      console.log(
        `  Glossary Status: ${res.glossary.ok ? 'PASS' : 'FAIL'} (${res.glossary.scannedDocs.length} changed doc(s) + ${bodyDesc}, ${res.glossary.violationCount} violation(s))`,
      );
    }
    if (res.moduleLoc && !res.moduleLoc.skipped) {
      console.log(
        `  Module LOC Ratchet: ${res.moduleLoc.ok ? 'PASS' : 'FAIL'} (${res.moduleLoc.checkedFiles} governed files, ${res.moduleLoc.oversizedFiles} grandfathered)`,
      );
    }
    if (res.antiSlop && !res.antiSlop.skipped) {
      console.log(
        `  Anti-Slop Gate: ${res.antiSlop.ok ? 'PASS' : 'FAIL'} (${res.antiSlop.checkedFiles} files, ${res.antiSlop.findingCount} finding(s))`,
      );
    }
    console.log(`  ${GATE2_SUMMARY_LINE}`);
  }
  if (!res.ok) {
    console.error(`Pre-Audit Self-Flight FAILED (${res.errors.length} issue(s)):`);
    printErrors(res.errors);
    process.exit(1);
  }
  process.exit(0);
}

function handleCheckPrCli(opts) {
  const prViewRes = defaultGhExec(opts.repoRoot, [
    'pr',
    'view',
    '-R',
    TARGET_REPO_SLUG,
    opts.prNumber,
    '--json',
    'number,headRefOid,headRefName,state,body,files,mergeCommit',
  ]);
  if (!prViewRes.ok) {
    console.error(`Factory PR Check UNVERIFIED (gh pr view failed): ${prViewRes.stderr}`);
    process.exit(1);
  }
  let prJson;
  try {
    prJson = JSON.parse(prViewRes.stdout);
  } catch (err) {
    console.error(`Factory PR Check UNVERIFIED (invalid gh pr view JSON): ${err.message}`);
    process.exit(1);
  }

  if (!prJson || typeof prJson !== 'object' || Number(prJson.number) !== Number(opts.prNumber)) {
    console.error(
      `Factory PR Check UNVERIFIED: PR payload number (${String(prJson?.number)}) does not match requested PR #${opts.prNumber}.`,
    );
    process.exit(1);
  }

  const res = verifyPrEvidence(prJson);
  if (!res.ok) {
    console.error(`Factory PR #${opts.prNumber} Check FAILED (${res.errors.length} issue(s)):`);
    printErrors(res.errors);
    process.exit(1);
  }
  console.log(
    `Factory PR #${opts.prNumber} Check PASSED (mode=${res.mode}, head=${String(prJson.headRefOid).slice(0, 7)}).`,
  );

  if (opts.checkTeardown) {
    const tdRes = evaluatePrTeardown({ repoRoot: opts.repoRoot, prJson });
    if (!tdRes.eligible) {
      console.error(`Factory PR #${opts.prNumber} Teardown NOT ELIGIBLE (${tdRes.errors[0]?.message ?? 'PR not merged'}).`);
      process.exit(1);
    }
    if (tdRes.pages?.ok && tdRes.pages.run) {
      const run = tdRes.pages.run;
      console.log(
        `  [teardown:pages] PASS deploy-pages.yml mergeCommit=${tdRes.pages.mergeCommitOid} run=${run.id} attempt=${run.runAttempt} status=${run.status} conclusion=${run.conclusion} url=${run.runUrl}`,
      );
    }
    for (const item of tdRes.branches) {
      console.log(`  [teardown] ${item.branch} (${item.tip.slice(0, 7)}) -> ${item.status}: ${item.reason}`);
    }
    if (!tdRes.ok) {
      console.error(`Factory PR #${opts.prNumber} Teardown Check FAILED (${tdRes.errors.length} issue(s)):`);
      printErrors(tdRes.errors);
      process.exit(1);
    }
    console.log(`Factory PR #${opts.prNumber} Teardown Check PASSED.`);
  }

  process.exit(0);
}

function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.ok) {
    console.error(`Factory CLI Error: ${opts.error}`);
    process.exit(1);
  }

  if (opts.mode === 'classify-ci') {
    const res = classifyCiDiff({
      repoRoot: opts.repoRoot,
      eventName: process.env.GITHUB_EVENT_NAME ?? '',
      prBaseSha: process.env.CI_PR_BASE_SHA ?? '',
      prHeadSha: process.env.CI_PR_HEAD_SHA ?? '',
      pushBeforeSha: process.env.CI_PUSH_BEFORE_SHA ?? '',
      pushAfterSha: process.env.CI_PUSH_AFTER_SHA ?? '',
    });
    if (opts.githubOutput) {
      fs.appendFileSync(opts.githubOutput, `skip_e2e=${res.skipE2E ? 'true' : 'false'}\n`, 'utf8');
    }
    console.log(
      `[check-factory:ci] skip_e2e=${res.skipE2E} (${res.reason})${res.triggeringPaths?.length ? ` -> ${res.triggeringPaths.join(', ')}` : ''}`,
    );
    process.exit(0);
  }

  if (opts.mode === 'classify-risk') {
    handleClassifyRiskCli(opts);
  }

  if (opts.mode === 'pre-audit') {
    handlePreAuditCli(opts);
  }

  if (opts.mode === 'check-host') {
    const res = checkHostParity({ repoRoot: opts.repoRoot, homeDir: opts.homeDir });
    if (!res.ok) {
      console.error(`Factory Host Parity FAILED (${res.errors.length} issue(s)):`);
      printErrors(res.errors);
      process.exit(1);
    }
    console.log(`Factory Host Parity PASSED: ${res.checkedBots}/5 NAS bots match repo charters and skills.`);
    process.exit(0);
  }

  if (opts.mode === 'check-pr') {
    handleCheckPrCli(opts);
  }

  const res = validateFactoryRepo(opts.repoRoot);
  if (!res.ok) {
    console.error(`Factory Gate FAILED (${res.errors.length} issue(s)):`);
    printErrors(res.errors);
    process.exit(1);
  }
  console.log(
    `Factory Gate PASSED: ${res.summary.traceFiles} trace files (${res.summary.frozenRows} frozen + ${res.summary.strictRows} canonical rows), ${res.summary.simLedgerEntries} SIM ledger entries, ${res.summary.docFilesChecked} active factory docs, ${res.summary.moduleLocCheckedFiles} governed modules.`,
  );
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  runCli();
}
