import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '..');
const RUNTIME_CLI_PATH = path.join(REPO_ROOT, 'packages/runtime-server/dist/cli.js');

async function startFixtureServer(
  preset: 'interactive' | 'readonly' | 'pairing',
): Promise<{ child: ChildProcess; url: string }> {
  const child = spawn(
    process.execPath,
    [
      RUNTIME_CLI_PATH,
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--fixture',
      preset,
      '--origin',
      'http://127.0.0.1:4173',
    ],
    {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  const url = await new Promise<string>((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out starting fixture runtime server (${stderr})`));
    }, 15_000);
    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
      for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as { status?: string; url?: string };
          if (parsed.status === 'listening' && parsed.url) {
            clearTimeout(timer);
            resolve(parsed.url);
            return;
          }
        } catch {
          // Wait for complete JSON line
        }
      }
    });
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Fixture runtime server exited prematurely (${code}): ${stderr}`));
    });
  });

  return { child, url };
}

async function stopFixtureServer(child: ChildProcess | null) {
  if (!child || child.killed) return;
  child.kill('SIGTERM');
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 2000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test.describe('Issue #38 Live Runtime Server E2E (@nas/runtime-server)', () => {
  test('connects live SSE, pairs target without storage leak, runs gate approval, loads historical replay, and toggles cleanly to Demo OFF', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const { child, url } = await startFixtureServer('pairing');
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('./?freeze=1&clock=09:42');

      // 1. Open Option A popover, configure URL, enable Live ON
      await page.getByTestId('runtime-pill').click();
      await expect(page.getByTestId('runtime-connection-popover')).toBeVisible();
      await page.getByTestId('runtime-url-input').fill(url);
      await page.getByTestId('runtime-url-apply').click();
      await page.getByTestId('runtime-live-toggle').click();

      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'connected');

      // 2. Write-only pairing clears input synchronously and never leaks secret to URL/localStorage
      await page.getByTestId('runtime-pair-toggle').click();
      await page.getByTestId('runtime-pairing-uri-input').fill('orca://pair/secret-e2e-token-99');
      await page.getByTestId('runtime-pairing-alias-input').fill('Paired Studio');
      await page.getByTestId('runtime-pair-submit').click();

      await expect(page.getByTestId('runtime-target-chip-paired-1')).toBeVisible();
      const storedSecrets = await page.evaluate(() => ({
        ls: JSON.stringify(window.localStorage),
        ss: JSON.stringify(window.sessionStorage),
        href: window.location.href,
      }));
      expect(storedSecrets.ls).not.toContain('secret-e2e-token-99');
      expect(storedSecrets.ss).not.toContain('secret-e2e-token-99');
      expect(storedSecrets.href).not.toContain('secret-e2e-token-99');

      // Close popover so prompt composer is unblocked, then run a live prompt -> Approval Gate -> Approve
      await page.getByTestId('runtime-popover-close').click();
      await page.getByTestId('command-prompt-input').fill('Build live workspace release');
      await page.getByTestId('command-submit-btn').click();

      await expect(page.getByTestId('approval-gate-card')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('approval-gate-approve-btn').click();
      await expect(page.getByTestId('approval-gate-card')).toHaveCount(0, { timeout: 10_000 });

      // Close bottom timeline deck to access Command Dock Presets -> load live replay -> inspect provenance links
      await page.getByRole('button', { name: 'Close Timeline workbench (T)' }).click();
      await page.getByTestId('command-presets-btn').click();
      await expect(page.getByTestId('live-replay-option-fixture-sprint-41')).toBeVisible();
      await page.getByTestId('live-replay-option-fixture-sprint-41').click();
      await expect(page.getByTestId('runtime-provenance-links').first()).toBeVisible();

      // Switch Live OFF -> returns cleanly to Demo mode
      await page.getByTestId('runtime-pill').click();
      await page.getByTestId('runtime-live-toggle').click();
      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'demo');

      expect(errors).toEqual([]);
    } finally {
      await stopFixtureServer(child);
    }
  });

  test('enforces read-only capabilities across Command Dock prompt and Approval Gate overlay', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const { child, url } = await startFixtureServer('readonly');
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`./?freeze=1&clock=09:42&live=1&runtimeUrl=${encodeURIComponent(url)}`);

      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'read_only', {
        timeout: 10_000,
      });
      await expect(page.getByTestId('command-prompt-input')).toBeDisabled();
      await expect(page.getByTestId('command-submit-btn')).toBeDisabled();
      await expect(page.getByTestId('command-presets-btn')).toBeEnabled();

      await expect(page.getByTestId('approval-gate-card')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('approval-gate-readonly-notice')).toBeVisible();
      await expect(page.getByTestId('approval-gate-approve-btn')).toBeDisabled();
      await expect(page.getByTestId('approval-gate-revise-toggle')).toBeDisabled();
      await expect(page.getByTestId('approval-gate-review-btn')).toBeEnabled();
      await page.getByTestId('approval-gate-review-btn').click();
      await expect(page.getByTestId('outputs-approve-btn')).toBeDisabled();

      await page.getByTestId('runtime-pill').click();
      await expect(page.getByTestId('runtime-readonly-banner')).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      await stopFixtureServer(child);
    }
  });

  test('clears target-scoped Approval Gate on target switch, rejects 409 cross-target resolves, restores Gate on switch-back, and fails closed on disconnect', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const { child, url } = await startFixtureServer('pairing');
    let stoppedEarly = false;
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`./?freeze=1&clock=09:42&live=1&runtimeUrl=${encodeURIComponent(url)}`);

      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'connected', {
        timeout: 10_000,
      });

      // Start live run on Local Host -> unresolved Approval Gate card appears
      await page.getByTestId('command-prompt-input').fill('Local host scoped gate');
      await page.getByTestId('command-submit-btn').click();
      await expect(page.getByTestId('approval-gate-card')).toBeVisible({ timeout: 10_000 });

      // Pair & switch active target to Paired Studio -> Local Host Gate clears from UI & 409s direct cross-target resolve
      await page.getByTestId('runtime-pill').click();
      await page.getByTestId('runtime-pair-toggle').click();
      await page.getByTestId('runtime-pairing-uri-input').fill('orca://pair/e2e-scope-secret');
      await page.getByTestId('runtime-pairing-alias-input').fill('Paired Studio');
      await page.getByTestId('runtime-pair-submit').click();

      await expect(page.getByTestId('runtime-target-chip-paired-1')).toBeVisible();
      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'connected', {
        timeout: 10_000,
      });
      await expect(page.getByTestId('approval-gate-card')).toHaveCount(0);

      const crossTargetStatus = await page.evaluate(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/runtime/gates/live-gate-1/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision: 'approved',
            expectedVersion: 'v1',
            runId: 'live-run-1',
            targetId: 'local-host',
          }),
        });
        return res.status;
      }, url);
      expect(crossTargetStatus).toBe(409);

      // Switch back to Local Host -> unresolved Gate restores cleanly via catch-up SSE and approves
      await page.getByTestId('runtime-target-chip-local-host').click();
      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'connected', {
        timeout: 10_000,
      });
      await expect(page.getByTestId('approval-gate-card')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('runtime-popover-close').click();
      await page.getByTestId('approval-gate-approve-btn').click();
      await expect(page.getByTestId('approval-gate-card')).toHaveCount(0, { timeout: 10_000 });
      await page.getByRole('button', { name: 'Close Timeline workbench (T)' }).click();

      // Switch to paired-1 then stop server -> callback epoch remains intact & UI fails closed after disconnect
      await page.getByTestId('runtime-pill').click();
      await page.getByTestId('runtime-target-chip-paired-1').click();
      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'connected', {
        timeout: 10_000,
      });
      await page.getByTestId('runtime-popover-close').click();

      await stopFixtureServer(child);
      stoppedEarly = true;

      await expect(page.getByTestId('runtime-pill')).toHaveAttribute('data-phase', 'unavailable', {
        timeout: 15_000,
      });
      await expect(page.getByTestId('command-prompt-input')).toBeDisabled();
      await expect(page.getByTestId('command-submit-btn')).toBeDisabled();

      expect(errors).toEqual([]);
    } finally {
      if (!stoppedEarly) {
        await stopFixtureServer(child);
      }
    }
  });
});
