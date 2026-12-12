import {
  DEPLOY_PAGES_RUN_URL_RE,
  DEPLOY_PAGES_WORKFLOW_PATH,
  REPO_ROOT,
  TARGET_REPO_SLUG,
  defaultGhExec,
  isValidFullSha40,
  makeIssue,
} from './factory-check-support.mjs';

/**
 * Verifies the newest matching GitHub Actions `deploy-pages.yml` push run on `main`
 * for an authoritative `mergeCommit.oid` (strictly read-only, paginated GET).
 * @param {{
 *   repoRoot?: string;
 *   prNumber: number | string;
 *   mergeCommitOid: string;
 *   ghRunner?: (repoRoot: string, args: string[]) => { ok: boolean; stdout: string; stderr?: string };
 *   maxPages?: number;
 * }} options
 */
export function verifyDeployPagesRunForMergedPr({
  repoRoot = REPO_ROOT,
  prNumber,
  mergeCommitOid,
  ghRunner = defaultGhExec,
  maxPages = 20,
}) {
  const errors = [];
  const label = `pr#${prNumber}`;
  if (!isValidFullSha40(mergeCommitOid)) {
    errors.push(
      makeIssue(
        label,
        1,
        'mergeCommit',
        'teardown-missing-merge-commit',
        `Merged PR #${prNumber} is missing an authoritative 40-hex mergeCommit.oid (got "${String(mergeCommitOid ?? '')}").`,
      ),
    );
    return { ok: false, mergeCommitOid: null, run: null, errors };
  }

  const expectedSha = mergeCommitOid.toLowerCase();
  const perPage = 100;
  const allRuns = [];
  let totalCount = null;
  let pagesFetched = 0;

  for (let page = 1; page <= maxPages; page++) {
    const endpoint = `repos/${TARGET_REPO_SLUG}/actions/workflows/deploy-pages.yml/runs?event=push&branch=main&head_sha=${expectedSha}&per_page=${perPage}&page=${page}`;
    const res = ghRunner(repoRoot, ['api', '--method', 'GET', endpoint]);
    if (!res.ok) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-api-error',
          `Failed to query deploy-pages.yml workflow runs via gh api: ${res.stderr || 'unknown error'}`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    let payload;
    try {
      payload = JSON.parse(res.stdout);
    } catch (err) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-payload',
          `Malformed JSON from deploy-pages.yml workflow runs API: ${err.message}`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.workflow_runs)) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-payload',
          'Missing workflow_runs array in deploy-pages.yml API response.',
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    if (typeof payload.total_count === 'number' && Number.isFinite(payload.total_count)) {
      totalCount = payload.total_count;
    }

    pagesFetched += 1;
    allRuns.push(...payload.workflow_runs);

    if (payload.workflow_runs.length < perPage) {
      break;
    }
    if (totalCount !== null && allRuns.length >= totalCount) {
      break;
    }
    if (page === maxPages) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-pagination-truncated',
          `Stopped after ${maxPages} pages (${allRuns.length} runs); refusing truncated workflow run listing.`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }
  }

  const matchingRuns = [];
  for (const run of allRuns) {
    if (!run || typeof run !== 'object' || Array.isArray(run)) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-payload',
          'Encountered non-object workflow run entry in deploy-pages.yml API response.',
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }
    const hasPath = typeof run.path === 'string' && run.path.length > 0;
    const hasWorkflow = typeof run.workflow === 'string' && run.workflow.length > 0;
    const workflowMatch =
      (hasPath || hasWorkflow) &&
      (!hasPath || run.path === DEPLOY_PAGES_WORKFLOW_PATH) &&
      (!hasWorkflow ||
        run.workflow === DEPLOY_PAGES_WORKFLOW_PATH ||
        run.workflow === 'deploy-pages.yml');
    const eventMatch = run.event === 'push';
    const branchMatch = run.head_branch === 'main';
    const shaMatch = typeof run.head_sha === 'string' && run.head_sha.toLowerCase() === expectedSha;
    if (!workflowMatch || !eventMatch || !branchMatch || !shaMatch) {
      continue;
    }

    const createdMs = typeof run.created_at === 'string' ? Date.parse(run.created_at) : Number.NaN;
    const idOk = Number.isSafeInteger(run.id) && run.id > 0;
    const attemptOk = Number.isInteger(run.run_attempt) && run.run_attempt >= 1;
    const urlOk = typeof run.html_url === 'string' && DEPLOY_PAGES_RUN_URL_RE.test(run.html_url);

    if (!idOk || !attemptOk || !urlOk || Number.isNaN(createdMs)) {
      errors.push(
        makeIssue(
          label,
          1,
          'deploy-pages',
          'teardown-pages-invalid-run-metadata',
          `Matching deploy-pages.yml run has malformed metadata (id=${String(run.id)}, attempt=${String(run.run_attempt)}, created_at=${String(run.created_at)}, html_url=${String(run.html_url)}).`,
        ),
      );
      return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
    }

    matchingRuns.push({
      id: run.id,
      runAttempt: run.run_attempt,
      runUrl: run.html_url,
      workflowPath: run.path ?? run.workflow,
      event: run.event,
      headBranch: run.head_branch,
      headSha: run.head_sha.toLowerCase(),
      status: String(run.status ?? ''),
      conclusion: run.conclusion === null || run.conclusion === undefined ? null : String(run.conclusion),
      createdAt: run.created_at,
      createdMs,
    });
  }

  if (matchingRuns.length === 0) {
    errors.push(
      makeIssue(
        label,
        1,
        'deploy-pages',
        'teardown-pages-run-missing',
        `No matching deploy-pages.yml push run on main found for mergeCommit ${expectedSha} (inspected ${allRuns.length} run(s) across ${pagesFetched} page(s)).`,
      ),
    );
    return { ok: false, mergeCommitOid: expectedSha, run: null, errors };
  }

  matchingRuns.sort(
    (a, b) => b.createdMs - a.createdMs || b.id - a.id || b.runAttempt - a.runAttempt,
  );
  const newest = matchingRuns[0];

  if (newest.status !== 'completed' || newest.conclusion !== 'success') {
    errors.push(
      makeIssue(
        label,
        1,
        'deploy-pages',
        'teardown-pages-run-not-succeeded',
        `Newest deploy-pages.yml run ${newest.id} (attempt ${newest.runAttempt}) for ${expectedSha} is status=${newest.status}, conclusion=${String(newest.conclusion)} (${newest.runUrl}); required completed/success.`,
      ),
    );
    return { ok: false, mergeCommitOid: expectedSha, run: newest, errors };
  }

  return {
    ok: true,
    mergeCommitOid: expectedSha,
    run: newest,
    errors: [],
  };
}
