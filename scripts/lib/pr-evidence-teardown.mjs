import {
  REPO_ROOT,
  TARGET_REPO_SLUG,
  defaultGhExec,
  defaultGitExec,
  makeIssue,
} from './factory-check-support.mjs';
import { verifyDeployPagesRunForMergedPr } from './pages-run-metadata.mjs';

/**
 * Read-only classifier for local branches before post-merge teardown.
 * @param {{
 *   localBranches?: Array<{ name: string; tip: string; isAncestorOfMain?: boolean }>;
 *   checkedOutBranches?: string[];
 *   pullRequests?: Array<{ number: number; state: string; headRefName: string; headRefOid: string }>;
 *   archivalMappings?: Array<{ branch: string; prNumber: number; expectedTip: string }>;
 * }} [options]
 */
export function classifyLocalBranchesForTeardown({
  localBranches = [],
  checkedOutBranches = [],
  pullRequests = [],
  archivalMappings = [],
} = {}) {
  const checkedOutSet = new Set(checkedOutBranches);
  const archivalByRef = new Map(archivalMappings.map((m) => [m.branch, m]));
  const results = [];

  for (const branch of localBranches) {
    const name = branch.name;
    const tip = String(branch.tip ?? '').toLowerCase();

    if (name === 'main' || checkedOutSet.has(name)) {
      results.push({
        branch: name,
        tip,
        status: 'protected-checked-out',
        safeToDelete: false,
        reason: 'Protected or currently checked out in a worktree.',
      });
      continue;
    }

    const matchingPrs = pullRequests.filter((p) => p.headRefName === name);
    const openPr = matchingPrs.find((p) => p.state === 'OPEN');
    if (openPr) {
      results.push({
        branch: name,
        tip,
        status: 'do-not-delete-open-pr',
        safeToDelete: false,
        reason: `PR #${openPr.number} is still OPEN.`,
      });
      continue;
    }

    const exactMergedPr = matchingPrs.find(
      (p) => p.state === 'MERGED' && String(p.headRefOid ?? '').toLowerCase() === tip,
    );
    if (exactMergedPr) {
      results.push({
        branch: name,
        tip,
        status: 'safe-to-prune-merged-pr',
        safeToDelete: true,
        reason: `PR #${exactMergedPr.number} is MERGED with matching headRefOid ${tip.slice(0, 7)}.`,
      });
      continue;
    }

    const archival = archivalByRef.get(name);
    if (archival) {
      const archivalPr = pullRequests.find((p) => p.number === archival.prNumber && p.state === 'MERGED');
      if (
        archivalPr &&
        String(archival.expectedTip ?? '').toLowerCase() === tip &&
        branch.isAncestorOfMain === true
      ) {
        results.push({
          branch: name,
          tip,
          status: 'safe-to-prune-archival-ref',
          safeToDelete: true,
          reason: `Archival tip ${tip.slice(0, 7)} is contained on main and mapped to MERGED PR #${archivalPr.number}.`,
        });
        continue;
      }
    }

    results.push({
      branch: name,
      tip,
      status: 'do-not-delete-unmerged-or-tip-mismatch',
      safeToDelete: false,
      reason: 'Missing authoritative MERGED PR + exact tip/archival match (never infer from git branch --merged alone).',
    });
  }

  return results;
}

/**
 * Evaluates read-only PR teardown eligibility (state === MERGED, deploy-pages.yml push completion
 * for mergeCommit.oid, and conservative local branch classification).
 * @param {{
 *   repoRoot?: string;
 *   prJson: any;
 *   ghRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: string; stderr?: string };
 *   gitRunner?: (repoRoot: string, args: string[], options?: any) => { ok: boolean; stdout: Buffer; stderr?: string };
 * }} options
 */
export function evaluatePrTeardown({
  repoRoot = REPO_ROOT,
  prJson,
  ghRunner = defaultGhExec,
  gitRunner = defaultGitExec,
}) {
  const errors = [];
  const prNum = prJson?.number ?? '?';
  const label = `pr#${prNum}`;

  if (!prJson || typeof prJson !== 'object') {
    errors.push(makeIssue(label, 1, 'pr', 'teardown-invalid-pr', 'Missing PR payload for teardown check.'));
    return { ok: false, eligible: false, pages: null, branches: [], errors };
  }

  if (prJson.state !== 'MERGED') {
    errors.push(
      makeIssue(
        label,
        1,
        'state',
        'teardown-not-eligible-unmerged',
        `PR #${prNum} is not eligible for teardown (state=${String(prJson.state ?? 'unknown')}); PR must be MERGED before teardown or deploy-pages.yml checks.`,
      ),
    );
    return {
      ok: false,
      eligible: false,
      pages: null,
      branches: [],
      errors,
    };
  }

  const mergeCommitOid = prJson.mergeCommit?.oid ?? '';
  const pagesRes = verifyDeployPagesRunForMergedPr({
    repoRoot,
    prNumber: prNum,
    mergeCommitOid,
    ghRunner,
  });
  if (!pagesRes.ok) {
    errors.push(...pagesRes.errors);
  }

  const wtRes = gitRunner(repoRoot, ['worktree', 'list', '--porcelain']);
  if (!wtRes.ok) {
    errors.push(
      makeIssue(
        label,
        1,
        'worktree',
        'teardown-git-error',
        `Unable to list git worktrees: ${wtRes.stderr || 'git worktree list failed'}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }
  const checkedOutBranches = [];
  for (const line of wtRes.stdout.toString('utf8').split('\n')) {
    if (line.startsWith('branch refs/heads/')) {
      checkedOutBranches.push(line.slice('branch refs/heads/'.length).trim());
    }
  }

  const refRes = gitRunner(repoRoot, [
    'for-each-ref',
    '--format=%(refname:short) %(objectname)',
    'refs/heads/',
  ]);
  if (!refRes.ok) {
    errors.push(
      makeIssue(
        label,
        1,
        'branches',
        'teardown-git-error',
        `Unable to list local branches: ${refRes.stderr || 'git for-each-ref failed'}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }

  const localBranches = refRes.stdout
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, tip] = line.split(' ');
      const ancRes = gitRunner(repoRoot, ['merge-base', '--is-ancestor', tip, 'main']);
      return { name, tip, isAncestorOfMain: ancRes.ok };
    });

  const prsRes = ghRunner(repoRoot, [
    'pr',
    'list',
    '-R',
    TARGET_REPO_SLUG,
    '--state',
    'all',
    '--limit',
    '50',
    '--json',
    'number,state,headRefName,headRefOid',
  ]);
  if (!prsRes.ok) {
    errors.push(
      makeIssue(
        label,
        1,
        'pullRequests',
        'teardown-gh-pr-list-error',
        `Unable to list repository PRs via gh pr list: ${prsRes.stderr || 'unknown error'}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }

  let pullRequests;
  try {
    pullRequests = JSON.parse(prsRes.stdout);
    if (!Array.isArray(pullRequests)) {
      throw new Error('Expected JSON array.');
    }
  } catch (err) {
    errors.push(
      makeIssue(
        label,
        1,
        'pullRequests',
        'teardown-gh-pr-list-invalid',
        `Invalid JSON from gh pr list: ${err.message}`,
      ),
    );
    return { ok: false, eligible: true, pages: pagesRes, branches: [], errors };
  }

  const branches = classifyLocalBranchesForTeardown({
    localBranches,
    checkedOutBranches,
    pullRequests,
    archivalMappings: [
      { branch: 'lance-r17/issue-12-backfill', prNumber: 13, expectedTip: '459600589265d2b364e829d710a7eab38a3fdb4d' },
      { branch: 'lance-r17/issue-16-layering', prNumber: 17, expectedTip: '4f9767f99ae331c26541a88f0d7dbc5296e9231f' },
    ],
  });

  return {
    ok: errors.length === 0,
    eligible: true,
    pages: pagesRes,
    branches,
    errors,
  };
}
